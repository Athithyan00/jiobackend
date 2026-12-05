require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { connectDb } = require('./db/database');
const { attachUser } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const inventoryRoutes = require('./routes/inventory');
const supplierRoutes = require('./routes/suppliers');
const transactionRoutes = require('./routes/transactions');
const reportRoutes = require('./routes/reports');

const app = express();
const PORT = process.env.PORT || 4000;

const corsOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:4173,http://localhost:5173,http://localhost:8080,http://127.0.0.1:3000,http://127.0.0.1:4173,http://127.0.0.1:5173,http://127.0.0.1:8080')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    // Requests from native clients and same-origin requests may omit Origin.
    if (!origin || corsOrigins.includes(origin)) return callback(null, true);
    return callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  }
}));
app.use(express.json({ limit: '25mb' }));
app.use((req, res, next) => connectDb().then(() => next()).catch(next));
app.use(attachUser);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', app: 'SRS Agencies Stock Management', offline: false, database: 'mongodb' });
});

app.use('/api/auth', authRoutes);
app.use('/api', inventoryRoutes);
app.use('/api', supplierRoutes);
app.use('/api', transactionRoutes);
app.use('/api', reportRoutes);

// Serve a local frontend build when one is present.
const clientDist = path.join(__dirname, 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

if (require.main === module) {
  connectDb().then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`SRS Agencies Stock Management Server running at http://localhost:${PORT}`);
    });
  }).catch((error) => {
    console.error('MongoDB startup failed:', error.message);
    process.exitCode = 1;
  });
}

module.exports = app;
