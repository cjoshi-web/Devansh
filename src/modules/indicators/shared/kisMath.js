/**
 * Keep It Simple v2.0 — Kernel Regression & Moving Average Math Library
 * Faithful JavaScript port of all 37 Moving Average / Kernel styles and
 * 28 source series transformations from Keep It Simple v2.0 PineScript.
 */

export const STEP_SOURCE_OPTIONS = [
  'Real Price',
  'Chart Native',
  'SMA',
  'EMA',
  'WMA',
  'RMA',
  'ALMA',
  'DEMA',
  'TMA',
  'VWMA',
  'ZLEMA',
  'HMA',
  'TEMA',
  'SuperSmoother',
  'Heikin Ashi',
  'Linear Regression',
  'Linear Regression Heikin Ashi',
  'Kernel Regression',
  'Epanechnikov',
  'Triangular',
  'McGinley Dynamic',
  'JMA',
  'KAMA',
  'FRAMA',
  'VIDYA',
  'Median',
  'Smoothed Heikin Ashi',
  'T3',
];

export const MA_TYPE_OPTIONS = [
  'EMA',
  'SMA',
  'WMA',
  'HMA',
  'RMA',
  'VWMA',
  'LSMA',
  'ALMA',
  'DEMA',
  'TEMA',
  'ZLEMA',
  'T3',
  'KAMA',
  'McGinley',
  'TMA',
  'SuperSmoother',
  'JMA',
  'FRAMA',
  'VIDYA',
  'Median',
  'Gaussian',
  'Epanechnikov',
  'Logistic',
  'Log Logistic',
  'Cosine',
  'Sinc',
  'Laplace',
  'Quartic',
  'Silverman',
  'Cauchy',
  'Wave',
  'Power',
  'Morters',
  'Heikin Ashi',
  'Linear Regression Heikin Ashi',
  'Smoothed Heikin Ashi',
];

const MA_SHORT_CODES = {
  None: 'RAW',
  'Real Price': 'RAW',
  EMA: 'EMA',
  SMA: 'SMA',
  WMA: 'WMA',
  HMA: 'HMA',
  RMA: 'RMA',
  VWMA: 'VWM',
  LSMA: 'LSM',
  'Linear Regression': 'LSM',
  ALMA: 'ALM',
  DEMA: 'DEM',
  TEMA: 'TEM',
  ZLEMA: 'ZLE',
  T3: 'T3',
  KAMA: 'KAM',
  McGinley: 'MCG',
  'McGinley Dynamic': 'MCG',
  TMA: 'TMA',
  SuperSmoother: 'SSM',
  JMA: 'JMA',
  FRAMA: 'FRA',
  VIDYA: 'VID',
  Median: 'MED',
  Triangular: 'TRI',
  Tent: 'TRI',
  Gaussian: 'GAU',
  'Kernel Regression': 'GAU',
  Epanechnikov: 'EPA',
  Parabolic: 'EPA',
  Logistic: 'LGS',
  'Log Logistic': 'LLG',
  Cosine: 'COS',
  Sinc: 'SNC',
  Laplace: 'LAP',
  Exponential: 'LAP',
  Quartic: 'QRT',
  Silverman: 'SLV',
  Cauchy: 'CCH',
  Wave: 'WAV',
  Power: 'PWR',
  Morters: 'MRT',
  'Heikin Ashi': 'HA',
  'Linear Regression Heikin Ashi': 'LHA',
  'Smoothed Heikin Ashi': 'SHA',
};

export function formatMaShortCode(name) {
  if (!name) return 'EMA';
  return MA_SHORT_CODES[name] || String(name).slice(0, 3).toUpperCase();
}

export function computeTrueRange(bars) {
  const n = bars.length;
  const tr = new Array(n);
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    if (i === 0) {
      tr[i] = Math.max(0, b.high - b.low);
    } else {
      const prevClose = bars[i - 1].close;
      tr[i] = Math.max(
        b.high - b.low,
        Math.abs(b.high - prevClose),
        Math.abs(b.low - prevClose)
      );
    }
  }
  return tr;
}

export function computeHeikinAshiArrays(bars) {
  const n = bars.length;
  const haOpen = new Array(n);
  const haHigh = new Array(n);
  const haLow = new Array(n);
  const haClose = new Array(n);

  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const hc = (b.open + b.high + b.low + b.close) / 4.0;
    const ho = i === 0 ? (b.open + b.close) / 2.0 : (haOpen[i - 1] + haClose[i - 1]) / 2.0;
    haClose[i] = hc;
    haOpen[i] = ho;
    haHigh[i] = Math.max(b.high, ho, hc);
    haLow[i] = Math.min(b.low, ho, hc);
  }
  return { haOpen, haHigh, haLow, haClose };
}

