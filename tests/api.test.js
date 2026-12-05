const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

// Use isolated test DB
const TEST_DB = path.join(__dirname, 'test_srs.db');
if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
process.env.SRS_DB_PATH = TEST_DB;

const app = require('../server');
const { resetDbConnection } = require('../db/database');

let server;
let baseUrl;
let adminToken;
let staffToken;
let staffId;

async function req(method, urlPath, body, token = adminToken) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'x-auth-token': token } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  resetDbConnection();
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(TEST_DB + ext)) fs.unlinkSync(TEST_DB + ext);
  }
});

test('1. Health & Auth (Admin & Staff default read-only)', async () => {
  const health = await req('GET', '/api/health', undefined, null);
  assert.equal(health.status, 200);
  assert.equal(health.data.offline, true);

  const adminLogin = await req('POST', '/api/auth/login', { username: 'admin', password: 'admin123' }, null);
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.data.token;
  assert.equal(adminLogin.data.user.role, 'ADMIN');

  const staffLogin = await req('POST', '/api/auth/login', { username: 'staff', password: 'staff123' }, null);
  assert.equal(staffLogin.status, 200);
  staffToken = staffLogin.data.token;
  staffId = staffLogin.data.user.id;
  assert.equal(staffLogin.data.user.role, 'STAFF');

  // Staff cannot edit owner stock by default
  const forbidden = await req('POST', '/api/owner-stock/in', { product_id: 1, quantity: 5 }, staffToken);
  assert.equal(forbidden.status, 403);
});

test('2. Add & Edit Supplier + Manual Owner Stock IN/OUT + Negative Stock Prevention', async () => {
  const supRes = await req('POST', '/api/suppliers', {
    name: 'Sri Murugan Telecom',
    mobile: '9876543210',
    address: 'Chennai',
    remarks: 'Primary Jio Distributor'
  });
  assert.equal(supRes.status, 201);
  const supId = supRes.data.id;

  const editSup = await req('PUT', `/api/suppliers/${supId}`, {
    mobile: '9998887776',
    reason: 'Updated contact number'
  });
  assert.equal(editSup.status, 200);

  // Get products (JIO PHONE, JIO EC, JIO SIM)
  const prods = await req('GET', '/api/products');
  assert.equal(prods.status, 200);
  const jioPhone = prods.data.find((p) => p.category_name === 'JIO PHONE');
  const jioEc = prods.data.find((p) => p.category_name === 'JIO EC');
  const jioSim = prods.data.find((p) => p.category_name === 'JIO SIM');
  assert.ok(jioPhone && jioEc && jioSim);

  // Owner Stock IN for all 3 categories
  const inPhone = await req('POST', '/api/owner-stock/in', { product_id: jioPhone.id, quantity: 20, transaction_date: '2026-12-01', remarks: 'Opening batch' });
  assert.equal(inPhone.status, 201);
  assert.equal(inPhone.data.available_stock, 20);

  const inEc = await req('POST', '/api/owner-stock/in', { product_id: jioEc.id, quantity: 1000, transaction_date: '2026-12-01' });
  assert.equal(inEc.status, 201);

  const inSim = await req('POST', '/api/owner-stock/in', { product_id: jioSim.id, quantity: 50, transaction_date: '2026-12-01' });
  assert.equal(inSim.status, 201);

  // Negative stock prevention on Owner Stock OUT
  const badOut = await req('POST', '/api/owner-stock/out', { product_id: jioPhone.id, quantity: 999, reason: 'Damaged Stock' });
  assert.equal(badOut.status, 400);

  // Valid Owner Stock OUT
  const okOut = await req('POST', '/api/owner-stock/out', { product_id: jioPhone.id, quantity: 5, reason: 'Sample Usage', transaction_date: '2026-12-02' });
  assert.equal(okOut.status, 201);
  assert.equal(okOut.data.available_stock, 15);
});

