import { api } from './api.js';
import { pickField, t, translateBookingType, translateStatus, translateResourceType, translateLevel } from './i18n.js';
import {
  escapeHtml,
  showToast,
  openModal,
  closeModal,
  openBookingModal,
  openLessonPlayerModal,
  renderPricingBadge,
} from './components.js';

export async function renderStudentDashboard({ bootstrap, activeTab = 'courses' }) {
  const dash = await api('/api/student/dashboard');
  const user = bootstrap.auth.user;
  const { enrollments, progress, bookings, test_attempts, certificates } = dash;
  const completedSet = new Set(progress.filter((p) => p.completed).map((p) => p.lesson_id));

  let tabContent = '';

  if (activeTab === 'courses') {
    const enrolledIds = new Set(enrollments.map((e) => e.course_id));
    const availableCourses = bootstrap.courses.filter((c) => !enrolledIds.has(c.id));

    tabContent = `
      <h2 style="margin-top:0">📚 ${escapeHtml(t('stu_my_courses_title'))}</h2>
      ${
        enrollments.length === 0
          ? `<div class="alert-info">${escapeHtml(t('stu_no_courses'))}</div>`
          : `<div class="grid-2" style="margin-bottom:28px;">
              ${enrollments
                .map((e) => {
                  const pct = e.total_lessons > 0 ? Math.round((e.completed_lessons / e.total_lessons) * 100) : 0;
                  const courseLessons = bootstrap.recorded_lessons.filter((rl) => rl.course_id === e.course_id);
                  const courseTests = bootstrap.tests.filter((tst) => tst.course_id === e.course_id);
                  return `
                    <div class="card">
                      <div class="card-top">
                        <span class="badge badge-level">${escapeHtml(e.language_flag)} ${escapeHtml(pickField(e, 'language_name'))} • ${escapeHtml(translateLevel(e.level))}</span>
                        ${renderPricingBadge(e)}
                      </div>
                      <h3 class="card-title">${escapeHtml(pickField(e, 'title'))}</h3>
                      <div>
                        <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px;">
                          <span>${escapeHtml(t('stu_progress'))}</span>
                          <strong>${e.completed_lessons}/${e.total_lessons} (${pct}%)</strong>
                        </div>
                        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
                      </div>
                      <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
                        ${courseLessons
                          .map(
                            (rl) => `
                          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;background:var(--surface-alt);border-radius:10px;font-size:0.86rem;">
                            <span>${completedSet.has(rl.id) ? '✅' : '🎬'} ${escapeHtml(pickField(rl, 'title'))}</span>
                            <button class="btn btn-primary btn-sm" data-dash-watch="${rl.id}">${escapeHtml(t('stu_watch'))}</button>
                          </div>
                        `
                          )
                          .join('')}
                      </div>
                      ${
                        courseTests.length > 0
                          ? `<div class="card-footer">
                              ${courseTests
                                .map(
                                  (tst) =>
                                    `<button class="btn btn-gold btn-sm" data-take-test="${tst.id}">📝 ${escapeHtml(pickField(tst, 'title'))}</button>`
                                )
                                .join('')}
                            </div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>`
      }

      ${
        availableCourses.length > 0
          ? `
        <h3>${escapeHtml(t('stu_explore_more'))}</h3>
        <div class="grid-2">
          ${availableCourses
            .map(
              (c) => `
            <div class="card">
              <div class="card-top">
                <span class="badge badge-level">${escapeHtml(c.language_flag)} ${escapeHtml(pickField(c, 'language_name'))} • ${escapeHtml(translateLevel(c.level))}</span>
                ${renderPricingBadge(c)}
              </div>
              <h3 class="card-title">${escapeHtml(pickField(c, 'title'))}</h3>
              <p class="card-desc">${escapeHtml(pickField(c, 'description'))}</p>
              <div class="card-footer">
                <button class="btn ${c.pricing_type === 'FREE' ? 'btn-primary' : 'btn-gold'} btn-sm" data-dash-enroll="${c.id}">
                  ${c.pricing_type === 'FREE' ? escapeHtml(t('btn_enroll_free')) : `${escapeHtml(t('btn_unlock_paid'))} (${c.price_mad} ${escapeHtml(t('currency_mad'))})`}
                </button>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      `
          : ''
      }
    `;
  } else if (activeTab === 'bookings') {
    tabContent = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;flex-wrap:wrap;gap:10px;">
        <h2 style="margin:0">📅 ${escapeHtml(t('stu_my_bookings_title'))}</h2>
        <button class="btn btn-primary btn-sm" id="dash-new-booking-btn">${escapeHtml(t('stu_new_booking'))}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t('th_class_course'))}</th>
              <th>${escapeHtml(t('th_type'))}</th>
              <th>${escapeHtml(t('th_datetime'))}</th>
              <th>${escapeHtml(t('th_price'))}</th>
              <th>${escapeHtml(t('th_status'))}</th>
              <th>${escapeHtml(t('th_action'))}</th>
            </tr>
          </thead>
          <tbody>
            ${
              bookings.length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">${escapeHtml(t('stu_no_bookings'))}</td></tr>`
                : bookings
                    .map(
                      (b) => `
                  <tr>
                    <td><strong>${escapeHtml(pickField(b, 'live_title') || pickField(b, 'course_title') || pickField(b, 'language_name') || t('booking_type_consult'))}</strong></td>
                    <td>${escapeHtml(translateBookingType(b.booking_type))}</td>
                    <td>${escapeHtml((b.live_scheduled_at || b.requested_datetime || '').replace('T', ' '))}</td>
                    <td>${b.pricing_type === 'FREE' ? `<span class="badge badge-free">${escapeHtml(t('badge_free'))}</span>` : `${b.price_mad} ${escapeHtml(t('currency_mad'))}`}</td>
                    <td><span class="badge badge-status-${escapeHtml(b.status)}">${escapeHtml(translateStatus(b.status))}</span></td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${b.meeting_url ? `<a class="btn btn-success btn-sm" href="${escapeHtml(b.meeting_url)}" target="_blank" rel="noopener">${escapeHtml(t('stu_join_live'))}</a>` : ''}
                        ${
                          b.status === 'pending' || b.status === 'approved'
                            ? `<button class="btn btn-danger btn-sm" data-cancel-booking="${b.id}">${escapeHtml(t('stu_cancel'))}</button>`
                            : ''
                        }
                      </div>
                    </td>
                  </tr>
                `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'certificates') {
    tabContent = `
      <h2 style="margin-top:0">🏆 ${escapeHtml(t('stu_certs_title'))}</h2>
      <div class="grid-2" style="margin-bottom:24px;">
        ${
          certificates.length === 0
            ? `<div class="alert-info">${escapeHtml(t('stu_no_certs'))}</div>`
            : certificates
                .map(
                  (cert) => `
              <div class="certificate-card">
                <div style="font-size:2rem;">🎓</div>
                <h3 style="margin:8px 0 4px;color:var(--primary-dark);">${escapeHtml(t('stu_cert_heading'))}</h3>
                <p style="margin:0;color:var(--text-muted);">${escapeHtml(t('stu_awarded_to'))}</p>
                <h2 style="margin:6px 0;color:var(--purple);">${escapeHtml(cert.student_name)}</h2>
                <p style="margin:0 0 12px;">${escapeHtml(t('stu_cert_for'))} <strong>${escapeHtml(pickField(cert, 'course_title'))}</strong></p>
                <div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:12px;">
                  ${escapeHtml(t('stu_cert_code'))}: <strong>${escapeHtml(cert.certificate_code)}</strong> • ${escapeHtml(t('stu_cert_issued'))}: ${escapeHtml(cert.issued_at.slice(0, 10))}
                </div>
                <button class="btn btn-outline btn-sm" onclick="window.print()">🖨 ${escapeHtml(t('stu_print_cert'))}</button>
              </div>
            `
                )
                .join('')
        }
      </div>

      <h3>${escapeHtml(t('stu_recent_tests'))}</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t('th_test'))}</th>
              <th>${escapeHtml(t('th_score'))}</th>
              <th>${escapeHtml(t('th_result'))}</th>
              <th>${escapeHtml(t('th_date'))}</th>
            </tr>
          </thead>
          <tbody>
            ${
              test_attempts.length === 0
                ? `<tr><td colspan="4" style="text-align:center;color:var(--text-muted)">${escapeHtml(t('stu_no_tests'))}</td></tr>`
                : test_attempts
                    .map(
                      (ta) => `
                  <tr>
                    <td>${escapeHtml(pickField(ta, 'title'))}</td>
                    <td><strong>${ta.score}%</strong> (${ta.passing_score}%)</td>
                    <td><span class="badge ${ta.passed ? 'badge-status-approved' : 'badge-status-rejected'}">${ta.passed ? escapeHtml(t('stu_passed')) : escapeHtml(t('stu_try_again'))}</span></td>
                    <td>${escapeHtml(ta.created_at.slice(0, 16))}</td>
                  </tr>
                `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    `;
  } else if (activeTab === 'resources') {
    const resources = (bootstrap.resources || []).filter((r) => r.is_unlocked && r.url);
    tabContent = `
      <h2 style="margin-top:0">📁 ${escapeHtml(t('stu_tab_resources'))}</h2>
      <div class="grid-3">
        ${resources.map((resource) => `
          <article class="card">
            <div class="card-top">
              <span class="badge badge-level">${resource.resource_type === 'video' ? '🎬' : resource.resource_type === 'image' ? '🖼️' : resource.resource_type === 'file' ? '📄' : '🔗'} ${escapeHtml(translateResourceType(resource.resource_type))}</span>
            </div>
            <h3 class="card-title">${escapeHtml(pickField(resource, 'title'))}</h3>
            <p style="font-size:.82rem;color:var(--purple);font-weight:700;margin:0">${escapeHtml(pickField(resource, 'course_title'))}</p>
            <p class="card-desc">${escapeHtml(pickField(resource, 'description'))}</p>
            <div class="card-footer">
              <a class="btn btn-primary btn-sm" href="${escapeHtml(resource.url)}" target="_blank" rel="noopener" ${resource.resource_type === 'file' && resource.is_downloadable ? 'download' : ''}>${escapeHtml(resource.resource_type === 'file' ? t('resource_download_open') : t('resource_open'))}</a>
            </div>
          </article>
        `).join('') || `<div class="alert-info" style="grid-column:1/-1">${escapeHtml(t('resources_empty_student'))}</div>`}
      </div>
    `;
  } else if (activeTab === 'profile') {
    tabContent = `
      <h2 style="margin-top:0">👤 ${escapeHtml(t('stu_profile_title'))}</h2>
      <div class="card" style="max-width:520px;">
        <form id="student-profile-form">
          <div class="form-group">
            <label>${escapeHtml(t('fullname_label'))}</label>
            <input name="full_name" class="form-control" value="${escapeHtml(user.full_name)}" required />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t('email_label'))}</label>
            <input class="form-control" value="${escapeHtml(user.email)}" disabled />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t('phone_label'))}</label>
            <input name="phone" class="form-control" value="${escapeHtml(user.phone || '')}" />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t('pref_lang_label'))}</label>
            <select name="preferred_language" class="form-control">
              <option value="en" ${user.preferred_language === 'en' ? 'selected' : ''}>${escapeHtml(t('lang_english'))}</option>
              <option value="fr" ${user.preferred_language === 'fr' ? 'selected' : ''}>${escapeHtml(t('lang_french'))}</option>
              <option value="ar" ${user.preferred_language === 'ar' ? 'selected' : ''}>${escapeHtml(t('lang_arabic'))}</option>
            </select>
          </div>
          <div class="form-group">
            <label>${escapeHtml(t('stu_new_pass'))}</label>
            <input name="password" type="password" class="form-control" minlength="6" />
          </div>
          <button type="submit" class="btn btn-primary">${escapeHtml(t('stu_save_profile'))}</button>
        </form>
      </div>
    `;
  }

  return `
    <div class="dash-layout">
      <aside class="dash-sidebar">
        <div style="padding:8px 12px 14px;border-bottom:1px solid rgba(255,255,255,0.14);margin-bottom:8px;">
          <div style="font-size:0.78rem;opacity:0.75;">${escapeHtml(t('stu_portal'))}</div>
          <div style="font-weight:800;font-size:1.05rem;">${escapeHtml(user.full_name)}</div>
        </div>
        <button class="dash-nav-btn ${activeTab === 'courses' ? 'active' : ''}" data-student-tab="courses">📚 ${escapeHtml(t('stu_tab_courses'))}</button>
        <button class="dash-nav-btn ${activeTab === 'bookings' ? 'active' : ''}" data-student-tab="bookings">📅 ${escapeHtml(t('stu_tab_bookings'))}</button>
        <button class="dash-nav-btn ${activeTab === 'resources' ? 'active' : ''}" data-student-tab="resources">📁 ${escapeHtml(t('stu_tab_resources'))}</button>
        <button class="dash-nav-btn ${activeTab === 'certificates' ? 'active' : ''}" data-student-tab="certificates">🏆 ${escapeHtml(t('stu_tab_certs'))}</button>
        <button class="dash-nav-btn ${activeTab === 'profile' ? 'active' : ''}" data-student-tab="profile">👤 ${escapeHtml(t('stu_tab_profile'))}</button>
        <button class="dash-nav-btn" id="dash-back-home">🏠 ${escapeHtml(t('back_to_site'))}</button>
      </aside>
      <main class="dash-main">${tabContent}</main>
    </div>
  `;
}

export function bindStudentEvents({ bootstrap, onTabChange, onRefresh, onNavigate }) {
  document.querySelectorAll('[data-student-tab]').forEach((btn) => {
    btn.onclick = () => onTabChange(btn.getAttribute('data-student-tab'));
  });
  document.getElementById('dash-back-home')?.addEventListener('click', () => onNavigate('/'));

  document.querySelectorAll('[data-dash-enroll]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api('/api/student/enroll', {
          method: 'POST',
          body: { course_id: Number(btn.getAttribute('data-dash-enroll')) },
        });
        showToast(t('toast_enrolled'), 'success');
        onRefresh();
      } catch (err) {
        if (err.status === 402) {
          openModal(t('paid_course_access'), `<div class="alert-warn">${escapeHtml(err.message)}</div>`);
        } else {
          showToast(err.message, 'error');
        }
      }
    };
  });

  document.querySelectorAll('[data-dash-watch]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        const res = await api(`/api/student/lessons/${Number(btn.getAttribute('data-dash-watch'))}/access`);
        openLessonPlayerModal(res.lesson, async (lid) => {
          await api('/api/student/progress', { method: 'POST', body: { lesson_id: lid, completed: true } });
          showToast(t('toast_lesson_completed'), 'success');
          onRefresh();
        });
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  });

  document.querySelectorAll('[data-take-test]').forEach((btn) => {
    btn.onclick = async () => {
      const testId = Number(btn.getAttribute('data-take-test'));
      try {
        const { test, questions } = await api(`/api/student/tests/${testId}`);
        openModal(
          pickField(test, 'title'),
          `
            <form id="take-test-form">
              ${questions
                .map(
                  (q, idx) => `
                <div style="margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid var(--border);">
                  <p style="font-weight:700;margin:0 0 8px;">${idx + 1}. ${escapeHtml(pickField(q, 'question'))}</p>
                  ${q.options
                    .map(
                      (opt, oIdx) => `
                    <label style="display:flex;align-items:center;gap:8px;margin-bottom:6px;cursor:pointer;">
                      <input type="radio" name="q_${q.id}" value="${oIdx}" required />
                      <span>${escapeHtml(opt)}</span>
                    </label>
                  `
                    )
                    .join('')}
                </div>
              `
                )
                .join('')}
              <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('submit_assessment'))}</button>
            </form>
          `,
          { large: true }
        );

        document.getElementById('take-test-form').onsubmit = async (e) => {
          e.preventDefault();
          const answers = {};
          questions.forEach((q) => {
            const checked = document.querySelector(`input[name="q_${q.id}"]:checked`);
            if (checked) answers[String(q.id)] = Number(checked.value);
          });
          const res = await api(`/api/student/tests/${testId}/submit`, {
            method: 'POST',
            body: { answers },
          });
          closeModal();
          openModal(
            t('assessment_result'),
            `
              <div style="text-align:center;padding:12px 0;">
                <div style="font-size:2.6rem;">${res.passed ? '🎉' : '📚'}</div>
                <h2 style="margin:8px 0;">${escapeHtml(t('score_label'))}: ${res.score}% (${res.correct_count}/${res.total_questions})</h2>
                <p style="color:var(--text-muted)">${escapeHtml(t('pass_score_req'))}: ${res.passing_score}%</p>
                ${
                  res.certificate
                    ? `<div class="alert-info" style="margin-top:12px;">🏆 <strong>${escapeHtml(res.certificate.certificate_code)}</strong></div>`
                    : ''
                }
              </div>
            `
          );
          onRefresh();
        };
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  });

  document.getElementById('dash-new-booking-btn')?.addEventListener('click', () => {
    openBookingModal({ bootstrap, onSuccess: onRefresh });
  });

  document.querySelectorAll('[data-cancel-booking]').forEach((btn) => {
    btn.onclick = async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        await api(`/api/student/bookings/${Number(btn.getAttribute('data-cancel-booking'))}/cancel`, {
          method: 'POST',
        });
        showToast(t('toast_booking_cancelled'), 'info');
        onRefresh();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    };
  });

  document.getElementById('student-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = e.submitter || e.target.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    submit.textContent = t('saving');
    try {
      const payload = Object.fromEntries(new FormData(e.target).entries());
      if (!payload.password) delete payload.password;
      await api('/api/student/profile', { method: 'PUT', body: payload });
      showToast(t('toast_profile_updated'), 'success');
      onRefresh();
    } catch (err) {
      showToast(err.message, 'error');
      submit.disabled = false;
      submit.textContent = t('btn_save');
    }
  });
}
