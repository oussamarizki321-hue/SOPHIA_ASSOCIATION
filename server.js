require('dotenv').config();
const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { getDb } = require('./src/db/database');
const { attachSession } = require('./src/middleware/auth');
const authRoutes = require('./src/routes/auth');
const publicRoutes = require('./src/routes/public');
const studentRoutes = require('./src/routes/student');
const adminRoutes = require('./src/routes/admin');

// Initialize database and seed initial data on startup
getDb();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(attachSession);

// Serve static assets & uploaded media
app.use(express.static(path.resolve(__dirname, 'public')));
const uploadsDir = process.env.VERCEL ? '/tmp/uploads' : path.resolve(__dirname, 'uploads');
app.use('/uploads', express.static(uploadsDir));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Single entry point fallback for SPA routes
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.resolve(__dirname, 'public', 'index.html'));
});

// Global error handler
app.use((err, req, res, _next) => {
  console.error('[SERVER ERROR]', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`SOFIA LANGUAGES server running at http://localhost:${PORT}`);
  });
}

module.exports = app;
