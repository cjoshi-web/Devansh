/**
 * Auth Session Store (Static default: admin / admin)
 *
 * Replace `validateCredentials` & session helpers in this single file
 * when migrating to a backend or Firebase authentication provider.
 */

export const AUTH_STORAGE_KEY = 'devansh_auth_session_v1';
export const DEFAULT_USERNAME = 'admin';
export const DEFAULT_PASSWORD = 'admin';

export function getAuthSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.user === 'string' && parsed.user.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore malformed or blocked storage
  }
  return null;
}

export function isAuthenticated() {
  return Boolean(getAuthSession());
}

export function saveAuthSession(user) {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ user, loggedInAt: Date.now() }));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAuthSession() {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function validateCredentials(rawUsername, rawPassword) {
  const user = String(rawUsername || '').trim();
  const pass = String(rawPassword || '');
  if (!user || !pass) {
    return { ok: false, field: !user ? 'username' : 'password', error: 'Enter both username and password to continue.' };
  }
  if (user.toLowerCase() !== DEFAULT_USERNAME || pass !== DEFAULT_PASSWORD) {
    return { ok: false, field: 'password', error: 'Incorrect username or password. Default access is admin / admin.' };
  }
  return { ok: true, user: DEFAULT_USERNAME };
}
