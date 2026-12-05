const express = require('express');
const router = express.Router();
const { getDb, nowISO, insertRecord, logAudit, runInTransaction } = require('../db/database');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { generateSupplierCode, generateTransactionCode, normalizeDateTime, recalculateOwnerStock, recalculateSupplierStock } = require('../utils/stockHelpers');

const sum = (rows, key) => rows.reduce((total, row) => total + Number(row[key] || 0), 0);
const datesInRange = (date, from, to) => (!from || String(date).slice(0, 10) >= from) && (!to || String(date).slice(0, 10) <= to);
const duplicateMessage = (error) => error.code === 11000 ? 'Supplier code already exists.' : error.message;

router.get('/suppliers', requireAuth, async (req, res, next) => {
  try {
    const db = getDb(); const query = {};
    if (req.query.status) query.status = req.query.status;
    if (req.query.search) query.$or = ['name', 'supplier_code', 'mobile', 'address'].map((field) => ({ [field]: { $regex: String(req.query.search), $options: 'i' } }));
    const [suppliers, stocks, categories] = await Promise.all([
      db.collection('suppliers').find(query).sort({ name: 1 }).toArray(),
      db.collection('supplier_stock_records').find({}).toArray(), db.collection('categories').find({}).toArray()
    ]);
    const catName = new Map(categories.map((category) => [category.id, category.name]));
    res.json(suppliers.map((supplier) => {
      const rows = stocks.filter((row) => row.supplier_id === supplier.id);
      const stockFor = (name) => sum(rows.filter((row) => catName.get(row.category_id) === name), 'available_stock');
      const latest = rows.map((row) => row.updated_at).sort().at(-1);
      return { ...supplier, total_stock: sum(rows, 'available_stock'), jio_phone_stock: stockFor('JIO PHONE'), jio_ec_stock: stockFor('JIO EC'), jio_sim_stock: stockFor('JIO SIM'), total_amount: sum(rows, 'total_amount'), paid_amount: sum(rows, 'paid_amount'), pending_amount: sum(rows, 'pending_amount'), last_updated_date: latest || supplier.updated_at };
    }));
  } catch (error) { next(error); }
});

