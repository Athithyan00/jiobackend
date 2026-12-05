const express = require('express');
const router = express.Router();
const { getDb, nowISO, logAudit, runInTransaction } = require('../db/database');
const { requireAuth, requirePermission, requireAdmin } = require('../middleware/auth');

function buildPeriodReport(db, startDate, endDate, categoryId = null) {
  // Owner stock baseline = sum of opening_stock across products (or filtered by category)
  let baseSql = `
    SELECT COALESCE(SUM(o.opening_stock), 0) as total_opening
    FROM owner_stock_records o
    WHERE 1=1
  `;
  const baseParams = [];
  if (categoryId) {
    baseSql += ' AND o.category_id = ?';
    baseParams.push(Number(categoryId));
  }
  const baseOpening = db.prepare(baseSql).get(...baseParams).total_opening;

  // Owner movements BEFORE startDate
  let beforeSql = `
    SELECT
      COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_IN' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as pre_in,
      COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_OUT' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as pre_out,
      COALESCE(SUM(CASE WHEN transaction_type = 'STOCK_ADJUSTMENT' AND supplier_id IS NULL AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as pre_adj
    FROM stock_transactions
    WHERE date(transaction_date) < date(?)
  `;
  const beforeParams = [startDate];
  if (categoryId) {
    beforeSql += ' AND category_id = ?';
    beforeParams.push(Number(categoryId));
  }
  const pre = db.prepare(beforeSql).get(...beforeParams);
  const openingStock = Number(baseOpening) + Number(pre.pre_in) - Number(pre.pre_out) + Number(pre.pre_adj);

  // Movements IN period [startDate, endDate]
  let periodSql = `
    SELECT
      COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_IN' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as owner_in,
      COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_OUT' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as owner_out,
      COALESCE(SUM(CASE WHEN transaction_type = 'STOCK_ADJUSTMENT' AND supplier_id IS NULL AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as owner_adj,
      COALESCE(SUM(CASE WHEN transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND status = 'ACTIVE' THEN amount ELSE 0 END), 0) as total_amount,
      COALESCE(SUM(CASE WHEN transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND status = 'ACTIVE' THEN paid_amount ELSE 0 END), 0) as paid_amount,
      COALESCE(SUM(CASE WHEN transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND status = 'ACTIVE' THEN pending_amount ELSE 0 END), 0) as pending_amount,
      COUNT(*) as transaction_count
    FROM stock_transactions
    WHERE date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
  `;
  const periodParams = [startDate, endDate];
  if (categoryId) {
    periodSql += ' AND category_id = ?';
    periodParams.push(Number(categoryId));
  }
  const period = db.prepare(periodSql).get(...periodParams);

  const stockIn = Number(period.owner_in) + (Number(period.owner_adj) > 0 ? Number(period.owner_adj) : 0);
  const stockOut = Number(period.owner_out) + (Number(period.owner_adj) < 0 ? Math.abs(Number(period.owner_adj)) : 0);
  const closingStock = openingStock + stockIn - stockOut;

  // Category-wise summary for the period
  const categories = db.prepare('SELECT * FROM categories ORDER BY id ASC').all();
  const categorySummaries = categories.map((cat) => {
    const catBase = db.prepare('SELECT COALESCE(SUM(opening_stock), 0) as op, SUM(CASE WHEN available_stock <= low_stock_threshold THEN 1 ELSE 0 END) as low_cnt FROM owner_stock_records WHERE category_id = ?').get(cat.id);
    const catPre = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_IN' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as pre_in,
        COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_OUT' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as pre_out
      FROM stock_transactions
      WHERE category_id = ? AND date(transaction_date) < date(?)
    `).get(cat.id, startDate);
    const catPer = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_IN' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as p_in,
        COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_OUT' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as p_out
      FROM stock_transactions
      WHERE category_id = ? AND date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
    `).get(cat.id, startDate, endDate);

    const catOpening = Number(catBase.op) + Number(catPre.pre_in) - Number(catPre.pre_out);
    const catIn = Number(catPer.p_in);
    const catOut = Number(catPer.p_out);
    const catClosing = catOpening + catIn - catOut;
    return {
      category_id: cat.id,
      category_name: cat.name,
      opening_stock: catOpening,
      stock_in: catIn,
      stock_out: catOut,
      closing_stock: catClosing,
      low_stock_count: Number(catBase.low_cnt || 0)
    };
  });

  // Supplier-wise summary for the period
  const supplierSummaries = db.prepare(`
    SELECT s.id as supplier_id, s.name as supplier_name, s.supplier_code,
      COALESCE(SUM(CASE WHEN t.transaction_type = 'SUPPLIER_STOCK_IN' AND t.status = 'ACTIVE' THEN t.quantity ELSE 0 END), 0) as stock_in,
      COALESCE(SUM(CASE WHEN t.transaction_type = 'SUPPLIER_STOCK_OUT' AND t.status = 'ACTIVE' THEN t.quantity ELSE 0 END), 0) as stock_out,
      COALESCE(SUM(CASE WHEN t.transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND t.status = 'ACTIVE' THEN t.amount ELSE 0 END), 0) as total_amount,
      COALESCE(SUM(CASE WHEN t.transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND t.status = 'ACTIVE' THEN t.paid_amount ELSE 0 END), 0) as paid_amount,
      COALESCE(SUM(CASE WHEN t.transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND t.status = 'ACTIVE' THEN t.pending_amount ELSE 0 END), 0) as pending_amount,
      COALESCE((SELECT SUM(ssr.available_stock) FROM supplier_stock_records ssr JOIN categories c ON ssr.category_id = c.id WHERE ssr.supplier_id = s.id AND c.name = 'JIO PHONE'), 0) as jio_phone_stock,
      COALESCE((SELECT SUM(ssr.available_stock) FROM supplier_stock_records ssr JOIN categories c ON ssr.category_id = c.id WHERE ssr.supplier_id = s.id AND c.name = 'JIO EC'), 0) as jio_ec_stock,
      COALESCE((SELECT SUM(ssr.available_stock) FROM supplier_stock_records ssr JOIN categories c ON ssr.category_id = c.id WHERE ssr.supplier_id = s.id AND c.name = 'JIO SIM'), 0) as jio_sim_stock
    FROM suppliers s
    LEFT JOIN stock_transactions t ON t.supplier_id = s.id AND date(t.transaction_date) >= date(?) AND date(t.transaction_date) <= date(?)
    GROUP BY s.id
    ORDER BY s.name ASC
  `).all(startDate, endDate);

  // Transactions in period
  let txSql = `
    SELECT t.*, COALESCE(s.name, 'Owner Stock') as supplier_name, p.name as product_name, p.product_code, c.name as category_name
    FROM stock_transactions t
    LEFT JOIN suppliers s ON t.supplier_id = s.id
    JOIN products p ON t.product_id = p.id
    JOIN categories c ON t.category_id = c.id
    WHERE date(t.transaction_date) >= date(?) AND date(t.transaction_date) <= date(?)
  `;
  const txParams = [startDate, endDate];
  if (categoryId) {
    txSql += ' AND t.category_id = ?';
    txParams.push(Number(categoryId));
  }
  txSql += ' ORDER BY t.transaction_date DESC, t.id DESC';
  const transactions = db.prepare(txSql).all(...txParams);

  return {
    startDate,
    endDate,
    ownerStockSummary: {
      opening_stock: openingStock,
      stock_in: stockIn,
      stock_out: stockOut,
      closing_stock: closingStock
    },
    financialSummary: {
      total_amount: Number(period.total_amount),
      paid_amount: Number(period.paid_amount),
      pending_amount: Number(period.pending_amount)
    },
    transactionCount: Number(period.transaction_count),
    categorySummaries,
    supplierSummaries,
    transactions
  };
}

