const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const multer = require('multer');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { hashSecret, generateCertificateCode } = require('../utils/crypto');
const { broadcast } = require('../utils/events');

const router = express.Router();
router.use(requireAdmin);

// Configure multer for image & video uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const isVideo = file.mimetype.startsWith('video/');
    const isImage = file.mimetype.startsWith('image/');
    const baseUploads = process.env.VERCEL ? '/tmp/uploads' : path.resolve(process.cwd(), 'uploads');
    const dir = path.resolve(baseUploads, isVideo ? 'videos' : isImage ? 'images' : 'files');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.bin';
    const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    cb(null, safeName);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB max
});

// POST /api/admin/upload
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  const isVideo = req.file.mimetype.startsWith('video/');
  const isImage = req.file.mimetype.startsWith('image/');
  const folder = isVideo ? 'videos' : isImage ? 'images' : 'files';
  const url = `/uploads/${folder}/${req.file.filename}`;
  res.json({ ok: true, url, filename: req.file.filename, mimetype: req.file.mimetype });
});

// GET /api/admin/overview
router.get('/overview', (req, res) => {
  const db = getDb();
  const stats = {
    total_students: db.prepare('SELECT COUNT(*) AS c FROM students').get().c,
    total_languages: db.prepare('SELECT COUNT(*) AS c FROM languages').get().c,
    total_courses: db.prepare('SELECT COUNT(*) AS c FROM courses').get().c,
    total_recorded_lessons: db.prepare('SELECT COUNT(*) AS c FROM recorded_lessons').get().c,
    total_resources: db.prepare('SELECT COUNT(*) AS c FROM educational_resources').get().c,
    total_live_lessons: db.prepare('SELECT COUNT(*) AS c FROM live_lessons').get().c,
    total_bookings: db.prepare('SELECT COUNT(*) AS c FROM bookings').get().c,
    confirmed_revenue_mad:
      db
        .prepare("SELECT COALESCE(SUM(amount_mad), 0) AS total FROM payments WHERE status = 'confirmed'")
        .get().total || 0,
  };

  const recent_registrations = db
    .prepare(
      'SELECT id, full_name, email, phone, preferred_language, status, created_at FROM students ORDER BY created_at DESC LIMIT 8'
    )
    .all();

  const recent_bookings = db
    .prepare(
      `SELECT b.*, s.full_name AS student_name, s.email AS student_email,
              l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar,
              c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar,
              ll.title_en AS live_title_en, ll.title_fr AS live_title_fr, ll.title_ar AS live_title_ar,
              l.name_en AS language_name, c.title_en AS course_title, ll.title_en AS live_title
       FROM bookings b
       JOIN students s ON s.id = b.student_id
       LEFT JOIN languages l ON l.id = b.language_id
       LEFT JOIN courses c ON c.id = b.course_id
       LEFT JOIN live_lessons ll ON ll.id = b.live_lesson_id
       ORDER BY b.created_at DESC
       LIMIT 10`
    )
    .all();

  res.json({ stats, recent_registrations, recent_bookings });
});

