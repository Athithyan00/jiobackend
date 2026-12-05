const express = require('express');
const router = express.Router();
const { getDb, nowISO, logAudit, runInTransaction } = require('../db/database');
const { requireAuth, requirePermission } = require('../middleware/auth');
const {
  generateSupplierCode,
  generateTransactionCode,
  normalizeDateTime,
  recalculateOwnerStock
} = require('../utils/stockHelpers');

// List all suppliers with stock & financial summaries
router.get('/suppliers', requireAuth, (req, res) => {
  const db = getDb();
  const { search, status } = req.query;
  let sql = `
    SELECT s.*,
      COALESCE((SELECT SUM(available_stock) FROM supplier_stock_records WHERE supplier_id = s.id), 0) as total_stock,
      COALESCE((SELECT SUM(ssr.available_stock) FROM supplier_stock_records ssr JOIN categories c ON ssr.category_id = c.id WHERE ssr.supplier_id = s.id AND c.name = 'JIO PHONE'), 0) as jio_phone_stock,
      COALESCE((SELECT SUM(ssr.available_stock) FROM supplier_stock_records ssr JOIN categories c ON ssr.category_id = c.id WHERE ssr.supplier_id = s.id AND c.name = 'JIO EC'), 0) as jio_ec_stock,
      COALESCE((SELECT SUM(ssr.available_stock) FROM supplier_stock_records ssr JOIN categories c ON ssr.category_id = c.id WHERE ssr.supplier_id = s.id AND c.name = 'JIO SIM'), 0) as jio_sim_stock,
      COALESCE((SELECT SUM(total_amount) FROM supplier_stock_records WHERE supplier_id = s.id), 0) as total_amount,
      COALESCE((SELECT SUM(paid_amount) FROM supplier_stock_records WHERE supplier_id = s.id), 0) as paid_amount,
      COALESCE((SELECT SUM(pending_amount) FROM supplier_stock_records WHERE supplier_id = s.id), 0) as pending_amount,
      COALESCE((SELECT MAX(updated_at) FROM supplier_stock_records WHERE supplier_id = s.id), s.updated_at) as last_updated_date
    FROM suppliers s
    WHERE 1=1
  `;
  const params = [];
  if (status) {
    sql += ' AND s.status = ?';
    params.push(status);
  }
  if (search) {
    sql += ' AND (s.name LIKE ? OR s.supplier_code LIKE ? OR s.mobile LIKE ? OR s.address LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q, q);
  }
  sql += ' ORDER BY s.name ASC';
  res.json(db.prepare(sql).all(...params));
});

