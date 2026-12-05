const crypto = require('node:crypto');
const { getDb } = require('../db/database');

function tokenHash(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

async function createSessionToken(user) {
  const token = crypto.randomBytes(32).toString('base64url');
  await getDb().collection('sessions').insertOne({
    token_hash: tokenHash(token), user_id: user.id,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  });
  return token;
}

async function removeSessionToken(token) {
  if (token) await getDb().collection('sessions').deleteOne({ token_hash: tokenHash(token) });
}

async function attachUser(req, res, next) {
  try {
    const token = req.headers['x-auth-token'];
    if (!token) return next();

    const database = getDb();
    const session = await database.collection('sessions').findOne({ token_hash: tokenHash(token), expires_at: { $gt: new Date() } });
    if (!session) return next();
    const user = await database.collection('users').findOne({ id: Number(session.user_id), is_active: 1 });
    if (user) {
      req.currentUser = {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role,
        permissions: user.permissions || {}
      };
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireAuth(req, res, next) {
  if (!req.currentUser) return res.status(401).json({ error: 'Authentication required. Please log in.' });
  next();
}

function requirePermission(permKey) {
  return (req, res, next) => {
    if (!req.currentUser) return res.status(401).json({ error: 'Authentication required. Please log in.' });
    if (req.currentUser.role === 'ADMIN' || req.currentUser.permissions?.[permKey] === true) return next();
    return res.status(403).json({ error: `Permission denied. Staff does not have '${permKey}' permission.` });
  };
}

function requireAdmin(req, res, next) {
  if (!req.currentUser) return res.status(401).json({ error: 'Authentication required.' });
  if (req.currentUser.role !== 'ADMIN') return res.status(403).json({ error: 'Admin access required.' });
  next();
}

module.exports = { createSessionToken, removeSessionToken, attachUser, requireAuth, requirePermission, requireAdmin };