// ==================== STUDENTS ====================
router.get('/students', (req, res) => {
  const db = getDb();
  const q = (req.query.q || '').trim().toLowerCase();
  const status = (req.query.status || '').trim();

  let sql = `
    SELECT s.id, s.full_name, s.email, s.phone, s.preferred_language, s.status, s.created_at,
           (SELECT COUNT(*) FROM enrollments e WHERE e.student_id = s.id) AS enrollment_count,
           (SELECT COUNT(*) FROM bookings b WHERE b.student_id = s.id) AS booking_count,
           (SELECT COUNT(*) FROM certificates cert WHERE cert.student_id = s.id) AS certificate_count
    FROM students s
    WHERE 1=1
  `;
  const params = [];
  if (q) {
    sql += ' AND (LOWER(s.full_name) LIKE ? OR LOWER(s.email) LIKE ? OR LOWER(s.phone) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (status === 'active' || status === 'inactive') {
    sql += ' AND s.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY s.created_at DESC';

  const students = db.prepare(sql).all(...params);
  res.json({ students });
});

router.post('/students', (req, res) => {
  const { full_name, email, password, phone = '', preferred_language = 'en', status = 'active' } =
    req.body || {};
  if (!full_name || !email || !password || String(password).length < 6) {
    return res.status(400).json({ error: 'Full name, email, and password (min 6 chars) are required' });
  }
  const db = getDb();
  const normEmail = String(email).trim().toLowerCase();
  const dup = db.prepare('SELECT id FROM students WHERE email = ?').get(normEmail);
  if (dup) return res.status(409).json({ error: 'Email already registered' });

  const resInsert = db
    .prepare(
      `INSERT INTO students (full_name, email, password_hash, phone, preferred_language, status)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(full_name).trim(),
      normEmail,
      hashSecret(password),
      String(phone || '').trim(),
      ['en', 'fr', 'ar'].includes(preferred_language) ? preferred_language : 'en',
      status === 'inactive' ? 'inactive' : 'active'
    );

  res.status(201).json({ ok: true, id: Number(resInsert.lastInsertRowid) });
});

router.put('/students/:id', (req, res) => {
  const { full_name, email, phone, preferred_language, status, password } = req.body || {};
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Student not found' });

  const normEmail = email ? String(email).trim().toLowerCase() : existing.email;
  db.prepare(
    `UPDATE students SET full_name = ?, email = ?, phone = ?, preferred_language = ?, status = ? WHERE id = ?`
  ).run(
    full_name ? String(full_name).trim() : existing.full_name,
    normEmail,
    phone !== undefined ? String(phone).trim() : existing.phone,
    ['en', 'fr', 'ar'].includes(preferred_language) ? preferred_language : existing.preferred_language,
    status === 'inactive' ? 'inactive' : 'active',
    id
  );

  if (password && String(password).length >= 6) {
    db.prepare('UPDATE students SET password_hash = ? WHERE id = ?').run(hashSecret(password), id);
  }

  res.json({ ok: true });
});

router.delete('/students/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM students WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.get('/students/:id/details', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const student = db
    .prepare('SELECT id, full_name, email, phone, preferred_language, status, created_at FROM students WHERE id = ?')
    .get(id);
  if (!student) return res.status(404).json({ error: 'Student not found' });

  const enrollments = db
    .prepare(
      `SELECT e.*, c.title_en, c.title_fr, c.title_ar,
              (SELECT COUNT(*) FROM recorded_lessons rl WHERE rl.course_id = c.id) AS total_lessons,
              (SELECT COUNT(*) FROM student_progress sp WHERE sp.student_id = e.student_id AND sp.course_id = c.id AND sp.completed = 1) AS completed_lessons
       FROM enrollments e
       JOIN courses c ON c.id = e.course_id
       WHERE e.student_id = ?`
    )
    .all(id);

  const bookings = db
    .prepare(
      `SELECT b.*, l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar,
              c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar,
              ll.title_en AS live_title_en, ll.title_fr AS live_title_fr, ll.title_ar AS live_title_ar
       FROM bookings b
       LEFT JOIN languages l ON l.id = b.language_id
       LEFT JOIN courses c ON c.id = b.course_id
       LEFT JOIN live_lessons ll ON ll.id = b.live_lesson_id
       WHERE b.student_id = ?
       ORDER BY b.created_at DESC`
    )
    .all(id);

  res.json({ student, enrollments, bookings });
});

// ==================== LANGUAGES ====================
router.get('/languages', (req, res) => {
  const db = getDb();
  const languages = db.prepare('SELECT * FROM languages ORDER BY sort_order ASC, id ASC').all();
  res.json({ languages });
});

router.post('/languages', (req, res) => {
  const {
    code,
    name_en,
    name_fr,
    name_ar,
    description_en = '',
    description_fr = '',
    description_ar = '',
    image_url = '',
    flag = '🌐',
    is_published = 1,
    sort_order = 0,
  } = req.body || {};

  if (!code || !name_en) {
    return res.status(400).json({ error: 'Language code and English name are required' });
  }

  const db = getDb();
  try {
    const result = db
      .prepare(
        `INSERT INTO languages (code, name_en, name_fr, name_ar, description_en, description_fr, description_ar, image_url, flag, is_published, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(code).trim().toLowerCase(),
        String(name_en).trim(),
        String(name_fr || name_en).trim(),
        String(name_ar || name_en).trim(),
        description_en,
        description_fr || description_en,
        description_ar || description_en,
        image_url,
        flag || '🌐',
        is_published ? 1 : 0,
        Number(sort_order) || 0
      );
    broadcast('content-updated', { scope: 'languages' });
    res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/languages/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM languages WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Language not found' });

  const b = req.body || {};
  db.prepare(
    `UPDATE languages
     SET code = ?, name_en = ?, name_fr = ?, name_ar = ?,
         description_en = ?, description_fr = ?, description_ar = ?,
         image_url = ?, flag = ?, is_published = ?, sort_order = ?
     WHERE id = ?`
  ).run(
    b.code ?? existing.code,
    b.name_en ?? existing.name_en,
    b.name_fr ?? existing.name_fr,
    b.name_ar ?? existing.name_ar,
    b.description_en ?? existing.description_en,
    b.description_fr ?? existing.description_fr,
    b.description_ar ?? existing.description_ar,
    b.image_url ?? existing.image_url,
    b.flag ?? existing.flag,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    id
  );
  broadcast('content-updated', { scope: 'languages' });
  res.json({ ok: true });
});

router.delete('/languages/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM languages WHERE id = ?').run(Number(req.params.id));
  broadcast('content-updated', { scope: 'languages' });
  res.json({ ok: true });
});

