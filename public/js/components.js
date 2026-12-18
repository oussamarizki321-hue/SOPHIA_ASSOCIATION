import { api } from './api.js';
import { t, pickField, getLang } from './i18n.js';
import { resolveVideoSource } from './video-url.mjs';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4000);
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function openModal(title, bodyHtml, { large = false } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return null;
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-box ${large ? 'modal-lg' : ''}" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${escapeHtml(title)}</h3>
          <button class="modal-close" id="modal-close-btn" aria-label="${escapeHtml(t('aria_close'))}">✕</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;
  document.getElementById('modal-close-btn').onclick = closeModal;
  document.getElementById('modal-backdrop').onclick = (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  };
  return root;
}

export function openWhatsAppRequest() {
  openModal(
    t('sec_contact_title'),
    `<a class="btn btn-success" href="https://wa.me/212725996050" target="_blank" rel="noopener noreferrer">${escapeHtml(t('contact_whatsapp'))}</a>`
  );
}

export function openAdminSecretModal(onSuccess) {
  openModal(
    t('admin_modal_title'),
    `
      <p style="color:var(--text-muted);margin-top:0">${escapeHtml(t('admin_modal_desc'))}</p>
      <form id="admin-secret-form">
        <div class="form-group">
          <label for="admin-access-code">${escapeHtml(t('admin_code_label'))}</label>
          <input id="admin-access-code" type="password" class="form-control" required autocomplete="off" autofocus />
        </div>
        <div id="admin-login-error" style="color:var(--danger);font-size:0.88rem;margin-bottom:10px;display:none;"></div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('admin_unlock_btn'))}</button>
      </form>
    `
  );

  document.getElementById('admin-secret-form').onsubmit = async (e) => {
    e.preventDefault();
    const code = document.getElementById('admin-access-code').value;
    const errEl = document.getElementById('admin-login-error');
    errEl.style.display = 'none';
    try {
      await api('/api/auth/admin/login', {
        method: 'POST',
        body: { accessCode: code },
      });
      closeModal();
      showToast(t('toast_welcome_admin'), 'success');
      onSuccess();
    } catch (err) {
      if (err.status === 402) {
        closeModal();
        openWhatsAppRequest();
      } else {
        errEl.textContent = err.message;
        errEl.style.display = 'block';
      }
    }
  };
}

export function openAuthModal(initialMode = 'login', onSuccess) {
  const renderForm = (mode) => {
    const isReg = mode === 'register';
    openModal(
      isReg ? t('register_title') : t('login_title'),
      `
        <div style="display:flex;gap:8px;margin-bottom:16px;">
          <button type="button" id="switch-login" class="btn btn-sm ${!isReg ? 'btn-primary' : 'btn-outline'}" style="flex:1">${escapeHtml(t('btn_login'))}</button>
          <button type="button" id="switch-reg" class="btn btn-sm ${isReg ? 'btn-primary' : 'btn-outline'}" style="flex:1">${escapeHtml(t('btn_register'))}</button>
        </div>
        <form id="student-auth-form">
          ${
            isReg
              ? `
            <div class="form-group">
              <label>${escapeHtml(t('fullname_label'))}</label>
              <input name="full_name" class="form-control" required minlength="2" />
            </div>
            <div class="form-group">
              <label>${escapeHtml(t('phone_label'))}</label>
              <input name="phone" class="form-control" />
            </div>
            <div class="form-group">
              <label>${escapeHtml(t('pref_lang_label'))}</label>
              <select name="preferred_language" class="form-control">
                <option value="en" ${getLang() === 'en' ? 'selected' : ''}>${escapeHtml(t('lang_english'))}</option>
                <option value="fr" ${getLang() === 'fr' ? 'selected' : ''}>${escapeHtml(t('lang_french'))}</option>
                <option value="ar" ${getLang() === 'ar' ? 'selected' : ''}>${escapeHtml(t('lang_arabic'))}</option>
              </select>
            </div>
          `
              : ''
          }
          <div class="form-group">
            <label>${escapeHtml(t('email_label'))}</label>
            <input name="email" type="email" class="form-control" required />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t('password_label'))}</label>
            <input name="password" type="password" class="form-control" required minlength="6" />
          </div>
          <div id="auth-error" style="color:var(--danger);font-size:0.88rem;margin-bottom:10px;display:none;"></div>
          <button type="submit" class="btn btn-primary" style="width:100%">
            ${escapeHtml(isReg ? t('btn_register') : t('btn_login'))}
          </button>
        </form>
      `
    );

    document.getElementById('switch-login').onclick = () => renderForm('login');
    document.getElementById('switch-reg').onclick = () => renderForm('register');

    document.getElementById('student-auth-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      const errEl = document.getElementById('auth-error');
      errEl.style.display = 'none';

      try {
        await api(isReg ? '/api/auth/student/register' : '/api/auth/student/login', {
          method: 'POST',
          body: payload,
        });
        closeModal();
        showToast(isReg ? t('toast_registered') : t('toast_logged_in'), 'success');
        onSuccess();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = 'block';
      }
    };
  };

  renderForm(initialMode);
}

