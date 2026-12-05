const express = require('express');
const router = express.Router();
const { getDb, hashPassword, nowISO, logAudit, runInTransaction } = require('../db/database');
const { createSessionToken, removeSessionToken, requireAuth, requireAdmin } = require('../middleware/auth');

router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE username = ? AND is_active = 1').get(String(username).trim());
  if (!user || user.password_hash !== hashPassword(password)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  const token = createSessionToken(user);
  let permissions = {};
  try {
    permissions = JSON.parse(user.permissions || '{}');
  } catch (_) {
    permissions = {};
  }
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      permissions
    }
  });
});

router.post('/logout', (req, res) => {
  const token = req.headers['x-auth-token'];
  if (token) removeSessionToken(token);
  res.json({ success: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.currentUser });
});

router.get('/users', requireAdmin, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT id, username, full_name, role, permissions, is_active, created_at, updated_at FROM users ORDER BY id ASC').all();
  res.json(rows.map((u) => ({
    ...u,
    permissions: JSON.parse(u.permissions || '{}')
  })));
});

router.post('/users', requireAdmin, (req, res) => {
  const { username, password, full_name, role, permissions } = req.body || {};
  if (!username || !password || !full_name) {
    return res.status(400).json({ error: 'Username, password, and full name are required.' });
  }
  const normalizedRole = role === 'ADMIN' ? 'ADMIN' : 'STAFF';
  const now = nowISO();
  try {
    const result = runInTransaction((db) => {
      const info = db.prepare(`
        INSERT INTO users (username, password_hash, full_name, role, permissions, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        String(username).trim(),
        hashPassword(password),
        String(full_name).trim(),
        normalizedRole,
        JSON.stringify(permissions || {}),
        now,
        now
      );
      logAudit(db, {
        recordId: info.lastInsertRowid,
        moduleName: 'Users & Permissions',
        fieldChanged: 'created_user',
        previousValue: '',
        newValue: `${username} (${normalizedRole})`,
        adminUser: req.currentUser.username,
        reason: 'Created new user'
      });
      return info.lastInsertRowid;
    });
    res.status(201).json({ id: result, message: 'User created successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/users/:id/permissions', requireAdmin, (req, res) => {
  const userId = Number(req.params.id);
  const { permissions, full_name, role, is_active, password, reason } = req.body || {};
  const now = nowISO();

  try {
    runInTransaction((db) => {
      const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      if (!existing) throw new Error('User not found.');

      const newPerms = permissions !== undefined ? JSON.stringify(permissions) : existing.permissions;
      const newFullName = full_name !== undefined ? String(full_name).trim() : existing.full_name;
      const newRole = role !== undefined ? (role === 'ADMIN' ? 'ADMIN' : 'STAFF') : existing.role;
      const newActive = is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active;
      const newPassHash = password ? hashPassword(password) : existing.password_hash;

      db.prepare(`
        UPDATE users
        SET full_name = ?, role = ?, permissions = ?, is_active = ?, password_hash = ?, updated_at = ?
        WHERE id = ?
      `).run(newFullName, newRole, newPerms, newActive, newPassHash, now, userId);

      if (newPerms !== existing.permissions) {
        logAudit(db, {
          recordId: userId,
          moduleName: 'Admin & Staff Permissions',
          fieldChanged: 'permissions',
          previousValue: existing.permissions,
          newValue: newPerms,
          adminUser: req.currentUser.username,
          reason: reason || 'Updated user permissions'
        });
      }
      if (newRole !== existing.role) {
        logAudit(db, {
          recordId: userId,
          moduleName: 'Admin & Staff Permissions',
          fieldChanged: 'role',
          previousValue: existing.role,
          newValue: newRole,
          adminUser: req.currentUser.username,
          reason: reason || 'Updated user role'
        });
      }
    });
    res.json({ success: true, message: 'User permissions updated.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
