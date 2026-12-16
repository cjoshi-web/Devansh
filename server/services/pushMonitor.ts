import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import type * as WebPushType from 'web-push';
import { buildHeikinAshi, buildRenko } from '../../src/modules/chart/chartTypes.js';
import { getIndicatorDefinition } from '../../src/modules/indicators/index.js';
import { getStepSeconds, isIntradayTimeframe } from '../../src/core/timeframes.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof WebPushType;

export interface PushCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sessionPhase?: 'pre' | 'regular' | 'post';
}

export interface ServerChartPayload {
  symbol: string;
  name?: string;
  interval: string;
  gmtOffsetSeconds: number;
  candles: PushCandle[];
}

export interface SubscriberConfig {
  symbol: string;
  interval: string;
  chartType: string;
  renko: Record<string, any>;
  chartSettings: Record<string, any>;
  activeIndicators: Array<{
    id: string;
    instanceId?: string;
    visible?: boolean;
    params?: Record<string, any>;
  }>;
  globalEnabled: boolean;
}

export interface PushSubscriberRecord {
  id: string;
  subscription: WebPushType.PushSubscription;
  config: SubscriberConfig;
  lastSignals: Record<string, string>;
  updatedAt: number;
}

interface PushStoreFile {
  vapidKeys: {
    publicKey: string;
    privateKey: string;
  };
  subscribers: PushSubscriberRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'push-store.json');

let store: PushStoreFile = loadOrInitStore();
let monitorTimer: ReturnType<typeof setInterval> | null = null;
let isScanning = false;

function loadOrInitStore(): PushStoreFile {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed?.vapidKeys?.publicKey && parsed?.vapidKeys?.privateKey) {
        const subs = Array.isArray(parsed.subscribers)
          ? parsed.subscribers.filter((s: any) => Boolean(s?.subscription?.endpoint))
          : [];
        return {
          vapidKeys: parsed.vapidKeys,
          subscribers: subs,
        };
      }
    }
  } catch {
    // Re-initialize on corrupt file
  }

  const keys = webpush.generateVAPIDKeys();
  const initial: PushStoreFile = {
    vapidKeys: {
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
    },
    subscribers: [],
  };
  persistStore(initial);
  return initial;
}

function persistStore(targetStore: PushStoreFile = store) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(targetStore, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Push] Failed to persist push store:', err);
  }
}

try {
  webpush.setVapidDetails(
    'mailto:alerts@devansh-charts.app',
    store.vapidKeys.publicKey,
    store.vapidKeys.privateKey
  );
} catch (err) {
  console.warn('[Push] Failed to configure VAPID details:', err);
}

export function getVapidPublicKey(): string {
  return store.vapidKeys.publicKey;
}

function sanitizeConfig(raw: any): SubscriberConfig {
  const symbol = typeof raw?.symbol === 'string' && raw.symbol.trim() ? raw.symbol.trim() : '^NSEI';
  const interval = typeof raw?.interval === 'string' && raw.interval.trim() ? raw.interval.trim() : '5m';
  const chartType = typeof raw?.chartType === 'string' ? raw.chartType : 'candles';
  return {
    symbol,
    interval,
    chartType,
    renko: raw?.renko && typeof raw.renko === 'object' ? raw.renko : {},
    chartSettings: raw?.chartSettings && typeof raw.chartSettings === 'object' ? raw.chartSettings : {},
    activeIndicators: Array.isArray(raw?.activeIndicators) ? raw.activeIndicators : [],
    globalEnabled: raw?.globalEnabled !== false,
  };
}

function filterCandlesByExtendedHours(
  candles: PushCandle[],
  sessionsCfg: any,
  interval: string
): PushCandle[] {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  if (!isIntradayTimeframe(interval)) return candles;
  const showPre = sessionsCfg?.showPreMarket === true;
  const showPost = sessionsCfg?.showAfterMarket === true;
  if (showPre && showPost) return candles;
  return candles.filter((c) => {
    const phase = c.sessionPhase || 'regular';
    if (phase === 'pre' && !showPre) return false;
    if (phase === 'post' && !showPost) return false;
    return true;
  });
}

