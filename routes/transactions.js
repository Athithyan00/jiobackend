const express = require('express');
const router = express.Router();
const { getDb, nowISO, insertRecord, logAudit, runInTransaction } = require('../db/database');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { generateTransactionCode, normalizeDateTime, recalculateOwnerStock, recalculateSupplierStock } = require('../utils/stockHelpers');

function matchesDate(value, { date, from, to }) {
  const day = String(value || '').slice(0, 10);
  return (!date || day === date) && (!from || day >= from) && (!to || day <= to);
}

async function enrichTransactions(db, rows) {
  const [suppliers, products, categories] = await Promise.all([
    db.collection('suppliers').find({}).toArray(), db.collection('products').find({}).toArray(), db.collection('categories').find({}).toArray()
  ]);
  const supplierMap = new Map(suppliers.map((row) => [row.id, row])); const productMap = new Map(products.map((row) => [row.id, row])); const categoryMap = new Map(categories.map((row) => [row.id, row]));
  return rows.map((tx) => ({ ...tx, supplier_name: supplierMap.get(tx.supplier_id)?.name || 'Owner Stock', product_name: productMap.get(tx.product_id)?.name || '', product_code: productMap.get(tx.product_id)?.product_code || '', category_name: categoryMap.get(tx.category_id)?.name || '' }));
}

router.get('/transactions', requireAuth, async (req, res, next) => {
  try {
    const db = getDb(); const query = req.query;
    const rows = await db.collection('stock_transactions').find({}).sort({ transaction_date: -1, id: -1 }).toArray();
    let filtered = rows.filter((tx) => matchesDate(tx.transaction_date, query));
    if (query.supplier_id === 'OWNER') filtered = filtered.filter((tx) => tx.supplier_id == null);
    else if (query.supplier_id) filtered = filtered.filter((tx) => tx.supplier_id === Number(query.supplier_id));
    for (const field of ['category_id', 'product_id']) if (query[field]) filtered = filtered.filter((tx) => tx[field] === Number(query[field]));
    for (const field of ['transaction_type', 'status']) if (query[field]) filtered = filtered.filter((tx) => tx[field] === query[field]);
    const enriched = await enrichTransactions(db, filtered);
    if (query.search) {
      const search = String(query.search).toLowerCase();
      res.json(enriched.filter((tx) => [tx.transaction_code, tx.product_name, tx.supplier_name, tx.remarks, tx.invoice_ref].some((v) => String(v || '').toLowerCase().includes(search))));
      return;
    }
    res.json(enriched);
  } catch (error) { next(error); }
});

router.get('/transactions/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb(); const id = Number(req.params.id);
    const row = await db.collection('stock_transactions').findOne({ id });
    if (!row) return res.status(404).json({ error: 'Transaction not found.' });
    const [transaction] = await enrichTransactions(db, [row]);
    const [itemsRaw, audits] = await Promise.all([
      db.collection('stock_transaction_items').find({ transaction_id: id }).toArray(),
      db.collection('audit_logs').find({ record_id: String(id), module_name: { $regex: 'Transaction' } }).sort({ changed_at: -1, id: -1 }).toArray()
    ]);
    const [products, categories] = await Promise.all([db.collection('products').find({}).toArray(), db.collection('categories').find({}).toArray()]);
    const productMap = new Map(products.map((item) => [item.id, item])); const categoryMap = new Map(categories.map((item) => [item.id, item]));
    const items = itemsRaw.map((item) => ({ ...item, product_name: productMap.get(item.product_id)?.name || '', product_code: productMap.get(item.product_id)?.product_code || '', category_name: categoryMap.get(item.category_id)?.name || '' }));
    res.json({ transaction, items, audits });
  } catch (error) { next(error); }
});