export function openBookingModal({ bootstrap, preselectedLiveId = null, preselectedCourseId = null, onSuccess }) {
  const { languages, courses, live_lessons } = bootstrap;
  const liveOptions = live_lessons
    .map(
      (ll) =>
        `<option value="${ll.id}" ${Number(preselectedLiveId) === ll.id ? 'selected' : ''}>
          ${escapeHtml(pickField(ll, 'title'))} (${escapeHtml(ll.scheduled_at.replace('T', ' '))})
        </option>`
    )
    .join('');

  const langOptions = languages
    .map((l) => `<option value="${l.id}">${escapeHtml(l.flag)} ${escapeHtml(pickField(l, 'name'))}</option>`)
    .join('');

  const courseOptions = courses
    .map(
      (c) =>
        `<option value="${c.id}" ${Number(preselectedCourseId) === c.id ? 'selected' : ''}>
          ${escapeHtml(pickField(c, 'title'))}
        </option>`
    )
    .join('');

  openModal(
    t('btn_book_lesson'),
    `
      <form id="booking-form">
        <div class="form-group">
          <label>${escapeHtml(t('booking_type'))}</label>
          <select name="booking_type" id="bk-type" class="form-control">
            <option value="live_lesson" ${preselectedLiveId ? 'selected' : ''}>${escapeHtml(t('booking_type_live'))}</option>
            <option value="course" ${!preselectedLiveId && preselectedCourseId ? 'selected' : ''}>${escapeHtml(t('booking_type_course'))}</option>
            <option value="consultation">${escapeHtml(t('booking_type_consult'))}</option>
          </select>
        </div>
        <div class="form-group" id="bk-live-group">
          <label>${escapeHtml(t('select_live_lesson'))}</label>
          <select name="live_lesson_id" id="bk-live" class="form-control">
            <option value="">${escapeHtml(t('select_live_placeholder'))}</option>
            ${liveOptions}
          </select>
        </div>
        <div class="form-group" id="bk-lang-group">
          <label>${escapeHtml(t('select_language'))}</label>
          <select name="language_id" class="form-control">
            ${langOptions}
          </select>
        </div>
        <div class="form-group" id="bk-course-group">
          <label>${escapeHtml(t('select_course_opt'))}</label>
          <select name="course_id" class="form-control">
            <option value="">${escapeHtml(t('none_option'))}</option>
            ${courseOptions}
          </select>
        </div>
        <div class="form-group" id="bk-dt-group">
          <label>${escapeHtml(t('pref_datetime'))}</label>
          <input type="datetime-local" name="requested_datetime" class="form-control" />
        </div>
        <div class="form-group">
          <label>${escapeHtml(t('notes_opt'))}</label>
          <textarea name="notes" class="form-control" rows="2"></textarea>
        </div>
        <div id="bk-err" style="color:var(--danger);font-size:0.88rem;margin-bottom:10px;display:none;"></div>
        <button type="submit" class="btn btn-primary" style="width:100%">${escapeHtml(t('btn_book_lesson'))}</button>
      </form>
    `
  );

  const typeSel = document.getElementById('bk-type');
  const toggleFields = () => {
    const isLive = typeSel.value === 'live_lesson';
    document.getElementById('bk-live-group').style.display = isLive ? 'flex' : 'none';
    document.getElementById('bk-dt-group').style.display = isLive ? 'none' : 'flex';
  };
  typeSel.onchange = toggleFields;
  toggleFields();

  document.getElementById('booking-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    if (payload.booking_type !== 'live_lesson') delete payload.live_lesson_id;
    const errEl = document.getElementById('bk-err');
    errEl.style.display = 'none';
    try {
      await api('/api/student/bookings', { method: 'POST', body: payload });
      closeModal();
      showToast(t('toast_booking_submitted'), 'success');
      onSuccess?.();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  };
}

export function openLessonPlayerModal(lesson, onMarkComplete) {
  const source = resolveVideoSource(lesson.video_url);
  const hasVideoUrl = Boolean(lesson.video_url);
  const mediaHtml = source
    ? `
      <div class="lesson-video-player">
        <div class="lesson-video-frame">
          ${
            source.kind === 'iframe'
              ? `<iframe data-lesson-video src="${escapeHtml(source.src)}" title="${escapeHtml(pickField(lesson, 'title'))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`
              : `<video data-lesson-video controls playsinline preload="metadata"><source src="${escapeHtml(source.src)}" ${source.kind === 'hls' ? 'type="application/vnd.apple.mpegurl"' : ''} /></video>`
          }
        </div>
        <p class="lesson-video-status" data-video-status role="status" aria-live="polite">${escapeHtml(t('video_loading'))}</p>
        <div class="lesson-video-actions">
          <button type="button" class="btn btn-outline btn-sm" data-video-retry>${escapeHtml(t('video_retry'))}</button>
          <a class="btn btn-outline btn-sm" href="${escapeHtml(source.originalUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('video_open_original'))}</a>
        </div>
      </div>
    `
    : `
      <div class="alert-info" role="${hasVideoUrl ? 'alert' : 'status'}">
        <p>${escapeHtml(hasVideoUrl ? t('video_invalid_url') : t('lesson_guide_msg'))}</p>
        ${
          hasVideoUrl
            ? `<button type="button" class="btn btn-outline btn-sm" data-video-refresh>${escapeHtml(t('video_retry'))}</button>`
            : ''
        }
      </div>
    `;

  openModal(
    pickField(lesson, 'title'),
    `
      ${mediaHtml}
      <p style="margin-top:14px;color:var(--text-muted)">${escapeHtml(pickField(lesson, 'description'))}</p>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;gap:10px;flex-wrap:wrap;">
        <span class="badge badge-level">⏱ ${Number(lesson.duration_minutes)} ${escapeHtml(t('minutes'))}</span>
        <button id="mark-lesson-complete-btn" class="btn btn-success">✓ ${escapeHtml(t('mark_completed'))}</button>
      </div>
    `,
    { large: true }
  );

  if (source) {
    const media = document.querySelector('[data-lesson-video]');
    const status = document.querySelector('[data-video-status]');
    const retryButton = document.querySelector('[data-video-retry]');
    let iframeTimeout;
    let retryCount = 0;
    const showVideoStatus = (message) => {
      status.textContent = message;
      status.hidden = !message;
    };

    if (source.kind === 'iframe') {
      const startIframe = () => {
        clearTimeout(iframeTimeout);
        showVideoStatus(t('video_loading'));
        const url = new URL(source.src);
        if (retryCount) url.searchParams.set('retry', String(retryCount));
        media.src = url.href;
        iframeTimeout = setTimeout(() => showVideoStatus(t('video_load_error')), 15000);
      };
      media.addEventListener('load', () => {
        clearTimeout(iframeTimeout);
        showVideoStatus('');
      });
      media.addEventListener('error', () => {
        clearTimeout(iframeTimeout);
        showVideoStatus(t('video_load_error'));
      });
      retryButton.onclick = () => {
        retryCount += 1;
        startIframe();
      };
      startIframe();
    } else {
      const isHls = source.kind === 'hls';
      const canPlayHls = media.canPlayType('application/vnd.apple.mpegurl') !== '';
      const startVideo = () => {
        showVideoStatus(t('video_loading'));
        media.load();
      };
      media.addEventListener('loadedmetadata', () => showVideoStatus(''));
      media.addEventListener('canplay', () => showVideoStatus(''));
      media.addEventListener('error', () => {
        showVideoStatus(isHls && !canPlayHls ? t('video_hls_unsupported') : t('video_load_error'));
      });
      retryButton.onclick = startVideo;
      if (isHls && !canPlayHls) {
        showVideoStatus(t('video_hls_unsupported'));
      } else {
        startVideo();
      }
    }
  } else if (hasVideoUrl) {
    document.querySelector('[data-video-refresh]').onclick = async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const result = await api(`/api/student/lessons/${Number(lesson.id)}/access`);
        openLessonPlayerModal(result.lesson, onMarkComplete);
      } catch (error) {
        showToast(error.message, 'error');
        button.disabled = false;
      }
    };
  }

  const markCompleteButton = document.getElementById('mark-lesson-complete-btn');
  markCompleteButton.onclick = async () => {
    markCompleteButton.disabled = true;
    try {
      await onMarkComplete(lesson.id);
      closeModal();
    } catch (error) {
      showToast(error.message, 'error');
      markCompleteButton.disabled = false;
    }
  };
}
