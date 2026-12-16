import { api } from './api.js';
import {
  t,
  pickField,
  translateStatus,
  translateResourceType,
  translateBookingType,
  translateLevel,
} from './i18n.js';
import { escapeHtml, showToast, openModal, closeModal, renderPricingBadge } from './components.js';

export async function renderAdminDashboard({ activeTab = 'overview' }) {
  let content = '';

  if (activeTab === 'overview') {
    const { stats, recent_registrations, recent_bookings } = await api('/api/admin/overview');
    content = `
      <h2 style="margin-top:0">📊 ${escapeHtml(t('adm_overview_title'))}</h2>
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-value">${stats.total_students}</div><div class="stat-label">${escapeHtml(t('adm_stat_students'))}</div></div>
        <div class="stat-card"><div class="stat-value">${stats.total_languages}</div><div class="stat-label">${escapeHtml(t('adm_stat_langs'))}</div></div>
        <div class="stat-card"><div class="stat-value">${stats.total_courses}</div><div class="stat-label">${escapeHtml(t('adm_stat_courses'))}</div></div>
        <div class="stat-card"><div class="stat-value">${stats.total_recorded_lessons}</div><div class="stat-label">${escapeHtml(t('adm_stat_recorded'))}</div></div>
        <div class="stat-card"><div class="stat-value">${stats.total_resources || 0}</div><div class="stat-label">${escapeHtml(t('adm_stat_resources'))}</div></div>
        <div class="stat-card"><div class="stat-value">${stats.total_live_lessons}</div><div class="stat-label">${escapeHtml(t('adm_stat_live'))}</div></div>
        <div class="stat-card"><div class="stat-value">${stats.total_bookings}</div><div class="stat-label">${escapeHtml(t('adm_stat_bookings'))}</div></div>
        <div class="stat-card"><div class="stat-value">${stats.confirmed_revenue_mad} ${escapeHtml(t('currency_mad'))}</div><div class="stat-label">${escapeHtml(t('adm_stat_revenue'))}</div></div>
      </div>

      <div class="grid-2">
        <div class="table-wrap">
          <div style="padding:14px 16px;font-weight:800;border-bottom:1px solid var(--border);">${escapeHtml(t('adm_recent_reg'))}</div>
          <table>
            <thead><tr><th>${escapeHtml(t('th_name'))}</th><th>${escapeHtml(t('th_email'))}</th><th>${escapeHtml(t('th_status'))}</th></tr></thead>
            <tbody>
              ${recent_registrations
                .map(
                  (s) => `<tr><td>${escapeHtml(s.full_name)}</td><td>${escapeHtml(s.email)}</td><td><span class="badge badge-status-${s.status}">${escapeHtml(translateStatus(s.status))}</span></td></tr>`
                )
                .join('') || `<tr><td colspan="3">—</td></tr>`}
            </tbody>
          </table>
        </div>
        <div class="table-wrap">
          <div style="padding:14px 16px;font-weight:800;border-bottom:1px solid var(--border);">${escapeHtml(t('adm_recent_book'))}</div>
          <table>
            <thead><tr><th>${escapeHtml(t('th_student'))}</th><th>${escapeHtml(t('th_item'))}</th><th>${escapeHtml(t('th_status'))}</th></tr></thead>
            <tbody>
              ${recent_bookings
                .map(
                  (b) => `<tr><td>${escapeHtml(b.student_name)}</td><td>${escapeHtml(pickField(b, 'live_title') || pickField(b, 'course_title') || pickField(b, 'language_name') || translateBookingType(b.booking_type))}</td><td><span class="badge badge-status-${b.status}">${escapeHtml(translateStatus(b.status))}</span></td></tr>`
                )
                .join('') || `<tr><td colspan="3">—</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (activeTab === 'students') {
    const { students } = await api('/api/admin/students');
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
        <h2 style="margin:0">👥 ${escapeHtml(t('adm_students_title'))}</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="admin-student-search" class="form-control" style="width:220px;" placeholder="${escapeHtml(t('adm_search_student'))}" />
          <button class="btn btn-primary btn-sm" id="admin-add-student-btn">${escapeHtml(t('adm_add_student'))}</button>
        </div>
      </div>
      <div class="table-wrap">
        <table id="admin-students-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('th_name'))}</th>
              <th>${escapeHtml(t('th_email'))}</th>
              <th>${escapeHtml(t('th_phone'))}</th>
              <th>${escapeHtml(t('th_enrollments'))}</th>
              <th>${escapeHtml(t('th_bookings'))}</th>
              <th>${escapeHtml(t('th_status'))}</th>
              <th>${escapeHtml(t('th_actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${students
              .map(
                (s) => `
              <tr data-student-row="${escapeHtml((s.full_name + ' ' + s.email).toLowerCase())}">
                <td><strong>${escapeHtml(s.full_name)}</strong></td>
                <td>${escapeHtml(s.email)}</td>
                <td>${escapeHtml(s.phone || '-')}</td>
                <td>${s.enrollment_count}</td>
                <td>${s.booking_count}</td>
                <td><span class="badge badge-status-${s.status}">${escapeHtml(translateStatus(s.status))}</span></td>
                <td>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-outline btn-sm" data-view-student="${s.id}">${escapeHtml(t('btn_details'))}</button>
                    <button class="btn btn-outline btn-sm" data-edit-student="${s.id}">${escapeHtml(t('btn_edit'))}</button>
                    <button class="btn btn-danger btn-sm" data-del-student="${s.id}">${escapeHtml(t('btn_delete'))}</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('') || '<tr><td colspan="7">—</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'languages') {
    const { languages } = await api('/api/admin/languages');
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="margin:0">🌍 ${escapeHtml(t('adm_langs_title'))}</h2>
        <button class="btn btn-primary btn-sm" id="admin-add-lang-btn">${escapeHtml(t('adm_add_lang'))}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t('th_flag'))}</th>
              <th>${escapeHtml(t('th_code'))}</th>
              <th>${escapeHtml(t('th_name'))} (${escapeHtml(t('locale_triplet'))})</th>
              <th>${escapeHtml(t('th_published'))}</th>
              <th>${escapeHtml(t('th_actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${languages
              .map(
                (l) => `
              <tr>
                <td style="font-size:1.5rem;">${escapeHtml(l.flag)}</td>
                <td><strong>${escapeHtml(l.code.toUpperCase())}</strong></td>
                <td>${escapeHtml(l.name_en)} / ${escapeHtml(l.name_fr)} / ${escapeHtml(l.name_ar)}</td>
                <td>${l.is_published ? `<span class="badge badge-status-approved">${escapeHtml(t('btn_published'))}</span>` : `<span class="badge badge-status-inactive">${escapeHtml(t('btn_hidden'))}</span>`}</td>
                <td>
                  <div style="display:flex;gap:6px;">
                    <button class="btn btn-outline btn-sm" data-edit-lang="${l.id}">${escapeHtml(t('btn_edit'))}</button>
                    <button class="btn btn-danger btn-sm" data-del-lang="${l.id}">${escapeHtml(t('btn_delete'))}</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'courses') {
    const { courses } = await api('/api/admin/courses');
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="margin:0">📚 ${escapeHtml(t('adm_courses_title'))}</h2>
        <button class="btn btn-primary btn-sm" id="admin-add-course-btn">${escapeHtml(t('adm_add_course'))}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t('th_course'))}</th>
              <th>${escapeHtml(t('th_language'))}</th>
              <th>${escapeHtml(t('th_level'))}</th>
              <th>${escapeHtml(t('th_pricing'))}</th>
              <th>${escapeHtml(t('th_status'))}</th>
              <th>${escapeHtml(t('th_actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${courses
              .map(
                (c) => `
              <tr>
                <td><strong>${escapeHtml(pickField(c, 'title'))}</strong></td>
                <td>${escapeHtml(c.language_flag)} ${escapeHtml(pickField(c, 'language_name'))}</td>
                <td>${escapeHtml(translateLevel(c.level))}</td>
                <td>${renderPricingBadge(c)}</td>
                <td>${c.is_published ? `<span class="badge badge-status-approved">${escapeHtml(t('btn_published'))}</span>` : `<span class="badge badge-status-inactive">${escapeHtml(t('btn_hidden'))}</span>`}</td>
                <td>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-outline btn-sm" data-toggle-course-price="${c.id}">${c.pricing_type === 'FREE' ? escapeHtml(t('badge_paid')) : escapeHtml(t('badge_free'))}</button>
                    <button class="btn btn-outline btn-sm" data-edit-course="${c.id}">${escapeHtml(t('btn_edit'))}</button>
                    <button class="btn btn-danger btn-sm" data-del-course="${c.id}">${escapeHtml(t('btn_delete'))}</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'recorded') {
    const { recorded_lessons } = await api('/api/admin/recorded-lessons');
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="margin:0">🎬 ${escapeHtml(t('adm_recorded_title'))}</h2>
        <button class="btn btn-primary btn-sm" id="admin-add-lesson-btn">${escapeHtml(t('adm_add_recorded'))}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t('th_lesson'))}</th>
              <th>${escapeHtml(t('th_course'))}</th>
              <th>${escapeHtml(t('th_duration'))}</th>
              <th>${escapeHtml(t('th_pricing'))}</th>
              <th>${escapeHtml(t('th_published'))}</th>
              <th>${escapeHtml(t('th_actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${recorded_lessons
              .map(
                (rl) => `
              <tr>
                <td><strong>${escapeHtml(pickField(rl, 'title'))}</strong></td>
                <td>${escapeHtml(pickField(rl, 'course_title'))}</td>
                <td>${rl.duration_minutes} ${escapeHtml(t('minutes'))}</td>
                <td>${renderPricingBadge(rl)}</td>
                <td>${rl.is_published ? `<span class="badge badge-status-approved">${escapeHtml(t('btn_published'))}</span>` : `<span class="badge badge-status-inactive">${escapeHtml(t('btn_hidden'))}</span>`}</td>
                <td>
                  <div style="display:flex;gap:6px;">
                    <button class="btn btn-outline btn-sm" data-edit-lesson="${rl.id}">${escapeHtml(t('btn_edit'))}</button>
                    <button class="btn btn-danger btn-sm" data-del-lesson="${rl.id}">${escapeHtml(t('btn_delete'))}</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'resources') {
    const { resources } = await api('/api/admin/resources');
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;gap:10px;flex-wrap:wrap;">
        <h2 style="margin:0">📁 ${escapeHtml(t('adm_resources_title'))}</h2>
        <button class="btn btn-primary btn-sm" id="admin-add-resource-btn">${escapeHtml(t('adm_add_resource'))}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>${escapeHtml(t('th_title'))}</th><th>${escapeHtml(t('th_course'))}</th><th>${escapeHtml(t('field_resource_type'))}</th><th>${escapeHtml(t('field_resource_access'))}</th><th>${escapeHtml(t('th_actions'))}</th></tr></thead>
          <tbody>
            ${resources.map((r) => `
              <tr>
                <td><strong>${escapeHtml(pickField(r, 'title'))}</strong><div style="font-size:.78rem;color:var(--text-muted)">${escapeHtml(pickField(r, 'description'))}</div></td>
                <td>${escapeHtml(pickField(r, 'course_title'))}${pickField(r, 'lesson_title') ? `<div style="font-size:.78rem">${escapeHtml(pickField(r, 'lesson_title'))}</div>` : ''}</td>
                <td><span class="badge">${escapeHtml(translateResourceType(r.resource_type))}</span></td>
                <td>${escapeHtml(t(r.access_mode === 'enrolled_only' ? 'resource_access_enrolled' : 'resource_access_public'))}</td>
                <td><div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button class="btn btn-outline btn-sm" data-edit-resource="${r.id}">${escapeHtml(t('btn_edit'))}</button>
                  <button class="btn btn-danger btn-sm" data-del-resource="${r.id}">${escapeHtml(t('btn_delete'))}</button>
                </div></td>
              </tr>
            `).join('') || `<tr><td colspan="5" style="text-align:center;color:var(--text-muted)">${escapeHtml(t('resources_empty'))}</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'live') {
    const { live_lessons } = await api('/api/admin/live-lessons');
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="margin:0">🎥 ${escapeHtml(t('adm_live_title'))}</h2>
        <button class="btn btn-primary btn-sm" id="admin-add-live-btn">${escapeHtml(t('adm_add_live'))}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t('th_title'))}</th>
              <th>${escapeHtml(t('th_language'))}</th>
              <th>${escapeHtml(t('th_datetime'))}</th>
              <th>${escapeHtml(t('th_seats'))}</th>
              <th>${escapeHtml(t('th_pricing'))}</th>
              <th>${escapeHtml(t('th_status'))}</th>
              <th>${escapeHtml(t('th_actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${live_lessons
              .map(
                (ll) => `
              <tr>
                <td><strong>${escapeHtml(pickField(ll, 'title'))}</strong></td>
                <td>${escapeHtml(pickField(ll, 'language_name'))}</td>
                <td>${escapeHtml(ll.scheduled_at.replace('T', ' '))} (${ll.duration_minutes}${escapeHtml(t('minutes'))})</td>
                <td>${ll.booked_seats}/${ll.max_seats}</td>
                <td>${renderPricingBadge(ll)}</td>
                <td><span class="badge badge-level">${escapeHtml(translateStatus(ll.status))}</span></td>
                <td>
                  <div style="display:flex;gap:6px;">
                    <button class="btn btn-outline btn-sm" data-edit-live="${ll.id}">${escapeHtml(t('btn_edit'))}</button>
                    <button class="btn btn-danger btn-sm" data-del-live="${ll.id}">${escapeHtml(t('btn_delete'))}</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'bookings') {
    const { bookings } = await api('/api/admin/bookings');
    content = `
      <h2 style="margin-top:0">📅 ${escapeHtml(t('adm_bookings_title'))}</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t('th_student'))}</th>
              <th>${escapeHtml(t('th_item'))}</th>
              <th>${escapeHtml(t('th_datetime'))}</th>
              <th>${escapeHtml(t('th_price'))}</th>
              <th>${escapeHtml(t('th_status'))}</th>
              <th>${escapeHtml(t('th_actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${bookings
              .map(
                (b) => `
              <tr>
                <td><strong>${escapeHtml(b.student_name)}</strong><br><small>${escapeHtml(b.student_email)}</small></td>
                <td>${escapeHtml(pickField(b, 'live_title') || pickField(b, 'course_title') || pickField(b, 'language_name') || translateBookingType(b.booking_type))}</td>
                <td>${escapeHtml((b.requested_datetime || '').replace('T', ' '))}</td>
                <td>${b.pricing_type === 'FREE' ? escapeHtml(t('badge_free')) : `${b.price_mad} ${escapeHtml(t('currency_mad'))}`}</td>
                <td><span class="badge badge-status-${b.status}">${escapeHtml(translateStatus(b.status))}</span></td>
                <td>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-success btn-sm" data-booking-status="${b.id}:approved">${escapeHtml(t('btn_approve'))}</button>
                    <button class="btn btn-danger btn-sm" data-booking-status="${b.id}:rejected">${escapeHtml(t('btn_reject'))}</button>
                    <button class="btn btn-outline btn-sm" data-booking-status="${b.id}:cancelled">${escapeHtml(t('stu_cancel'))}</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('') || `<tr><td colspan="6">${escapeHtml(t('stu_no_bookings'))}</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'tests') {
    const [{ tests }, { certificates }] = await Promise.all([
      api('/api/admin/tests'),
      api('/api/admin/certificates'),
    ]);
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="margin:0">📝 ${escapeHtml(t('adm_tests_title'))}</h2>
        <button class="btn btn-primary btn-sm" id="admin-add-test-btn">${escapeHtml(t('adm_add_test'))}</button>
      </div>
      <div class="table-wrap" style="margin-bottom:24px;">
        <table>
          <thead><tr><th>${escapeHtml(t('th_test'))}</th><th>${escapeHtml(t('th_course'))}</th><th>${escapeHtml(t('th_score'))}</th><th>#</th><th>${escapeHtml(t('th_actions'))}</th></tr></thead>
          <tbody>
            ${tests
              .map(
                (tst) => `
              <tr>
                <td><strong>${escapeHtml(pickField(tst, 'title'))}</strong></td>
                <td>${escapeHtml(pickField(tst, 'course_title'))}</td>
                <td>${tst.passing_score}%</td>
                <td>${tst.questions.length}</td>
                <td><button class="btn btn-danger btn-sm" data-del-test="${tst.id}">${escapeHtml(t('btn_delete'))}</button></td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <h3>${escapeHtml(t('adm_tab_tests'))} (${certificates.length})</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th>${escapeHtml(t('th_code'))}</th><th>${escapeHtml(t('th_student'))}</th><th>${escapeHtml(t('th_course'))}</th><th>${escapeHtml(t('th_date'))}</th></tr></thead>
          <tbody>
            ${certificates
              .map(
                (c) => `<tr><td><strong>${escapeHtml(c.certificate_code)}</strong></td><td>${escapeHtml(c.student_name)}</td><td>${escapeHtml(pickField(c, 'course_title'))}</td><td>${escapeHtml(c.issued_at.slice(0, 10))}</td></tr>`
              )
              .join('') || '<tr><td colspan="4">—</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'payments') {
    const { payments } = await api('/api/admin/payments');
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="margin:0">💳 ${escapeHtml(t('adm_payments_title'))}</h2>
        <button class="btn btn-primary btn-sm" id="admin-add-payment-btn">${escapeHtml(t('adm_add_payment'))}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>${escapeHtml(t('th_student'))}</th><th>${escapeHtml(t('th_item'))}</th><th>${escapeHtml(t('th_amount'))}</th><th>${escapeHtml(t('th_provider'))}</th><th>${escapeHtml(t('th_ref'))}</th><th>${escapeHtml(t('th_status'))}</th></tr></thead>
          <tbody>
            ${payments
              .map(
                (p) => `<tr><td>${escapeHtml(p.student_name)}</td><td>${escapeHtml(translateBookingType(p.item_type))} #${p.item_id}</td><td><strong>${p.amount_mad} ${escapeHtml(t('currency_mad'))}</strong></td><td>${escapeHtml(p.provider)}</td><td>${escapeHtml(p.transaction_ref || '-')}</td><td><span class="badge badge-status-${p.status}">${escapeHtml(translateStatus(p.status))}</span></td></tr>`
              )
              .join('') || '<tr><td colspan="6">—</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'settings') {
    const { settings } = await api('/api/admin/settings');
    content = `
      <h2 style="margin-top:0">⚙️ ${escapeHtml(t('adm_settings_title'))}</h2>
      <form id="admin-settings-form" class="card" style="max-width:860px;">
        <div class="grid-2">
          <div class="form-group">
            <label>${escapeHtml(t('field_website_name'))}</label>
            <input name="site_name" class="form-control" value="${escapeHtml(settings.site_name || '')}" required />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t('field_logo_url'))}</label>
            <input name="logo_url" id="set-logo-url" class="form-control" value="${escapeHtml(settings.logo_url || '')}" />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t('field_hero_image_url'))}</label>
            <input name="hero_image_url" id="set-hero-url" class="form-control" value="${escapeHtml(settings.hero_image_url || '')}" />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t('field_upload_image'))}</label>
            <input type="file" id="settings-img-upload" accept="image/*" class="form-control" />
          </div>
        </div>

        <hr style="border:0;border-top:1px solid var(--border);margin:14px 0;">
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_welcome_en'))}</label><input name="welcome_message_en" class="form-control" value="${escapeHtml(settings.welcome_message_en || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_welcome_fr'))}</label><input name="welcome_message_fr" class="form-control" value="${escapeHtml(settings.welcome_message_fr || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_welcome_ar'))}</label><input name="welcome_message_ar" class="form-control" value="${escapeHtml(settings.welcome_message_ar || '')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_hero_title_en'))}</label><input name="hero_title_en" class="form-control" value="${escapeHtml(settings.hero_title_en || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_hero_title_fr'))}</label><input name="hero_title_fr" class="form-control" value="${escapeHtml(settings.hero_title_fr || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_hero_title_ar'))}</label><input name="hero_title_ar" class="form-control" value="${escapeHtml(settings.hero_title_ar || '')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_hero_subtitle_en'))}</label><textarea name="hero_subtitle_en" class="form-control" rows="2">${escapeHtml(settings.hero_subtitle_en || '')}</textarea></div>
          <div class="form-group"><label>${escapeHtml(t('field_hero_subtitle_fr'))}</label><textarea name="hero_subtitle_fr" class="form-control" rows="2">${escapeHtml(settings.hero_subtitle_fr || '')}</textarea></div>
          <div class="form-group"><label>${escapeHtml(t('field_hero_subtitle_ar'))}</label><textarea name="hero_subtitle_ar" class="form-control" rows="2">${escapeHtml(settings.hero_subtitle_ar || '')}</textarea></div>
        </div>

        <hr style="border:0;border-top:1px solid var(--border);margin:14px 0;">
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('field_contact_email'))}</label><input name="contact_email" class="form-control" value="${escapeHtml(settings.contact_email || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_whatsapp'))}</label><input name="whatsapp_number" class="form-control" value="${escapeHtml(settings.whatsapp_number || '')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_address_en'))}</label><input name="contact_address_en" class="form-control" value="${escapeHtml(settings.contact_address_en || settings.contact_address || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_address_fr'))}</label><input name="contact_address_fr" class="form-control" value="${escapeHtml(settings.contact_address_fr || settings.contact_address || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_address_ar'))}</label><input name="contact_address_ar" class="form-control" value="${escapeHtml(settings.contact_address_ar || settings.contact_address || '')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_facebook_url'))}</label><input name="facebook_url" class="form-control" value="${escapeHtml(settings.facebook_url || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_instagram_url'))}</label><input name="instagram_url" class="form-control" value="${escapeHtml(settings.instagram_url || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_youtube_url'))}</label><input name="youtube_url" class="form-control" value="${escapeHtml(settings.youtube_url || '')}" /></div>
        </div>

        <hr style="border:0;border-top:1px solid var(--border);margin:14px 0;">
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_footer_en'))}</label><input name="footer_text_en" class="form-control" value="${escapeHtml(settings.footer_text_en || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_footer_fr'))}</label><input name="footer_text_fr" class="form-control" value="${escapeHtml(settings.footer_text_fr || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_footer_ar'))}</label><input name="footer_text_ar" class="form-control" value="${escapeHtml(settings.footer_text_ar || '')}" /></div>
        </div>
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('field_payment_provider'))}</label><input name="payment_provider" class="form-control" value="${escapeHtml(settings.payment_provider || '')}" /></div>
          <div class="form-group">
            <label>${escapeHtml(t('field_payment_mode'))}</label>
            <select name="payment_mode" class="form-control">
              <option value="not_configured" ${settings.payment_mode !== 'configured' ? 'selected' : ''}>${escapeHtml(t('payment_not_configured'))}</option>
              <option value="configured" ${settings.payment_mode === 'configured' ? 'selected' : ''}>${escapeHtml(t('payment_configured'))}</option>
            </select>
          </div>
        </div>

        <button type="submit" class="btn btn-primary">💾 ${escapeHtml(t('adm_save_sync'))}</button>
      </form>
    `;
  }

  return `
    <div class="dash-layout">
      <aside class="dash-sidebar">
        <div style="padding:8px 12px 14px;border-bottom:1px solid rgba(255,255,255,0.14);margin-bottom:8px;">
          <div style="font-size:0.78rem;color:#fde047;font-weight:700;">${escapeHtml(t('adm_title'))}</div>
          <div style="font-weight:800;font-size:1.05rem;">${escapeHtml(t('adm_subtitle'))}</div>
        </div>
        <button class="dash-nav-btn ${activeTab === 'overview' ? 'active' : ''}" data-admin-tab="overview">📊 ${escapeHtml(t('adm_tab_overview'))}</button>
        <button class="dash-nav-btn ${activeTab === 'students' ? 'active' : ''}" data-admin-tab="students">👥 ${escapeHtml(t('adm_tab_students'))}</button>
        <button class="dash-nav-btn ${activeTab === 'languages' ? 'active' : ''}" data-admin-tab="languages">🌍 ${escapeHtml(t('adm_tab_languages'))}</button>
        <button class="dash-nav-btn ${activeTab === 'courses' ? 'active' : ''}" data-admin-tab="courses">📚 ${escapeHtml(t('adm_tab_courses'))}</button>
        <button class="dash-nav-btn ${activeTab === 'recorded' ? 'active' : ''}" data-admin-tab="recorded">🎬 ${escapeHtml(t('adm_tab_recorded'))}</button>
        <button class="dash-nav-btn ${activeTab === 'resources' ? 'active' : ''}" data-admin-tab="resources">📁 ${escapeHtml(t('adm_resources_title'))}</button>
        <button class="dash-nav-btn ${activeTab === 'live' ? 'active' : ''}" data-admin-tab="live">🎥 ${escapeHtml(t('adm_tab_live'))}</button>
        <button class="dash-nav-btn ${activeTab === 'bookings' ? 'active' : ''}" data-admin-tab="bookings">📅 ${escapeHtml(t('adm_tab_bookings'))}</button>
        <button class="dash-nav-btn ${activeTab === 'tests' ? 'active' : ''}" data-admin-tab="tests">📝 ${escapeHtml(t('adm_tab_tests'))}</button>
        <button class="dash-nav-btn ${activeTab === 'payments' ? 'active' : ''}" data-admin-tab="payments">💳 ${escapeHtml(t('adm_tab_payments'))}</button>
        <button class="dash-nav-btn ${activeTab === 'settings' ? 'active' : ''}" data-admin-tab="settings">⚙️ ${escapeHtml(t('adm_tab_settings'))}</button>
        <button class="dash-nav-btn" id="admin-view-site-btn">🌐 ${escapeHtml(t('adm_view_site'))}</button>
      </aside>
      <main class="dash-main">${content}</main>
    </div>
  `;
}

export function bindAdminEvents({ onTabChange, onRefresh, onNavigate }) {
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.onclick = () => onTabChange(btn.getAttribute('data-admin-tab'));
  });
  document.getElementById('admin-view-site-btn')?.addEventListener('click', () => onNavigate('/'));

  document.getElementById('admin-student-search')?.addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    document.querySelectorAll('[data-student-row]').forEach((tr) => {
      tr.style.display = tr.getAttribute('data-student-row').includes(q) ? '' : 'none';
    });
  });

  document.getElementById('admin-add-student-btn')?.addEventListener('click', () => {
    openModal(
      t('adm_add_student'),
      `<form id="adm-stu-form">
        <div class="form-group"><label>${escapeHtml(t('fullname_label'))}</label><input name="full_name" class="form-control" required /></div>
        <div class="form-group"><label>${escapeHtml(t('email_label'))}</label><input name="email" type="email" class="form-control" required /></div>
        <div class="form-group"><label>${escapeHtml(t('phone_label'))}</label><input name="phone" class="form-control" /></div>
        <div class="form-group"><label>${escapeHtml(t('password_label'))}</label><input name="password" type="password" class="form-control" required minlength="6" /></div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_save'))}</button>
      </form>`
    );
    document.getElementById('adm-stu-form').onsubmit = async (e) => {
      e.preventDefault();
      await api('/api/admin/students', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      closeModal();
      showToast(t('toast_saved_synced'), 'success');
      onRefresh();
    };
  });

  document.querySelectorAll('[data-edit-student]').forEach((btn) => {
    btn.onclick = async () => {
      const id = Number(btn.getAttribute('data-edit-student'));
      const { student } = await api(`/api/admin/students/${id}/details`);
      openModal(
        t('btn_edit'),
        `<form id="adm-edit-stu-form">
          <div class="form-group"><label>${escapeHtml(t('fullname_label'))}</label><input name="full_name" class="form-control" value="${escapeHtml(student.full_name)}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('email_label'))}</label><input name="email" class="form-control" value="${escapeHtml(student.email)}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('phone_label'))}</label><input name="phone" class="form-control" value="${escapeHtml(student.phone || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('th_status'))}</label>
            <select name="status" class="form-control">
              <option value="active" ${student.status === 'active' ? 'selected' : ''}>${escapeHtml(t('status_active'))}</option>
              <option value="inactive" ${student.status === 'inactive' ? 'selected' : ''}>${escapeHtml(t('status_inactive'))}</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_save'))}</button>
        </form>`
      );
      document.getElementById('adm-edit-stu-form').onsubmit = async (e) => {
        e.preventDefault();
        await api(`/api/admin/students/${id}`, { method: 'PUT', body: Object.fromEntries(new FormData(e.target).entries()) });
        closeModal();
        showToast(t('toast_saved_synced'), 'success');
        onRefresh();
      };
    };
  });

  document.querySelectorAll('[data-view-student]').forEach((btn) => {
    btn.onclick = async () => {
      const id = Number(btn.getAttribute('data-view-student'));
      const { student, enrollments, bookings } = await api(`/api/admin/students/${id}/details`);
      openModal(
        student.full_name,
        `
          <p><strong>${escapeHtml(t('th_email'))}:</strong> ${escapeHtml(student.email)} | <strong>${escapeHtml(t('th_phone'))}:</strong> ${escapeHtml(student.phone || '-')}</p>
          <h4>${escapeHtml(t('th_enrollments'))} (${enrollments.length})</h4>
          <ul>${enrollments.map((e) => `<li>${escapeHtml(pickField(e, 'title'))} — ${e.completed_lessons}/${e.total_lessons}</li>`).join('') || '<li>—</li>'}</ul>
          <h4>${escapeHtml(t('th_bookings'))} (${bookings.length})</h4>
          <ul>${bookings.map((b) => `<li>${escapeHtml(pickField(b, 'live_title') || pickField(b, 'course_title') || pickField(b, 'language_name') || translateBookingType(b.booking_type))} (${escapeHtml(translateStatus(b.status))})</li>`).join('') || '<li>—</li>'}</ul>
        `,
        { large: true }
      );
    };
  });

  document.querySelectorAll('[data-del-student]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/admin/students/${Number(btn.getAttribute('data-del-student'))}`, { method: 'DELETE' });
      showToast(t('toast_saved_synced'), 'info');
      onRefresh();
    };
  });

  const openLangForm = (lang = null) => {
    openModal(
      lang ? t('btn_edit') : t('adm_add_lang'),
      `<form id="adm-lang-form">
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('th_code'))}</label><input name="code" class="form-control" value="${escapeHtml(lang?.code || '')}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('th_flag'))}</label><input name="flag" class="form-control" value="${escapeHtml(lang?.flag || '🌐')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_name_en'))}</label><input name="name_en" class="form-control" value="${escapeHtml(lang?.name_en || '')}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('field_name_fr'))}</label><input name="name_fr" class="form-control" value="${escapeHtml(lang?.name_fr || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_name_ar'))}</label><input name="name_ar" class="form-control" value="${escapeHtml(lang?.name_ar || '')}" /></div>
        </div>
        <div class="form-group"><label>${escapeHtml(t('field_description_en'))}</label><textarea name="description_en" class="form-control" rows="2">${escapeHtml(lang?.description_en || '')}</textarea></div>
        <div class="form-group"><label>${escapeHtml(t('field_description_fr'))}</label><textarea name="description_fr" class="form-control" rows="2">${escapeHtml(lang?.description_fr || '')}</textarea></div>
        <div class="form-group"><label>${escapeHtml(t('field_description_ar'))}</label><textarea name="description_ar" class="form-control" rows="2">${escapeHtml(lang?.description_ar || '')}</textarea></div>
        <div class="form-group">
          <label><input type="checkbox" name="is_published" ${lang ? (lang.is_published ? 'checked' : '') : 'checked'} /> ${escapeHtml(t('btn_published'))}</label>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_save'))}</button>
      </form>`
    );
    document.getElementById('adm-lang-form').onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target).entries());
      body.is_published = e.target.is_published.checked ? 1 : 0;
      await api(lang ? `/api/admin/languages/${lang.id}` : '/api/admin/languages', {
        method: lang ? 'PUT' : 'POST',
        body,
      });
      closeModal();
      showToast(t('toast_saved_synced'), 'success');
      onRefresh();
    };
  };

  document.getElementById('admin-add-lang-btn')?.addEventListener('click', () => openLangForm());
  document.querySelectorAll('[data-edit-lang]').forEach((btn) => {
    btn.onclick = async () => {
      const { languages } = await api('/api/admin/languages');
      const l = languages.find((x) => x.id === Number(btn.getAttribute('data-edit-lang')));
      if (l) openLangForm(l);
    };
  });
  document.querySelectorAll('[data-del-lang]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/admin/languages/${Number(btn.getAttribute('data-del-lang'))}`, { method: 'DELETE' });
      showToast(t('toast_saved_synced'), 'info');
      onRefresh();
    };
  });

  const openCourseForm = async (course = null) => {
    const { languages } = await api('/api/admin/languages');
    openModal(
      course ? t('btn_edit') : t('adm_add_course'),
      `<form id="adm-course-form">
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('th_language'))}</label>
            <select name="language_id" class="form-control">
              ${languages.map((l) => `<option value="${l.id}" ${course?.language_id === l.id ? 'selected' : ''}>${escapeHtml(pickField(l, 'name'))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>${escapeHtml(t('th_level'))}</label>
            <select name="level" class="form-control">
              ${['Beginner', 'Intermediate', 'Advanced', 'A1', 'A2', 'B1', 'B2', 'C1'].map((lv) => `<option value="${lv}" ${course?.level === lv ? 'selected' : ''}>${escapeHtml(translateLevel(lv))}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_title_en'))}</label><input name="title_en" class="form-control" value="${escapeHtml(course?.title_en || '')}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_fr'))}</label><input name="title_fr" class="form-control" value="${escapeHtml(course?.title_fr || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_ar'))}</label><input name="title_ar" class="form-control" value="${escapeHtml(course?.title_ar || '')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_description_en'))}</label><textarea name="description_en" class="form-control" rows="2">${escapeHtml(course?.description_en || '')}</textarea></div>
          <div class="form-group"><label>${escapeHtml(t('field_description_fr'))}</label><textarea name="description_fr" class="form-control" rows="2">${escapeHtml(course?.description_fr || '')}</textarea></div>
          <div class="form-group"><label>${escapeHtml(t('field_description_ar'))}</label><textarea name="description_ar" class="form-control" rows="2">${escapeHtml(course?.description_ar || '')}</textarea></div>
        </div>
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('th_pricing'))}</label>
            <select name="pricing_type" class="form-control">
              <option value="FREE" ${course?.pricing_type === 'FREE' ? 'selected' : ''}>${escapeHtml(t('badge_free'))}</option>
              <option value="PAID" ${course?.pricing_type === 'PAID' ? 'selected' : ''}>${escapeHtml(t('badge_paid'))} (MAD)</option>
            </select>
          </div>
          <div class="form-group"><label>${escapeHtml(t('th_price'))} (MAD)</label><input name="price_mad" type="number" min="0" class="form-control" value="${course?.price_mad ?? 0}" /></div>
        </div>
        <div class="form-group">
          <label><input type="checkbox" name="is_published" ${course ? (course.is_published ? 'checked' : '') : 'checked'} /> ${escapeHtml(t('btn_published'))}</label>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_save'))}</button>
      </form>`,
      { large: true }
    );
    document.getElementById('adm-course-form').onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target).entries());
      body.is_published = e.target.is_published.checked ? 1 : 0;
      await api(course ? `/api/admin/courses/${course.id}` : '/api/admin/courses', {
        method: course ? 'PUT' : 'POST',
        body,
      });
      closeModal();
      showToast(t('toast_saved_synced'), 'success');
      onRefresh();
    };
  };

  document.getElementById('admin-add-course-btn')?.addEventListener('click', () => openCourseForm());
  document.querySelectorAll('[data-edit-course]').forEach((btn) => {
    btn.onclick = async () => {
      const { courses } = await api('/api/admin/courses');
      const c = courses.find((x) => x.id === Number(btn.getAttribute('data-edit-course')));
      if (c) openCourseForm(c);
    };
  });
  document.querySelectorAll('[data-toggle-course-price]').forEach((btn) => {
    btn.onclick = async () => {
      const id = Number(btn.getAttribute('data-toggle-course-price'));
      const { courses } = await api('/api/admin/courses');
      const c = courses.find((x) => x.id === id);
      if (!c) return;
      const nextType = c.pricing_type === 'FREE' ? 'PAID' : 'FREE';
      const nextPrice = nextType === 'PAID' ? (c.price_mad > 0 ? c.price_mad : 150) : 0;
      await api(`/api/admin/courses/${id}`, {
        method: 'PUT',
        body: { pricing_type: nextType, price_mad: nextPrice },
      });
      showToast(t('toast_saved_synced'), 'success');
      onRefresh();
    };
  });
  document.querySelectorAll('[data-del-course]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/admin/courses/${Number(btn.getAttribute('data-del-course'))}`, { method: 'DELETE' });
      showToast(t('toast_saved_synced'), 'info');
      onRefresh();
    };
  });

  const openLessonForm = async (lesson = null) => {
    const { courses } = await api('/api/admin/courses');
    openModal(
      lesson ? t('btn_edit') : t('adm_add_recorded'),
      `<form id="adm-lesson-form">
        <div class="form-group"><label>${escapeHtml(t('th_course'))}</label>
          <select name="course_id" class="form-control">
            ${courses.map((c) => `<option value="${c.id}" ${lesson?.course_id === c.id ? 'selected' : ''}>${escapeHtml(pickField(c, 'title'))}</option>`).join('')}
          </select>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_title_en'))}</label><input name="title_en" class="form-control" value="${escapeHtml(lesson?.title_en || '')}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_fr'))}</label><input name="title_fr" class="form-control" value="${escapeHtml(lesson?.title_fr || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_ar'))}</label><input name="title_ar" class="form-control" value="${escapeHtml(lesson?.title_ar || '')}" /></div>
        </div>
        <div class="form-group"><label>${escapeHtml(t('field_description_en'))}</label><textarea name="description_en" class="form-control" rows="2">${escapeHtml(lesson?.description_en || '')}</textarea></div>
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('field_resource_url'))}</label><input name="video_url" id="adm-video-url" class="form-control" value="${escapeHtml(lesson?.video_url || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_upload_video'))}</label><input type="file" id="adm-video-file" accept="video/*" class="form-control" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('th_duration'))}</label><input name="duration_minutes" type="number" min="1" class="form-control" value="${lesson?.duration_minutes ?? 15}" /></div>
          <div class="form-group"><label>${escapeHtml(t('th_pricing'))}</label>
            <select name="pricing_type" class="form-control">
              <option value="FREE" ${lesson?.pricing_type === 'FREE' ? 'selected' : ''}>${escapeHtml(t('badge_free'))}</option>
              <option value="PAID" ${lesson?.pricing_type === 'PAID' ? 'selected' : ''}>${escapeHtml(t('badge_paid'))} (MAD)</option>
            </select>
          </div>
          <div class="form-group"><label>${escapeHtml(t('th_price'))} (MAD)</label><input name="price_mad" type="number" min="0" class="form-control" value="${lesson?.price_mad ?? 0}" /></div>
        </div>
        <div class="form-group">
          <label><input type="checkbox" name="is_published" ${lesson ? (lesson.is_published ? 'checked' : '') : 'checked'} /> ${escapeHtml(t('btn_published'))}</label>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_save'))}</button>
      </form>`,
      { large: true }
    );
    document.getElementById('adm-video-file').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const fd = new FormData();
      fd.append('file', file);
      e.target.disabled = true;
      try {
        const res = await api('/api/admin/upload', { method: 'POST', body: fd });
        document.getElementById('adm-video-url').value = res.url;
        showToast(t('toast_saved_synced'), 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        e.target.disabled = false;
      }
    };
    document.getElementById('adm-lesson-form').onsubmit = async (e) => {
      e.preventDefault();
      const submit = e.submitter || e.target.querySelector('button[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      submit.textContent = t('saving');
      try {
        const body = Object.fromEntries(new FormData(e.target).entries());
        body.is_published = e.target.is_published.checked ? 1 : 0;
        await api(lesson ? `/api/admin/recorded-lessons/${lesson.id}` : '/api/admin/recorded-lessons', {
          method: lesson ? 'PUT' : 'POST',
          body,
        });
        closeModal();
        showToast(t('toast_saved_synced'), 'success');
        onRefresh();
      } catch (err) {
        showToast(err.message, 'error');
        submit.disabled = false;
        submit.textContent = t('btn_save');
      }
    };
  };

  document.getElementById('admin-add-lesson-btn')?.addEventListener('click', () => openLessonForm());
  document.querySelectorAll('[data-edit-lesson]').forEach((btn) => {
    btn.onclick = async () => {
      const { recorded_lessons } = await api('/api/admin/recorded-lessons');
      const rl = recorded_lessons.find((x) => x.id === Number(btn.getAttribute('data-edit-lesson')));
      if (rl) openLessonForm(rl);
    };
  });
  document.querySelectorAll('[data-del-lesson]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/admin/recorded-lessons/${Number(btn.getAttribute('data-del-lesson'))}`, { method: 'DELETE' });
      showToast(t('toast_saved_synced'), 'info');
      onRefresh();
    };
  });

  const openResourceForm = async (resource = null) => {
    const [{ courses }, { recorded_lessons }] = await Promise.all([
      api('/api/admin/courses'),
      api('/api/admin/recorded-lessons'),
    ]);
    openModal(
      resource ? t('resource_edit_title') : t('resource_add_title'),
      `<form id="adm-resource-form">
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('resource_course_label'))}</label>
            <select name="course_id" id="adm-resource-course" class="form-control" required>
              ${courses.map((c) => `<option value="${c.id}" ${resource?.course_id === c.id ? 'selected' : ''}>${escapeHtml(pickField(c, 'title'))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>${escapeHtml(t('resource_lesson_label'))}</label>
            <select name="lesson_id" id="adm-resource-lesson" class="form-control">
              <option value="">${escapeHtml(t('resource_no_lesson'))}</option>
              ${recorded_lessons.map((l) => `<option value="${l.id}" ${resource?.lesson_id === l.id ? 'selected' : ''}>${escapeHtml(pickField(l, 'title'))}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_title_en'))}</label><input name="title_en" class="form-control" value="${escapeHtml(resource?.title_en || '')}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_fr'))}</label><input name="title_fr" class="form-control" value="${escapeHtml(resource?.title_fr || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_ar'))}</label><input name="title_ar" class="form-control" value="${escapeHtml(resource?.title_ar || '')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_description_en'))}</label><textarea name="description_en" class="form-control" rows="2">${escapeHtml(resource?.description_en || '')}</textarea></div>
          <div class="form-group"><label>${escapeHtml(t('field_description_fr'))}</label><textarea name="description_fr" class="form-control" rows="2">${escapeHtml(resource?.description_fr || '')}</textarea></div>
          <div class="form-group"><label>${escapeHtml(t('field_description_ar'))}</label><textarea name="description_ar" class="form-control" rows="2">${escapeHtml(resource?.description_ar || '')}</textarea></div>
        </div>
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('field_resource_type'))}</label>
            <select name="resource_type" class="form-control">
              ${['link','image','file','video'].map((type) => `<option value="${type}" ${resource?.resource_type === type ? 'selected' : ''}>${escapeHtml(translateResourceType(type))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>${escapeHtml(t('field_resource_access'))}</label>
            <select name="access_mode" class="form-control">
              <option value="public_or_enrolled" ${resource?.access_mode !== 'enrolled_only' ? 'selected' : ''}>${escapeHtml(t('resource_access_public'))}</option>
              <option value="enrolled_only" ${resource?.access_mode === 'enrolled_only' ? 'selected' : ''}>${escapeHtml(t('resource_access_enrolled'))}</option>
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('field_resource_url'))}</label><input name="url" id="adm-resource-url" class="form-control" value="${escapeHtml(resource?.url || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_resource_upload'))}</label><input type="file" id="adm-resource-file" class="form-control" accept="image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip" /></div>
        </div>
        <div class="grid-2">
          <label><input type="checkbox" name="is_downloadable" ${resource ? (resource.is_downloadable ? 'checked' : '') : 'checked'} /> ${escapeHtml(t('field_allow_download'))}</label>
          <label><input type="checkbox" name="is_published" ${resource ? (resource.is_published ? 'checked' : '') : 'checked'} /> ${escapeHtml(t('field_published'))}</label>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;margin-top:12px">${escapeHtml(t('btn_save'))}</button>
      </form>`,
      { large: true }
    );

    document.getElementById('adm-resource-file').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const submit = document.querySelector('#adm-resource-form button[type="submit"]');
      if (submit) { submit.disabled = true; submit.textContent = t('uploading'); }
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await api('/api/admin/upload', { method: 'POST', body: fd });
        document.getElementById('adm-resource-url').value = res.url;
        const typeSelect = document.querySelector('#adm-resource-form [name="resource_type"]');
        typeSelect.value = file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'image' : 'file';
        showToast(t('toast_file_uploaded'), 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        if (submit) { submit.disabled = false; submit.textContent = t('btn_save'); }
      }
    };

    document.getElementById('adm-resource-form').onsubmit = async (e) => {
      e.preventDefault();
      const submit = e.submitter || e.target.querySelector('button[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      submit.textContent = t('saving');
      try {
        const body = Object.fromEntries(new FormData(e.target).entries());
        body.lesson_id = body.lesson_id ? Number(body.lesson_id) : null;
        body.course_id = Number(body.course_id);
        body.is_downloadable = e.target.is_downloadable.checked;
        body.is_published = e.target.is_published.checked;
        await api(resource ? `/api/admin/resources/${resource.id}` : '/api/admin/resources', {
          method: resource ? 'PUT' : 'POST',
          body,
        });
        closeModal();
        showToast(t('toast_saved_synced'), 'success');
        onRefresh();
      } catch (err) {
        showToast(err.message, 'error');
        submit.disabled = false;
        submit.textContent = t('btn_save');
      }
    };
  };

  document.getElementById('admin-add-resource-btn')?.addEventListener('click', () => openResourceForm());
  document.querySelectorAll('[data-edit-resource]').forEach((btn) => {
    btn.onclick = async () => {
      const { resources } = await api('/api/admin/resources');
      const resource = resources.find((r) => r.id === Number(btn.getAttribute('data-edit-resource')));
      if (resource) openResourceForm(resource);
    };
  });
  document.querySelectorAll('[data-del-resource]').forEach((btn) => {
    btn.onclick = async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        await api(`/api/admin/resources/${Number(btn.getAttribute('data-del-resource'))}`, { method: 'DELETE' });
        showToast(t('toast_saved_synced'), 'info');
        onRefresh();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    };
  });

  const openLiveForm = async (live = null) => {
    const { languages } = await api('/api/admin/languages');
    openModal(
      live ? t('btn_edit') : t('adm_add_live'),
      `<form id="adm-live-form">
        <div class="grid-2">
          <div class="form-group"><label>${escapeHtml(t('th_language'))}</label>
            <select name="language_id" class="form-control">
              ${languages.map((l) => `<option value="${l.id}" ${live?.language_id === l.id ? 'selected' : ''}>${escapeHtml(pickField(l, 'name'))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>${escapeHtml(t('instructor'))}</label><input name="instructor_name" class="form-control" value="${escapeHtml(live?.instructor_name || 'Prof. Sofia')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_title_en'))}</label><input name="title_en" class="form-control" value="${escapeHtml(live?.title_en || '')}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_fr'))}</label><input name="title_fr" class="form-control" value="${escapeHtml(live?.title_fr || '')}" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_ar'))}</label><input name="title_ar" class="form-control" value="${escapeHtml(live?.title_ar || '')}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('th_datetime'))}</label><input name="scheduled_at" type="datetime-local" class="form-control" value="${escapeHtml(live?.scheduled_at || '')}" required /></div>
          <div class="form-group"><label>${escapeHtml(t('th_duration'))}</label><input name="duration_minutes" type="number" class="form-control" value="${live?.duration_minutes ?? 60}" /></div>
          <div class="form-group"><label>${escapeHtml(t('th_seats'))}</label><input name="max_seats" type="number" class="form-control" value="${live?.max_seats ?? 20}" /></div>
        </div>
        <div class="form-group"><label>${escapeHtml(t('meeting_link'))}</label><input name="meeting_url" class="form-control" value="${escapeHtml(live?.meeting_url || '')}" /></div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('th_pricing'))}</label>
            <select name="pricing_type" class="form-control">
              <option value="FREE" ${live?.pricing_type === 'FREE' ? 'selected' : ''}>${escapeHtml(t('badge_free'))}</option>
              <option value="PAID" ${live?.pricing_type === 'PAID' ? 'selected' : ''}>${escapeHtml(t('badge_paid'))} (MAD)</option>
            </select>
          </div>
          <div class="form-group"><label>${escapeHtml(t('th_price'))} (MAD)</label><input name="price_mad" type="number" min="0" class="form-control" value="${live?.price_mad ?? 0}" /></div>
          <div class="form-group"><label>${escapeHtml(t('th_status'))}</label>
            <select name="status" class="form-control">
              ${['scheduled', 'rescheduled', 'completed', 'cancelled'].map((st) => `<option value="${st}" ${live?.status === st ? 'selected' : ''}>${escapeHtml(translateStatus(st))}</option>`).join('')}
            </select>
          </div>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_save'))}</button>
      </form>`,
      { large: true }
    );
    document.getElementById('adm-live-form').onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target).entries());
      await api(live ? `/api/admin/live-lessons/${live.id}` : '/api/admin/live-lessons', {
        method: live ? 'PUT' : 'POST',
        body,
      });
      closeModal();
      showToast(t('toast_saved_synced'), 'success');
      onRefresh();
    };
  };

  document.getElementById('admin-add-live-btn')?.addEventListener('click', () => openLiveForm());
  document.querySelectorAll('[data-edit-live]').forEach((btn) => {
    btn.onclick = async () => {
      const { live_lessons } = await api('/api/admin/live-lessons');
      const ll = live_lessons.find((x) => x.id === Number(btn.getAttribute('data-edit-live')));
      if (ll) openLiveForm(ll);
    };
  });
  document.querySelectorAll('[data-del-live]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/admin/live-lessons/${Number(btn.getAttribute('data-del-live'))}`, { method: 'DELETE' });
      showToast(t('toast_saved_synced'), 'info');
      onRefresh();
    };
  });

  document.querySelectorAll('[data-booking-status]').forEach((btn) => {
    btn.onclick = async () => {
      const [id, status] = btn.getAttribute('data-booking-status').split(':');
      await api(`/api/admin/bookings/${Number(id)}`, { method: 'PUT', body: { status } });
      showToast(t('toast_saved_synced'), 'success');
      onRefresh();
    };
  });

  document.getElementById('admin-add-test-btn')?.addEventListener('click', async () => {
    const { courses } = await api('/api/admin/courses');
    openModal(
      t('adm_add_test'),
      `<form id="adm-test-form">
        <div class="form-group"><label>${escapeHtml(t('th_course'))}</label>
          <select name="course_id" class="form-control">
            ${courses.map((c) => `<option value="${c.id}">${escapeHtml(pickField(c, 'title'))}</option>`).join('')}
          </select>
        </div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_title_en'))}</label><input name="title_en" class="form-control" required /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_fr'))}</label><input name="title_fr" class="form-control" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_title_ar'))}</label><input name="title_ar" class="form-control" /></div>
        </div>
        <div class="form-group"><label>${escapeHtml(t('passing_score'))}</label><input name="passing_score" type="number" value="70" class="form-control" required /></div>
        <div class="grid-3">
          <div class="form-group"><label>${escapeHtml(t('field_question_en'))}</label><input name="q1_en" class="form-control" required /></div>
          <div class="form-group"><label>${escapeHtml(t('field_question_fr'))}</label><input name="q1_fr" class="form-control" /></div>
          <div class="form-group"><label>${escapeHtml(t('field_question_ar'))}</label><input name="q1_ar" class="form-control" /></div>
        </div>
        <div class="form-group"><label>${escapeHtml(t('options_comma_separated'))}</label><input name="q1_opts" class="form-control" required /></div>
        <div class="form-group"><label>${escapeHtml(t('correct_index'))}</label><input name="q1_ans" type="number" min="0" value="0" class="form-control" required /></div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_save'))}</button>
      </form>`
    );
    document.getElementById('adm-test-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api('/api/admin/tests', {
        method: 'POST',
        body: {
          course_id: Number(fd.get('course_id')),
          title_en: fd.get('title_en'),
          title_fr: fd.get('title_fr'),
          title_ar: fd.get('title_ar'),
          passing_score: Number(fd.get('passing_score')),
          questions: [
            {
              question_en: fd.get('q1_en'),
              question_fr: fd.get('q1_fr'),
              question_ar: fd.get('q1_ar'),
              options: String(fd.get('q1_opts')).split(',').map((s) => s.trim()),
              correct_index: Number(fd.get('q1_ans')),
            },
          ],
        },
      });
      closeModal();
      showToast(t('toast_saved_synced'), 'success');
      onRefresh();
    };
  });

  document.querySelectorAll('[data-del-test]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/admin/tests/${Number(btn.getAttribute('data-del-test'))}`, { method: 'DELETE' });
      showToast(t('toast_saved_synced'), 'info');
      onRefresh();
    };
  });

  document.getElementById('admin-add-payment-btn')?.addEventListener('click', async () => {
    const [{ students }, { courses }] = await Promise.all([
      api('/api/admin/students'),
      api('/api/admin/courses'),
    ]);
    openModal(
      t('adm_add_payment'),
      `<form id="adm-pay-form">
        <div class="form-group"><label>${escapeHtml(t('th_student'))}</label>
          <select name="student_id" class="form-control">
            ${students.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)} (${escapeHtml(s.email)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group"><label>${escapeHtml(t('th_type'))}</label>
          <select name="item_type" class="form-control">
            <option value="course">${escapeHtml(t('type_course'))}</option>
            <option value="recorded_lesson">${escapeHtml(t('type_recorded_lesson'))}</option>
            <option value="live_lesson">${escapeHtml(t('type_live_lesson'))}</option>
          </select>
        </div>
        <div class="form-group"><label>${escapeHtml(t('item_id'))}</label>
          <input name="item_id" type="number" class="form-control" value="${courses[0]?.id || 1}" required />
        </div>
        <div class="form-group"><label>${escapeHtml(t('th_amount'))} (MAD)</label><input name="amount_mad" type="number" class="form-control" required /></div>
        <div class="form-group"><label>${escapeHtml(t('th_ref'))}</label><input name="transaction_ref" class="form-control" /></div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_save'))}</button>
      </form>`
    );
    document.getElementById('adm-pay-form').onsubmit = async (e) => {
      e.preventDefault();
      await api('/api/admin/payments', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      closeModal();
      showToast(t('toast_saved_synced'), 'success');
      onRefresh();
    };
  });

  document.getElementById('settings-img-upload')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    const res = await api('/api/admin/upload', { method: 'POST', body: fd });
    document.getElementById('set-logo-url').value = res.url;
    showToast(t('toast_saved_synced'), 'success');
  });

  document.getElementById('admin-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target).entries());
    await api('/api/admin/settings', { method: 'PUT', body });
    showToast(t('toast_saved_synced'), 'success');
    onRefresh();
  });
}