function classifySignal(valInfo: any): string | null {
  if (!valInfo) return null;
  if (valInfo.alignmentText === 'BUY' || valInfo.text === 'BUY' || valInfo.allPass === true || valInfo.direction === 1) {
    return 'BUY';
  }
  if (valInfo.alignmentText === 'SELL' || valInfo.text === 'SELL' || valInfo.allPass === false || valInfo.direction === -1) {
    return 'SELL';
  }
  if (valInfo.direction === 0 && (valInfo.text === 'FLAT' || valInfo.text === 'EXIT' || valInfo.alignmentText === 'EXIT')) {
    return 'EXIT';
  }
  return null;
}

function matchesNotifyFilter(signalType: string | null, notifyOn = 'all'): boolean {
  if (!signalType) return false;
  if (notifyOn === 'entries') return signalType === 'BUY' || signalType === 'SELL';
  if (notifyOn === 'exits') return signalType === 'EXIT';
  return true;
}

async function deliverToSubscriber(
  sub: PushSubscriberRecord,
  payload: { title: string; body: string; tag: string; url?: string }
): Promise<{ webPushSent: boolean; expired?: boolean }> {
  if (!sub.subscription?.endpoint) {
    return { webPushSent: false, expired: true };
  }
  try {
    await webpush.sendNotification(sub.subscription, JSON.stringify(payload), {
      TTL: 3600,
      urgency: 'high',
    });
    return { webPushSent: true };
  } catch (err: any) {
    const code = Number(err?.statusCode || 0);
    if (code === 404 || code === 410) {
      return { webPushSent: false, expired: true };
    }
    console.warn('[Push] WebPush delivery warning:', err?.message || err);
    return { webPushSent: false };
  }
}

