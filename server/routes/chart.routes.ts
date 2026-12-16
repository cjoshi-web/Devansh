import { Router } from 'express';
import type { Request, Response } from 'express';
import { SYMBOL_REGEX } from '../config/constants.js';
import { resolveSymbolAlias } from '../config/symbolAliases.js';
import { fetchNormalizedChart, resolveIntervalPlan } from '../services/marketData.js';

export const chartRouter = Router();

chartRouter.get('/chart', async (req: Request, res: Response) => {
  const rawSymbol = String(req.query.symbol || '^NSEI').trim();
  const symbol = resolveSymbolAlias(rawSymbol);
  const rawInterval = String(req.query.interval || '1d').trim();
  const requestedRange = String(req.query.range || '').trim();
  const provider = String(req.query.provider || 'yahoo').trim().toLowerCase();

  if (provider !== 'yahoo') {
    res.status(400).json({ error: 'Unsupported data provider' });
    return;
  }
  if (!SYMBOL_REGEX.test(symbol)) {
    res.status(400).json({ error: 'Invalid symbol format' });
    return;
  }

  const plan = resolveIntervalPlan(rawInterval);
  if (!plan) {
    res.status(400).json({ error: 'Unsupported interval format' });
    return;
  }

  try {
    const data = await fetchNormalizedChart(symbol, rawInterval, requestedRange);
    res.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch chart data';
    res.status(502).json({ error: message });
  }
});
