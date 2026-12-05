const express = require('express');
const router = express.Router();
const { getDb, nowISO, logAudit, runInTransaction } = require('../db/database');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { generateTransactionCode, normalizeDateTime, recalculateOwnerStock } = require('../utils/stockHelpers');

// --- CATEGORIES ---
router.get('/categories', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM categories ORDER BY id ASC').all();
  res.json(rows);
});

router.post('/categories', requirePermission('manage_categories'), (req, res) => {
  const { name, code, description, low_stock_threshold } = req.body || {};
  if (!name || !code) {
    return res.status(400).json({ error: 'Category name and code are required.' });
  }
  const now = nowISO();
  try {
    const id = runInTransaction((db) => {
      const info = db.prepare(`
        INSERT INTO categories (name, code, description, low_stock_threshold, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?)
      `).run(String(name).trim().toUpperCase(), String(code).trim().toUpperCase(), description || '', Number(low_stock_threshold ?? 10), now, now);

      logAudit(db, {
        recordId: info.lastInsertRowid,
        moduleName: 'Category Management',
        fieldChanged: 'created_category',
        previousValue: '',
        newValue: String(name).trim().toUpperCase(),
        adminUser: req.currentUser.username,
        reason: 'Created category'
      });
      return info.lastInsertRowid;
    });
    res.status(201).json({ id, message: 'Category created successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/categories/:id', requirePermission('manage_categories'), (req, res) => {
  const id = Number(req.params.id);
  const { name, code, description, low_stock_threshold, is_active, reason } = req.body || {};
  const now = nowISO();
  try {
    runInTransaction((db) => {
      const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
      if (!existing) throw new Error('Category not found.');

      const updates = {
        name: name !== undefined ? String(name).trim().toUpperCase() : existing.name,
        code: code !== undefined ? String(code).trim().toUpperCase() : existing.code,
        description: description !== undefined ? String(description) : existing.description,
        low_stock_threshold: low_stock_threshold !== undefined ? Number(low_stock_threshold) : existing.low_stock_threshold,
        is_active: is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active
      };

      db.prepare(`
        UPDATE categories
        SET name = ?, code = ?, description = ?, low_stock_threshold = ?, is_active = ?, updated_at = ?
        WHERE id = ?
      `).run(updates.name, updates.code, updates.description, updates.low_stock_threshold, updates.is_active, now, id);

      for (const field of Object.keys(updates)) {
        if (String(updates[field]) !== String(existing[field])) {
          logAudit(db, {
            recordId: id,
            moduleName: 'Category Management',
            fieldChanged: field,
            previousValue: existing[field],
            newValue: updates[field],
            adminUser: req.currentUser.username,
            reason: reason || 'Manual category edit'
          });
        }
      }
    });
    res.json({ success: true, message: 'Category updated successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- PRODUCTS ---
router.get('/products', requireAuth, (req, res) => {
  const db = getDb();
  const { category_id, search } = req.query;
  let sql = `
    SELECT p.*, c.name as category_name, c.code as category_code,
           COALESCE(o.available_stock, 0) as owner_available_stock
    FROM products p
    JOIN categories c ON p.category_id = c.id
    LEFT JOIN owner_stock_records o ON o.product_id = p.id
    WHERE 1=1
  `;
  const params = [];
  if (category_id) {
    sql += ' AND p.category_id = ?';
    params.push(Number(category_id));
  }
  if (search) {
    sql += ' AND (p.name LIKE ? OR p.product_code LIKE ? OR c.name LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q);
  }
  sql += ' ORDER BY c.id ASC, p.name ASC';
  res.json(db.prepare(sql).all(...params));
});

router.post('/products', requirePermission('manage_products'), (req, res) => {
  const { product_code, name, category_id, unit, default_price, low_stock_threshold, opening_stock, remarks } = req.body || {};
  if (!product_code || !name || !category_id) {
    return res.status(400).json({ error: 'Product code, name, and category are required.' });
  }
  const openQty = Math.max(0, Number(opening_stock || 0));
  const thresh = Math.max(0, Number(low_stock_threshold ?? 10));
  const now = nowISO();

  try {
    const id = runInTransaction((db) => {
      const cat = db.prepare('SELECT id FROM categories WHERE id = ?').get(Number(category_id));
      if (!cat) throw new Error('Invalid category.');

      const info = db.prepare(`
        INSERT INTO products (product_code, name, category_id, unit, default_price, low_stock_threshold, remarks, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        String(product_code).trim().toUpperCase(),
        String(name).trim(),
        Number(category_id),
        unit || 'PCS',
        Number(default_price || 0),
        thresh,
        remarks || '',
        now,
        now
      );

      db.prepare(`
        INSERT INTO owner_stock_records (product_id, category_id, opening_stock, stock_in, stock_out, reversals, available_stock, low_stock_threshold, manual_override, remarks, created_at, updated_at)
        VALUES (?, ?, ?, 0, 0, 0, ?, ?, 0, ?, ?, ?)
      `).run(info.lastInsertRowid, Number(category_id), openQty, openQty, thresh, remarks || '', now, now);

      logAudit(db, {
        recordId: info.lastInsertRowid,
        moduleName: 'Product Management',
        fieldChanged: 'created_product',
        previousValue: '',
        newValue: `${product_code} - ${name} (Opening: ${openQty})`,
        adminUser: req.currentUser.username,
        reason: 'Created new product'
      });

      return info.lastInsertRowid;
    });
    res.status(201).json({ id, message: 'Product created successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/products/:id', requirePermission('manage_products'), (req, res) => {
  const id = Number(req.params.id);
  const { product_code, name, category_id, unit, default_price, low_stock_threshold, remarks, is_active, reason } = req.body || {};
  const now = nowISO();

  try {
    runInTransaction((db) => {
      const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      if (!existing) throw new Error('Product not found.');

      const updates = {
        product_code: product_code !== undefined ? String(product_code).trim().toUpperCase() : existing.product_code,
        name: name !== undefined ? String(name).trim() : existing.name,
        category_id: category_id !== undefined ? Number(category_id) : existing.category_id,
        unit: unit !== undefined ? String(unit).trim() : existing.unit,
        default_price: default_price !== undefined ? Number(default_price) : existing.default_price,
        low_stock_threshold: low_stock_threshold !== undefined ? Number(low_stock_threshold) : existing.low_stock_threshold,
        remarks: remarks !== undefined ? String(remarks) : existing.remarks,
        is_active: is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active
      };

      db.prepare(`
        UPDATE products
        SET product_code = ?, name = ?, category_id = ?, unit = ?, default_price = ?, low_stock_threshold = ?, remarks = ?, is_active = ?, updated_at = ?
        WHERE id = ?
      `).run(
        updates.product_code,
        updates.name,
        updates.category_id,
        updates.unit,
        updates.default_price,
        updates.low_stock_threshold,
        updates.remarks,
        updates.is_active,
        now,
        id
      );

      db.prepare(`
        UPDATE owner_stock_records
        SET category_id = ?, low_stock_threshold = ?, updated_at = ?
        WHERE product_id = ?
      `).run(updates.category_id, updates.low_stock_threshold, now, id);

      for (const field of Object.keys(updates)) {
        if (String(updates[field]) !== String(existing[field])) {
          logAudit(db, {
            recordId: id,
            moduleName: 'Product Management',
            fieldChanged: field,
            previousValue: existing[field],
            newValue: updates[field],
            adminUser: req.currentUser.username,
            reason: reason || 'Manual product edit'
          });
        }
      }
    });
    res.json({ success: true, message: 'Product updated successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- OWNER STOCK ---
router.get('/owner-stock', requireAuth, (req, res) => {
  const db = getDb();
  const { category_id, search } = req.query;
  let sql = `
    SELECT o.*, p.product_code, p.name as product_name, p.unit, p.default_price,
           c.name as category_name, c.code as category_code
    FROM owner_stock_records o
    JOIN products p ON o.product_id = p.id
    JOIN categories c ON o.category_id = c.id
    WHERE 1=1
  `;
  const params = [];
  if (category_id) {
    sql += ' AND o.category_id = ?';
    params.push(Number(category_id));
  }
  if (search) {
    sql += ' AND (p.name LIKE ? OR p.product_code LIKE ? OR c.name LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q);
  }
  sql += ' ORDER BY c.id ASC, p.name ASC';
  const records = db.prepare(sql).all(...params);

  const categorySummary = db.prepare(`
    SELECT c.id as category_id, c.name as category_name, c.code as category_code,
           COALESCE(SUM(o.opening_stock), 0) as opening_stock,
           COALESCE(SUM(o.stock_in), 0) as total_stock_in,
           COALESCE(SUM(o.stock_out), 0) as total_stock_out,
           COALESCE(SUM(o.available_stock), 0) as available_stock,
           MAX(o.updated_at) as last_updated_date,
           SUM(CASE WHEN o.available_stock <= o.low_stock_threshold THEN 1 ELSE 0 END) as low_stock_count
    FROM categories c
    LEFT JOIN owner_stock_records o ON o.category_id = c.id
    GROUP BY c.id
    ORDER BY c.id ASC
  `).all();

  res.json({ records, categorySummary });
});

router.put('/owner-stock/:id', requirePermission('manage_owner_stock'), (req, res) => {
  const id = Number(req.params.id);
  const {
    opening_stock,
    stock_in,
    stock_out,
    available_stock,
    low_stock_threshold,
    remarks,
    manual_override,
    reason
  } = req.body || {};
  const now = nowISO();

  try {
    runInTransaction((db) => {
      const existing = db.prepare('SELECT * FROM owner_stock_records WHERE id = ?').get(id);
      if (!existing) throw new Error('Owner stock record not found.');

      const newOpening = opening_stock !== undefined ? Number(opening_stock) : existing.opening_stock;
      const newIn = stock_in !== undefined ? Number(stock_in) : existing.stock_in;
      const newOut = stock_out !== undefined ? Number(stock_out) : existing.stock_out;
      const newThresh = low_stock_threshold !== undefined ? Number(low_stock_threshold) : existing.low_stock_threshold;
      const newRemarks = remarks !== undefined ? String(remarks) : existing.remarks;

      let newAvailable;
      let isOverride = manual_override ? 1 : 0;
      if (manual_override && available_stock !== undefined) {
        newAvailable = Number(available_stock);
      } else {
        newAvailable = newOpening + newIn - newOut + Number(existing.reversals || 0);
        // If user explicitly passed available_stock different from formula without manual_override flag, treat as controlled override
        if (available_stock !== undefined && Number(available_stock) !== newAvailable) {
          newAvailable = Number(available_stock);
          isOverride = 1;
        }
      }

      if (newAvailable < 0 || newOpening < 0 || newIn < 0 || newOut < 0) {
        throw new Error('Negative stock is not allowed.');
      }

      db.prepare(`
        UPDATE owner_stock_records
        SET opening_stock = ?, stock_in = ?, stock_out = ?, available_stock = ?,
            low_stock_threshold = ?, manual_override = ?, remarks = ?, updated_at = ?
        WHERE id = ?
      `).run(newOpening, newIn, newOut, newAvailable, newThresh, isOverride, newRemarks, now, id);

      // Sync product threshold too
      db.prepare('UPDATE products SET low_stock_threshold = ?, updated_at = ? WHERE id = ?').run(newThresh, now, existing.product_id);

      const tracked = {
        opening_stock: newOpening,
        stock_in: newIn,
        stock_out: newOut,
        available_stock: newAvailable,
        low_stock_threshold: newThresh,
        remarks: newRemarks
      };
      for (const [field, val] of Object.entries(tracked)) {
        if (String(val) !== String(existing[field])) {
          logAudit(db, {
            recordId: id,
            moduleName: 'Owner Stock',
            fieldChanged: field,
            previousValue: existing[field],
            newValue: val,
            adminUser: req.currentUser.username,
            reason: reason || 'Manual Owner Stock correction'
          });
        }
      }
    });
    res.json({ success: true, message: 'Owner Stock updated successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- OWNER STOCK IN ---
router.post('/owner-stock/in', requirePermission('manage_owner_stock'), (req, res) => {
  const {
    category_id,
    product_id,
    quantity,
    transaction_date,
    supplier_id,
    invoice_ref,
    amount,
    remarks
  } = req.body || {};

  const qty = Number(quantity);
  if (!product_id || !qty || qty <= 0) {
    return res.status(400).json({ error: 'Valid product and positive quantity are required.' });
  }

  const now = nowISO();
  const txDate = normalizeDateTime(transaction_date);

  try {
    const result = runInTransaction((db) => {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(product_id));
      if (!product) throw new Error('Product not found.');
      const catId = category_id ? Number(category_id) : product.category_id;

      // Ensure owner_stock_records row exists
      let ownerRec = db.prepare('SELECT * FROM owner_stock_records WHERE product_id = ?').get(product.id);
      if (!ownerRec) {
        db.prepare(`
          INSERT INTO owner_stock_records (product_id, category_id, opening_stock, stock_in, stock_out, reversals, available_stock, low_stock_threshold, manual_override, remarks, created_at, updated_at)
          VALUES (?, ?, 0, 0, 0, 0, 0, ?, 0, '', ?, ?)
        `).run(product.id, catId, product.low_stock_threshold, now, now);
      }

      const txCode = generateTransactionCode(db);
      const amt = Number(amount || 0);
      // Note: Owner Stock IN keeps supplier_id NULL in stock_transactions if we want supplier stock separate,
      // OR if supplier_id is provided as optional reference, we store it in description/invoice_ref or supplier_id?
      // Wait: Prompt says "Show Supplier Name for supplier-related transactions. Show Owner Stock when no supplier is linked."
      // And "Do not automatically add Supplier Stock to Owner Stock. If stock is actually received into Owner Stock, Admin must separately create an Owner Stock IN transaction."
      // Keeping supplier_id as optional reference (if provided, link supplier_id for display, while transaction_type = 'OWNER_STOCK_IN' ensures it only affects Owner Stock and NOT Supplier Stock!).
      const optSupplierId = supplier_id ? Number(supplier_id) : null;

      const info = db.prepare(`
        INSERT INTO stock_transactions (
          transaction_code, transaction_date, supplier_id, product_id, category_id,
          transaction_type, quantity, amount, paid_amount, pending_amount,
          invoice_ref, reason, description, remarks, status, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'OWNER_STOCK_IN', ?, ?, 0, 0, ?, 'Stock Received', 'Owner Stock IN', ?, 'ACTIVE', ?, ?, ?)
      `).run(
        txCode,
        txDate,
        optSupplierId,
        product.id,
        catId,
        qty,
        amt,
        invoice_ref || '',
        remarks || '',
        req.currentUser.username,
        now,
        now
      );

      db.prepare(`
        INSERT INTO stock_transaction_items (transaction_id, product_id, category_id, quantity, unit_price, total_price, remarks)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(info.lastInsertRowid, product.id, catId, qty, qty > 0 ? amt / qty : 0, amt, remarks || '');

      // Recalculate owner stock (only OWNER_STOCK_IN / OWNER_STOCK_OUT / STOCK_ADJUSTMENT where supplier_id IS NULL?
      // Wait: if optSupplierId is set on OWNER_STOCK_IN, recalculateOwnerStock must count OWNER_STOCK_IN regardless of supplier_id!)
      const prevRec = db.prepare('SELECT * FROM owner_stock_records WHERE product_id = ?').get(product.id);
      const updated = recalculateOwnerStock(db, product.id, now);
      const available = updated ? updated.available_stock : (prevRec?.available_stock || 0);

      logAudit(db, {
        recordId: info.lastInsertRowid,
        moduleName: 'Owner Stock IN',
        fieldChanged: 'stock_in',
        previousValue: prevRec?.available_stock || 0,
        newValue: available,
        adminUser: req.currentUser.username,
        reason: remarks || `Owner Stock IN +${qty} (${txCode})`
      });

      return { transaction_id: info.lastInsertRowid, transaction_code: txCode, available_stock: available };
    });

    res.status(201).json({ success: true, message: 'Owner Stock IN recorded successfully.', ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- OWNER STOCK OUT ---
router.post('/owner-stock/out', requirePermission('manage_owner_stock'), (req, res) => {
  const {
    category_id,
    product_id,
    quantity,
    transaction_date,
    reason,
    description,
    remarks
  } = req.body || {};

  const qty = Number(quantity);
  if (!product_id || !qty || qty <= 0) {
    return res.status(400).json({ error: 'Valid product and positive quantity are required.' });
  }

  const now = nowISO();
  const txDate = normalizeDateTime(transaction_date);

  try {
    const result = runInTransaction((db) => {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(product_id));
      if (!product) throw new Error('Product not found.');
      const catId = category_id ? Number(category_id) : product.category_id;

      const rec = db.prepare('SELECT * FROM owner_stock_records WHERE product_id = ?').get(product.id);
      if (!rec) throw new Error('Owner stock record not found.');
      if (Number(rec.available_stock) < qty) {
        throw new Error(`Insufficient Owner Stock. Available: ${rec.available_stock}, Requested OUT: ${qty}. Negative stock is prevented.`);
      }

      const txCode = generateTransactionCode(db);
      const info = db.prepare(`
        INSERT INTO stock_transactions (
          transaction_code, transaction_date, supplier_id, product_id, category_id,
          transaction_type, quantity, amount, paid_amount, pending_amount,
          invoice_ref, reason, description, remarks, status, created_by, created_at, updated_at
        ) VALUES (?, ?, NULL, ?, ?, 'OWNER_STOCK_OUT', ?, 0, 0, 0, '', ?, ?, ?, 'ACTIVE', ?, ?, ?)
      `).run(
        txCode,
        txDate,
        product.id,
        catId,
        qty,
        reason || 'Internal Usage',
        description || '',
        remarks || '',
        req.currentUser.username,
        now,
        now
      );

      db.prepare(`
        INSERT INTO stock_transaction_items (transaction_id, product_id, category_id, quantity, unit_price, total_price, remarks)
        VALUES (?, ?, ?, ?, 0, 0, ?)
      `).run(info.lastInsertRowid, product.id, catId, qty, remarks || '');

      const updated = recalculateOwnerStock(db, product.id, now);
      const available = updated ? updated.available_stock : rec.available_stock;

      logAudit(db, {
        recordId: info.lastInsertRowid,
        moduleName: 'Owner Stock OUT',
        fieldChanged: 'stock_out',
        previousValue: rec.available_stock,
        newValue: available,
        adminUser: req.currentUser.username,
        reason: `${reason || 'Internal Usage'}: ${remarks || txCode}`
      });

      return { transaction_id: info.lastInsertRowid, transaction_code: txCode, available_stock: available };
    });

    res.status(201).json({ success: true, message: 'Owner Stock OUT recorded successfully.', ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