// --- DASHBOARD ---
router.get('/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const selectedDate = req.query.date || today;

  // Overall summary cards
  const ownerTotal = db.prepare('SELECT COALESCE(SUM(available_stock), 0) as total FROM owner_stock_records').get().total;
  const totalSuppliers = db.prepare("SELECT COUNT(*) as total FROM suppliers WHERE status = 'ACTIVE'").get().total;
  const fin = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) as total_amount,
           COALESCE(SUM(paid_amount), 0) as paid_amount,
           COALESCE(SUM(pending_amount), 0) as pending_amount
    FROM supplier_stock_records
  `).get();

  // Category-wise stock cards (current + date-filtered movement)
  const categoryCards = db.prepare(`
    SELECT c.id as category_id, c.name as category_name, c.code as category_code,
           COALESCE(SUM(o.available_stock), 0) as available_stock,
           COALESCE(SUM(o.stock_in), 0) as total_stock_in,
           COALESCE(SUM(o.stock_out), 0) as total_stock_out,
           MAX(o.updated_at) as last_updated_date,
           SUM(CASE WHEN o.available_stock <= o.low_stock_threshold THEN 1 ELSE 0 END) as low_stock_count
    FROM categories c
    LEFT JOIN owner_stock_records o ON o.category_id = c.id
    GROUP BY c.id
    ORDER BY c.id ASC
  `).all();

  // Date-specific activity summary
  const dateStats = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_IN' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as date_owner_in,
      COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_OUT' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as date_owner_out,
      COALESCE(SUM(CASE WHEN transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND status = 'ACTIVE' THEN amount ELSE 0 END), 0) as date_amount,
      COALESCE(SUM(CASE WHEN transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND status = 'ACTIVE' THEN paid_amount ELSE 0 END), 0) as date_paid,
      COALESCE(SUM(CASE WHEN transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND status = 'ACTIVE' THEN pending_amount ELSE 0 END), 0) as date_pending,
      COUNT(*) as date_tx_count
    FROM stock_transactions
    WHERE date(transaction_date) = date(?)
  `).get(selectedDate);

  // Suppliers list
  const suppliers = db.prepare(`
    SELECT s.id, s.supplier_code, s.name, s.mobile, s.status,
      COALESCE((SELECT SUM(available_stock) FROM supplier_stock_records WHERE supplier_id = s.id), 0) as total_stock,
      COALESCE((SELECT SUM(total_amount) FROM supplier_stock_records WHERE supplier_id = s.id), 0) as total_amount,
      COALESCE((SELECT SUM(paid_amount) FROM supplier_stock_records WHERE supplier_id = s.id), 0) as paid_amount,
      COALESCE((SELECT SUM(pending_amount) FROM supplier_stock_records WHERE supplier_id = s.id), 0) as pending_amount,
      COALESCE((SELECT MAX(updated_at) FROM supplier_stock_records WHERE supplier_id = s.id), s.updated_at) as last_updated_date
    FROM suppliers s
    ORDER BY s.name ASC
  `).all();

  // Recent transactions (filtered by selectedDate if filter_by_date=1, else latest 25)
  let recentSql = `
    SELECT t.*, COALESCE(s.name, 'Owner Stock') as supplier_name, p.name as product_name, p.product_code, c.name as category_name
    FROM stock_transactions t
    LEFT JOIN suppliers s ON t.supplier_id = s.id
    JOIN products p ON t.product_id = p.id
    JOIN categories c ON t.category_id = c.id
    WHERE 1=1
  `;
  const recentParams = [];
  if (req.query.filter_by_date === '1') {
    recentSql += ' AND date(t.transaction_date) = date(?)';
    recentParams.push(selectedDate);
  }
  recentSql += ' ORDER BY t.transaction_date DESC, t.id DESC LIMIT 50';
  const recentTransactions = db.prepare(recentSql).all(...recentParams);

  // Low stock alerts (Owner + Supplier)
  const ownerLowStock = db.prepare(`
    SELECT o.id, o.product_id, p.name as product_name, p.product_code, c.name as category_name,
           o.available_stock, o.low_stock_threshold, 'OWNER' as stock_scope, 'Owner Stock' as owner_label
    FROM owner_stock_records o
    JOIN products p ON o.product_id = p.id
    JOIN categories c ON o.category_id = c.id
    WHERE o.available_stock <= o.low_stock_threshold
    ORDER BY c.id ASC, o.available_stock ASC
  `).all();

  const supplierLowStock = db.prepare(`
    SELECT ssr.id, ssr.supplier_id, s.name as supplier_name, ssr.product_id, p.name as product_name, p.product_code,
           c.name as category_name, ssr.available_stock, ssr.low_stock_threshold, 'SUPPLIER' as stock_scope
    FROM supplier_stock_records ssr
    JOIN suppliers s ON ssr.supplier_id = s.id
    JOIN products p ON ssr.product_id = p.id
    JOIN categories c ON ssr.category_id = c.id
    WHERE ssr.available_stock <= ssr.low_stock_threshold
    ORDER BY c.id ASC, s.name ASC
  `).all();

  res.json({
    selectedDate,
    summaryCards: {
      total_owner_stock: Number(ownerTotal),
      total_suppliers: Number(totalSuppliers),
      total_amount: Number(fin.total_amount),
      paid_amount: Number(fin.paid_amount),
      pending_amount: Number(fin.pending_amount)
    },
    dateStats,
    categoryCards,
    suppliers,
    recentTransactions,
    lowStockAlerts: {
      owner: ownerLowStock,
      supplier: supplierLowStock
    }
  });
});

