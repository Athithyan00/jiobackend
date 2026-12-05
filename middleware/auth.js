const { getDb } = require('../db/database');

// Simple offline session store (persisted in-memory, also supports x-user-id header for local offline use)
const activeTokens = new Map();

function createSessionToken(user) {
  const token = `${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  activeTokens.set(token, user.id);
  return token;
}

function removeSessionToken(token) {
  activeTokens.delete(token);
}

function attachUser(req, res, next) {
  const db = getDb();
  const token = req.headers['x-auth-token'];
  const userIdHeader = req.headers['x-user-id'];

  let userId = null;
  if (token && activeTokens.has(token)) {
    userId = activeTokens.get(token);
  } else if (userIdHeader) {
    userId = Number(userIdHeader);
  }

  if (userId) {
    const user = db.prepare('SELECT id, username, full_name, role, permissions, is_active FROM users WHERE id = ?').get(userId);
    if (user && user.is_active) {
      let perms = {};
      try {
        perms = JSON.parse(user.permissions || '{}');
      } catch (_) {
        perms = {};
      }
      req.currentUser = {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role,
        permissions: perms
      };
    }
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.currentUser) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  next();
}

function requirePermission(permKey) {
  return (req, res, next) => {
    if (!req.currentUser) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    if (req.currentUser.role === 'ADMIN') {
      return next();
    }
    if (req.currentUser.permissions && req.currentUser.permissions[permKey] === true) {
      return next();
    }
    return res.status(403).json({
      error: `Permission denied. Staff does not have '${permKey}' permission.`
    });
  };
}

function requireAdmin(req, res, next) {
  if (!req.currentUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.currentUser.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

module.exports = {
  createSessionToken,
  removeSessionToken,
  attachUser,
  requireAuth,
  requirePermission,
  requireAdmin
};