router.put('/transactions/:id', requirePermission('manage_transactions'), async (req, res) => {
  try {
    const id = Number(req.params.id); const body = req.body || {}; const now = nowISO();
    await runInTransaction(async (db, session) => {
      const transactions = db.collection('stock_transactions'); const existing = await transactions.findOne({ id }, { session });
      if (!existing) throw new Error('Transaction not found.');
      if (existing.status === 'REVERSED') throw new Error('Cannot edit a reversed transaction.');
      const updates = {
        transaction_date: body.transaction_date !== undefined ? normalizeDateTime(body.transaction_date) : existing.transaction_date,
        quantity: body.quantity !== undefined ? Number(body.quantity) : existing.quantity,
        amount: body.amount !== undefined ? Number(body.amount) : existing.amount,
        paid_amount: body.paid_amount !== undefined ? Number(body.paid_amount) : existing.paid_amount,
        invoice_ref: body.invoice_ref !== undefined ? String(body.invoice_ref) : existing.invoice_ref,
        reason: body.reason !== undefined ? String(body.reason) : existing.reason,
        description: body.description !== undefined ? String(body.description) : existing.description,
        remarks: body.remarks !== undefined ? String(body.remarks) : existing.remarks,
        updated_at: now
      };
      if (updates.quantity <= 0 && existing.transaction_type !== 'STOCK_ADJUSTMENT') throw new Error('Quantity must be greater than zero.');
      updates.pending_amount = body.pending_amount !== undefined ? Number(body.pending_amount) : Math.max(0, updates.amount - updates.paid_amount);
      await transactions.updateOne({ id }, { $set: updates }, { session });
      await db.collection('stock_transaction_items').updateMany({ transaction_id: id }, { $set: { quantity: updates.quantity, total_price: updates.amount, unit_price: updates.quantity > 0 ? updates.amount / updates.quantity : 0, remarks: updates.remarks } }, { session });
      if (existing.supplier_id == null) {
        const owner = await recalculateOwnerStock(db, existing.product_id, now, session);
        if (owner && owner.available_stock < 0) throw new Error('Edit would result in negative Owner Stock.');
      } else {
        const supplierStock = await recalculateSupplierStock(db, existing.supplier_id, existing.product_id, now, session);
        if (supplierStock && supplierStock.available_stock < 0) throw new Error('Edit would result in negative Supplier Stock.');
        if (existing.transaction_type === 'SUPPLIER_STOCK_IN') {
          const owner = await recalculateOwnerStock(db, existing.product_id, now, session);
          if (owner && owner.available_stock < 0) throw new Error('Edit would result in negative Owner Stock.');
        }
        await db.collection('payments').updateMany({ transaction_id: id }, { $set: { total_amount: updates.amount, paid_amount: updates.paid_amount, pending_amount: updates.pending_amount, payment_date: updates.transaction_date, remarks: updates.remarks, updated_at: now } }, { session });
      }
      for (const [field, value] of Object.entries(updates)) if (field !== 'updated_at' && String(value) !== String(existing[field])) {
        await logAudit(db, { recordId: id, moduleName: 'Transaction History', fieldChanged: field, previousValue: existing[field], newValue: value, adminUser: req.currentUser.username, reason: body.audit_reason || 'Manual transaction edit' }, session);
      }
    });
    res.json({ success: true, message: 'Transaction updated successfully.' });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

router.post('/transactions/:id/reverse', requirePermission('manage_transactions'), async (req, res) => {
  try {
    const id = Number(req.params.id); const body = req.body || {}; const now = nowISO();
    const result = await runInTransaction(async (db, session) => {
      const transactions = db.collection('stock_transactions'); const original = await transactions.findOne({ id }, { session });
      if (!original) throw new Error('Transaction not found.');
      if (original.status === 'REVERSED') throw new Error('Transaction is already reversed.');
      if (original.transaction_type === 'REVERSAL') throw new Error('Cannot reverse a reversal entry.');
      await transactions.updateOne({ id }, { $set: { status: 'REVERSED', updated_at: now } }, { session });
      const reversalCode = await generateTransactionCode(db);
      const reversalId = await insertRecord(db, 'stock_transactions', {
        transaction_code: reversalCode, transaction_date: now, supplier_id: original.supplier_id,
        product_id: original.product_id, category_id: original.category_id, transaction_type: 'REVERSAL',
        quantity: original.quantity, amount: original.amount, paid_amount: original.paid_amount,
        pending_amount: original.pending_amount, invoice_ref: original.invoice_ref,
        reason: body.reason || 'Transaction Reversal', description: `Reversal of ${original.transaction_code}`,
        remarks: body.reason || `Reversed ${original.transaction_code}`, status: 'ACTIVE',
        reversed_transaction_id: original.id, created_by: req.currentUser.username, created_at: now, updated_at: now
      }, session);
      if (original.supplier_id == null) {
        const owner = await recalculateOwnerStock(db, original.product_id, now, session);
        if (owner && owner.available_stock < 0) throw new Error('Reversal would result in negative Owner Stock.');
      } else {
        const supplierStock = await recalculateSupplierStock(db, original.supplier_id, original.product_id, now, session);
        if (supplierStock && supplierStock.available_stock < 0) throw new Error('Reversal would result in negative Supplier Stock.');
        if (original.transaction_type === 'SUPPLIER_STOCK_IN') await recalculateOwnerStock(db, original.product_id, now, session);
      }
      await logAudit(db, { recordId: original.id, moduleName: 'Transaction History', fieldChanged: 'status', previousValue: 'ACTIVE', newValue: 'REVERSED', adminUser: req.currentUser.username, reason: body.reason || `Reversed via ${reversalCode}` }, session);
      return { reversal_id: reversalId, reversal_code: reversalCode };
    });
    res.json({ success: true, message: 'Transaction reversed safely. Audit record preserved.', ...result });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

module.exports = router;