// --- DAILY REPORT ---
router.get('/reports/daily', requirePermission('view_reports'), (req, res) => {
  const db = getDb();
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const report = buildPeriodReport(db, date, date);
  res.json({ reportType: 'Daily Report', selectedDate: date, ...report });
});

// --- WEEKLY REPORT ---
router.get('/reports/weekly', requirePermission('view_reports'), (req, res) => {
  const db = getDb();
  const today = new Date();
  const day = today.getDay(); // 0=Sun
  const diffToMon = (day === 0 ? -6 : 1 - day);
  const mon = new Date(today);
  mon.setDate(today.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);

  const start = req.query.start || mon.toISOString().slice(0, 10);
  const end = req.query.end || sun.toISOString().slice(0, 10);
  const report = buildPeriodReport(db, start, end);
  res.json({ reportType: 'Weekly Report', ...report });
});

// --- MONTHLY REPORT ---
router.get('/reports/monthly', requirePermission('view_reports'), (req, res) => {
  const db = getDb();
  const now = new Date();
  const year = Number(req.query.year || now.getFullYear());
  const month = Number(req.query.month || (now.getMonth() + 1)); // 1-12

  const pad = (n) => String(n).padStart(2, '0');
  const start = req.query.from || `${year}-${pad(month)}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const end = req.query.to || `${year}-${pad(month)}-${pad(lastDay)}`;

  const current = buildPeriodReport(db, start, end);

  // Previous month comparison
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevLastDay = new Date(prevYear, prevMonth, 0).getDate();
  const prevStart = `${prevYear}-${pad(prevMonth)}-01`;
  const prevEnd = `${prevYear}-${pad(prevMonth)}-${pad(prevLastDay)}`;
  const previous = buildPeriodReport(db, prevStart, prevEnd);

  const comparison = {
    previousPeriod: `${prevStart} to ${prevEnd}`,
    stock_in_diff: current.ownerStockSummary.stock_in - previous.ownerStockSummary.stock_in,
    stock_out_diff: current.ownerStockSummary.stock_out - previous.ownerStockSummary.stock_out,
    total_amount_diff: current.financialSummary.total_amount - previous.financialSummary.total_amount,
    paid_amount_diff: current.financialSummary.paid_amount - previous.financialSummary.paid_amount,
    pending_amount_diff: current.financialSummary.pending_amount - previous.financialSummary.pending_amount,
    previousSummary: {
      stock_in: previous.ownerStockSummary.stock_in,
      stock_out: previous.ownerStockSummary.stock_out,
      total_amount: previous.financialSummary.total_amount,
      paid_amount: previous.financialSummary.paid_amount,
      pending_amount: previous.financialSummary.pending_amount
    }
  };

  res.json({ reportType: 'Monthly Report', year, month, ...current, comparison });
});

// --- CUSTOM DATE RANGE REPORT ---
router.get('/reports/custom', requirePermission('view_reports'), (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const from = req.query.from || today;
  const to = req.query.to || today;
  const report = buildPeriodReport(db, from, to);
  res.json({ reportType: 'Custom Date Range Report', ...report });
});

// --- SUPPLIER-WISE REPORT ---
router.get('/reports/supplier', requirePermission('view_reports'), (req, res) => {
  const db = getDb();
  const supplierId = Number(req.query.supplier_id);
  if (!supplierId) return res.status(400).json({ error: 'supplier_id is required.' });
  const from = req.query.from || '2000-01-01';
  const to = req.query.to || '2099-12-31';

  const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId);
  if (!supplier) return res.status(404).json({ error: 'Supplier not found.' });

  const stockRecords = db.prepare(`
    SELECT ssr.*, p.name as product_name, p.product_code, c.name as category_name
    FROM supplier_stock_records ssr
    JOIN products p ON ssr.product_id = p.id
    JOIN categories c ON ssr.category_id = c.id
    WHERE ssr.supplier_id = ?
    ORDER BY c.id ASC, p.name ASC
  `).all(supplierId);

  const transactions = db.prepare(`
    SELECT t.*, s.name as supplier_name, p.name as product_name, p.product_code, c.name as category_name
    FROM stock_transactions t
    JOIN suppliers s ON t.supplier_id = s.id
    JOIN products p ON t.product_id = p.id
    JOIN categories c ON t.category_id = c.id
    WHERE t.supplier_id = ? AND date(t.transaction_date) >= date(?) AND date(t.transaction_date) <= date(?)
    ORDER BY t.transaction_date DESC, t.id DESC
  `).all(supplierId, from, to);

  const totals = {
    total_stock: stockRecords.reduce((s, r) => s + Number(r.available_stock), 0),
    stock_in: stockRecords.reduce((s, r) => s + Number(r.stock_in), 0),
    stock_out: stockRecords.reduce((s, r) => s + Number(r.stock_out), 0),
    total_amount: stockRecords.reduce((s, r) => s + Number(r.total_amount), 0),
    paid_amount: stockRecords.reduce((s, r) => s + Number(r.paid_amount), 0),
    pending_amount: stockRecords.reduce((s, r) => s + Number(r.pending_amount), 0)
  };

  res.json({ reportType: 'Supplier-Wise Report', from, to, supplier, totals, stockRecords, transactions });
});

// --- CATEGORY-WISE REPORT ---
router.get('/reports/category', requirePermission('view_reports'), (req, res) => {
  const db = getDb();
  const categoryId = Number(req.query.category_id);
  if (!categoryId) return res.status(400).json({ error: 'category_id is required.' });
  const from = req.query.from || '2000-01-01';
  const to = req.query.to || '2099-12-31';

  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(categoryId);
  if (!category) return res.status(404).json({ error: 'Category not found.' });

  const report = buildPeriodReport(db, from, to, categoryId);
  const supplierStock = db.prepare(`
    SELECT s.name as supplier_name, p.name as product_name, ssr.available_stock, ssr.stock_in, ssr.stock_out,
           ssr.total_amount, ssr.paid_amount, ssr.pending_amount
    FROM supplier_stock_records ssr
    JOIN suppliers s ON ssr.supplier_id = s.id
    JOIN products p ON ssr.product_id = p.id
    WHERE ssr.category_id = ?
    ORDER BY s.name ASC, p.name ASC
  `).all(categoryId);

  res.json({ reportType: 'Category-Wise Report', category, supplierStock, ...report });
});

// --- FINANCIAL REPORT ---
router.get('/reports/financial', requirePermission('view_reports'), (req, res) => {
  const db = getDb();
  const from = req.query.from || '2000-01-01';
  const to = req.query.to || '2099-12-31';

  const summary = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN amount ELSE 0 END), 0) as total_amount,
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN paid_amount ELSE 0 END), 0) as paid_amount,
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN pending_amount ELSE 0 END), 0) as pending_amount
    FROM stock_transactions
    WHERE supplier_id IS NOT NULL AND date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
  `).get(from, to);

  const supplierWise = db.prepare(`
    SELECT s.id as supplier_id, s.name as supplier_name, s.supplier_code,
      COALESCE(SUM(CASE WHEN t.status = 'ACTIVE' THEN t.amount ELSE 0 END), 0) as total_amount,
      COALESCE(SUM(CASE WHEN t.status = 'ACTIVE' THEN t.paid_amount ELSE 0 END), 0) as paid_amount,
      COALESCE(SUM(CASE WHEN t.status = 'ACTIVE' THEN t.pending_amount ELSE 0 END), 0) as pending_amount
    FROM suppliers s
    LEFT JOIN stock_transactions t ON t.supplier_id = s.id AND date(t.transaction_date) >= date(?) AND date(t.transaction_date) <= date(?)
    GROUP BY s.id
    ORDER BY s.name ASC
  `).all(from, to);

  const dateWise = db.prepare(`
    SELECT date(transaction_date) as date,
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN amount ELSE 0 END), 0) as total_amount,
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN paid_amount ELSE 0 END), 0) as paid_amount,
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN pending_amount ELSE 0 END), 0) as pending_amount
    FROM stock_transactions
    WHERE supplier_id IS NOT NULL AND date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
    GROUP BY date(transaction_date)
    ORDER BY date DESC
  `).all(from, to);

  const monthlyPayments = db.prepare(`
    SELECT strftime('%Y-%m', transaction_date) as month,
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN amount ELSE 0 END), 0) as total_amount,
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN paid_amount ELSE 0 END), 0) as paid_amount,
      COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN pending_amount ELSE 0 END), 0) as pending_amount
    FROM stock_transactions
    WHERE supplier_id IS NOT NULL AND date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
    GROUP BY strftime('%Y-%m', transaction_date)
    ORDER BY month DESC
  `).all(from, to);

  res.json({ reportType: 'Financial Report', from, to, summary, supplierWise, dateWise, monthlyPayments });
});

