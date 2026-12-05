const { insertRecord } = require('../db/database');

async function generateTransactionCode(db) {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const count = await db.collection('stock_transactions').estimatedDocumentCount() + 1;
  return `TXN-${ymd}-${String(count).padStart(4, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

async function generateSupplierCode(db) {
  const count = await db.collection('suppliers').estimatedDocumentCount() + 1;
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

async function recalculateOwnerStock(db, productId, nowStr, session) {
  const records = db.collection('owner_stock_records');
  const record = await records.findOne({ product_id: Number(productId) }, { session });
  if (!record) return null;
  const transactions = await db.collection('stock_transactions').find({ product_id: Number(productId) }, { session }).toArray();
  let totalIn = 0; let totalOut = 0; let reversals = 0;
  for (const transaction of transactions) {
    if (transaction.transaction_type === 'OWNER_STOCK_IN' && transaction.status === 'ACTIVE') totalIn += Number(transaction.quantity || 0);
    if (['OWNER_STOCK_OUT', 'SUPPLIER_STOCK_IN'].includes(transaction.transaction_type) && transaction.status === 'ACTIVE') totalOut += Number(transaction.quantity || 0);
    if (transaction.transaction_type === 'STOCK_ADJUSTMENT' && transaction.supplier_id == null && transaction.status === 'ACTIVE') {
      if (transaction.quantity > 0) totalIn += Number(transaction.quantity);
      else totalOut += Math.abs(Number(transaction.quantity));
    }
    if (transaction.transaction_type === 'REVERSAL' && transaction.supplier_id == null) reversals += Number(transaction.quantity || 0);
  }
  const available = Number(record.opening_stock || 0) + totalIn - totalOut;
  await records.updateOne({ product_id: Number(productId) }, { $set: {
    stock_in: totalIn, stock_out: totalOut, reversals, available_stock: available,
    manual_override: 0, updated_at: nowStr
  } }, { session });
  return records.findOne({ product_id: Number(productId) }, { session });
}

async function recalculateSupplierStock(db, supplierId, productId, nowStr, session) {
  const records = db.collection('supplier_stock_records');
  const key = { supplier_id: Number(supplierId), product_id: Number(productId) };
  const record = await records.findOne(key, { session });
  if (!record) return null;
  const transactions = await db.collection('stock_transactions').find({ ...key }, { session }).toArray();
  let totalIn = 0; let totalOut = 0; let reversals = 0; let totalAmount = 0; let paidAmount = 0;
  for (const transaction of transactions) {
    if (transaction.transaction_type === 'SUPPLIER_STOCK_IN' && transaction.status === 'ACTIVE') totalIn += Number(transaction.quantity || 0);
    if (transaction.transaction_type === 'SUPPLIER_STOCK_OUT' && transaction.status === 'ACTIVE') totalOut += Number(transaction.quantity || 0);
    if (transaction.transaction_type === 'REVERSAL') reversals += Number(transaction.quantity || 0);
    if (['SUPPLIER_STOCK_IN', 'SUPPLIER_STOCK_OUT'].includes(transaction.transaction_type) && transaction.status === 'ACTIVE') {
      totalAmount += Number(transaction.amount || 0);
      paidAmount += Number(transaction.paid_amount || 0);
    }
  }
  await records.updateOne(key, { $set: {
    stock_in: totalIn, stock_out: totalOut,
    available_stock: Number(record.opening_stock || 0) + totalIn - totalOut,
    reversals, total_amount: totalAmount, paid_amount: paidAmount,
    pending_amount: Math.max(0, totalAmount - paidAmount), updated_at: nowStr
  } }, { session });
  return records.findOne(key, { session });
}

module.exports = { generateTransactionCode, generateSupplierCode, normalizeDateTime, recalculateOwnerStock, recalculateSupplierStock, insertRecord };