export function sma(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  let sum = 0;
  let valid = 0;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (Number.isFinite(v)) {
      sum += v;
      valid++;
    }
    if (i >= p) {
      const old = src[i - p];
      if (Number.isFinite(old)) {
        sum -= old;
        valid--;
      }
    }
    if (i >= p - 1 && valid === p) {
      out[i] = sum / p;
    }
  }
  return out;
}

export function ema(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const k = 2.0 / (p + 1);
  let prev = NaN;
  let seedSum = 0;
  let seedCount = 0;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (!Number.isFinite(prev)) {
      seedSum += v;
      seedCount++;
      if (seedCount === p) {
        prev = seedSum / p;
        out[i] = prev;
      }
    } else {
      prev = k * v + (1 - k) * prev;
      out[i] = prev;
    }
  }
  return out;
}

export function rma(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const alpha = 1.0 / p;
  let prev = NaN;
  let seedSum = 0;
  let seedCount = 0;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (!Number.isFinite(prev)) {
      seedSum += v;
      seedCount++;
      if (seedCount === p) {
        prev = seedSum / p;
        out[i] = prev;
      }
    } else {
      prev = alpha * v + (1 - alpha) * prev;
      out[i] = prev;
    }
  }
  return out;
}

export function wma(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const denom = (p * (p + 1)) / 2;

  for (let i = p - 1; i < n; i++) {
    let sum = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = src[i - j];
      if (!Number.isFinite(v)) {
        ok = false;
        break;
      }
      sum += v * (p - j);
    }
    if (ok) out[i] = sum / denom;
  }
  return out;
}

export function hma(src, len) {
  const p = Math.max(1, Math.floor(len));
  const half = Math.max(1, Math.floor(p / 2));
  const sqrtLen = Math.max(1, Math.floor(Math.sqrt(p)));
  const w1 = wma(src, half);
  const w2 = wma(src, p);
  const diff = src.map((_, i) =>
    Number.isFinite(w1[i]) && Number.isFinite(w2[i]) ? 2 * w1[i] - w2[i] : NaN
  );
  return wma(diff, sqrtLen);
}

export function vwma(src, volumes, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  for (let i = p - 1; i < n; i++) {
    let pv = 0;
    let vSum = 0;
    let sSum = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const s = src[i - j];
      const v = volumes?.[i - j] ?? 0;
      if (!Number.isFinite(s)) {
        ok = false;
        break;
      }
      pv += s * v;
      vSum += v;
      sSum += s;
    }
    if (ok) {
      out[i] = vSum > 0 ? pv / vSum : sSum / p;
    }
  }
  return out;
}

export function linreg(src, len, offset = 0) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  if (p === 1) return src.slice();

  for (let i = p - 1; i < n; i++) {
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const y = src[i - (p - 1 - j)];
      if (!Number.isFinite(y)) {
        ok = false;
        break;
      }
      sumX += j;
      sumY += y;
      sumXY += j * y;
      sumXX += j * j;
    }
    if (!ok) continue;
    const denom = p * sumXX - sumX * sumX;
    if (denom === 0) {
      out[i] = sumY / p;
      continue;
    }
    const slope = (p * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / p;
    out[i] = intercept + slope * (p - 1 - offset);
  }
  return out;
}

export function alma(src, len, offset = 0.85, sigma = 6) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const m = offset * (p - 1);
  const s = p / sigma;
  const weights = new Array(p);
  let wSum = 0;
  for (let i = 0; i < p; i++) {
    const w = Math.exp(-((i - m) * (i - m)) / (2 * s * s));
    weights[i] = w;
    wSum += w;
  }

  for (let i = p - 1; i < n; i++) {
    let sum = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = src[i - (p - 1 - j)];
      if (!Number.isFinite(v)) {
        ok = false;
        break;
      }
      sum += v * weights[j];
    }
    if (ok && wSum !== 0) out[i] = sum / wSum;
  }
  return out;
}

export function dema(src, len) {
  const e1 = ema(src, len);
  const e2 = ema(e1, len);
  return e1.map((v, i) => (Number.isFinite(v) && Number.isFinite(e2[i]) ? 2 * v - e2[i] : NaN));
}

