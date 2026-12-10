import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  getVapidPublicKey,
  removeSubscriber,
  sendTestPushToSubscriber,
  startBackgroundAlertMonitor,
  upsertSubscriber,
} from './serverPush.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_RANGES = new Set([
  '1d',
  '5d',
  '1mo',
  '3mo',
  '6mo',
  '1y',
  '2y',
  '5y',
  '10y',
  'max',
]);

const DEFAULT_RANGE_BY_INTERVAL: Record<string, string> = {
  '1m': '5d',
  '2m': '1mo',
  '5m': '1mo',
  '15m': '1mo',
  '30m': '1mo',
  '60m': '6mo',
  '1h': '6mo',
  '1d': '5y',
  '1wk': '10y',
  '1mo': 'max',
};

const SYMBOL_REGEX = /^[A-Za-z0-9.^=\-_]{1,30}$/;
const INTERVAL_REGEX = /^(\d{1,3})(m|h|d|wk|mo)$/;

const SYMBOL_ALIASES: Record<string, string> = {
  // Commodities
  'XAUUSD': 'GC=F',
  'XAU': 'GC=F',
  'GOLD': 'GC=F',
  'GC': 'GC=F',
  'XAGUSD': 'SI=F',
  'XAG': 'SI=F',
  'SILVER': 'SI=F',
  'SI': 'SI=F',
  'CRUDE': 'CL=F',
  'CRUDEOIL': 'CL=F',
  'WTI': 'CL=F',
  'OIL': 'CL=F',
  'CL': 'CL=F',
  'NATGAS': 'NG=F',
  'NATURALGAS': 'NG=F',
  'GAS': 'NG=F',
  'COPPER': 'HG=F',

  // Indices
  'NIFTY': '^NSEI',
  'NIFTY50': '^NSEI',
  'NSEI': '^NSEI',
  'BANKNIFTY': '^NSEBANK',
  'NIFTYBANK': '^NSEBANK',
  'NSEBANK': '^NSEBANK',
  'FINNIFTY': 'NIFTY_FIN_SERVICE.NS',
  'MIDCPNIFTY': '^NSEMDCP50',
  'SENSEX': '^BSESN',
  'BSESN': '^BSESN',
  'BSE': '^BSESN',
  'DOW': '^DJI',
  'DJI': '^DJI',
  'US30': '^DJI',
  'SPX': '^GSPC',
  'SP500': '^GSPC',
  'US500': '^GSPC',
  'NASDAQ': '^IXIC',
  'NDX': '^IXIC',
  'NAS100': '^IXIC',
  'US100': '^IXIC',

  // Crypto
  'BTC': 'BTC-USD',
  'BTCUSD': 'BTC-USD',
  'BITCOIN': 'BTC-USD',
  'ETH': 'ETH-USD',
  'ETHUSD': 'ETH-USD',
  'ETHEREUM': 'ETH-USD',
  'SOL': 'SOL-USD',
  'SOLUSD': 'SOL-USD',
  'SOLANA': 'SOL-USD',

  // Currencies
  'USDINR': 'USDINR=X',
  'EURUSD': 'EURUSD=X',
  'GBPUSD': 'GBPUSD=X',

  // Indian Stocks
  'RELIANCE': 'RELIANCE.NS',
  'RIL': 'RELIANCE.NS',
  'TCS': 'TCS.NS',
  'HDFCBANK': 'HDFCBANK.NS',
  'HDFC': 'HDFCBANK.NS',
  'ICICIBANK': 'ICICIBANK.NS',
  'ICICI': 'ICICIBANK.NS',
  'SBIN': 'SBIN.NS',
  'SBI': 'SBIN.NS',
  'INFY': 'INFY.NS',
  'INFOSYS': 'INFY.NS',
  'BHARTIARTL': 'BHARTIARTL.NS',
  'AIRTEL': 'BHARTIARTL.NS',
  'TATAMOTORS': 'TATAMOTORS.NS',
  'TATASTEEL': 'TATASTEEL.NS',
  'ITC': 'ITC.NS',
  'KOTAKBANK': 'KOTAKBANK.NS',
  'KOTAK': 'KOTAKBANK.NS',
  'LT': 'LT.NS',
  'LARSEN': 'LT.NS',
  'AXISBANK': 'AXISBANK.NS',
  'AXIS': 'AXISBANK.NS',
  'MARUTI': 'MARUTI.NS',
  'BAJFINANCE': 'BAJFINANCE.NS',
  'ASIANPAINT': 'ASIANPAINT.NS',
  'TITAN': 'TITAN.NS',

  // US Stocks
  'APPLE': 'AAPL',
  'MICROSOFT': 'MSFT',
  'NVIDIA': 'NVDA',
  'TESLA': 'TSLA',
  'GOOGLE': 'GOOGL',
  'ALPHABET': 'GOOGL',
  'AMAZON': 'AMZN',
  'META': 'META',
};

