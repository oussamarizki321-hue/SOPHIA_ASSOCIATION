const { getDb } = require('../db/database');

const SESSION_COOKIE = 'sofia_session';

function attachSession(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  req.auth = null;

  if (!token) return next();

  const db = getDb();
  const session = db
    .prepare(
      `SELECT id, token, role, user_id, expires_at
       FROM sessions
       WHERE token = ? AND expires_at > datetime('now')`
    )
    .get(token);

  if (!session) {
    res.clearCookie(SESSION_COOKIE);
    return next();
  }

  if (session.role === 'admin') {
    const admin = db
      .prepare('SELECT id, name, email, created_at FROM admins WHERE id = ?')
      .get(session.user_id);
    if (admin) {
      req.auth = { role: 'admin', userId: admin.id, user: admin, token: session.token };
    }
  } else if (session.role === 'student') {
    const student = db
      .prepare(
        'SELECT id, full_name, email, phone, preferred_language, status, created_at FROM students WHERE id = ?'
      )
      .get(session.user_id);
    if (student && student.status === 'active') {
      req.auth = { role: 'student', userId: student.id, user: student, token: session.token };
    } else if (student && student.status !== 'active') {
      res.clearCookie(SESSION_COOKIE);
    }
  }

  next();
}

function requireAdmin(req, res, next) {
  if (!req.auth || req.auth.role !== 'admin') {
    return res.status(401).json({ error: 'Administrator authentication required' });
  }
  next();
}

function requireStudent(req, res, next) {
  if (!req.auth || req.auth.role !== 'student') {
    return res.status(401).json({ error: 'Student authentication required' });
  }
  next();
}

module.exports = {
  SESSION_COOKIE,
  attachSession,
  requireAdmin,
  requireStudent,
};