router.post('/suppliers', requirePermission('manage_suppliers'), (req, res) => {
  const { supplier_code, name, mobile, address, remarks, status } = req.body || {};
  if (!name) {
    return res.status(400).json({ error: 'Supplier name is required.' });
  }
  const now = nowISO();
  try {
    const result = runInTransaction((db) => {
      const code = supplier_code ? String(supplier_code).trim().toUpperCase() : generateSupplierCode(db);
      const info = db.prepare(`
        INSERT INTO suppliers (supplier_code, name, mobile, address, remarks, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        code,
        String(name).trim(),
        mobile || '',
        address || '',
        remarks || '',
        status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        now,
        now
      );
      logAudit(db, {
        recordId: info.lastInsertRowid,
        moduleName: 'Supplier Management',
        fieldChanged: 'created_supplier',
        previousValue: '',
        newValue: `${code} - ${name}`,
        adminUser: req.currentUser.username,
        reason: 'Added new supplier'
      });
      return { id: info.lastInsertRowid, supplier_code: code };
    });
    res.status(201).json({ success: true, message: 'Supplier added successfully.', ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/suppliers/:id', requirePermission('manage_suppliers'), (req, res) => {
  const id = Number(req.params.id);
  const { supplier_code, name, mobile, address, remarks, status, reason } = req.body || {};
  const now = nowISO();
  try {
    runInTransaction((db) => {
      const existing = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
      if (!existing) throw new Error('Supplier not found.');

      const updates = {
        supplier_code: supplier_code !== undefined ? String(supplier_code).trim().toUpperCase() : existing.supplier_code,
        name: name !== undefined ? String(name).trim() : existing.name,
        mobile: mobile !== undefined ? String(mobile) : existing.mobile,
        address: address !== undefined ? String(address) : existing.address,
        remarks: remarks !== undefined ? String(remarks) : existing.remarks,
        status: status !== undefined ? (status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') : existing.status
      };

      db.prepare(`
        UPDATE suppliers
        SET supplier_code = ?, name = ?, mobile = ?, address = ?, remarks = ?, status = ?, updated_at = ?
        WHERE id = ?
      `).run(updates.supplier_code, updates.name, updates.mobile, updates.address, updates.remarks, updates.status, now, id);

      for (const field of Object.keys(updates)) {
        if (String(updates[field]) !== String(existing[field])) {
          logAudit(db, {
            recordId: id,
            moduleName: 'Supplier Management',
            fieldChanged: field,
            previousValue: existing[field],
            newValue: updates[field],
            adminUser: req.currentUser.username,
            reason: reason || 'Manual supplier edit'
          });
        }
      }
    });
    res.json({ success: true, message: 'Supplier updated successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Individual Supplier Details Page
router.get('/suppliers/:id', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { from, to, category_id, product_id } = req.query;

  const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  if (!supplier) return res.status(404).json({ error: 'Supplier not found.' });

  const stockRecords = db.prepare(`
    SELECT ssr.*, p.name as product_name, p.product_code, p.unit, c.name as category_name
    FROM supplier_stock_records ssr
    JOIN products p ON ssr.product_id = p.id
    JOIN categories c ON ssr.category_id = c.id
    WHERE ssr.supplier_id = ?
    ORDER BY c.id ASC, p.name ASC
  `).all(id);

  const summary = {
    jio_phone_stock: stockRecords.filter((r) => r.category_name === 'JIO PHONE').reduce((s, r) => s + Number(r.available_stock), 0),
    jio_ec_stock: stockRecords.filter((r) => r.category_name === 'JIO EC').reduce((s, r) => s + Number(r.available_stock), 0),
    jio_sim_stock: stockRecords.filter((r) => r.category_name === 'JIO SIM').reduce((s, r) => s + Number(r.available_stock), 0),
    total_stock: stockRecords.reduce((s, r) => s + Number(r.available_stock), 0),
    total_amount: stockRecords.reduce((s, r) => s + Number(r.total_amount), 0),
    paid_amount: stockRecords.reduce((s, r) => s + Number(r.paid_amount), 0),
    pending_amount: stockRecords.reduce((s, r) => s + Number(r.pending_amount), 0)
  };

  let txSql = `
    SELECT t.*, s.name as supplier_name, p.name as product_name, p.product_code, c.name as category_name
    FROM stock_transactions t
    LEFT JOIN suppliers s ON t.supplier_id = s.id
    JOIN products p ON t.product_id = p.id
    JOIN categories c ON t.category_id = c.id
    WHERE t.supplier_id = ?
  `;
  const txParams = [id];
  if (from) {
    txSql += ' AND date(t.transaction_date) >= date(?)';
    txParams.push(from);
  }
  if (to) {
    txSql += ' AND date(t.transaction_date) <= date(?)';
    txParams.push(to);
  }
  if (category_id) {
    txSql += ' AND t.category_id = ?';
    txParams.push(Number(category_id));
  }
  if (product_id) {
    txSql += ' AND t.product_id = ?';
    txParams.push(Number(product_id));
  }
  txSql += ' ORDER BY t.transaction_date DESC, t.id DESC';
  const transactions = db.prepare(txSql).all(...txParams);

  const payments = db.prepare(`
    SELECT * FROM payments WHERE supplier_id = ? ORDER BY payment_date DESC, id DESC
  `).all(id);

  res.json({ supplier, summary, stockRecords, transactions, payments });
});

// Dedicated Supplier Stock Update Form
router.post('/suppliers/:id/stock-update', requirePermission('manage_suppliers'), (req, res) => {
  const supplierId = Number(req.params.id);
  const {
    category_id,
    product_id,
    transaction_type,
    quantity,
    amount,
    paid_amount,
    pending_amount,
    transaction_date,
    remarks
  } = req.body || {};

  const qty = Number(quantity);
  const txType = transaction_type === 'SUPPLIER_STOCK_OUT' ? 'SUPPLIER_STOCK_OUT' : 'SUPPLIER_STOCK_IN';
  if (!product_id || !qty || qty <= 0) {
    return res.status(400).json({ error: 'Valid product and positive quantity are required.' });
  }

  const totalAmt = Number(amount || 0);
  const paidAmt = Number(paid_amount || 0);
  const pendingAmt = pending_amount !== undefined && pending_amount !== ''
    ? Number(pending_amount)
    : Math.max(0, totalAmt - paidAmt);

  const now = nowISO();
  const txDate = normalizeDateTime(transaction_date);

  try {
    const result = runInTransaction((db) => {
      const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId);
      if (!supplier) throw new Error('Supplier not found.');
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(product_id));
      if (!product) throw new Error('Product not found.');
      const catId = category_id ? Number(category_id) : product.category_id;

      let ssr = db.prepare('SELECT * FROM supplier_stock_records WHERE supplier_id = ? AND product_id = ?').get(supplierId, product.id);
      if (!ssr) {
        const defThresh = Number(db.prepare("SELECT value FROM app_settings WHERE key = 'default_supplier_threshold'").get()?.value || 5);
        db.prepare(`
          INSERT INTO supplier_stock_records (
            supplier_id, product_id, category_id, opening_stock, stock_in, stock_out, reversals,
            available_stock, low_stock_threshold, total_amount, paid_amount, pending_amount, remarks, created_at, updated_at
          ) VALUES (?, ?, ?, 0, 0, 0, 0, 0, ?, 0, 0, 0, '', ?, ?)
        `).run(supplierId, product.id, catId, defThresh, now, now);
        ssr = db.prepare('SELECT * FROM supplier_stock_records WHERE supplier_id = ? AND product_id = ?').get(supplierId, product.id);
      }

      const prevStock = Number(ssr.available_stock);
      const newStockIn = txType === 'SUPPLIER_STOCK_IN' ? Number(ssr.stock_in) + qty : Number(ssr.stock_in);
      const newStockOut = txType === 'SUPPLIER_STOCK_OUT' ? Number(ssr.stock_out) + qty : Number(ssr.stock_out);
      const newAvailable = Number(ssr.opening_stock) + newStockIn - newStockOut + Number(ssr.reversals || 0);

      if (newAvailable < 0) {
        throw new Error(`Insufficient Supplier Stock. Available: ${prevStock}, Requested OUT: ${qty}.`);
      }

      // Automatically check & reduce Owner Stock on SUPPLIER_STOCK_IN
      let ownerRec = db.prepare('SELECT * FROM owner_stock_records WHERE product_id = ?').get(product.id);
      if (txType === 'SUPPLIER_STOCK_IN') {
        if (!ownerRec || Number(ownerRec.available_stock) < qty) {
          throw new Error(`Insufficient Owner Stock. Available: ${ownerRec ? ownerRec.available_stock : 0}, Requested for Supplier: ${qty}.`);
        }
      }

      const newTotalAmount = Number(ssr.total_amount) + totalAmt;
      const newPaidAmount = Number(ssr.paid_amount) + paidAmt;
      const newPendingAmount = Number(ssr.pending_amount) + pendingAmt;

      const txCode = generateTransactionCode(db);
      const txInfo = db.prepare(`
        INSERT INTO stock_transactions (
          transaction_code, transaction_date, supplier_id, product_id, category_id,
          transaction_type, quantity, amount, paid_amount, pending_amount,
          invoice_ref, reason, description, remarks, status, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 'ACTIVE', ?, ?, ?)
      `).run(
        txCode,
        txDate,
        supplierId,
        product.id,
        catId,
        txType,
        qty,
        totalAmt,
        paidAmt,
        pendingAmt,
        txType === 'SUPPLIER_STOCK_IN' ? 'Supplier Stock IN' : 'Supplier Stock OUT',
        `Supplier: ${supplier.name}`,
        remarks || '',
        req.currentUser.username,
        now,
        now
      );

      db.prepare(`
        INSERT INTO stock_transaction_items (transaction_id, product_id, category_id, quantity, unit_price, total_price, remarks)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(txInfo.lastInsertRowid, product.id, catId, qty, qty > 0 ? totalAmt / qty : 0, totalAmt, remarks || '');

      db.prepare(`
        UPDATE supplier_stock_records
        SET stock_in = ?, stock_out = ?, available_stock = ?,
            total_amount = ?, paid_amount = ?, pending_amount = ?, updated_at = ?
        WHERE id = ?
      `).run(newStockIn, newStockOut, newAvailable, newTotalAmount, newPaidAmount, newPendingAmount, now, ssr.id);

      db.prepare(`
        INSERT INTO supplier_stock_history (
          supplier_id, product_id, category_id, transaction_id, transaction_type,
          quantity, previous_stock, new_stock, amount, paid_amount, pending_amount, transaction_date, remarks, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        supplierId,
        product.id,
        catId,
        txInfo.lastInsertRowid,
        txType,
        qty,
        prevStock,
        newAvailable,
        totalAmt,
        paidAmt,
        pendingAmt,
        txDate,
        remarks || '',
        now
      );

      if (totalAmt > 0 || paidAmt > 0) {
        db.prepare(`
          INSERT INTO payments (supplier_id, transaction_id, payment_date, total_amount, paid_amount, pending_amount, payment_mode, remarks, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'CASH', ?, ?, ?, ?)
        `).run(supplierId, txInfo.lastInsertRowid, txDate, totalAmt, paidAmt, pendingAmt, remarks || '', req.currentUser.username, now, now);
      }

      // Recalculate Owner Stock so SUPPLIER_STOCK_IN automatically reduces Owner Stock
      const updatedOwner = txType === 'SUPPLIER_STOCK_IN' ? recalculateOwnerStock(db, product.id, now) : ownerRec;

      logAudit(db, {
        recordId: txInfo.lastInsertRowid,
        moduleName: 'Supplier Stock Update',
        fieldChanged: txType,
        previousValue: `Supplier Stock: ${prevStock}, Pending: ${ssr.pending_amount}`,
        newValue: `Supplier Stock: ${newAvailable}, Pending: ${newPendingAmount}, Owner Stock: ${updatedOwner ? updatedOwner.available_stock : 0}`,
        adminUser: req.currentUser.username,
        reason: remarks || `${txType} (${txCode})`
      });

      return {
        transaction_id: txInfo.lastInsertRowid,
        transaction_code: txCode,
        available_stock: newAvailable,
        owner_available_stock: updatedOwner ? updatedOwner.available_stock : 0,
        total_amount: newTotalAmount,
        paid_amount: newPaidAmount,
        pending_amount: newPendingAmount
      };
    });

    res.status(201).json({ success: true, message: 'Supplier stock & financial summary updated successfully.', ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Manual Edit of Supplier Stock & Financial Record (Controlled Overrides + Audit Log)
router.put('/supplier-stock/:id', requirePermission('manage_suppliers'), (req, res) => {
  const id = Number(req.params.id);
  const {
    opening_stock,
    stock_in,
    stock_out,
    available_stock,
    low_stock_threshold,
    total_amount,
    paid_amount,
    pending_amount,
    remarks,
    reason
  } = req.body || {};
  const now = nowISO();

  try {
    runInTransaction((db) => {
      const existing = db.prepare('SELECT * FROM supplier_stock_records WHERE id = ?').get(id);
      if (!existing) throw new Error('Supplier stock record not found.');

      const newOpening = opening_stock !== undefined ? Number(opening_stock) : existing.opening_stock;
      const newIn = stock_in !== undefined ? Number(stock_in) : existing.stock_in;
      const newOut = stock_out !== undefined ? Number(stock_out) : existing.stock_out;
      const calcAvail = newOpening + newIn - newOut + Number(existing.reversals || 0);
      const newAvail = available_stock !== undefined ? Number(available_stock) : calcAvail;
      const newThresh = low_stock_threshold !== undefined ? Number(low_stock_threshold) : existing.low_stock_threshold;

      const newTotal = total_amount !== undefined ? Number(total_amount) : existing.total_amount;
      const newPaid = paid_amount !== undefined ? Number(paid_amount) : existing.paid_amount;
      const newPending = pending_amount !== undefined ? Number(pending_amount) : Math.max(0, newTotal - newPaid);
      const newRemarks = remarks !== undefined ? String(remarks) : existing.remarks;

      if (newAvail < 0 || newOpening < 0 || newIn < 0 || newOut < 0) {
        throw new Error('Negative stock is not allowed.');
      }

      db.prepare(`
        UPDATE supplier_stock_records
        SET opening_stock = ?, stock_in = ?, stock_out = ?, available_stock = ?, low_stock_threshold = ?,
            total_amount = ?, paid_amount = ?, pending_amount = ?, remarks = ?, updated_at = ?
        WHERE id = ?
      `).run(newOpening, newIn, newOut, newAvail, newThresh, newTotal, newPaid, newPending, newRemarks, now, id);

      const tracked = {
        opening_stock: newOpening,
        stock_in: newIn,
        stock_out: newOut,
        available_stock: newAvail,
        low_stock_threshold: newThresh,
        total_amount: newTotal,
        paid_amount: newPaid,
        pending_amount: newPending,
        remarks: newRemarks
      };

      for (const [field, val] of Object.entries(tracked)) {
        if (String(val) !== String(existing[field])) {
          logAudit(db, {
            recordId: id,
            moduleName: 'Supplier Stock',
            fieldChanged: field,
            previousValue: existing[field],
            newValue: val,
            adminUser: req.currentUser.username,
            reason: reason || 'Manual supplier stock/financial edit'
          });
        }
      }
    });
    res.json({ success: true, message: 'Supplier stock record updated successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
