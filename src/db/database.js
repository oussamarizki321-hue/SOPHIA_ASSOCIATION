const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashSecret } = require('../utils/crypto');

let db;

function getDb() {
  if (db) return db;

  const defaultDbPath = process.env.VERCEL ? '/tmp/sofia.db' : './data/sofia.db';
  const dbPath = path.resolve(process.cwd(), process.env.DB_PATH || defaultDbPath);
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  initSchema(db);
  seedInitialData(db);

  return db;
}

function initSchema(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL DEFAULT 'Sofia',
      email TEXT,
      code_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('admin', 'student')),
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT DEFAULT '',
      preferred_language TEXT DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS languages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      description_fr TEXT DEFAULT '',
      description_ar TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      flag TEXT DEFAULT '🌐',
      is_published INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      language_id INTEGER NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
      title_en TEXT NOT NULL,
      title_fr TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      description_fr TEXT DEFAULT '',
      description_ar TEXT DEFAULT '',
      objectives_en TEXT DEFAULT '',
      objectives_fr TEXT DEFAULT '',
      objectives_ar TEXT DEFAULT '',
      level TEXT NOT NULL DEFAULT 'Beginner',
      image_url TEXT DEFAULT '',
      pricing_type TEXT NOT NULL DEFAULT 'FREE' CHECK(pricing_type IN ('FREE', 'PAID')),
      price_mad REAL NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recorded_lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title_en TEXT NOT NULL,
      title_fr TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      description_fr TEXT DEFAULT '',
      description_ar TEXT DEFAULT '',
      video_url TEXT DEFAULT '',
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      sort_order INTEGER NOT NULL DEFAULT 1,
      pricing_type TEXT NOT NULL DEFAULT 'FREE' CHECK(pricing_type IN ('FREE', 'PAID')),
      price_mad REAL NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      access_mode TEXT NOT NULL DEFAULT 'public_or_enrolled' CHECK(access_mode IN ('public_or_enrolled', 'enrolled_only')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS educational_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      lesson_id INTEGER REFERENCES recorded_lessons(id) ON DELETE SET NULL,
      title_en TEXT NOT NULL,
      title_fr TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      description_fr TEXT DEFAULT '',
      description_ar TEXT DEFAULT '',
      resource_type TEXT NOT NULL DEFAULT 'link' CHECK(resource_type IN ('link', 'image', 'file', 'video')),
      url TEXT NOT NULL DEFAULT '',
      is_downloadable INTEGER NOT NULL DEFAULT 1,
      is_published INTEGER NOT NULL DEFAULT 1,
      access_mode TEXT NOT NULL DEFAULT 'public_or_enrolled' CHECK(access_mode IN ('public_or_enrolled', 'enrolled_only')),
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS live_lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      language_id INTEGER NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      title_en TEXT NOT NULL,
      title_fr TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      description_fr TEXT DEFAULT '',
      description_ar TEXT DEFAULT '',
      instructor_name TEXT NOT NULL DEFAULT 'Sofia',
      scheduled_at TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      meeting_url TEXT DEFAULT '',
      max_seats INTEGER NOT NULL DEFAULT 20,
      pricing_type TEXT NOT NULL DEFAULT 'FREE' CHECK(pricing_type IN ('FREE', 'PAID')),
      price_mad REAL NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'rescheduled', 'completed', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      language_id INTEGER REFERENCES languages(id) ON DELETE SET NULL,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      live_lesson_id INTEGER REFERENCES live_lessons(id) ON DELETE SET NULL,
      booking_type TEXT NOT NULL DEFAULT 'live_lesson' CHECK(booking_type IN ('live_lesson', 'course', 'consultation')),
      requested_datetime TEXT NOT NULL,
      pricing_type TEXT NOT NULL DEFAULT 'FREE' CHECK(pricing_type IN ('FREE', 'PAID')),
      price_mad REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'cancelled')),
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'completed')),
      enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, course_id)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL CHECK(item_type IN ('course', 'recorded_lesson', 'live_lesson', 'booking')),
      item_id INTEGER NOT NULL,
      amount_mad REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'MAD',
      provider TEXT NOT NULL DEFAULT 'unconfigured',
      transaction_ref TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'failed', 'refunded')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      confirmed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS student_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      lesson_id INTEGER NOT NULL REFERENCES recorded_lessons(id) ON DELETE CASCADE,
      completed INTEGER NOT NULL DEFAULT 1,
      completed_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title_en TEXT NOT NULL,
      title_fr TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      passing_score INTEGER NOT NULL DEFAULT 70,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS test_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      question_en TEXT NOT NULL,
      question_fr TEXT NOT NULL,
      question_ar TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS test_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      answers_json TEXT NOT NULL,
      score INTEGER NOT NULL,
      passed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      test_attempt_id INTEGER REFERENCES test_attempts(id) ON DELETE SET NULL,
      certificate_code TEXT NOT NULL UNIQUE,
      issued_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, course_id)
    );

    CREATE TABLE IF NOT EXISTS website_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seedInitialData(database) {
  // 1. Seed initial Admin from environment variable (never hardcoded in public JS)
  const adminCount = database.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
  if (adminCount === 0) {
    const initialCode = process.env.ADMIN_ACCESS_CODE;
    if (initialCode && initialCode.trim().length > 0) {
      const codeHash = hashSecret(initialCode.trim());
      database
        .prepare('INSERT INTO admins (name, email, code_hash) VALUES (?, ?, ?)')
        .run('Sofia', 'admin@sofialanguages.com', codeHash);
    } else {
      console.warn(
        '[WARN] No ADMIN_ACCESS_CODE environment variable found and no admin exists. Admin login will be unavailable until initialized.'
      );
    }
  }

  // 2. Seed Website Settings
  const defaultSettings = {
    site_name: 'SOFIA LANGUAGES',
    logo_url: '/images/sophia-logo-round.svg',
    hero_image_url: '/images/hero-banner.jpg',
    hero_title_en: 'Sofia Association — Academic Support & Foreign Languages',
    hero_title_fr: 'Association Sofia — Soutien Scolaire & Langues Étrangères',
    hero_title_ar: 'جمعية صوفيا — الدعم المدرسي واللغات الأجنبية',
    hero_subtitle_en:
      'Based in Tinghir (Errachidia region, Morocco). Master French, English, Spanish, and German through live classes, recorded lessons, interactive tests, and certified progress.',
    hero_subtitle_fr:
      'Basée à Tinghir (région d’Errachidia, Maroc). Maîtrisez le français, l’anglais, l’espagnol et l’allemand grâce aux cours en direct, leçons enregistrées et tests certifiés.',
    hero_subtitle_ar:
      'مقرها في تنغير (جهة الرشيدية، المغرب). أتقن الفرنسية والإنجليزية والإسبانية والألمانية عبر دروس مباشرة، دروس مسجلة، اختبارات تفاعلية وشهادات معتمدة.',
    welcome_message_en: 'Learn Languages. Open New Worlds.',
    welcome_message_fr: 'Apprenez les langues. Ouvrez de nouveaux horizons.',
    welcome_message_ar: 'تعلّم اللغات. افتح آفاقاً جديدة.',
    about_text_en:
      'Sofia Languages empowers students with structured language courses, live interactive coaching, and measurable progress tracking in a motivating environment.',
    about_text_fr:
      'Sofia Languages accompagne chaque apprenant avec des cours structurés, un coaching en direct et un suivi de progression mesurable.',
    about_text_ar:
      'تمكّن منصة صوفيا للغات الطلبة من خلال مسارات منظمة، دروس تفاعلية مباشرة، وتتبع دقيق للتقدم التعليمي.',
    contact_email: 'contact@sofialanguages.com',
    contact_address: 'Tinghir, Errachidia Region, Morocco',
    whatsapp_number: '', // Intentionally blank until configured by Sofia in Admin Settings
    facebook_url: '',
    instagram_url: '',
    youtube_url: '',
    linkedin_url: '',
    footer_text_en: '© 2026 SOFIA LANGUAGES — Academic Support & Foreign Languages. All rights reserved.',
    footer_text_fr: '© 2026 SOFIA LANGUAGES — Soutien Scolaire & Langues Étrangères. Tous droits réservés.',
    footer_text_ar: '© 2026 صوفيا للغات — الدعم المدرسي واللغات الأجنبية. جميع الحقوق محفوظة.',
    payment_provider: process.env.PAYMENT_PROVIDER || '',
    payment_public_key: process.env.PAYMENT_PUBLIC_KEY || '',
    payment_mode: process.env.PAYMENT_PROVIDER ? 'configured' : 'not_configured',
    custom_translations_json: '{}',
  };

  const insertSetting = database.prepare(
    'INSERT OR IGNORE INTO website_settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, String(v));
  }
  database
    .prepare("UPDATE website_settings SET value = ? WHERE key = 'logo_url' AND value IN (?, ?)")
    .run(defaultSettings.logo_url, '/images/sofia-logo.jpg', '/images/sophia-logo.jpg');

  // 3. Seed Languages if empty
  const langCount = database.prepare('SELECT COUNT(*) AS count FROM languages').get().count;
  if (langCount === 0) {
    const insertLang = database.prepare(`
      INSERT INTO languages (code, name_en, name_fr, name_ar, description_en, description_fr, description_ar, flag, is_published, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertLang.run(
      'fr',
      'French',
      'Français',
      'الفرنسية',
      'Master academic, conversational, and professional French from A1 to C1.',
      'Maîtrisez le français académique, conversationnel et professionnel de A1 à C1.',
      'أتقن اللغة الفرنسية الأكاديمية والتواصلية والمهنية من المستوى A1 إلى C1.',
      '🇫🇷',
      1
    );
    insertLang.run(
      'en',
      'English',
      'Anglais',
      'الإنجليزية',
      'Build fluency in global English for studies, career, and international exams.',
      'Développez votre aisance en anglais pour les études, la carrière et les examens.',
      'طوّر طلاقتك في اللغة الإنجليزية للدراسة والعمل والامتحانات الدولية.',
      '🇬🇧',
      2
    );
    insertLang.run(
      'es',
      'Spanish',
      'Espagnol',
      'الإسبانية',
      'Learn vibrant Spanish with practical speaking workshops and clear grammar.',
      'Apprenez l’espagnol avec des ateliers pratiques et une grammaire claire.',
      'تعلّم اللغة الإسبانية عبر ورشات محادثة عملية وقواعد مبسطة.',
      '🇪🇸',
      3
    );
    insertLang.run(
      'de',
      'German',
      'Allemand',
      'الألمانية',
      'Structured German courses tailored for university, Goethe prep, and work.',
      'Cours d’allemand structurés pour les études, la préparation Goethe et l’emploi.',
      'دروس ألمانية منظمة للدراسة الجامعية والتحضير لامتحانات غوته والعمل.',
      '🇩🇪',
      4
    );
  }

  // 4. Seed Courses, Recorded Lessons, Live Lessons, and Tests if courses empty
  const courseCount = database.prepare('SELECT COUNT(*) AS count FROM courses').get().count;
  if (courseCount === 0) {
    const langs = database.prepare('SELECT id, code FROM languages').all();
    const langMap = Object.fromEntries(langs.map((l) => [l.code, l.id]));

    const insertCourse = database.prepare(`
      INSERT INTO courses (language_id, title_en, title_fr, title_ar, description_en, description_fr, description_ar, objectives_en, objectives_fr, objectives_ar, level, pricing_type, price_mad, is_published, is_featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
    `);

    const frCourse = insertCourse.run(
      langMap.fr,
      'French Foundations (A1-A2)',
      'Fondamentaux du Français (A1-A2)',
      'أساسيات اللغة الفرنسية (A1-A2)',
      'Complete beginner-to-elementary French covering pronunciation, essential grammar, and everyday conversation.',
      'Parcours complet débutant couvrant la prononciation, la grammaire essentielle et la conversation.',
      'مسار متكامل للمبتدئين يشمل النطق الصحيح والقواعد الأساسية والمحادثة اليومية.',
      'Introduce yourself confidently|Master present and past tenses|Read and write everyday French',
      'Se présenter avec assurance|Maîtriser le présent et le passé composé|Lire et écrire au quotidien',
      'التعريف بالنفس بثقة|إتقان الأزمنة الأساسية|القراءة والكتابة اليومية',
      'Beginner',
      'FREE',
      0
    ).lastInsertRowid;

    const enCourse = insertCourse.run(
      langMap.en,
      'Academic & Business English (B1-B2)',
      'Anglais Académique & Professionnel (B1-B2)',
      'الإنجليزية الأكاديمية والمهنية (B1-B2)',
      'Advance your English fluency for university presentations, essays, interviews, and global communication.',
      'Perfectionnez votre anglais pour les présentations, entretiens et la communication internationale.',
      'طوّر مستواك في الإنجليزية للعروض الجامعية والمقابلات المهنية والتواصل الدولي.',
      'Deliver clear presentations|Write structured academic essays|Excel in job interviews',
      'Réaliser des présentations claires|Rédiger des essais structurés|Réussir les entretiens',
      'تقديم عروض واضحة|كتابة مقالات أكاديمية|النجاح في مقابلات العمل',
      'Intermediate',
      'PAID',
      150
    ).lastInsertRowid;

    const esCourse = insertCourse.run(
      langMap.es,
      'Spanish Conversation Starter',
      'Initiation à l’Espagnol Oral',
      'مدخل إلى المحادثة الإسبانية',
      'Practical Spanish phrases, listening drills, and cultural expressions for rapid speaking confidence.',
      'Phrases pratiques, compréhension orale et expressions culturelles pour parler rapidement.',
      'عبارات عملية وتدريبات استماع للتحدث بالإسبانية بثقة وسرعة.',
      'Hold everyday conversations|Understand native pronunciation|Use core verbs naturally',
      'Tenir des conversations courantes|Comprendre la prononciation native|Utiliser les verbes clés',
      'إجراء محادثات يومية|فهم النطق الأصلي|استخدام الأفعال الأساسية',
      'Beginner',
      'FREE',
      0
    ).lastInsertRowid;

    const deCourse = insertCourse.run(
      langMap.de,
      'German A1 Intensive',
      'Allemand A1 Intensif',
      'الألمانية المكثفة مستوى A1',
      'Step-by-step German grammar, vocabulary building, and Goethe A1 exam readiness.',
      'Grammaire allemande étape par étape, vocabulaire et préparation à l’examen Goethe A1.',
      'قواعد الألمانية خطوة بخطوة وبناء المفردات والتحضير لاجتياز امتحان A1.',
      'Master German sentence structure|Build 600+ core words|Prepare for Goethe A1',
      'Maîtriser la structure des phrases|Acquérir 600+ mots essentiels|Préparer le Goethe A1',
      'إتقان بناء الجملة الألمانية|اكتساب أكثر من 600 كلمة|التحضير لامتحان A1',
      'Beginner',
      'PAID',
      180
    ).lastInsertRowid;

    // Recorded Lessons
    const insertLesson = database.prepare(`
      INSERT INTO recorded_lessons (course_id, title_en, title_fr, title_ar, description_en, description_fr, description_ar, video_url, duration_minutes, sort_order, pricing_type, price_mad, is_published)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    insertLesson.run(
      frCourse,
      'Lesson 1: French Greetings & Pronunciation',
      'Leçon 1 : Salutations et Prononciation',
      'الدرس 1: التحيات والنطق الفرنسي',
      'Learn how to greet politely, pronounce nasal vowels, and introduce yourself.',
      'Apprenez à saluer poliment, prononcer les voyelles nasales et vous présenter.',
      'تعلّم التحية بأدب ونطق الحروف الصوتية والتعريف بنفسك.',
      '',
      18,
      1,
      'FREE',
      0
    );

    insertLesson.run(
      frCourse,
      'Lesson 2: Essential Verbs Être & Avoir',
      'Leçon 2 : Les Verbes Être et Avoir',
      'الدرس 2: الفعلان الأساسيان Être و Avoir',
      'Master the two most important French verbs with real-life examples.',
      'Maîtrisez les deux verbes les plus importants du français avec des exemples concrets.',
      'أتقن أهم فعلين في اللغة الفرنسية مع أمثلة تطبيقية.',
      '',
      22,
      2,
      'FREE',
      0
    );

    insertLesson.run(
      enCourse,
      'Lesson 1: Confident Professional Introductions',
      'Leçon 1 : Présentations Professionnelles',
      'الدرس 1: التقديم المهني بثقة',
      'Structure impactful introductions for interviews and international meetings.',
      'Structurez des présentations percutantes pour vos entretiens et réunions.',
      'تعلّم تقديم نفسك باحترافية في المقابلات والاجتماعات الدولية.',
      '',
      25,
      1,
      'PAID',
      30
    );

    insertLesson.run(
      esCourse,
      'Lesson 1: Spanish Alphabet & Everyday Phrases',
      'Leçon 1 : Alphabet Espagnol et Phrases Clés',
      'الدرس 1: الأبجدية الإسبانية والعبارات اليومية',
      'Start speaking Spanish immediately with clear pronunciation rules.',
      'Commencez à parler espagnol immédiatement avec des règles de prononciation claires.',
      'ابدأ التحدث بالإسبانية فوراً مع قواعد نطق واضحة.',
      '',
      16,
      1,
      'FREE',
      0
    );

    insertLesson.run(
      deCourse,
      'Lesson 1: German Articles (Der, Die, Das)',
      'Leçon 1 : Les Articles Allemands (Der, Die, Das)',
      'الدرس 1: أدوات التعريف الألمانية',
      'Clear patterns and memory tricks to master German noun genders.',
      'Astuces et schémas clairs pour maîtriser les genres en allemand.',
      'قواعد مبسطة لإتقان أدوات التعريف في اللغة الألمانية.',
      '',
      24,
      1,
      'PAID',
      30
    );

    // Live Lessons
    const insertLive = database.prepare(`
      INSERT INTO live_lessons (language_id, course_id, title_en, title_fr, title_ar, description_en, description_fr, description_ar, instructor_name, scheduled_at, duration_minutes, meeting_url, max_seats, pricing_type, price_mad, is_published)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    insertLive.run(
      langMap.fr,
      frCourse,
      'French Speaking Club — Everyday Dialogues',
      'Club de Conversation Française',
      'نادي المحادثة الفرنسية — حوارات يومية',
      'Interactive live group session practicing real-life French dialogues with feedback.',
      'Session interactive en direct pour pratiquer les dialogues du quotidien.',
      'حصة مباشرة تفاعلية للتدرب على الحوارات اليومية بالفرنسية.',
      'Prof. Sofia',
      '2026-12-20T18:00',
      60,
      'https://meet.google.com/',
      15,
      'FREE',
      0
    );

    insertLive.run(
      langMap.en,
      enCourse,
      'English Interview & Fluency Workshop',
      'Atelier d’Aisance et Entretien en Anglais',
      'ورشة الطلاقة ومقابلات العمل بالإنجليزية',
      'Live coaching on speaking fluency, pronunciation, and answering interview questions.',
      'Coaching en direct sur la fluidité orale et la réussite aux entretiens.',
      'تدريب مباشر على الطلاقة اللغوية والإجابة عن أسئلة المقابلات.',
      'Prof. Sofia',
      '2026-12-22T19:00',
      60,
      'https://meet.google.com/',
      12,
      'PAID',
      80
    );

    insertLive.run(
      langMap.de,
      deCourse,
      'German A1 Q&A and Grammar Clinic',
      'Clinique Grammaire Allemand A1',
      'حصة مباشرة لقواعد الألمانية A1',
      'Solve your German grammar questions live and practice pronunciation.',
      'Résolvez vos questions de grammaire allemande en direct.',
      'أجب عن تساؤلاتك في قواعد الألمانية وتدرّب على النطق مباشرة.',
      'Prof. Sofia',
      '2026-12-24T17:30',
      60,
      'https://zoom.us/',
      15,
      'PAID',
      80
    );

    // Tests & Questions
    const insertTest = database.prepare(`
      INSERT INTO tests (course_id, title_en, title_fr, title_ar, passing_score, is_published)
      VALUES (?, ?, ?, ?, 60, 1)
    `);
    const frTestId = insertTest.run(
      frCourse,
      'French Foundations A1 Assessment',
      'Évaluation Fondamentaux du Français A1',
      'اختبار أساسيات الفرنسية A1'
    ).lastInsertRowid;

    const insertQ = database.prepare(`
      INSERT INTO test_questions (test_id, question_en, question_fr, question_ar, options_json, correct_index, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertQ.run(
      frTestId,
      'How do you say "Good morning" in French?',
      'Comment dit-on « Good morning » en français ?',
      'كيف نقول «صباح الخير» بالفرنسية؟',
      JSON.stringify(['Bonsoir', 'Bonjour', 'Merci', 'Au revoir']),
      1,
      1
    );
    insertQ.run(
      frTestId,
      'Choose the correct form of "être" for "Nous ___ étudiants":',
      'Choisissez la forme correcte de « être » : « Nous ___ étudiants »',
      'اختر التصريف الصحيح لفعل «être» في: «Nous ___ étudiants»',
      JSON.stringify(['suis', 'es', 'sommes', 'sont']),
      2,
      2
    );
    insertQ.run(
      frTestId,
      'Which phrase means "Thank you very much"?',
      'Quelle expression signifie « Thank you very much » ?',
      'أي عبارة تعني «شكراً جزيلاً»؟',
      JSON.stringify(['S’il vous plaît', 'Excusez-moi', 'Merci beaucoup', 'À bientôt']),
      2,
      3
    );

    const esTestId = insertTest.run(
      esCourse,
      'Spanish Starter Quiz',
      'Quiz Espagnol Débutant',
      'اختبار الإسبانية للمبتدئين'
    ).lastInsertRowid;

    insertQ.run(
      esTestId,
      'How do you say "Hello" in Spanish?',
      'Comment dit-on « Bonjour » en espagnol ?',
      'كيف نقول «مرحباً» بالإسبانية؟',
      JSON.stringify(['Adiós', 'Hola', 'Gracias', 'Por favor']),
      1,
      1
    );
    insertQ.run(
      esTestId,
      'What does "Muchas gracias" mean?',
      'Que signifie « Muchas gracias » ?',
      'ماذا تعني عبارة «Muchas gracias»؟',
      JSON.stringify(['Good night', 'See you tomorrow', 'Thank you very much', 'Excuse me']),
      2,
      2
    );
  }
}

module.exports = {
  getDb,
};