// --- LOW STOCK ALERTS ---
router.get('/reports/low-stock', requireAuth, (req, res) => {
  const db = getDb();
  const ownerLow = db.prepare(`
    SELECT o.*, p.name as product_name, p.product_code, c.name as category_name
    FROM owner_stock_records o
    JOIN products p ON o.product_id = p.id
    JOIN categories c ON o.category_id = c.id
    WHERE o.available_stock <= o.low_stock_threshold
    ORDER BY c.id ASC, o.available_stock ASC
  `).all();

  const supplierLow = db.prepare(`
    SELECT ssr.*, s.name as supplier_name, p.name as product_name, p.product_code, c.name as category_name
    FROM supplier_stock_records ssr
    JOIN suppliers s ON ssr.supplier_id = s.id
    JOIN products p ON ssr.product_id = p.id
    JOIN categories c ON ssr.category_id = c.id
    WHERE ssr.available_stock <= ssr.low_stock_threshold
    ORDER BY c.id ASC, s.name ASC
  `).all();

  res.json({ ownerLow, supplierLow });
});

// --- AUDIT LOGS ---
router.get('/audit-logs', requirePermission('view_audit_logs'), (req, res) => {
  const db = getDb();
  const { search, module_name, from, to } = req.query;
  let sql = 'SELECT * FROM audit_logs WHERE 1=1';
  const params = [];
  if (module_name) {
    sql += ' AND module_name = ?';
    params.push(module_name);
  }
  if (from) {
    sql += ' AND date(changed_at) >= date(?)';
    params.push(from);
  }
  if (to) {
    sql += ' AND date(changed_at) <= date(?)';
    params.push(to);
  }
  if (search) {
    sql += ' AND (record_id LIKE ? OR module_name LIKE ? OR field_changed LIKE ? OR previous_value LIKE ? OR new_value LIKE ? OR admin_user LIKE ? OR reason LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q, q, q, q, q);
  }
  sql += ' ORDER BY changed_at DESC, id DESC LIMIT 500';
  res.json(db.prepare(sql).all(...params));
});

