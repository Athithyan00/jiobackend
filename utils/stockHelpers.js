function generateTransactionCode(db) {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const count = db.prepare('SELECT COUNT(*) as c FROM stock_transactions').get().c + 1;
  return `TXN-${ymd}-${String(count).padStart(4, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

function generateSupplierCode(db) {
  const count = db.prepare('SELECT COUNT(*) as c FROM suppliers').get().c + 1;
  return `SUP-${String(count).padStart(3, '0')}`;
}

function normalizeDateTime(dateStr) {
  if (!dateStr) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  const s = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${s} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  return s.replace('T', ' ').slice(0, 19);
}

/**
 * Recalculates Owner Stock for a given product_id from opening_stock and saved ACTIVE stock_transactions.
 * Note: Reversed transactions are excluded from active IN/OUT or offset via REVERSAL records.
 * Because we mark original transaction status = 'REVERSED' AND also insert a REVERSAL audit transaction,
 * summing ACTIVE non-reversal transactions + opening_stock gives the exact true stock!
 * Also if manual_override == 1, we preserve Admin's manually set available_stock unless a new transaction occurs.
 */
function recalculateOwnerStock(db, productId, nowStr) {
  const record = db.prepare('SELECT * FROM owner_stock_records WHERE product_id = ?').get(productId);
  if (!record) return null;

  const stats = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN transaction_type = 'OWNER_STOCK_IN' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as total_in,
      COALESCE(SUM(CASE WHEN transaction_type IN ('OWNER_STOCK_OUT', 'SUPPLIER_STOCK_IN') AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as total_out,
      COALESCE(SUM(CASE WHEN transaction_type = 'STOCK_ADJUSTMENT' AND supplier_id IS NULL AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as total_adj,
      COALESCE(SUM(CASE WHEN transaction_type = 'REVERSAL' AND supplier_id IS NULL THEN quantity ELSE 0 END), 0) as total_rev
    FROM stock_transactions
    WHERE product_id = ?
  `).get(productId);

  const stockIn = Number(stats.total_in) + (Number(stats.total_adj) > 0 ? Number(stats.total_adj) : 0);
  const stockOut = Number(stats.total_out) + (Number(stats.total_adj) < 0 ? Math.abs(Number(stats.total_adj)) : 0);
  const available = Number(record.opening_stock) + stockIn - stockOut;

  db.prepare(`
    UPDATE owner_stock_records
    SET stock_in = ?, stock_out = ?, reversals = ?, available_stock = ?, manual_override = 0, updated_at = ?
    WHERE product_id = ?
  `).run(stockIn, stockOut, Number(stats.total_rev), available, nowStr, productId);

  return db.prepare('SELECT * FROM owner_stock_records WHERE product_id = ?').get(productId);
}

function recalculateSupplierStock(db, supplierId, productId, nowStr) {
  const record = db.prepare('SELECT * FROM supplier_stock_records WHERE supplier_id = ? AND product_id = ?').get(supplierId, productId);
  if (!record) return null;

  const stats = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN transaction_type = 'SUPPLIER_STOCK_IN' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as total_in,
      COALESCE(SUM(CASE WHEN transaction_type = 'SUPPLIER_STOCK_OUT' AND status = 'ACTIVE' THEN quantity ELSE 0 END), 0) as total_out,
      COALESCE(SUM(CASE WHEN transaction_type = 'REVERSAL' AND supplier_id = ? THEN quantity ELSE 0 END), 0) as total_rev,
      COALESCE(SUM(CASE WHEN transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND status = 'ACTIVE' THEN amount ELSE 0 END), 0) as total_amt,
      COALESCE(SUM(CASE WHEN transaction_type IN ('SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT') AND status = 'ACTIVE' THEN paid_amount ELSE 0 END), 0) as total_paid
    FROM stock_transactions
    WHERE supplier_id = ? AND product_id = ?
  `).get(supplierId, supplierId, productId);

  const stockIn = Number(stats.total_in);
  const stockOut = Number(stats.total_out);
  const available = Number(record.opening_stock) + stockIn - stockOut;
  const totalAmount = Number(stats.total_amt);
  const paidAmount = Number(stats.total_paid);
  const pendingAmount = Math.max(0, totalAmount - paidAmount);

  db.prepare(`
    UPDATE supplier_stock_records
    SET stock_in = ?, stock_out = ?, reversals = ?, available_stock = ?,
        total_amount = ?, paid_amount = ?, pending_amount = ?, updated_at = ?
    WHERE supplier_id = ? AND product_id = ?
  `).run(stockIn, stockOut, Number(stats.total_rev), available, totalAmount, paidAmount, pendingAmount, nowStr, supplierId, productId);

  return db.prepare('SELECT * FROM supplier_stock_records WHERE supplier_id = ? AND product_id = ?').get(supplierId, productId);
}

module.exports = {
  generateTransactionCode,
  generateSupplierCode,
  normalizeDateTime,
  recalculateOwnerStock,
  recalculateSupplierStock
};
