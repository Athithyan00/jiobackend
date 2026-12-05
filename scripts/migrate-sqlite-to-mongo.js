require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { MongoClient } = require('mongodb');

const tables = [
  'users', 'categories', 'products', 'owner_stock_records', 'suppliers',
  'supplier_stock_records', 'stock_transactions', 'stock_transaction_items',
  'supplier_stock_history', 'payments', 'audit_logs', 'app_settings'
];
const sqlitePath = path.join(__dirname, '..', 'data', 'srs_agencies.db');

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured.');
  if (!fs.existsSync(sqlitePath)) throw new Error(`SQLite source database was not found at ${sqlitePath}.`);

  const source = new DatabaseSync(sqlitePath, { readOnly: true });
  const rowsByTable = Object.fromEntries(tables.map((table) => [table, source.prepare(`SELECT * FROM ${table}`).all()]));
  source.close();

  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  try {
    const db = client.db(process.env.MONGODB_DB || undefined);
    for (const table of [...tables, 'sessions', '_counters']) {
      const count = await db.collection(table).countDocuments();
      if (count) throw new Error(`MongoDB collection '${table}' already contains documents. Migration stopped without changing either database.`);
    }

    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        for (const table of tables) {
          const rows = rowsByTable[table];
          if (!rows.length) continue;
          const documents = rows.map((row) => {
            const doc = { ...row };
            if (table === 'users') {
              try { doc.permissions = JSON.parse(doc.permissions || '{}'); }
              catch { doc.permissions = {}; }
            }
            return doc;
          });
          for (let i = 0; i < documents.length; i += 500) {
            await db.collection(table).insertMany(documents.slice(i, i + 500), { ordered: true, session });
          }
          const maxId = rows.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0);
          if (maxId) await db.collection('_counters').updateOne({ _id: table }, { $set: { sequence: maxId } }, { upsert: true, session });
        }
      });
    } finally {
      await session.endSession();
    }

    for (const table of tables) {
      const expected = rowsByTable[table].length;
      const actual = await db.collection(table).countDocuments();
      if (actual !== expected) throw new Error(`Verification failed for '${table}': expected ${expected}, found ${actual}. SQLite files were kept.`);
      process.stdout.write(`Migrated ${table}: ${actual} documents\n`);
    }

    await client.close();
    for (const suffix of ['', '-shm', '-wal']) {
      const file = `${sqlitePath}${suffix}`;
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    process.stdout.write('MongoDB migration verified; SQLite database and WAL files were removed.\n');
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}

main().catch((error) => {
  process.stderr.write(`Migration failed: ${error.message}\n`);
  process.exitCode = 1;
});