export function tema(src, len) {
  const e1 = ema(src, len);
  const e2 = ema(e1, len);
  const e3 = ema(e2, len);
  return e1.map((v, i) =>
    Number.isFinite(v) && Number.isFinite(e2[i]) && Number.isFinite(e3[i])
      ? 3 * v - 3 * e2[i] + e3[i]
      : NaN
  );
}

export function tma(src, len) {
  const p = Math.max(1, Math.floor(len));
  return sma(sma(src, Math.ceil(p / 2.0)), Math.floor(p / 2.0) + 1);
}

export function zlema(src, len) {
  const p = Math.max(1, Math.floor(len));
  const lag = Math.floor((p - 1) / 2);
  const adjusted = src.map((v, i) => {
    const lagged = i >= lag ? src[i - lag] : v;
    return Number.isFinite(v) && Number.isFinite(lagged) ? v + (v - lagged) : v;
  });
  return ema(adjusted, p);
}

export function t3(src, len) {
  const b = 0.7;
  const e1 = ema(src, len);
  const e2 = ema(e1, len);
  const e3 = ema(e2, len);
  const e4 = ema(e3, len);
  const e5 = ema(e4, len);
  const e6 = ema(e5, len);
  const c1 = -b * b * b;
  const c2 = 3 * b * b + 3 * b * b * b;
  const c3 = -6 * b * b - 3 * b - 3 * b * b * b;
  const c4 = 1 + 3 * b + b * b * b + 3 * b * b;
  return src.map((_, i) => {
    if (
      !Number.isFinite(e3[i]) ||
      !Number.isFinite(e4[i]) ||
      !Number.isFinite(e5[i]) ||
      !Number.isFinite(e6[i])
    ) {
      return NaN;
    }
    return c1 * e6[i] + c2 * e5[i] + c3 * e4[i] + c4 * e3[i];
  });
}

export function kama(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const fastSC = 2.0 / 3.0;
  const slowSC = 2.0 / 31.0;
  let result = NaN;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (i < p || !Number.isFinite(src[i - p])) {
      result = Number.isFinite(result) ? result : v;
      out[i] = result;
      continue;
    }
    const chg = Math.abs(v - src[i - p]);
    let vol = 0;
    let validVol = true;
    for (let j = 0; j < p; j++) {
      const a = src[i - j];
      const b = src[i - j - 1];
      if (!Number.isFinite(a) || !Number.isFinite(b)) {
        validVol = false;
        break;
      }
      vol += Math.abs(a - b);
    }
    if (!validVol) {
      result = Number.isFinite(result) ? result : v;
      out[i] = result;
      continue;
    }
    const er = vol === 0 ? 0 : chg / vol;
    const sc = Math.pow(er * (fastSC - slowSC) + slowSC, 2);
    const prev = Number.isFinite(result) ? result : v;
    result = prev + sc * (v - prev);
    out[i] = result;
  }
  return out;
}

export function mcGinley(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  let md = NaN;
  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (!Number.isFinite(md) || md <= 0 || v <= 0) {
      md = v;
    } else {
      const ratio = Math.max(0.01, v / md);
      const denom = Math.max(1, 0.6 * p * Math.pow(ratio, 4));
      md = md + (v - md) / denom;
    }
    out[i] = md;
  }
  return out;
}

export function superSmoother(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const a1 = Math.exp((-Math.SQRT2 * Math.PI) / p);
  const b1 = 2 * a1 * Math.cos((Math.SQRT2 * Math.PI) / p);
  const c2 = b1;
  const c3 = -a1 * a1;
  const c1 = 1 - c2 - c3;

  let prevSrc = NaN;
  let ss1 = NaN;
  let ss2 = NaN;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    let cur;
    if (!Number.isFinite(ss1)) {
      cur = v;
    } else {
      const sPrev = Number.isFinite(prevSrc) ? prevSrc : v;
      const y2 = Number.isFinite(ss2) ? ss2 : ss1;
      cur = c1 * ((v + sPrev) / 2) + c2 * ss1 + c3 * y2;
    }
    out[i] = cur;
    prevSrc = v;
    ss2 = ss1;
    ss1 = cur;
  }
  return out;
}

export function jma(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const beta = (0.45 * (p - 1)) / (0.45 * (p - 1) + 2);
  const alpha = beta * beta;
  const phaseRatio = 1.5;

  let e0 = NaN;
  let e1 = 0;
  let e2 = 0;
  let jm = NaN;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (!Number.isFinite(jm)) {
      e0 = v;
      e1 = 0;
      e2 = 0;
      jm = v;
    } else {
      e0 = (1 - alpha) * v + alpha * e0;
      e1 = (v - e0) * (1 - beta) + beta * e1;
      e2 = (e0 + phaseRatio * e1 - jm) * (1 - alpha) * (1 - alpha) + alpha * alpha * e2;
      jm = e2 + jm;
    }
    out[i] = jm;
  }
  return out;
}

