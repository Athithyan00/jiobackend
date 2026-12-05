const express = require('express');
const router = express.Router();
const { getDb, nowISO, logAudit, runInTransaction } = require('../db/database');
const { requireAuth, requirePermission } = require('../middleware/auth');
const {
  generateTransactionCode,
  normalizeDateTime,
  recalculateOwnerStock,
  recalculateSupplierStock
} = require('../utils/stockHelpers');

// List transactions with full filtering
router.get('/transactions', requireAuth, (req, res) => {
  const db = getDb();
  const { search, date, from, to, supplier_id, category_id, product_id, transaction_type, status } = req.query;

  let sql = `
    SELECT t.*,
           COALESCE(s.name, 'Owner Stock') as supplier_name,
           p.name as product_name,
           p.product_code,
           c.name as category_name
    FROM stock_transactions t
    LEFT JOIN suppliers s ON t.supplier_id = s.id
    JOIN products p ON t.product_id = p.id
    JOIN categories c ON t.category_id = c.id
    WHERE 1=1
  `;
  const params = [];

  if (date) {
    sql += ' AND date(t.transaction_date) = date(?)';
    params.push(date);
  }
  if (from) {
    sql += ' AND date(t.transaction_date) >= date(?)';
    params.push(from);
  }
  if (to) {
    sql += ' AND date(t.transaction_date) <= date(?)';
    params.push(to);
  }
  if (supplier_id === 'OWNER') {
    sql += ' AND t.supplier_id IS NULL';
  } else if (supplier_id) {
    sql += ' AND t.supplier_id = ?';
    params.push(Number(supplier_id));
  }
  if (category_id) {
    sql += ' AND t.category_id = ?';
    params.push(Number(category_id));
  }
  if (product_id) {
    sql += ' AND t.product_id = ?';
    params.push(Number(product_id));
  }
  if (transaction_type) {
    sql += ' AND t.transaction_type = ?';
    params.push(transaction_type);
  }
  if (status) {
    sql += ' AND t.status = ?';
    params.push(status);
  }
  if (search) {
    sql += ' AND (t.transaction_code LIKE ? OR p.name LIKE ? OR COALESCE(s.name, "Owner Stock") LIKE ? OR t.remarks LIKE ? OR t.invoice_ref LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q, q, q);
  }

  sql += ' ORDER BY t.transaction_date DESC, t.id DESC';
  res.json(db.prepare(sql).all(...params));
});

// Get single transaction details
router.get('/transactions/:id', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const tx = db.prepare(`
    SELECT t.*,
           COALESCE(s.name, 'Owner Stock') as supplier_name,
           p.name as product_name,
           p.product_code,
           c.name as category_name
    FROM stock_transactions t
    LEFT JOIN suppliers s ON t.supplier_id = s.id
    JOIN products p ON t.product_id = p.id
    JOIN categories c ON t.category_id = c.id
    WHERE t.id = ?
  `).get(id);

  if (!tx) return res.status(404).json({ error: 'Transaction not found.' });

  const items = db.prepare(`
    SELECT ti.*, p.name as product_name, p.product_code, c.name as category_name
    FROM stock_transaction_items ti
    JOIN products p ON ti.product_id = p.id
    JOIN categories c ON ti.category_id = c.id
    WHERE ti.transaction_id = ?
  `).all(id);

  const audits = db.prepare(`
    SELECT * FROM audit_logs WHERE record_id = ? AND module_name LIKE '%Transaction%' ORDER BY changed_at DESC, id DESC
  `).all(String(id));

  res.json({ transaction: tx, items, audits });
});

