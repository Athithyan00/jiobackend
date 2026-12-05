const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.SRS_DB_PATH || path.join(DATA_DIR, 'srs_agencies.db');

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

function nowISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

let dbInstance = null;

function getDb() {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    initSchema(dbInstance);
    seedDefaults(dbInstance);
  }
  return dbInstance;
}

function resetDbConnection() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function runInTransaction(fn) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch (_) {
      // ignore rollback error
    }
    throw err;
  }
}

function logAudit(db, { recordId, moduleName, fieldChanged, previousValue, newValue, adminUser, reason }) {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (record_id, module_name, field_changed, previous_value, new_value, changed_at, admin_user, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    String(recordId),
    String(moduleName),
    String(fieldChanged),
    previousValue === undefined || previousValue === null ? '' : String(previousValue),
    newValue === undefined || newValue === null ? '' : String(newValue),
    nowISO(),
    String(adminUser || 'admin'),
    String(reason || 'Manual update')
  );
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'STAFF')),
      permissions TEXT NOT NULL DEFAULT '{}',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      code TEXT UNIQUE NOT NULL,
      description TEXT DEFAULT '',
      low_stock_threshold INTEGER NOT NULL DEFAULT 10,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      unit TEXT NOT NULL DEFAULT 'PCS',
      default_price REAL NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 10,
      remarks TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS owner_stock_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER UNIQUE NOT NULL REFERENCES products(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      opening_stock INTEGER NOT NULL DEFAULT 0,
      stock_in INTEGER NOT NULL DEFAULT 0,
      stock_out INTEGER NOT NULL DEFAULT 0,
      reversals INTEGER NOT NULL DEFAULT 0,
      available_stock INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 10,
      manual_override INTEGER NOT NULL DEFAULT 0,
      remarks TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      mobile TEXT DEFAULT '',
      address TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS supplier_stock_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      opening_stock INTEGER NOT NULL DEFAULT 0,
      stock_in INTEGER NOT NULL DEFAULT 0,
      stock_out INTEGER NOT NULL DEFAULT 0,
      reversals INTEGER NOT NULL DEFAULT 0,
      available_stock INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      pending_amount REAL NOT NULL DEFAULT 0,
      remarks TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(supplier_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS stock_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_code TEXT UNIQUE NOT NULL,
      transaction_date TEXT NOT NULL,
      supplier_id INTEGER REFERENCES suppliers(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      transaction_type TEXT NOT NULL CHECK(transaction_type IN (
        'OWNER_STOCK_IN',
        'OWNER_STOCK_OUT',
        'SUPPLIER_STOCK_IN',
        'SUPPLIER_STOCK_OUT',
        'STOCK_ADJUSTMENT',
        'REVERSAL'
      )),
      quantity INTEGER NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      pending_amount REAL NOT NULL DEFAULT 0,
      invoice_ref TEXT DEFAULT '',
      reason TEXT DEFAULT '',
      description TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'REVERSED')),
      reversed_transaction_id INTEGER REFERENCES stock_transactions(id),
      created_by TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_transaction_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL REFERENCES stock_transactions(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL DEFAULT 0,
      remarks TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS supplier_stock_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      transaction_id INTEGER REFERENCES stock_transactions(id),
      transaction_type TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      previous_stock INTEGER NOT NULL DEFAULT 0,
      new_stock INTEGER NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      pending_amount REAL NOT NULL DEFAULT 0,
      transaction_date TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
      transaction_id INTEGER REFERENCES stock_transactions(id),
      payment_date TEXT NOT NULL,
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      pending_amount REAL NOT NULL DEFAULT 0,
      payment_mode TEXT NOT NULL DEFAULT 'CASH',
      remarks TEXT DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      record_id TEXT NOT NULL,
      module_name TEXT NOT NULL,
      field_changed TEXT NOT NULL,
      previous_value TEXT DEFAULT '',
      new_value TEXT DEFAULT '',
      changed_at TEXT NOT NULL,
      admin_user TEXT NOT NULL,
      reason TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tx_date ON stock_transactions(transaction_date);
    CREATE INDEX IF NOT EXISTS idx_tx_supplier ON stock_transactions(supplier_id);
    CREATE INDEX IF NOT EXISTS idx_tx_product ON stock_transactions(product_id);
    CREATE INDEX IF NOT EXISTS idx_tx_category ON stock_transactions(category_id);
    CREATE INDEX IF NOT EXISTS idx_tx_type ON stock_transactions(transaction_type);
    CREATE INDEX IF NOT EXISTS idx_supplier_stock_sup ON supplier_stock_records(supplier_id);
    CREATE INDEX IF NOT EXISTS idx_audit_module ON audit_logs(module_name);
    CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_logs(changed_at);
  `);
}

function seedDefaults(db) {
  const now = nowISO();

  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount === 0) {
    const adminPerms = JSON.stringify({
      view_dashboard: true,
      manage_owner_stock: true,
      manage_categories: true,
      manage_products: true,
      manage_suppliers: true,
      manage_transactions: true,
      view_reports: true,
      export_reports: true,
      view_audit_logs: true,
      manage_backup: true,
      manage_permissions: true,
      manage_settings: true
    });
    const staffPerms = JSON.stringify({
      view_dashboard: true,
      manage_owner_stock: false,
      manage_categories: false,
      manage_products: false,
      manage_suppliers: false,
      manage_transactions: false,
      view_reports: true,
      export_reports: false,
      view_audit_logs: false,
      manage_backup: false,
      manage_permissions: false,
      manage_settings: false
    });
    db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, permissions, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run('admin', hashPassword('admin123'), 'SRS Admin', 'ADMIN', adminPerms, now, now);

    db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, permissions, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run('staff', hashPassword('staff123'), 'SRS Staff', 'STAFF', staffPerms, now, now);
  }

  const catCount = db.prepare('SELECT COUNT(*) as c FROM categories').get().c;
  if (catCount === 0) {
    const defaultCats = [
      { name: 'JIO PHONE', code: 'JIO_PHONE', desc: 'Jio Phone Handsets & Devices', threshold: 10 },
      { name: 'JIO EC', code: 'JIO_EC', desc: 'Jio Electronic Recharge / Easy Charge', threshold: 20 },
      { name: 'JIO SIM', code: 'JIO_SIM', desc: 'Jio SIM Cards & Starter Kits', threshold: 25 }
    ];
    for (const c of defaultCats) {
      db.prepare(`
        INSERT INTO categories (name, code, description, low_stock_threshold, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?)
      `).run(c.name, c.code, c.desc, c.threshold, now, now);
    }
  }

  const prodCount = db.prepare('SELECT COUNT(*) as c FROM products').get().c;
  if (prodCount === 0) {
    const cats = db.prepare('SELECT id, name FROM categories').all();
    const catMap = Object.fromEntries(cats.map((c) => [c.name, c.id]));

    const defaultProds = [
      { code: 'JP-001', name: 'Jio Phone', cat: 'JIO PHONE', price: 999, threshold: 10 },
      { code: 'JE-001', name: 'Jio EC Balance', cat: 'JIO EC', price: 1, threshold: 500 },
      { code: 'JS-001', name: 'Jio 4G/5G SIM Card', cat: 'JIO SIM', price: 50, threshold: 25 }
    ];

    for (const p of defaultProds) {
      const catId = catMap[p.cat];
      if (!catId) continue;
      const res = db.prepare(`
        INSERT INTO products (product_code, name, category_id, unit, default_price, low_stock_threshold, remarks, is_active, created_at, updated_at)
        VALUES (?, ?, ?, 'PCS', ?, ?, 'Default product', 1, ?, ?)
      `).run(p.code, p.name, catId, p.price, p.threshold, now, now);

      db.prepare(`
        INSERT INTO owner_stock_records (product_id, category_id, opening_stock, stock_in, stock_out, reversals, available_stock, low_stock_threshold, manual_override, remarks, created_at, updated_at)
        VALUES (?, ?, 0, 0, 0, 0, 0, ?, 0, 'Initial record', ?, ?)
      `).run(res.lastInsertRowid, catId, p.threshold, now, now);
    }
  }

  const settingsCount = db.prepare('SELECT COUNT(*) as c FROM app_settings').get().c;
  if (settingsCount === 0) {
    const defaults = [
      ['company_name', 'SRS Agencies'],
      ['company_subtitle', 'Offline Stock Management System'],
      ['currency_symbol', '₹'],
      ['default_owner_threshold', '10'],
      ['default_supplier_threshold', '5'],
      ['last_backup_at', 'Never']
    ];
    for (const [k, v] of defaults) {
      db.prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)').run(k, v, now);
    }
  }
}

module.exports = {
  DB_PATH,
  getDb,
  resetDbConnection,
  runInTransaction,
  logAudit,
  hashPassword,
  nowISO
};