// --- BACKUP & RESTORE ---
const BACKUP_TABLES = [
  'users',
  'categories',
  'products',
  'owner_stock_records',
  'suppliers',
  'supplier_stock_records',
  'stock_transactions',
  'stock_transaction_items',
  'supplier_stock_history',
  'payments',
  'audit_logs',
  'app_settings'
];

router.get('/backup/status', requireAuth, (req, res) => {
  const db = getDb();
  const lastBackup = db.prepare("SELECT value, updated_at FROM app_settings WHERE key = 'last_backup_at'").get();
  const counts = {};
  for (const tbl of BACKUP_TABLES) {
    counts[tbl] = db.prepare(`SELECT COUNT(*) as c FROM ${tbl}`).get().c;
  }
  res.json({ lastBackupAt: lastBackup?.value || 'Never', counts });
});

router.get('/backup/export', requirePermission('manage_backup'), (req, res) => {
  const db = getDb();
  const now = nowISO();
  const data = {};
  for (const tbl of BACKUP_TABLES) {
    data[tbl] = db.prepare(`SELECT * FROM ${tbl}`).all();
  }
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('last_backup_at', ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(now, now);

  res.json({
    app: 'SRS Agencies Stock Management',
    version: '1.0.0',
    exportedAt: now,
    tables: data
  });
});

router.post('/backup/restore', requireAdmin, (req, res) => {
  const backup = req.body;
  if (!backup || backup.app !== 'SRS Agencies Stock Management' || !backup.tables || typeof backup.tables !== 'object') {
    return res.status(400).json({ error: 'Invalid backup file format. Validation failed.' });
  }
  for (const requiredTbl of ['users', 'categories', 'products', 'owner_stock_records', 'suppliers']) {
    if (!Array.isArray(backup.tables[requiredTbl])) {
      return res.status(400).json({ error: `Backup validation failed: missing table '${requiredTbl}'.` });
    }
  }

  const now = nowISO();
  try {
    runInTransaction((db) => {
      db.exec('PRAGMA foreign_keys = OFF;');
      for (const tbl of [...BACKUP_TABLES].reverse()) {
        db.exec(`DELETE FROM ${tbl};`);
      }

      for (const tbl of BACKUP_TABLES) {
        const rows = backup.tables[tbl];
        if (!Array.isArray(rows) || rows.length === 0) continue;
        const cols = Object.keys(rows[0]);
        const placeholders = cols.map(() => '?').join(', ');
        const stmt = db.prepare(`INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})`);
        for (const row of rows) {
          stmt.run(...cols.map((c) => row[c]));
        }
      }
      db.exec('PRAGMA foreign_keys = ON;');

      logAudit(db, {
        recordId: 'SYSTEM',
        moduleName: 'Backup & Restore',
        fieldChanged: 'database_restore',
        previousValue: 'Previous DB state',
        newValue: `Restored backup from ${backup.exportedAt || 'unknown'}`,
        adminUser: req.currentUser.username,
        reason: 'Full local database restore'
      });

      db.prepare(`
        INSERT INTO app_settings (key, value, updated_at) VALUES ('last_restore_at', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
      `).run(now, now);
    });

    res.json({ success: true, message: 'Database restored successfully from local backup.' });
  } catch (err) {
    res.status(400).json({ error: `Restore failed: ${err.message}` });
  }
});

// --- APP SETTINGS ---
router.get('/settings', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM app_settings').all();
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  res.json(settings);
});

router.put('/settings', requirePermission('manage_settings'), (req, res) => {
  const updates = req.body || {};
  const now = nowISO();
  try {
    runInTransaction((db) => {
      for (const [k, v] of Object.entries(updates)) {
        const prev = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(k)?.value || '';
        db.prepare(`
          INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        `).run(k, String(v), now);
        if (String(prev) !== String(v)) {
          logAudit(db, {
            recordId: k,
            moduleName: 'Settings',
            fieldChanged: k,
            previousValue: prev,
            newValue: String(v),
            adminUser: req.currentUser.username,
            reason: 'Updated app setting'
          });
        }
      }
    });
    res.json({ success: true, message: 'Settings saved.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