function resolveSymbolAlias(sym: string): string {
  if (!sym) return '';
  const clean = String(sym).trim().toUpperCase();
  if (SYMBOL_ALIASES[clean]) return SYMBOL_ALIASES[clean];
  const noSpace = clean.replace(/[\s\-_/]/g, '');
  if (SYMBOL_ALIASES[noSpace]) return SYMBOL_ALIASES[noSpace];
  return sym.trim();
}

const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

type SessionPhase = 'pre' | 'regular' | 'post';

interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sessionPhase?: SessionPhase;
}

interface TradingPeriodRange {
  start: number;
  end: number;
}

function flattenTradingPeriods(raw: unknown): TradingPeriodRange[] {
  if (!Array.isArray(raw)) return [];
  const out: TradingPeriodRange[] = [];
  const stack: unknown[] = [...raw];
  while (stack.length > 0) {
    const item = stack.shift();
    if (Array.isArray(item)) {
      stack.push(...item);
    } else if (
      item &&
      typeof item === 'object' &&
      Number.isFinite((item as TradingPeriodRange).start) &&
      Number.isFinite((item as TradingPeriodRange).end)
    ) {
      out.push({
        start: Number((item as TradingPeriodRange).start),
        end: Number((item as TradingPeriodRange).end),
      });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

function inModWindow(modSec: number, startMod: number, endMod: number): boolean {
  if (startMod === endMod) return false;
  if (startMod < endMod) {
    return modSec >= startMod && modSec < endMod;
  }
  return modSec >= startMod || modSec < endMod;
}

function resolveSessionPhase(
  timeSec: number,
  gmtOffsetSeconds: number,
  meta: any,
  isIntraday: boolean
): SessionPhase {
  if (!isIntraday) return 'regular';

  const symbol = String(meta?.symbol || '').toUpperCase();
  const exchange = String(meta?.exchangeName || meta?.fullExchangeName || '').toUpperCase();
  if (
    exchange === 'CCC' ||
    exchange.includes('CRYPTO') ||
    /-(USD|USDT|USDC|EUR|BTC|ETH|INR)$/i.test(symbol)
  ) {
    return 'regular';
  }

  const tp = meta?.tradingPeriods || {};
  const regularRanges = flattenTradingPeriods(tp.regular);
  const preRanges = flattenTradingPeriods(tp.pre);
  const postRanges = flattenTradingPeriods(tp.post);

  const ctp = meta?.currentTradingPeriod || {};
  const refRegular =
    (ctp.regular && Number.isFinite(ctp.regular.start) && Number.isFinite(ctp.regular.end)
      ? ctp.regular
      : null) || regularRanges.at(-1);

  if (refRegular && refRegular.end - refRegular.start >= 82800) {
    return 'regular';
  }

  // 1. Exact Unix range check against recent Yahoo tradingPeriods
  for (const r of regularRanges) {
    if (timeSec >= r.start && timeSec < r.end) return 'regular';
  }
  for (const r of preRanges) {
    if (timeSec >= r.start && timeSec < r.end) return 'pre';
  }
  for (const r of postRanges) {
    if (timeSec >= r.start && timeSec < r.end) return 'post';
  }

  // 2. Fallback to exchange-local time-of-day windows for historical bars older than tradingPeriods
  const toMod = (sec: number) => (((sec + gmtOffsetSeconds) % 86400) + 86400) % 86400;
  const barMod = toMod(timeSec);

  const refPre =
    (ctp.pre && Number.isFinite(ctp.pre.start) && Number.isFinite(ctp.pre.end) ? ctp.pre : null) ||
    preRanges.at(-1);
  const refPost =
    (ctp.post && Number.isFinite(ctp.post.start) && Number.isFinite(ctp.post.end) ? ctp.post : null) ||
    postRanges.at(-1);

  if (refRegular) {
    const regStartMod = toMod(refRegular.start);
    const regEndMod = toMod(refRegular.end);
    if (inModWindow(barMod, regStartMod, regEndMod)) return 'regular';

    if (refPre) {
      const preStartMod = toMod(refPre.start);
      const preEndMod = toMod(refPre.end);
      if (inModWindow(barMod, preStartMod, preEndMod)) return 'pre';
    }
    if (refPost) {
      const postStartMod = toMod(refPost.start);
      const postEndMod = toMod(refPost.end);
      if (inModWindow(barMod, postStartMod, postEndMod)) return 'post';
    }

    if (regStartMod < regEndMod) {
      return barMod < regStartMod ? 'pre' : 'post';
    }
  }

  return 'regular';
}

function resolveIntervalPlan(rawInterval: string) {
  const cleaned = rawInterval.trim().toLowerCase();
  const match = INTERVAL_REGEX.exec(cleaned);
  if (!match) return null;

  const count = Number(match[1]);
  const unit = match[2];

  if (unit === 'm' && (count < 1 || count > 240)) return null;
  if (unit === 'h' && (count < 1 || count > 24)) return null;
  if (unit === 'd' && (count < 1 || count > 30)) return null;
  if (unit === 'wk' && (count < 1 || count > 52)) return null;
  if (unit === 'mo' && (count < 1 || count > 12)) return null;

  const normalized = `${count}${unit}`;

  // Native Yahoo intervals
  if (unit === 'm' && [1, 2, 5, 15, 30].includes(count)) {
    return { normalized, sourceInterval: normalized, count, unit, needsResample: false };
  }
  if (unit === 'h' && count === 1) {
    return { normalized, sourceInterval: '1h', count, unit, needsResample: false };
  }
  if ((unit === 'd' || unit === 'wk' || unit === 'mo') && count === 1) {
    return { normalized, sourceInterval: normalized, count, unit, needsResample: false };
  }

  // Resample plan for custom/TradingView intervals
  if (unit === 'm') {
    if (count % 30 === 0) return { normalized, sourceInterval: '30m', count, unit, needsResample: true };
    if (count % 15 === 0) return { normalized, sourceInterval: '15m', count, unit, needsResample: true };
    if (count % 5 === 0) return { normalized, sourceInterval: '5m', count, unit, needsResample: true };
    if (count % 2 === 0) return { normalized, sourceInterval: '2m', count, unit, needsResample: true };
    return { normalized, sourceInterval: '1m', count, unit, needsResample: true };
  }
  if (unit === 'h') {
    return { normalized, sourceInterval: '1h', count, unit, needsResample: true };
  }
  if (unit === 'd') {
    return { normalized, sourceInterval: '1d', count, unit, needsResample: true };
  }
  if (unit === 'wk') {
    return { normalized, sourceInterval: '1wk', count, unit, needsResample: true };
  }
  return { normalized, sourceInterval: '1mo', count, unit, needsResample: true };
}

function resampleCandles(
  candles: Candle[],
  count: number,
  unit: string,
  gmtOffsetSeconds: number
): Candle[] {
  if (!candles.length || count <= 1) return candles;

  const grouped: Candle[] = [];

  if (unit === 'm' || unit === 'h') {
    const stepSec = unit === 'm' ? count * 60 : count * 3600;
    let currentDayPhaseKey = '';
    let phaseAnchorTime = 0;
    let currentBucketKey = '';
    let bucket: Candle | null = null;

    for (const c of candles) {
      const dayKey = Math.floor((c.time + gmtOffsetSeconds) / 86400);
      const phase = c.sessionPhase || 'regular';
      const dayPhaseKey = `${dayKey}:${phase}`;
      if (dayPhaseKey !== currentDayPhaseKey) {
        currentDayPhaseKey = dayPhaseKey;
        phaseAnchorTime = c.time;
      }
      const idx = Math.floor((c.time - phaseAnchorTime) / stepSec);
      const bucketKey = `${dayPhaseKey}:${idx}`;

      if (!bucket || bucketKey !== currentBucketKey) {
        if (bucket) grouped.push(bucket);
        currentBucketKey = bucketKey;
        bucket = { ...c, sessionPhase: phase };
      } else {
        bucket.high = Math.max(bucket.high, c.high);
        bucket.low = Math.min(bucket.low, c.low);
        bucket.close = c.close;
        bucket.volume += c.volume;
      }
    }
    if (bucket) grouped.push(bucket);
    return grouped;
  }

  if (unit === 'mo') {
    let currentBucketKey = '';
    let bucket: Candle | null = null;

    for (const c of candles) {
      const d = new Date((c.time + gmtOffsetSeconds) * 1000);
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth();
      const periodIndex = Math.floor(month / count);
      const bucketKey = `${year}:${periodIndex}`;

      if (!bucket || bucketKey !== currentBucketKey) {
        if (bucket) grouped.push(bucket);
        currentBucketKey = bucketKey;
        bucket = { ...c };
      } else {
        bucket.high = Math.max(bucket.high, c.high);
        bucket.low = Math.min(bucket.low, c.low);
        bucket.close = c.close;
        bucket.volume += c.volume;
      }
    }
    if (bucket) grouped.push(bucket);
    return grouped;
  }

  // For Nd and Nwk: group in chunks of `count` bars
  for (let i = 0; i < candles.length; i += count) {
    const chunk = candles.slice(i, i + count);
    const first = chunk[0];
    const last = chunk[chunk.length - 1];
    let high = first.high;
    let low = first.low;
    let volume = 0;
    for (const item of chunk) {
      if (item.high > high) high = item.high;
      if (item.low < low) low = item.low;
      volume += item.volume;
    }
    grouped.push({
      time: first.time,
      open: first.open,
      high,
      low,
      close: last.close,
      volume,
    });
  }

  return grouped;
}

async function fetchYahooWithFallback(pathAndQuery: string): Promise<any> {
  const hosts = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
  let lastError: unknown = null;

  for (const host of hosts) {
    try {
      const response = await fetch(`${host}${pathAndQuery}`, {
        headers: YAHOO_HEADERS,
      });
      if (response.ok) {
        return await response.json();
      }
      lastError = new Error(`Upstream HTTP ${response.status}`);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Yahoo Finance request failed');
}

function normalizeYahooChart(rawJson: any, symbol: string, plan: NonNullable<ReturnType<typeof resolveIntervalPlan>>) {
  const result = rawJson?.chart?.result?.[0];
  if (!result) {
    const apiError = rawJson?.chart?.error?.description || 'Symbol data not found';
    throw new Error(apiError);
  }

  const meta = result.meta || {};
  const timestamps: unknown[] = Array.isArray(result.timestamp) ? result.timestamp : [];
  const quote = result.indicators?.quote?.[0] || {};
  const opens = quote.open || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const closes = quote.close || [];
  const volumes = quote.volume || [];

  const seenTimes = new Set<number>();
  const rawCandles: Candle[] = [];

  const rawGmtOffset = Number(meta.gmtoffset ?? 0);
  const safeGmtOffset = Number.isFinite(rawGmtOffset) ? rawGmtOffset : 0;
  const isIntraday = plan.unit === 'm' || plan.unit === 'h';

  for (let i = 0; i < timestamps.length; i++) {
    if (
      timestamps[i] == null ||
      opens[i] == null ||
      highs[i] == null ||
      lows[i] == null ||
      closes[i] == null
    ) {
      continue;
    }

    const time = Number(timestamps[i]);
    const open = Number(opens[i]);
    const high = Number(highs[i]);
    const low = Number(lows[i]);
    const close = Number(closes[i]);
    const volume = Number(volumes[i] || 0);

    if (
      !Number.isFinite(time) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      high <= 0 ||
      low <= 0 ||
      close <= 0
    ) {
      continue;
    }

    if (seenTimes.has(time)) continue;
    seenTimes.add(time);

    rawCandles.push({
      time,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume: Number.isFinite(volume) ? volume : 0,
      sessionPhase: resolveSessionPhase(time, safeGmtOffset, meta, isIntraday),
    });
  }

  rawCandles.sort((a, b) => a.time - b.time);

  const candles = plan.needsResample
    ? resampleCandles(rawCandles, plan.count, plan.unit, safeGmtOffset)
    : rawCandles;

  const prevClose = Number(
    meta.previousClose ??
      meta.regularMarketPreviousClose ??
      (rawCandles.length >= 2 ? rawCandles[rawCandles.length - 2].close : meta.chartPreviousClose ?? 0)
  );

  return {
    provider: 'yahoo',
    symbol: meta.symbol || symbol,
    name: meta.shortName || meta.longName || meta.symbol || symbol,
    exchange: meta.fullExchangeName || meta.exchangeName || '',
    currency: meta.currency || '',
    interval: plan.normalized,
    gmtOffsetSeconds: safeGmtOffset,
    regularMarketPrice: Number(meta.regularMarketPrice ?? (candles.at(-1)?.close || 0)),
    previousClose: Number.isFinite(prevClose) ? prevClose : 0,
    candles,
  };
}

async function fetchNormalizedChart(symbol: string, rawInterval: string, requestedRange = '') {
  if (!SYMBOL_REGEX.test(symbol)) {
    throw new Error('Invalid symbol format');
  }

  const plan = resolveIntervalPlan(rawInterval);
  if (!plan) {
    throw new Error('Unsupported interval format');
  }

  const range = ALLOWED_RANGES.has(requestedRange)
    ? requestedRange
    : DEFAULT_RANGE_BY_INTERVAL[plan.sourceInterval] || '1y';

  const includePrePost = plan.unit === 'm' || plan.unit === 'h';
  const pathAndQuery = `/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=${encodeURIComponent(plan.sourceInterval)}&range=${encodeURIComponent(
    range
  )}&includePrePost=${includePrePost}`;

  const raw = await fetchYahooWithFallback(pathAndQuery);
  return normalizeYahooChart(raw, symbol, plan);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/chart', async (req: Request, res: Response) => {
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

  app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    res.json({ publicKey: getVapidPublicKey() });
  });

  app.post('/api/push/subscribe', async (req: Request, res: Response) => {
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

  app.post('/api/push/sync', async (req: Request, res: Response) => {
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

  app.post('/api/push/unsubscribe', (req: Request, res: Response) => {
    const idOrEndpoint = String(req.body?.id || req.body?.endpoint || '');
    if (idOrEndpoint) {
      removeSubscriber(idOrEndpoint);
    }
    res.json({ ok: true });
  });

  app.post('/api/push/test', async (req: Request, res: Response) => {
    const { id, symbolName } = req.body || {};
    if (!id) {
      res.status(400).json({ ok: false, error: 'Missing device id' });
      return;
    }
    const result = await sendTestPushToSubscriber(String(id), String(symbolName || 'Devansh'));
    res.json(result);
  });

  app.get('/api/search', async (req: Request, res: Response) => {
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

    let searchTarget = query;
    const alias = resolveSymbolAlias(query);
    if (alias && alias !== query) {
      searchTarget = alias;
    }

    const pathAndQuery = `/v1/finance/search?q=${encodeURIComponent(
      searchTarget
    )}&quotesCount=16&newsCount=0&listsCount=0`;

    try {
      const raw = await fetchYahooWithFallback(pathAndQuery);
      const quotes = Array.isArray(raw?.quotes) ? raw.quotes : [];
      const results = quotes
        .filter((item: any) => item && item.symbol)
        .map((item: any) => ({
          symbol: String(item.symbol),
          name: String(item.shortname || item.longname || item.symbol),
          exchange: String(item.exchDisp || item.exchange || ''),
          type: String(item.typeDisp || item.quoteType || ''),
        }));
      res.json({ provider: 'yahoo', results });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Search failed';
      res.status(502).json({ error: message, results: [] });
    }
  });

  app.use(express.static(path.resolve(__dirname, 'public')));

  if (!IS_PROD) {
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