async function evaluateSubscriber(
  sub: PushSubscriberRecord,
  fetchChart: (symbol: string, interval: string) => Promise<ServerChartPayload>,
  chartCache: Map<string, ServerChartPayload>,
  establishBaselineOnly: boolean
) {
  const cfg = sub.config;
  if (!cfg.globalEnabled || !Array.isArray(cfg.activeIndicators) || cfg.activeIndicators.length === 0) {
    return;
  }

  const getChartCached = async (sym: string, tf: string): Promise<ServerChartPayload | null> => {
    const k = `${sym}::${tf}`;
    if (chartCache.has(k)) return chartCache.get(k)!;
    try {
      const data = await fetchChart(sym, tf);
      chartCache.set(k, data);
      return data;
    } catch {
      return null;
    }
  };

  const mainPayload = await getChartCached(cfg.symbol, cfg.interval);
  if (!mainPayload || !Array.isArray(mainPayload.candles) || mainPayload.candles.length === 0) {
    return;
  }

  const rawCandles = filterCandlesByExtendedHours(
    mainPayload.candles,
    cfg.chartSettings?.sessions,
    cfg.interval
  );
  if (rawCandles.length === 0) return;

  const neededTfs = new Set<string>();
  if (cfg.renko?.boxMode === 'auto_vol' && cfg.interval !== '1d') neededTfs.add('1d');
  if (cfg.renko?.boxMode === 'dr_devendra' && cfg.interval !== '6h') neededTfs.add('6h');

  for (const ind of cfg.activeIndicators) {
    if (ind.visible === false) continue;
    const def: any = getIndicatorDefinition(ind.id);
    if (!def) continue;
    if (typeof def.getRequiredTimeframes === 'function') {
      for (const rtf of def.getRequiredTimeframes(ind.params || {}, cfg.interval)) {
        if (rtf && rtf !== 'chart' && rtf !== cfg.interval) neededTfs.add(rtf);
      }
    }
    const tf = ind.params?.timeframe;
    if (tf && tf !== 'chart' && tf !== cfg.interval) neededTfs.add(tf);
    if (ind.params?.renkoBoxMode === 'auto_vol' && cfg.interval !== '1d') neededTfs.add('1d');
    if (ind.params?.renkoBoxMode === 'dr_devendra' && cfg.interval !== '6h') neededTfs.add('6h');
  }

  const mtfMap = new Map<string, PushCandle[]>();
  await Promise.all(
    [...neededTfs].map(async (tf) => {
      const res = await getChartCached(cfg.symbol, tf);
      if (res?.candles) {
        mtfMap.set(tf, filterCandlesByExtendedHours(res.candles, cfg.chartSettings?.sessions, tf));
      }
    })
  );

  const gmtOffsetSeconds = mainPayload.gmtOffsetSeconds || 0;
  const dailyCandles = cfg.interval === '1d' ? rawCandles : mtfMap.get('1d') || [];
  const sixHourCandles = cfg.interval === '6h' ? rawCandles : mtfMap.get('6h') || [];

  const renkoBuildOpts = {
    ...(cfg.renko || {}),
    dailyCandles,
    sixHourCandles,
    gmtOffsetSeconds,
    stepSeconds: getStepSeconds(cfg.interval),
  };

  const mainRenko = buildRenko(rawCandles, renkoBuildOpts);
  let bars: any[] = rawCandles;
  if (cfg.chartType === 'heikin_ashi') {
    bars = buildHeikinAshi(rawCandles).bars;
  } else if (cfg.chartType === 'renko') {
    bars = mainRenko.bars;
  }

  if (!bars || bars.length === 0) return;
  const lastBar = bars[bars.length - 1];
  const symbolLabel = mainPayload.name || cfg.symbol;

  for (const instance of cfg.activeIndicators) {
    if (instance.visible === false) continue;
    const def: any = getIndicatorDefinition(instance.id);
    if (!def) continue;

    const alertSettings = instance.params?.alerts || { enabled: true, notifyOn: 'all' };
    if (alertSettings.enabled === false) continue;

    const instanceKey = instance.instanceId || instance.id;
    const output = def.calculate(bars, instance.params || {}, {
      chartType: cfg.chartType,
      interval: cfg.interval,
      gmtOffsetSeconds,
      rawCandles,
      renkoBars: mainRenko.bars,
      renkoConfig: cfg.renko || {},
      chartSettings: cfg.chartSettings || {},
      getCandlesForTimeframe: (tf: string) => {
        const resolved = !tf || tf === 'chart' ? cfg.interval : tf;
        return resolved === cfg.interval ? rawCandles : mtfMap.get(resolved) || [];
      },
      buildRenkoForIndicator: (tf: string, renkoOpts: any) => {
        const resolved = !tf || tf === 'chart' ? cfg.interval : tf;
        const src = resolved === cfg.interval ? rawCandles : mtfMap.get(resolved) || [];
        return buildRenko(src, {
          ...(renkoOpts || cfg.renko || {}),
          dailyCandles,
          sixHourCandles,
          gmtOffsetSeconds,
          stepSeconds: getStepSeconds(resolved),
        });
      },
    });

    const valInfo = output?.legendMap?.get(lastBar.time) || output?.latestSummary || null;
    const signalType = classifySignal(valInfo);
    const stateKey = `${cfg.symbol}::${cfg.interval}::${instanceKey}`;
    const prevSignal = sub.lastSignals[stateKey];

    if (prevSignal === undefined || establishBaselineOnly) {
      if (signalType) sub.lastSignals[stateKey] = signalType;
      else if (prevSignal === undefined) sub.lastSignals[stateKey] = '';
      continue;
    }

    if (signalType && signalType !== prevSignal) {
      sub.lastSignals[stateKey] = signalType;
      if (!matchesNotifyFilter(signalType, alertSettings.notifyOn || 'all')) {
        continue;
      }

      const defName = def.name || instance.id.replace(/_/g, ' ').toUpperCase();
      const priceStr = Number.isFinite(lastBar.close) ? lastBar.close.toFixed(2) : '';
      const body = `${symbolLabel} (${cfg.interval}): ${defName} triggered ${signalType}${priceStr ? ` @ ${priceStr}` : ''}`;

      await deliverToSubscriber(sub, {
        title: `${cfg.symbol} ${signalType} Alert`,
        body,
        tag: `devansh-bg-${instanceKey}`,
        url: '/',
      });
    } else if (!signalType && prevSignal !== '') {
      sub.lastSignals[stateKey] = '';
    }
  }
}