export function frama(src, len, highs = null, lows = null) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(2, Math.floor(len));
  const n1 = Math.max(1, Math.floor(p / 2));
  const effP = 2 * n1;
  const hasHL =
    Array.isArray(highs) &&
    Array.isArray(lows) &&
    highs.length === n &&
    lows.length === n;
  let fr = NaN;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (i < effP - 1) {
      fr = Number.isFinite(fr) ? fr : v;
      out[i] = fr;
      continue;
    }
    let hh1 = -Infinity;
    let ll1 = Infinity;
    let c1 = 0;
    for (let j = 0; j < n1; j++) {
      const idx = i - j;
      const hi = hasHL && Number.isFinite(highs[idx]) ? highs[idx] : src[idx];
      const lo = hasHL && Number.isFinite(lows[idx]) ? lows[idx] : src[idx];
      if (!Number.isFinite(hi) || !Number.isFinite(lo)) continue;
      if (hi > hh1) hh1 = hi;
      if (lo < ll1) ll1 = lo;
      c1++;
    }
    let hh2 = -Infinity;
    let ll2 = Infinity;
    let c2 = 0;
    for (let j = n1; j < effP; j++) {
      const idx = i - j;
      const hi = hasHL && Number.isFinite(highs[idx]) ? highs[idx] : src[idx];
      const lo = hasHL && Number.isFinite(lows[idx]) ? lows[idx] : src[idx];
      if (!Number.isFinite(hi) || !Number.isFinite(lo)) continue;
      if (hi > hh2) hh2 = hi;
      if (lo < ll2) ll2 = lo;
      c2++;
    }
    if (c1 === 0 || c2 === 0) {
      fr = Number.isFinite(fr) ? fr : v;
      out[i] = fr;
      continue;
    }
    const hh3 = Math.max(hh1, hh2);
    const ll3 = Math.min(ll1, ll2);
    const N1 = (hh1 - ll1) / n1;
    const N2 = (hh2 - ll2) / n1;
    const N3 = (hh3 - ll3) / effP;
    const rawD =
      N1 + N2 > 0 && N3 > 0 ? (Math.log(N1 + N2) - Math.log(N3)) / Math.LN2 : 1;
    const D = Math.max(1, Math.min(2, rawD));
    let alpha = Math.exp(-4.6 * (D - 1));
    alpha = Math.max(0.01, Math.min(1.0, alpha));
    fr = !Number.isFinite(fr) ? v : alpha * v + (1 - alpha) * fr;
    out[i] = fr;
  }
  return out;
}

export function vidya(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const k = 2.0 / (p + 1);
  let vd = NaN;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (i < p || !Number.isFinite(src[i - p])) {
      vd = Number.isFinite(vd) ? vd : v;
      out[i] = vd;
      continue;
    }
    const mom = Math.abs(v - src[i - p]);
    let vol = 0;
    let validVol = true;
    for (let j = 0; j < p; j++) {
      const a = src[i - j];
      const b = src[i - j - 1];
      if (!Number.isFinite(a) || !Number.isFinite(b)) {
        validVol = false;
        break;
      }
      vol += Math.abs(a - b);
    }
    if (!validVol) {
      vd = Number.isFinite(vd) ? vd : v;
      out[i] = vd;
      continue;
    }
    const cmo = vol !== 0 ? (100 * mom) / vol : 0;
    const alpha = (k * cmo) / 100;
    vd = !Number.isFinite(vd) ? v : alpha * v + (1 - alpha) * vd;
    out[i] = vd;
  }
  return out;
}

export function medianSeries(src, len) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  for (let i = p - 1; i < n; i++) {
    const slice = [];
    for (let j = 0; j < p; j++) {
      const v = src[i - j];
      if (Number.isFinite(v)) slice.push(v);
    }
    if (slice.length === 0) continue;
    slice.sort((a, b) => a - b);
    const sz = slice.length;
    out[i] =
      sz % 2 === 1
        ? slice[Math.floor(sz / 2)]
        : (slice[sz / 2 - 1] + slice[sz / 2]) / 2.0;
  }
  return out;
}

