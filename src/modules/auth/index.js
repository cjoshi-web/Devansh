/**
 * Auth Gate & View Switcher (landing <-> login <-> terminal)
 */
import {
  AUTH_STORAGE_KEY,
  DEFAULT_USERNAME,
  clearAuthSession,
  getAuthSession,
  isAuthenticated,
  saveAuthSession,
} from './session.js';
import { initLoginView } from './loginView.js';
import { triggerViewEntrance } from '../../core/motion3d.js';

export { AUTH_STORAGE_KEY, getAuthSession, isAuthenticated };

const GUEST_THEME_COLOR = '#070b12';
let activeGateApi = null;

export function performLogout() {
  if (activeGateApi) {
    activeGateApi.logout();
    return;
  }
  clearAuthSession();
  document.documentElement.classList.add('is-guest');
  document.body.classList.add('is-guest');
  window.location.reload();
}

export function initAuthGate({ landing, onAuthenticated, onLoggedOut } = {}) {
  const htmlEl = document.documentElement;
  const bodyEl = document.body;
  const landingEl = document.getElementById('landing-view');
  const loginEl = document.getElementById('login-view');
  const appEl = document.getElementById('app');
  const metaThemeEl = document.getElementById('meta-theme-color');

  if (!landingEl || !loginEl || !appEl) {
    onAuthenticated?.({ user: DEFAULT_USERNAME });
    return { logout: () => {} };
  }

  let currentView = 'landing';

  const loginView = initLoginView({
    onSuccess(user) {
      saveAuthSession(user);
      showView('terminal', { updateHash: true, scrollTop: false });
      onAuthenticated?.({ user });
    },
  });

  function showView(view, { updateHash = true, scrollTop = true } = {}) {
    currentView = view;
    landing?.closeDrawer?.();

    if (view === 'terminal') {
      landing?.deactivate?.();
      loginView.deactivate();
      htmlEl.classList.remove('is-guest', 'is-login-open');
      bodyEl.classList.remove('is-guest', 'is-login-open');
      landingEl.classList.add('hidden');
      loginEl.classList.add('hidden');
      appEl.classList.remove('hidden');
      triggerViewEntrance(appEl);
      if (updateHash && (window.location.hash === '#login' || window.location.hash.startsWith('#lp-'))) {
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch {
          // Ignore history restriction
        }
      }
      return;
    }

    htmlEl.classList.add('is-guest');
    bodyEl.classList.add('is-guest');
    appEl.classList.add('hidden');
    if (metaThemeEl) metaThemeEl.setAttribute('content', GUEST_THEME_COLOR);

    if (view === 'login') {
      landing?.deactivate?.();
      htmlEl.classList.add('is-login-open');
      bodyEl.classList.add('is-login-open');
      landingEl.classList.add('hidden');
      loginEl.classList.remove('hidden');
      triggerViewEntrance(loginEl);
      loginView.clearError();
      if (updateHash && window.location.hash !== '#login') {
        try {
          window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#login`);
        } catch {
          // Ignore
        }
      }
      if (scrollTop) window.scrollTo(0, 0);
      loginView.activate();
      loginView.focusUsername();
      return;
    }

    loginView.deactivate();
    htmlEl.classList.remove('is-login-open');
    bodyEl.classList.remove('is-login-open');
    loginEl.classList.add('hidden');
    landingEl.classList.remove('hidden');
    triggerViewEntrance(landingEl);
    if (updateHash && window.location.hash === '#login') {
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        // Ignore
      }
    }
    if (scrollTop) window.scrollTo(0, 0);
    landing?.activate?.();
  }

  function logout() {
    clearAuthSession();
    landing?.deactivate?.();
    onLoggedOut?.();
    showView('landing', { updateHash: true, scrollTop: true });
  }

  document.querySelectorAll('[data-open-login]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      showView('login');
    });
  });

  document.querySelectorAll('[data-open-landing]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      showView('landing');
    });
  });

  document.addEventListener('keydown', (e) => {
    if (!bodyEl.classList.contains('is-guest')) return;
    if (e.key === 'Escape') {
      if (landing?.isDrawerOpen?.()) {
        landing.closeDrawer();
        return;
      }
      if (currentView === 'login') {
        showView('landing', { updateHash: true, scrollTop: false });
      }
    }
  });

  window.addEventListener('hashchange', () => {
    if (isAuthenticated()) return;
    if (window.location.hash === '#login' && currentView !== 'login') {
      showView('login', { updateHash: false });
    } else if (window.location.hash !== '#login' && currentView === 'login') {
      showView('landing', { updateHash: false, scrollTop: false });
    }
  });

  activeGateApi = { logout };

  const existing = getAuthSession();
  if (existing) {
    showView('terminal', { updateHash: false, scrollTop: false });
    onAuthenticated?.(existing);
  } else if (window.location.hash === '#login') {
    showView('login', { updateHash: false, scrollTop: true });
  } else {
    showView('landing', { updateHash: false, scrollTop: true });
  }

  return activeGateApi;
}
