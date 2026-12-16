import { Router } from 'express';
import type { Request, Response } from 'express';
import { searchYahooSymbols } from '../services/marketData.js';

export const searchRouter = Router();

searchRouter.get('/search', async (req: Request, res: Response) => {
  const query = String(req.query.q || '').trim();
  const provider = String(req.query.provider || 'yahoo').trim().toLowerCase();

  if (provider !== 'yahoo') {
    res.status(400).json({ error: 'Unsupported data provider', results: [] });
    return;
  }
  if (!query || query.length > 60) {
    res.json({ provider: 'yahoo', results: [] });
    return;
  }

  try {
    const results = await searchYahooSymbols(query);
    res.json({ provider: 'yahoo', results });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Search failed';
    res.status(502).json({ error: message, results: [] });
  }
});