// ==================== COURSES ====================
router.get('/courses', (req, res) => {
  const db = getDb();
  const courses = db
    .prepare(
      `SELECT c.*, l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar,
              l.flag AS language_flag
       FROM courses c
       JOIN languages l ON l.id = c.language_id
       ORDER BY c.id DESC`
    )
    .all();
  res.json({ courses });
});

router.post('/courses', (req, res) => {
  const b = req.body || {};
  if (!b.language_id || !b.title_en) {
    return res.status(400).json({ error: 'Language and English title are required' });
  }
  const pricingType = b.pricing_type === 'PAID' ? 'PAID' : 'FREE';
  const priceMad = pricingType === 'PAID' ? Math.max(0, Number(b.price_mad) || 0) : 0;

  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO courses (language_id, title_en, title_fr, title_ar, description_en, description_fr, description_ar,
                            objectives_en, objectives_fr, objectives_ar, level, image_url, pricing_type, price_mad, is_published, is_featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(b.language_id),
      String(b.title_en).trim(),
      String(b.title_fr || b.title_en).trim(),
      String(b.title_ar || b.title_en).trim(),
      b.description_en || '',
      b.description_fr || b.description_en || '',
      b.description_ar || b.description_en || '',
      b.objectives_en || '',
      b.objectives_fr || b.objectives_en || '',
      b.objectives_ar || b.objectives_en || '',
      b.level || 'Beginner',
      b.image_url || '',
      pricingType,
      priceMad,
      b.is_published !== undefined ? (b.is_published ? 1 : 0) : 1,
      b.is_featured !== undefined ? (b.is_featured ? 1 : 0) : 1
    );

  broadcast('content-updated', { scope: 'courses' });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

router.put('/courses/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Course not found' });

  const b = req.body || {};
  const pricingType = b.pricing_type ? (b.pricing_type === 'PAID' ? 'PAID' : 'FREE') : existing.pricing_type;
  const priceMad =
    pricingType === 'FREE'
      ? 0
      : b.price_mad !== undefined
        ? Math.max(0, Number(b.price_mad) || 0)
        : existing.price_mad;

  db.prepare(
    `UPDATE courses
     SET language_id = ?, title_en = ?, title_fr = ?, title_ar = ?,
         description_en = ?, description_fr = ?, description_ar = ?,
         objectives_en = ?, objectives_fr = ?, objectives_ar = ?,
         level = ?, image_url = ?, pricing_type = ?, price_mad = ?, is_published = ?, is_featured = ?
     WHERE id = ?`
  ).run(
    b.language_id !== undefined ? Number(b.language_id) : existing.language_id,
    b.title_en ?? existing.title_en,
    b.title_fr ?? existing.title_fr,
    b.title_ar ?? existing.title_ar,
    b.description_en ?? existing.description_en,
    b.description_fr ?? existing.description_fr,
    b.description_ar ?? existing.description_ar,
    b.objectives_en ?? existing.objectives_en,
    b.objectives_fr ?? existing.objectives_fr,
    b.objectives_ar ?? existing.objectives_ar,
    b.level ?? existing.level,
    b.image_url ?? existing.image_url,
    pricingType,
    priceMad,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    b.is_featured !== undefined ? (b.is_featured ? 1 : 0) : existing.is_featured,
    id
  );

  broadcast('content-updated', { scope: 'courses' });
  res.json({ ok: true });
});