test('3. Supplier Stock IN automatically adds to Supplier Stock & reduces Owner Stock + Manual Edits', async () => {
  const sups = await req('GET', '/api/suppliers');
  const supId = sups.data[0].id;
  const prods = await req('GET', '/api/products');
  const jioPhone = prods.data.find((p) => p.category_name === 'JIO PHONE');

  // Cannot give supplier more than Owner Stock available (15)
  const overUpdate = await req('POST', `/api/suppliers/${supId}/stock-update`, {
    category_id: jioPhone.category_id,
    product_id: jioPhone.id,
    transaction_type: 'SUPPLIER_STOCK_IN',
    quantity: 999
  });
  assert.equal(overUpdate.status, 400);

  const supUpdate = await req('POST', `/api/suppliers/${supId}/stock-update`, {
    category_id: jioPhone.category_id,
    product_id: jioPhone.id,
    transaction_type: 'SUPPLIER_STOCK_IN',
    quantity: 12,
    amount: 30000,
    paid_amount: 10000,
    transaction_date: '2026-11-15',
    remarks: 'Nov batch'
  });
  assert.equal(supUpdate.status, 201);
  assert.equal(supUpdate.data.available_stock, 12);
  assert.equal(supUpdate.data.pending_amount, 20000);
  // Owner Stock automatically reduced from 15 to 3 (15 - 12 = 3)
  assert.equal(supUpdate.data.owner_available_stock, 3);

  const ownerStock = await req('GET', '/api/owner-stock');
  const ownerPhone = ownerStock.data.records.find((r) => r.product_id === jioPhone.id);
  assert.equal(ownerPhone.available_stock, 3);

  // Manual edit of Owner Stock (Opening Stock + Threshold)
  const editOwner = await req('PUT', `/api/owner-stock/${ownerPhone.id}`, {
    opening_stock: 10,
    low_stock_threshold: 18,
    reason: 'Physical audit correction'
  });
  assert.equal(editOwner.status, 200);

  // Manual edit of Supplier Stock & Paid/Pending Amounts
  const supDetails = await req('GET', `/api/suppliers/${supId}`);
  const ssrId = supDetails.data.stockRecords[0].id;
  const editSsr = await req('PUT', `/api/supplier-stock/${ssrId}`, {
    paid_amount: 15000,
    pending_amount: 15000,
    reason: 'Cash payment received'
  });
  assert.equal(editSsr.status, 200);
});

test('4. Dashboard, Recent Transactions, Reports (Daily/Weekly/Monthly/Custom/Supplier/Category/Financial)', async () => {
  const dash = await req('GET', '/api/dashboard?date=2026-12-02');
  assert.equal(dash.status, 200);
  assert.ok(dash.data.recentTransactions.length >= 5);
  const ownerTx = dash.data.recentTransactions.find((t) => t.supplier_id === null);
  assert.equal(ownerTx.supplier_name, 'Owner Stock');

  const daily = await req('GET', '/api/reports/daily?date=2026-12-01');
  assert.equal(daily.status, 200);
  assert.ok(daily.data.ownerStockSummary.stock_in >= 1070);

  const weekly = await req('GET', '/api/reports/weekly?start=2026-11-30&end=2026-12-06');
  assert.equal(weekly.status, 200);
  assert.ok(weekly.data.categorySummaries.length === 3);

  const monthly = await req('GET', '/api/reports/monthly?year=2026&month=12');
  assert.equal(monthly.status, 200);
  assert.ok(monthly.data.comparison !== undefined);

  const custom = await req('GET', '/api/reports/custom?from=2026-11-01&to=2026-12-31');
  assert.equal(custom.status, 200);

  const sups = await req('GET', '/api/suppliers');
  const supRep = await req('GET', `/api/reports/supplier?supplier_id=${sups.data[0].id}&from=2026-11-01&to=2026-12-31`);
  assert.equal(supRep.status, 200);

  const cats = await req('GET', '/api/categories');
  const catRep = await req('GET', `/api/reports/category?category_id=${cats.data[0].id}&from=2026-11-01&to=2026-12-31`);
  assert.equal(catRep.status, 200);

  const finRep = await req('GET', '/api/reports/financial?from=2026-11-01&to=2026-12-31');
  assert.equal(finRep.status, 200);
});

test('5. Transaction Reversal, Audit Logs, Staff Permission Grant, Backup & Restore', async () => {
  const txs = await req('GET', '/api/transactions');
  const target = txs.data.find((t) => t.transaction_type === 'OWNER_STOCK_OUT' && t.status === 'ACTIVE');
  assert.ok(target);

  const rev = await req('POST', `/api/transactions/${target.id}/reverse`, { reason: 'Entered by mistake' });
  assert.equal(rev.status, 200);

  const audits = await req('GET', '/api/audit-logs');
  assert.equal(audits.status, 200);
  assert.ok(audits.data.length >= 4);

  // Grant Staff permission to manage_owner_stock and verify it works
  const grant = await req('PUT', `/api/auth/users/${staffId}/permissions`, {
    permissions: { view_dashboard: true, manage_owner_stock: true, view_reports: true },
    reason: 'Grant owner stock access'
  });
  assert.equal(grant.status, 200);

  const staffIn = await req('POST', '/api/owner-stock/in', { product_id: target.product_id, quantity: 2 }, staffToken);
  assert.equal(staffIn.status, 201);

  // Backup Export & Restore
  const backup = await req('GET', '/api/backup/export');
  assert.equal(backup.status, 200);
  assert.equal(backup.data.app, 'SRS Agencies Stock Management');

  const restore = await req('POST', '/api/backup/restore', backup.data);
  assert.equal(restore.status, 200);
});