function kernelWeight(u, style) {
  // u = i / len in [0, 1); each kernel scales u to its natural effective bandwidth
  // so tails decay faithfully instead of flattening into an SMA.
  switch (style) {
    case 'Gaussian': {
      const r = 3.0 * u; // sigma = len / 3 -> tail ~0.011
      return Math.exp(-0.5 * r * r);
    }
    case 'Epanechnikov':
    case 'Parabolic':
      return u <= 1 ? 1 - u * u : 0;
    case 'Logistic': {
      const r = 3.0 * u;
      return 1 / (Math.exp(r) + 2 + Math.exp(-r));
    }
    case 'Log Logistic': {
      const r = 2.5 * u;
      return 1 / Math.pow(1 + r, 2);
    }
    case 'Cosine':
      return u <= 1 ? Math.cos((Math.PI / 2) * u) : 0;
    case 'Sinc':
      return u === 0 ? 1.0 : Math.sin(Math.PI * u) / (Math.PI * u);
    case 'Quartic':
      return u <= 1 ? Math.pow(1 - u * u, 2) : 0;
    case 'Laplace':
    case 'Exponential': {
      const r = 2.5 * u;
      return Math.exp(-r);
    }
    case 'Silverman': {
      const r = (2.5 * u) / Math.SQRT2;
      return 0.5 * Math.exp(-r) * Math.sin(r + Math.PI / 4);
    }
    case 'Cauchy': {
      const r = 2.5 * u;
      return 1 / (1 + r * r);
    }
    case 'Wave':
      return u <= 1 ? (1 - u) * Math.cos(Math.PI * u) : 0;
    case 'Power':
      return u <= 1 ? Math.pow(1 - Math.pow(u, 3), 3) : 0;
    case 'Morters': {
      const r = Math.PI * u; // Full raised-cosine (Hann) bell on [0, pi]
      return r <= Math.PI ? 1 + Math.cos(r) : 0;
    }
    case 'Triangular':
    case 'Tent':
    default:
      return u <= 1 ? 1 - u : 0;
  }
}

function synthesizeHaFromSeries(src) {
  const n = src.length;
  const haClose = new Array(n);
  for (let i = 0; i < n; i++) {
    const c = src[i];
    if (!Number.isFinite(c)) {
      haClose[i] = NaN;
      continue;
    }
    const o = i > 0 && Number.isFinite(src[i - 1]) ? src[i - 1] : c;
    const h = Math.max(o, c);
    const l = Math.min(o, c);
    haClose[i] = (o + h + l + c) / 4.0;
  }
  return haClose;
}

export function kernelRegression(bw, style, src, volumes = null, haSrc = null, highs = null, lows = null) {
  const len = Math.max(1, Math.floor(bw));
  switch (style) {
    case 'None':
    case 'Real Price':
      return src.slice();
    case 'SMA':
      return sma(src, len);
    case 'EMA':
      return ema(src, len);
    case 'WMA':
      return wma(src, len);
    case 'HMA':
      return hma(src, len);
    case 'RMA':
      return rma(src, len);
    case 'VWMA':
      return vwma(src, volumes, len);
    case 'LSMA':
    case 'Linear Regression':
      return linreg(src, len, 0);
    case 'ALMA':
      return alma(src, len, 0.85, 6);
    case 'DEMA':
      return dema(src, len);
    case 'TEMA':
      return tema(src, len);
    case 'ZLEMA':
      return zlema(src, len);
    case 'T3':
      return t3(src, len);
    case 'KAMA':
      return kama(src, len);
    case 'McGinley':
    case 'McGinley Dynamic':
      return mcGinley(src, len);
    case 'TMA':
      return tma(src, len);
    case 'SuperSmoother':
      return superSmoother(src, len);
    case 'JMA':
      return jma(src, len);
    case 'FRAMA':
      return frama(src, len, highs, lows);
    case 'VIDYA':
      return vidya(src, len);
    case 'Median':
      return medianSeries(src, len);
    case 'Kernel Regression':
      return kernelRegression(len, 'Gaussian', src, volumes, haSrc, highs, lows);
    case 'Heikin Ashi': {
      const ha = Array.isArray(haSrc) && haSrc.length === src.length ? haSrc : synthesizeHaFromSeries(src);
      return ha.slice();
    }
    case 'Linear Regression Heikin Ashi': {
      const ha = Array.isArray(haSrc) && haSrc.length === src.length ? haSrc : synthesizeHaFromSeries(src);
      return linreg(ha, len, 0);
    }
    case 'Smoothed Heikin Ashi': {
      const ha = Array.isArray(haSrc) && haSrc.length === src.length ? haSrc : synthesizeHaFromSeries(src);
      return superSmoother(ha, len);
    }
    default: {
      const weights = new Array(len);
      if (style === 'Triangular' || style === 'Tent') {
        // True symmetric causal triangular window centered at (len - 1) / 2
        // (distinct from linearly decaying WMA and double-smoothed TMA)
        const mid = (len - 1) / 2;
        const halfSpan = (len + 1) / 2;
        for (let i = 0; i < len; i++) {
          weights[i] = Math.max(0, 1 - Math.abs(i - mid) / halfSpan);
        }
      } else {
        for (let i = 0; i < len; i++) {
          weights[i] = kernelWeight(i / len, style);
        }
      }
      const n = src.length;
      const out = new Array(n).fill(NaN);
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(src[i])) continue;
        let acc = 0;
        let usedW = 0;
        for (let j = 0; j < len && i - j >= 0; j++) {
          const val = src[i - j];
          if (!Number.isFinite(val)) continue;
          const w = weights[j];
          acc += val * w;
          usedW += w;
        }
        out[i] = usedW !== 0 ? acc / usedW : src[i];
      }
      return out;
    }
  }
}