export async function upsertSubscriber(
  payload: {
    id?: string;
    subscription?: WebPushType.PushSubscription | null;
    config?: any;
  },
  fetchChart?: (symbol: string, interval: string) => Promise<ServerChartPayload>
): Promise<PushSubscriberRecord | null> {
  const endpointId = payload.subscription?.endpoint
    ? crypto.createHash('sha1').update(payload.subscription.endpoint).digest('hex').slice(0, 16)
    : '';
  const id = String(payload.id || endpointId || crypto.randomUUID()).slice(0, 64);

  let existing = store.subscribers.find(
    (s) => s.id === id || (payload.subscription?.endpoint && s.subscription?.endpoint === payload.subscription.endpoint)
  );

  if (!existing) {
    if (!payload.subscription?.endpoint) {
      return null;
    }
    existing = {
      id,
      subscription: payload.subscription,
      config: sanitizeConfig(payload.config),
      lastSignals: {},
      updatedAt: Date.now(),
    };
    store.subscribers.push(existing);
  } else {
    existing.id = id;
    if (payload.subscription?.endpoint) {
      existing.subscription = payload.subscription;
    }
    if (payload.config) {
      existing.config = sanitizeConfig(payload.config);
    }
    existing.updatedAt = Date.now();
  }

  store.subscribers = store.subscribers.filter((s) => Boolean(s.subscription?.endpoint));

  if (fetchChart) {
    try {
      await evaluateSubscriber(existing, fetchChart, new Map(), true);
    } catch {
      // Non-fatal baseline error
    }
  }

  persistStore();
  return existing;
}

export function removeSubscriber(idOrEndpoint: string) {
  store.subscribers = store.subscribers.filter(
    (s) => s.id !== idOrEndpoint && s.subscription?.endpoint !== idOrEndpoint
  );
  persistStore();
}

export async function sendTestPushToSubscriber(id: string, symbolName = 'Devansh') {
  const sub = store.subscribers.find((s) => s.id === id);
  if (!sub) {
    return { ok: false, webPushSent: false };
  }
  const res = await deliverToSubscriber(sub, {
    title: `${symbolName} Background Push Test`,
    body: `${symbolName}: Background alert verified! Alerts will deliver even when the app is closed.`,
    tag: 'devansh-bg-test',
    url: '/',
  });
  if (res.expired) {
    store.subscribers = store.subscribers.filter((s) => s.id !== id);
    persistStore();
  }
  return { ok: res.webPushSent, webPushSent: res.webPushSent };
}

export function startBackgroundAlertMonitor(
  fetchChart: (symbol: string, interval: string) => Promise<ServerChartPayload>
) {
  if (monitorTimer) clearInterval(monitorTimer);

  const runScan = async () => {
    if (isScanning || store.subscribers.length === 0) return;
    isScanning = true;
    try {
      const chartCache = new Map<string, ServerChartPayload>();
      const expiredIds = new Set<string>();
      let changed = false;

      for (const sub of store.subscribers) {
        if (!sub.subscription?.endpoint) {
          expiredIds.add(sub.id);
          continue;
        }
        try {
          await evaluateSubscriber(sub, fetchChart, chartCache, false);
          changed = true;
        } catch {
          // Continue scanning other subscribers
        }
      }

      if (expiredIds.size > 0) {
        store.subscribers = store.subscribers.filter((s) => !expiredIds.has(s.id));
        changed = true;
      }

      if (changed) {
        persistStore();
      }
    } finally {
      isScanning = false;
    }
  };

  monitorTimer = setInterval(runScan, 30_000);
}
