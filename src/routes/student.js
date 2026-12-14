const express = require('express');
const { getDb } = require('../db/database');
const { requireStudent } = require('../middleware/auth');
const { hashSecret, generateCertificateCode } = require('../utils/crypto');
const { broadcast } = require('../utils/events');

const router = express.Router();

router.use(requireStudent);

function hasConfirmedPayment(db, studentId, itemType, itemId) {
  const row = db
    .prepare(
      `SELECT id FROM payments
       WHERE student_id = ? AND item_type = ? AND item_id = ? AND status = 'confirmed'
       LIMIT 1`
    )
    .get(studentId, itemType, itemId);
  return Boolean(row);
}

function getPaymentConfig(db) {
  const rows = db
    .prepare("SELECT key, value FROM website_settings WHERE key IN ('payment_provider', 'payment_mode')")
    .all();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    provider: map.payment_provider || '',
    configured: Boolean(map.payment_provider && map.payment_mode === 'configured'),
  };
}

// PUT /api/student/profile
router.put('/profile', (req, res) => {
  const { full_name, phone, preferred_language, password } = req.body || {};
  const db = getDb();

  if (!full_name || String(full_name).trim().length < 2) {
    return res.status(400).json({ error: 'Full name is required' });
  }

  const lang = ['en', 'fr', 'ar'].includes(preferred_language)
    ? preferred_language
    : req.auth.user.preferred_language || 'en';

  db.prepare(
    'UPDATE students SET full_name = ?, phone = ?, preferred_language = ? WHERE id = ?'
  ).run(String(full_name).trim(), String(phone || '').trim(), lang, req.auth.userId);

  if (password && String(password).length >= 6) {
    db.prepare('UPDATE students SET password_hash = ? WHERE id = ?').run(
      hashSecret(password),
      req.auth.userId
    );
  }

  const updated = db
    .prepare(
      'SELECT id, full_name, email, phone, preferred_language, status, created_at FROM students WHERE id = ?'
    )
    .get(req.auth.userId);

  res.json({ ok: true, user: updated });
});

// GET /api/student/dashboard
router.get('/dashboard', (req, res) => {
  const db = getDb();
  const sid = req.auth.userId;

  const enrollments = db
    .prepare(
      `SELECT e.*, c.title_en, c.title_fr, c.title_ar, c.level, c.pricing_type, c.price_mad,
              l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar, l.flag AS language_flag,
              (SELECT COUNT(*) FROM recorded_lessons rl WHERE rl.course_id = c.id AND rl.is_published = 1) AS total_lessons,
              (SELECT COUNT(*) FROM student_progress sp WHERE sp.student_id = e.student_id AND sp.course_id = c.id AND sp.completed = 1) AS completed_lessons
       FROM enrollments e
       JOIN courses c ON c.id = e.course_id
       JOIN languages l ON l.id = c.language_id
       WHERE e.student_id = ?
       ORDER BY e.enrolled_at DESC`
    )
    .all(sid);

  const progress = db
    .prepare('SELECT course_id, lesson_id, completed, completed_at FROM student_progress WHERE student_id = ?')
    .all(sid);

  const bookings = db
    .prepare(
      `SELECT b.*,
              l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar,
              c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar,
              ll.title_en AS live_title_en, ll.title_fr AS live_title_fr, ll.title_ar AS live_title_ar,
              ll.scheduled_at AS live_scheduled_at, ll.duration_minutes, ll.meeting_url
       FROM bookings b
       LEFT JOIN languages l ON l.id = b.language_id
       LEFT JOIN courses c ON c.id = b.course_id
       LEFT JOIN live_lessons ll ON ll.id = b.live_lesson_id
       WHERE b.student_id = ?
       ORDER BY b.created_at DESC`
    )
    .all(sid)
    .map((b) => {
      const canSeeMeeting =
        b.status === 'approved' &&
        (b.pricing_type === 'FREE' ||
          (b.live_lesson_id && hasConfirmedPayment(db, sid, 'live_lesson', b.live_lesson_id)) ||
          hasConfirmedPayment(db, sid, 'booking', b.id));
      return {
        ...b,
        meeting_url: canSeeMeeting ? b.meeting_url : '',
      };
    });

  const payments = db
    .prepare('SELECT * FROM payments WHERE student_id = ? ORDER BY created_at DESC')
    .all(sid);

  const test_attempts = db
    .prepare(
      `SELECT ta.*, t.title_en, t.title_fr, t.title_ar, t.course_id, t.passing_score
       FROM test_attempts ta
       JOIN tests t ON t.id = ta.test_id
       WHERE ta.student_id = ?
       ORDER BY ta.created_at DESC`
    )
    .all(sid);

  const certificates = db
    .prepare(
      `SELECT cert.*, c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar,
              s.full_name AS student_name
       FROM certificates cert
       JOIN courses c ON c.id = cert.course_id
       JOIN students s ON s.id = cert.student_id
       WHERE cert.student_id = ?
       ORDER BY cert.issued_at DESC`
    )
    .all(sid);

  res.json({
    enrollments,
    progress,
    bookings,
    payments,
    test_attempts,
    certificates,
    payment_config: getPaymentConfig(db),
  });
});

