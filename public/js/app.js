import { api, subscribeToEvents } from './api.js';
import { getLang, setLang, t, pickField, translateError } from './i18n.js';
import { showToast, openAdminSecretModal, openAuthModal, escapeHtml } from './components.js';
import { renderNavbar, renderHomePage, bindHomeEvents } from './home.js';
import { renderStudentDashboard, bindStudentEvents } from './student.js';
import { renderAdminDashboard, bindAdminEvents } from './admin.js';

const state = {
  bootstrap: null,
  route: window.location.pathname || '/',
  selectedLanguageId: '',
  studentTab: 'courses',
  adminTab: 'overview',
  logoClicks: 0,
  logoTimer: null,
};

function applySavedTheme() {
  const saved = localStorage.getItem('sofia-theme');
  const theme = saved === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme);
  return theme;
}

applySavedTheme();

function navigate(path) {
  state.route = path;
  if (window.location.pathname !== path) {
    history.pushState({}, '', path);
  }
  render();
}

async function fetchBootstrap() {
  state.bootstrap = await api('/api/public/bootstrap');
  if (state.bootstrap?.settings?.site_name) {
    document.title = `${state.bootstrap.settings.site_name} — ${pickField(state.bootstrap.settings, 'welcome_message') || t('loading_page')}`;
  }
}

function handleLogoTrigger() {
  state.logoClicks += 1;
  clearTimeout(state.logoTimer);
  if (state.logoClicks >= 5) {
    state.logoClicks = 0;
    if (state.bootstrap?.auth?.role === 'admin') {
      navigate('/admin');
    } else {
      openAdminSecretModal(async () => {
        await fetchBootstrap();
        navigate('/admin');
      });
    }
    return;
  }
  state.logoTimer = setTimeout(() => {
    state.logoClicks = 0;
  }, 3000);
}

function updateFloatingWhatsAppLabel() {
  const button = document.querySelector('.whatsapp-float');
  if (!button) return;
  const label = t('whatsapp_label');
  const visibleLabel = button.querySelector('[data-whatsapp-label]');
  if (visibleLabel) visibleLabel.textContent = label;
  button.setAttribute('aria-label', label);
  button.title = label;
}

function bindGlobalNavbarEvents() {
  const brandTrigger = document.getElementById('sofia-brand-trigger');
  brandTrigger?.addEventListener('click', handleLogoTrigger);
  brandTrigger?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleLogoTrigger();
    }
  });

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.onclick = () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('sofia-theme', next);
      document.querySelectorAll('[data-theme-toggle]').forEach((toggle) => {
        toggle.textContent = next === 'dark' ? '☀️' : '🌙';
        toggle.setAttribute('aria-label', t(next === 'dark' ? 'theme_to_light' : 'theme_to_dark'));
      });
    };
  });

  document.querySelectorAll('[data-set-lang]').forEach((btn) => {
    btn.onclick = () => {
      setLang(btn.getAttribute('data-set-lang'));
      updateFloatingWhatsAppLabel();
      render();
    };
  });

  document.getElementById('mobile-menu-toggle')?.addEventListener('click', () => {
    document.getElementById('mobile-drawer')?.classList.toggle('open');
  });

  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.onclick = (e) => {
      e.preventDefault();
      navigate(el.getAttribute('data-nav'));
    };
  });

  document.querySelectorAll('[data-scroll]').forEach((el) => {
    el.onclick = (e) => {
      e.preventDefault();
      document.querySelectorAll('[data-scroll], [data-nav]').forEach((navItem) => navItem.classList.remove('active'));
      el.classList.add('active');
      const targetId = el.getAttribute('data-scroll');
      if (state.route !== '/') {
        navigate('/');
        setTimeout(() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' }), 120);
      } else {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
      }
      document.getElementById('mobile-drawer')?.classList.remove('open');
    };
  });

  document.querySelectorAll('[data-filter-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedLanguageId = btn.getAttribute('data-filter-lang');
      if (state.route !== '/') {
        navigate('/');
      } else {
        render();
        document.getElementById('courses')?.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });

  document.querySelectorAll('#nav-login-btn').forEach((btn) => {
    btn.onclick = () =>
      openAuthModal('login', async () => {
        await fetchBootstrap();
        navigate('/dashboard');
      });
  });

  document.querySelectorAll('#nav-register-btn').forEach((btn) => {
    btn.onclick = () =>
      openAuthModal('register', async () => {
        await fetchBootstrap();
        navigate('/dashboard');
      });
  });

  document.querySelectorAll('#nav-logout-btn').forEach((btn) => {
    btn.onclick = async () => {
      await api('/api/auth/logout', { method: 'POST' });
      await fetchBootstrap();
      showToast(t('toast_logged_out'), 'info');
      navigate('/');
    };
  });
}

async function render() {
  const appEl = document.getElementById('app');
  if (!state.bootstrap) return;

  const { auth } = state.bootstrap;

  // Route guards
  if (state.route === '/admin' && auth.role !== 'admin') {
    state.route = '/';
    history.replaceState({}, '', '/');
  }
  if (state.route === '/dashboard' && auth.role !== 'student') {
    state.route = '/';
    history.replaceState({}, '', '/');
  }

  const navHtml = renderNavbar({
    bootstrap: state.bootstrap,
    route: state.route,
    onNavigate: navigate,
  });

  let bodyHtml = '';
  if (state.route === '/admin') {
    bodyHtml = await renderAdminDashboard({ activeTab: state.adminTab });
  } else if (state.route === '/dashboard') {
    bodyHtml = await renderStudentDashboard({
      bootstrap: state.bootstrap,
      activeTab: state.studentTab,
    });
  } else {
    bodyHtml = renderHomePage({
      bootstrap: state.bootstrap,
      selectedLanguageId: state.selectedLanguageId,
    });
  }

  appEl.innerHTML = navHtml + bodyHtml;
  bindGlobalNavbarEvents();

  const refreshAndRender = async () => {
    await fetchBootstrap();
    await render();
  };

  if (state.route === '/admin') {
    bindAdminEvents({
      onTabChange: (tab) => {
        state.adminTab = tab;
        render();
      },
      onRefresh: refreshAndRender,
      onNavigate: navigate,
    });
  } else if (state.route === '/dashboard') {
    bindStudentEvents({
      bootstrap: state.bootstrap,
      onTabChange: (tab) => {
        state.studentTab = tab;
        render();
      },
      onRefresh: refreshAndRender,
      onNavigate: navigate,
    });
  } else {
    bindHomeEvents({
      bootstrap: state.bootstrap,
      onRefresh: refreshAndRender,
      onNavigate: navigate,
    });
  }
}

async function init() {
  setLang(getLang());
  updateFloatingWhatsAppLabel();
  window.addEventListener('popstate', () => {
    state.route = window.location.pathname || '/';
    render();
  });

  await fetchBootstrap();
  await render();

  // Real-time synchronization via SSE
  subscribeToEvents(async () => {
    await fetchBootstrap();
    await render();
  });
}

init().catch((err) => {
  console.error(err);
  document.getElementById('app').innerHTML = `<div class="container section"><div class="alert-warn">${escapeHtml(t('loading_failed'))}: ${escapeHtml(translateError(err.message))}</div></div>`;
});