// Manual Edit Transaction (Admin / permitted user)
router.put('/transactions/:id', requirePermission('manage_transactions'), (req, res) => {
  const id = Number(req.params.id);
  const {
    transaction_date,
    quantity,
    amount,
    paid_amount,
    pending_amount,
    invoice_ref,
    reason,
    description,
    remarks,
    audit_reason
  } = req.body || {};
  const now = nowISO();

  try {
    runInTransaction((db) => {
      const existing = db.prepare('SELECT * FROM stock_transactions WHERE id = ?').get(id);
      if (!existing) throw new Error('Transaction not found.');
      if (existing.status === 'REVERSED') {
        throw new Error('Cannot edit a reversed transaction.');
      }

      const newDate = transaction_date !== undefined ? normalizeDateTime(transaction_date) : existing.transaction_date;
      const newQty = quantity !== undefined ? Number(quantity) : existing.quantity;
      if (newQty <= 0 && existing.transaction_type !== 'STOCK_ADJUSTMENT') {
        throw new Error('Quantity must be greater than zero.');
      }
      const newAmt = amount !== undefined ? Number(amount) : existing.amount;
      const newPaid = paid_amount !== undefined ? Number(paid_amount) : existing.paid_amount;
      const newPending = pending_amount !== undefined ? Number(pending_amount) : Math.max(0, newAmt - newPaid);
      const newInvoice = invoice_ref !== undefined ? String(invoice_ref) : existing.invoice_ref;
      const newReason = reason !== undefined ? String(reason) : existing.reason;
      const newDesc = description !== undefined ? String(description) : existing.description;
      const newRemarks = remarks !== undefined ? String(remarks) : existing.remarks;

      db.prepare(`
        UPDATE stock_transactions
        SET transaction_date = ?, quantity = ?, amount = ?, paid_amount = ?, pending_amount = ?,
            invoice_ref = ?, reason = ?, description = ?, remarks = ?, updated_at = ?
        WHERE id = ?
      `).run(newDate, newQty, newAmt, newPaid, newPending, newInvoice, newReason, newDesc, newRemarks, now, id);

      db.prepare(`
        UPDATE stock_transaction_items
        SET quantity = ?, total_price = ?, unit_price = ?, remarks = ?
        WHERE transaction_id = ?
      `).run(newQty, newAmt, newQty > 0 ? newAmt / newQty : 0, newRemarks, id);

      // Recalculate affected stock
      if (existing.transaction_type === 'OWNER_STOCK_IN' || existing.transaction_type === 'OWNER_STOCK_OUT' || (existing.transaction_type === 'STOCK_ADJUSTMENT' && !existing.supplier_id)) {
        const updatedOwner = recalculateOwnerStock(db, existing.product_id, now);
        if (updatedOwner && updatedOwner.available_stock < 0) {
          throw new Error('Edit would result in negative Owner Stock.');
        }
      } else if (existing.supplier_id && (existing.transaction_type === 'SUPPLIER_STOCK_IN' || existing.transaction_type === 'SUPPLIER_STOCK_OUT')) {
        const updatedSup = recalculateSupplierStock(db, existing.supplier_id, existing.product_id, now);
        if (updatedSup && updatedSup.available_stock < 0) {
          throw new Error('Edit would result in negative Supplier Stock.');
        }
        if (existing.transaction_type === 'SUPPLIER_STOCK_IN') {
          const updatedOwner = recalculateOwnerStock(db, existing.product_id, now);
          if (updatedOwner && updatedOwner.available_stock < 0) {
            throw new Error('Edit would result in negative Owner Stock.');
          }
        }
        // Update linked payment record if any
        db.prepare(`
          UPDATE payments
          SET total_amount = ?, paid_amount = ?, pending_amount = ?, payment_date = ?, remarks = ?, updated_at = ?
          WHERE transaction_id = ?
        `).run(newAmt, newPaid, newPending, newDate, newRemarks, now, id);
      }

      const tracked = {
        transaction_date: newDate,
        quantity: newQty,
        amount: newAmt,
        paid_amount: newPaid,
        pending_amount: newPending,
        invoice_ref: newInvoice,
        reason: newReason,
        description: newDesc,
        remarks: newRemarks
      };

      for (const [field, val] of Object.entries(tracked)) {
        if (String(val) !== String(existing[field])) {
          logAudit(db, {
            recordId: id,
            moduleName: 'Transaction History',
            fieldChanged: field,
            previousValue: existing[field],
            newValue: val,
            adminUser: req.currentUser.username,
            reason: audit_reason || 'Manual transaction edit'
          });
        }
      }
    });

    res.json({ success: true, message: 'Transaction updated successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Controlled Reversal of a Transaction (never silently deletes!)
router.post('/transactions/:id/reverse', requirePermission('manage_transactions'), (req, res) => {
  const id = Number(req.params.id);
  const { reason } = req.body || {};
  const now = nowISO();

  try {
    const result = runInTransaction((db) => {
      const orig = db.prepare('SELECT * FROM stock_transactions WHERE id = ?').get(id);
      if (!orig) throw new Error('Transaction not found.');
      if (orig.status === 'REVERSED') throw new Error('Transaction is already reversed.');
      if (orig.transaction_type === 'REVERSAL') throw new Error('Cannot reverse a reversal entry.');

      // Mark original as REVERSED
      db.prepare(`UPDATE stock_transactions SET status = 'REVERSED', updated_at = ? WHERE id = ?`).run(now, id);

      // Insert explicit REVERSAL audit transaction
      const revCode = generateTransactionCode(db);
      const revInfo = db.prepare(`
        INSERT INTO stock_transactions (
          transaction_code, transaction_date, supplier_id, product_id, category_id,
          transaction_type, quantity, amount, paid_amount, pending_amount,
          invoice_ref, reason, description, remarks, status, reversed_transaction_id, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'REVERSAL', ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)
      `).run(
        revCode,
        now,
        orig.supplier_id,
        orig.product_id,
        orig.category_id,
        orig.quantity,
        orig.amount,
        orig.paid_amount,
        orig.pending_amount,
        orig.invoice_ref,
        reason || 'Transaction Reversal',
        `Reversal of ${orig.transaction_code}`,
        reason || `Reversed ${orig.transaction_code}`,
        orig.id,
        req.currentUser.username,
        now,
        now
      );

      // Recalculate stock
      if (orig.transaction_type === 'OWNER_STOCK_IN' || orig.transaction_type === 'OWNER_STOCK_OUT' || (orig.transaction_type === 'STOCK_ADJUSTMENT' && !orig.supplier_id)) {
        const updated = recalculateOwnerStock(db, orig.product_id, now);
        if (updated && updated.available_stock < 0) {
          throw new Error('Reversal would result in negative Owner Stock.');
        }
      } else if (orig.supplier_id) {
        const updatedSup = recalculateSupplierStock(db, orig.supplier_id, orig.product_id, now);
        if (updatedSup && updatedSup.available_stock < 0) {
          throw new Error('Reversal would result in negative Supplier Stock.');
        }
        if (orig.transaction_type === 'SUPPLIER_STOCK_IN') {
          recalculateOwnerStock(db, orig.product_id, now);
        }
      }

      logAudit(db, {
        recordId: orig.id,
        moduleName: 'Transaction History',
        fieldChanged: 'status',
        previousValue: 'ACTIVE',
        newValue: 'REVERSED',
        adminUser: req.currentUser.username,
        reason: reason || `Reversed via ${revCode}`
      });

      return { reversal_id: revInfo.lastInsertRowid, reversal_code: revCode };
    });

    res.json({ success: true, message: 'Transaction reversed safely. Audit record preserved.', ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
