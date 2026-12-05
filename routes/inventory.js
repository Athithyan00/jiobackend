const express = require('express');
const router = express.Router();
const { getDb, nowISO, insertRecord, logAudit, runInTransaction } = require('../db/database');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { generateTransactionCode, normalizeDateTime, recalculateOwnerStock } = require('../utils/stockHelpers');

function numericId(value) { return Number(value); }
function errMessage(error) { return error.code === 11000 ? 'A record with this name or code already exists.' : error.message; }

router.get('/categories', requireAuth, async (req, res, next) => {
  try { res.json(await getDb().collection('categories').find({}).sort({ id: 1 }).toArray()); }
  catch (error) { next(error); }
});

router.post('/categories', requirePermission('manage_categories'), async (req, res) => {
  try {
    const { name, code, description = '', low_stock_threshold = 10 } = req.body || {};
    if (!name || !code) return res.status(400).json({ error: 'Category name and code are required.' });
    const now = nowISO();
    const id = await insertRecord(getDb(), 'categories', {
      name: String(name).trim(), code: String(code).trim().toUpperCase(), description,
      low_stock_threshold: Number(low_stock_threshold), is_active: 1, created_at: now, updated_at: now
    });
    await logAudit(getDb(), { recordId: id, moduleName: 'Categories', fieldChanged: 'created', newValue: name, adminUser: req.currentUser.username, reason: 'Created category' });
    res.status(201).json({ id, message: 'Category created successfully.' });
  } catch (error) { res.status(400).json({ error: errMessage(error) }); }
});

router.put('/categories/:id', requirePermission('manage_categories'), async (req, res) => {
  try {
    const db = getDb(); const id = numericId(req.params.id); const body = req.body || {};
    const existing = await db.collection('categories').findOne({ id });
    if (!existing) return res.status(404).json({ error: 'Category not found.' });
    const fields = ['name', 'code', 'description', 'low_stock_threshold', 'is_active'];
    const changes = {};
    for (const field of fields) if (body[field] !== undefined) changes[field] = field === 'low_stock_threshold' ? Number(body[field]) : body[field];
    if (changes.name) changes.name = String(changes.name).trim();
    if (changes.code) changes.code = String(changes.code).trim().toUpperCase();
    changes.updated_at = nowISO();
    await db.collection('categories').updateOne({ id }, { $set: changes });
    for (const field of fields) if (changes[field] !== undefined && changes[field] !== existing[field]) {
      await logAudit(db, { recordId: id, moduleName: 'Categories', fieldChanged: field, previousValue: existing[field], newValue: changes[field], adminUser: req.currentUser.username, reason: body.reason || 'Updated category' });
    }
    res.json({ success: true, message: 'Category updated successfully.' });
  } catch (error) { res.status(400).json({ error: errMessage(error) }); }
});

router.get('/products', requireAuth, async (req, res, next) => {
  try {
    const db = getDb(); const filter = {};
    if (req.query.category_id) filter.category_id = Number(req.query.category_id);
    if (req.query.search) filter.$or = [
      { name: { $regex: String(req.query.search), $options: 'i' } },
      { product_code: { $regex: String(req.query.search), $options: 'i' } }
    ];
    const [products, categories, stockRows] = await Promise.all([
      db.collection('products').find(filter).sort({ id: 1 }).toArray(),
      db.collection('categories').find({}).toArray(),
      db.collection('owner_stock_records').find({}).toArray()
    ]);
    const catMap = new Map(categories.map((row) => [row.id, row]));
    const stockMap = new Map(stockRows.map((row) => [row.product_id, row]));
    res.json(products.map((product) => ({
      ...product, category_name: catMap.get(product.category_id)?.name || '',
      category_code: catMap.get(product.category_id)?.code || '',
      available_stock: stockMap.get(product.id)?.available_stock || 0
    })));
  } catch (error) { next(error); }
});