// POST /api/student/enroll
router.post('/enroll', (req, res) => {
  const { course_id } = req.body || {};
  const db = getDb();
  const sid = req.auth.userId;

  const course = db
    .prepare('SELECT * FROM courses WHERE id = ? AND is_published = 1')
    .get(Number(course_id));
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }

  const existing = db
    .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?')
    .get(sid, course.id);
  if (existing) {
    return res.json({ ok: true, already_enrolled: true });
  }

  if (course.pricing_type === 'PAID') {
    const paid = hasConfirmedPayment(db, sid, 'course', course.id);
    if (!paid) {
      const payCfg = getPaymentConfig(db);
      return res.status(402).json({
        error: payCfg.configured
          ? `Payment of ${course.price_mad} MAD is required before enrolling in this course.`
          : `This course costs ${course.price_mad} MAD. Payment gateway integration is not configured yet by the administrator, so paid access cannot be unlocked automatically.`,
        code: payCfg.configured ? 'PAYMENT_REQUIRED' : 'PAYMENT_NOT_CONFIGURED',
        item_type: 'course',
        item_id: course.id,
        amount_mad: course.price_mad,
        currency: 'MAD',
      });
    }
  }

  db.prepare('INSERT INTO enrollments (student_id, course_id, status) VALUES (?, ?, ?)').run(
    sid,
    course.id,
    'active'
  );
  broadcast('content-updated', { scope: 'enrollments' });
  res.status(201).json({ ok: true });
});

// GET /api/student/lessons/:id/access
router.get('/lessons/:id/access', (req, res) => {
  const db = getDb();
  const sid = req.auth.userId;
  const lesson = db
    .prepare(
      `SELECT rl.*, c.pricing_type AS course_pricing_type
       FROM recorded_lessons rl
       JOIN courses c ON c.id = rl.course_id
       WHERE rl.id = ? AND rl.is_published = 1`
    )
    .get(Number(req.params.id));

  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found' });
  }

  const enrolled = db
    .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?')
    .get(sid, lesson.course_id);

  if (lesson.access_mode === 'enrolled_only' && !enrolled) {
    return res.status(403).json({ error: 'Please enroll in the course first to access this lesson.' });
  }

  if (lesson.pricing_type === 'PAID') {
    const paidLesson = hasConfirmedPayment(db, sid, 'recorded_lesson', lesson.id);
    const paidCourse = hasConfirmedPayment(db, sid, 'course', lesson.course_id);
    if (!paidLesson && !paidCourse) {
      const payCfg = getPaymentConfig(db);
      return res.status(402).json({
        error: payCfg.configured
          ? `Payment of ${lesson.price_mad} MAD is required to watch this lesson.`
          : `This recorded lesson costs ${lesson.price_mad} MAD. Payment integration is not configured yet, so paid content remains locked.`,
        code: payCfg.configured ? 'PAYMENT_REQUIRED' : 'PAYMENT_NOT_CONFIGURED',
        item_type: 'recorded_lesson',
        item_id: lesson.id,
        amount_mad: lesson.price_mad,
        currency: 'MAD',
      });
    }
  }

  res.json({ ok: true, lesson });
});

