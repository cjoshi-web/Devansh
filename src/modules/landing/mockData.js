/**
 * Deterministic illustrative price data, symbol configs, and theme presets
 * used solely for the public landing page interactive previews.
 */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SYMBOLS = {
  NIFTY: {
    code: 'NIFTY 50',
    exchange: 'NSE',
    timeframe: '30m',
    base: 24420,
    volatility: 26,
    drift: 4.8,
    brick: 24,
    decimals: 2,
    seed: 1019,
  },
  BANKNIFTY: {
    code: 'BANKNIFTY',
    exchange: 'NSE',
    timeframe: '30m',
    base: 52180,
    volatility: 62,
    drift: 9.2,
    brick: 55,
    decimals: 2,
    seed: 2047,
  },
  XAUUSD: {
    code: 'XAUUSD',
    exchange: 'COMEX',
    timeframe: '15m',
    base: 2678.5,
    volatility: 3.4,
    drift: 0.45,
    brick: 3.2,
    decimals: 2,
    seed: 3083,
  },
  BTCUSD: {
    code: 'BTCUSD',
    exchange: 'CRYPTO',
    timeframe: '15m',
    base: 93840,
    volatility: 185,
    drift: 28,
    brick: 160,
    decimals: 1,
    seed: 4099,
  },
};

export const THEME_PRESETS = {
  obsidian: {
    name: 'Obsidian Gold',
    mode: 'Dark',
    bg: '#070b12',
    surface: '#0d1320',
    border: 'rgba(148, 163, 184, 0.16)',
    grid: 'rgba(148, 163, 184, 0.08)',
    text: '#e2e8f0',
    muted: '#94a3b8',
    accent: '#eab308',
    up: '#06b6d4',
    down: '#ea580c',
  },
  daylight: {
    name: 'Daylight Pro',
    mode: 'Light',
    bg: '#f8fafc',
    surface: '#ffffff',
    border: 'rgba(15, 23, 42, 0.12)',
    grid: 'rgba(15, 23, 42, 0.06)',
    text: '#0f172a',
    muted: '#475569',
    accent: '#b45309',
    up: '#0d9488',
    down: '#dc2626',
  },
  midnight: {
    name: 'Midnight Terminal',
    mode: 'Dark',
    bg: '#050914',
    surface: '#0a1226',
    border: 'rgba(99, 149, 255, 0.18)',
    grid: 'rgba(99, 149, 255, 0.08)',
    text: '#dbeafe',
    muted: '#8da2c7',
    accent: '#38bdf8',
    up: '#22c55e',
    down: '#f43f5e',
  },
  oled: {
    name: 'OLED Pure Black',
    mode: 'Dark',
    bg: '#000000',
    surface: '#09090b',
    border: 'rgba(255, 255, 255, 0.14)',
    grid: 'rgba(255, 255, 255, 0.07)',
    text: '#f4f4f5',
    muted: '#a1a1aa',
    accent: '#eab308',
    up: '#10b981',
    down: '#ef4444',
  },
};