router.post('/suppliers', requirePermission('manage_suppliers'), async (req, res) => {
  try {
    const { supplier_code, name, mobile = '', address = '', remarks = '', status } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Supplier name is required.' });
    const db = getDb(); const now = nowISO();
    const id = await runInTransaction(async (database, session) => {
      const code = supplier_code ? String(supplier_code).trim().toUpperCase() : await generateSupplierCode(database);
      const supplierId = await insertRecord(database, 'suppliers', { supplier_code: code, name: String(name).trim(), mobile, address, remarks, status: status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE', created_at: now, updated_at: now }, session);
      await logAudit(database, { recordId: supplierId, moduleName: 'Supplier Management', fieldChanged: 'created_supplier', previousValue: '', newValue: `${code} - ${name}`, adminUser: req.currentUser.username, reason: 'Added new supplier' }, session);
      return { id: supplierId, supplier_code: code };
    });
    res.status(201).json({ success: true, message: 'Supplier added successfully.', ...id });
  } catch (error) { res.status(400).json({ error: duplicateMessage(error) }); }
});

router.put('/suppliers/:id', requirePermission('manage_suppliers'), async (req, res) => {
  try {
    const db = getDb(); const id = Number(req.params.id); const body = req.body || {};
    await runInTransaction(async (database, session) => {
      const collection = database.collection('suppliers'); const existing = await collection.findOne({ id }, { session });
      if (!existing) throw new Error('Supplier not found.');
      const updates = {
        supplier_code: body.supplier_code !== undefined ? String(body.supplier_code).trim().toUpperCase() : existing.supplier_code,
        name: body.name !== undefined ? String(body.name).trim() : existing.name,
        mobile: body.mobile !== undefined ? String(body.mobile) : existing.mobile,
        address: body.address !== undefined ? String(body.address) : existing.address,
        remarks: body.remarks !== undefined ? String(body.remarks) : existing.remarks,
        status: body.status !== undefined ? (body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') : existing.status,
        updated_at: nowISO()
      };
      await collection.updateOne({ id }, { $set: updates }, { session });
      for (const field of Object.keys(updates)) if (field !== 'updated_at' && String(updates[field]) !== String(existing[field])) {
        await logAudit(database, { recordId: id, moduleName: 'Supplier Management', fieldChanged: field, previousValue: existing[field], newValue: updates[field], adminUser: req.currentUser.username, reason: body.reason || 'Manual supplier edit' }, session);
      }
    });
    res.json({ success: true, message: 'Supplier updated successfully.' });
  } catch (error) { res.status(400).json({ error: duplicateMessage(error) }); }
});

router.get('/suppliers/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb(); const id = Number(req.params.id);
    const supplier = await db.collection('suppliers').findOne({ id });
    if (!supplier) return res.status(404).json({ error: 'Supplier not found.' });
    const [stockRecordsRaw, transactionsRaw, payments] = await Promise.all([
      db.collection('supplier_stock_records').find({ supplier_id: id }).toArray(),
      db.collection('stock_transactions').find({ supplier_id: id }).sort({ transaction_date: -1, id: -1 }).toArray(),
      db.collection('payments').find({ supplier_id: id }).sort({ payment_date: -1, id: -1 }).toArray()
    ]);
    const [products, categories, suppliers] = await Promise.all([
      db.collection('products').find({}).toArray(), db.collection('categories').find({}).toArray(), db.collection('suppliers').find({}).toArray()
    ]);
    const productMap = new Map(products.map((row) => [row.id, row])); const categoryMap = new Map(categories.map((row) => [row.id, row])); const supplierMap = new Map(suppliers.map((row) => [row.id, row]));
    const stockRecords = stockRecordsRaw.map((record) => ({ ...record, product_name: productMap.get(record.product_id)?.name || '', product_code: productMap.get(record.product_id)?.product_code || '', unit: productMap.get(record.product_id)?.unit || '', category_name: categoryMap.get(record.category_id)?.name || '' }));
    const summary = {
      jio_phone_stock: sum(stockRecords.filter((r) => r.category_name === 'JIO PHONE'), 'available_stock'),
      jio_ec_stock: sum(stockRecords.filter((r) => r.category_name === 'JIO EC'), 'available_stock'),
      jio_sim_stock: sum(stockRecords.filter((r) => r.category_name === 'JIO SIM'), 'available_stock'),
      total_stock: sum(stockRecords, 'available_stock'), total_amount: sum(stockRecords, 'total_amount'),
      paid_amount: sum(stockRecords, 'paid_amount'), pending_amount: sum(stockRecords, 'pending_amount')
    };
    const { from, to, category_id, product_id } = req.query;
    const transactions = transactionsRaw.filter((tx) => datesInRange(tx.transaction_date, from, to) && (!category_id || tx.category_id === Number(category_id)) && (!product_id || tx.product_id === Number(product_id))).map((tx) => ({ ...tx, supplier_name: supplierMap.get(tx.supplier_id)?.name || 'Owner Stock', product_name: productMap.get(tx.product_id)?.name || '', product_code: productMap.get(tx.product_id)?.product_code || '', category_name: categoryMap.get(tx.category_id)?.name || '' }));
    res.json({ supplier, summary, stockRecords, transactions, payments });
  } catch (error) { next(error); }
});

router.post('/suppliers/:id/stock-update', requirePermission('manage_suppliers'), async (req, res) => {
  try {
    const supplierId = Number(req.params.id); const body = req.body || {}; const qty = Number(body.quantity);
    const type = body.transaction_type === 'SUPPLIER_STOCK_OUT' ? 'SUPPLIER_STOCK_OUT' : 'SUPPLIER_STOCK_IN';
    if (!body.product_id || !Number.isInteger(qty) || qty <= 0) return res.status(400).json({ error: 'Valid product and positive quantity are required.' });
    const amount = Number(body.amount || 0); const paid = Number(body.paid_amount || 0);
    const pending = body.pending_amount !== undefined && body.pending_amount !== '' ? Number(body.pending_amount) : Math.max(0, amount - paid);
    const db = getDb(); const now = nowISO(); const txDate = normalizeDateTime(body.transaction_date);
    const result = await runInTransaction(async (database, session) => {
      const supplier = await database.collection('suppliers').findOne({ id: supplierId }, { session });
      if (!supplier) throw new Error('Supplier not found.');
      const product = await database.collection('products').findOne({ id: Number(body.product_id) }, { session });
      if (!product) throw new Error('Product not found.');
      const categoryId = body.category_id ? Number(body.category_id) : product.category_id;
      const stockCollection = database.collection('supplier_stock_records');
      let stock = await stockCollection.findOne({ supplier_id: supplierId, product_id: product.id }, { session });
      if (!stock) {
        const setting = await database.collection('app_settings').findOne({ key: 'default_supplier_threshold' }, { session });
        const id = await insertRecord(database, 'supplier_stock_records', {
          supplier_id: supplierId, product_id: product.id, category_id: categoryId,
          opening_stock: 0, stock_in: 0, stock_out: 0, reversals: 0, available_stock: 0,
          low_stock_threshold: Number(setting?.value || 5), total_amount: 0, paid_amount: 0,
          pending_amount: 0, remarks: '', created_at: now, updated_at: now
        }, session);
        stock = await stockCollection.findOne({ id }, { session });
      }
      const owner = await database.collection('owner_stock_records').findOne({ product_id: product.id }, { session });
      if (type === 'SUPPLIER_STOCK_IN' && Number(owner?.available_stock || 0) < qty) {
        throw new Error(`Insufficient Owner Stock. Available: ${owner?.available_stock || 0}, Requested for Supplier: ${qty}.`);
      }
      const nextIn = Number(stock.stock_in || 0) + (type === 'SUPPLIER_STOCK_IN' ? qty : 0);
      const nextOut = Number(stock.stock_out || 0) + (type === 'SUPPLIER_STOCK_OUT' ? qty : 0);
      const available = Number(stock.opening_stock || 0) + nextIn - nextOut + Number(stock.reversals || 0);
      if (available < 0) throw new Error(`Insufficient Supplier Stock. Available: ${stock.available_stock}, Requested OUT: ${qty}.`);
      const txCode = await generateTransactionCode(database);
      const txId = await insertRecord(database, 'stock_transactions', {
        transaction_code: txCode, transaction_date: txDate, supplier_id: supplierId,
        product_id: product.id, category_id: categoryId, transaction_type: type,
        quantity: qty, amount, paid_amount: paid, pending_amount: pending, invoice_ref: '',
        reason: type === 'SUPPLIER_STOCK_IN' ? 'Supplier Stock IN' : 'Supplier Stock OUT',
        description: `Supplier: ${supplier.name}`, remarks: body.remarks || '', status: 'ACTIVE',
        reversed_transaction_id: null, created_by: req.currentUser.username, created_at: now, updated_at: now
      }, session);
      await insertRecord(database, 'stock_transaction_items', { transaction_id: txId, product_id: product.id, category_id: categoryId, quantity: qty, unit_price: qty ? amount / qty : 0, total_price: amount, remarks: body.remarks || '' }, session);
      await stockCollection.updateOne({ id: stock.id }, { $set: {
        stock_in: nextIn, stock_out: nextOut, available_stock: available,
        total_amount: Number(stock.total_amount || 0) + amount,
        paid_amount: Number(stock.paid_amount || 0) + paid,
        pending_amount: Number(stock.pending_amount || 0) + pending, updated_at: now
      } }, { session });
      await insertRecord(database, 'supplier_stock_history', {
        supplier_id: supplierId, product_id: product.id, category_id: categoryId,
        transaction_id: txId, transaction_type: type, quantity: qty,
        previous_stock: Number(stock.available_stock || 0), new_stock: available,
        amount, paid_amount: paid, pending_amount: pending, transaction_date: txDate,
        remarks: body.remarks || '', created_at: now
      }, session);
      if (amount > 0 || paid > 0) await insertRecord(database, 'payments', {
        supplier_id: supplierId, transaction_id: txId, payment_date: txDate,
        total_amount: amount, paid_amount: paid, pending_amount: pending,
        payment_mode: 'CASH', remarks: body.remarks || '', created_by: req.currentUser.username,
        created_at: now, updated_at: now
      }, session);
      const ownerUpdated = type === 'SUPPLIER_STOCK_IN' ? await recalculateOwnerStock(database, product.id, now, session) : owner;
      await logAudit(database, { recordId: txId, moduleName: 'Supplier Stock Update', fieldChanged: type, previousValue: `Supplier Stock: ${stock.available_stock}, Pending: ${stock.pending_amount}`, newValue: `Supplier Stock: ${available}, Pending: ${Number(stock.pending_amount || 0) + pending}, Owner Stock: ${ownerUpdated?.available_stock || 0}`, adminUser: req.currentUser.username, reason: body.remarks || `${type} (${txCode})` }, session);
      return { transaction_id: txId, transaction_code: txCode, available_stock: available, owner_available_stock: ownerUpdated?.available_stock || 0,
        total_amount: Number(stock.total_amount || 0) + amount, paid_amount: Number(stock.paid_amount || 0) + paid, pending_amount: Number(stock.pending_amount || 0) + pending };
    });
    res.status(201).json({ success: true, message: 'Supplier stock & financial summary updated successfully.', ...result });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

router.put('/supplier-stock/:id', requirePermission('manage_suppliers'), async (req, res) => {
  try {
    const db = getDb(); const id = Number(req.params.id); const body = req.body || {}; const collection = db.collection('supplier_stock_records');
    const existing = await collection.findOne({ id }); if (!existing) return res.status(404).json({ error: 'Supplier stock record not found.' });
    const updates = {};
    for (const field of ['opening_stock', 'stock_in', 'stock_out', 'available_stock', 'low_stock_threshold', 'total_amount', 'paid_amount', 'pending_amount', 'remarks']) if (body[field] !== undefined) updates[field] = ['remarks'].includes(field) ? String(body[field]) : Number(body[field]);
    if (body.available_stock === undefined) updates.available_stock = Number(updates.opening_stock ?? existing.opening_stock) + Number(updates.stock_in ?? existing.stock_in) - Number(updates.stock_out ?? existing.stock_out) + Number(existing.reversals || 0);
    if (updates.pending_amount === undefined) updates.pending_amount = Math.max(0, Number(updates.total_amount ?? existing.total_amount) - Number(updates.paid_amount ?? existing.paid_amount));
    if ([updates.available_stock, updates.opening_stock, updates.stock_in, updates.stock_out].some((value) => value !== undefined && value < 0)) return res.status(400).json({ error: 'Negative stock is not allowed.' });
    updates.updated_at = nowISO(); await collection.updateOne({ id }, { $set: updates });
    for (const [field, value] of Object.entries(updates)) if (field !== 'updated_at' && value !== existing[field]) await logAudit(db, { recordId: id, moduleName: 'Supplier Stock', fieldChanged: field, previousValue: existing[field], newValue: value, adminUser: req.currentUser.username, reason: body.reason || 'Manual supplier stock/financial edit' });
    res.json({ success: true, message: 'Supplier stock record updated successfully.' });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

module.exports = router;
