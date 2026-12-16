/**
 * Lightweight Feature Module Registry
 *
 * Allows registering standalone frontend modules with optional lifecycle hooks:
 *   { id, init?(ctx), onAuthenticated?(ctx, session), onLoggedOut?(ctx) }
 *
 * To add a brand-new feature in the future, create `src/modules/<name>/index.js`
 * exporting a module descriptor and register it inside `src/main.js`.
 */
export function createModuleRegistry(sharedContext = {}) {
  const modules = new Map();
  const initialized = new Set();

  function register(mod) {
    if (!mod || !mod.id) {
      throw new Error('Feature module must define a unique string `id`.');
    }
    if (modules.has(mod.id)) {
      return mod;
    }
    modules.set(mod.id, mod);
    return mod;
  }

  function get(id) {
    return modules.get(id) || null;
  }

  function list() {
    return Array.from(modules.values());
  }

  function initAll(extraCtx = {}) {
    const ctx = { ...sharedContext, ...extraCtx };
    for (const mod of modules.values()) {
      if (initialized.has(mod.id)) continue;
      initialized.add(mod.id);
      if (typeof mod.init === 'function') {
        mod.init(ctx);
      }
    }
  }

  function notifyAuthenticated(session, extraCtx = {}) {
    const ctx = { ...sharedContext, ...extraCtx };
    for (const mod of modules.values()) {
      if (typeof mod.onAuthenticated === 'function') {
        mod.onAuthenticated(ctx, session);
      }
    }
  }

  function notifyLoggedOut(extraCtx = {}) {
    const ctx = { ...sharedContext, ...extraCtx };
    for (const mod of modules.values()) {
      if (typeof mod.onLoggedOut === 'function') {
        mod.onLoggedOut(ctx);
      }
    }
  }

  return {
    register,
    get,
    list,
    initAll,
    notifyAuthenticated,
    notifyLoggedOut,
  };
}