export function resolveTransformedSeries({
  method,
  stdArr,
  nativeArr,
  haArr,
  volumes,
  length,
}) {
  const len = Math.max(1, Math.floor(length || 9));
  switch (method) {
    case 'Chart Native':
      return nativeArr.slice();
    case 'SMA':
      return sma(stdArr, len);
    case 'EMA':
      return ema(stdArr, len);
    case 'WMA':
      return wma(stdArr, len);
    case 'RMA':
      return rma(stdArr, len);
    case 'ALMA':
      return alma(stdArr, len, 0.85, 6);
    case 'DEMA':
      return dema(stdArr, len);
    case 'TMA':
      return tma(stdArr, len);
    case 'VWMA':
      return vwma(stdArr, volumes, len);
    case 'ZLEMA':
      return zlema(stdArr, len);
    case 'HMA':
      return hma(stdArr, len);
    case 'TEMA':
      return tema(stdArr, len);
    case 'SuperSmoother':
      return superSmoother(stdArr, len);
    case 'Heikin Ashi':
      return haArr.slice();
    case 'Linear Regression':
      return linreg(stdArr, len, 0);
    case 'Linear Regression Heikin Ashi':
      return linreg(haArr, len, 0);
    case 'Kernel Regression':
      return kernelRegression(len, 'Gaussian', stdArr, volumes);
    case 'Epanechnikov':
      return kernelRegression(len, 'Epanechnikov', stdArr, volumes);
    case 'Triangular':
      return kernelRegression(len, 'Triangular', stdArr, volumes);
    case 'McGinley Dynamic':
      return mcGinley(stdArr, len);
    case 'JMA':
      return jma(stdArr, len);
    case 'KAMA':
      return kama(stdArr, len);
    case 'FRAMA':
      return frama(stdArr, len);
    case 'VIDYA':
      return vidya(stdArr, len);
    case 'Median':
      return medianSeries(stdArr, len);
    case 'Smoothed Heikin Ashi':
      return superSmoother(haArr, len);
    case 'T3':
      return t3(stdArr, len);
    case 'Real Price':
    default:
      return stdArr.slice();
  }
}

export function rsi(src, len = 14) {
  const n = src.length;
  const out = new Array(n).fill(NaN);
  const p = Math.max(1, Math.floor(len));
  const gains = new Array(n).fill(NaN);
  const losses = new Array(n).fill(NaN);
  for (let i = 1; i < n; i++) {
    const cur = src[i];
    const prev = src[i - 1];
    if (!Number.isFinite(cur) || !Number.isFinite(prev)) continue;
    const diff = cur - prev;
    gains[i] = diff > 0 ? diff : 0;
    losses[i] = diff < 0 ? -diff : 0;
  }
  const avgGain = rma(gains, p);
  const avgLoss = rma(losses, p);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(avgGain[i]) || !Number.isFinite(avgLoss[i])) continue;
    if (avgGain[i] === 0 && avgLoss[i] === 0) {
      out[i] = 50;
    } else if (avgLoss[i] === 0) {
      out[i] = 100;
    } else if (avgGain[i] === 0) {
      out[i] = 0;
    } else {
      const rs = avgGain[i] / avgLoss[i];
      out[i] = 100 - 100 / (1 + rs);
    }
  }
  return out;
}
