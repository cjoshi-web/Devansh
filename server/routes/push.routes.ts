import { Router } from 'express';
import type { Request, Response } from 'express';
import { fetchNormalizedChart } from '../services/marketData.js';
import {
  getVapidPublicKey,
  removeSubscriber,
  sendTestPushToSubscriber,
  upsertSubscriber,
} from '../services/pushMonitor.js';

export const pushRouter = Router();

pushRouter.get('/push/vapid-public-key', (_req: Request, res: Response) => {
  res.json({ publicKey: getVapidPublicKey() });
});

pushRouter.post('/push/subscribe', async (req: Request, res: Response) => {
  try {
    const { id, subscription, config } = req.body || {};
    const record = await upsertSubscriber(
      { id, subscription, config },
      (sym, tf) => fetchNormalizedChart(sym, tf)
    );
    res.json({
      ok: Boolean(record),
      id: record?.id || id || '',
      hasWebPush: Boolean(record?.subscription?.endpoint),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to subscribe';
    res.status(400).json({ error: message });
  }
});

pushRouter.post('/push/sync', async (req: Request, res: Response) => {
  try {
    const { id, subscription, config } = req.body || {};
    if (!id) {
      res.status(400).json({ error: 'Missing device id' });
      return;
    }
    const record = await upsertSubscriber(
      { id, subscription, config },
      (sym, tf) => fetchNormalizedChart(sym, tf)
    );
    res.json({
      ok: Boolean(record),
      id: record?.id || id,
      hasWebPush: Boolean(record?.subscription?.endpoint),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to sync alert config';
    res.status(400).json({ error: message });
  }
});

pushRouter.post('/push/unsubscribe', (req: Request, res: Response) => {
  const idOrEndpoint = String(req.body?.id || req.body?.endpoint || '');
  if (idOrEndpoint) {
    removeSubscriber(idOrEndpoint);
  }
  res.json({ ok: true });
});

pushRouter.post('/push/test', async (req: Request, res: Response) => {
  const { id, symbolName } = req.body || {};
  if (!id) {
    res.status(400).json({ ok: false, error: 'Missing device id' });
    return;
  }
  const result = await sendTestPushToSubscriber(String(id), String(symbolName || 'Devansh'));
  res.json(result);
});
