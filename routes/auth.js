const express = require('express');
const router = express.Router();
const { getDb, hashPassword, nowISO, logAudit, insertRecord, runInTransaction } = require('../db/database');
const { createSessionToken, removeSessionToken, requireAuth, requireAdmin } = require('../middleware/auth');

router.post('/login', async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: 'Username and password are required.' });
    const user = await getDb().collection('users').findOne({ username: String(username).trim(), is_active: 1 });
    if (!user || user.password_hash !== hashPassword(password)) return res.status(401).json({ error: 'Invalid username or password.' });
    const token = await createSessionToken(user);
    res.json({ token, user: { id: user.id, username: user.username, full_name: user.full_name, role: user.role, permissions: user.permissions || {} } });
  } catch (error) { next(error); }
});

router.post('/logout', async (req, res, next) => {
  try { await removeSessionToken(req.headers['x-auth-token']); res.json({ success: true }); }
  catch (error) { next(error); }
});

router.get('/me', requireAuth, (req, res) => res.json({ user: req.currentUser }));

router.get('/users', requireAdmin, async (req, res, next) => {
  try {
    const rows = await getDb().collection('users').find({}, {
      projection: { _id: 0, id: 1, username: 1, full_name: 1, role: 1, permissions: 1, is_active: 1, created_at: 1, updated_at: 1 }
    }).sort({ id: 1 }).toArray();
    res.json(rows);
  } catch (error) { next(error); }
});

router.post('/users', requireAdmin, async (req, res, next) => {
  try {
    const { username, password, full_name, role, permissions } = req.body || {};
    if (!username || !password || !full_name) return res.status(400).json({ error: 'Username, password, and full name are required.' });
    const normalizedRole = role === 'ADMIN' ? 'ADMIN' : 'STAFF';
    const now = nowISO();
    const id = await runInTransaction(async (db, session) => {
      const newId = await insertRecord(db, 'users', {
        username: String(username).trim(), password_hash: hashPassword(password),
        full_name: String(full_name).trim(), role: normalizedRole,
        permissions: permissions || {}, is_active: 1, created_at: now, updated_at: now
      }, session);
      await logAudit(db, {
        recordId: newId, moduleName: 'Users & Permissions', fieldChanged: 'created_user',
        previousValue: '', newValue: `${username} (${normalizedRole})`,
        adminUser: req.currentUser.username, reason: 'Created new user'
      }, session);
      return newId;
    });
    res.status(201).json({ id, message: 'User created successfully.' });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

router.put('/users/:id/permissions', requireAdmin, async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    const { permissions, full_name, role, is_active, password, reason } = req.body || {};
    const now = nowISO();
    await runInTransaction(async (db, session) => {
      const users = db.collection('users');
      const existing = await users.findOne({ id: userId }, { session });
      if (!existing) throw new Error('User not found.');
      const nextPermissions = permissions !== undefined ? permissions : (existing.permissions || {});
      const nextName = full_name !== undefined ? String(full_name).trim() : existing.full_name;
      const nextRole = role !== undefined ? (role === 'ADMIN' ? 'ADMIN' : 'STAFF') : existing.role;
      const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active;
      const update = {
        full_name: nextName, role: nextRole, permissions: nextPermissions,
        is_active: nextActive, updated_at: now
      };
      if (password) update.password_hash = hashPassword(password);
      await users.updateOne({ id: userId }, { $set: update }, { session });
      if (JSON.stringify(nextPermissions) !== JSON.stringify(existing.permissions || {})) {
        await logAudit(db, {
          recordId: userId, moduleName: 'Admin & Staff Permissions', fieldChanged: 'permissions',
          previousValue: JSON.stringify(existing.permissions || {}), newValue: JSON.stringify(nextPermissions),
          adminUser: req.currentUser.username, reason: reason || 'Updated user permissions'
        }, session);
      }
      if (nextRole !== existing.role) {
        await logAudit(db, {
          recordId: userId, moduleName: 'Admin & Staff Permissions', fieldChanged: 'role',
          previousValue: existing.role, newValue: nextRole,
          adminUser: req.currentUser.username, reason: reason || 'Updated user role'
        }, session);
      }
    });
    res.json({ success: true, message: 'User permissions updated.' });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

module.exports = router;
