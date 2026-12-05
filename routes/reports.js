const express = require('express');
const router = express.Router();
const { getDb, nowISO, insertRecord, logAudit, runInTransaction } = require('../db/database');
const { requireAuth, requirePermission, requireAdmin } = require('../middleware/auth');

const TABLES = ['users', 'categories', 'products', 'owner_stock_records', 'suppliers', 'supplier_stock_records', 'stock_transactions', 'stock_transaction_items', 'supplier_stock_history', 'payments', 'audit_logs', 'app_settings'];
const total = (rows, field) => rows.reduce((sum, row) => sum + Number(row[field] || 0), 0);
const day = (date) => String(date || '').slice(0, 10);
const inside = (value, from, to) => day(value) >= from && day(value) <= to;

async function upsertSetting(db, key, value, updatedAt, session) {
  const settings = db.collection('app_settings');
  const existing = await settings.findOne({ key }, { session });
  if (existing) {
    await settings.updateOne({ key }, { $set: { value: String(value), updated_at: updatedAt } }, { session });
    return existing.id;
  }
  return insertRecord(db, 'app_settings', { key, value: String(value), updated_at: updatedAt }, session);
}

async function readData(db) {
  const result = await Promise.all(TABLES.map((name) => db.collection(name).find({}, { projection: { _id: 0 } }).toArray()));
  return Object.fromEntries(TABLES.map((name, index) => [name, result[index]]));
}

function enrichTransactions(data, rows) {
  const supplierMap = new Map(data.suppliers.map((row) => [row.id, row]));
  const productMap = new Map(data.products.map((row) => [row.id, row]));
  const categoryMap = new Map(data.categories.map((row) => [row.id, row]));
  return rows.map((tx) => ({ ...tx, supplier_name: supplierMap.get(tx.supplier_id)?.name || 'Owner Stock', product_name: productMap.get(tx.product_id)?.name || '', product_code: productMap.get(tx.product_id)?.product_code || '', category_name: categoryMap.get(tx.category_id)?.name || '' }));
}

function periodReport(data, from, to, categoryId = null) {
  const appliesCategory = (row) => !categoryId || row.category_id === Number(categoryId);
  const txs = data.stock_transactions.filter(appliesCategory);
  const isOwnerIn = (t) => t.transaction_type === 'OWNER_STOCK_IN' && t.status === 'ACTIVE';
  const isOwnerOut = (t) => t.transaction_type === 'OWNER_STOCK_OUT' && t.status === 'ACTIVE';
  const isAdjustment = (t) => t.transaction_type === 'STOCK_ADJUSTMENT' && t.supplier_id == null && t.status === 'ACTIVE';
  const before = txs.filter((t) => day(t.transaction_date) < from);
  const inPeriod = txs.filter((t) => inside(t.transaction_date, from, to));
  const base = total(data.owner_stock_records.filter(appliesCategory), 'opening_stock');
  const opening = base + total(before.filter(isOwnerIn), 'quantity') - total(before.filter(isOwnerOut), 'quantity') + total(before.filter(isAdjustment), 'quantity');
  const adjust = total(inPeriod.filter(isAdjustment), 'quantity');
  const stockIn = total(inPeriod.filter(isOwnerIn), 'quantity') + Math.max(0, adjust);
  const stockOut = total(inPeriod.filter(isOwnerOut), 'quantity') + Math.max(0, -adjust);
  const supplierTx = inPeriod.filter((t) => t.supplier_id != null && ['SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT'].includes(t.transaction_type) && t.status === 'ACTIVE');
  const categories = data.categories.map((category) => {
    const stock = data.owner_stock_records.filter((r) => r.category_id === category.id);
    const categoryTx = data.stock_transactions.filter((t) => t.category_id === category.id);
    const previous = categoryTx.filter((t) => day(t.transaction_date) < from && t.status === 'ACTIVE');
    const period = categoryTx.filter((t) => inside(t.transaction_date, from, to) && t.status === 'ACTIVE');
    const open = total(stock, 'opening_stock') + total(previous.filter((t) => t.transaction_type === 'OWNER_STOCK_IN'), 'quantity') - total(previous.filter((t) => t.transaction_type === 'OWNER_STOCK_OUT'), 'quantity');
    const catIn = total(period.filter((t) => t.transaction_type === 'OWNER_STOCK_IN'), 'quantity');
    const catOut = total(period.filter((t) => t.transaction_type === 'OWNER_STOCK_OUT'), 'quantity');
    return { category_id: category.id, category_name: category.name, opening_stock: open, stock_in: catIn, stock_out: catOut, closing_stock: open + catIn - catOut, low_stock_count: stock.filter((r) => Number(r.available_stock) <= Number(r.low_stock_threshold)).length };
  }).filter((category) => !categoryId || category.category_id === Number(categoryId));
  const supplierSummaries = data.suppliers.map((supplier) => {
    const supplierTxs = supplierTx.filter((t) => t.supplier_id === supplier.id);
    const supplierStocks = data.supplier_stock_records.filter((r) => r.supplier_id === supplier.id);
    const stockFor = (name) => total(supplierStocks.filter((stock) => data.categories.find((c) => c.id === stock.category_id)?.name === name), 'available_stock');
    return { supplier_id: supplier.id, supplier_name: supplier.name, supplier_code: supplier.supplier_code,
      stock_in: total(supplierTxs.filter((t) => t.transaction_type === 'SUPPLIER_STOCK_IN'), 'quantity'),
      stock_out: total(supplierTxs.filter((t) => t.transaction_type === 'SUPPLIER_STOCK_OUT'), 'quantity'),
      total_amount: total(supplierTxs, 'amount'), paid_amount: total(supplierTxs, 'paid_amount'), pending_amount: total(supplierTxs, 'pending_amount'),
      jio_phone_stock: stockFor('JIO PHONE'), jio_ec_stock: stockFor('JIO EC'), jio_sim_stock: stockFor('JIO SIM') };
  });
  return {
    startDate: from, endDate: to,
    ownerStockSummary: { opening_stock: opening, stock_in: stockIn, stock_out: stockOut, closing_stock: opening + stockIn - stockOut },
    financialSummary: { total_amount: total(supplierTx, 'amount'), paid_amount: total(supplierTx, 'paid_amount'), pending_amount: total(supplierTx, 'pending_amount') },
    transactionCount: inPeriod.length, categorySummaries: categories, supplierSummaries,
    transactions: enrichTransactions(data, inPeriod.sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.id - a.id))
  };
}