router.post('/products', requirePermission('manage_products'), async (req, res) => {
  try {
    const { product_code, name, category_id, unit = 'PCS', default_price = 0, low_stock_threshold, remarks = '', opening_stock = 0 } = req.body || {};
    if (!product_code || !name || !category_id) return res.status(400).json({ error: 'Product code, name, and category are required.' });
    const db = getDb(); const now = nowISO(); const category = await db.collection('categories').findOne({ id: Number(category_id) });
    if (!category) return res.status(400).json({ error: 'Category not found.' });
    const threshold = Number(low_stock_threshold ?? category.low_stock_threshold ?? 10);
    const opening = Number(opening_stock) || 0;
    const id = await runInTransaction(async (database, session) => {
      const productId = await insertRecord(database, 'products', {
        product_code: String(product_code).trim(), name: String(name).trim(), category_id: category.id,
        unit, default_price: Number(default_price), low_stock_threshold: threshold,
        remarks, is_active: 1, created_at: now, updated_at: now
      }, session);
      await insertRecord(database, 'owner_stock_records', {
        product_id: productId, category_id: category.id, opening_stock: opening,
        stock_in: 0, stock_out: 0, reversals: 0, available_stock: opening,
        low_stock_threshold: threshold, manual_override: 0, remarks: '', created_at: now, updated_at: now
      }, session);
      await logAudit(database, { recordId: productId, moduleName: 'Products', fieldChanged: 'created', newValue: name, adminUser: req.currentUser.username, reason: 'Created product' }, session);
      return productId;
    });
    res.status(201).json({ id, message: 'Product created successfully.' });
  } catch (error) { res.status(400).json({ error: errMessage(error) }); }
});

router.put('/products/:id', requirePermission('manage_products'), async (req, res) => {
  try {
    const db = getDb(); const id = numericId(req.params.id); const body = req.body || {};
    const existing = await db.collection('products').findOne({ id });
    if (!existing) return res.status(404).json({ error: 'Product not found.' });
    const fields = ['product_code', 'name', 'category_id', 'unit', 'default_price', 'low_stock_threshold', 'remarks', 'is_active'];
    const changes = {};
    for (const field of fields) if (body[field] !== undefined) changes[field] = ['category_id', 'default_price', 'low_stock_threshold'].includes(field) ? Number(body[field]) : body[field];
    changes.updated_at = nowISO();
    if (changes.category_id !== undefined) {
      const category = await db.collection('categories').findOne({ id: changes.category_id });
      if (!category) return res.status(400).json({ error: 'Category not found.' });
    }
    await db.collection('products').updateOne({ id }, { $set: changes });
    const ownerStock = await db.collection('owner_stock_records').findOne({ product_id: id });
    if (ownerStock) {
      const stockChanges = { updated_at: changes.updated_at };
      if (changes.low_stock_threshold !== undefined) stockChanges.low_stock_threshold = changes.low_stock_threshold;
      if (changes.category_id !== undefined) stockChanges.category_id = changes.category_id;
      if (body.opening_stock !== undefined) {
        stockChanges.opening_stock = Number(body.opening_stock);
        if (!ownerStock.manual_override) stockChanges.available_stock = stockChanges.opening_stock + Number(ownerStock.stock_in || 0) - Number(ownerStock.stock_out || 0);
      }
      await db.collection('owner_stock_records').updateOne({ id: ownerStock.id }, { $set: stockChanges });
    }
    if (changes.category_id !== undefined) await db.collection('supplier_stock_records').updateMany({ product_id: id }, { $set: { category_id: changes.category_id, updated_at: changes.updated_at } });
    for (const field of fields) if (changes[field] !== undefined && changes[field] !== existing[field]) {
      await logAudit(db, { recordId: id, moduleName: 'Products', fieldChanged: field, previousValue: existing[field], newValue: changes[field], adminUser: req.currentUser.username, reason: body.reason || 'Updated product' });
    }
    res.json({ success: true, message: 'Product updated successfully.' });
  } catch (error) { res.status(400).json({ error: errMessage(error) }); }
});

router.get('/owner-stock', requireAuth, async (req, res, next) => {
  try {
    const db = getDb(); const filter = {};
    if (req.query.category_id) filter.category_id = Number(req.query.category_id);
    const [records, products, categories] = await Promise.all([
      db.collection('owner_stock_records').find(filter).sort({ id: 1 }).toArray(),
      db.collection('products').find({}).toArray(), db.collection('categories').find({}).toArray()
    ]);
    const productMap = new Map(products.map((row) => [row.id, row])); const categoryMap = new Map(categories.map((row) => [row.id, row]));
    const search = String(req.query.search || '').toLowerCase();
    const rows = records.map((record) => {
      const product = productMap.get(record.product_id) || {}; const category = categoryMap.get(record.category_id) || {};
      return { ...record, product_code: product.product_code || '', product_name: product.name || '', category_name: category.name || '', category_code: category.code || '' };
    }).filter((row) => !search || `${row.product_code} ${row.product_name} ${row.category_name}`.toLowerCase().includes(search));
    const categorySummary = categories.map((category) => {
      const subset = records.filter((record) => record.category_id === category.id);
      return { category_id: category.id, category_name: category.name, total_products: subset.length,
        available_stock: subset.reduce((sum, record) => sum + Number(record.available_stock || 0), 0),
        low_stock_count: subset.filter((record) => Number(record.available_stock || 0) <= Number(record.low_stock_threshold || 0)).length };
    });
    res.json({ records: rows, categorySummary });
  } catch (error) { next(error); }
});

