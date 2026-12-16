import type { Express } from 'express';
import { chartRouter } from './chart.routes.js';
import { searchRouter } from './search.routes.js';
import { pushRouter } from './push.routes.js';

/**
 * Mounts all API feature routers under /api.
 * To add a new backend feature, create `<name>.routes.ts` and mount it here.
 */
export function registerApiRoutes(app: Express) {
  app.use('/api', chartRouter);
  app.use('/api', searchRouter);
  app.use('/api', pushRouter);
}
