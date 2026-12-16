/**
 * Devansh — Single Frontend Entry Point
 *
 * Registers core feature modules and gates terminal startup behind authentication.
 * To add a new feature module later, create `src/modules/<feature>/index.js`
 * and register it with `registry.register(...)` below.
 */

import { createModuleRegistry } from './core/registry.js';
import { initAuthGate } from './modules/auth/index.js';
import { createLandingController } from './modules/landing/index.js';
import { createTerminalApp } from './modules/chart/index.js';

const registry = createModuleRegistry();
const landing = createLandingController();
const terminal = createTerminalApp();

registry.register(terminal);
registry.initAll();

initAuthGate({
  landing,
  onAuthenticated(session) {
    registry.notifyAuthenticated(session);
  },
  onLoggedOut() {
    registry.notifyLoggedOut();
  },
});
