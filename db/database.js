const { MongoClient } = require('mongodb');
const crypto = require('node:crypto');

const COLLECTIONS = [
  'users', 'categories', 'products', 'owner_stock_records', 'suppliers',
  'supplier_stock_records', 'stock_transactions', 'stock_transaction_items',
  'supplier_stock_history', 'payments', 'audit_logs', 'app_settings', 'sessions'
];

let client;
let db;
let connectPromise;

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

function nowISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function getDb() {
  if (!db) throw new Error('MongoDB is not connected. Call connectDb() before serving requests.');
  return db;
}

async function nextId(database, collectionName, session) {
  const result = await database.collection('_counters').findOneAndUpdate(
    { _id: collectionName },
    { $inc: { sequence: 1 } },
    { upsert: true, returnDocument: 'after', session }
  );
  return result.sequence;
}

async function insertRecord(database, collectionName, document, session) {
  const id = await nextId(database, collectionName, session);
  await database.collection(collectionName).insertOne({ id, ...document }, { session });
  return id;
}

async function logAudit(database, {
  recordId, moduleName, fieldChanged, previousValue, newValue, adminUser, reason
}, session) {
  return insertRecord(database, 'audit_logs', {
    record_id: String(recordId),
    module_name: String(moduleName),
    field_changed: String(fieldChanged),
    previous_value: previousValue == null ? '' : String(previousValue),
    new_value: newValue == null ? '' : String(newValue),
    changed_at: nowISO(),
    admin_user: String(adminUser || 'admin'),
    reason: String(reason || 'Manual update')
  }, session);
}

async function runInTransaction(fn) {
  const database = getDb();
  const session = client.startSession();
  try {
    let value;
    try {
      await session.withTransaction(async () => { value = await fn(database, session); });
    } catch (error) {
      // MongoDB standalone servers do not support multi-document transactions.
      // Atlas and replica-set deployments use the transactional path above.
      if (error.code !== 20 && error.codeName !== 'IllegalOperation') throw error;
      value = await fn(database, undefined);
    }
    return value;
  } finally {
    await session.endSession();
  }
}

async function seedDefaults(database) {
  const now = nowISO();
  const users = database.collection('users');
  if (await users.estimatedDocumentCount() === 0) {
    const adminPermissions = {
      view_dashboard: true, manage_owner_stock: true, manage_categories: true,
      manage_products: true, manage_suppliers: true, manage_transactions: true,
      view_reports: true, export_reports: true, view_audit_logs: true,
      manage_backup: true, manage_permissions: true, manage_settings: true
    };
    const staffPermissions = {
      view_dashboard: true, manage_owner_stock: false, manage_categories: false,
      manage_products: false, manage_suppliers: false, manage_transactions: false,
      view_reports: true, export_reports: false, view_audit_logs: false,
      manage_backup: false, manage_permissions: false, manage_settings: false
    };
    await insertRecord(database, 'users', {
      username: 'admin', password_hash: hashPassword('admin123'), full_name: 'SRS Admin',
      role: 'ADMIN', permissions: adminPermissions, is_active: 1, created_at: now, updated_at: now
    });
    await insertRecord(database, 'users', {
      username: 'staff', password_hash: hashPassword('staff123'), full_name: 'SRS Staff',
      role: 'STAFF', permissions: staffPermissions, is_active: 1, created_at: now, updated_at: now
    });
  }

  const categories = database.collection('categories');
  if (await categories.estimatedDocumentCount() === 0) {
    const defaults = [
      ['JIO PHONE', 'JIO_PHONE', 'Jio Phone Handsets & Devices', 10],
      ['JIO EC', 'JIO_EC', 'Jio Electronic Recharge / Easy Charge', 20],
      ['JIO SIM', 'JIO_SIM', 'Jio SIM Cards & Starter Kits', 25]
    ];
    for (const [name, code, description, threshold] of defaults) {
      await insertRecord(database, 'categories', {
        name, code, description, low_stock_threshold: threshold,
        is_active: 1, created_at: now, updated_at: now
      });
    }
  }

  const products = database.collection('products');
  if (await products.estimatedDocumentCount() === 0) {
    const categoryRows = await categories.find({}).toArray();
    const categoryIds = Object.fromEntries(categoryRows.map((category) => [category.name, category.id]));
    const defaults = [
      ['JP-001', 'Jio Phone', 'JIO PHONE', 999, 10],
      ['JE-001', 'Jio EC Balance', 'JIO EC', 1, 500],
      ['JS-001', 'Jio 4G/5G SIM Card', 'JIO SIM', 50, 25]
    ];
    for (const [product_code, name, categoryName, default_price, threshold] of defaults) {
      const category_id = categoryIds[categoryName];
      if (!category_id) continue;
      const product_id = await insertRecord(database, 'products', {
        product_code, name, category_id, unit: 'PCS', default_price,
        low_stock_threshold: threshold, remarks: 'Default product', is_active: 1,
        created_at: now, updated_at: now
      });
      await insertRecord(database, 'owner_stock_records', {
        product_id, category_id, opening_stock: 0, stock_in: 0, stock_out: 0,
        reversals: 0, available_stock: 0, low_stock_threshold: threshold,
        manual_override: 0, remarks: 'Initial record', created_at: now, updated_at: now
      });
    }
  }

  const settings = database.collection('app_settings');
  if (await settings.estimatedDocumentCount() === 0) {
    const defaults = [
      ['company_name', 'SRS Agencies'],
      ['company_subtitle', 'Stock Management System'],
      ['currency_symbol', '₹'],
      ['default_owner_threshold', '10'],
      ['default_supplier_threshold', '5'],
      ['last_backup_at', 'Never']
    ];
    for (const [key, value] of defaults) {
      await insertRecord(database, 'app_settings', { key, value, updated_at: now });
    }
  }
}

