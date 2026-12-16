/**
 * Devansh — Single Frontend Entry Point
 *
 * Registers core feature modules and gates terminal startup behind authentication.
 * To add a new feature module later, create `src/modules/<feature>/index.js`
 * and register it with `registry.register(...)` below.
 */

import { createModuleRegistry } from './core/registry.js';
import { initGlobalMotion3D } from './core/motion3d.js';
import { initAuthGate } from './modules/auth/index.js';
import { createLandingController } from './modules/landing/index.js';
import { createTerminalApp } from './modules/chart/index.js';
import { createChart3DModule } from './modules/chart3d/index.js';

const registry = createModuleRegistry();
const landing = createLandingController();
const terminal = createTerminalApp();

initGlobalMotion3D();
registry.register(terminal);
registry.register(createChart3DModule(terminal));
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
