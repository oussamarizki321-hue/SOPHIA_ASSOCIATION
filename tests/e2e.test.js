const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Use an isolated test database so we don't pollute production data
const TEST_DB = path.resolve(__dirname, '../data/test-sofia.db');
if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
process.env.DB_PATH = TEST_DB;
process.env.ADMIN_ACCESS_CODE = 'sophiaassociation@2026';

const app = require('../server');

let server;
let baseUrl;

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0];
}

describe('SOFIA LANGUAGES E2E Suite', () => {
  it('resolves supported lesson video links and rejects unsafe or malformed URLs', async () => {
    const { resolveVideoSource } = await import('../public/js/video-url.mjs');
    assert.deepEqual(resolveVideoSource('https://youtu.be/abcdefghijk'), {
      kind: 'iframe',
      src: 'https://www.youtube-nocookie.com/embed/abcdefghijk',
      originalUrl: 'https://youtu.be/abcdefghijk',
    });
    assert.equal(
      resolveVideoSource('https://www.youtube.com/watch?v=abcdefghijk').src,
      'https://www.youtube-nocookie.com/embed/abcdefghijk'
    );
    assert.equal(
      resolveVideoSource('https://player.vimeo.com/video/123456?h=private').src,
      'https://player.vimeo.com/video/123456?h=private'
    );
    assert.equal(resolveVideoSource('https://cdn.example.com/lesson.mp4?token=abc').kind, 'video');
    assert.equal(resolveVideoSource('https://cdn.example.com/live/index.m3u8?token=abc').kind, 'hls');
    assert.deepEqual(resolveVideoSource('/uploads/videos/lesson.mp4', 'https://sofia.example/dashboard'), {
      kind: 'video',
      src: 'https://sofia.example/uploads/videos/lesson.mp4',
      originalUrl: 'https://sofia.example/uploads/videos/lesson.mp4',
    });
    assert.equal(resolveVideoSource('javascript:alert(1)'), null);
    assert.equal(resolveVideoSource('https://youtube.com/watch?v=invalid'), null);
    assert.equal(resolveVideoSource('not a URL'), null);
  });

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (fs.existsSync(TEST_DB)) {
      try { fs.unlinkSync(TEST_DB); } catch {}
    }
  });

  it('serves homepage and does not expose admin secret in public JS', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /SOFIA LANGUAGES/);
    assert.match(html, /<script type="module" src="\/js\/app\.js"><\/script>/);
    assert.doesNotMatch(html, /window\.location\.protocol === 'file:'/);

    const rootIndex = await fetch(`${baseUrl}/index.html`);
    assert.equal(rootIndex.status, 200);
    assert.equal(await rootIndex.text(), html);
    assert.match(html, /class="whatsapp-float"[\s\S]*?href="https:\/\/wa\.me\/212725996050"/);
    assert.match(html, /data-whatsapp-label>واتساب<\/span>/);
    assert.match(html, /M20\.52 3\.48A11\.8 11\.8/);
    const stylesheet = await fetch(`${baseUrl}/css/styles.css`);
    assert.equal(stylesheet.status, 200);
    assert.match(await stylesheet.text(), /\.whatsapp-float\s*\{/);
    const appModule = await fetch(`${baseUrl}/js/app.js`);
    assert.equal(appModule.status, 200);
    assert.match(await appModule.text(), /async function init\(\)/);
    const videoModule = await fetch(`${baseUrl}/js/video-url.mjs`);
    assert.equal(videoModule.status, 200);
    assert.match(videoModule.headers.get('content-type'), /javascript/);
    const favicon = await fetch(`${baseUrl}/images/sophia-logo.jpg`);
    assert.equal(favicon.status, 200);
    assert.match(favicon.headers.get('content-type'), /image\/jpeg/);
    const roundLogo = await fetch(`${baseUrl}/images/sophia-logo-round.svg`);
    assert.equal(roundLogo.status, 200);
    assert.match(roundLogo.headers.get('content-type'), /image\/svg\+xml/);
    assert.match(await roundLogo.text(), /clipPath/);
    const mobileHero = await fetch(`${baseUrl}/images/hero-mobile-poster.png`);
    assert.equal(mobileHero.status, 200);
    assert.match(mobileHero.headers.get('content-type'), /image\/png/);
    assert.deepEqual(
      Array.from(new Uint8Array(await mobileHero.arrayBuffer()).slice(0, 8)),
      [137, 80, 78, 71, 13, 10, 26, 10]
    );
    const mobileHeroLtr = await fetch(`${baseUrl}/images/hero-mobile-poster-ltr.jpg`);
    assert.equal(mobileHeroLtr.status, 200);
    assert.match(mobileHeroLtr.headers.get('content-type'), /image\/jpeg/);
    assert.deepEqual(
      Array.from(new Uint8Array(await mobileHeroLtr.arrayBuffer()).slice(0, 3)),
      [255, 216, 255]
    );
    for (const size of [16, 32, 48, 180]) {
      const icon = await fetch(`${baseUrl}/images/favicon-sofia-${size}.png`);
      assert.equal(icon.status, 200);
      assert.match(icon.headers.get('content-type'), /image\/png/);
      const png = new Uint8Array(await icon.arrayBuffer());
      assert.deepEqual(Array.from(png.slice(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
    }
    const ico = await fetch(`${baseUrl}/images/favicon-sofia.ico`);
    assert.equal(ico.status, 200);
    const icoHeader = new Uint8Array(await ico.arrayBuffer()).slice(0, 6);
    assert.deepEqual(Array.from(icoHeader), [0, 0, 1, 0, 3, 0]);

    const offlineIndex = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
    assert.match(offlineIndex, /class="whatsapp-float"[\s\S]*?href="https:\/\/wa\.me\/212725996050"/);
    assert.match(offlineIndex, /M20\.52 3\.48A11\.8 11\.8/);
    assert.match(offlineIndex, /whatsappLabel: 'واتساب'/);
    assert.match(offlineIndex, /whatsappLabel: 'WhatsApp'/);
    assert.match(offlineIndex, /window\.sofiaAssetBase = '\.\/public\/'/);
    assert.match(offlineIndex, /language === 'ar' \? 'hero-banner-ar\.jpg' : 'hero-banner\.jpg'/);
    assert.match(offlineIndex, /let currentLanguage = \['ar', 'en', 'fr'\]\.includes\(savedLanguage\) \? savedLanguage : 'ar'/);
    assert.match(offlineIndex, /<div class="brand" id="offline-brand-trigger"/);
    assert.match(offlineIndex, /offlineBrandClicks >= 5/);
    assert.match(offlineIndex, /id="theme-toggle"/);
    assert.match(offlineIndex, /localStorage\.setItem\('sofia-theme', nextTheme\)/);
    assert.match(offlineIndex, /class="hero-bottom-bar-mobile"/);
    assert.match(offlineIndex, /class="grid-2 course-grid" id="course-cards"/);
    assert.match(offlineIndex, /images\/sophia-logo\.jpg/);
    assert.match(offlineIndex, /favicon-sofia\.ico\?v=2/);
    assert.doesNotMatch(offlineIndex, /type="module"/);
    const appIndex = fs.readFileSync(path.resolve(__dirname, '../public/index.html'), 'utf8');
    assert.match(appIndex, /favicon-sofia-32\.png\?v=2/);
    assert.match(appIndex, /favicon-sofia\.ico\?v=2/);

    const publicJsFiles = ['app.js', 'home.js', 'components.js', 'admin.js', 'student.js', 'i18n.js', 'api.js'];
    for (const f of publicJsFiles) {
      const content = fs.readFileSync(path.resolve(__dirname, '../public/js', f), 'utf8');
      assert.equal(content.includes('sophiaassociation@2026'), false, `Secret leaked in ${f}`);
    }
    const homeJs = fs.readFileSync(path.resolve(__dirname, '../public/js/home.js'), 'utf8');
    const appJs = fs.readFileSync(path.resolve(__dirname, '../public/js/app.js'), 'utf8');
    const adminJs = fs.readFileSync(path.resolve(__dirname, '../public/js/admin.js'), 'utf8');
    const studentJs = fs.readFileSync(path.resolve(__dirname, '../public/js/student.js'), 'utf8');
    const componentsJs = fs.readFileSync(path.resolve(__dirname, '../public/js/components.js'), 'utf8');
    const styles = fs.readFileSync(path.resolve(__dirname, '../public/css/styles.css'), 'utf8');
    const i18n = fs.readFileSync(path.resolve(__dirname, '../public/js/i18n.js'), 'utf8');
    const videoUrlJs = fs.readFileSync(path.resolve(__dirname, '../public/js/video-url.mjs'), 'utf8');
    const appHtml = fs.readFileSync(path.resolve(__dirname, '../public/index.html'), 'utf8');
    assert.match(i18n, /whatsapp_label: 'WhatsApp'/);
    assert.match(i18n, /whatsapp_label: 'واتساب'/);
    assert.match(appJs, /updateFloatingWhatsAppLabel\(\);[\s\S]*render\(\);/);
    assert.match(appHtml, /data-whatsapp-label/);
    assert.match(componentsJs, /data-video-retry/);
    assert.match(componentsJs, /data-video-refresh/);
    assert.match(componentsJs, /video_load_error/);
    assert.match(componentsJs, /video_hls_unsupported/);
    assert.match(componentsJs, /markCompleteButton\.disabled = false/);
    assert.match(videoUrlJs, /youtube-nocookie\.com\/embed/);
    assert.doesNotMatch(`${adminJs}\n${homeJs}\n${studentJs}`, /badge-(?:paid|free)|price_mad|pricing_type|adm_tab_payments|checkout|invoice/i);
    assert.doesNotMatch(i18n, /payment|paiement|المدفوعات|الدفع/i);
    assert.doesNotMatch(styles, /\.badge-(?:paid|free)\b/);
    assert.match(componentsJs, /https:\/\/wa\.me\/212725996050/);
    assert.match(componentsJs, /err\.status === 402/);
    assert.match(styles, /\.whatsapp-float \{[\s\S]*?position: fixed;[\s\S]*?inset-inline-end: 24px;/);
    assert.match(styles, /@media \(max-width: 600px\) \{[\s\S]*?\.whatsapp-float \{[\s\S]*?inset-inline-end: 16px;/);
    assert.doesNotMatch(appJs, /if \(state\.route !== '\/'\) \{\s*navigate\('\/'\);\s*\}\s*window\.scrollTo/);
    assert.match(homeJs, /class="grid-2 course-grid"/);
    assert.match(homeJs, /class="mobile-drawer-actions"/);
    assert.match(homeJs, /id="sofia-brand-trigger" role="button" tabindex="0"/);
    assert.match(appJs, /brandTrigger\?\.addEventListener\('keydown'/);
    assert.match(styles, /@media \(max-width: 768px\) \{[\s\S]*?\.course-grid \.card-footer \.btn \{[\s\S]*?white-space: normal;[\s\S]*?overflow-wrap: anywhere;/);
    assert.doesNotMatch(homeJs, /class="desktop-only"\s+style=/);
    assert.match(styles, /\.nav-links,\s*\.nav-actions \.desktop-only \{\s*display: none !important;/);
    assert.match(styles, /\.navbar-inner \{\s*display: grid;[\s\S]*?grid-template-areas: "brand nav actions";/);
    assert.match(styles, /@media \(min-width: 1025px\) \{[\s\S]*?grid-template-areas:[\s\S]*?"nav nav";[\s\S]*?\.nav-links \{[\s\S]*?flex-wrap: wrap;/);
    assert.match(styles, /@media \(min-width: 769px\) and \(max-width: 1024px\) \{[\s\S]*?\.nav-links \{ display: none; \}/);
    assert.match(styles, /\.nav-links > \.nav-link \{[\s\S]*?border-radius: 9px;/);
    assert.match(styles, /\.nav-links > \.nav-link \+ \.nav-link::after/);
    assert.match(styles, /\.nav-actions \{[\s\S]*?justify-content: flex-end;/);
    assert.match(styles, /\.mobile-drawer-actions \{\s*justify-content: flex-end;/);
    assert.match(styles, /\.nav-links > \.nav-link\.active/);
    assert.match(styles, /\.nav-links > \.nav-link::before \{[\s\S]*?opacity: 0;/);
    assert.match(styles, /\.nav-links > \.nav-link:hover::before,[\s\S]*?opacity: 1;/);
    assert.match(homeJs, /return '\/images\/sophia-logo\.jpg'/);
    assert.match(i18n, /nav_recorded: 'Leçons vidéo'/);
    assert.match(i18n, /nav_resources: 'Ressources pédagogiques'/);
    assert.match(i18n, /nav_live: 'Cours en direct'/);
    assert.match(i18n, /btn_login: 'Connexion étudiant'/);
    assert.match(i18n, /btn_register: 'Inscription'/);
    assert.match(styles, /\.grid-4,\s*\.grid-3,\s*\.grid-2 \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
    assert.match(styles, /aspect-ratio: 16 \/ 9;/);
    assert.match(styles, /@media \(max-width: 600px\) \{[\s\S]*?aspect-ratio: 941 \/ 1672;[\s\S]*?hero-mobile-poster\.png/);
    assert.match(styles, /background-size: contain;/);
    assert.match(styles, /\[dir="ltr"\]\s+\.hero-bg-layer \{\s*background-image: url\('\.\.\/images\/hero-mobile-poster-ltr\.jpg'\) !important;/);
    assert.match(styles, /\[dir="ltr"\] \.hero-content-wrap \{\s*right: auto;\s*left: 4%;/);
    assert.match(styles, /\.hero h1 \.hero-gold \{[\s\S]*?white-space: nowrap;/);
  });

  it('loads bootstrap data from database', async () => {
    const res = await fetch(`${baseUrl}/api/public/bootstrap`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.languages.length, 4);
    assert.equal(data.courses.length, 4);
    assert.equal(data.recorded_lessons.length, 5);
    assert.equal(data.live_lessons.length, 3);
    assert.equal(data.settings.site_name, 'SOFIA LANGUAGES');
    assert.equal(data.settings.logo_url, '/images/sophia-logo.jpg');
  });

  it('rejects invalid admin access code and protects admin routes', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(unauth.status, 401);

    const bad = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessCode: 'wrong-code-123' }),
    });
    assert.equal(bad.status, 401);
  });

  it('authenticates admin, updates courses/pricing/settings, and syncs to public bootstrap', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessCode: 'sophiaassociation@2026' }),
    });
    assert.equal(loginRes.status, 200);
    const adminCookie = extractCookie(loginRes);
    assert.ok(adminCookie.includes('sofia_session='));

    const ov = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(ov.status, 200);

    // Add a new language
    const addLang = await fetch(`${baseUrl}/api/admin/languages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code: 'it', name_en: 'Italian', name_fr: 'Italien', name_ar: 'الإيطالية', flag: '🇮🇹' }),
    });
    assert.equal(addLang.status, 201);

    // Update website settings
    const updSettings = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        site_name: 'SOFIA ACADEMY',
        whatsapp_number: '212611223344',
        contact_address_en: 'Tinghir, Morocco',
        contact_address_fr: 'Tinghir, Maroc',
        contact_address_ar: 'تنغير، المغرب',
      }),
    });
    assert.equal(updSettings.status, 200);

    // Verify public bootstrap immediately reflects changes
    const boot = await (await fetch(`${baseUrl}/api/public/bootstrap`)).json();
    assert.equal(boot.languages.length, 5);
    assert.equal(boot.settings.site_name, 'SOFIA ACADEMY');
    assert.equal(boot.settings.whatsapp_number, '212611223344');
    assert.equal(boot.settings.contact_address_en, 'Tinghir, Morocco');
    assert.equal(boot.settings.contact_address_fr, 'Tinghir, Maroc');
    assert.equal(boot.settings.contact_address_ar, 'تنغير، المغرب');

    // Create, expose, edit, and delete an educational resource through the real database
    const courseId = boot.courses[0].id;
    const addLocalizedTest = await fetch(`${baseUrl}/api/admin/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        course_id: courseId,
        title_en: 'Localized test',
        title_fr: 'Test localisé',
        title_ar: 'اختبار مترجم',
        questions: [{
          question_en: 'Question',
          question_fr: 'Question en français',
          question_ar: 'السؤال بالعربية',
          options: ['A', 'B'],
          correct_index: 0,
        }],
      }),
    });
    assert.equal(addLocalizedTest.status, 201);
    const localizedTestId = (await addLocalizedTest.json()).id;
    const adminTests = await (await fetch(`${baseUrl}/api/admin/tests`, { headers: { Cookie: adminCookie } })).json();
    const localizedTest = adminTests.tests.find((test) => test.id === localizedTestId);
    assert.equal(localizedTest.title_fr, 'Test localisé');
    assert.equal(localizedTest.title_ar, 'اختبار مترجم');
    assert.equal(localizedTest.questions[0].question_fr, 'Question en français');
    assert.equal(localizedTest.questions[0].question_ar, 'السؤال بالعربية');
    const deleteLocalizedTest = await fetch(`${baseUrl}/api/admin/tests/${localizedTestId}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(deleteLocalizedTest.status, 200);

    const addResource = await fetch(`${baseUrl}/api/admin/resources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        course_id: courseId,
        title_en: 'Test PDF',
        title_fr: 'Test PDF',
        title_ar: 'ملف تجريبي',
        resource_type: 'file',
        url: 'https://example.com/test.pdf',
        is_downloadable: true,
        is_published: true,
        access_mode: 'public_or_enrolled',
      }),
    });
    assert.equal(addResource.status, 201);
    const resourceId = (await addResource.json()).id;
    const resourceBoot = await (await fetch(`${baseUrl}/api/public/bootstrap`)).json();
    assert.ok(resourceBoot.resources.some((r) => r.id === resourceId));

    const editResource = await fetch(`${baseUrl}/api/admin/resources/${resourceId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ title_en: 'Updated Test PDF', access_mode: 'enrolled_only' }),
    });
    assert.equal(editResource.status, 200);
    await fetch(`${baseUrl}/api/admin/resources/${resourceId}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });

    // Revert site name back to SOFIA LANGUAGES and remove test language
    await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ site_name: 'SOFIA LANGUAGES', whatsapp_number: '' }),
    });
    const addedLangId = (await addLang.json()).id;
    await fetch(`${baseUrl}/api/admin/languages/${addedLangId}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
  });

  it('handles student registration, login, FREE/PAID access, bookings, duplicate prevention, tests & certificates', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/student/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Test Student',
        email: 'student@test.com',
        password: 'password123',
        preferred_language: 'fr',
      }),
    });
    assert.equal(regRes.status, 201);
    const studentCookie = extractCookie(regRes);

    const boot = await (await fetch(`${baseUrl}/api/public/bootstrap`, { headers: { Cookie: studentCookie } })).json();
    const freeCourse = boot.courses.find((c) => c.pricing_type === 'FREE');
    const paidCourse = boot.courses.find((c) => c.pricing_type === 'PAID');
    assert.ok(freeCourse && paidCourse);

    // Enroll in FREE course -> 201
    const enrollFree = await fetch(`${baseUrl}/api/student/enroll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ course_id: freeCourse.id }),
    });
    assert.equal(enrollFree.status, 201);

    // Attempt to enroll in PAID course without payment -> 402 (never simulated!)
    const enrollPaid = await fetch(`${baseUrl}/api/student/enroll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ course_id: paidCourse.id }),
    });
    assert.equal(enrollPaid.status, 402);

    // Watch FREE lesson & mark progress
    const freeLesson = boot.recorded_lessons.find((rl) => rl.pricing_type === 'FREE');
    const paidLesson = boot.recorded_lessons.find((rl) => rl.pricing_type === 'PAID');
    const accessFree = await fetch(`${baseUrl}/api/student/lessons/${freeLesson.id}/access`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(accessFree.status, 200);
    const accessPaid = await fetch(`${baseUrl}/api/student/lessons/${paidLesson.id}/access`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(accessPaid.status, 402);

    const progRes = await fetch(`${baseUrl}/api/student/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ lesson_id: freeLesson.id, completed: true }),
    });
    assert.equal(progRes.status, 200);

    // Book live lesson & prevent duplicate booking
    const liveLesson = boot.live_lessons[0];
    const book1 = await fetch(`${baseUrl}/api/student/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ live_lesson_id: liveLesson.id, booking_type: 'live_lesson' }),
    });
    assert.equal(book1.status, 201);
    const bookingId = (await book1.json()).id;

    const bookDup = await fetch(`${baseUrl}/api/student/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ live_lesson_id: liveLesson.id, booking_type: 'live_lesson' }),
    });
    assert.equal(bookDup.status, 409);

    // Cancel booking
    const cancelRes = await fetch(`${baseUrl}/api/student/bookings/${bookingId}/cancel`, {
      method: 'POST',
      headers: { Cookie: studentCookie },
    });
    assert.equal(cancelRes.status, 200);

    // Take test & earn certificate
    const testObj = boot.tests[0];
    const testData = await (
      await fetch(`${baseUrl}/api/student/tests/${testObj.id}`, { headers: { Cookie: studentCookie } })
    ).json();
    assert.ok(testData.questions.length > 0);
    // For seeded French A1 test, correct answers are indices: 1, 2, 2
    const answers = {};
    const expected = [1, 2, 2];
    testData.questions.forEach((q, idx) => {
      answers[String(q.id)] = expected[idx] ?? 0;
    });
    const submitRes = await fetch(`${baseUrl}/api/student/tests/${testObj.id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ answers }),
    });
    assert.equal(submitRes.status, 200);
    const submitJson = await submitRes.json();
    assert.equal(submitJson.passed, true);
    assert.equal(submitJson.score, 100);
    assert.ok(submitJson.certificate?.certificate_code?.startsWith('SOFIA-'));

    // Logout
    const out = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: studentCookie },
    });
    assert.equal(out.status, 200);
    const afterOut = await fetch(`${baseUrl}/api/student/dashboard`, { headers: { Cookie: studentCookie } });
    assert.equal(afterOut.status, 401);
  });
});