async function connectDb() {
  if (db) return db;
  if (!connectPromise) {
    connectPromise = (async () => {
      const uri = process.env.MONGODB_URI;
      if (!uri) throw new Error('MONGODB_URI is required. Set it in the environment before starting the API.');
      client = new MongoClient(uri);
      await client.connect();
      db = client.db(process.env.MONGODB_DB || undefined);

      for (const name of COLLECTIONS) {
        await db.collection(name).createIndex({ id: 1 }, { unique: true, sparse: true });
      }
      await db.collection('users').createIndex({ username: 1 }, { unique: true });
      await db.collection('categories').createIndex({ name: 1 }, { unique: true });
      await db.collection('categories').createIndex({ code: 1 }, { unique: true });
      await db.collection('products').createIndex({ product_code: 1 }, { unique: true });
      await db.collection('owner_stock_records').createIndex({ product_id: 1 }, { unique: true });
      await db.collection('suppliers').createIndex({ supplier_code: 1 }, { unique: true });
      await db.collection('supplier_stock_records').createIndex({ supplier_id: 1, product_id: 1 }, { unique: true });
      await db.collection('stock_transactions').createIndex({ transaction_code: 1 }, { unique: true });
      await db.collection('stock_transactions').createIndex({ transaction_date: 1, supplier_id: 1, product_id: 1, category_id: 1, transaction_type: 1 });
      await db.collection('audit_logs').createIndex({ module_name: 1, changed_at: -1 });
      await db.collection('payments').createIndex({ supplier_id: 1, payment_date: 1 });
      await db.collection('app_settings').createIndex({ key: 1 }, { unique: true });
      await db.collection('sessions').createIndex({ token_hash: 1 }, { unique: true });
      await db.collection('sessions').createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });
      await seedDefaults(db);
      return db;
    })().catch(async (error) => {
      connectPromise = null;
      db = null;
      if (client) await client.close().catch(() => {});
      client = null;
      throw error;
    });
  }
  return connectPromise;
}

async function resetDbConnection() {
  if (client) await client.close();
  client = null;
  db = null;
  connectPromise = null;
}

module.exports = {
  COLLECTIONS,
  connectDb,
  getDb,
  resetDbConnection,
  runInTransaction,
  insertRecord,
  nextId,
  logAudit,
  hashPassword,
  nowISO
};