router.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    const data = await readData(getDb()); const selectedDate = req.query.date || new Date().toISOString().slice(0, 10);
    const daily = data.stock_transactions.filter((tx) => day(tx.transaction_date) === selectedDate);
    const categories = data.categories.map((category) => {
      const records = data.owner_stock_records.filter((r) => r.category_id === category.id);
      return { category_id: category.id, category_name: category.name, category_code: category.code,
        available_stock: total(records, 'available_stock'), total_stock_in: total(records, 'stock_in'), total_stock_out: total(records, 'stock_out'),
        last_updated_date: records.map((r) => r.updated_at).sort().at(-1) || '', low_stock_count: records.filter((r) => Number(r.available_stock) <= Number(r.low_stock_threshold)).length };
    });
    const supplierRows = data.suppliers.map((supplier) => {
      const stock = data.supplier_stock_records.filter((r) => r.supplier_id === supplier.id);
      return { id: supplier.id, supplier_code: supplier.supplier_code, name: supplier.name, mobile: supplier.mobile, status: supplier.status,
        total_stock: total(stock, 'available_stock'), total_amount: total(stock, 'total_amount'), paid_amount: total(stock, 'paid_amount'),
        pending_amount: total(stock, 'pending_amount'), last_updated_date: stock.map((r) => r.updated_at).sort().at(-1) || supplier.updated_at };
    }).sort((a, b) => a.name.localeCompare(b.name));
    let recent = data.stock_transactions.slice().sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.id - a.id);
    if (req.query.filter_by_date === '1') recent = recent.filter((tx) => day(tx.transaction_date) === selectedDate);
    const ownerLow = data.owner_stock_records.filter((r) => Number(r.available_stock) <= Number(r.low_stock_threshold)).map((r) => ({ ...r, product_name: data.products.find((p) => p.id === r.product_id)?.name || '', product_code: data.products.find((p) => p.id === r.product_id)?.product_code || '', category_name: data.categories.find((c) => c.id === r.category_id)?.name || '' }));
    const supplierLow = data.supplier_stock_records.filter((r) => Number(r.available_stock) <= Number(r.low_stock_threshold)).map((r) => ({ ...r, supplier_name: data.suppliers.find((s) => s.id === r.supplier_id)?.name || '', product_name: data.products.find((p) => p.id === r.product_id)?.name || '', product_code: data.products.find((p) => p.id === r.product_id)?.product_code || '', category_name: data.categories.find((c) => c.id === r.category_id)?.name || '' }));
    const supplierStock = data.supplier_stock_records;
    res.json({ selectedDate, summaryCards: {
      total_owner_stock: total(data.owner_stock_records, 'available_stock'),
      total_suppliers: data.suppliers.filter((s) => s.status === 'ACTIVE').length,
      total_amount: total(supplierStock, 'total_amount'), paid_amount: total(supplierStock, 'paid_amount'), pending_amount: total(supplierStock, 'pending_amount'),
      date_owner_in: total(daily.filter((t) => t.transaction_type === 'OWNER_STOCK_IN' && t.status === 'ACTIVE'), 'quantity'),
      date_owner_out: total(daily.filter((t) => t.transaction_type === 'OWNER_STOCK_OUT' && t.status === 'ACTIVE'), 'quantity'),
      date_amount: total(daily.filter((t) => t.status === 'ACTIVE'), 'amount'), date_paid: total(daily.filter((t) => t.status === 'ACTIVE'), 'paid_amount'), date_pending: total(daily.filter((t) => t.status === 'ACTIVE'), 'pending_amount'), date_tx_count: daily.length
    }, categoryCards: categories, suppliers: supplierRows, recentTransactions: enrichTransactions(data, recent.slice(0, 25)), lowStockAlerts: { owner: ownerLow, supplier: supplierLow } });
  } catch (error) { next(error); }
});

