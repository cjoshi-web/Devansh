/**
 * Cloudflare Worker: Market Data & Stock Search API
 * Default provider: Yahoo Finance (supports all TradingView & custom resampled intervals)
 *
 * Routes:
 *   GET /api/chart?symbol=^NSEI&interval=1d&range=5y
 *   GET /api/search?q=RELIANCE
 */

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

const DEFAULT_RANGE_BY_INTERVAL = {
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

const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

function resolveIntervalPlan(rawInterval) {
  const cleaned = String(rawInterval || '').trim().toLowerCase();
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

  if (unit === 'm' && [1, 2, 5, 15, 30].includes(count)) {
    return { normalized, sourceInterval: normalized, count, unit, needsResample: false };
  }
  if (unit === 'h' && count === 1) {
    return { normalized, sourceInterval: '1h', count, unit, needsResample: false };
  }
  if ((unit === 'd' || unit === 'wk' || unit === 'mo') && count === 1) {
    return { normalized, sourceInterval: normalized, count, unit, needsResample: false };
  }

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

function resampleCandles(candles, count, unit, gmtOffsetSeconds) {
  if (!candles.length || count <= 1) return candles;

  const grouped = [];

  if (unit === 'm' || unit === 'h') {
    const stepSec = unit === 'm' ? count * 60 : count * 3600;
    let currentDayKey = -1;
    let dayAnchorTime = 0;
    let currentBucketKey = '';
    let bucket = null;

    for (const c of candles) {
      const dayKey = Math.floor((c.time + gmtOffsetSeconds) / 86400);
      if (dayKey !== currentDayKey) {
        currentDayKey = dayKey;
        dayAnchorTime = c.time;
      }
      const idx = Math.floor((c.time - dayAnchorTime) / stepSec);
      const bucketKey = `${dayKey}:${idx}`;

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

  if (unit === 'mo') {
    let currentBucketKey = '';
    let bucket = null;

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

function jsonResponse(payload, status = 200, cacheSeconds = 0) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (cacheSeconds > 0) {
    headers['Cache-Control'] = `public, max-age=${cacheSeconds}`;
  } else {
    headers['Cache-Control'] = 'no-store';
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

async function fetchYahooWithFallback(pathAndQuery) {
  const hosts = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
  let lastError = null;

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

  throw lastError || new Error('Failed to fetch data from Yahoo Finance');
}

function normalizeYahooChart(rawJson, symbol, plan) {
  const result = rawJson?.chart?.result?.[0];
  if (!result) {
    const apiError = rawJson?.chart?.error?.description || 'Symbol data not found';
    throw new Error(apiError);
  }

  const meta = result.meta || {};
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const quote = result.indicators?.quote?.[0] || {};
  const opens = quote.open || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const closes = quote.close || [];
  const volumes = quote.volume || [];

  const seenTimes = new Set();
  const rawCandles = [];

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
    });
  }

  rawCandles.sort((a, b) => a.time - b.time);

  const gmtOffset = Number(meta.gmtoffset ?? 0);
  const candles = plan.needsResample
    ? resampleCandles(rawCandles, plan.count, plan.unit, Number.isFinite(gmtOffset) ? gmtOffset : 0)
    : rawCandles;

  const prevClose = Number(
    meta.previousClose ??
      meta.regularMarketPreviousClose ??
      (rawCandles.length >= 2 ? rawCandles[rawCandles.length - 2].close : meta.chartPreviousClose ?? 0)
  );

  const safeGmtOffset = Number.isFinite(gmtOffset) ? gmtOffset : 0;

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

async function handleChartRequest(url) {
  const symbol = (url.searchParams.get('symbol') || '^NSEI').trim();
  const rawInterval = (url.searchParams.get('interval') || '1d').trim();
  const requestedRange = (url.searchParams.get('range') || '').trim();
  const provider = (url.searchParams.get('provider') || 'yahoo').trim().toLowerCase();

  if (provider !== 'yahoo') {
    return jsonResponse({ error: 'Unsupported data provider' }, 400);
  }
  if (!SYMBOL_REGEX.test(symbol)) {
    return jsonResponse({ error: 'Invalid symbol format' }, 400);
  }

  const plan = resolveIntervalPlan(rawInterval);
  if (!plan) {
    return jsonResponse({ error: 'Unsupported interval format' }, 400);
  }

  const range = ALLOWED_RANGES.has(requestedRange)
    ? requestedRange
    : DEFAULT_RANGE_BY_INTERVAL[plan.sourceInterval] || '1y';

  const pathAndQuery = `/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=${encodeURIComponent(plan.sourceInterval)}&range=${encodeURIComponent(range)}&includePrePost=false`;

  try {
    const raw = await fetchYahooWithFallback(pathAndQuery);
    const data = normalizeYahooChart(raw, symbol, plan);
    const cacheTtl = plan.unit === 'm' && plan.count <= 5 ? 15 : 60;
    return jsonResponse(data, 200, cacheTtl);
  } catch (err) {
    return jsonResponse(
      { error: err?.message || 'Unable to load chart data from Yahoo Finance' },
      502
    );
  }
}

async function handleSearchRequest(url) {
  const query = (url.searchParams.get('q') || '').trim();
  const provider = (url.searchParams.get('provider') || 'yahoo').trim().toLowerCase();

  if (provider !== 'yahoo') {
    return jsonResponse({ error: 'Unsupported data provider' }, 400);
  }
  if (!query || query.length > 60) {
    return jsonResponse({ results: [] }, 200);
  }

  const pathAndQuery = `/v1/finance/search?q=${encodeURIComponent(
    query
  )}&quotesCount=16&newsCount=0&listsCount=0`;

  try {
    const raw = await fetchYahooWithFallback(pathAndQuery);
    const quotes = Array.isArray(raw?.quotes) ? raw.quotes : [];
    const results = quotes
      .filter((item) => item && item.symbol)
      .map((item) => ({
        symbol: String(item.symbol),
        name: String(item.shortname || item.longname || item.symbol),
        exchange: String(item.exchDisp || item.exchange || ''),
        type: String(item.typeDisp || item.quoteType || ''),
      }));

    return jsonResponse({ provider: 'yahoo', results }, 200, 120);
  } catch (err) {
    return jsonResponse(
      { error: err?.message || 'Search failed', results: [] },
      502
    );
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return jsonResponse({}, 204);
    }

    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/api/chart') {
      return handleChartRequest(url);
    }

    if (request.method === 'GET' && url.pathname === '/api/search') {
      return handleSearchRequest(url);
    }

    if (env && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  },
};