function generateOhlcSeries(cfg, count = 64) {
  const rand = mulberry32(cfg.seed);
  const bars = [];
  let price = cfg.base;
  let trend = 1;
  const startMinutes = 9 * 60 + 15;
  const stepMin = cfg.timeframe === '15m' ? 15 : 30;

  for (let i = 0; i < count; i++) {
    if (i % 13 === 7) trend = rand() > 0.36 ? 1 : -1;
    const wave = Math.sin(i * 0.24) * cfg.volatility * 0.48;
    const shock = (rand() - 0.47) * cfg.volatility * 1.65;
    const delta = cfg.drift * 0.42 * trend + wave + shock;
    const open = price;
    const close = open + delta;
    const wickUp = rand() * cfg.volatility * 0.72;
    const wickDn = rand() * cfg.volatility * 0.72;
    const high = Math.max(open, close) + wickUp;
    const low = Math.min(open, close) - wickDn;
    const volume = Math.round((0.45 + rand() * 1.45 + Math.abs(delta) / cfg.volatility) * 1200);
    const totalMin = startMinutes + i * stepMin;
    const dayOffset = Math.floor(totalMin / (24 * 60));
    const hh = String(Math.floor((totalMin % (24 * 60)) / 60)).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');

    const levels = [];
    const rows = 5;
    const span = Math.max(high - low, cfg.volatility * 0.5);
    let maxVol = -1;
    let pocIdx = 2;
    for (let r = 0; r < rows; r++) {
      const bid = Math.round((20 + rand() * 190) * (close < open ? 1.28 : 0.88));
      const ask = Math.round((20 + rand() * 190) * (close >= open ? 1.32 : 0.85));
      const lv = bid + ask;
      if (lv > maxVol) {
        maxVol = lv;
        pocIdx = r;
      }
      levels.push({ price: low + (span * (r + 0.5)) / rows, bid, ask });
    }

    bars.push({
      index: i,
      label: dayOffset > 0 ? `D${dayOffset + 1} ${hh}:${mm}` : `${hh}:${mm}`,
      shortLabel: `${hh}:${mm}`,
      open,
      high,
      low,
      close,
      volume,
      levels,
      pocIdx,
    });
    price = close;
  }
  return bars;
}

function generateRenkoBricks(bars, brickSize, targetCount = 46) {
  const bricks = [];
  if (!bars.length) return bricks;
  let anchor = Math.round(bars[0].open / brickSize) * brickSize;
  let dir = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    for (const px of [b.open, b.low, b.high, b.close]) {
      while (px >= anchor + (dir === -1 ? brickSize * 2 : brickSize)) {
        const open = dir === -1 ? anchor + brickSize : anchor;
        const close = open + brickSize;
        bricks.push({
          open,
          close,
          high: close + brickSize * 0.12,
          low: open - brickSize * (dir === -1 ? 0.35 : 0.14),
          up: true,
          reversed: dir === -1,
          shortLabel: b.shortLabel,
          label: b.label,
        });
        anchor = close;
        dir = 1;
      }
      while (px <= anchor - (dir === 1 ? brickSize * 2 : brickSize)) {
        const open = dir === 1 ? anchor - brickSize : anchor;
        const close = open - brickSize;
        bricks.push({
          open,
          close,
          high: open + brickSize * (dir === 1 ? 0.35 : 0.14),
          low: close - brickSize * 0.12,
          up: false,
          reversed: dir === 1,
          shortLabel: b.shortLabel,
          label: b.label,
        });
        anchor = close;
        dir = -1;
      }
    }
  }
  return bricks.slice(-targetCount);
}

export function computeEma(values, period) {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

export function computeRsi(values, period = 10) {
  const out = [];
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 0; i < values.length; i++) {
    if (i === 0) {
      out.push(50);
      continue;
    }
    const diff = values[i] - values[i - 1];
    const gain = Math.max(diff, 0);
    const loss = Math.max(-diff, 0);
    if (i <= period) {
      avgGain += gain / period;
      avgLoss += loss / period;
      out.push(50);
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      out.push(100 - 100 / (1 + rs));
    }
  }
  return out;
}

export function formatNum(val, decimals = 2) {
  if (!Number.isFinite(val)) return '—';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

const SERIES_CACHE = {};

export function getSymbolData(key) {
  if (!SERIES_CACHE[key]) {
    const cfg = SYMBOLS[key] || SYMBOLS.NIFTY;
    const candles = generateOhlcSeries(cfg, 68);
    const renko = generateRenkoBricks(
      generateOhlcSeries({ ...cfg, volatility: cfg.volatility * 1.12 }, 150),
      cfg.brick,
      44
    );
    SERIES_CACHE[key] = { cfg, candles, renko };
  }
  return SERIES_CACHE[key];
}