router.get('/reports/daily', requirePermission('view_reports'), async (req, res, next) => {
  try { const date = req.query.date || new Date().toISOString().slice(0, 10); res.json({ reportType: 'Daily Report', selectedDate: date, ...periodReport(await readData(getDb()), date, date) }); }
  catch (error) { next(error); }
});
router.get('/reports/weekly', requirePermission('view_reports'), async (req, res, next) => {
  try { const from = req.query.start || new Date().toISOString().slice(0, 10); const to = req.query.end || from; res.json({ reportType: 'Weekly Report', ...periodReport(await readData(getDb()), from, to) }); }
  catch (error) { next(error); }
});
router.get('/reports/monthly', requirePermission('view_reports'), async (req, res, next) => {
  try {
    const now = new Date(); const year = Number(req.query.year || now.getFullYear()); const month = Number(req.query.month || now.getMonth() + 1);
    const from = `${year}-${String(month).padStart(2, '0')}-01`; const to = new Date(year, month, 0).toISOString().slice(0, 10);
    const previousFrom = new Date(year, month - 2, 1).toISOString().slice(0, 10); const previousTo = new Date(year, month - 1, 0).toISOString().slice(0, 10);
    const data = await readData(getDb());
    const current = periodReport(data, from, to); const previous = periodReport(data, previousFrom, previousTo);
    res.json({ reportType: 'Monthly Report', year, month, ...current, comparison: {
      previousPeriod: `${previousFrom} to ${previousTo}`,
      stock_in_diff: current.ownerStockSummary.stock_in - previous.ownerStockSummary.stock_in,
      stock_out_diff: current.ownerStockSummary.stock_out - previous.ownerStockSummary.stock_out,
      total_amount_diff: current.financialSummary.total_amount - previous.financialSummary.total_amount,
      paid_amount_diff: current.financialSummary.paid_amount - previous.financialSummary.paid_amount,
      pending_amount_diff: current.financialSummary.pending_amount - previous.financialSummary.pending_amount
    } });
  } catch (error) { next(error); }
});
router.get('/reports/custom', requirePermission('view_reports'), async (req, res, next) => {
  try { const from = req.query.from || '2000-01-01'; const to = req.query.to || '2099-12-31'; res.json({ reportType: 'Custom Date Range Report', ...periodReport(await readData(getDb()), from, to) }); }
  catch (error) { next(error); }
});

router.get('/reports/supplier', requirePermission('view_reports'), async (req, res, next) => {
  try {
    const db = getDb(); const supplierId = Number(req.query.supplier_id); const from = req.query.from || '2000-01-01'; const to = req.query.to || '2099-12-31';
    if (!supplierId) return res.status(400).json({ error: 'supplier_id is required.' });
    const data = await readData(db); const supplier = data.suppliers.find((row) => row.id === supplierId);
    if (!supplier) return res.status(404).json({ error: 'Supplier not found.' });
    const stockRecords = data.supplier_stock_records.filter((row) => row.supplier_id === supplierId).map((row) => ({ ...row, product_name: data.products.find((p) => p.id === row.product_id)?.name || '', product_code: data.products.find((p) => p.id === row.product_id)?.product_code || '', category_name: data.categories.find((c) => c.id === row.category_id)?.name || '' }));
    const transactions = enrichTransactions(data, data.stock_transactions.filter((tx) => tx.supplier_id === supplierId && inside(tx.transaction_date, from, to)).sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.id - a.id));
    const totals = Object.fromEntries(['available_stock', 'stock_in', 'stock_out', 'total_amount', 'paid_amount', 'pending_amount'].map((field) => [field === 'available_stock' ? 'total_stock' : field, total(stockRecords, field)]));
    res.json({ reportType: 'Supplier-Wise Report', from, to, supplier, totals, stockRecords, transactions });
  } catch (error) { next(error); }
});

