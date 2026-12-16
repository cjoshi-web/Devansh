import {
  ALLOWED_RANGES,
  DEFAULT_RANGE_BY_INTERVAL,
  INTERVAL_REGEX,
  SYMBOL_REGEX,
  YAHOO_HEADERS,
  YAHOO_HOSTS,
} from '../config/constants.js';
import { resolveSymbolAlias } from '../config/symbolAliases.js';

export type SessionPhase = 'pre' | 'regular' | 'post';

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sessionPhase?: SessionPhase;
}

export interface IntervalPlan {
  normalized: string;
  sourceInterval: string;
  count: number;
  unit: string;
  needsResample: boolean;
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

  for (const r of regularRanges) {
    if (timeSec >= r.start && timeSec < r.end) return 'regular';
  }
  for (const r of preRanges) {
    if (timeSec >= r.start && timeSec < r.end) return 'pre';
  }
  for (const r of postRanges) {
    if (timeSec >= r.start && timeSec < r.end) return 'post';
  }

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

    if (refPre && inModWindow(barMod, toMod(refPre.start), toMod(refPre.end))) return 'pre';
    if (refPost && inModWindow(barMod, toMod(refPost.start), toMod(refPost.end))) return 'post';

    if (regStartMod < regEndMod) {
      return barMod < regStartMod ? 'pre' : 'post';
    }
  }

  return 'regular';
}

export function resolveIntervalPlan(rawInterval: string): IntervalPlan | null {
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
  if (unit === 'h') return { normalized, sourceInterval: '1h', count, unit, needsResample: true };
  if (unit === 'd') return { normalized, sourceInterval: '1d', count, unit, needsResample: true };
  if (unit === 'wk') return { normalized, sourceInterval: '1wk', count, unit, needsResample: true };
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
      const bucketKey = `${d.getUTCFullYear()}:${Math.floor(d.getUTCMonth() / count)}`;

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

export async function fetchYahooWithFallback(pathAndQuery: string): Promise<any> {
  let lastError: unknown = null;

  for (const host of YAHOO_HOSTS) {
    try {
      const response = await fetch(`${host}${pathAndQuery}`, { headers: YAHOO_HEADERS });
      if (response.ok) return await response.json();
      lastError = new Error(`Upstream HTTP ${response.status}`);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Yahoo Finance request failed');
}

function normalizeYahooChart(rawJson: any, symbol: string, plan: IntervalPlan) {
  const result = rawJson?.chart?.result?.[0];
  if (!result) {
    throw new Error(rawJson?.chart?.error?.description || 'Symbol data not found');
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

export async function fetchNormalizedChart(symbol: string, rawInterval: string, requestedRange = '') {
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

export async function searchYahooSymbols(query: string) {
  let searchTarget = query;
  const alias = resolveSymbolAlias(query);
  if (alias && alias !== query) {
    searchTarget = alias;
  }

  const pathAndQuery = `/v1/finance/search?q=${encodeURIComponent(
    searchTarget
  )}&quotesCount=16&newsCount=0&listsCount=0`;

  const raw = await fetchYahooWithFallback(pathAndQuery);
  const quotes = Array.isArray(raw?.quotes) ? raw.quotes : [];
  return quotes
    .filter((item: any) => item && item.symbol)
    .map((item: any) => ({
      symbol: String(item.symbol),
      name: String(item.shortname || item.longname || item.symbol),
      exchange: String(item.exchDisp || item.exchange || ''),
      type: String(item.typeDisp || item.quoteType || ''),
    }));
}