router.delete('/courses/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM courses WHERE id = ?').run(Number(req.params.id));
  broadcast('content-updated', { scope: 'courses' });
  res.json({ ok: true });
});

// ==================== RECORDED LESSONS ====================
router.get('/recorded-lessons', (req, res) => {
  const db = getDb();
  const lessons = db
    .prepare(
      `SELECT rl.*, c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar
       FROM recorded_lessons rl
       JOIN courses c ON c.id = rl.course_id
       ORDER BY rl.course_id ASC, rl.sort_order ASC, rl.id ASC`
    )
    .all();
  res.json({ recorded_lessons: lessons });
});

router.post('/recorded-lessons', (req, res) => {
  const b = req.body || {};
  if (!b.course_id || !b.title_en) {
    return res.status(400).json({ error: 'Course and English title are required' });
  }
  const pricingType = b.pricing_type === 'PAID' ? 'PAID' : 'FREE';
  const priceMad = pricingType === 'PAID' ? Math.max(0, Number(b.price_mad) || 0) : 0;

  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO recorded_lessons (course_id, title_en, title_fr, title_ar, description_en, description_fr, description_ar,
                                     video_url, duration_minutes, sort_order, pricing_type, price_mad, is_published, access_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(b.course_id),
      String(b.title_en).trim(),
      String(b.title_fr || b.title_en).trim(),
      String(b.title_ar || b.title_en).trim(),
      b.description_en || '',
      b.description_fr || b.description_en || '',
      b.description_ar || b.description_en || '',
      b.video_url || '',
      Number(b.duration_minutes) || 15,
      Number(b.sort_order) || 1,
      pricingType,
      priceMad,
      b.is_published !== undefined ? (b.is_published ? 1 : 0) : 1,
      b.access_mode === 'enrolled_only' ? 'enrolled_only' : 'public_or_enrolled'
    );

  broadcast('content-updated', { scope: 'recorded_lessons' });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

router.put('/recorded-lessons/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM recorded_lessons WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Recorded lesson not found' });

  const b = req.body || {};
  const pricingType = b.pricing_type ? (b.pricing_type === 'PAID' ? 'PAID' : 'FREE') : existing.pricing_type;
  const priceMad =
    pricingType === 'FREE'
      ? 0
      : b.price_mad !== undefined
        ? Math.max(0, Number(b.price_mad) || 0)
        : existing.price_mad;

  db.prepare(
    `UPDATE recorded_lessons
     SET course_id = ?, title_en = ?, title_fr = ?, title_ar = ?,
         description_en = ?, description_fr = ?, description_ar = ?,
         video_url = ?, duration_minutes = ?, sort_order = ?,
         pricing_type = ?, price_mad = ?, is_published = ?, access_mode = ?
     WHERE id = ?`
  ).run(
    b.course_id !== undefined ? Number(b.course_id) : existing.course_id,
    b.title_en ?? existing.title_en,
    b.title_fr ?? existing.title_fr,
    b.title_ar ?? existing.title_ar,
    b.description_en ?? existing.description_en,
    b.description_fr ?? existing.description_fr,
    b.description_ar ?? existing.description_ar,
    b.video_url ?? existing.video_url,
    b.duration_minutes !== undefined ? Number(b.duration_minutes) : existing.duration_minutes,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    pricingType,
    priceMad,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    b.access_mode ?? existing.access_mode,
    id
  );

  broadcast('content-updated', { scope: 'recorded_lessons' });
  res.json({ ok: true });
});

router.delete('/recorded-lessons/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM recorded_lessons WHERE id = ?').run(Number(req.params.id));
  broadcast('content-updated', { scope: 'recorded_lessons' });
  res.json({ ok: true });
});

// ==================== EDUCATIONAL RESOURCES ====================
router.get('/resources', (req, res) => {
  const db = getDb();
  const resources = db
    .prepare(
      `SELECT er.*, c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar,
              rl.title_en AS lesson_title_en, rl.title_fr AS lesson_title_fr, rl.title_ar AS lesson_title_ar
       FROM educational_resources er
       JOIN courses c ON c.id = er.course_id
       LEFT JOIN recorded_lessons rl ON rl.id = er.lesson_id
       ORDER BY er.course_id ASC, er.sort_order ASC, er.id ASC`
    )
    .all();
  res.json({ resources });
});

