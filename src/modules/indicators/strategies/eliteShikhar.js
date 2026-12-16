/**
 * Elite Shikhar v1.0.0 (ES) — Complete PineScript v6 Port
 *
 * Includes:
 *   1. Source Data Engine (17 candle/smoothing transforms, chart-independent OHLC)
 *   2. Renko Engine (Daily ATR, Session ATR, Manual ATR, Source Candle ATR, Adaptive ATR%,
 *      Volatility %, Traditional, Log/Fixed %, 15 Instrument Presets, Nice Brick Rounding, Reversal Bricks)
 *   3. Renko Supertrend (linebr Bull/Bear segments, Start Circle Markers, Trend Fill)
 *   4. Source-Based ATR Trailing Line (Static or SD Ratio Multiplier, Freeze Trail, Flip Buffer, 2-Stage Profit Tightening)
 *   5. Kernel Line 1 & 2 (37 MA/Kernel Regression methods) + Crossover + Angle Label
 *   6. Glow Engine (Volume-modulated line + ATR Volatility Glow Band)
 *   7. Signal Engine (BUY / SELL signals from Kernel, ATR Line, Renko ST, or Renko Line)
 *   8. Volume Pressure Candle Opacity
 *   9. 5-Member Weighted SuperTrend Cluster Candle Coloring (Bull/Neutral/Bear gradient)
 *  10. Trade Decision (ADX, RSI, Delta%, Pivot Support/Resistance + HTF Pivots + PDH/PDL/PWH/PWL/PMH/PML)
 *  11. 17 Renko Patterns (1B, 2B, SB, WB, ZZ, MB, ISX, CSX, 1BX, 2BX, SK, SE, 123, RB, FB, BC, BOX)
 *  12. Confirmation Dashboard
 */

import { getIndicatorTimeframeOptions, getStepSeconds } from '../../../core/timeframes.js';
import {
  computeHeikinAshiArrays,
  computeTrueRange,
  frama,
  hma,
  jma,
  kama,
  kernelRegression,
  linreg,
  mcGinley,
  medianSeries,
  rma,
  rsi,
  sma,
  superSmoother,
  t3,
  tema,
  zlema,
} from '../shared/kisMath.js';

const ES_CANDLE_TYPES = [
  'Chart Native — As Displayed',
  'Fast — ZLEMA Candles',
  'Fast — HMA Candles',
  'Fast — TEMA Candles',
  'Fast — SuperSmoother Candles',
  'Balanced — Heikin Ashi Candles',
  'Balanced — Linear Regression Candles',
  'Balanced — Linear Regression Heikin Ashi',
  'Balanced — Kernel Regression Candles',
  'Balanced — McGinley Dynamic Candles',
  'Balanced — JMA Candles',
  'Adaptive — KAMA Candles',
  'Adaptive — FRAMA Candles',
  'Adaptive — VIDYA Candles',
  'Smooth — Median Candles',
  'Smooth — Smoothed Heikin Ashi Candles',
  'Smooth — T3 Candles',
];

const ES_BRICK_SIZE_MODES = [
  'ATR',
  'Volatility %',
  'Traditional',
  'Percentage (Log)',
  'Percentage (Fixed)',
  'Adaptive ATR%',
  'Bank Nifty',
  'Nifty',
  'Sensex',
  'Fin Nifty',
  'Midcap Nifty',
  'Equity',
  'Futures',
  'Options',
  'Forex',
  'Crypto',
  'Gold',
  'Silver',
  'Crude Oil',
  'Natural Gas',
  'Copper',
];

const ES_KERNEL_OPTIONS = [
  'EMA', 'SMA', 'WMA', 'HMA', 'RMA', 'VWMA', 'LSMA', 'ALMA',
  'DEMA', 'TEMA', 'ZLEMA', 'T3', 'KAMA', 'McGinley', 'TMA',
  'SuperSmoother', 'JMA', 'FRAMA', 'VIDYA', 'Median',
  'Triangular', 'Gaussian', 'Epanechnikov', 'Logistic', 'Log Logistic',
  'Cosine', 'Sinc', 'Laplace', 'Quartic', 'Parabolic', 'Exponential',
  'Silverman', 'Cauchy', 'Tent', 'Wave', 'Power', 'Morters',
];

const ES_CLUSTER_MA_OPTIONS = ['SMA', 'EMA', 'LSMA', 'WMA', 'HMA', 'RMA'];

const ES_PAT_MODES = [
  'All Patterns',
  'One-Back',
  'Two-Back',
  'Swing Breakout',
  'Weak Breakout',
  'Zigzag',
  'Multi-Brick',
  'Impulsive Swing Extension',
  'Corrective Swing Extension',
  'One-Back Extension',
  'Two-Back Extension',
  'Strike Back',
  'Swing Engulfing',
  '123 Pullback',
  'Range Breakout',
  'Failed Breakout',
  'Brick Cluster',
  'Rectangle / Box',
];

const PRESET_TABLE = {
  'Bank Nifty': [0.08, 0.10, 0.12, 0.15],
  Nifty: [0.05, 0.07, 0.085, 0.10],
  Sensex: [0.05, 0.07, 0.085, 0.10],
  'Fin Nifty': [0.07, 0.10, 0.12, 0.14],
  'Midcap Nifty': [0.07, 0.10, 0.12, 0.14],
  Equity: [0.15, 0.25, 1.0, 2.0],
  Futures: [0.15, 0.25, 0.50, 1.0],
  Options: [3.0, 3.5, 4.0, 5.0],
  Forex: [0.04, 0.08, 0.16, 0.32],
  Crypto: [0.20, 0.40, 0.80, 1.60],
  Gold: [0.07, 0.14, 0.28, 0.56],
  Silver: [0.12, 0.24, 0.48, 0.96],
  'Crude Oil': [0.12, 0.24, 0.48, 0.96],
  'Natural Gas': [0.25, 0.50, 1.0, 2.0],
  Copper: [0.09, 0.18, 0.36, 0.72],
};

function parseColorRgb(hex) {
  const clean = String(hex || '#000000').replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  if (clean.length >= 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16) || 0,
      g: parseInt(clean.slice(2, 4), 16) || 0,
      b: parseInt(clean.slice(4, 6), 16) || 0,
    };
  }
  return { r: 0, g: 188, b: 212 };
}