router.get('/reports/category', requirePermission('view_reports'), async (req, res, next) => {
  try {
    const categoryId = Number(req.query.category_id); if (!categoryId) return res.status(400).json({ error: 'category_id is required.' });
    const from = req.query.from || '2000-01-01'; const to = req.query.to || '2099-12-31'; const data = await readData(getDb()); const category = data.categories.find((row) => row.id === categoryId);
    if (!category) return res.status(404).json({ error: 'Category not found.' });
    const supplierStock = data.supplier_stock_records.filter((r) => r.category_id === categoryId).map((r) => ({ supplier_name: data.suppliers.find((s) => s.id === r.supplier_id)?.name || '', product_name: data.products.find((p) => p.id === r.product_id)?.name || '', available_stock: r.available_stock, stock_in: r.stock_in, stock_out: r.stock_out, total_amount: r.total_amount, paid_amount: r.paid_amount, pending_amount: r.pending_amount }));
    res.json({ reportType: 'Category-Wise Report', category, supplierStock, ...periodReport(data, from, to, categoryId) });
  } catch (error) { next(error); }
});

router.get('/reports/financial', requirePermission('view_reports'), async (req, res, next) => {
  try {
    const from = req.query.from || '2000-01-01'; const to = req.query.to || '2099-12-31'; const data = await readData(getDb());
    const txs = data.stock_transactions.filter((t) => t.supplier_id != null && inside(t.transaction_date, from, to) && t.status === 'ACTIVE');
    const summary = { total_amount: total(txs, 'amount'), paid_amount: total(txs, 'paid_amount'), pending_amount: total(txs, 'pending_amount') };
    const supplierWise = data.suppliers.map((s) => { const rows = txs.filter((t) => t.supplier_id === s.id); return { supplier_id: s.id, supplier_name: s.name, supplier_code: s.supplier_code, total_amount: total(rows, 'amount'), paid_amount: total(rows, 'paid_amount'), pending_amount: total(rows, 'pending_amount') }; }).sort((a, b) => a.supplier_name.localeCompare(b.supplier_name));
    const byDate = new Map(); const byMonth = new Map();
    for (const tx of txs) { const d = day(tx.transaction_date); const m = d.slice(0, 7); for (const [map, key] of [[byDate, d], [byMonth, m]]) { const row = map.get(key) || { total_amount: 0, paid_amount: 0, pending_amount: 0 }; row.total_amount += Number(tx.amount || 0); row.paid_amount += Number(tx.paid_amount || 0); row.pending_amount += Number(tx.pending_amount || 0); map.set(key, row); } }
    const dateWise = [...byDate].map(([date, values]) => ({ date, ...values })).sort((a, b) => b.date.localeCompare(a.date));
    const monthlyPayments = [...byMonth].map(([month, values]) => ({ month, ...values })).sort((a, b) => b.month.localeCompare(a.month));
    res.json({ reportType: 'Financial Report', from, to, summary, supplierWise, dateWise, monthlyPayments });
  } catch (error) { next(error); }
});

router.get('/reports/low-stock', requireAuth, async (req, res, next) => {
  try {
    const data = await readData(getDb());
    const ownerLow = data.owner_stock_records.filter((r) => Number(r.available_stock) <= Number(r.low_stock_threshold)).map((r) => ({ ...r, product_name: data.products.find((p) => p.id === r.product_id)?.name || '', product_code: data.products.find((p) => p.id === r.product_id)?.product_code || '', category_name: data.categories.find((c) => c.id === r.category_id)?.name || '' }));
    const supplierLow = data.supplier_stock_records.filter((r) => Number(r.available_stock) <= Number(r.low_stock_threshold)).map((r) => ({ ...r, supplier_name: data.suppliers.find((s) => s.id === r.supplier_id)?.name || '', product_name: data.products.find((p) => p.id === r.product_id)?.name || '', product_code: data.products.find((p) => p.id === r.product_id)?.product_code || '', category_name: data.categories.find((c) => c.id === r.category_id)?.name || '' }));
    res.json({ ownerLow, supplierLow });
  } catch (error) { next(error); }
});