router.post('/resources', (req, res) => {
  const b = req.body || {};
  if (!b.course_id || !b.title_en) {
    return res.status(400).json({ error: 'Course and English title are required' });
  }
  if (!b.url) return res.status(400).json({ error: 'Resource URL or uploaded file is required' });

  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO educational_resources
       (course_id, lesson_id, title_en, title_fr, title_ar, description_en, description_fr, description_ar,
        resource_type, url, is_downloadable, is_published, access_mode, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(b.course_id),
      b.lesson_id ? Number(b.lesson_id) : null,
      String(b.title_en).trim(),
      String(b.title_fr || b.title_en).trim(),
      String(b.title_ar || b.title_en).trim(),
      b.description_en || '',
      b.description_fr || b.description_en || '',
      b.description_ar || b.description_en || '',
      ['link', 'image', 'file', 'video'].includes(b.resource_type) ? b.resource_type : 'link',
      String(b.url).trim(),
      b.is_downloadable === false || b.is_downloadable === 0 ? 0 : 1,
      b.is_published === false || b.is_published === 0 ? 0 : 1,
      b.access_mode === 'enrolled_only' ? 'enrolled_only' : 'public_or_enrolled',
      Number(b.sort_order) || 1
    );
  broadcast('content-updated', { scope: 'resources' });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

router.put('/resources/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM educational_resources WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Educational resource not found' });
  const b = req.body || {};

  db.prepare(
    `UPDATE educational_resources SET
       course_id = ?, lesson_id = ?, title_en = ?, title_fr = ?, title_ar = ?,
       description_en = ?, description_fr = ?, description_ar = ?, resource_type = ?, url = ?,
       is_downloadable = ?, is_published = ?, access_mode = ?, sort_order = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.course_id !== undefined ? Number(b.course_id) : existing.course_id,
    b.lesson_id !== undefined ? (b.lesson_id ? Number(b.lesson_id) : null) : existing.lesson_id,
    b.title_en ?? existing.title_en,
    b.title_fr ?? existing.title_fr,
    b.title_ar ?? existing.title_ar,
    b.description_en ?? existing.description_en,
    b.description_fr ?? existing.description_fr,
    b.description_ar ?? existing.description_ar,
    b.resource_type && ['link', 'image', 'file', 'video'].includes(b.resource_type) ? b.resource_type : existing.resource_type,
    b.url ?? existing.url,
    b.is_downloadable !== undefined ? (b.is_downloadable ? 1 : 0) : existing.is_downloadable,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    b.access_mode ?? existing.access_mode,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    id
  );
  broadcast('content-updated', { scope: 'resources' });
  res.json({ ok: true });
});

router.delete('/resources/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM educational_resources WHERE id = ?').run(Number(req.params.id));
  broadcast('content-updated', { scope: 'resources' });
  res.json({ ok: true });
});

// ==================== LIVE LESSONS ====================
router.get('/live-lessons', (req, res) => {
  const db = getDb();
  const live_lessons = db
    .prepare(
      `SELECT ll.*, l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar,
              (SELECT COUNT(*) FROM bookings b WHERE b.live_lesson_id = ll.id AND b.status IN ('pending', 'approved')) AS booked_seats
       FROM live_lessons ll
       JOIN languages l ON l.id = ll.language_id
       ORDER BY ll.scheduled_at DESC`
    )
    .all();
  res.json({ live_lessons });
});

router.post('/live-lessons', (req, res) => {
  const b = req.body || {};
  if (!b.language_id || !b.title_en || !b.scheduled_at) {
    return res.status(400).json({ error: 'Language, English title, and scheduled date/time are required' });
  }
  const pricingType = b.pricing_type === 'PAID' ? 'PAID' : 'FREE';
  const priceMad = pricingType === 'PAID' ? Math.max(0, Number(b.price_mad) || 0) : 0;

  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO live_lessons (language_id, course_id, title_en, title_fr, title_ar, description_en, description_fr, description_ar,
                                 instructor_name, scheduled_at, duration_minutes, meeting_url, max_seats, pricing_type, price_mad, is_published, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(b.language_id),
      b.course_id ? Number(b.course_id) : null,
      String(b.title_en).trim(),
      String(b.title_fr || b.title_en).trim(),
      String(b.title_ar || b.title_en).trim(),
      b.description_en || '',
      b.description_fr || b.description_en || '',
      b.description_ar || b.description_en || '',
      b.instructor_name || 'Prof. Sofia',
      String(b.scheduled_at).trim(),
      Number(b.duration_minutes) || 60,
      b.meeting_url || '',
      Number(b.max_seats) || 20,
      pricingType,
      priceMad,
      b.is_published !== undefined ? (b.is_published ? 1 : 0) : 1,
      b.status || 'scheduled'
    );

  broadcast('content-updated', { scope: 'live_lessons' });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

router.put('/live-lessons/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM live_lessons WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Live lesson not found' });

  const b = req.body || {};
  const pricingType = b.pricing_type ? (b.pricing_type === 'PAID' ? 'PAID' : 'FREE') : existing.pricing_type;
  const priceMad =
    pricingType === 'FREE'
      ? 0
      : b.price_mad !== undefined
        ? Math.max(0, Number(b.price_mad) || 0)
        : existing.price_mad;

  db.prepare(
    `UPDATE live_lessons
     SET language_id = ?, course_id = ?, title_en = ?, title_fr = ?, title_ar = ?,
         description_en = ?, description_fr = ?, description_ar = ?,
         instructor_name = ?, scheduled_at = ?, duration_minutes = ?,
         meeting_url = ?, max_seats = ?, pricing_type = ?, price_mad = ?, is_published = ?, status = ?
     WHERE id = ?`
  ).run(
    b.language_id !== undefined ? Number(b.language_id) : existing.language_id,
    b.course_id !== undefined ? (b.course_id ? Number(b.course_id) : null) : existing.course_id,
    b.title_en ?? existing.title_en,
    b.title_fr ?? existing.title_fr,
    b.title_ar ?? existing.title_ar,
    b.description_en ?? existing.description_en,
    b.description_fr ?? existing.description_fr,
    b.description_ar ?? existing.description_ar,
    b.instructor_name ?? existing.instructor_name,
    b.scheduled_at ?? existing.scheduled_at,
    b.duration_minutes !== undefined ? Number(b.duration_minutes) : existing.duration_minutes,
    b.meeting_url ?? existing.meeting_url,
    b.max_seats !== undefined ? Number(b.max_seats) : existing.max_seats,
    pricingType,
    priceMad,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    b.status ?? existing.status,
    id
  );

  broadcast('content-updated', { scope: 'live_lessons' });
  res.json({ ok: true });
});

router.delete('/live-lessons/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM live_lessons WHERE id = ?').run(Number(req.params.id));
  broadcast('content-updated', { scope: 'live_lessons' });
  res.json({ ok: true });
});

// ==================== BOOKINGS ====================
router.get('/bookings', (req, res) => {
  const db = getDb();
  const bookings = db
    .prepare(
      `SELECT b.*, s.full_name AS student_name, s.email AS student_email, s.phone AS student_phone,
              l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar,
              c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar,
              ll.title_en AS live_title_en, ll.title_fr AS live_title_fr, ll.title_ar AS live_title_ar,
              l.name_en AS language_name, c.title_en AS course_title, ll.title_en AS live_title
       FROM bookings b
       JOIN students s ON s.id = b.student_id
       LEFT JOIN languages l ON l.id = b.language_id
       LEFT JOIN courses c ON c.id = b.course_id
       LEFT JOIN live_lessons ll ON ll.id = b.live_lesson_id
       ORDER BY b.created_at DESC`
    )
    .all();
  res.json({ bookings });
});

router.put('/bookings/:id', (req, res) => {
  const { status, notes } = req.body || {};
  if (!['pending', 'approved', 'rejected', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Invalid booking status' });
  }
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Booking not found' });

  db.prepare(
    `UPDATE bookings SET status = ?, notes = COALESCE(?, notes), updated_at = datetime('now') WHERE id = ?`
  ).run(status, notes !== undefined ? String(notes) : null, id);

  broadcast('content-updated', { scope: 'bookings' });
  res.json({ ok: true });
});

// ==================== TESTS & CERTIFICATES ====================
router.get('/tests', (req, res) => {
  const db = getDb();
  const tests = db
    .prepare(
      `SELECT t.*, c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar
       FROM tests t
       JOIN courses c ON c.id = t.course_id
       ORDER BY t.id DESC`
    )
    .all()
    .map((t) => ({
      ...t,
      questions: db
        .prepare('SELECT * FROM test_questions WHERE test_id = ? ORDER BY sort_order ASC, id ASC')
        .all(t.id)
        .map((q) => ({ ...q, options: JSON.parse(q.options_json || '[]') })),
    }));
  res.json({ tests });
});

router.post('/tests', (req, res) => {
  const { course_id, title_en, title_fr, title_ar, passing_score = 70, is_published = 1, questions = [] } =
    req.body || {};
  if (!course_id || !title_en) {
    return res.status(400).json({ error: 'Course and English title are required' });
  }
  const db = getDb();
  const resTest = db
    .prepare(
      `INSERT INTO tests (course_id, title_en, title_fr, title_ar, passing_score, is_published)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(course_id),
      String(title_en).trim(),
      String(title_fr || title_en).trim(),
      String(title_ar || title_en).trim(),
      Number(passing_score) || 70,
      is_published ? 1 : 0
    );

  const testId = Number(resTest.lastInsertRowid);
  const insertQ = db.prepare(
    `INSERT INTO test_questions (test_id, question_en, question_fr, question_ar, options_json, correct_index, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  questions.forEach((q, idx) => {
    if (q.question_en && Array.isArray(q.options) && q.options.length >= 2) {
      insertQ.run(
        testId,
        q.question_en,
        q.question_fr || q.question_en,
        q.question_ar || q.question_en,
        JSON.stringify(q.options),
        Number(q.correct_index) || 0,
        idx + 1
      );
    }
  });

  broadcast('content-updated', { scope: 'tests' });
  res.status(201).json({ ok: true, id: testId });
});

router.delete('/tests/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM tests WHERE id = ?').run(Number(req.params.id));
  broadcast('content-updated', { scope: 'tests' });
  res.json({ ok: true });
});

router.get('/certificates', (req, res) => {
  const db = getDb();
  const certificates = db
    .prepare(
      `SELECT cert.*, s.full_name AS student_name, s.email AS student_email,
              c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar
       FROM certificates cert
       JOIN students s ON s.id = cert.student_id
       JOIN courses c ON c.id = cert.course_id
       ORDER BY cert.issued_at DESC`
    )
    .all();
  res.json({ certificates });
});

router.post('/certificates', (req, res) => {
  const { student_id, course_id } = req.body || {};
  if (!student_id || !course_id) {
    return res.status(400).json({ error: 'Student and course are required' });
  }
  const db = getDb();
  const code = generateCertificateCode();
  db.prepare(
    `INSERT OR IGNORE INTO certificates (student_id, course_id, certificate_code) VALUES (?, ?, ?)`
  ).run(Number(student_id), Number(course_id), code);
  res.status(201).json({ ok: true });
});

// ==================== PAYMENTS ====================
router.get('/payments', (req, res) => {
  const db = getDb();
  const payments = db
    .prepare(
      `SELECT p.*, s.full_name AS student_name, s.email AS student_email
       FROM payments p
       JOIN students s ON s.id = p.student_id
       ORDER BY p.created_at DESC`
    )
    .all();
  res.json({ payments });
});

router.post('/payments', (req, res) => {
  const { student_id, item_type, item_id, amount_mad, provider = 'manual_verified', transaction_ref = '', status = 'confirmed' } =
    req.body || {};
  if (!student_id || !item_type || !item_id || amount_mad === undefined) {
    return res.status(400).json({ error: 'Student, item type, item ID, and amount are required' });
  }
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO payments (student_id, item_type, item_id, amount_mad, currency, provider, transaction_ref, status, confirmed_at)
       VALUES (?, ?, ?, ?, 'MAD', ?, ?, ?, CASE WHEN ? = 'confirmed' THEN datetime('now') ELSE NULL END)`
    )
    .run(
      Number(student_id),
      item_type,
      Number(item_id),
      Number(amount_mad),
      provider,
      transaction_ref,
      status,
      status
    );

  if (status === 'confirmed' && item_type === 'course') {
    db.prepare('INSERT OR IGNORE INTO enrollments (student_id, course_id, status) VALUES (?, ?, ?)').run(
      Number(student_id),
      Number(item_id),
      'active'
    );
  }
  broadcast('content-updated', { scope: 'payments' });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

// ==================== WEBSITE SETTINGS ====================
router.get('/settings', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM website_settings').all();
  res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
});

router.put('/settings', (req, res) => {
  const updates = req.body || {};
  const db = getDb();
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  for (const [key, val] of Object.entries(updates)) {
    if (typeof key === 'string' && key.length > 0 && val !== undefined) {
      upsert.run(key, String(val));
    }
  }

  broadcast('content-updated', { scope: 'settings' });
  res.json({ ok: true });
});

module.exports = router;
