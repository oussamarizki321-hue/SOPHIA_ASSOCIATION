const express = require('express');
const { getDb } = require('../db/database');
const { addClient } = require('../utils/events');

const router = express.Router();

// SSE endpoint for real-time homepage & index synchronization
router.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  addClient(res);
});

// Helper to check if a student has confirmed payment for an item
function hasConfirmedPayment(db, studentId, itemType, itemId) {
  if (!studentId) return false;
  const row = db
    .prepare(
      `SELECT id FROM payments
       WHERE student_id = ? AND item_type = ? AND item_id = ? AND status = 'confirmed'
       LIMIT 1`
    )
    .get(studentId, itemType, itemId);
  return Boolean(row);
}

// GET /api/public/bootstrap
router.get('/public/bootstrap', (req, res) => {
  const db = getDb();

  const settingsRows = db.prepare('SELECT key, value FROM website_settings').all();
  const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));

  const languages = db
    .prepare(
      `SELECT id, code, name_en, name_fr, name_ar, description_en, description_fr, description_ar, image_url, flag, sort_order
       FROM languages
       WHERE is_published = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all();

  const courses = db
    .prepare(
      `SELECT c.*, l.code AS language_code, l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar, l.flag AS language_flag
       FROM courses c
       JOIN languages l ON l.id = c.language_id
       WHERE c.is_published = 1 AND l.is_published = 1
       ORDER BY c.is_featured DESC, c.id ASC`
    )
    .all();

  const studentId = req.auth?.role === 'student' ? req.auth.userId : null;
  const isAdmin = req.auth?.role === 'admin';

  const rawLessons = db
    .prepare(
      `SELECT rl.*, c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar,
              c.pricing_type AS course_pricing_type, c.language_id
       FROM recorded_lessons rl
       JOIN courses c ON c.id = rl.course_id
       JOIN languages l ON l.id = c.language_id
       WHERE rl.is_published = 1 AND c.is_published = 1 AND l.is_published = 1
       ORDER BY rl.course_id ASC, rl.sort_order ASC, rl.id ASC`
    )
    .all();

  const recorded_lessons = rawLessons.map((lesson) => {
    const isFree = lesson.pricing_type === 'FREE';
    const unlocked =
      isAdmin ||
      isFree ||
      hasConfirmedPayment(db, studentId, 'recorded_lesson', lesson.id) ||
      hasConfirmedPayment(db, studentId, 'course', lesson.course_id);

    return {
      ...lesson,
      has_video: Boolean(lesson.video_url),
      video_url: unlocked ? lesson.video_url : '',
      is_unlocked: unlocked,
    };
  });

  const rawLiveLessons = db
    .prepare(
      `SELECT ll.*, l.code AS language_code, l.name_en AS language_name_en, l.name_fr AS language_name_fr, l.name_ar AS language_name_ar, l.flag AS language_flag,
              (SELECT COUNT(*) FROM bookings b WHERE b.live_lesson_id = ll.id AND b.status IN ('pending', 'approved')) AS booked_seats
       FROM live_lessons ll
       JOIN languages l ON l.id = ll.language_id
       WHERE ll.is_published = 1 AND l.is_published = 1 AND ll.status != 'cancelled'
       ORDER BY ll.scheduled_at ASC, ll.id ASC`
    )
    .all();

  const live_lessons = rawLiveLessons.map((ll) => {
    let hasApprovedBooking = false;
    if (studentId) {
      const b = db
        .prepare(
          `SELECT id FROM bookings WHERE student_id = ? AND live_lesson_id = ? AND status = 'approved' LIMIT 1`
        )
        .get(studentId, ll.id);
      hasApprovedBooking = Boolean(b);
    }
    const showMeeting =
      isAdmin ||
      (hasApprovedBooking &&
        (ll.pricing_type === 'FREE' || hasConfirmedPayment(db, studentId, 'live_lesson', ll.id)));

    return {
      ...ll,
      seats_remaining: Math.max(0, Number(ll.max_seats) - Number(ll.booked_seats || 0)),
      meeting_url: showMeeting ? ll.meeting_url : '',
    };
  });

  const tests = db
    .prepare(
      `SELECT t.id, t.course_id, t.title_en, t.title_fr, t.title_ar, t.passing_score,
              (SELECT COUNT(*) FROM test_questions q WHERE q.test_id = t.id) AS question_count
       FROM tests t
       JOIN courses c ON c.id = t.course_id
       WHERE t.is_published = 1 AND c.is_published = 1`
    )
    .all();

  const rawResources = db
    .prepare(
      `SELECT er.*, c.title_en AS course_title_en, c.title_fr AS course_title_fr, c.title_ar AS course_title_ar,
              c.pricing_type AS course_pricing_type, rl.title_en AS lesson_title_en
       FROM educational_resources er
       JOIN courses c ON c.id = er.course_id
       JOIN languages l ON l.id = c.language_id
       LEFT JOIN recorded_lessons rl ON rl.id = er.lesson_id
       WHERE er.is_published = 1 AND c.is_published = 1 AND l.is_published = 1
       ORDER BY er.course_id ASC, er.sort_order ASC, er.id ASC`
    )
    .all();

  const resources = rawResources
    .map((resource) => {
      let unlocked = isAdmin || resource.access_mode === 'public_or_enrolled';
      if (studentId) {
        const enrolled = db
          .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?')
          .get(studentId, resource.course_id);
        if (resource.access_mode === 'enrolled_only') unlocked = Boolean(enrolled);
        else if (resource.course_pricing_type === 'PAID') {
          unlocked = Boolean(enrolled) || hasConfirmedPayment(db, studentId, 'course', resource.course_id);
        }
      }
      return {
        ...resource,
        url: unlocked ? resource.url : '',
        is_unlocked: unlocked,
      };
    })
    .filter((resource) => isAdmin || resource.is_unlocked || resource.access_mode !== 'enrolled_only');

  res.json({
    settings,
    languages,
    courses,
    recorded_lessons,
    live_lessons,
    tests,
    resources,
    auth: req.auth
      ? { authenticated: true, role: req.auth.role, user: req.auth.user }
      : { authenticated: false, role: null, user: null },
  });
});

module.exports = router;