function colorWithAlpha(hex, alpha) {
  const { r, g, b } = parseColorRgb(hex);
  const a = Math.max(0, Math.min(1, Number(alpha) || 0));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function lerpColor(hexA, hexB, t, alpha = 1) {
  const clamped = Math.max(0, Math.min(1, t));
  const a = parseColorRgb(hexA);
  const b = parseColorRgb(hexB);
  const r = Math.round(a.r + (b.r - a.r) * clamped);
  const g = Math.round(a.g + (b.g - a.g) * clamped);
  const bl = Math.round(a.b + (b.b - a.b) * clamped);
  if (alpha >= 0.999) {
    return `rgb(${r}, ${g}, ${bl})`;
  }
  return `rgba(${r}, ${g}, ${bl}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function getLocalDayKey(unixSec, gmtOffset) {
  return Math.floor((unixSec + gmtOffset) / 86400);
}

function alignArrayToBars(sourceCandles, sourceValues, targetBars) {
  const out = new Array(targetBars.length).fill(NaN);
  if (!sourceCandles?.length || !targetBars?.length) return out;
  let p = -1;
  for (let i = 0; i < targetBars.length; i++) {
    const targetTime = targetBars[i].realTime ?? targetBars[i].time;
    while (p + 1 < sourceCandles.length && (sourceCandles[p + 1].realTime ?? sourceCandles[p + 1].time) <= targetTime) {
      p++;
    }
    if (p >= 0) out[i] = sourceValues[p];
  }
  return out;
}

function mapRealTimeToDisplayTime(realTime, displayBars) {
  if (!displayBars.length) return null;
  let lo = 0;
  let hi = displayBars.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const midReal = displayBars[mid].realTime ?? displayBars[mid].time;
    if (midReal <= realTime) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return displayBars[best].time;
}

function computeSmoothedHeikinAshi(bars) {
  const n = bars.length;
  const oArr = new Array(n);
  const hArr = new Array(n);
  const lArr = new Array(n);
  const cArr = new Array(n);
  let s1Open = NaN;
  let s1Close = NaN;
  let s2Open = NaN;
  let s2Close = NaN;
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const c1 = (b.open + b.high + b.low + b.close) / 4;
    s1Open = Number.isFinite(s1Open) ? (s1Open + s1Close) / 2 : (b.open + b.close) / 2;
    s1Close = c1;
    const h1 = Math.max(b.high, s1Open, c1);
    const l1 = Math.min(b.low, s1Open, c1);
    const c2 = (s1Open + h1 + l1 + c1) / 4;
    s2Open = Number.isFinite(s2Open) ? (s2Open + s2Close) / 2 : (s1Open + c1) / 2;
    s2Close = c2;
    oArr[i] = s2Open;
    cArr[i] = c2;
    hArr[i] = Math.max(h1, s2Open, c2);
    lArr[i] = Math.min(l1, s2Open, c2);
  }
  return { open: oArr, high: hArr, low: lArr, close: cArr };
}

function computeCandleSourceOHLC(candleType, candleLen, kernelType, rawCandles, displayBars, isDirect) {
  const n = displayBars.length;
  if (candleType === 'Chart Native — As Displayed') {
    return {
      open: displayBars.map((b) => b.open),
      high: displayBars.map((b) => b.high),
      low: displayBars.map((b) => b.low),
      close: displayBars.map((b) => b.close),
    };
  }

  const opens = rawCandles.map((c) => c.open);
  const highs = rawCandles.map((c) => c.high);
  const lows = rawCandles.map((c) => c.low);
  const closes = rawCandles.map((c) => c.close);
  const vols = rawCandles.map((c) => c.volume || 0);
  const len = Math.max(2, Math.floor(candleLen || 9));

  let ro;
  let rh;
  let rl;
  let rc;

  if (candleType.includes('Smoothed Heikin Ashi')) {
    const sha = computeSmoothedHeikinAshi(rawCandles);
    ro = sha.open;
    rh = sha.high;
    rl = sha.low;
    rc = sha.close;
  } else if (candleType.includes('Linear Regression Heikin Ashi')) {
    const ha = computeHeikinAshiArrays(rawCandles);
    ro = linreg(ha.haOpen, len, 0);
    rh = linreg(ha.haHigh, len, 0);
    rl = linreg(ha.haLow, len, 0);
    rc = linreg(ha.haClose, len, 0);
  } else if (candleType.includes('Heikin Ashi')) {
    const ha = computeHeikinAshiArrays(rawCandles);
    ro = ha.haOpen;
    rh = ha.haHigh;
    rl = ha.haLow;
    rc = ha.haClose;
  } else if (candleType.includes('ZLEMA')) {
    ro = zlema(opens, len);
    rh = zlema(highs, len);
    rl = zlema(lows, len);
    rc = zlema(closes, len);
  } else if (candleType.includes('HMA')) {
    ro = hma(opens, len);
    rh = hma(highs, len);
    rl = hma(lows, len);
    rc = hma(closes, len);
  } else if (candleType.includes('TEMA')) {
    ro = tema(opens, len);
    rh = tema(highs, len);
    rl = tema(lows, len);
    rc = tema(closes, len);
  } else if (candleType.includes('SuperSmoother')) {
    ro = superSmoother(opens, len);
    rh = superSmoother(highs, len);
    rl = superSmoother(lows, len);
    rc = superSmoother(closes, len);
  } else if (candleType.includes('Linear Regression')) {
    ro = linreg(opens, len, 0);
    rh = linreg(highs, len, 0);
    rl = linreg(lows, len, 0);
    rc = linreg(closes, len, 0);
  } else if (candleType.includes('Kernel Regression')) {
    ro = kernelRegression(len, kernelType, opens, vols);
    rh = kernelRegression(len, kernelType, highs, vols);
    rl = kernelRegression(len, kernelType, lows, vols);
    rc = kernelRegression(len, kernelType, closes, vols);
  } else if (candleType.includes('McGinley')) {
    ro = mcGinley(opens, len);
    rh = mcGinley(highs, len);
    rl = mcGinley(lows, len);
    rc = mcGinley(closes, len);
  } else if (candleType.includes('JMA')) {
    ro = jma(opens, len);
    rh = jma(highs, len);
    rl = jma(lows, len);
    rc = jma(closes, len);
  } else if (candleType.includes('KAMA')) {
    ro = kama(opens, len);
    rh = kama(highs, len);
    rl = kama(lows, len);
    rc = kama(closes, len);
  } else if (candleType.includes('FRAMA')) {
    ro = frama(opens, len);
    rh = frama(highs, len);
    rl = frama(lows, len);
    rc = frama(closes, len);
  } else if (candleType.includes('VIDYA')) {
    ro = kernelRegression(len, 'VIDYA', opens, vols);
    rh = kernelRegression(len, 'VIDYA', highs, vols);
    rl = kernelRegression(len, 'VIDYA', lows, vols);
    rc = kernelRegression(len, 'VIDYA', closes, vols);
  } else if (candleType.includes('Median')) {
    ro = medianSeries(opens, len);
    rh = medianSeries(highs, len);
    rl = medianSeries(lows, len);
    rc = medianSeries(closes, len);
  } else if (candleType.includes('T3')) {
    ro = t3(opens, len);
    rh = t3(highs, len);
    rl = t3(lows, len);
    rc = t3(closes, len);
  } else {
    ro = opens;
    rh = highs;
    rl = lows;
    rc = closes;
  }

  const fill = (arr, fb) =>
    arr.map((v, i) => (Number.isFinite(v) ? v : fb[i]));
  ro = fill(ro, opens);
  rh = fill(rh, highs);
  rl = fill(rl, lows);
  rc = fill(rc, closes);

  if (isDirect) {
    return { open: ro, high: rh, low: rl, close: rc };
  }
  const ao = alignArrayToBars(rawCandles, ro, displayBars);
  const ah = alignArrayToBars(rawCandles, rh, displayBars);
  const al = alignArrayToBars(rawCandles, rl, displayBars);
  const ac = alignArrayToBars(rawCandles, rc, displayBars);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(ao[i])) ao[i] = displayBars[i].open;
    if (!Number.isFinite(ah[i])) ah[i] = displayBars[i].high;
    if (!Number.isFinite(al[i])) al[i] = displayBars[i].low;
    if (!Number.isFinite(ac[i])) ac[i] = displayBars[i].close;
  }
  return { open: ao, high: ah, low: al, close: ac };
}

function niceBrick(raw, tick) {
  if (!Number.isFinite(raw) || raw <= 0) return raw;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const nice =
    norm <= 1.25 ? 1.0
      : norm <= 1.75 ? 1.5
      : norm <= 2.25 ? 2.0
      : norm <= 2.75 ? 2.5
      : norm <= 3.5 ? 3.0
      : norm <= 4.5 ? 4.0
      : norm <= 5.5 ? 5.0
      : norm <= 7.0 ? 6.0
      : norm <= 9.0 ? 8.0
      : 10.0;
  let out = nice * mag;
  if (tick > 0) {
    out = Math.max(Math.round(out / tick) * tick, tick);
  }
  return out;
}

function inferTickSize(bars) {
  let minStep = Infinity;
  for (let i = 1; i < Math.min(bars.length, 200); i++) {
    const diff = Math.abs(bars[i].close - bars[i - 1].close);
    if (diff > 1e-6 && diff < minStep) minStep = diff;
  }
  if (!Number.isFinite(minStep) || minStep > 1) return 0.05;
  if (minStep >= 0.05) return 0.05;
  if (minStep >= 0.01) return 0.01;
  return 0.0001;
}

function buildSegmentedLines(points, { prefix, lineWidth = 2, lineType = 0, disableAura = false }) {
  const lines = [];
  let seg = null;
  let prevColor = null;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (!pt || !Number.isFinite(pt.value)) {
      if (seg && seg.data.length > 0) {
        lines.push(seg);
        seg = null;
      }
      prevColor = null;
      continue;
    }
    if (pt.color !== prevColor) {
      if (seg && seg.data.length > 0) {
        if (pt.connectPrevious) {
          seg.data.push({ time: pt.time, value: pt.value });
        }
        lines.push(seg);
      }
      seg = {
        id: `${prefix}-${lines.length}`,
        color: pt.color,
        lineWidth,
        lineType,
        disableAura,
        lastValueVisible: false,
        data: [],
      };
      prevColor = pt.color;
    }
    seg.data.push({ time: pt.time, value: pt.value });
  }
  if (seg && seg.data.length > 0) {
    lines.push(seg);
  }
  return lines;
}

function computeClusterSupertrendDir(srcArr, atrArr, factor) {
  const n = srcArr.length;
  const dirArr = new Array(n).fill(1);
  let upper = NaN;
  let lower = NaN;
  let dir = 1;

  for (let i = 0; i < n; i++) {
    const s = srcArr[i];
    const atr = atrArr[i];
    if (!Number.isFinite(s) || !Number.isFinite(atr)) {
      dirArr[i] = dir;
      continue;
    }
    const ub = s + factor * atr;
    const lb = s - factor * atr;
    const prevS = i > 0 && Number.isFinite(srcArr[i - 1]) ? srcArr[i - 1] : s;
    const prevU = upper;
    const prevL = lower;

    upper = !Number.isFinite(prevU) ? ub : (ub < prevU || prevS > prevU ? ub : prevU);
    lower = !Number.isFinite(prevL) ? lb : (lb > prevL || prevS < prevL ? lb : prevL);

    if (Number.isFinite(prevU) && dir === -1 && s > prevU) {
      dir = 1;
    } else if (Number.isFinite(prevL) && dir === 1 && s < prevL) {
      dir = -1;
    }
    dirArr[i] = dir;
  }
  return dirArr;
}

function computeAdx(bars, length) {
  const n = bars.length;
  if (n === 0) return [];
  const p = Math.max(1, Math.floor(length));
  const tr = computeTrueRange(bars);
  const plusDm = new Array(n).fill(0);
  const minusDm = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const upMove = bars[i].high - bars[i - 1].high;
    const downMove = bars[i - 1].low - bars[i].low;
    plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }
  const atr = rma(tr, p);
  const pSmooth = rma(plusDm, p);
  const mSmooth = rma(minusDm, p);
  const dx = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(atr[i]) || atr[i] <= 0 || !Number.isFinite(pSmooth[i]) || !Number.isFinite(mSmooth[i])) continue;
    const pDi = (100 * pSmooth[i]) / atr[i];
    const mDi = (100 * mSmooth[i]) / atr[i];
    const sum = pDi + mDi;
    dx[i] = sum > 0 ? (100 * Math.abs(pDi - mDi)) / sum : 0;
  }
  return rma(dx, p);
}

function patHL(arr, count) {
  if (arr.length < count) return [NaN, NaN];
  let hi = -Infinity;
  let lo = Infinity;
  for (let i = arr.length - count; i < arr.length; i++) {
    if (arr[i] > hi) hi = arr[i];
    if (arr[i] < lo) lo = arr[i];
  }
  return [hi, lo];
}

function patTouch(arr, count, lvl, tol) {
  if (arr.length < count) return 0;
  let touches = 0;
  for (let i = arr.length - count; i < arr.length; i++) {
    if (Math.abs(arr[i] - lvl) <= tol) touches++;
  }
  return touches;
}

export const eliteShikharIndicator = {
  id: 'elite_shikhar',
  name: 'Elite Shikhar v1.0.0',
  shortName: 'ES',
  category: 'Renko & Volatility',
  description:
    'Multi-engine Renko + Renko Supertrend (start markers), 5-ST Cluster candle coloring, 37 Kernel MAs, Source ATR Trail, Glow Engine, S/R + PDH/PWL, 17 Renko Patterns & Confirmation Dashboard',

  defaultParams: {
    // 01. Source Data Engine
    esShowSourceCandles: false,
    esCandleType: 'Chart Native — As Displayed',
    esCandleLength: 9,

    // 02. Renko Line
    esSessionAtrLength: 5,
    esMasterAtrSource: 'Session ATR',
    esManualMasterAtr: 100.0,
    esMasterAtrTimeframe: '1d',
    esSessionHours: 6.0,
    esTradeTimeframe: '30m',
    esRenkoEngineMode: 'Chart Timeframe Based Renko',
    esBrickSizeMode: 'ATR',
    esBrickTradeStyle: 'Intraday',
    esPresetAutoScale: true,
    esAdaptiveK: 'Balanced (1.00)',
    esBrickValue: 30.0,
    esVolPctDivisor: 12.0,
    esAutoTickFloor: true,
    esMaxBricksPerBar: 30,
    esSingleBrickPerBar: true,
    esReversalBricks: 2,
    esRoundBrick: true,
    esShowRenkoLine: true,

    // 03. Renko Supertrend
    esShowRenkoSupertrend: true,
    esRenkoStAtrLength: 2,
    esRenkoStMultiplier: 1.0,
    esRenkoStFillTransp: 80,

    // 04. Source-Based ATR
    esShowAtrLine: false,
    esAtrTimeframe: 'chart',
    esAtrKeyStatic: 2.0,
    esAtrPeriod: 14,
    esSrcAtrMultiplier: 1.0,
    esAtrUseRatioMult: false,
    esAtrRatioLength: 100,
    esAtrBaseMult: 2.5,
    esAtrFlipBufferPct: 15.0,
    esAtrTight1At: 2.0,
    esAtrTight1Factor: 0.7,
    esAtrTight2At: 4.0,
    esAtrTight2Factor: 0.5,
    esBandNearStrength: 70,
    esBandEdgeTransparency: 92,

    // 05. Kernel Line
    esKernelType: 'EMA',
    esKernelBandwidth: 10,
    esShowKernelLine: false,
    esShowKernel2: false,
    esKernel2Bandwidth: 30,
    esShowKernelCross: false,

    // 06. Glow Engine
    esGlowLineSelect: 'None',
    esBandDistanceMult: 0.9,
    esShowVolatilityGlow: false,
    esShowVolumeLineColor: false,

    // 07. Signal Engine
    esSignalLineSelect: 'None',

    // 08. Volume Pressure
    esShowVolumeCandle: false,
    esVolLookback: 6,
    esVolHighlightStrength: 70,
    esVolSmoothing: 4,

    // 09. Visual & Dashboard
    esBullColor: '#00bcd4',
    esBearColor: '#ff9800',
    esLineWidth: 1,
    esShowDashboard: false,
    esTableTextSize: 'Normal',

    // 10. Trade Decision & S/R
    esAdxLength: 14,
    esRsiLength: 14,
    esDeltaLookback: 14,
    esShowSupportResistance: false,
    esSrLeftBars: 15,
    esSrRightBars: 15,
    esSrMaxLevels: 3,
    esSrMergeAtr: 0.5,
    esSrUseZone: false,
    esSrZoneAtr: 0.15,
    esSrShowTouches: false,
    esSrShowHtf: false,
    esSrHtfTf: '1h',
    esSrHtfBars: 5,
    esSrShowPrev: false,
    esShowAngleLabel: false,

    // 11. Renko Patterns
    esPatOn: false,
    esPatMode: 'All Patterns',
    esPatMinTrend: 3,
    esPatUseStFilter: false,
    esPatWeakBricks: 1,
    esPatZigN: 4,
    esPatMultiN: 5,
    esPatImpMult: 1.5,
    esPatStrikeMin: 3,
    esPatEngMin: 2,
    esPatFailN: 3,
    esPatRbN: 10,
    esPatRbH: 4,
    esPatClN: 8,
    esPatClH: 2,
    esPatBoxN: 12,
    esPatBoxH: 4,
    esPatBullCol: '#009688',
    esPatBearCol: '#f44336',

    // 12. SuperTrend Cluster Coloring
    esUseClusterColor: true,
    esClusterNeutralColor: '#ff9800',
    esClusterBullColor: '#00ff00',
    esClusterBearColor: '#f7525f',
    esClAtr1: 7,
    esClFac1: 1.5,
    esClMa1: 'EMA',
    esClLen1: 3,
    esClW1: 1.0,
    esClAtr2: 10,
    esClFac2: 2.0,
    esClMa2: 'EMA',
    esClLen2: 5,
    esClW2: 1.0,
    esClAtr3: 14,
    esClFac3: 2.5,
    esClMa3: 'SMA',
    esClLen3: 8,
    esClW3: 1.2,
    esClAtr4: 21,
    esClFac4: 3.0,
    esClMa4: 'WMA',
    esClLen4: 13,
    esClW4: 1.4,
    esClAtr5: 34,
    esClFac5: 4.0,
    esClMa5: 'HMA',
    esClLen5: 21,
    esClW5: 1.6,
  },

  paramSchema: [
    // 01. Source Data Engine
    { key: 'esShowSourceCandles', label: 'Show Source Candle Line', type: 'boolean', group: '01. Source Data Engine' },
    {
      key: 'esCandleType',
      label: 'Candle Type',
      type: 'select',
      group: '01. Source Data Engine',
      options: ES_CANDLE_TYPES.map((v) => ({ value: v, label: v })),
    },
    { key: 'esCandleLength', label: 'Candle Length', type: 'number', min: 2, max: 50, step: 1, group: '01. Source Data Engine' },

    // 02. Renko Line
    { key: 'esShowRenkoLine', label: 'Show Renko Line', type: 'boolean', group: '02. Renko Line' },
    { key: 'esSessionAtrLength', label: 'Session ATR Length', type: 'number', min: 1, max: 50, step: 1, group: '02. Renko Line' },
    {
      key: 'esMasterAtrSource',
      label: 'Master ATR Source',
      type: 'select',
      group: '02. Renko Line',
      options: ['Daily ATR (Original)', 'Session ATR', 'Manual ATR', 'Source Candle ATR'].map((v) => ({ value: v, label: v })),
    },
    {
      key: 'esManualMasterAtr',
      label: 'Manual Master ATR Value',
      type: 'number',
      min: 0.01,
      max: 100000,
      step: 'any',
      group: '02. Renko Line',
      showWhen: { key: 'esMasterAtrSource', equals: 'Manual ATR' },
    },
    {
      key: 'esMasterAtrTimeframe',
      label: 'Master ATR Timeframe',
      type: 'timeframe',
      group: '02. Renko Line',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
    },
    { key: 'esSessionHours', label: 'Session Hours', type: 'number', min: 1, max: 24, step: 0.25, group: '02. Renko Line' },
    {
      key: 'esTradeTimeframe',
      label: 'Trade Timeframe',
      type: 'timeframe',
      group: '02. Renko Line',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
    },
    {
      key: 'esRenkoEngineMode',
      label: 'Renko Engine Mode',
      type: 'select',
      group: '02. Renko Line',
      options: ['Chart Timeframe Based Renko', 'Trend Timeframe Based Renko'].map((v) => ({ value: v, label: v })),
    },
    {
      key: 'esBrickSizeMode',
      label: 'Brick Size Mode',
      type: 'select',
      group: '02. Renko Line',
      options: ES_BRICK_SIZE_MODES.map((v) => ({ value: v, label: v })),
    },
    {
      key: 'esBrickTradeStyle',
      label: 'Trade Style (Instrument Presets)',
      type: 'select',
      group: '02. Renko Line',
      options: ['Intraday', 'Short Term', 'Medium Term', 'Positional'].map((v) => ({ value: v, label: v })),
    },
    { key: 'esPresetAutoScale', label: 'Auto-scale Presets by Timeframe', type: 'boolean', group: '02. Renko Line' },
    {
      key: 'esAdaptiveK',
      label: 'Adaptive K (Adaptive ATR%)',
      type: 'select',
      group: '02. Renko Line',
      options: ['Fast (0.75)', 'Balanced (1.00)', 'Smooth (1.25)'].map((v) => ({ value: v, label: v })),
      showWhen: { key: 'esBrickSizeMode', equals: 'Adaptive ATR%' },
    },
    { key: 'esBrickValue', label: 'Brick Value', type: 'number', min: 0.01, max: 100000, step: 0.01, group: '02. Renko Line' },
    { key: 'esVolPctDivisor', label: 'Volatility % Divisor', type: 'number', min: 2, max: 48, step: 1, group: '02. Renko Line' },
    { key: 'esAutoTickFloor', label: 'Auto Tick Floor', type: 'boolean', group: '02. Renko Line' },
    { key: 'esMaxBricksPerBar', label: 'Max Bricks Per Candle', type: 'number', min: 1, max: 500, step: 1, group: '02. Renko Line' },
    { key: 'esSingleBrickPerBar', label: 'Original Mode: 1 Brick per Bar', type: 'boolean', group: '02. Renko Line' },
    { key: 'esReversalBricks', label: 'Reversal Bricks', type: 'number', min: 1, max: 5, step: 1, group: '02. Renko Line' },
    { key: 'esRoundBrick', label: 'Round ATR Brick Size to Nice Value', type: 'boolean', group: '02. Renko Line' },

    // 03. Renko Supertrend
    { key: 'esShowRenkoSupertrend', label: 'Show Renko Supertrend', type: 'boolean', group: '03. Renko Supertrend' },
    { key: 'esRenkoStAtrLength', label: 'Supertrend ATR Length', type: 'number', min: 1, max: 200, step: 1, group: '03. Renko Supertrend' },
    { key: 'esRenkoStMultiplier', label: 'Supertrend Multiplier', type: 'number', min: 0.1, max: 20, step: 0.1, group: '03. Renko Supertrend' },
    { key: 'esRenkoStFillTransp', label: 'Trend Fill Transparency (%)', type: 'number', min: 0, max: 100, step: 1, group: '03. Renko Supertrend' },

    // 04. Source-Based ATR
    { key: 'esShowAtrLine', label: 'Show ATR Line', type: 'boolean', group: '04. Source-Based ATR' },
    {
      key: 'esAtrTimeframe',
      label: 'Trend Timeframe',
      type: 'timeframe',
      group: '04. Source-Based ATR',
      options: getIndicatorTimeframeOptions,
    },
    { key: 'esAtrKeyStatic', label: 'Key Value (Static)', type: 'number', min: 0.1, max: 10, step: 0.1, group: '04. Source-Based ATR' },
    { key: 'esAtrPeriod', label: 'ATR Period', type: 'number', min: 1, max: 100, step: 1, group: '04. Source-Based ATR' },
    { key: 'esSrcAtrMultiplier', label: 'Source ATR Multiplier', type: 'number', min: 0.1, max: 20, step: 0.1, group: '04. Source-Based ATR' },
    { key: 'esAtrUseRatioMult', label: 'Use SD Ratio Multiplier', type: 'boolean', group: '04. Source-Based ATR' },
    { key: 'esAtrRatioLength', label: 'StDev / Avg Length', type: 'number', min: 1, max: 150, step: 1, group: '04. Source-Based ATR' },
    { key: 'esAtrBaseMult', label: 'Base Multiplier', type: 'number', min: 0, max: 10, step: 0.1, group: '04. Source-Based ATR' },
    { key: 'esAtrFlipBufferPct', label: 'Flip Buffer (% of ATR)', type: 'number', min: 0, max: 100, step: 1, group: '04. Source-Based ATR' },
    { key: 'esAtrTight1At', label: 'Tighten 1 at (ATR Profit)', type: 'number', min: 0.1, max: 50, step: 0.1, group: '04. Source-Based ATR' },
    { key: 'esAtrTight1Factor', label: 'Tighten 1 Factor', type: 'number', min: 0.05, max: 1, step: 0.05, group: '04. Source-Based ATR' },
    { key: 'esAtrTight2At', label: 'Tighten 2 at (ATR Profit)', type: 'number', min: 0.1, max: 50, step: 0.1, group: '04. Source-Based ATR' },
    { key: 'esAtrTight2Factor', label: 'Tighten 2 Factor', type: 'number', min: 0.05, max: 1, step: 0.05, group: '04. Source-Based ATR' },
    { key: 'esBandNearStrength', label: 'Highlighting Strength', type: 'number', min: 1, max: 99, step: 1, group: '04. Source-Based ATR' },
    { key: 'esBandEdgeTransparency', label: 'Far Edge Transparency', type: 'number', min: 50, max: 99, step: 1, group: '04. Source-Based ATR' },

    // 05. Kernel Line
    { key: 'esShowKernelLine', label: 'Show Kernel Line', type: 'boolean', group: '05. Kernel Line' },
    {
      key: 'esKernelType',
      label: 'Kernel Type',
      type: 'select',
      group: '05. Kernel Line',
      options: ES_KERNEL_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'esKernelBandwidth', label: 'Bandwidth', type: 'number', min: 1, max: 500, step: 1, group: '05. Kernel Line' },
    { key: 'esShowKernel2', label: 'Show 2nd Kernel Line + Crossover', type: 'boolean', group: '05. Kernel Line' },
    { key: 'esKernel2Bandwidth', label: '2nd Line Bandwidth', type: 'number', min: 1, max: 500, step: 1, group: '05. Kernel Line' },
    { key: 'esShowKernelCross', label: 'Show Crossover Markers', type: 'boolean', group: '05. Kernel Line' },

    // 06. Glow Engine
    {
      key: 'esGlowLineSelect',
      label: 'Glow Target Line',
      type: 'select',
      group: '06. Glow Engine',
      options: ['None', 'Kernel Line', 'ATR Line', 'Renko ST', 'Renko Line'].map((v) => ({ value: v, label: v })),
    },
    { key: 'esBandDistanceMult', label: 'Band Distance Multiplier', type: 'number', min: 0.5, max: 10, step: 0.1, group: '06. Glow Engine' },
    { key: 'esShowVolatilityGlow', label: 'Volatility Glow (ATR Band)', type: 'boolean', group: '06. Glow Engine' },
    { key: 'esShowVolumeLineColor', label: 'Volume-Based Line Opacity', type: 'boolean', group: '06. Glow Engine' },

    // 07. Signal Engine
    {
      key: 'esSignalLineSelect',
      label: 'Signal Line',
      type: 'select',
      group: '07. Signal Engine',
      options: ['None', 'Kernel Line', 'ATR Line', 'Renko ST', 'Renko Line'].map((v) => ({ value: v, label: v })),
    },

    // 08. Volume Pressure
    { key: 'esShowVolumeCandle', label: 'Show Volume Pressure Candles', type: 'boolean', group: '08. Volume Pressure' },
    { key: 'esVolLookback', label: 'Volume Lookback Bars', type: 'number', min: 1, max: 500, step: 1, group: '08. Volume Pressure' },
    { key: 'esVolHighlightStrength', label: 'Highlighting Strength', type: 'number', min: 1, max: 99, step: 1, group: '08. Volume Pressure' },
    { key: 'esVolSmoothing', label: 'Volume HMA Smoothing', type: 'number', min: 1, max: 20, step: 1, group: '08. Volume Pressure' },

    // 09. Visual & Dashboard
    { key: 'esBullColor', label: 'Bullish Color', type: 'color', group: '09. Visual & Dashboard' },
    { key: 'esBearColor', label: 'Bearish Color', type: 'color', group: '09. Visual & Dashboard' },
    { key: 'esLineWidth', label: 'Line Width', type: 'number', min: 1, max: 5, step: 1, group: '09. Visual & Dashboard' },
    { key: 'esShowDashboard', label: 'Show Dashboard', type: 'boolean', group: '09. Visual & Dashboard' },
    {
      key: 'esTableTextSize',
      label: 'Dashboard Text Size',
      type: 'select',
      group: '09. Visual & Dashboard',
      options: ['Tiny', 'Small', 'Normal', 'Large'].map((v) => ({ value: v, label: v })),
    },

    // 10. Trade Decision & S/R
    { key: 'esAdxLength', label: 'ADX Length', type: 'number', min: 1, max: 100, step: 1, group: '10. Trade Decision & S/R' },
    { key: 'esRsiLength', label: 'RSI Length', type: 'number', min: 1, max: 100, step: 1, group: '10. Trade Decision & S/R' },
    { key: 'esDeltaLookback', label: 'Delta Lookback', type: 'number', min: 1, max: 100, step: 1, group: '10. Trade Decision & S/R' },
    { key: 'esShowSupportResistance', label: 'Show Support / Resistance', type: 'boolean', group: '10. Trade Decision & S/R' },
    { key: 'esSrLeftBars', label: 'S/R Left Bars', type: 'number', min: 1, max: 100, step: 1, group: '10. Trade Decision & S/R' },
    { key: 'esSrRightBars', label: 'S/R Right Bars', type: 'number', min: 1, max: 100, step: 1, group: '10. Trade Decision & S/R' },
    { key: 'esSrMaxLevels', label: 'S/R Max Levels per Side', type: 'number', min: 1, max: 10, step: 1, group: '10. Trade Decision & S/R' },
    { key: 'esSrMergeAtr', label: 'S/R Merge Distance (x ATR)', type: 'number', min: 0.05, max: 10, step: 0.05, group: '10. Trade Decision & S/R' },
    { key: 'esSrUseZone', label: 'S/R Show Zone Box', type: 'boolean', group: '10. Trade Decision & S/R' },
    { key: 'esSrZoneAtr', label: 'S/R Zone Half-Width (x ATR)', type: 'number', min: 0.01, max: 5, step: 0.01, group: '10. Trade Decision & S/R' },
    { key: 'esSrShowTouches', label: 'S/R Show Touch Count', type: 'boolean', group: '10. Trade Decision & S/R' },
    { key: 'esSrShowHtf', label: 'S/R Show Higher-Timeframe Pivots', type: 'boolean', group: '10. Trade Decision & S/R' },
    {
      key: 'esSrHtfTf',
      label: 'S/R HTF Timeframe',
      type: 'timeframe',
      group: '10. Trade Decision & S/R',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
    },
    { key: 'esSrHtfBars', label: 'S/R HTF Pivot Bars', type: 'number', min: 1, max: 50, step: 1, group: '10. Trade Decision & S/R' },
    { key: 'esSrShowPrev', label: 'S/R Show Prev Day / Week / Month H-L', type: 'boolean', group: '10. Trade Decision & S/R' },
    { key: 'esShowAngleLabel', label: 'Show Kernel Angle Label', type: 'boolean', group: '10. Trade Decision & S/R' },

    // 11. Renko Patterns
    { key: 'esPatOn', label: 'Pattern Identification ON', type: 'boolean', group: '11. Renko Patterns' },
    {
      key: 'esPatMode',
      label: 'Pattern to Run',
      type: 'select',
      group: '11. Renko Patterns',
      options: ES_PAT_MODES.map((v) => ({ value: v, label: v })),
    },
    { key: 'esPatMinTrend', label: 'Pullback: Min Trend Bricks', type: 'number', min: 2, max: 20, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatUseStFilter', label: 'Pullback: Supertrend Must Agree', type: 'boolean', group: '11. Renko Patterns' },
    { key: 'esPatWeakBricks', label: 'Weak Breakout: Max Bricks', type: 'number', min: 1, max: 10, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatZigN', label: 'Zigzag: Consecutive 1-Brick Legs', type: 'number', min: 2, max: 20, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatMultiN', label: 'Multi-Brick: Bricks in One Direction', type: 'number', min: 3, max: 30, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatImpMult', label: 'Impulsive: Leg Multiplier (x)', type: 'number', min: 1.0, max: 10, step: 0.1, group: '11. Renko Patterns' },
    { key: 'esPatStrikeMin', label: 'Strike Back: Min Prev Bricks', type: 'number', min: 2, max: 20, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatEngMin', label: 'Engulfing: Min Prev Bricks', type: 'number', min: 2, max: 20, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatFailN', label: 'Failed Breakout: Bricks to Fail', type: 'number', min: 1, max: 20, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatRbN', label: 'Range Breakout: Lookback Bricks', type: 'number', min: 4, max: 25, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatRbH', label: 'Range Breakout: Max Height (Bricks)', type: 'number', min: 1, max: 15, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatClN', label: 'Cluster: Lookback Bricks', type: 'number', min: 4, max: 25, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatClH', label: 'Cluster: Max Height (Bricks)', type: 'number', min: 1, max: 15, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatBoxN', label: 'Box: Lookback Bricks', type: 'number', min: 6, max: 25, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatBoxH', label: 'Box: Max Height (Bricks)', type: 'number', min: 2, max: 15, step: 1, group: '11. Renko Patterns' },
    { key: 'esPatBullCol', label: 'Pattern Bull Label Color', type: 'color', group: '11. Renko Patterns' },
    { key: 'esPatBearCol', label: 'Pattern Bear Label Color', type: 'color', group: '11. Renko Patterns' },

    // 12. SuperTrend Cluster Coloring
    { key: 'esUseClusterColor', label: 'Enable Cluster Candle Coloring', type: 'boolean', group: '12. SuperTrend Cluster' },
    { key: 'esClusterNeutralColor', label: 'Neutral Color', type: 'color', group: '12. SuperTrend Cluster' },
    { key: 'esClusterBullColor', label: 'Cluster Bull Color', type: 'color', group: '12. SuperTrend Cluster' },
    { key: 'esClusterBearColor', label: 'Cluster Bear Color', type: 'color', group: '12. SuperTrend Cluster' },
    { key: 'esClAtr1', label: 'ST1 ATR', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClFac1', label: 'ST1 Factor', type: 'number', min: 0.01, max: 20, step: 0.01, group: '12. SuperTrend Cluster' },
    { key: 'esClMa1', label: 'ST1 MA', type: 'select', group: '12. SuperTrend Cluster', options: ES_CLUSTER_MA_OPTIONS.map((v) => ({ value: v, label: v })) },
    { key: 'esClLen1', label: 'ST1 MA Length', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClW1', label: 'ST1 Weight', type: 'number', min: 0, max: 10, step: 0.1, group: '12. SuperTrend Cluster' },
    { key: 'esClAtr2', label: 'ST2 ATR', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClFac2', label: 'ST2 Factor', type: 'number', min: 0.01, max: 20, step: 0.01, group: '12. SuperTrend Cluster' },
    { key: 'esClMa2', label: 'ST2 MA', type: 'select', group: '12. SuperTrend Cluster', options: ES_CLUSTER_MA_OPTIONS.map((v) => ({ value: v, label: v })) },
    { key: 'esClLen2', label: 'ST2 MA Length', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClW2', label: 'ST2 Weight', type: 'number', min: 0, max: 10, step: 0.1, group: '12. SuperTrend Cluster' },
    { key: 'esClAtr3', label: 'ST3 ATR', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClFac3', label: 'ST3 Factor', type: 'number', min: 0.01, max: 20, step: 0.01, group: '12. SuperTrend Cluster' },
    { key: 'esClMa3', label: 'ST3 MA', type: 'select', group: '12. SuperTrend Cluster', options: ES_CLUSTER_MA_OPTIONS.map((v) => ({ value: v, label: v })) },
    { key: 'esClLen3', label: 'ST3 MA Length', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClW3', label: 'ST3 Weight', type: 'number', min: 0, max: 10, step: 0.1, group: '12. SuperTrend Cluster' },
    { key: 'esClAtr4', label: 'ST4 ATR', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClFac4', label: 'ST4 Factor', type: 'number', min: 0.01, max: 20, step: 0.01, group: '12. SuperTrend Cluster' },
    { key: 'esClMa4', label: 'ST4 MA', type: 'select', group: '12. SuperTrend Cluster', options: ES_CLUSTER_MA_OPTIONS.map((v) => ({ value: v, label: v })) },
    { key: 'esClLen4', label: 'ST4 MA Length', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClW4', label: 'ST4 Weight', type: 'number', min: 0, max: 10, step: 0.1, group: '12. SuperTrend Cluster' },
    { key: 'esClAtr5', label: 'ST5 ATR', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClFac5', label: 'ST5 Factor', type: 'number', min: 0.01, max: 20, step: 0.01, group: '12. SuperTrend Cluster' },
    { key: 'esClMa5', label: 'ST5 MA', type: 'select', group: '12. SuperTrend Cluster', options: ES_CLUSTER_MA_OPTIONS.map((v) => ({ value: v, label: v })) },
    { key: 'esClLen5', label: 'ST5 MA Length', type: 'number', min: 1, max: 100, step: 1, group: '12. SuperTrend Cluster' },
    { key: 'esClW5', label: 'ST5 Weight', type: 'number', min: 0, max: 10, step: 0.1, group: '12. SuperTrend Cluster' },
  ],

  getRequiredTimeframes(params = {}, chartInterval = '1d') {
    const p = { ...this.defaultParams, ...params };
    const tfs = new Set();
    const signalId = p.esSignalLineSelect;
    const glowId = p.esGlowLineSelect;
    const renkoOn =
      p.esShowRenkoLine ||
      p.esShowRenkoSupertrend ||
      signalId === 'Renko ST' ||
      signalId === 'Renko Line' ||
      glowId === 'Renko ST' ||
      glowId === 'Renko Line' ||
      p.esShowDashboard ||
      p.esPatOn;
    const atrOn =
      p.esShowAtrLine ||
      signalId === 'ATR Line' ||
      glowId === 'ATR Line' ||
      p.esShowDashboard;

    if (renkoOn) {
      const mTf = p.esMasterAtrTimeframe || '1d';
      if (mTf && mTf !== 'chart' && mTf !== chartInterval) tfs.add(mTf);
      const tTf = p.esTradeTimeframe || '30m';
      if (tTf && tTf !== 'chart' && tTf !== chartInterval && p.esRenkoEngineMode === 'Trend Timeframe Based Renko') {
        tfs.add(tTf);
      }
      if (p.esBrickSizeMode === 'Adaptive ATR%' && chartInterval !== '5m') {
        tfs.add('5m');
      }
    }
    if (atrOn && p.esAtrTimeframe && p.esAtrTimeframe !== 'chart' && p.esAtrTimeframe !== chartInterval) {
      tfs.add(p.esAtrTimeframe);
    }
    if (p.esShowSupportResistance && p.esSrShowHtf && p.esSrHtfTf && p.esSrHtfTf !== 'chart' && p.esSrHtfTf !== chartInterval) {
      tfs.add(p.esSrHtfTf);
    }
    if (p.esShowSupportResistance && p.esSrShowPrev) {
      if (chartInterval !== '1d') tfs.add('1d');
      if (chartInterval !== '1wk') tfs.add('1wk');
      if (chartInterval !== '1mo') tfs.add('1mo');
    }
    return [...tfs];
  },

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;
    if (n === 0) {
      return {
        lines: [],
        markers: [],
        fills: [],
        zones: [],
        dots: [],
        floatingLabels: [],
        barColors: null,
        legendMap: new Map(),
        latestSummary: null,
        dashboardData: null,
      };
    }

    const chartInterval = context.interval || '1d';
    const gmtOffset = Number(context.gmtOffsetSeconds || 0);
    const rawCandles =
      Array.isArray(context.rawCandles) && context.rawCandles.length > 0 ? context.rawCandles : bars;
    const isDirect =
      rawCandles.length === n &&
      rawCandles[0]?.time === bars[0]?.time &&
      rawCandles[n - 1]?.time === bars[n - 1]?.time;

    const signalId =
      p.esSignalLineSelect === 'Kernel Line' ? 1
        : p.esSignalLineSelect === 'ATR Line' ? 2
        : p.esSignalLineSelect === 'Renko ST' ? 3
        : p.esSignalLineSelect === 'Renko Line' ? 4
        : 0;
    const glowId =
      p.esGlowLineSelect === 'Kernel Line' ? 1
        : p.esGlowLineSelect === 'ATR Line' ? 2
        : p.esGlowLineSelect === 'Renko ST' ? 3
        : p.esGlowLineSelect === 'Renko Line' ? 4
        : 0;

    const renkoEnabled =
      p.esShowRenkoLine ||
      p.esShowRenkoSupertrend ||
      signalId === 3 ||
      signalId === 4 ||
      glowId === 3 ||
      glowId === 4 ||
      p.esShowDashboard ||
      p.esPatOn;
    const atrEnabled =
      p.esShowAtrLine || signalId === 2 || glowId === 2 || p.esShowDashboard;

    const bullColor = p.esBullColor || '#00bcd4';
    const bearColor = p.esBearColor || '#ff9800';
    const lineWidth = Math.max(1, Math.min(5, Math.floor(Number(p.esLineWidth ?? 1))));

    // 1. Standard OHLCV (Chart Independent)
    const stdOpens = rawCandles.map((c) => c.open);
    const stdHighs = rawCandles.map((c) => c.high);
    const stdLows = rawCandles.map((c) => c.low);
    const stdCloses = rawCandles.map((c) => c.close);
    const stdVolumes = rawCandles.map((c) => c.volume || 0);
    const stdOpen = isDirect ? stdOpens : alignArrayToBars(rawCandles, stdOpens, bars);
    const stdHigh = isDirect ? stdHighs : alignArrayToBars(rawCandles, stdHighs, bars);
    const stdLow = isDirect ? stdLows : alignArrayToBars(rawCandles, stdLows, bars);
    const stdClose = isDirect ? stdCloses : alignArrayToBars(rawCandles, stdCloses, bars);
    const stdVolume = isDirect ? stdVolumes : alignArrayToBars(rawCandles, stdVolumes, bars);
    const stdHlc3 = rawCandles.map((c) => (c.high + c.low + c.close) / 3);
    const stdTRRaw = computeTrueRange(rawCandles);
    const mintick = inferTickSize(rawCandles);

    // 2. Selected Candle Source OHLC
    const candleSrc = computeCandleSourceOHLC(
      p.esCandleType,
      p.esCandleLength,
      p.esKernelType,
      rawCandles,
      bars,
      isDirect
    );

    // 3. Volume Intensity (0..1)
    const needVolInt =
      p.esShowVolumeCandle ||
      (glowId !== 0 && (p.esShowVolumeLineColor || p.esShowVolatilityGlow));
    let volSmoothed = new Array(n).fill(0.5);
    let volNormRaw = new Array(n).fill(0.5);
    if (needVolInt) {
      const lb = Math.max(1, Math.floor(Number(p.esVolLookback ?? 6)));
      for (let i = 0; i < n; i++) {
        let lo = Infinity;
        let hi = -Infinity;
        const start = Math.max(0, i - lb + 1);
        for (let j = start; j <= i; j++) {
          const v = stdVolume[j] || 0;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        const rng = hi - lo;
        volNormRaw[i] = rng > 0 ? ((stdVolume[i] || 0) - lo) / rng : 0.5;
      }
      const smLen = Math.max(1, Math.floor(Number(p.esVolSmoothing ?? 4)));
      volSmoothed = hma(volNormRaw, smLen).map((v, i) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : volNormRaw[i]));
    }

    // 4. Adaptive ATR% & Instrument Presets
    const styleIdx =
      p.esBrickTradeStyle === 'Intraday' ? 0
        : p.esBrickTradeStyle === 'Short Term' ? 1
        : p.esBrickTradeStyle === 'Medium Term' ? 2
        : 3;
    const presetBase = PRESET_TABLE[p.esBrickSizeMode]?.[styleIdx] ?? NaN;
    const isPresetMode = Number.isFinite(presetBase);
    const isAdaptiveMode = p.esBrickSizeMode === 'Adaptive ATR%';

    const atrTfSecs =
      p.esAtrTimeframe && p.esAtrTimeframe !== 'chart'
        ? getStepSeconds(p.esAtrTimeframe)
        : getStepSeconds(chartInterval);
    const presetTfSecs =
      p.esRenkoEngineMode === 'Chart Timeframe Based Renko'
        ? getStepSeconds(chartInterval)
        : atrTfSecs;
    const presetTfMult = !p.esPresetAutoScale
      ? 1.0
      : presetTfSecs <= 900 ? 1.5
      : presetTfSecs <= 1800 ? 2.0
      : presetTfSecs <= 3600 ? 3.0
      : presetTfSecs <= 14400 ? 5.0
      : presetTfSecs <= 86400 ? 8.0
      : 16.0;
    const presetPct = presetBase * presetTfMult;

    let adaptivePctByBar = new Array(n).fill(0.1);
    if (renkoEnabled && isAdaptiveMode) {
      const kVal = p.esAdaptiveK?.includes('0.75') ? 0.75 : p.esAdaptiveK?.includes('1.25') ? 1.25 : 1.0;
      const c5 = chartInterval === '5m' ? rawCandles : context.getCandlesForTimeframe?.('5m') || rawCandles;
      const tr5 = computeTrueRange(c5);
      const atr5 = rma(tr5, 14);
      const dayAvgs = [];
      let curDay = null;
      let sum = 0;
      let cnt = 0;
      let locked = NaN;
      const lockedPer5 = new Array(c5.length).fill(0.1);

      for (let i = 0; i < c5.length; i++) {
        const dk = getLocalDayKey(c5[i].time, gmtOffset);
        if (curDay !== null && dk !== curDay) {
          if (cnt > 0) {
            dayAvgs.push(sum / cnt);
            if (dayAvgs.length > 20) dayAvgs.shift();
          }
          sum = 0;
          cnt = 0;
          if (dayAvgs.length > 0) {
            const sorted = [...dayAvgs].sort((a, b) => a - b);
            const mid = Math.floor(sorted.length / 2);
            const med = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
            locked = med * kVal;
          }
        }
        curDay = dk;
        const pct5 = Number.isFinite(atr5[i]) && c5[i].close > 0 ? (atr5[i] / c5[i].close) * 100 : NaN;
        if (Number.isFinite(pct5)) {
          sum += pct5;
          cnt++;
        }
        lockedPer5[i] = Number.isFinite(locked) ? locked : cnt > 0 ? (sum / cnt) * kVal : 0.1;
      }
      adaptivePctByBar = alignArrayToBars(c5, lockedPer5, bars).map((v) => (Number.isFinite(v) ? v : 0.1));
    }

    // 5. Kernel Line 1 & 2 (on esCandleClose)
    const needsKernel =
      p.esShowRenkoLine ||
      p.esShowKernelLine ||
      p.esShowAngleLabel ||
      glowId === 1 ||
      signalId === 1;
    let kernel1 = new Array(n).fill(NaN);
    let kernel2 = new Array(n).fill(NaN);
    const kernelBullArr = new Array(n).fill(false);
    const kernelCrossStateArr = new Array(n).fill(0);
    const kernelCrossUpArr = new Array(n).fill(false);
    const kernelCrossDnArr = new Array(n).fill(false);

    if (needsKernel) {
      const k1Len = Math.max(1, Math.floor(Number(p.esKernelBandwidth ?? 10)));
      const k2Len = Math.max(1, Math.floor(Number(p.esKernel2Bandwidth ?? 30)));
      const kType = p.esKernelType || 'EMA';
      const vols = stdVolume.map((v) => v || 0);
      kernel1 = kernelRegression(k1Len, kType, candleSrc.close, vols);
      kernel2 = kernelRegression(k2Len, kType, candleSrc.close, vols);

      let crossState = 0;
      for (let i = 0; i < n; i++) {
        if (i > 0 && Number.isFinite(kernel1[i]) && Number.isFinite(kernel2[i]) && Number.isFinite(kernel1[i - 1]) && Number.isFinite(kernel2[i - 1])) {
          if (kernel1[i - 1] <= kernel2[i - 1] && kernel1[i] > kernel2[i]) {
            crossState = 1;
            kernelCrossUpArr[i] = true;
          } else if (kernel1[i - 1] >= kernel2[i - 1] && kernel1[i] < kernel2[i]) {
            crossState = -1;
            kernelCrossDnArr[i] = true;
          }
        }
        kernelCrossStateArr[i] = crossState;
        const cRef = i > 0 ? stdClose[i - 1] : stdClose[i];
        const kRef = i > 0 ? kernel1[i - 1] : kernel1[i];
        kernelBullArr[i] = Number.isFinite(cRef) && Number.isFinite(kRef) && cRef >= kRef;
      }
    }

    // 6. Session / Master ATR & Renko + Renko Supertrend + 17 Renko Patterns
    const renkoLevelOut = new Array(n).fill(NaN);
    const renkoDirOut = new Array(n).fill(0);
    const stLineOut = new Array(n).fill(NaN);
    const stStateOut = new Array(n).fill(1);
    const renkoAtrHistAvgOut = new Array(n).fill(NaN);
    let latestMasterAtr = NaN;
    let latestBrickSize = NaN;
    let latestAtrBrickRaw = NaN;
    let latestVolBrickPct = 0;

    const patternMarkers = [];

    if (renkoEnabled) {
      const sesAtrLen = Math.max(1, Math.floor(Number(p.esSessionAtrLength ?? 5)));
      const sesHours = Math.max(1, Math.min(24, Number(p.esSessionHours ?? 6.0)));
      const chartMins = Math.max(1, getStepSeconds(chartInterval) / 60);
      const sesBars = Math.max(1, Math.floor((sesHours * 60) / chartMins));

      // Session ATR on rawCandles
      const sesRangeRaw = new Array(rawCandles.length).fill(0);
      for (let i = 0; i < rawCandles.length; i++) {
        let hi = -Infinity;
        let lo = Infinity;
        const start = Math.max(0, i - sesBars + 1);
        for (let j = start; j <= i; j++) {
          if (rawCandles[j].high > hi) hi = rawCandles[j].high;
          if (rawCandles[j].low < lo) lo = rawCandles[j].low;
        }
        sesRangeRaw[i] = hi - lo;
      }
      const sesAtrRawArr = rma(sesRangeRaw, sesAtrLen);
      const sesAtrLockedRaw = new Array(rawCandles.length).fill(NaN);
      let curDay = null;
      let lockedSesAtr = NaN;
      for (let i = 0; i < rawCandles.length; i++) {
        const dk = getLocalDayKey(rawCandles[i].time, gmtOffset);
        if (dk !== curDay || !Number.isFinite(lockedSesAtr)) {
          curDay = dk;
          lockedSesAtr = i > 0 && Number.isFinite(sesAtrRawArr[i - 1]) ? sesAtrRawArr[i - 1] : sesAtrRawArr[i];
        }
        sesAtrLockedRaw[i] = lockedSesAtr;
      }
      const sesAtrAligned = isDirect ? sesAtrLockedRaw : alignArrayToBars(rawCandles, sesAtrLockedRaw, bars);

      // Source Candle ATR
      const srcTrArr = new Array(n).fill(0);
      for (let i = 0; i < n; i++) {
        const ch = candleSrc.high[i];
        const cl = candleSrc.low[i];
        const pc = i > 0 ? candleSrc.close[i - 1] : candleSrc.close[i];
        srcTrArr[i] = Math.max(ch - cl, Math.abs(ch - pc), Math.abs(cl - pc));
      }
      const srcAtrArr = rma(srcTrArr, sesAtrLen);
      const tradeTf = p.esTradeTimeframe && p.esTradeTimeframe !== 'chart' ? p.esTradeTimeframe : chartInterval;
      const tradeMins = Math.max(getStepSeconds(tradeTf) / 60, 1);

      // Daily ATR (Master ATR Timeframe)
      const masterTf = p.esMasterAtrTimeframe && p.esMasterAtrTimeframe !== 'chart' ? p.esMasterAtrTimeframe : '1d';
      const masterCandles =
        masterTf === chartInterval ? rawCandles : context.getCandlesForTimeframe?.(masterTf) || rawCandles;
      const masterTr = computeTrueRange(masterCandles);
      const masterAtrArr = rma(masterTr, sesAtrLen);
      const prevMasterAtrArr = masterAtrArr.map((v, idx) => (idx > 0 ? masterAtrArr[idx - 1] : v));
      const prevMasterCloseArr = masterCandles.map((c, idx) => (idx > 0 ? masterCandles[idx - 1].close : c.close));
      const dailyAtrAligned = alignArrayToBars(masterCandles, prevMasterAtrArr, bars);
      const dailyCloseAligned = alignArrayToBars(masterCandles, prevMasterCloseArr, bars);

      // Trade TF boundary detection when Trend Timeframe Based Renko is selected
      const isChartBased = p.esRenkoEngineMode !== 'Trend Timeframe Based Renko';
      const tradeTfStep = getStepSeconds(tradeTf);
      let lastTradeBucket = -1;

      const isAtrMode = p.esBrickSizeMode === 'ATR';
      const isVolPctMode = p.esBrickSizeMode === 'Volatility %';
      const isTradMode = p.esBrickSizeMode === 'Traditional';
      const isLogPctMode = p.esBrickSizeMode === 'Percentage (Log)';
      const isFixedPctMode = p.esBrickSizeMode === 'Percentage (Fixed)' || isPresetMode || isAdaptiveMode;
      const maxBricks = p.esSingleBrickPerBar ? 1 : Math.max(1, Math.floor(Number(p.esMaxBricksPerBar ?? 30)));
      const revBricks = Math.max(1, Math.min(5, Math.floor(Number(p.esReversalBricks ?? 2))));
      const stAtrLen = Math.max(1, Math.floor(Number(p.esRenkoStAtrLength ?? 2)));
      const stMult = Math.max(0.1, Number(p.esRenkoStMultiplier ?? 1.0));
      const tickFloor = p.esAutoTickFloor ? mintick * 3 : 0;

      // Renko state
      let brickLevel = NaN;
      let anchorPrice = NaN;
      let renkoDir = 0;
      const brickSizeHist = [];
      let stFinalUpper = NaN;
      let stFinalLower = NaN;
      let stDirection = 1;
      let stLineCont = NaN;

      // Pattern state
      const patOn = Boolean(p.esPatOn);
      const patEn = (name) => patOn && (p.esPatMode === 'All Patterns' || p.esPatMode === name);
      let patLegBricks = 0;
      let patPrevLeg = 0;
      let patPrev2Leg = 0;
      let patZzRun = 0;
      let patSwingHigh = NaN;
      let patSwingLow = NaN;
      let patBrokeH = false;
      let patBrokeL = false;
      let patS1 = NaN;
      let patS2 = NaN;
      let patS3 = NaN;
      let patPendBull = false;
      let patPendBear = false;
      let patTrigBull = NaN;
      let patTrigBear = NaN;
      let patFbUpOn = false;
      let patFbDnOn = false;
      let patFbUpLevel = NaN;
      let patFbDnLevel = NaN;
      let patFbUpAge = 0;
      let patFbDnAge = 0;
      let patClOn = false;
      let patBoxOn = false;
      const patLv = [];

      for (let i = 0; i < n; i++) {
        const curClose = stdClose[i];
        const dClose = Number.isFinite(dailyCloseAligned[i]) ? dailyCloseAligned[i] : curClose;
        const srcAtrScaled = Number.isFinite(srcAtrArr[i])
          ? srcAtrArr[i] * Math.max(0.1, Number(p.esSrcAtrMultiplier ?? 1.0)) * ((sesHours * 60) / tradeMins)
          : NaN;

        let masterAtr = NaN;
        if (p.esMasterAtrSource === 'Manual ATR') {
          masterAtr = Math.max(0.01, Number(p.esManualMasterAtr ?? 100));
        } else if (p.esMasterAtrSource === 'Session ATR') {
          masterAtr = sesAtrAligned[i];
        } else if (p.esMasterAtrSource === 'Source Candle ATR') {
          masterAtr = Number.isFinite(srcAtrScaled) ? srcAtrScaled : sesAtrAligned[i];
        } else {
          masterAtr = Number.isFinite(dailyAtrAligned[i]) ? dailyAtrAligned[i] : curClose * 0.005;
        }
        if (!Number.isFinite(masterAtr) || masterAtr <= 0) masterAtr = curClose * 0.005;
        latestMasterAtr = masterAtr;

        const atrDivisor = (sesHours * 60) / tradeMins;
        const atrBrickRaw = masterAtr / atrDivisor;
        const volPctMaster = dClose > 0 ? (masterAtr / dClose) * 100 : 0.25;
        const volBrickPctRaw = volPctMaster / Math.max(2, Number(p.esVolPctDivisor ?? 12));
        const volPctBrickSize = Math.max(curClose * volBrickPctRaw * 0.01, tickFloor);
        const atrBrickSize = Math.max(p.esRoundBrick ? niceBrick(atrBrickRaw, mintick) : atrBrickRaw, tickFloor);

        latestAtrBrickRaw = atrBrickRaw;
        latestVolBrickPct = volBrickPctRaw;

        const realT = bars[i].realTime ?? bars[i].time;
        const tradeBucket = Math.floor((realT + gmtOffset) / Math.max(60, tradeTfStep));
        const isNewTradeBar = i > 0 && tradeBucket !== lastTradeBucket;
        lastTradeBucket = tradeBucket;

        const shouldUpdate = isChartBased || isNewTradeBar || i === 0;
        const tradeClose = i > 0 ? stdClose[i - 1] : curClose;
        const pctFactor =
          (isAdaptiveMode ? adaptivePctByBar[i] : isPresetMode ? presetPct : Number(p.esBrickValue ?? 30)) * 0.01;

        if (shouldUpdate && Number.isFinite(tradeClose)) {
          if (!Number.isFinite(brickLevel)) {
            brickLevel = tradeClose;
            anchorPrice = tradeClose;
          }
          const baseStep = isAtrMode
            ? Math.max(atrBrickSize, mintick)
            : isVolPctMode
              ? Math.max(volPctBrickSize, mintick)
              : isTradMode
                ? Math.max(Number(p.esBrickValue ?? 30), mintick)
                : isFixedPctMode
                  ? Math.max(curClose * pctFactor, mintick)
                  : Math.max(Math.abs(anchorPrice) * pctFactor, mintick);

          let barPatCodes = '';
          let barPatDir = 0;
          let barPatPrice = brickLevel;

          for (let b = 0; b < maxBricks; b++) {
            const stepSize = isLogPctMode
              ? Math.max(Math.abs(brickLevel) * pctFactor, mintick)
              : baseStep;
            if (!Number.isFinite(stepSize) || stepSize <= 0) break;

            const diff = tradeClose - brickLevel;
            const needUp = stepSize * (renkoDir === -1 ? revBricks : 1);
            const needDn = stepSize * (renkoDir === 1 ? revBricks : 1);
            const brickUp = diff >= needUp;
            const brickDn = diff <= -needDn;
            if (!brickUp && !brickDn) break;

            const prevBrickLevel = brickLevel;
            brickLevel = brickUp ? prevBrickLevel + needUp : prevBrickLevel - needDn;
            const patPrevDir = renkoDir;
            const patNewDir = brickUp ? 1 : -1;

            if (renkoDir === 0) renkoDir = patNewDir;
            else if ((brickUp && renkoDir === -1) || (brickDn && renkoDir === 1)) {
              renkoDir = patNewDir;
            }

            brickSizeHist.push(stepSize);
            if (brickSizeHist.length > stAtrLen) brickSizeHist.shift();
            const renkoAtr = brickSizeHist.reduce((a, x) => a + x, 0) / brickSizeHist.length;

            const brickOpen = brickUp ? brickLevel - stepSize : brickLevel + stepSize;
            const brickMid = (brickOpen + brickLevel) * 0.5;
            const basicUpper = brickMid + stMult * renkoAtr;
            const basicLower = brickMid - stMult * renkoAtr;
            const prevUpper = stFinalUpper;
            const prevLower = stFinalLower;

            stFinalUpper = !Number.isFinite(prevUpper)
              ? basicUpper
              : basicUpper < prevUpper || prevBrickLevel > prevUpper
                ? basicUpper
                : prevUpper;
            stFinalLower = !Number.isFinite(prevLower)
              ? basicLower
              : basicLower > prevLower || prevBrickLevel < prevLower
                ? basicLower
                : prevLower;

            if (Number.isFinite(prevUpper) && brickLevel > prevUpper) stDirection = 1;
            else if (Number.isFinite(prevLower) && brickLevel < prevLower) stDirection = -1;

            if (patOn) {
              const patRev = patPrevDir !== 0 && patNewDir !== patPrevDir;
              const codes = [];
              const oldSH = patSwingHigh;
              const oldSL = patSwingLow;
              if (patRev) {
                patPrev2Leg = patPrevLeg;
                patPrevLeg = patLegBricks;
                patLegBricks = 0;
                patZzRun = patPrevLeg === 1 ? patZzRun + 1 : 0;
                patS1 = patS2;
                patS2 = patS3;
                patS3 = prevBrickLevel;
                patPendBull = false;
                patPendBear = false;
                if (patPrevDir === 1) {
                  patSwingHigh = prevBrickLevel;
                  patBrokeH = false;
                  if (patEn('Weak Breakout') && Number.isFinite(oldSH) && prevBrickLevel > oldSH && (prevBrickLevel - oldSH) / stepSize <= Number(p.esPatWeakBricks ?? 1) + 0.01) {
                    codes.push('WB');
                  }
                  if (Number.isFinite(patS1) && Number.isFinite(patS2) && patS3 < patS1) {
                    patPendBear = true;
                    patTrigBear = patS2;
                  }
                } else {
                  patSwingLow = prevBrickLevel;
                  patBrokeL = false;
                  if (patEn('Weak Breakout') && Number.isFinite(oldSL) && prevBrickLevel < oldSL && (oldSL - prevBrickLevel) / stepSize <= Number(p.esPatWeakBricks ?? 1) + 0.01) {
                    codes.push('WB');
                  }
                  if (Number.isFinite(patS1) && Number.isFinite(patS2) && patS3 > patS1) {
                    patPendBull = true;
                    patTrigBull = patS2;
                  }
                }
              }
              patLegBricks += 1;
              const patStOk = !p.esPatUseStFilter || patNewDir === stDirection;

              if (patRev && patStOk && patPrev2Leg >= Number(p.esPatMinTrend ?? 3)) {
                if (patPrevLeg === 1 && patEn('One-Back')) codes.push('1B');
                if (patPrevLeg === 2 && patEn('Two-Back')) codes.push('2B');
              }
              if (patPendBull && brickLevel > patTrigBull) {
                patPendBull = false;
                if (patEn('123 Pullback') && (!p.esPatUseStFilter || stDirection === 1)) codes.push('123');
              }
              if (patPendBear && brickLevel < patTrigBear) {
                patPendBear = false;
                if (patEn('123 Pullback') && (!p.esPatUseStFilter || stDirection === -1)) codes.push('123');
              }

              const failN = Number(p.esPatFailN ?? 3);
              if (patFbUpOn) {
                patFbUpAge += 1;
                if (brickLevel < patFbUpLevel) {
                  patFbUpOn = false;
                  if (patEn('Failed Breakout')) codes.push('FB');
                } else if (patFbUpAge > failN) {
                  patFbUpOn = false;
                }
              }
              if (patFbDnOn) {
                patFbDnAge += 1;
                if (brickLevel > patFbDnLevel) {
                  patFbDnOn = false;
                  if (patEn('Failed Breakout')) codes.push('FB');
                } else if (patFbDnAge > failN) {
                  patFbDnOn = false;
                }
              }

              const brkUp = patNewDir === 1 && Number.isFinite(patSwingHigh) && brickLevel > patSwingHigh && !patBrokeH;
              const brkDn = patNewDir === -1 && Number.isFinite(patSwingLow) && brickLevel < patSwingLow && !patBrokeL;
              if (brkUp || brkDn) {
                if (brkUp) {
                  patBrokeH = true;
                  patFbUpOn = true;
                  patFbUpLevel = patSwingHigh;
                  patFbUpAge = 0;
                } else {
                  patBrokeL = true;
                  patFbDnOn = true;
                  patFbDnLevel = patSwingLow;
                  patFbDnAge = 0;
                }
                if (patEn('Swing Breakout')) codes.push('SB');
                if (patPrevLeg === 1 && patEn('One-Back Extension')) codes.push('1BX');
                if (patPrevLeg === 2 && patEn('Two-Back Extension')) codes.push('2BX');
                if (patPrevLeg >= 3 && patEn('Corrective Swing Extension')) codes.push('CSX');
              }

              if (patRev && patEn('Zigzag') && patZzRun === Number(p.esPatZigN ?? 4)) codes.push('ZZ');
              if (patEn('Multi-Brick') && patLegBricks === Number(p.esPatMultiN ?? 5)) codes.push('MB');
              const impM = Number(p.esPatImpMult ?? 1.5);
              if (patEn('Impulsive Swing Extension') && patPrev2Leg >= 2 && patLegBricks > impM * patPrev2Leg && patLegBricks - 1 <= impM * patPrev2Leg) {
                codes.push('ISX');
              }
              if (patEn('Strike Back') && patPrevLeg >= Number(p.esPatStrikeMin ?? 3) && patLegBricks === patPrevLeg) {
                codes.push('SK');
              }
              if (patEn('Swing Engulfing') && patPrevLeg >= Number(p.esPatEngMin ?? 2) && patLegBricks === patPrevLeg + 1) {
                codes.push('SE');
              }
              if (patEn('Range Breakout')) {
                const [rhi, rlo] = patHL(patLv, Number(p.esPatRbN ?? 10));
                if (Number.isFinite(rhi) && (rhi - rlo) / stepSize <= Number(p.esPatRbH ?? 4) + 0.01) {
                  if (brickLevel > rhi || brickLevel < rlo) codes.push('RB');
                }
              }

              patLv.push(brickLevel);
              if (patLv.length > 30) patLv.shift();

              const [chi, clo] = patHL(patLv, Number(p.esPatClN ?? 8));
              const inCl = Number.isFinite(chi) && (chi - clo) / stepSize <= Number(p.esPatClH ?? 2) + 0.01;
              if (inCl && !patClOn && patEn('Brick Cluster')) codes.push('BC');
              patClOn = inCl;

              const boxN = Number(p.esPatBoxN ?? 12);
              const [bhi, blo] = patHL(patLv, boxN);
              const inBox =
                Number.isFinite(bhi) &&
                (bhi - blo) / stepSize <= Number(p.esPatBoxH ?? 4) + 0.01 &&
                patTouch(patLv, boxN, bhi, 0.25 * stepSize) >= 2 &&
                patTouch(patLv, boxN, blo, 0.25 * stepSize) >= 2;
              if (inBox && !patBoxOn && patEn('Rectangle / Box')) codes.push('BOX');
              patBoxOn = inBox;

              if (codes.length > 0) {
                barPatCodes = codes.join('+');
                barPatDir = patNewDir;
                barPatPrice = brickLevel;
              }
            }
          }

          if (barPatCodes) {
            patternMarkers.push({
              time: bars[i].time,
              position: barPatDir === 1 ? 'belowBar' : 'aboveBar',
              color: barPatDir === 1 ? (p.esPatBullCol || '#009688') : (p.esPatBearCol || '#f44336'),
              shape: barPatDir === 1 ? 'arrowUp' : 'arrowDown',
              text: barPatCodes,
              price: barPatPrice,
              size: 1,
            });
          }

          latestBrickSize = isLogPctMode
            ? Math.max(Math.abs(brickLevel) * pctFactor, mintick)
            : baseStep;
        }

        const stCur = stDirection === 1 ? stFinalLower : stFinalUpper;
        if (Number.isFinite(stCur)) stLineCont = stCur;
        renkoLevelOut[i] = brickLevel;
        renkoDirOut[i] = renkoDir;
        stStateOut[i] = stDirection;
        stLineOut[i] = stLineCont;
        renkoAtrHistAvgOut[i] =
          brickSizeHist.length > 0
            ? brickSizeHist.reduce((a, x) => a + x, 0) / brickSizeHist.length
            : stdClose[i] * 0.005;
      }
    }

    // 7. Source-Based ATR Trailing Line
    const atrTrailArr = new Array(n).fill(NaN);
    const atrDirArr = new Array(n).fill(0);
    const atrSizeArr = new Array(n).fill(NaN);

    if (atrEnabled) {
      const atrPer = Math.max(1, Math.floor(Number(p.esAtrPeriod ?? 14)));
      const atrTf = p.esAtrTimeframe || 'chart';
      let srcArr;
      let rawAtrArr;

      if (atrTf === 'chart' || atrTf === chartInterval) {
        srcArr = candleSrc.close;
        rawAtrArr = rma(stdTRRaw, atrPer);
        if (!isDirect) rawAtrArr = alignArrayToBars(rawCandles, rawAtrArr, bars);
      } else {
        const tfCandles = context.getCandlesForTimeframe?.(atrTf) || rawCandles;
        const tfSrc = computeCandleSourceOHLC(p.esCandleType, p.esCandleLength, p.esKernelType, tfCandles, tfCandles, true);
        const tfAtr = rma(computeTrueRange(tfCandles), atrPer);
        srcArr = alignArrayToBars(tfCandles, tfSrc.close, bars);
        rawAtrArr = alignArrayToBars(tfCandles, tfAtr, bars);
      }

      const ratioLen = Math.max(1, Math.floor(Number(p.esAtrRatioLength ?? 100)));
      const atrAvgArr = sma(rawAtrArr, ratioLen);
      const useRatio = Boolean(p.esAtrUseRatioMult);
      const keyStatic = Number(p.esAtrKeyStatic ?? 2.0);
      const baseMult = Number(p.esAtrBaseMult ?? 2.5);
      const flipPct = Number(p.esAtrFlipBufferPct ?? 15.0) / 100.0;
      const t1At = Number(p.esAtrTight1At ?? 2.0);
      const t1Fac = Number(p.esAtrTight1Factor ?? 0.7);
      const t2At = Number(p.esAtrTight2At ?? 4.0);
      const t2Fac = Number(p.esAtrTight2Factor ?? 0.5);

      let trail = NaN;
      let dir = 0;
      let frozenDist = NaN;
      let entry = NaN;
      let extreme = NaN;

      for (let i = 0; i < n; i++) {
        const s = srcArr[i];
        const atr = rawAtrArr[i];
        atrSizeArr[i] = atr;
        if (!Number.isFinite(s) || !Number.isFinite(atr) || atr <= 0) {
          atrTrailArr[i] = trail;
          atrDirArr[i] = dir;
          continue;
        }
        const ratio = Number.isFinite(atrAvgArr[i]) && atrAvgArr[i] > 0 ? Math.max(0.75, Math.min(1.5, atr / atrAvgArr[i])) : 1.0;
        const activeKey = useRatio ? baseMult * ratio : keyStatic;
        const dist = activeKey * atr;
        const prevTrail = Number.isFinite(trail) ? trail : s;
        const flipBuf = atr * flipPct;
        if (!Number.isFinite(frozenDist)) frozenDist = dist;

        let profit = 0;
        if (dir === 1 && Number.isFinite(entry)) {
          extreme = Number.isFinite(extreme) ? Math.max(extreme, s) : Math.max(entry, s);
          profit = (extreme - entry) / atr;
        } else if (dir === -1 && Number.isFinite(entry)) {
          extreme = Number.isFinite(extreme) ? Math.min(extreme, s) : Math.min(entry, s);
          profit = (entry - extreme) / atr;
        }

        const tighten = profit >= t2At ? t2Fac : profit >= t1At ? t1Fac : 1.0;
        const effDist = frozenDist * tighten;
        const effBuf = tighten < 1.0 ? 0 : flipBuf;

        if (dir === 1) {
          if (s < prevTrail - effBuf) {
            dir = -1;
            frozenDist = dist;
            trail = s + frozenDist;
            entry = s;
            extreme = s;
          } else {
            trail = Math.max(prevTrail, s - effDist);
          }
        } else if (dir === -1) {
          if (s > prevTrail + effBuf) {
            dir = 1;
            frozenDist = dist;
            trail = s - frozenDist;
            entry = s;
            extreme = s;
          } else {
            trail = Math.min(prevTrail, s + effDist);
          }
        } else {
          if (s > prevTrail + flipBuf) {
            dir = 1;
            frozenDist = dist;
            trail = s - frozenDist;
            entry = s;
            extreme = s;
          } else if (s < prevTrail - flipBuf) {
            dir = -1;
            frozenDist = dist;
            trail = s + frozenDist;
            entry = s;
            extreme = s;
          } else {
            trail = s > prevTrail ? s - frozenDist : s + frozenDist;
          }
        }
        atrTrailArr[i] = trail;
        atrDirArr[i] = dir;
      }
    }

    // 8. 5-SuperTrend Cluster Candle Coloring + Volume Pressure Opacity
    let barColors = null;
    if (p.esUseClusterColor || p.esShowVolumeCandle) {
      barColors = new Map();
      let clusterNetScores = null;

      if (p.esUseClusterColor) {
        const clSrc = stdHlc3;
        const vols = stdVolumes;
        const specs = [
          { atr: p.esClAtr1, fac: p.esClFac1, ma: p.esClMa1, len: p.esClLen1, w: p.esClW1 },
          { atr: p.esClAtr2, fac: p.esClFac2, ma: p.esClMa2, len: p.esClLen2, w: p.esClW2 },
          { atr: p.esClAtr3, fac: p.esClFac3, ma: p.esClMa3, len: p.esClLen3, w: p.esClW3 },
          { atr: p.esClAtr4, fac: p.esClFac4, ma: p.esClMa4, len: p.esClLen4, w: p.esClW4 },
          { atr: p.esClAtr5, fac: p.esClFac5, ma: p.esClMa5, len: p.esClLen5, w: p.esClW5 },
        ];
        const wSum = Math.max(specs.reduce((acc, s) => acc + Math.max(0, Number(s.w ?? 0)), 0), 1e-7);
        const dirsList = specs.map((sp) => {
          const maSeries = kernelRegression(Math.max(1, Math.floor(Number(sp.len ?? 5))), sp.ma || 'EMA', clSrc, vols);
          const atrSeries = rma(stdTRRaw, Math.max(1, Math.floor(Number(sp.atr ?? 10))));
          const d = computeClusterSupertrendDir(maSeries, atrSeries, Math.max(0.01, Number(sp.fac ?? 2)));
          return isDirect ? d : alignArrayToBars(rawCandles, d, bars);
        });

        clusterNetScores = new Array(n).fill(0);
        for (let i = 0; i < n; i++) {
          let bullW = 0;
          let bearW = 0;
          for (let m = 0; m < 5; m++) {
            const wt = Math.max(0, Number(specs[m].w ?? 0));
            if (dirsList[m][i] > 0) bullW += wt;
            else if (dirsList[m][i] < 0) bearW += wt;
          }
          clusterNetScores[i] = (bullW - bearW) / wSum;
        }
      }

      const neutralCol = p.esClusterNeutralColor || '#ff9800';
      const clBullCol = p.esClusterBullColor || '#00ff00';
      const clBearCol = p.esClusterBearColor || '#f7525f';
      const maxFade = Math.max(1, Math.min(99, Number(p.esVolHighlightStrength ?? 70)));

      for (let i = 0; i < n; i++) {
        let baseCol;
        if (clusterNetScores) {
          const net = clusterNetScores[i];
          const str = Math.abs(net);
          baseCol = net > 0 ? lerpColor(neutralCol, clBullCol, str, 1) : lerpColor(neutralCol, clBearCol, str, 1);
        } else {
          const isUp = bars[i].close > bars[i].open;
          const isDn = bars[i].close < bars[i].open;
          baseCol = isUp ? bullColor : isDn ? bearColor : '#787b86';
        }
        if (p.esShowVolumeCandle) {
          const transp = Math.min(100 - volSmoothed[i] * 100, maxFade);
          const alpha = Math.max(0.08, Math.min(1, 1 - transp / 100));
          const { r, g, b } = parseColorRgb(baseCol.startsWith('#') ? baseCol : rgbToHex(baseCol));
          barColors.set(bars[i].time, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
        } else {
          barColors.set(bars[i].time, baseCol);
        }
      }
    }

    // 9. Build Plots, Fills, Dots, Glow, Signals & Pattern Markers
    const lines = [];
    const fills = [];
    const dots = [];
    const markers = [...patternMarkers];
    const zones = [];
    const floatingLabels = [];

    // Optional Source Candle Close line
    if (p.esShowSourceCandles) {
      lines.push(
        ...buildSegmentedLines(
          bars.map((b, i) => ({
            time: b.time,
            value: candleSrc.close[i],
            color: candleSrc.close[i] >= candleSrc.open[i] ? bullColor : bearColor,
            connectPrevious: true,
          })),
          { prefix: 'es-src-candles', lineWidth: Math.max(1, lineWidth), disableAura: true }
        )
      );
    }

    // Individual Lines (skipping the one handled by Glow Engine if active)
    if (p.esShowKernelLine && glowId !== 1) {
      lines.push(
        ...buildSegmentedLines(
          bars.map((b, i) => ({
            time: b.time,
            value: kernel1[i],
            color: kernelBullArr[i] ? bullColor : bearColor,
            connectPrevious: true,
          })),
          { prefix: 'es-kernel1', lineWidth }
        )
      );
    }
    if (p.esShowKernelLine && p.esShowKernel2) {
      const k2Pts = bars
        .map((b, i) => ({ time: b.time, value: kernel2[i] }))
        .filter((pt) => Number.isFinite(pt.value));
      if (k2Pts.length > 0) {
        lines.push({
          id: 'es-kernel2',
          color: colorWithAlpha(bullColor, 0.55),
          lineWidth,
          disableAura: true,
          lastValueVisible: false,
          data: k2Pts,
        });
      }
    }
    if (p.esShowKernelLine && p.esShowKernel2 && p.esShowKernelCross) {
      for (let i = 0; i < n; i++) {
        if (kernelCrossUpArr[i] && Number.isFinite(kernel1[i])) {
          dots.push({ time: bars[i].time, price: kernel1[i], color: bullColor, radius: 3.5 });
        } else if (kernelCrossDnArr[i] && Number.isFinite(kernel1[i])) {
          dots.push({ time: bars[i].time, price: kernel1[i], color: bearColor, radius: 3.5 });
        }
      }
    }

    if (p.esShowAtrLine && glowId !== 2) {
      lines.push(
        ...buildSegmentedLines(
          bars.map((b, i) => ({
            time: b.time,
            value: atrTrailArr[i],
            color: atrDirArr[i] === 1 ? bullColor : atrDirArr[i] === -1 ? bearColor : '#787b86',
            connectPrevious: false,
          })),
          { prefix: 'es-atr-line', lineWidth }
        )
      );
    }

    // Renko Supertrend (Bull/Bear linebr segments + Fill + Start Markers)
    if (p.esShowRenkoSupertrend && renkoEnabled && glowId !== 3) {
      const stBullPts = [];
      const stBearPts = [];
      const fillAlpha = Math.max(0, Math.min(1, 1 - Number(p.esRenkoStFillTransp ?? 80) / 100));
      const fillPts = [];

      for (let i = 0; i < n; i++) {
        const val = stLineOut[i];
        const t = bars[i].time;
        const dir = stStateOut[i];
        const prevDir = i > 0 ? stStateOut[i - 1] : 0;
        const hl2 = (bars[i].high + bars[i].low) * 0.5;

        if (Number.isFinite(val)) {
          if (dir === 1) {
            stBullPts.push({ time: t, value: val, color: bullColor });
            stBearPts.push({ time: t, value: NaN, color: bearColor });
            if (prevDir !== 1) {
              dots.push({ time: t, price: val, color: bullColor, radius: 4 });
            }
          } else {
            stBearPts.push({ time: t, value: val, color: bearColor });
            stBullPts.push({ time: t, value: NaN, color: bullColor });
            if (prevDir !== -1) {
              dots.push({ time: t, price: val, color: bearColor, radius: 4 });
            }
          }
          if (fillAlpha > 0) {
            fillPts.push({
              time: t,
              y1: val,
              y2: hl2,
              color: colorWithAlpha(dir === 1 ? bullColor : bearColor, fillAlpha),
            });
          }
        }
      }
      lines.push(...buildSegmentedLines(stBullPts, { prefix: 'es-renko-st-bull', lineWidth }));
      lines.push(...buildSegmentedLines(stBearPts, { prefix: 'es-renko-st-bear', lineWidth }));
      if (fillPts.length > 1) fills.push({ id: 'es-renko-st-fill', points: fillPts });
    }

    // Renko Line (step line colored by Kernel cross state or Renko direction)
    if (p.esShowRenkoLine && renkoEnabled && glowId !== 4) {
      lines.push(
        ...buildSegmentedLines(
          bars.map((b, i) => {
            const isBull =
              kernelCrossStateArr[i] !== 0 ? kernelCrossStateArr[i] === 1 : renkoDirOut[i] === 1;
            return {
              time: b.time,
              value: renkoLevelOut[i],
              color: isBull ? bullColor : bearColor,
              connectPrevious: false,
            };
          }),
          { prefix: 'es-renko-line', lineWidth, lineType: 1 }
        )
      );
    }

    // Glow Engine
    if (glowId !== 0) {
      const bandMult = Math.max(0.5, Number(p.esBandDistanceMult ?? 0.9));
      const nearMaxFade = Math.max(1, Math.min(99, Number(p.esBandNearStrength ?? 70)));
      const edgeTransp = Math.max(50, Math.min(99, Number(p.esBandEdgeTransparency ?? 92)));
      const edgeAlpha = 1 - edgeTransp / 100;
      const chartAtrArr = glowId === 1 ? rma(stdTRRaw, Math.max(1, Math.floor(Number(p.esKernelBandwidth ?? 10)))) : [];

      const glowLinePts = [];
      const glowBandPts = [];

      for (let i = 0; i < n; i++) {
        const t = bars[i].time;
        let gVal = NaN;
        let gBull = false;

        if (glowId === 1 && p.esShowKernelLine) {
          gVal = kernel1[i];
          gBull = kernelBullArr[i];
        } else if (glowId === 2 && p.esShowAtrLine) {
          gVal = atrTrailArr[i];
          gBull = atrDirArr[i] === 1;
        } else if (glowId === 3 && p.esShowRenkoSupertrend && renkoEnabled) {
          gVal = stLineOut[i];
          gBull = (i > 0 ? stStateOut[i - 1] : stStateOut[i]) === 1;
        } else if (glowId === 4 && p.esShowRenkoLine && renkoEnabled) {
          gVal = renkoLevelOut[i];
          gBull = kernelCrossStateArr[i] !== 0 ? kernelCrossStateArr[i] === 1 : renkoDirOut[i] === 1;
        }

        const bandTransp = Math.min(100 - volSmoothed[i] * 100, nearMaxFade);
        const nearAlpha = 1 - bandTransp / 100;
        const lineAlpha = p.esShowVolumeLineColor ? nearAlpha : 1;
        const baseC = gBull ? bullColor : bearColor;

        glowLinePts.push({
          time: t,
          value: gVal,
          color: colorWithAlpha(baseC, lineAlpha),
          connectPrevious: glowId === 1,
        });

        if (p.esShowVolatilityGlow && Number.isFinite(gVal)) {
          const bandSz =
            glowId === 1
              ? (Number.isFinite(chartAtrArr[i]) ? chartAtrArr[i] : stdClose[i] * 0.005)
              : glowId === 2
                ? (Number.isFinite(atrSizeArr[i]) ? atrSizeArr[i] : stdClose[i] * 0.005)
                : renkoAtrHistAvgOut[i];
          const bDist = (bandSz || stdClose[i] * 0.005) * bandMult;
          glowBandPts.push({
            time: t,
            y1: gVal,
            y2: gBull ? gVal - bDist : gVal + bDist,
            color: colorWithAlpha(baseC, Math.max(edgeAlpha, nearAlpha * 0.45)),
          });
        }
      }

      lines.push(...buildSegmentedLines(glowLinePts, { prefix: 'es-glow-target', lineWidth: 3 }));
      if (p.esShowVolatilityGlow && glowBandPts.length > 1) {
        fills.push({ id: 'es-volatility-glow', points: glowBandPts });
      }
    }

    // Signal Engine (State-Change BUY / SELL)
    if (signalId !== 0) {
      let lastSigDir = 0;
      for (let i = 0; i < n; i++) {
        let buyRaw = false;
        let sellRaw = false;
        if (signalId === 1 && p.esShowKernelLine) {
          buyRaw = kernelBullArr[i];
          sellRaw = !kernelBullArr[i] && Number.isFinite(kernel1[i]);
        } else if (signalId === 2 && p.esShowAtrLine) {
          buyRaw = atrDirArr[i] === 1;
          sellRaw = atrDirArr[i] === -1;
        } else if (signalId === 3 && p.esShowRenkoSupertrend && renkoEnabled) {
          const prevSt = i > 0 ? stStateOut[i - 1] : stStateOut[i];
          buyRaw = prevSt === 1 && Number.isFinite(stLineOut[i]);
          sellRaw = prevSt === -1 && Number.isFinite(stLineOut[i]);
        } else if (signalId === 4 && p.esShowRenkoLine && renkoEnabled && i > 0) {
          if (Number.isFinite(renkoLevelOut[i - 1])) {
            buyRaw = stdClose[i - 1] > renkoLevelOut[i - 1];
            sellRaw = stdClose[i - 1] <= renkoLevelOut[i - 1];
          }
        }

        if (buyRaw && lastSigDir !== 1) {
          lastSigDir = 1;
          markers.push({
            time: bars[i].time,
            position: 'belowBar',
            color: bullColor,
            shape: 'arrowUp',
            text: 'BUY',
            size: 1,
          });
        } else if (sellRaw && lastSigDir !== -1) {
          lastSigDir = -1;
          markers.push({
            time: bars[i].time,
            position: 'aboveBar',
            color: bearColor,
            shape: 'arrowDown',
            text: 'SELL',
            size: 1,
          });
        }
      }
    }

    // 10. Angle Label
    if (p.esShowAngleLabel && n >= 3 && Number.isFinite(kernel1[n - 1]) && Number.isFinite(kernel1[n - 2])) {
      const kCur = kernel1[n - 1];
      const kPrev = kernel1[n - 2];
      const pctChg = kPrev !== 0 ? ((kCur - kPrev) / kPrev) * 100 : 0;
      const deg = Math.atan(pctChg * 200) * (180 / Math.PI);
      const absDeg = Math.abs(deg);
      const stateTxt =
        absDeg < 5 ? 'Dead Sideways'
          : absDeg < 15 ? 'Weak Sideways'
          : absDeg < 25 ? 'Borderline'
          : absDeg < 35 ? 'Slow Trend'
          : 'Strong Trend';
      const trendTxt = deg >= 0 ? 'Bullish' : 'Bearish';
      const col = absDeg < 15 ? '#94a3b8' : absDeg < 25 ? '#eab308' : deg >= 0 ? bullColor : bearColor;
      floatingLabels.push({
        time: bars[n - 1].time,
        price: kCur,
        text: `${Math.round(deg)}° ${trendTxt} · ${stateTxt}`,
        color: col,
      });
    }

    // 11. Support / Resistance + HTF Pivots + PDH / PWH / PMH
    if (p.esShowSupportResistance) {
      const leftB = Math.max(1, Math.floor(Number(p.esSrLeftBars ?? 15)));
      const rightB = Math.max(1, Math.floor(Number(p.esSrRightBars ?? 15)));
      const maxLvls = Math.max(1, Math.floor(Number(p.esSrMaxLevels ?? 3)));
      const mergeMult = Math.max(0.05, Number(p.esSrMergeAtr ?? 0.5));
      const zoneMult = Math.max(0.01, Number(p.esSrZoneAtr ?? 0.15));
      const srAtrArr = rma(stdTRRaw, 14);
      const srLevels = [];

      const addOrMergeSr = (arr, price, isRes, startTimeReal, atrVal, prefix, lw) => {
        const safeAtr = Number.isFinite(atrVal) && atrVal > 0 ? atrVal : mintick;
        let merged = false;
        for (const lv of arr) {
          if (lv.isRes === isRes && Math.abs(lv.price - price) <= safeAtr * mergeMult) {
            lv.touches += 1;
            merged = true;
            break;
          }
        }
        if (!merged) {
          arr.push({ price, isRes, touches: 1, startTimeReal, atr: safeAtr, prefix, lw });
          const sameSide = arr.filter((l) => l.isRes === isRes);
          if (sameSide.length > maxLvls) {
            const idx = arr.findIndex((l) => l.isRes === isRes);
            if (idx >= 0) arr.splice(idx, 1);
          }
        }
      };

      const checkBreaks = (arr, closeVal) => {
        for (let k = arr.length - 1; k >= 0; k--) {
          const lv = arr[k];
          if ((lv.isRes && closeVal > lv.price) || (!lv.isRes && closeVal < lv.price)) {
            arr.splice(k, 1);
          }
        }
      };

      for (let i = 0; i < rawCandles.length; i++) {
        checkBreaks(srLevels, rawCandles[i].close);
        if (i >= leftB + rightB) {
          const pIdx = i - rightB;
          const candH = rawCandles[pIdx].high;
          const candL = rawCandles[pIdx].low;
          let isPh = true;
          let isPl = true;
          for (let j = pIdx - leftB; j <= pIdx + rightB; j++) {
            if (j === pIdx) continue;
            if (rawCandles[j].high >= candH) isPh = false;
            if (rawCandles[j].low <= candL) isPl = false;
            if (!isPh && !isPl) break;
          }
          if (isPh) addOrMergeSr(srLevels, candH, true, rawCandles[pIdx].time, srAtrArr[i], '', 1);
          if (isPl) addOrMergeSr(srLevels, candL, false, rawCandles[pIdx].time, srAtrArr[i], '', 1);
        }
      }

      const htfLevels = [];
      if (p.esSrShowHtf && p.esSrHtfTf && p.esSrHtfTf !== chartInterval) {
        const htfCandles = context.getCandlesForTimeframe?.(p.esSrHtfTf) || [];
        const htfB = Math.max(1, Math.floor(Number(p.esSrHtfBars ?? 5)));
        const htfAtr = rma(computeTrueRange(htfCandles), 14);
        let hPtr = 0;
        for (let i = 0; i < rawCandles.length; i++) {
          checkBreaks(htfLevels, rawCandles[i].close);
          while (hPtr < htfCandles.length && htfCandles[hPtr].time <= rawCandles[i].time) {
            if (hPtr >= htfB * 2) {
              const pIdx = hPtr - htfB;
              const candH = htfCandles[pIdx].high;
              const candL = htfCandles[pIdx].low;
              let isPh = true;
              let isPl = true;
              for (let j = pIdx - htfB; j <= pIdx + htfB; j++) {
                if (j === pIdx) continue;
                if (htfCandles[j].high >= candH) isPh = false;
                if (htfCandles[j].low <= candL) isPl = false;
                if (!isPh && !isPl) break;
              }
              if (isPh) addOrMergeSr(htfLevels, candH, true, htfCandles[pIdx].time, htfAtr[hPtr], `${p.esSrHtfTf} `, 2);
              if (isPl) addOrMergeSr(htfLevels, candL, false, htfCandles[pIdx].time, htfAtr[hPtr], `${p.esSrHtfTf} `, 2);
            }
            hPtr++;
          }
        }
      }

      const endBarTime = bars[n - 1].time;
      for (const lv of [...srLevels, ...htfLevels]) {
        const x1 = mapRealTimeToDisplayTime(lv.startTimeReal, bars);
        if (x1 == null) continue;
        const col = lv.isRes ? bearColor : bullColor;
        const z = lv.atr * zoneMult;
        const touchStr = p.esSrShowTouches && lv.touches > 1 ? ` x${lv.touches}` : '';
        zones.push({
          x1,
          x2: endBarTime,
          extendToRightEdge: true,
          pTop: p.esSrUseZone ? lv.price + z : lv.price,
          pBot: p.esSrUseZone ? lv.price - z : lv.price,
          pMid: lv.price,
          fillColor: p.esSrUseZone ? colorWithAlpha(col, 0.12) : null,
          lineColor: col,
          lineWidth: lv.lw || 1,
          showBorder: false,
          showTop: false,
          showBot: false,
          showMid: true,
          label: `${lv.prefix}${lv.isRes ? 'R' : 'S'} ${lv.price.toFixed(2)}${touchStr}`,
          labelPos: 'above',
          labelColor: col,
        });
      }

      if (p.esSrShowPrev) {
        const pushPrevHL = (tf, hiLbl, loLbl) => {
          const cs = tf === chartInterval ? rawCandles : context.getCandlesForTimeframe?.(tf) || [];
          if (cs.length < 2) return;
          const prev = cs[cs.length - 2];
          const x1 = mapRealTimeToDisplayTime(prev.time, bars);
          if (x1 == null) return;
          for (const [price, lbl] of [[prev.high, hiLbl], [prev.low, loLbl]]) {
            zones.push({
              x1,
              x2: endBarTime,
              extendToRightEdge: true,
              pTop: price,
              pBot: price,
              pMid: price,
              fillColor: null,
              lineColor: 'rgba(148, 163, 184, 0.72)',
              lineWidth: 1,
              dashed: true,
              showMid: true,
              label: `${lbl} ${price.toFixed(2)}`,
              labelPos: 'above',
              labelColor: '#cbd5e1',
            });
          }
        };
        pushPrevHL('1d', 'PDH', 'PDL');
        pushPrevHL('1wk', 'PWH', 'PWL');
        pushPrevHL('1mo', 'PMH', 'PML');
      }
    }

    // 12. ADX + RSI + Delta% + Dashboard Snapshot
    let dashboardData = null;
    if (p.esShowDashboard) {
      const adxArr = computeAdx(rawCandles, p.esAdxLength);
      const rsiArr = rsi(stdCloses, Math.max(1, Math.floor(Number(p.esRsiLength ?? 14))));
      const deltaLb = Math.max(1, Math.floor(Number(p.esDeltaLookback ?? 14)));

      let sumDelta = 0;
      let sumVol = 0;
      let sumRangePct = 0;
      const start = Math.max(0, rawCandles.length - deltaLb);
      for (let i = start; i < rawCandles.length; i++) {
        const c = rawCandles[i];
        const v = c.volume || 0;
        const sign = c.close > c.open ? 1 : c.close < c.open ? -1 : 0;
        sumDelta += v * sign;
        sumVol += v;
        const rng = Math.max(c.high - c.low, mintick);
        sumRangePct += ((c.close - c.open) / rng) * 100;
      }
      const deltaPct = sumVol > 0 ? (sumDelta / sumVol) * 100 : sumRangePct / Math.max(1, rawCandles.length - start);

      const lastAtrVal = atrTrailArr.at(-1);
      const lastAtrDir = atrDirArr.at(-1) || 0;
      const lastStVal = stLineOut.at(-1);
      const lastStDir = stStateOut.at(-1) || 1;
      const lastRenkoVal = renkoLevelOut.at(-1);
      const lastCross = kernelCrossStateArr.at(-1) || 0;
      const lastRenkoBull = lastCross !== 0 ? lastCross === 1 : renkoDirOut.at(-1) === 1;
      const lastAdx = adxArr.at(-1);
      const lastRsi = rsiArr.at(-1);

      const tradeTfCode = (p.esTradeTimeframe || '30m').toUpperCase();
      let brickExtra = '';
      if (p.esBrickSizeMode === 'Volatility %') {
        brickExtra = ` [${latestVolBrickPct.toFixed(3)}%]`;
      } else if (isAdaptiveMode) {
        brickExtra = ` [${(adaptivePctByBar.at(-1) || 0.1).toFixed(3)}%]`;
      } else if (isPresetMode) {
        brickExtra = ` [${presetPct.toFixed(3)}%]`;
      } else if (p.esRoundBrick && p.esBrickSizeMode === 'ATR' && Number.isFinite(latestAtrBrickRaw)) {
        brickExtra = ` · raw ${latestAtrBrickRaw.toFixed(2)}`;
      }

      dashboardData = {
        type: 'elite_shikhar',
        size: p.esTableTextSize || 'Normal',
        engineMode: p.esRenkoEngineMode === 'Chart Timeframe Based Renko' ? 'Chart TF Based' : 'Trend TF Based',
        renkoEnabled,
        brickMode: isPresetMode ? `${p.esBrickSizeMode} · ${p.esBrickTradeStyle}` : p.esBrickSizeMode,
        masterAtr: latestMasterAtr,
        masterAtrSource: p.esMasterAtrSource,
        brickSize: latestBrickSize,
        tradeTfCode,
        brickExtra,
        stDir: lastStDir,
        stValue: lastStVal,
        renkoBull: lastRenkoBull,
        renkoValue: lastRenkoVal,
        atrDir: lastAtrDir,
        atrValue: lastAtrVal,
        adxLength: Math.floor(Number(p.esAdxLength ?? 14)),
        adxValue: Number.isFinite(lastAdx) ? lastAdx : 0,
        rsiLength: Math.floor(Number(p.esRsiLength ?? 14)),
        rsiValue: Number.isFinite(lastRsi) ? lastRsi : 50,
        deltaPct,
      };
    }

    // 13. Legend Map & Summary
    const legendMap = new Map();
    for (let i = 0; i < n; i++) {
      const val = Number.isFinite(stLineOut[i]) ? stLineOut[i] : renkoLevelOut[i];
      if (!Number.isFinite(val)) continue;
      legendMap.set(bars[i].time, {
        value: val,
        direction: stStateOut[i] === -1 ? -1 : 1,
      });
    }
    const lastVal = stLineOut.at(-1) ?? renkoLevelOut.at(-1);
    const lastDir = stStateOut.at(-1) === -1 ? -1 : 1;
    const latestSummary = Number.isFinite(lastVal)
      ? { value: lastVal, direction: lastDir }
      : null;

    return {
      lines,
      markers,
      fills,
      zones,
      dots,
      floatingLabels,
      barColors,
      legendMap,
      latestSummary,
      dashboardData,
    };
  },
};

function rgbToHex(rgbStr) {
  const m = /rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(String(rgbStr || ''));
  if (!m) return '#00bcd4';
  const toHex = (v) => Number(v).toString(16).padStart(2, '0');
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
}