// POST /api/student/progress
router.post('/progress', (req, res) => {
  const { lesson_id, completed = true } = req.body || {};
  const db = getDb();
  const sid = req.auth.userId;

  const lesson = db
    .prepare('SELECT id, course_id, pricing_type, price_mad FROM recorded_lessons WHERE id = ?')
    .get(Number(lesson_id));
  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found' });
  }

  if (lesson.pricing_type === 'PAID') {
    const paidLesson = hasConfirmedPayment(db, sid, 'recorded_lesson', lesson.id);
    const paidCourse = hasConfirmedPayment(db, sid, 'course', lesson.course_id);
    if (!paidLesson && !paidCourse) {
      return res.status(402).json({ error: 'Payment required before tracking progress on this paid lesson.' });
    }
  }

  // Ensure enrollment exists if FREE
  const enrolled = db
    .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?')
    .get(sid, lesson.course_id);
  if (!enrolled) {
    db.prepare('INSERT OR IGNORE INTO enrollments (student_id, course_id, status) VALUES (?, ?, ?)').run(
      sid,
      lesson.course_id,
      'active'
    );
  }

  if (completed) {
    db.prepare(
      `INSERT INTO student_progress (student_id, course_id, lesson_id, completed)
       VALUES (?, ?, ?, 1)
       ON CONFLICT(student_id, lesson_id) DO UPDATE SET completed = 1, completed_at = datetime('now')`
    ).run(sid, lesson.course_id, lesson.id);
  } else {
    db.prepare('DELETE FROM student_progress WHERE student_id = ? AND lesson_id = ?').run(
      sid,
      lesson.id
    );
  }

  res.json({ ok: true });
});

