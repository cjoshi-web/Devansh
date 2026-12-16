import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { IS_PROD, PORT } from './server/config/constants.js';
import { registerApiRoutes } from './server/routes/index.js';
import { fetchNormalizedChart } from './server/services/marketData.js';
import { startBackgroundAlertMonitor } from './server/services/pushMonitor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  registerApiRoutes(app);

  app.use(express.static(path.resolve(__dirname, 'public')));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
    startBackgroundAlertMonitor((sym, tf) => fetchNormalizedChart(sym, tf));
  });
}

startServer();