router.get('/audit-logs', requirePermission('view_audit_logs'), async (req, res, next) => {
  try {
    const q = req.query; const filter = {};
    if (q.module_name) filter.module_name = q.module_name;
    const rows = await getDb().collection('audit_logs').find(filter).sort({ changed_at: -1, id: -1 }).limit(1000).toArray();
    const search = String(q.search || '').toLowerCase();
    res.json(rows.filter((r) => (!q.from || day(r.changed_at) >= q.from) && (!q.to || day(r.changed_at) <= q.to) && (!search || ['record_id', 'module_name', 'field_changed', 'previous_value', 'new_value', 'admin_user', 'reason'].some((field) => String(r[field] || '').toLowerCase().includes(search)))).slice(0, 500));
  } catch (error) { next(error); }
});

router.get('/backup/status', requireAuth, async (req, res, next) => {
  try {
    const db = getDb(); const setting = await db.collection('app_settings').findOne({ key: 'last_backup_at' }); const counts = {};
    for (const table of TABLES) counts[table] = await db.collection(table).countDocuments();
    res.json({ lastBackupAt: setting?.value || 'Never', counts });
  } catch (error) { next(error); }
});

router.get('/backup/export', requirePermission('manage_backup'), async (req, res, next) => {
  try {
    const db = getDb(); const exportedAt = nowISO(); const data = await readData(db);
    await upsertSetting(db, 'last_backup_at', exportedAt, exportedAt);
    res.json({ app: 'SRS Agencies Stock Management', version: '1.0.0', exportedAt, tables: data });
  } catch (error) { next(error); }
});

router.post('/backup/restore', requireAdmin, async (req, res) => {
  try {
    const backup = req.body;
    if (!backup || backup.app !== 'SRS Agencies Stock Management' || !backup.tables || typeof backup.tables !== 'object') return res.status(400).json({ error: 'Invalid backup file format. Validation failed.' });
    for (const table of ['users', 'categories', 'products', 'owner_stock_records', 'suppliers']) if (!Array.isArray(backup.tables[table])) return res.status(400).json({ error: `Backup validation failed: missing table '${table}'.` });
    const now = nowISO();
    await runInTransaction(async (db, session) => {
      for (const table of TABLES) await db.collection(table).deleteMany({}, { session });
      for (const table of TABLES) {
        const rows = Array.isArray(backup.tables[table]) ? backup.tables[table] : [];
        if (rows.length) await db.collection(table).insertMany(rows.map(({ _id, ...row }) => row), { session });
        const maxId = rows.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0);
        await db.collection('_counters').updateOne({ _id: table }, { $max: { sequence: maxId } }, { upsert: true, session });
      }
      await logAudit(db, { recordId: 'SYSTEM', moduleName: 'Backup & Restore', fieldChanged: 'database_restore', previousValue: 'Previous database state', newValue: `Restored backup from ${backup.exportedAt || 'unknown'}`, adminUser: req.currentUser.username, reason: 'Full MongoDB restore' }, session);
      await upsertSetting(db, 'last_restore_at', now, now, session);
    });
    res.json({ success: true, message: 'Database restored successfully from backup.' });
  } catch (error) { res.status(400).json({ error: `Restore failed: ${error.message}` }); }
});

router.get('/settings', requireAuth, async (req, res, next) => {
  try { const rows = await getDb().collection('app_settings').find({}).toArray(); res.json(Object.fromEntries(rows.map((row) => [row.key, row.value]))); }
  catch (error) { next(error); }
});
router.put('/settings', requirePermission('manage_settings'), async (req, res) => {
  try {
    const db = getDb(); const now = nowISO();
    await runInTransaction(async (database, session) => {
      for (const [key, value] of Object.entries(req.body || {})) {
        const text = String(value); const settings = database.collection('app_settings'); const previous = await settings.findOne({ key }, { session });
        if (previous) await settings.updateOne({ key }, { $set: { value: text, updated_at: now } }, { session });
        else await insertRecord(database, 'app_settings', { key, value: text, updated_at: now }, session);
        if (previous && String(previous.value) !== text) await logAudit(database, { recordId: key, moduleName: 'Settings', fieldChanged: key, previousValue: previous.value, newValue: text, adminUser: req.currentUser.username, reason: 'Updated app setting' }, session);
      }
    });
    res.json({ success: true, message: 'Settings saved.' });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

module.exports = router;