// POST /api/student/bookings
router.post('/bookings', (req, res) => {
  const { language_id, course_id, live_lesson_id, booking_type = 'live_lesson', requested_datetime, notes = '' } =
    req.body || {};
  const db = getDb();
  const sid = req.auth.userId;

  let pricingType = 'FREE';
  let priceMad = 0;
  let finalLangId = language_id ? Number(language_id) : null;
  let finalCourseId = course_id ? Number(course_id) : null;
  let finalLiveId = live_lesson_id ? Number(live_lesson_id) : null;
  let finalDatetime = requested_datetime ? String(requested_datetime).trim() : '';

  if (finalLiveId) {
    const live = db
      .prepare("SELECT * FROM live_lessons WHERE id = ? AND is_published = 1 AND status != 'cancelled'")
      .get(finalLiveId);
    if (!live) {
      return res.status(404).json({ error: 'Live lesson not found or cancelled' });
    }

    // Prevent duplicate booking
    const dup = db
      .prepare(
        `SELECT id FROM bookings
         WHERE student_id = ? AND live_lesson_id = ? AND status IN ('pending', 'approved')`
      )
      .get(sid, finalLiveId);
    if (dup) {
      return res.status(409).json({ error: 'You have already booked this live lesson.' });
    }

    // Check available seats
    const bookedCount = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM bookings WHERE live_lesson_id = ? AND status IN ('pending', 'approved')`
      )
      .get(finalLiveId).cnt;
    if (bookedCount >= live.max_seats) {
      return res.status(409).json({ error: 'No seats remaining for this live lesson.' });
    }

    finalLangId = live.language_id;
    finalCourseId = live.course_id || finalCourseId;
    finalDatetime = live.scheduled_at;
    pricingType = live.pricing_type;
    priceMad = live.price_mad;
  } else {
    if (!finalDatetime) {
      return res.status(400).json({ error: 'Please select a date and time for your booking.' });
    }
    // Prevent duplicate booking for same course/datetime
    const dup = db
      .prepare(
        `SELECT id FROM bookings
         WHERE student_id = ? AND IFNULL(course_id, 0) = IFNULL(?, 0) AND requested_datetime = ? AND status IN ('pending', 'approved')`
      )
      .get(sid, finalCourseId, finalDatetime);
    if (dup) {
      return res.status(409).json({ error: 'You already have an active booking for this slot.' });
    }

    if (finalCourseId) {
      const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(finalCourseId);
      if (course) {
        finalLangId = course.language_id;
        pricingType = course.pricing_type;
        priceMad = course.price_mad;
      }
    }
  }

  const result = db
    .prepare(
      `INSERT INTO bookings (student_id, language_id, course_id, live_lesson_id, booking_type, requested_datetime, pricing_type, price_mad, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(
      sid,
      finalLangId,
      finalCourseId,
      finalLiveId,
      booking_type,
      finalDatetime,
      pricingType,
      priceMad,
      String(notes || '').trim()
    );

  broadcast('content-updated', { scope: 'bookings' });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

// POST /api/student/bookings/:id/cancel
router.post('/bookings/:id/cancel', (req, res) => {
  const db = getDb();
  const sid = req.auth.userId;
  const booking = db
    .prepare('SELECT * FROM bookings WHERE id = ? AND student_id = ?')
    .get(Number(req.params.id), sid);

  if (!booking) {
    return res.status(404).json({ error: 'Booking not found' });
  }
  if (booking.status === 'cancelled') {
    return res.json({ ok: true });
  }

  db.prepare(
    "UPDATE bookings SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?"
  ).run(booking.id);

  broadcast('content-updated', { scope: 'bookings' });
  res.json({ ok: true });
});

// GET /api/student/tests/:id
router.get('/tests/:id', (req, res) => {
  const db = getDb();
  const test = db
    .prepare(
      `SELECT t.*, c.pricing_type, c.price_mad
       FROM tests t
       JOIN courses c ON c.id = t.course_id
       WHERE t.id = ? AND t.is_published = 1`
    )
    .get(Number(req.params.id));

  if (!test) {
    return res.status(404).json({ error: 'Test not found' });
  }

  if (test.pricing_type === 'PAID' && !hasConfirmedPayment(db, req.auth.userId, 'course', test.course_id)) {
    return res.status(402).json({
      error: `This assessment belongs to a paid course (${test.price_mad} MAD). Confirmed payment is required.`,
      code: 'PAYMENT_REQUIRED',
    });
  }

  const questions = db
    .prepare(
      `SELECT id, test_id, question_en, question_fr, question_ar, options_json, sort_order
       FROM test_questions
       WHERE test_id = ?
       ORDER BY sort_order ASC, id ASC`
    )
    .all(test.id)
    .map((q) => ({
      ...q,
      options: JSON.parse(q.options_json || '[]'),
    }));

  res.json({ test, questions });
});

// POST /api/student/tests/:id/submit
router.post('/tests/:id/submit', (req, res) => {
  const { answers = {} } = req.body || {};
  const db = getDb();
  const sid = req.auth.userId;

  const test = db
    .prepare(
      `SELECT t.*, c.pricing_type, c.price_mad
       FROM tests t
       JOIN courses c ON c.id = t.course_id
       WHERE t.id = ? AND t.is_published = 1`
    )
    .get(Number(req.params.id));

  if (!test) {
    return res.status(404).json({ error: 'Test not found' });
  }

  if (test.pricing_type === 'PAID' && !hasConfirmedPayment(db, sid, 'course', test.course_id)) {
    return res.status(402).json({ error: 'Confirmed payment is required for this course assessment.' });
  }

  const questions = db
    .prepare('SELECT id, correct_index FROM test_questions WHERE test_id = ? ORDER BY sort_order ASC, id ASC')
    .all(test.id);

  if (questions.length === 0) {
    return res.status(400).json({ error: 'This test has no questions yet.' });
  }

  let correctCount = 0;
  for (const q of questions) {
    const selected = Number(answers[String(q.id)]);
    if (selected === q.correct_index) {
      correctCount += 1;
    }
  }

  const score = Math.round((correctCount / questions.length) * 100);
  const passed = score >= test.passing_score ? 1 : 0;

  const attemptRes = db
    .prepare(
      `INSERT INTO test_attempts (student_id, test_id, answers_json, score, passed)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(sid, test.id, JSON.stringify(answers), score, passed);

  let certificate = null;
  if (passed) {
    const existingCert = db
      .prepare('SELECT * FROM certificates WHERE student_id = ? AND course_id = ?')
      .get(sid, test.course_id);
    if (existingCert) {
      certificate = existingCert;
    } else {
      const code = generateCertificateCode();
      const certRes = db
        .prepare(
          `INSERT INTO certificates (student_id, course_id, test_attempt_id, certificate_code)
           VALUES (?, ?, ?, ?)`
        )
        .run(sid, test.course_id, Number(attemptRes.lastInsertRowid), code);
      certificate = db
        .prepare('SELECT * FROM certificates WHERE id = ?')
        .get(Number(certRes.lastInsertRowid));
    }
  }

  res.json({
    ok: true,
    score,
    correct_count: correctCount,
    total_questions: questions.length,
    passing_score: test.passing_score,
    passed: Boolean(passed),
    certificate,
  });
});

module.exports = router;
