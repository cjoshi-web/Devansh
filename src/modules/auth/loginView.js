import { ICONS } from '../../core/icons.js';
import { DEFAULT_PASSWORD, DEFAULT_USERNAME, validateCredentials } from './session.js';
import { createMoneyTreeScene } from '../../core/moneyTreeScene.js';
import { createTreeParallax3D } from '../../core/motion3d.js';

export function initLoginView({ onSuccess } = {}) {
  const loginForm = document.getElementById('login-form');
  const usernameInput = document.getElementById('login-username');
  const passwordInput = document.getElementById('login-password');
  const loginErrorEl = document.getElementById('login-error');
  const fillDefaultBtn = document.getElementById('btn-fill-default');
  const togglePassBtn = document.getElementById('btn-toggle-password');
  const togglePassIcon = document.getElementById('icon-toggle-password');
  const treeCanvas = document.getElementById('lg-tree-canvas');
  const treeImg = document.getElementById('lg-tree-img');

  const moneyTree = createMoneyTreeScene(treeCanvas);
  const treeParallax = createTreeParallax3D(document.querySelector('.lg-media-col'));

  if (treeImg) {
    treeImg.addEventListener('error', () => {
      treeImg.closest('.lg-media-col')?.classList.add('is-img-fallback');
    });
  }

  if (togglePassIcon) {
    togglePassIcon.innerHTML = ICONS.eye;
  }

  function clearError() {
    if (!loginErrorEl) return;
    loginErrorEl.textContent = '';
    loginErrorEl.classList.add('hidden');
  }

  function showError(message) {
    if (!loginErrorEl) return;
    loginErrorEl.textContent = message;
    loginErrorEl.classList.remove('hidden');
  }

  function focusUsername() {
    requestAnimationFrame(() => usernameInput?.focus({ preventScroll: true }));
  }

  usernameInput?.addEventListener('input', clearError);
  passwordInput?.addEventListener('input', clearError);

  togglePassBtn?.addEventListener('click', () => {
    if (!passwordInput) return;
    const isHidden = passwordInput.type === 'password';
    passwordInput.type = isHidden ? 'text' : 'password';
    togglePassBtn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
    togglePassBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    if (togglePassIcon) {
      togglePassIcon.innerHTML = isHidden ? ICONS.eyeOff : ICONS.eye;
    }
    passwordInput.focus({ preventScroll: true });
  });

  fillDefaultBtn?.addEventListener('click', () => {
    if (usernameInput) usernameInput.value = DEFAULT_USERNAME;
    if (passwordInput) passwordInput.value = DEFAULT_PASSWORD;
    clearError();
    loginForm?.querySelector('button[type="submit"]')?.focus({ preventScroll: true });
  });

  loginForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = validateCredentials(usernameInput?.value, passwordInput?.value);
    if (!result.ok) {
      showError(result.error);
      if (result.field === 'username') {
        usernameInput?.focus({ preventScroll: true });
      } else {
        passwordInput?.focus({ preventScroll: true });
        passwordInput?.select?.();
      }
      return;
    }

    clearError();
    onSuccess?.(result.user);
  });

  function activate() {
    moneyTree.start();
    treeParallax.start();
  }

  function deactivate() {
    moneyTree.stop();
    treeParallax.stop();
  }

  return { clearError, focusUsername, activate, deactivate };
}
