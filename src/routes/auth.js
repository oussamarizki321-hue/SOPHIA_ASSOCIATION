const express = require('express');
const { getDb } = require('../db/database');
const { hashSecret, verifySecret, generateToken } = require('../utils/crypto');
const { SESSION_COOKIE } = require('../middleware/auth');

const router = express.Router();

function createSession(res, role, userId) {
  const db = getDb();
  const token = generateToken(32);
  db.prepare(
    `INSERT INTO sessions (token, role, user_id, expires_at)
     VALUES (?, ?, ?, datetime('now', '+7 days'))`
  ).run(token, role, userId);

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

// POST /api/auth/admin/login
router.post('/admin/login', (req, res) => {
  const { accessCode } = req.body || {};
  if (!accessCode || typeof accessCode !== 'string') {
    return res.status(400).json({ error: 'Access code is required' });
  }

  const db = getDb();
  const admins = db.prepare('SELECT id, name, email, code_hash FROM admins').all();
  const matched = admins.find((a) => verifySecret(accessCode.trim(), a.code_hash));

  if (!matched) {
    return res.status(401).json({ error: 'Invalid administrator access code' });
  }

  createSession(res, 'admin', matched.id);
  return res.json({
    ok: true,
    role: 'admin',
    user: { id: matched.id, name: matched.name, email: matched.email },
  });
});

// POST /api/auth/student/register
router.post('/student/register', (req, res) => {
  const { full_name, email, password, phone = '', preferred_language = 'en' } = req.body || {};

  if (!full_name || String(full_name).trim().length < 2) {
    return res.status(400).json({ error: 'Full name is required (at least 2 characters)' });
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
    return res.status(400).json({ error: 'A valid email address is required' });
  }
  if (!password || String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const db = getDb();

  const existing = db.prepare('SELECT id FROM students WHERE email = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const passwordHash = hashSecret(password);
  const result = db
    .prepare(
      `INSERT INTO students (full_name, email, password_hash, phone, preferred_language, status)
       VALUES (?, ?, ?, ?, ?, 'active')`
    )
    .run(
      String(full_name).trim(),
      normalizedEmail,
      passwordHash,
      String(phone || '').trim(),
      ['en', 'fr', 'ar'].includes(preferred_language) ? preferred_language : 'en'
    );

  const studentId = Number(result.lastInsertRowid);
  const student = db
    .prepare(
      'SELECT id, full_name, email, phone, preferred_language, status, created_at FROM students WHERE id = ?'
    )
    .get(studentId);

  createSession(res, 'student', studentId);
  return res.status(201).json({ ok: true, role: 'student', user: student });
});

// POST /api/auth/student/login
router.post('/student/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const db = getDb();
  const student = db
    .prepare('SELECT * FROM students WHERE email = ?')
    .get(normalizedEmail);

  if (!student || !verifySecret(password, student.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  if (student.status !== 'active') {
    return res.status(403).json({ error: 'Your account is currently deactivated. Please contact support.' });
  }

  createSession(res, 'student', student.id);
  const { password_hash, ...safeStudent } = student;
  return res.json({ ok: true, role: 'student', user: safeStudent });
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    const db = getDb();
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  return res.json({ ok: true });
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  if (!req.auth) {
    return res.json({ authenticated: false, role: null, user: null });
  }
  return res.json({
    authenticated: true,
    role: req.auth.role,
    user: req.auth.user,
  });
});

module.exports = router;