router.put('/owner-stock/:id', requirePermission('manage_owner_stock'), async (req, res) => {
  try {
    const db = getDb(); const id = numericId(req.params.id); const body = req.body || {};
    const existing = await db.collection('owner_stock_records').findOne({ id });
    if (!existing) return res.status(404).json({ error: 'Owner stock record not found.' });
    const updates = {}; for (const field of ['opening_stock', 'low_stock_threshold', 'available_stock', 'remarks']) if (body[field] !== undefined) updates[field] = ['opening_stock', 'low_stock_threshold', 'available_stock'].includes(field) ? Number(body[field]) : body[field];
    updates.manual_override = body.available_stock !== undefined ? 1 : 0; updates.updated_at = nowISO();
    await db.collection('owner_stock_records').updateOne({ id }, { $set: updates });
    for (const [field, value] of Object.entries(updates)) if (value !== existing[field]) await logAudit(db, { recordId: id, moduleName: 'Owner Stock', fieldChanged: field, previousValue: existing[field], newValue: value, adminUser: req.currentUser.username, reason: body.reason || 'Manual update' });
    if (updates.low_stock_threshold !== undefined) await db.collection('products').updateOne({ id: existing.product_id }, { $set: { low_stock_threshold: updates.low_stock_threshold, updated_at: updates.updated_at } });
    res.json({ success: true, message: 'Owner Stock updated successfully.' });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

async function createOwnerTransaction(req, res, direction) {
  try {
    const { product_id, quantity, amount = 0, transaction_date, remarks = '', reason = '' } = req.body || {};
    const qty = Number(quantity); if (!product_id || !Number.isInteger(qty) || qty <= 0) return res.status(400).json({ error: 'Valid product and positive quantity are required.' });
    const db = getDb(); const now = nowISO();
    const result = await runInTransaction(async (database, session) => {
      const product = await database.collection('products').findOne({ id: Number(product_id), is_active: 1 }, { session });
      if (!product) throw new Error('Product not found.');
      let record = await database.collection('owner_stock_records').findOne({ product_id: product.id }, { session });
      if (!record) {
        const threshold = Number(product.low_stock_threshold || 10);
        const id = await insertRecord(database, 'owner_stock_records', { product_id: product.id, category_id: product.category_id, opening_stock: 0, stock_in: 0, stock_out: 0, reversals: 0, available_stock: 0, low_stock_threshold: threshold, manual_override: 0, remarks: '', created_at: now, updated_at: now }, session);
        record = await database.collection('owner_stock_records').findOne({ id }, { session });
      }
      if (direction === 'OUT' && Number(record.available_stock) < qty) throw new Error('Insufficient owner stock available.');
      const transactionCode = await generateTransactionCode(database);
      const type = direction === 'IN' ? 'OWNER_STOCK_IN' : 'OWNER_STOCK_OUT';
      const txId = await insertRecord(database, 'stock_transactions', {
        transaction_code: transactionCode, transaction_date: normalizeDateTime(transaction_date), supplier_id: null,
        product_id: product.id, category_id: product.category_id, transaction_type: type, quantity: qty,
        amount: Number(amount), paid_amount: 0, pending_amount: 0, invoice_ref: '', reason,
        description: '', remarks, status: 'ACTIVE', reversed_transaction_id: null,
        created_by: req.currentUser.username, created_at: now, updated_at: now
      }, session);
      await insertRecord(database, 'stock_transaction_items', { transaction_id: txId, product_id: product.id, category_id: product.category_id, quantity: qty, unit_price: qty ? Number(amount) / qty : 0, total_price: Number(amount), remarks }, session);
      const updated = await recalculateOwnerStock(database, product.id, now, session);
      await logAudit(database, { recordId: txId, moduleName: 'Owner Stock', fieldChanged: `stock_${direction.toLowerCase()}`, previousValue: record.available_stock, newValue: updated.available_stock, adminUser: req.currentUser.username, reason: reason || remarks || `Owner stock ${direction.toLowerCase()}` }, session);
      return { transaction_id: txId, transaction_code: transactionCode, available_stock: updated.available_stock };
    });
    res.status(201).json({ success: true, message: `Owner Stock ${direction} recorded successfully.`, ...result });
  } catch (error) { res.status(400).json({ error: error.message }); }
}

router.post('/owner-stock/in', requirePermission('manage_owner_stock'), (req, res) => createOwnerTransaction(req, res, 'IN'));
router.post('/owner-stock/out', requirePermission('manage_owner_stock'), (req, res) => createOwnerTransaction(req, res, 'OUT'));

module.exports = router;
