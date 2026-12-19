import { computeHeikinAshiArrays, kernelRegression } from '../indicators/shared/kisMath.js';

/**
 * Chart Type Converters:
 *   1. Renko (ATR-based default + Fixed box size option, TradingView 2-box reversal)
 *   2. Candlesticks (Standard OHLC)
 *   3. Heikin Ashi (Smoothed OHLC)
 *   4. Smoothing Chart (Custom MA Smoothing)
 */

function smartRound(value) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return Math.round(value * 100) / 100;
  if (value >= 0.01) return Math.round(value * 10000) / 10000;
  return Number(value.toPrecision(4));
}

/**
 * Wilder's RMA-smoothed ATR (matches TradingView's ta.atr)
 */
export function calculateLatestATR(candles, length = 14) {
  if (!Array.isArray(candles) || candles.length < 2) {
    return candles?.[0] ? Math.max(candles[0].high - candles[0].low, 0.01) : 1;
  }

  const period = Math.max(1, Math.min(Number(length) || 14, candles.length - 1));
  const trueRanges = new Array(candles.length);

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) {
      trueRanges[i] = Math.max(0, c.high - c.low);
    } else {
      const prevClose = candles[i - 1].close;
      trueRanges[i] = Math.max(
        c.high - c.low,
        Math.abs(c.high - prevClose),
        Math.abs(c.low - prevClose)
      );
    }
  }

  let rma = 0;
  for (let i = 0; i < period; i++) {
    rma += trueRanges[i];
  }
  rma /= period;

  for (let i = period; i < trueRanges.length; i++) {
    rma = (rma * (period - 1) + trueRanges[i]) / period;
  }

  return smartRound(Math.max(rma, 0.0001));
}

/**
 * Full Wilder RMA ATR series aligned 1:1 with `candles`.
 * Earlier warmup bars use cumulative mean TR so early historical days have smooth ATRs,
 * and the final element matches `calculateLatestATR(candles, length)`.
 */
export function calculateATRSeries(candles, length = 14) {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  if (candles.length === 1) {
    return [smartRound(Math.max(candles[0].high - candles[0].low, 0.0001))];
  }

  const period = Math.max(1, Math.min(Number(length) || 14, candles.length - 1));
  const trueRanges = new Array(candles.length);

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) {
      trueRanges[i] = Math.max(0, c.high - c.low);
    } else {
      const prevClose = candles[i - 1].close;
      trueRanges[i] = Math.max(
        c.high - c.low,
        Math.abs(c.high - prevClose),
        Math.abs(c.low - prevClose)
      );
    }
  }

  const out = new Array(candles.length);
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += trueRanges[i];
    out[i] = smartRound(Math.max(sum / (i + 1), 0.0001));
  }

  let rma = sum / period;
  out[period - 1] = smartRound(Math.max(rma, 0.0001));

  for (let i = period; i < trueRanges.length; i++) {
    rma = (rma * (period - 1) + trueRanges[i]) / period;
    out[i] = smartRound(Math.max(rma, 0.0001));
  }

  return out;
}

export const RENKO_AUTO_PRESETS = {
  scalp: 24,
  intraday: 14,
  swing: 6,
};

function roundAutoBrickSize(val) {
  if (!Number.isFinite(val) || val <= 0) return 0.01;
  if (val >= 100) return Math.round(val * 2) / 2;
  if (val >= 20) return Math.round(val * 4) / 4;
  if (val >= 5) return Math.round(val * 10) / 10;
  if (val >= 1) return Math.round(val * 20) / 20;
  return smartRound(val);
}

function synthesizeDailyBars(candles) {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  const dayMap = new Map();
  for (const c of candles) {
    const dayKey = Math.floor(c.time / 86400);
    const existing = dayMap.get(dayKey);
    if (!existing) {
      dayMap.set(dayKey, {
        time: dayKey * 86400,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
    }
  }
  return Array.from(dayMap.values());
}

export function calculateDailyVolatility(candles, dailyCandles) {
  const sourceDaily =
    Array.isArray(dailyCandles) && dailyCandles.length >= 6
      ? dailyCandles
      : synthesizeDailyBars(candles);

  if (sourceDaily.length >= 6) {
    const atr14 = calculateLatestATR(sourceDaily, Math.min(14, sourceDaily.length - 1));
    const atr5 = calculateLatestATR(sourceDaily, Math.min(5, sourceDaily.length - 1));
    return smartRound(0.7 * atr14 + 0.3 * atr5);
  }

  if (Array.isArray(candles) && candles.length >= 2) {
    const latestClose = candles[candles.length - 1].close || 1;
    const localAtr = calculateLatestATR(candles, Math.min(14, candles.length - 1));
    return smartRound(Math.max(localAtr * 3.5, latestClose * 0.012));
  }

  return 1;
}

function synthesizeSixHourBars(candles, gmtOffsetSeconds = 0) {
  if (!Array.isArray(candles) || candles.length < 2) return [];
  const step = candles[1].time - candles[0].time;
  // Only synthesize 6h bars from intraday candles (< 6h)
  if (step >= 21600) return [];

  const grouped = [];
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
    const idx = Math.floor((c.time - dayAnchorTime) / 21600);
    const bucketKey = `${dayKey}:${idx}`;

    if (!bucket || bucketKey !== currentBucketKey) {
      if (bucket) grouped.push(bucket);
      currentBucketKey = bucketKey;
      bucket = {
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      };
    } else {
      bucket.high = Math.max(bucket.high, c.high);
      bucket.low = Math.min(bucket.low, c.low);
      bucket.close = c.close;
    }
  }
  if (bucket) grouped.push(bucket);
  return grouped;
}

export function calculateDevendra6h5dATR(
  candles,
  sixHourCandles,
  dailyCandles,
  gmtOffsetSeconds = 0
) {
  const source6h =
    Array.isArray(sixHourCandles) && sixHourCandles.length >= 6
      ? sixHourCandles
      : synthesizeSixHourBars(candles, gmtOffsetSeconds);

  if (source6h.length >= 6) {
    const distinctDays = new Set(
      source6h.map((c) => Math.floor((c.time + gmtOffsetSeconds) / 86400))
    ).size;
    const avgBarsPerDay = source6h.length / Math.max(1, distinctDays);
    const period5Days = Math.max(
      5,
      Math.min(source6h.length - 1, Math.round(5 * avgBarsPerDay))
    );
    return calculateLatestATR(source6h, period5Days);
  }

  const sourceDaily =
    Array.isArray(dailyCandles) && dailyCandles.length >= 6
      ? dailyCandles
      : synthesizeDailyBars(candles);

  if (sourceDaily.length >= 2) {
    return calculateLatestATR(sourceDaily, Math.min(5, sourceDaily.length - 1));
  }

  return 1;
}

/**
 * Builds a historical per-day lookup of Dr. Devendra Renko brick sizes so each day's
 * bricks stay locked to that day's 6H 5D ATR / divisor instead of repainting when today changes.
 */
function buildDevendraBoxSchedule(
  candles,
  sixHourCandles,
  dailyCandles,
  gmtOffsetSeconds = 0,
  safeDivisor = 12
) {
  if (!Array.isArray(candles) || candles.length === 0) {
    return { entries: [], latestAtr: 0, latestBoxSize: 0 };
  }

  const endCutoff = candles[candles.length - 1].time;
  const filterUpTo = (arr) =>
    Array.isArray(arr) ? arr.filter((c) => c && c.time <= endCutoff) : [];

  const filtered6h = filterUpTo(sixHourCandles);
  const source6h =
    filtered6h.length >= 6 ? filtered6h : synthesizeSixHourBars(candles, gmtOffsetSeconds);

  const filteredDaily = filterUpTo(dailyCandles);
  const sourceDaily =
    filteredDaily.length >= 6 ? filteredDaily : synthesizeDailyBars(candles);

  const dayMap = new Map(); // dayKey -> { atr, boxSize }

  // 1. Seed older history with Daily 5-period ATR if available
  if (sourceDaily.length >= 2) {
    const dPeriod = Math.min(5, sourceDaily.length - 1);
    const dAtrSeries = calculateATRSeries(sourceDaily, dPeriod);
    for (let j = 0; j < sourceDaily.length; j++) {
      const b = sourceDaily[j];
      const dayKey = Math.floor((b.time + gmtOffsetSeconds) / 86400);
      const atr = dAtrSeries[j] || 1;
      const minBox = (b.close || 1) * 0.0002;
      const box = smartRound(Math.max(atr / safeDivisor, minBox));
      dayMap.set(dayKey, { atr, boxSize: Math.max(box, minBox, 0.01) });
    }
  }

  // 2. Override with exact 6H 5D ATR per trading day (last 6H bar of each day)
  if (source6h.length >= 6) {
    const distinctDays = new Set(
      source6h.map((c) => Math.floor((c.time + gmtOffsetSeconds) / 86400))
    ).size;
    const avgBarsPerDay = source6h.length / Math.max(1, distinctDays);
    const period5Days = Math.max(
      5,
      Math.min(source6h.length - 1, Math.round(5 * avgBarsPerDay))
    );
    const atr6hSeries = calculateATRSeries(source6h, period5Days);
    for (let j = 0; j < source6h.length; j++) {
      const b = source6h[j];
      const dayKey = Math.floor((b.time + gmtOffsetSeconds) / 86400);
      const atr = atr6hSeries[j] || 1;
      const minBox = (b.close || 1) * 0.0002;
      const box = smartRound(Math.max(atr / safeDivisor, minBox));
      dayMap.set(dayKey, { atr, boxSize: Math.max(box, minBox, 0.01) });
    }
  }

  const entries = Array.from(dayMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([dayKey, info]) => ({ dayKey, atr: info.atr, boxSize: info.boxSize }));

  const latest = entries[entries.length - 1] || { atr: 1, boxSize: 1 };
  return {
    entries,
    latestAtr: latest.atr,
    latestBoxSize: latest.boxSize,
  };
}

/**
 * Converts OHLC candles into TradingView-style Renko bricks.
 * Uses unique sequential timestamps for Lightweight Charts while preserving
 * a realTimeMap so the X-axis and crosshair show the exact real date/time.
 */
export function buildRenko(candles, options = {}) {
  const {
    boxMode = 'atr',
    atrLength = 5,
    fixedBoxSize = 50,
    pctValue = 0.25,
    autoPreset = 'intraday',
    autoBricksPerDay = 14,
    devendraDivisor = 12,
    dailyCandles = null,
    sixHourCandles = null,
    gmtOffsetSeconds = 0,
    stepSeconds = 86400,
    sourceMaType = 'None',
    sourceMaLength = 5,
  } = options;

  const safePctValue = Math.max(0.02, Math.min(50, Number(pctValue) || 0.25));
  const presetBricks = RENKO_AUTO_PRESETS[autoPreset] || 14;
  const parsedBricks = Number(autoBricksPerDay);
  const safeBricksPerDay =
    autoPreset === 'custom'
      ? Math.max(2, Math.min(120, Number.isFinite(parsedBricks) && parsedBricks > 0 ? parsedBricks : 14))
      : Number.isFinite(parsedBricks) && parsedBricks >= 2 && parsedBricks <= 120
        ? parsedBricks
        : presetBricks;
  const parsedDivisor = Number(devendraDivisor);
  const safeDivisor =
    Number.isFinite(parsedDivisor) && parsedDivisor >= 1 && parsedDivisor <= 200
      ? parsedDivisor
      : 12;

  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      bars: [],
      realTimeMap: new Map(),
      boxSize: 0,
      atrValue: 0,
      dailyVol: 0,
      devendraAtr6h: 0,
      devendraDivisor: safeDivisor,
      boxMode,
      atrLength,
      pctValue: safePctValue,
      autoPreset,
      autoBricksPerDay: safeBricksPerDay,
      isNonLinearTime: true,
    };
  }

  const atrValue = calculateLatestATR(candles, atrLength);
  const dailyVol =
    boxMode === 'auto_vol' || (Array.isArray(dailyCandles) && dailyCandles.length >= 6)
      ? calculateDailyVolatility(candles, dailyCandles)
      : 0;
  const devendraSchedule =
    boxMode === 'dr_devendra'
      ? buildDevendraBoxSchedule(
          candles,
          sixHourCandles,
          dailyCandles,
          gmtOffsetSeconds,
          safeDivisor
        )
      : null;

  const devendraAtr6h =
    boxMode === 'dr_devendra' ? devendraSchedule?.latestAtr || 0 : 0;
  const latestClose = candles[candles.length - 1].close || 1;
  const minSafeBox = latestClose * 0.0002;
  const pctFraction = safePctValue / 100;

  let boxSize;
  if (boxMode === 'fixed' && Number(fixedBoxSize) > 0) {
    boxSize = Number(fixedBoxSize);
  } else if (boxMode === 'pct_ltp' || boxMode === 'pct_compounding') {
    boxSize = smartRound(Math.max(latestClose * pctFraction, minSafeBox));
  } else if (boxMode === 'auto_vol') {
    const vol = dailyVol > 0 ? dailyVol : calculateDailyVolatility(candles, dailyCandles);
    boxSize = roundAutoBrickSize(Math.max(vol / safeBricksPerDay, minSafeBox));
  } else if (boxMode === 'dr_devendra') {
    boxSize =
      devendraSchedule?.latestBoxSize > 0
        ? devendraSchedule.latestBoxSize
        : smartRound(Math.max(devendraAtr6h / safeDivisor, minSafeBox));
  } else {
    boxSize = atrValue;
  }

  // Safety guard against degenerate tiny box sizes freezing the browser
  if (!Number.isFinite(boxSize) || boxSize <= 0) {
    boxSize = Math.max(atrValue, minSafeBox, 0.01);
  } else if (boxSize < minSafeBox) {
    boxSize = smartRound(minSafeBox);
  }

  const hasSourceSmoothing = sourceMaType && sourceMaType !== 'None';
  let brickSourceCandles = candles;
  if (hasSourceSmoothing) {
    const smLen = Math.max(1, Math.floor(Number(sourceMaLength) || 5));
    const rawCloses = candles.map((c) => c.close);
    const rawHighs = candles.map((c) => c.high);
    const rawLows = candles.map((c) => c.low);
    const rawVols = candles.map((c) => c.volume || 0);
    const needsHa =
      sourceMaType === 'Heikin Ashi' ||
      sourceMaType === 'Linear Regression Heikin Ashi' ||
      sourceMaType === 'Smoothed Heikin Ashi';
    const haArrays = needsHa ? computeHeikinAshiArrays(candles) : null;
    const smCloses = kernelRegression(smLen, sourceMaType, rawCloses, rawVols, haArrays?.haClose || null);
    const smHighs = kernelRegression(smLen, sourceMaType, rawHighs, rawVols, haArrays?.haHigh || null);
    const smLows = kernelRegression(smLen, sourceMaType, rawLows, rawVols, haArrays?.haLow || null);
    brickSourceCandles = candles.map((c, idx) => {
      const sc = Number.isFinite(smCloses[idx]) ? smCloses[idx] : c.close;
      const sh = Number.isFinite(smHighs[idx]) ? smHighs[idx] : c.high;
      const sl = Number.isFinite(smLows[idx]) ? smLows[idx] : c.low;
      return {
        ...c,
        close: sc,
        high: Math.max(sh, sc),
        low: Math.min(sl, sc),
      };
    });
  }

  const rawBricks = [];
  const firstPrice = brickSourceCandles[0].close;
  const MAX_BRICKS = 4500;
  let pendingMaxHigh = brickSourceCandles[0].high;
  let pendingMinLow = brickSourceCandles[0].low;
  let prevBrickTime = brickSourceCandles[0].time;
  let prevBrickCandleIdx = 0;

  if (boxMode === 'pct_compounding') {
    let brickLow = firstPrice;
    let brickHigh = firstPrice;
    let direction = 0;

    for (let i = 0; i < brickSourceCandles.length; i++) {
      const c = brickSourceCandles[i];
      const price = c.close;
      const realTime = c.time;
      pendingMaxHigh = Math.max(pendingMaxHigh, c.high);
      pendingMinLow = Math.min(pendingMinLow, c.low);
      let formedThisCandle = 0;

      const pushCompBrick = (open, close) => {
        const isFirstOnCandle = formedThisCandle === 0;
        const candlesElapsed = isFirstOnCandle ? Math.max(1, i - prevBrickCandleIdx) : 0;
        const wHigh = isFirstOnCandle ? Math.max(open, close, pendingMaxHigh) : Math.max(open, close);
        const wLow = isFirstOnCandle ? Math.min(open, close, pendingMinLow) : Math.min(open, close);
        rawBricks.push({
          realTime,
          startRealTime: prevBrickTime,
          candleCount: candlesElapsed,
          open,
          high: Math.max(open, close),
          low: Math.min(open, close),
          close,
          wickHigh: wHigh,
          wickLow: wLow,
        });
        prevBrickTime = realTime;
        prevBrickCandleIdx = i;
        formedThisCandle++;
      };

      if (direction === 0) {
        while (price >= brickHigh * (1 + pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh * (1 + pctFraction);
          pushCompBrick(open, close);
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
        if (direction === 0) {
          while (price <= brickLow * (1 - pctFraction) && rawBricks.length < MAX_BRICKS) {
            const open = brickLow;
            const close = brickLow * (1 - pctFraction);
            pushCompBrick(open, close);
            brickHigh = open;
            brickLow = close;
            direction = -1;
          }
        }
      } else if (direction === 1) {
        while (price >= brickHigh * (1 + pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh * (1 + pctFraction);
          pushCompBrick(open, close);
          brickLow = open;
          brickHigh = close;
        }
        // 2-box reversal down: 1 compounding brick below brickLow
        while (price <= brickLow * (1 - pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow * (1 - pctFraction);
          pushCompBrick(open, close);
          brickHigh = open;
          brickLow = close;
          direction = -1;
        }
      } else {
        while (price <= brickLow * (1 - pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow * (1 - pctFraction);
          pushCompBrick(open, close);
          brickHigh = open;
          brickLow = close;
        }
        // 2-box reversal up: 1 compounding brick above brickHigh
        while (price >= brickHigh * (1 + pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh * (1 + pctFraction);
          pushCompBrick(open, close);
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
      }

      if (formedThisCandle > 0) {
        pendingMaxHigh = price;
        pendingMinLow = price;
      }

      if (rawBricks.length >= MAX_BRICKS) break;
    }
  } else {
    const schedEntries = devendraSchedule?.entries || [];
    let schedIdx = 0;
    const getBoxForCandle = (c) => {
      if (boxMode !== 'dr_devendra' || schedEntries.length === 0) return boxSize;
      const dayKey = Math.floor((c.time + gmtOffsetSeconds) / 86400);
      while (schedIdx + 1 < schedEntries.length && schedEntries[schedIdx + 1].dayKey <= dayKey) {
        schedIdx++;
      }
      const chosen = schedEntries[schedIdx]?.boxSize;
      const localMin = Math.max((c.close || 1) * 0.0002, 0.01);
      return Number.isFinite(chosen) && chosen > 0 ? Math.max(chosen, localMin) : boxSize;
    };

    const initialBox = getBoxForCandle(brickSourceCandles[0]);
    const anchor = Math.floor(firstPrice / initialBox) * initialBox;
    let brickLow = anchor;
    let brickHigh = anchor;
    let direction = 0; // 0 = unset, 1 = up, -1 = down

    for (let i = 0; i < brickSourceCandles.length; i++) {
      const c = brickSourceCandles[i];
      const activeBox = getBoxForCandle(c);
      const price = c.close;
      const realTime = c.time;
      pendingMaxHigh = Math.max(pendingMaxHigh, c.high);
      pendingMinLow = Math.min(pendingMinLow, c.low);
      let formedThisCandle = 0;

      const pushStdBrick = (open, close) => {
        const isFirstOnCandle = formedThisCandle === 0;
        const candlesElapsed = isFirstOnCandle ? Math.max(1, i - prevBrickCandleIdx) : 0;
        const wHigh = isFirstOnCandle ? Math.max(open, close, pendingMaxHigh) : Math.max(open, close);
        const wLow = isFirstOnCandle ? Math.min(open, close, pendingMinLow) : Math.min(open, close);
        rawBricks.push({
          realTime,
          startRealTime: prevBrickTime,
          candleCount: candlesElapsed,
          boxSize: smartRound(Math.abs(close - open)),
          open,
          high: Math.max(open, close),
          low: Math.min(open, close),
          close,
          wickHigh: wHigh,
          wickLow: wLow,
        });
        prevBrickTime = realTime;
        prevBrickCandleIdx = i;
        formedThisCandle++;
      };

      if (direction === 0) {
        while (price >= brickHigh + activeBox && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + activeBox;
          pushStdBrick(open, close);
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
        if (direction === 0) {
          while (price <= brickLow - activeBox && rawBricks.length < MAX_BRICKS) {
            const open = brickLow;
            const close = brickLow - activeBox;
            pushStdBrick(open, close);
            brickHigh = open;
            brickLow = close;
            direction = -1;
          }
        }
      } else if (direction === 1) {
        while (price >= brickHigh + activeBox && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + activeBox;
          pushStdBrick(open, close);
          brickLow = open;
          brickHigh = close;
        }
        // 2-box reversal from top (1 box below brickLow)
        while (price <= brickLow - activeBox && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow - activeBox;
          pushStdBrick(open, close);
          brickHigh = open;
          brickLow = close;
          direction = -1;
        }
      } else {
        while (price <= brickLow - activeBox && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow - activeBox;
          pushStdBrick(open, close);
          brickHigh = open;
          brickLow = close;
        }
        // 2-box reversal from bottom (1 box above brickHigh)
        while (price >= brickHigh + activeBox && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + activeBox;
          pushStdBrick(open, close);
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
      }

      if (formedThisCandle > 0) {
        pendingMaxHigh = price;
        pendingMinLow = price;
      }

      if (rawBricks.length >= MAX_BRICKS) break;
    }
  }

  // Fallback if total movement was smaller than 1 box
  if (rawBricks.length === 0) {
    const first = brickSourceCandles[0];
    const last = brickSourceCandles[brickSourceCandles.length - 1];
    rawBricks.push({
      realTime: last.time,
      startRealTime: first.time,
      candleCount: candles.length,
      open: first.open,
      high: Math.max(first.open, last.close),
      low: Math.min(first.open, last.close),
      close: last.close,
      wickHigh: pendingMaxHigh,
      wickLow: pendingMinLow,
    });
  }

  const baseTime = candles[0].time;
  const realTimeMap = new Map();
  const bars = rawBricks.map((brick, index) => {
    const syntheticTime = baseTime + index * stepSeconds;
    realTimeMap.set(syntheticTime, brick.realTime);
    return {
      time: syntheticTime,
      realTime: brick.realTime,
      startRealTime: brick.startRealTime,
      durationSec: Math.max(0, brick.realTime - brick.startRealTime),
      candleCount: brick.candleCount,
      boxSize: brick.boxSize || smartRound(Math.abs(brick.close - brick.open)),
      open: smartRound(brick.open),
      high: smartRound(brick.high),
      low: smartRound(brick.low),
      close: smartRound(brick.close),
      isUp: brick.close >= brick.open,
      wickHigh: smartRound(brick.wickHigh),
      wickLow: smartRound(brick.wickLow),
    };
  });

  return {
    bars,
    realTimeMap,
    boxSize,
    atrValue,
    dailyVol,
    devendraAtr6h,
    devendraDivisor: safeDivisor,
    boxMode,
    atrLength,
    pctValue: safePctValue,
    autoPreset,
    autoBricksPerDay: safeBricksPerDay,
    isNonLinearTime: true,
  };
}

/**
 * Converts standard OHLC candles into Heikin Ashi candles
 */
export function buildHeikinAshi(candles) {
  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap: new Map(), isNonLinearTime: false };
  }

  const bars = [];
  const realTimeMap = new Map();
  let prevHaOpen = (candles[0].open + candles[0].close) / 2;
  let prevHaClose = (candles[0].open + candles[0].high + candles[0].low + candles[0].close) / 4;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0 ? prevHaOpen : (prevHaOpen + prevHaClose) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);

    prevHaOpen = haOpen;
    prevHaClose = haClose;

    realTimeMap.set(c.time, c.time);
    bars.push({
      time: c.time,
      realTime: c.time,
      open: smartRound(haOpen),
      high: smartRound(haHigh),
      low: smartRound(haLow),
      close: smartRound(haClose),
      volume: c.volume,
    });
  }

  return { bars, realTimeMap, isNonLinearTime: false };
}

/**
 * Converts OHLC candles into EMA-Smoothed Heikin Ashi candles
 */
export function buildSmoothedHeikinAshi(candles, emaLen = 5) {
  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap: new Map(), isNonLinearTime: false };
  }

  const alpha = 2 / (Math.max(2, emaLen) + 1);
  let emaO = candles[0].open;
  let emaH = candles[0].high;
  let emaL = candles[0].low;
  let emaC = candles[0].close;

  const smoothed = candles.map((c, idx) => {
    if (idx > 0) {
      emaO = alpha * c.open + (1 - alpha) * emaO;
      emaH = alpha * c.high + (1 - alpha) * emaH;
      emaL = alpha * c.low + (1 - alpha) * emaL;
      emaC = alpha * c.close + (1 - alpha) * emaC;
    }
    return {
      time: c.time,
      open: emaO,
      high: Math.max(emaH, emaO, emaC),
      low: Math.min(emaL, emaO, emaC),
      close: emaC,
      volume: c.volume,
    };
  });

  return buildHeikinAshi(smoothed);
}

/**
 * Hollow Candlesticks wrapper (direction compared to previous close, fill based on open vs close)
 */
export function buildHollowCandlesticks(candles) {
  const realTimeMap = new Map();
  const list = candles || [];
  const bars = list.map((c, idx) => {
    realTimeMap.set(c.time, c.time);
    const prevClose = idx > 0 ? list[idx - 1].close : c.open;
    return {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      prevClose,
      isTrendUp: c.close >= prevClose,
    };
  });

  return { bars, realTimeMap, isNonLinearTime: false };
}

/**
 * Standard Candlesticks wrapper
 */
export function buildCandlesticks(candles) {
  const realTimeMap = new Map();
  const bars = (candles || []).map((c) => {
    realTimeMap.set(c.time, c.time);
    return {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    };
  });

  return { bars, realTimeMap, isNonLinearTime: false };
}

/**
 * Point & Figure (P&F) Chart Converter (3-box reversal)
 * Produces stacked X (bullish) and O (bearish) columns with pfBoxSize & pfDir metadata.
 */
export function buildPointAndFigure(candles, options = {}) {
  const {
    boxMode = 'atr',
    atrLength = 5,
    fixedBoxSize = 50,
    pctValue = 0.25,
    autoPreset = 'intraday',
    autoBricksPerDay = 14,
    devendraDivisor = 12,
    dailyCandles = null,
    sixHourCandles = null,
    gmtOffsetSeconds = 0,
    stepSeconds = 86400,
    reversalBoxes = 3,
  } = options;

  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      bars: [],
      realTimeMap: new Map(),
      boxSize: 0,
      isNonLinearTime: true,
    };
  }

  const atrValue = calculateLatestATR(candles, atrLength);
  const dailyVol =
    boxMode === 'auto_vol' || (Array.isArray(dailyCandles) && dailyCandles.length >= 6)
      ? calculateDailyVolatility(candles, dailyCandles)
      : 0;
  const devendraAtr6h =
    boxMode === 'dr_devendra'
      ? calculateDevendra6h5dATR(candles, sixHourCandles, dailyCandles, gmtOffsetSeconds)
      : 0;
  const latestClose = candles[candles.length - 1].close || 1;
  const minSafeBox = latestClose * 0.0002;
  const safePctValue = Math.max(0.02, Math.min(50, Number(pctValue) || 0.25));
  const pctFraction = safePctValue / 100;
  const presetBricks = RENKO_AUTO_PRESETS[autoPreset] || 14;
  const parsedBricks = Number(autoBricksPerDay);
  const safeBricksPerDay =
    Number.isFinite(parsedBricks) && parsedBricks >= 2 && parsedBricks <= 120
      ? parsedBricks
      : presetBricks;
  const parsedDivisor = Number(devendraDivisor);
  const safeDivisor =
    Number.isFinite(parsedDivisor) && parsedDivisor >= 1 && parsedDivisor <= 200
      ? parsedDivisor
      : 12;

  let boxSize;
  if (boxMode === 'fixed' && Number(fixedBoxSize) > 0) {
    boxSize = Number(fixedBoxSize);
  } else if (boxMode === 'pct_ltp' || boxMode === 'pct_compounding') {
    boxSize = smartRound(Math.max(latestClose * pctFraction, minSafeBox));
  } else if (boxMode === 'auto_vol') {
    const vol = dailyVol > 0 ? dailyVol : calculateDailyVolatility(candles, dailyCandles);
    boxSize = roundAutoBrickSize(Math.max(vol / safeBricksPerDay, minSafeBox));
  } else if (boxMode === 'dr_devendra') {
    const baseAtr =
      devendraAtr6h > 0
        ? devendraAtr6h
        : calculateDevendra6h5dATR(candles, sixHourCandles, dailyCandles, gmtOffsetSeconds);
    boxSize = smartRound(Math.max(baseAtr / safeDivisor, minSafeBox));
  } else {
    boxSize = atrValue;
  }

  if (!Number.isFinite(boxSize) || boxSize <= 0) {
    boxSize = Math.max(atrValue, minSafeBox, 0.01);
  } else if (boxSize < minSafeBox) {
    boxSize = smartRound(minSafeBox);
  }

  const revStep = Math.max(1, Number(reversalBoxes) || 3) * boxSize;
  const anchor = Math.floor(candles[0].close / boxSize) * boxSize;
  const columns = [];
  let dir = 0; // 1 = X (up), -1 = O (down)
  let colLow = anchor;
  let colHigh = anchor + boxSize;
  let colStartTime = candles[0].time;
  let colEndTime = candles[0].time;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const h = Math.max(c.high, c.close);
    const l = Math.min(c.low, c.close);

    if (dir === 0) {
      if (h >= colHigh + boxSize) {
        dir = 1;
        while (h >= colHigh + boxSize) colHigh += boxSize;
        colEndTime = c.time;
      } else if (l <= colLow - boxSize) {
        dir = -1;
        while (l <= colLow - boxSize) colLow -= boxSize;
        colEndTime = c.time;
      }
      continue;
    }

    if (dir === 1) {
      if (h >= colHigh + boxSize) {
        while (h >= colHigh + boxSize) colHigh += boxSize;
        colEndTime = c.time;
      } else if (l <= colHigh - revStep) {
        columns.push({
          pfDir: 1,
          low: colLow,
          high: colHigh,
          open: colLow,
          close: colHigh,
          realTime: colEndTime,
          startRealTime: colStartTime,
        });
        dir = -1;
        colHigh = colHigh - boxSize;
        let nextLow = colHigh - boxSize;
        while (l <= nextLow - boxSize) nextLow -= boxSize;
        colLow = nextLow;
        colStartTime = c.time;
        colEndTime = c.time;
      }
    } else {
      if (l <= colLow - boxSize) {
        while (l <= colLow - boxSize) colLow -= boxSize;
        colEndTime = c.time;
      } else if (h >= colLow + revStep) {
        columns.push({
          pfDir: -1,
          low: colLow,
          high: colHigh,
          open: colHigh,
          close: colLow,
          realTime: colEndTime,
          startRealTime: colStartTime,
        });
        dir = 1;
        colLow = colLow + boxSize;
        let nextHigh = colLow + boxSize;
        while (h >= nextHigh + boxSize) nextHigh += boxSize;
        colHigh = nextHigh;
        colStartTime = c.time;
        colEndTime = c.time;
      }
    }
  }

  // Push active/final column
  if (dir === 0) dir = candles.at(-1).close >= candles[0].open ? 1 : -1;
  columns.push({
    pfDir: dir,
    low: colLow,
    high: colHigh,
    open: dir === 1 ? colLow : colHigh,
    close: dir === 1 ? colHigh : colLow,
    realTime: colEndTime,
    startRealTime: colStartTime,
  });

  const baseTime = candles[0].time;
  const realTimeMap = new Map();
  const bars = columns.map((col, idx) => {
    const syntheticTime = baseTime + idx * stepSeconds;
    realTimeMap.set(syntheticTime, col.realTime);
    return {
      time: syntheticTime,
      realTime: col.realTime,
      startRealTime: col.startRealTime,
      open: smartRound(col.open),
      high: smartRound(col.high),
      low: smartRound(col.low),
      close: smartRound(col.close),
      pfDir: col.pfDir,
      pfBoxSize: boxSize,
    };
  });

  return {
    bars,
    realTimeMap,
    boxSize,
    atrValue,
    dailyVol,
    devendraAtr6h,
    devendraDivisor: safeDivisor,
    boxMode,
    atrLength,
    pctValue: safePctValue,
    autoPreset,
    autoBricksPerDay: safeBricksPerDay,
    reversalBoxes: Math.max(1, Number(reversalBoxes) || 3),
    isNonLinearTime: true,
  };
}

function getSessionKey(unixSec, gmtOffsetSeconds = 0, candles = [], grouping = 'auto') {
  const local = unixSec + gmtOffsetSeconds;
  if (grouping === 'daily') return `D:${Math.floor(local / 86400)}`;
  if (grouping === 'weekly') return `W:${Math.floor((local + 3 * 86400) / (7 * 86400))}`;

  // Auto grouping based on average bar step
  let avgStep = 1800;
  if (candles.length >= 2) {
    avgStep = Math.max(60, (candles[candles.length - 1].time - candles[0].time) / Math.max(1, candles.length - 1));
  }
  if (avgStep >= 86400) {
    const d = new Date(local * 1000);
    return `M:${d.getUTCFullYear()}-${d.getUTCMonth()}`;
  }
  if (avgStep >= 14400) {
    return `W:${Math.floor((local + 3 * 86400) / (7 * 86400))}`;
  }
  return `D:${Math.floor(local / 86400)}`;
}

function splitIntoSessions(candles, gmtOffsetSeconds = 0, grouping = 'auto') {
  const sessions = [];
  let cur = null;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const key = getSessionKey(c.time, gmtOffsetSeconds, candles, grouping);
    if (!cur || cur.key !== key) {
      if (cur) sessions.push(cur);
      cur = {
        key,
        startIdx: i,
        endIdx: i,
        startTime: c.time,
        endTime: c.time,
        low: c.low,
        high: c.high,
        candles: [c],
      };
    } else {
      cur.endIdx = i;
      cur.endTime = c.time;
      cur.low = Math.min(cur.low, c.low);
      cur.high = Math.max(cur.high, c.high);
      cur.candles.push(c);
    }
  }
  if (cur) sessions.push(cur);
  return sessions;
}

function computeValueArea(rows, pocIdx, totalMetric, valueAreaPct = 70, metricKey = 'totalVol') {
  if (!rows.length || totalMetric <= 0) {
    return { vahPrice: rows.at(-1)?.priceHigh || 0, valPrice: rows[0]?.priceLow || 0, vaSet: new Set([pocIdx]) };
  }
  const target = (Math.max(10, Math.min(95, valueAreaPct)) / 100) * totalMetric;
  let acc = rows[pocIdx][metricKey] || 0;
  let lo = pocIdx;
  let hi = pocIdx;
  const vaSet = new Set([pocIdx]);

  while (acc < target && (lo > 0 || hi < rows.length - 1)) {
    const upVal = hi + 1 < rows.length ? rows[hi + 1][metricKey] || 0 : -1;
    const dnVal = lo - 1 >= 0 ? rows[lo - 1][metricKey] || 0 : -1;
    if (upVal >= dnVal && hi + 1 < rows.length) {
      hi++;
      acc += upVal;
      vaSet.add(hi);
    } else if (lo - 1 >= 0) {
      lo--;
      acc += dnVal;
      vaSet.add(lo);
    } else {
      break;
    }
  }

  return {
    vahPrice: smartRound(rows[hi].priceHigh),
    valPrice: smartRound(rows[lo].priceLow),
    vaSet,
  };
}

/**
 * 1. Volume Candle: bar width scales dynamically with volume
 */
export function buildVolumeCandles(candles, options = {}) {
  const {
    lookback = 50,
    scaleMode = 'relative',
    minWidthRatio = 0.28,
    maxWidthRatio = 1.9,
  } = options;

  const realTimeMap = new Map();
  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap, isNonLinearTime: false };
  }

  const lb = Math.max(5, Math.min(200, Number(lookback) || 50));
  const minW = Math.max(0.15, Math.min(1, Number(minWidthRatio) || 0.28));
  const maxW = Math.max(1.1, Math.min(2.6, Number(maxWidthRatio) || 1.9));

  const bars = candles.map((c, idx) => {
    realTimeMap.set(c.time, c.time);
    const start = Math.max(0, idx - lb + 1);
    let sumVol = 0;
    let cnt = 0;
    for (let k = start; k <= idx; k++) {
      const v = Number(candles[k].volume) || 0;
      if (v > 0) {
        sumVol += v;
        cnt++;
      }
    }
    const vol = Number(c.volume) || 0;
    const avgVol = cnt > 0 ? sumVol / cnt : 0;
    let ratio = 1;
    if (avgVol > 0 && vol > 0) {
      const raw = vol / avgVol;
      ratio = scaleMode === 'log' ? Math.log1p(raw) / Math.log1p(1) : raw;
    } else {
      const range = Math.max(0.0001, c.high - c.low);
      ratio = Math.max(0.5, Math.min(1.4, (range / Math.max(0.0001, c.close)) * 120));
    }
    const clampedRatio = Math.max(minW, Math.min(maxW, ratio));
    return {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: vol,
      volRatio: clampedRatio,
    };
  });

  return { bars, realTimeMap, isNonLinearTime: false, scaleMode, lookback: lb };
}

/**
 * 2. Volume Footprint: intra-candle Bid/Ask volume distribution, POC & Delta
 */
export function buildVolumeFootprint(candles, options = {}) {
  const {
    rowsPerBar = 8,
    imbalanceRatio = 3.0,
    displayMode = 'bid_ask',
    colorTheme = 'bid_ask_classic',
    showPoc = true,
    showDelta = true,
  } = options;

  const realTimeMap = new Map();
  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap, isNonLinearTime: false };
  }

  const rowsN = Math.max(4, Math.min(18, Math.round(Number(rowsPerBar) || 8)));
  const imbRatio = Math.max(1.5, Math.min(10, Number(imbalanceRatio) || 3.0));

  const bars = candles.map((c) => {
    realTimeMap.set(c.time, c.time);
    const totalVol = Math.max(100, Number(c.volume) || Math.round((c.high - c.low) * 1200 + 250));
    const span = Math.max(0.0001, c.high - c.low);
    const step = span / rowsN;
    const isUp = c.close >= c.open;
    const bodyLow = Math.min(c.open, c.close);
    const bodyHigh = Math.max(c.open, c.close);
    const seed = Math.abs(Math.sin((c.time || 1) * 0.00137));

    const weights = [];
    let wSum = 0;
    for (let r = 0; r < rowsN; r++) {
      const pLow = c.low + r * step;
      const pHigh = pLow + step;
      const pMid = (pLow + pHigh) / 2;
      const inBody = pMid >= bodyLow && pMid <= bodyHigh;
      const distClose = 1 - Math.min(1, Math.abs(pMid - c.close) / span);
      const jitter = 0.75 + ((seed * (r + 3) * 1.73) % 0.55);
      const w = (inBody ? 1.55 : 0.65) * (0.65 + distClose * 0.85) * jitter;
      weights.push({ pLow, pHigh, pMid, w, inBody });
      wSum += w;
    }

    const fpRows = [];
    let pocPrice = c.close;
    let maxRowVol = -1;
    let totalAsk = 0;
    let totalBid = 0;

    for (let r = 0; r < weights.length; r++) {
      const row = weights[r];
      const rowTotal = Math.max(1, Math.round((totalVol * row.w) / Math.max(0.0001, wSum)));
      const relPos = r / Math.max(1, rowsN - 1); // 0=low, 1=high
      const closeBias = isUp ? 0.54 + relPos * 0.24 : 0.44 - (1 - relPos) * 0.22;
      const jitterSplit = (((r + 1) * seed * 3.17) % 0.16) - 0.08;
      const askShare = Math.max(0.14, Math.min(0.86, closeBias + jitterSplit));
      const askVol = Math.round(rowTotal * askShare);
      const bidVol = Math.max(0, rowTotal - askVol);

      totalAsk += askVol;
      totalBid += bidVol;

      if (rowTotal > maxRowVol) {
        maxRowVol = rowTotal;
        pocPrice = row.pMid;
      }

      fpRows.push({
        priceLow: smartRound(row.pLow),
        priceHigh: smartRound(row.pHigh),
        priceMid: smartRound(row.pMid),
        bidVol,
        askVol,
        totalVol: rowTotal,
        delta: askVol - bidVol,
        isImbalanceBuy: false,
        isImbalanceSell: false,
      });
    }

    // Institutional Diagonal Imbalance: compare Ask[r] vs Bid[r-1] and Bid[r] vs Ask[r+1]
    for (let r = 0; r < fpRows.length; r++) {
      const cur = fpRows[r];
      const lowerRow = r > 0 ? fpRows[r - 1] : null;
      const upperRow = r + 1 < fpRows.length ? fpRows[r + 1] : null;
      const diagBid = lowerRow ? lowerRow.bidVol : cur.bidVol;
      const diagAsk = upperRow ? upperRow.askVol : cur.askVol;
      cur.isImbalanceBuy = diagBid > 0 ? cur.askVol >= diagBid * imbRatio : cur.askVol > 10;
      cur.isImbalanceSell = diagAsk > 0 ? cur.bidVol >= diagAsk * imbRatio : cur.bidVol > 10;
    }

    return {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      fpRows,
      fpMaxVol: Math.max(1, maxRowVol),
      fpPocPrice: smartRound(pocPrice),
      fpDelta: totalAsk - totalBid,
      fpTotalAsk: totalAsk,
      fpTotalBid: totalBid,
    };
  });

  return {
    bars,
    realTimeMap,
    isNonLinearTime: false,
    rowsPerBar: rowsN,
    imbalanceRatio: imbRatio,
    displayMode,
    colorTheme,
    showPoc,
    showDelta,
  };
}

/**
 * 2B. Exochart: Institutional order flow footprint with per-candle Value Area (VAH / VAL),
 * VPOC (Point of Control) highlight, Diagonal Imbalances, Cumulative Volume Delta (CVD),
 * and Multi-row Cluster Statistics table.
 */
export function buildExochart(candles, options = {}) {
  const {
    rowsPerBar = 10,
    imbalanceRatio = 3.0,
    valueAreaPct = 70,
    displayMode = 'bid_ask',
    colorTheme = 'exochart_pro',
    showPoc = true,
    showValueArea = true,
    showStatsTable = true,
  } = options;

  const realTimeMap = new Map();
  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap, isNonLinearTime: false };
  }

  const rowsN = Math.max(4, Math.min(20, Math.round(Number(rowsPerBar) || 10)));
  const imbRatio = Math.max(1.5, Math.min(10, Number(imbalanceRatio) || 3.0));
  const vaPct = Math.max(10, Math.min(95, Math.round(Number(valueAreaPct) || 70)));

  let runningCvd = 0;

  const bars = candles.map((c) => {
    realTimeMap.set(c.time, c.time);
    const totalVol = Math.max(100, Number(c.volume) || Math.round((c.high - c.low) * 1200 + 250));
    const span = Math.max(0.0001, c.high - c.low);
    const step = span / rowsN;
    const isUp = c.close >= c.open;
    const bodyLow = Math.min(c.open, c.close);
    const bodyHigh = Math.max(c.open, c.close);
    const seed = Math.abs(Math.sin((c.time || 1) * 0.00137));

    const weights = [];
    let wSum = 0;
    for (let r = 0; r < rowsN; r++) {
      const pLow = c.low + r * step;
      const pHigh = pLow + step;
      const pMid = (pLow + pHigh) / 2;
      const inBody = pMid >= bodyLow && pMid <= bodyHigh;
      const distClose = 1 - Math.min(1, Math.abs(pMid - c.close) / span);
      const jitter = 0.75 + ((seed * (r + 3) * 1.73) % 0.55);
      const w = (inBody ? 1.6 : 0.65) * (0.65 + distClose * 0.85) * jitter;
      weights.push({ pLow, pHigh, pMid, w, inBody });
      wSum += w;
    }

    const exoRows = [];
    let pocPrice = c.close;
    let pocIdx = 0;
    let maxRowVol = -1;
    let totalAsk = 0;
    let totalBid = 0;

    for (let r = 0; r < weights.length; r++) {
      const row = weights[r];
      const rowTotal = Math.max(1, Math.round((totalVol * row.w) / Math.max(0.0001, wSum)));
      const relPos = r / Math.max(1, rowsN - 1);
      const closeBias = isUp ? 0.55 + relPos * 0.22 : 0.45 - (1 - relPos) * 0.22;
      const jitterSplit = (((r + 1) * seed * 3.17) % 0.16) - 0.08;
      const askShare = Math.max(0.12, Math.min(0.88, closeBias + jitterSplit));
      const askVol = Math.round(rowTotal * askShare);
      const bidVol = Math.max(0, rowTotal - askVol);

      totalAsk += askVol;
      totalBid += bidVol;

      if (rowTotal > maxRowVol) {
        maxRowVol = rowTotal;
        pocPrice = row.pMid;
        pocIdx = r;
      }

      exoRows.push({
        priceLow: smartRound(row.pLow),
        priceHigh: smartRound(row.pHigh),
        priceMid: smartRound(row.pMid),
        bidVol,
        askVol,
        totalVol: rowTotal,
        delta: askVol - bidVol,
        isImbalanceBuy: false,
        isImbalanceSell: false,
        inVa: false,
      });
    }

    // Diagonal Imbalances: Compare Ask[r] vs Bid[r-1] and Bid[r] vs Ask[r+1]
    for (let r = 0; r < exoRows.length; r++) {
      const cur = exoRows[r];
      const lowerRow = r > 0 ? exoRows[r - 1] : null;
      const upperRow = r + 1 < exoRows.length ? exoRows[r + 1] : null;
      const diagBid = lowerRow ? lowerRow.bidVol : cur.bidVol;
      const diagAsk = upperRow ? upperRow.askVol : cur.askVol;
      cur.isImbalanceBuy = diagBid > 0 ? cur.askVol >= diagBid * imbRatio : cur.askVol > 12;
      cur.isImbalanceSell = diagAsk > 0 ? cur.bidVol >= diagAsk * imbRatio : cur.bidVol > 12;
    }

    // Value Area computation for this candle (VAH / VAL 70%)
    const { vahPrice, valPrice, vaSet } = computeValueArea(exoRows, pocIdx, totalAsk + totalBid, vaPct, 'totalVol');
    for (let r = 0; r < exoRows.length; r++) {
      exoRows[r].inVa = vaSet.has(r);
    }

    const barDelta = totalAsk - totalBid;
    runningCvd += barDelta;

    // Intra-bar Min & Max Delta estimation
    const minDelta = barDelta < 0
      ? Math.round(barDelta * 1.28)
      : Math.round(-totalBid * 0.42);
    const maxDelta = barDelta > 0
      ? Math.round(barDelta * 1.28)
      : Math.round(totalAsk * 0.42);

    return {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      exoRows,
      exoMaxVol: Math.max(1, maxRowVol),
      exoPocPrice: smartRound(pocPrice),
      exoPocIdx: pocIdx,
      exoVahPrice: vahPrice,
      exoValPrice: valPrice,
      exoDelta: barDelta,
      exoTotalAsk: totalAsk,
      exoTotalBid: totalBid,
      exoCvd: runningCvd,
      exoMinDelta: minDelta,
      exoMaxDelta: maxDelta,
    };
  });

  return {
    bars,
    realTimeMap,
    isNonLinearTime: false,
    rowsPerBar: rowsN,
    imbalanceRatio: imbRatio,
    valueAreaPct: vaPct,
    displayMode,
    colorTheme,
    showPoc,
    showValueArea,
    showStatsTable,
  };
}

/**
 * 3. Session Volume Profile (SVP): horizontal volume histogram + POC + VAH/VAL per session
 */
export function buildSessionVolumeProfile(candles, options = {}) {
  const {
    rowCount = 24,
    valueAreaPct = 70,
    profileWidthPct = 38,
    sessionGrouping = 'auto',
    showPoc = true,
    showValueArea = true,
    splitUpDown = true,
    gmtOffsetSeconds = 0,
  } = options;

  const realTimeMap = new Map();
  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], svpSessions: [], realTimeMap, isNonLinearTime: false };
  }

  const rowsN = Math.max(8, Math.min(60, Math.round(Number(rowCount) || 24)));
  const vaPct = Math.max(10, Math.min(95, Number(valueAreaPct) || 70));
  const rawSessions = splitIntoSessions(candles, gmtOffsetSeconds, sessionGrouping);

  const svpSessions = rawSessions.map((sess) => {
    const low = sess.low;
    const high = Math.max(sess.low + 0.01, sess.high);
    const step = (high - low) / rowsN;
    const rows = Array.from({ length: rowsN }, (_, idx) => ({
      priceLow: low + idx * step,
      priceHigh: low + (idx + 1) * step,
      priceMid: low + (idx + 0.5) * step,
      upVol: 0,
      downVol: 0,
      totalVol: 0,
    }));

    let totalSessionVol = 0;
    for (const c of sess.candles) {
      const vol = Math.max(1, Number(c.volume) || Math.round((c.high - c.low) * 500 + 50));
      const isUp = c.close >= c.open;
      const startBin = Math.max(0, Math.min(rowsN - 1, Math.floor((c.low - low) / step)));
      const endBin = Math.max(startBin, Math.min(rowsN - 1, Math.floor((c.high - low) / step)));
      const touched = endBin - startBin + 1;
      const perBin = vol / touched;
      for (let b = startBin; b <= endBin; b++) {
        if (isUp) rows[b].upVol += perBin;
        else rows[b].downVol += perBin;
        rows[b].totalVol += perBin;
      }
      totalSessionVol += vol;
    }

    let pocIdx = 0;
    let maxRowVol = 0;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].totalVol > maxRowVol) {
        maxRowVol = rows[i].totalVol;
        pocIdx = i;
      }
    }

    const { vahPrice, valPrice, vaSet } = computeValueArea(rows, pocIdx, totalSessionVol, vaPct, 'totalVol');

    return {
      key: sess.key,
      startTime: sess.startTime,
      endTime: sess.endTime,
      low: smartRound(low),
      high: smartRound(high),
      pocPrice: smartRound(rows[pocIdx].priceMid),
      pocIdx,
      vahPrice,
      valPrice,
      maxRowVol: Math.max(1, maxRowVol),
      totalVol: totalSessionVol,
      vaIndices: vaSet,
      rows,
    };
  });

  const bars = candles.map((c) => {
    realTimeMap.set(c.time, c.time);
    return {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    };
  });

  return {
    bars,
    svpSessions,
    realTimeMap,
    isNonLinearTime: false,
    rowCount: rowsN,
    valueAreaPct: vaPct,
    profileWidthPct: Math.max(15, Math.min(80, Number(profileWidthPct) || 38)),
    sessionGrouping,
    showPoc,
    showValueArea,
    splitUpDown,
  };
}

/**
 * 4. Time Price Opportunity (TPO / Market Profile)
 */
const TPO_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function buildTPO(candles, options = {}) {
  const {
    rowsCount = 22,
    periodMinutes = 30,
    valueAreaPct = 70,
    ibPeriods = 2,
    sessionGrouping = 'auto',
    showCandles = true,
    showLetters = true,
    showPoc = true,
    gmtOffsetSeconds = 0,
  } = options;

  const realTimeMap = new Map();
  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], tpoSessions: [], realTimeMap, isNonLinearTime: false };
  }

  const rowsN = Math.max(8, Math.min(48, Math.round(Number(rowsCount) || 22)));
  const periodSec = Math.max(60, (Number(periodMinutes) || 30) * 60);
  const ibCount = Math.max(1, Math.min(6, Math.round(Number(ibPeriods) || 2)));
  const vaPct = Math.max(10, Math.min(95, Number(valueAreaPct) || 70));

  const rawSessions = splitIntoSessions(candles, gmtOffsetSeconds, sessionGrouping);

  const tpoSessions = rawSessions.map((sess) => {
    const low = sess.low;
    const high = Math.max(sess.low + 0.01, sess.high);
    const step = (high - low) / rowsN;
    const rows = Array.from({ length: rowsN }, (_, idx) => ({
      priceLow: low + idx * step,
      priceHigh: low + (idx + 1) * step,
      priceMid: low + (idx + 0.5) * step,
      letters: [],
      count: 0,
    }));

    // Choose adaptive period divisor if session has very few or too many bars
    const sessSpan = Math.max(periodSec, sess.endTime - sess.startTime + periodSec);
    const estPeriods = sessSpan / periodSec;
    const effectivePeriodSec =
      estPeriods > 36
        ? Math.ceil(sessSpan / 28)
        : sess.candles.length >= 4 && estPeriods <= 2
          ? Math.max(60, Math.floor(sessSpan / Math.min(16, sess.candles.length)))
          : periodSec;

    let ibHigh = -Infinity;
    let ibLow = Infinity;
    let totalTpos = 0;

    for (let i = 0; i < sess.candles.length; i++) {
      const c = sess.candles[i];
      const pIdx = Math.min(
        TPO_LETTERS.length - 1,
        Math.max(0, Math.floor((c.time - sess.startTime) / effectivePeriodSec))
      );
      const letter = TPO_LETTERS[pIdx];

      if (pIdx < ibCount) {
        ibHigh = Math.max(ibHigh, c.high);
        ibLow = Math.min(ibLow, c.low);
      }

      const startBin = Math.max(0, Math.min(rowsN - 1, Math.floor((c.low - low) / step)));
      const endBin = Math.max(startBin, Math.min(rowsN - 1, Math.floor((c.high - low) / step)));
      for (let b = startBin; b <= endBin; b++) {
        // One letter per period per price level (authentic Market Profile rule)
        if (!rows[b].letters.includes(letter)) {
          rows[b].letters.push(letter);
          rows[b].count++;
          totalTpos++;
        }
      }
    }

    let pocIdx = 0;
    let maxCount = 0;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].count > maxCount) {
        maxCount = rows[i].count;
        pocIdx = i;
      }
    }

    const { vahPrice, valPrice, vaSet } = computeValueArea(rows, pocIdx, totalTpos, vaPct, 'count');

    return {
      key: sess.key,
      startTime: sess.startTime,
      endTime: sess.endTime,
      low: smartRound(low),
      high: smartRound(high),
      pocPrice: smartRound(rows[pocIdx].priceMid),
      pocIdx,
      vahPrice,
      valPrice,
      ibHigh: Number.isFinite(ibHigh) ? smartRound(ibHigh) : smartRound(high),
      ibLow: Number.isFinite(ibLow) ? smartRound(ibLow) : smartRound(low),
      maxCount: Math.max(1, maxCount),
      vaIndices: vaSet,
      rows,
    };
  });

  const bars = candles.map((c) => {
    realTimeMap.set(c.time, c.time);
    return {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    };
  });

  return {
    bars,
    tpoSessions,
    realTimeMap,
    isNonLinearTime: false,
    rowsCount: rowsN,
    periodMinutes,
    valueAreaPct: vaPct,
    ibPeriods: ibCount,
    showCandles,
    showLetters,
    showPoc,
  };
}

/**
 * 5. Line Break (3-Line Break default): Japanese trend-reversal block chart
 */
export function buildLineBreak(candles, options = {}) {
  const { lineCount = 3, source = 'close', stepSeconds = 86400 } = options;
  const N = Math.max(1, Math.min(10, Math.round(Number(lineCount) || 3)));

  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap: new Map(), lineCount: N, isNonLinearTime: true };
  }

  const lines = [];
  const c0 = candles[0];
  let initOpen = c0.open;
  let initClose = c0.close;
  if (Math.abs(initClose - initOpen) < 1e-8) {
    initClose = c0.high !== c0.open ? c0.high : c0.open + 0.01;
  }
  let dir = initClose >= initOpen ? 1 : -1;
  lines.push({
    open: initOpen,
    close: initClose,
    high: Math.max(initOpen, initClose),
    low: Math.min(initOpen, initClose),
    realTime: c0.time,
    dir,
  });

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const upCheck = source === 'hl' ? Math.max(c.high, c.close) : c.close;
    const dnCheck = source === 'hl' ? Math.min(c.low, c.close) : c.close;
    const last = lines[lines.length - 1];

    const windowStart = Math.max(0, lines.length - N);
    let minLowN = Infinity;
    let maxHighN = -Infinity;
    for (let k = windowStart; k < lines.length; k++) {
      minLowN = Math.min(minLowN, lines[k].low);
      maxHighN = Math.max(maxHighN, lines[k].high);
    }

    if (dir === 1) {
      if (upCheck > last.high) {
        const open = last.close;
        const close = upCheck;
        lines.push({
          open,
          close,
          high: Math.max(open, close),
          low: Math.min(open, close),
          realTime: c.time,
          dir: 1,
        });
      } else if (dnCheck < minLowN) {
        const open = last.open;
        const close = dnCheck;
        dir = -1;
        lines.push({
          open,
          close,
          high: Math.max(open, close),
          low: Math.min(open, close),
          realTime: c.time,
          dir: -1,
        });
      }
    } else {
      if (dnCheck < last.low) {
        const open = last.close;
        const close = dnCheck;
        lines.push({
          open,
          close,
          high: Math.max(open, close),
          low: Math.min(open, close),
          realTime: c.time,
          dir: -1,
        });
      } else if (upCheck > maxHighN) {
        const open = last.open;
        const close = upCheck;
        dir = 1;
        lines.push({
          open,
          close,
          high: Math.max(open, close),
          low: Math.min(open, close),
          realTime: c.time,
          dir: 1,
        });
      }
    }
  }

  const baseTime = candles[0].time;
  const realTimeMap = new Map();
  const bars = lines.map((ln, idx) => {
    const syntheticTime = baseTime + idx * stepSeconds;
    realTimeMap.set(syntheticTime, ln.realTime);
    return {
      time: syntheticTime,
      realTime: ln.realTime,
      open: smartRound(ln.open),
      high: smartRound(ln.high),
      low: smartRound(ln.low),
      close: smartRound(ln.close),
      lineDir: ln.dir,
    };
  });

  return { bars, realTimeMap, lineCount: N, source, isNonLinearTime: true };
}

/**
 * 6. Kagi Chart: Japanese trend/swing chart with thick Yang & thin Yin lines
 */
export function buildKagi(candles, options = {}) {
  const {
    reversalMode = 'atr', // 'atr' | 'pct' | 'fixed'
    atrLength = 14,
    pctValue = 1.0,
    fixedAmount = 50,
    stepSeconds = 86400,
  } = options;

  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap: new Map(), reversalValue: 0, isNonLinearTime: true };
  }

  const latestClose = candles[candles.length - 1].close || 1;
  const atrVal = calculateLatestATR(candles, Math.max(2, Number(atrLength) || 14));
  const safePct = Math.max(0.05, Math.min(25, Number(pctValue) || 1.0));
  let revAmount = atrVal;
  if (reversalMode === 'fixed' && Number(fixedAmount) > 0) {
    revAmount = Number(fixedAmount);
  } else if (reversalMode === 'pct') {
    revAmount = smartRound(Math.max(latestClose * (safePct / 100), latestClose * 0.0005));
  }
  revAmount = Math.max(revAmount, latestClose * 0.0003, 0.01);

  const cols = [];
  let dir = 0;
  let colStart = candles[0].close;
  let colEnd = candles[0].close;
  let colTime = candles[0].time;
  let lastShoulder = null; // Previous swing high
  let lastWaist = null;    // Previous swing low
  let isYang = candles[candles.length - 1].close >= candles[0].open;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = c.close;

    if (dir === 0) {
      if (p >= colStart + revAmount) {
        dir = 1;
        colEnd = p;
        colTime = c.time;
        isYang = true;
      } else if (p <= colStart - revAmount) {
        dir = -1;
        colEnd = p;
        colTime = c.time;
        isYang = false;
      }
      continue;
    }

    if (dir === 1) {
      if (p > colEnd) {
        colEnd = p;
        colTime = c.time;
        if (lastShoulder != null && p > lastShoulder) isYang = true;
      } else if (p <= colEnd - revAmount) {
        cols.push({
          open: colStart,
          close: colEnd,
          high: Math.max(colStart, colEnd),
          low: Math.min(colStart, colEnd),
          realTime: colTime,
          kagiDir: 1,
          isYang,
          shoulder: colEnd,
        });
        lastShoulder = colEnd;
        dir = -1;
        colStart = colEnd;
        colEnd = p;
        colTime = c.time;
        if (lastWaist != null && p < lastWaist) isYang = false;
      }
    } else {
      if (p < colEnd) {
        colEnd = p;
        colTime = c.time;
        if (lastWaist != null && p < lastWaist) isYang = false;
      } else if (p >= colEnd + revAmount) {
        cols.push({
          open: colStart,
          close: colEnd,
          high: Math.max(colStart, colEnd),
          low: Math.min(colStart, colEnd),
          realTime: colTime,
          kagiDir: -1,
          isYang,
          waist: colEnd,
        });
        lastWaist = colEnd;
        dir = 1;
        colStart = colEnd;
        colEnd = p;
        colTime = c.time;
        if (lastShoulder != null && p > lastShoulder) isYang = true;
      }
    }
  }

  if (dir === 0) {
    dir = candles.at(-1).close >= candles[0].open ? 1 : -1;
    colEnd = candles.at(-1).close;
    colTime = candles.at(-1).time;
  }
  cols.push({
    open: colStart,
    close: colEnd,
    high: Math.max(colStart, colEnd),
    low: Math.min(colStart, colEnd),
    realTime: colTime,
    kagiDir: dir,
    isYang,
  });

  const baseTime = candles[0].time;
  const realTimeMap = new Map();
  const bars = cols.map((col, idx) => {
    const syntheticTime = baseTime + idx * stepSeconds;
    realTimeMap.set(syntheticTime, col.realTime);
    return {
      time: syntheticTime,
      realTime: col.realTime,
      open: smartRound(col.open),
      high: smartRound(col.high),
      low: smartRound(col.low),
      close: smartRound(col.close),
      kagiDir: col.kagiDir,
      isYang: col.isYang,
      prevColClose: idx > 0 ? smartRound(cols[idx - 1].close) : smartRound(col.open),
    };
  });

  return {
    bars,
    realTimeMap,
    reversalValue: smartRound(revAmount),
    reversalMode,
    atrLength,
    pctValue: safePct,
    isNonLinearTime: true,
  };
}

export function buildSmoothedChart(candles, options = {}) {
  const cfg = options?.smoothed_chart || options || {};
  const len = Math.max(1, Math.floor(Number(cfg.length ?? 10)));
  const maType = cfg.maType || 'EMA';

  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap: new Map(), isNonLinearTime: false };
  }

  if (maType === 'None') {
    return buildCandlesticks(candles);
  }
  if (maType === 'Heikin Ashi') {
    return buildHeikinAshi(candles);
  }
  if (maType === 'Smoothed Heikin Ashi') {
    return buildSmoothedHeikinAshi(candles, len);
  }

  const opens = candles.map((c) => c.open);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume || 0);

  const needsHa = maType === 'Linear Regression Heikin Ashi';
  const haArrays = needsHa ? computeHeikinAshiArrays(candles) : null;

  const smOpens = kernelRegression(len, maType, opens, volumes, haArrays?.haOpen || null, highs, lows);
  const smHighs = kernelRegression(len, maType, highs, volumes, haArrays?.haHigh || null, highs, lows);
  const smLows = kernelRegression(len, maType, lows, volumes, haArrays?.haLow || null, highs, lows);
  const smCloses = kernelRegression(len, maType, closes, volumes, haArrays?.haClose || null, highs, lows);

  const realTimeMap = new Map();
  const bars = new Array(candles.length);

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const t = c.time;
    realTimeMap.set(t, c.realTime ?? t);
    const o = Number.isFinite(smOpens[i]) ? smOpens[i] : c.open;
    const cl = Number.isFinite(smCloses[i]) ? smCloses[i] : c.close;
    const rawH = Number.isFinite(smHighs[i]) ? smHighs[i] : c.high;
    const rawL = Number.isFinite(smLows[i]) ? smLows[i] : c.low;
    bars[i] = {
      time: t,
      realTime: c.realTime ?? t,
      open: o,
      high: Math.max(rawH, o, cl),
      low: Math.min(rawL, o, cl),
      close: cl,
      volume: c.volume || 0,
    };
  }

  return { bars, realTimeMap, isNonLinearTime: false };
}

/**
 * 7. Liquidity & Orderflow Heatmap Chart:
 * Quantizes OHLCV bars onto an aligned global price grid, tracks resting liquidity bands
 * decaying smoothly across bars, and extracts high-density resting liquidity walls.
 */
export function buildHeatmapChart(candles, options = {}) {
  const {
    priceBins = 36,
    persistence = 14,
    palette = 'thermal',
    threshold = 14,
    showCandles = true,
    showWalls = true,
    showColorScale = true,
  } = options;

  const realTimeMap = new Map();
  if (!Array.isArray(candles) || candles.length === 0) {
    return { bars: [], realTimeMap, isNonLinearTime: false, heatmapWalls: [] };
  }

  const targetBins = Math.max(16, Math.min(80, Math.round(Number(priceBins) || 36)));
  const persistBars = Math.max(2, Math.min(48, Math.round(Number(persistence) || 14)));
  const decayFactor = Math.exp(-1.55 / persistBars);
  const cutoff = Math.max(0.02, Math.min(0.6, (Number(threshold) ?? 14) / 100));

  let globalLow = Infinity;
  let globalHigh = -Infinity;
  const vols = [];
  const winRanges = [];

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.low < globalLow) globalLow = c.low;
    if (c.high > globalHigh) globalHigh = c.high;
    const v = Number(c.volume) || 0;
    if (v > 0) vols.push(v);
    if (i >= 40) {
      let wLo = Infinity;
      let wHi = -Infinity;
      for (let k = i - 40; k <= i; k++) {
        if (candles[k].low < wLo) wLo = candles[k].low;
        if (candles[k].high > wHi) wHi = candles[k].high;
      }
      if (wHi > wLo) winRanges.push(wHi - wLo);
    }
  }

  if (!Number.isFinite(globalLow) || !Number.isFinite(globalHigh) || globalHigh <= globalLow) {
    const fallbackClose = candles[0].close || 100;
    globalLow = fallbackClose * 0.99;
    globalHigh = fallbackClose * 1.01;
  }

  const totalSpan = Math.max(1e-6, globalHigh - globalLow);
  const avgWinRange =
    winRanges.length > 0
      ? winRanges.reduce((a, b) => a + b, 0) / winRanges.length
      : totalSpan;

  const minStep = totalSpan / 260;
  const maxStep = totalSpan / Math.max(12, targetBins * 0.75);
  const rawStep = Math.max(minStep, Math.min(maxStep, avgWinRange / targetBins));
  const binStep = Math.max(1e-6, rawStep);
  const gridOrigin = Math.floor(globalLow / binStep) * binStep;
  const totalLevels = Math.max(8, Math.min(280, Math.ceil((globalHigh - gridOrigin) / binStep) + 2));

  vols.sort((a, b) => a - b);
  const medianVol =
    vols.length > 0 ? vols[Math.floor(vols.length * 0.55)] : 1000;
  const refVol = Math.max(1, medianVol);

  // Rolling resting liquidity & bias grid across discrete price levels
  const gridHeat = new Float64Array(totalLevels);
  const gridBias = new Float64Array(totalLevels);
  const peakLevelHeat = new Float64Array(totalLevels);
  const peakLevelBias = new Float64Array(totalLevels);

  const bars = new Array(candles.length);

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    realTimeMap.set(c.time, c.time);

    // 1. Decay existing resting liquidity
    for (let lv = 0; lv < totalLevels; lv++) {
      if (gridHeat[lv] > 0.004) {
        gridHeat[lv] *= decayFactor;
      } else {
        gridHeat[lv] = 0;
        gridBias[lv] = 0;
      }
    }

    const barVol = Math.max(refVol * 0.12, Number(c.volume) || refVol * (0.6 + ((i * 7) % 5) * 0.15));
    const volStrength = Math.min(2.4, Math.pow(barVol / refVol, 0.78));
    const isUp = c.close >= c.open;
    const bodyLow = Math.min(c.open, c.close);
    const bodyHigh = Math.max(c.open, c.close);
    const dirBias = isUp ? 1 : -1;

    const binLow = Math.max(0, Math.min(totalLevels - 1, Math.floor((c.low - gridOrigin) / binStep)));
    const binHigh = Math.max(binLow, Math.min(totalLevels - 1, Math.floor((c.high - gridOrigin) / binStep)));

    // 2. Deposit traded volume & wick liquidity across touched bins
    for (let lv = binLow; lv <= binHigh; lv++) {
      const pMid = gridOrigin + (lv + 0.5) * binStep;
      const inBody = pMid >= bodyLow && pMid <= bodyHigh;
      const distClose = Math.abs(pMid - c.close) / Math.max(binStep, c.high - c.low);
      const nodeWeight = (inBody ? 0.56 : 0.34) + Math.max(0, 1 - distClose) * 0.32;
      const deposit = Math.min(1.0, volStrength * nodeWeight * 0.42);
      gridHeat[lv] = Math.min(1.35, gridHeat[lv] * 0.65 + deposit);
      gridBias[lv] = gridBias[lv] * 0.45 + dirBias * 0.55;
    }

    // 3. Project resting bid/ask liquidity pools just beyond bar extremes (authentic Bookmap bands)
    const bandRadius = Math.max(2, Math.min(6, Math.round(targetBins * 0.14)));
    const askPoolLv = Math.min(totalLevels - 1, binHigh + 1);
    const bidPoolLv = Math.max(0, binLow - 1);
    const wallSeed = 0.48 + 0.52 * Math.abs(Math.sin((c.time || i + 1) * 0.0021));
    const wallDeposit = Math.min(0.85, volStrength * wallSeed * 0.28);

    for (let offset = 0; offset < bandRadius; offset++) {
      const atten = 1 - offset / bandRadius;
      const upLv = askPoolLv + offset;
      if (upLv < totalLevels) {
        gridHeat[upLv] = Math.min(1.25, Math.max(gridHeat[upLv], gridHeat[upLv] * 0.7 + wallDeposit * atten));
        gridBias[upLv] = gridBias[upLv] * 0.6 - 0.4 * atten;
      }
      const dnLv = bidPoolLv - offset;
      if (dnLv >= 0) {
        gridHeat[dnLv] = Math.min(1.25, Math.max(gridHeat[dnLv], gridHeat[dnLv] * 0.7 + wallDeposit * atten));
        gridBias[dnLv] = gridBias[dnLv] * 0.6 + 0.4 * atten;
      }
    }

    // 4. Collect visible thresholded cells around active price corridor
    const viewPad = Math.max(8, Math.round(targetBins * 0.65));
    const cLow = Math.max(0, binLow - viewPad);
    const cHigh = Math.min(totalLevels - 1, binHigh + viewPad);
    const hmCells = [];
    for (let lv = cLow; lv <= cHigh; lv++) {
      const h = Math.min(1, gridHeat[lv]);
      if (h >= cutoff * 0.65) {
        if (h > peakLevelHeat[lv]) {
          peakLevelHeat[lv] = h;
          peakLevelBias[lv] = gridBias[lv];
        }
        hmCells.push({
          lv,
          pLow: gridOrigin + lv * binStep,
          pHigh: gridOrigin + (lv + 1) * binStep,
          heat: h,
          bias: gridBias[lv],
        });
      }
    }

    bars[i] = {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume || 0,
      hmCells,
    };
  }

  // Extract top resting liquidity walls across the full range (spaced apart)
  const wallCandidates = [];
  for (let lv = 0; lv < totalLevels; lv++) {
    if (peakLevelHeat[lv] >= Math.max(0.58, cutoff + 0.25)) {
      wallCandidates.push({
        lv,
        price: smartRound(gridOrigin + (lv + 0.5) * binStep),
        strength: Math.min(1, peakLevelHeat[lv]),
        bias: peakLevelBias[lv],
      });
    }
  }
  wallCandidates.sort((a, b) => b.strength - a.strength);
  const heatmapWalls = [];
  const minLvGap = Math.max(3, Math.round(totalLevels * 0.06));
  for (const cand of wallCandidates) {
    if (heatmapWalls.every((w) => Math.abs(w.lv - cand.lv) >= minLvGap)) {
      heatmapWalls.push(cand);
      if (heatmapWalls.length >= 6) break;
    }
  }

  return {
    bars,
    realTimeMap,
    isNonLinearTime: false,
    binStep,
    priceBins: targetBins,
    persistence: persistBars,
    palette,
    threshold: cutoff,
    showCandles: showCandles !== false,
    showWalls: showWalls !== false,
    showColorScale: showColorScale !== false,
    heatmapWalls,
  };
}

/**
 * 8. DOM Heatmap Chart (Bookmap-Style Time-Price Orderbook Depth + Live DOM Ladder):
 * Tracks resting Bid depth below price, Ask depth above price, aggressive trade bubbles,
 * horizontal Bid/Ask resting walls, and builds a live right-side DOM depth ladder.
 */
export function buildDomHeatmapChart(candles, options = {}) {
  const {
    priceBins = 44,
    persistence = 16,
    palette = 'bookmap_pro',
    threshold = 10,
    domWidthPx = 148,
    showDomLadder = true,
    showTradeBubbles = true,
    showWalls = true,
    showCandles = true,
  } = options;

  const realTimeMap = new Map();
  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      bars: [],
      realTimeMap,
      isNonLinearTime: false,
      domWalls: [],
      domLadder: null,
    };
  }

  const targetBins = Math.max(20, Math.min(84, Math.round(Number(priceBins) || 44)));
  const persistBars = Math.max(2, Math.min(48, Math.round(Number(persistence) || 16)));
  const decayFactor = Math.exp(-1.4 / persistBars);
  const cutoff = Math.max(0.02, Math.min(0.55, (Number(threshold) ?? 10) / 100));

  let globalLow = Infinity;
  let globalHigh = -Infinity;
  const vols = [];
  const winRanges = [];

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.low < globalLow) globalLow = c.low;
    if (c.high > globalHigh) globalHigh = c.high;
    const v = Number(c.volume) || 0;
    if (v > 0) vols.push(v);
    if (i >= 40) {
      let wLo = Infinity;
      let wHi = -Infinity;
      for (let k = i - 40; k <= i; k++) {
        if (candles[k].low < wLo) wLo = candles[k].low;
        if (candles[k].high > wHi) wHi = candles[k].high;
      }
      if (wHi > wLo) winRanges.push(wHi - wLo);
    }
  }

  if (!Number.isFinite(globalLow) || !Number.isFinite(globalHigh) || globalHigh <= globalLow) {
    const fallbackClose = candles[0].close || 100;
    globalLow = fallbackClose * 0.99;
    globalHigh = fallbackClose * 1.01;
  }

  const totalSpan = Math.max(1e-6, globalHigh - globalLow);
  const avgWinRange =
    winRanges.length > 0
      ? winRanges.reduce((a, b) => a + b, 0) / winRanges.length
      : totalSpan;

  const minStep = totalSpan / 280;
  const maxStep = totalSpan / Math.max(14, targetBins * 0.72);
  const rawStep = Math.max(minStep, Math.min(maxStep, avgWinRange / targetBins));
  const binStep = Math.max(1e-6, rawStep);
  const gridOrigin = Math.floor(globalLow / binStep) * binStep - binStep * 4;
  const totalLevels = Math.max(12, Math.min(300, Math.ceil((globalHigh - gridOrigin) / binStep) + 8));

  vols.sort((a, b) => a - b);
  const medianVol = vols.length > 0 ? vols[Math.floor(vols.length * 0.55)] : 1000;
  const refVol = Math.max(1, medianVol);

  const gridBid = new Float64Array(totalLevels);
  const gridAsk = new Float64Array(totalLevels);
  const peakBid = new Float64Array(totalLevels);
  const peakAsk = new Float64Array(totalLevels);

  const bars = new Array(candles.length);
  const bandRadius = Math.max(4, Math.min(10, Math.round(targetBins * 0.22)));

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    realTimeMap.set(c.time, c.time);

    // 1. Decay prior resting Bid / Ask limit depth
    for (let lv = 0; lv < totalLevels; lv++) {
      gridBid[lv] = gridBid[lv] > 0.004 ? gridBid[lv] * decayFactor : 0;
      gridAsk[lv] = gridAsk[lv] > 0.004 ? gridAsk[lv] * decayFactor : 0;
    }

    const barVol = Math.max(
      refVol * 0.12,
      Number(c.volume) || refVol * (0.65 + ((i * 11) % 7) * 0.14)
    );
    const volRatio = barVol / refVol;
    const volStrength = Math.min(2.6, Math.pow(volRatio, 0.76));
    const isUp = c.close >= c.open;
    const barRange = Math.max(binStep, c.high - c.low);
    const bodyRatio = Math.min(1, Math.abs(c.close - c.open) / barRange);
    const deltaRatio = (isUp ? 1 : -1) * (0.28 + bodyRatio * 0.58);

    const binLow = Math.max(0, Math.min(totalLevels - 1, Math.floor((c.low - gridOrigin) / binStep)));
    const binHigh = Math.max(binLow, Math.min(totalLevels - 1, Math.floor((c.high - gridOrigin) / binStep)));
    const closeBin = Math.max(0, Math.min(totalLevels - 1, Math.floor((c.close - gridOrigin) / binStep)));

    // 2. Active absorption inside candle range (swept limit liquidity)
    for (let lv = binLow; lv <= binHigh; lv++) {
      const pMid = gridOrigin + (lv + 0.5) * binStep;
      const distClose = Math.abs(pMid - c.close) / barRange;
      const weight = 0.28 + Math.max(0, 1 - distClose) * 0.42;
      const fillAmt = Math.min(1.1, volStrength * weight * 0.36);
      if (lv <= closeBin) {
        gridBid[lv] = Math.min(1.4, gridBid[lv] * 0.62 + fillAmt * (isUp ? 1.05 : 0.72));
        gridAsk[lv] *= 0.45;
      } else {
        gridAsk[lv] = Math.min(1.4, gridAsk[lv] * 0.62 + fillAmt * (!isUp ? 1.05 : 0.72));
        gridBid[lv] *= 0.45;
      }
    }

    // 3. Project resting Bid depth ladders below Close & Ask depth ladders above Close
    const seed1 = 0.55 + 0.45 * Math.abs(Math.sin((c.time || i + 1) * 0.0017));
    const seed2 = 0.5 + 0.5 * Math.abs(Math.cos((c.time || i + 2) * 0.0029));

    for (let offset = 1; offset <= bandRadius; offset++) {
      const atten = Math.pow(1 - (offset - 1) / bandRadius, 0.75);
      const pulseAsk = 0.62 + 0.38 * Math.abs(Math.sin((offset + i * 0.35) * 1.15));
      const pulseBid = 0.62 + 0.38 * Math.abs(Math.cos((offset + i * 0.31) * 1.12));

      const upLv = closeBin + offset;
      if (upLv < totalLevels) {
        const addAsk = Math.min(1.0, volStrength * seed1 * atten * pulseAsk * 0.34);
        gridAsk[upLv] = Math.min(1.45, gridAsk[upLv] * 0.74 + addAsk);
        gridBid[upLv] *= 0.3;
      }
      const dnLv = closeBin - offset;
      if (dnLv >= 0) {
        const addBid = Math.min(1.0, volStrength * seed2 * atten * pulseBid * 0.34);
        gridBid[dnLv] = Math.min(1.45, gridBid[dnLv] * 0.74 + addBid);
        gridAsk[dnLv] *= 0.3;
      }
    }

    // 4. Collect quantized DOM heatmap cells around visible corridor
    const viewPad = Math.max(10, Math.round(targetBins * 0.7));
    const cLow = Math.max(0, binLow - viewPad);
    const cHigh = Math.min(totalLevels - 1, binHigh + viewPad);
    const domCells = [];
    for (let lv = cLow; lv <= cHigh; lv++) {
      const bH = Math.min(1, gridBid[lv]);
      const aH = Math.min(1, gridAsk[lv]);
      const heat = Math.max(bH, aH);
      if (heat >= cutoff * 0.55) {
        if (bH > peakBid[lv]) peakBid[lv] = bH;
        if (aH > peakAsk[lv]) peakAsk[lv] = aH;
        const total = bH + aH;
        const bias = total > 0 ? (bH - aH) / total : 0;
        domCells.push({
          lv,
          pLow: gridOrigin + lv * binStep,
          pHigh: gridOrigin + (lv + 1) * binStep,
          bidHeat: bH,
          askHeat: aH,
          heat,
          bias,
        });
      }
    }

    const normBubbleSize = Math.max(0.15, Math.min(1, volRatio / 2.2));
    const domBubble = {
      price: c.close,
      vol: barVol,
      isBuy: isUp,
      deltaRatio,
      normSize: normBubbleSize,
    };

    bars[i] = {
      time: c.time,
      realTime: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume || 0,
      domCells,
      domBubble,
    };
  }

  // 5. Build Live DOM Depth Ladder snapshot anchored to the latest bar's orderbook state
  const lastCandle = candles[candles.length - 1];
  const lastClose = lastCandle.close;
  const lastCloseBin = Math.max(0, Math.min(totalLevels - 1, Math.floor((lastClose - gridOrigin) / binStep)));
  const ladderSpan = Math.max(14, Math.min(28, Math.round(targetBins * 0.55)));
  const ladLow = Math.max(0, lastCloseBin - ladderSpan);
  const ladHigh = Math.min(totalLevels - 1, lastCloseBin + ladderSpan);

  let maxLevelVol = 1;
  const rawLevels = [];
  let totalBid = 0;
  let totalAsk = 0;

  for (let lv = ladHigh; lv >= ladLow; lv--) {
    const pLow = gridOrigin + lv * binStep;
    const pHigh = gridOrigin + (lv + 1) * binStep;
    const mid = (pLow + pHigh) / 2;

    let bStrength = gridBid[lv];
    let aStrength = gridAsk[lv];
    // Ensure clean book separation relative to live LTP on final ladder snapshot
    if (lv > lastCloseBin) {
      aStrength = Math.max(aStrength, 0.14 * Math.exp(-(lv - lastCloseBin) / (ladderSpan * 0.65)));
      bStrength = 0;
    } else if (lv < lastCloseBin) {
      bStrength = Math.max(bStrength, 0.14 * Math.exp(-(lastCloseBin - lv) / (ladderSpan * 0.65)));
      aStrength = 0;
    } else {
      bStrength = Math.max(bStrength, 0.18);
      aStrength = Math.max(aStrength, 0.18);
    }

    const bidVol = Math.round(bStrength * refVol * 1.45);
    const askVol = Math.round(aStrength * refVol * 1.45);
    totalBid += bidVol;
    totalAsk += askVol;
    if (bidVol > maxLevelVol) maxLevelVol = bidVol;
    if (askVol > maxLevelVol) maxLevelVol = askVol;

    rawLevels.push({
      lv,
      price: mid,
      pLow,
      pHigh,
      bidVol,
      askVol,
      side: lv > lastCloseBin ? 'ask' : lv < lastCloseBin ? 'bid' : 'spread',
    });
  }

  const levels = rawLevels.map((r) => ({
    ...r,
    bidNorm: Math.min(1, r.bidVol / maxLevelVol),
    askNorm: Math.min(1, r.askVol / maxLevelVol),
    totalNorm: Math.min(1, Math.max(r.bidVol, r.askVol) / maxLevelVol),
  }));

  const totBoth = Math.max(1, totalBid + totalAsk);
  const bidPct = Math.round((totalBid / totBoth) * 100);
  const askPct = 100 - bidPct;

  const domLadder = {
    lastClose,
    lastCloseBin,
    totalBid,
    totalAsk,
    bidPct,
    askPct,
    maxLevelVol,
    levels,
  };

  // 6. Top Resting Liquidity Bid/Ask Walls across full visible range
  const wallCandidates = [];
  for (let lv = 0; lv < totalLevels; lv++) {
    const bPeak = peakBid[lv];
    const aPeak = peakAsk[lv];
    const strength = Math.max(bPeak, aPeak);
    if (strength >= Math.max(0.54, cutoff + 0.24)) {
      const side = aPeak >= bPeak ? 'ask' : 'bid';
      wallCandidates.push({
        lv,
        price: smartRound(gridOrigin + (lv + 0.5) * binStep),
        strength: Math.min(1, strength),
        side,
        vol: Math.round(strength * refVol * 1.65),
      });
    }
  }
  wallCandidates.sort((a, b) => b.strength - a.strength);
  const domWalls = [];
  const minLvGap = Math.max(3, Math.round(totalLevels * 0.06));
  for (const cand of wallCandidates) {
    if (domWalls.every((w) => Math.abs(w.lv - cand.lv) >= minLvGap)) {
      domWalls.push(cand);
      if (domWalls.length >= 6) break;
    }
  }

  return {
    bars,
    realTimeMap,
    isNonLinearTime: false,
    binStep,
    priceBins: targetBins,
    persistence: persistBars,
    palette,
    threshold: cutoff,
    domWidthPx: Math.max(100, Math.min(220, Math.round(Number(domWidthPx) || 148))),
    showDomLadder: showDomLadder !== false,
    showTradeBubbles: showTradeBubbles !== false,
    showWalls: showWalls !== false,
    showCandles: showCandles !== false,
    domLadder,
    domWalls,
  };
}

export function transformChartData(candles, chartType, options = {}) {
  if (chartType === 'renko') {
    return buildRenko(candles, options);
  }
  if (chartType === 'point_and_figure') {
    return buildPointAndFigure(candles, {
      ...options,
      ...(options?.point_and_figure || {}),
    });
  }
  if (chartType === 'line_break') {
    return buildLineBreak(candles, {
      stepSeconds: options?.stepSeconds,
      ...(options?.line_break || options || {}),
    });
  }
  if (chartType === 'kagi') {
    return buildKagi(candles, {
      stepSeconds: options?.stepSeconds,
      ...(options?.kagi || options || {}),
    });
  }
  if (chartType === 'volume_candle') {
    return buildVolumeCandles(candles, options?.volume_candle || options);
  }
  if (chartType === 'volume_footprint') {
    return buildVolumeFootprint(candles, options?.volume_footprint || options);
  }
  if (chartType === 'exochart') {
    return buildExochart(candles, options?.exochart || options);
  }
  if (chartType === 'session_volume_profile') {
    return buildSessionVolumeProfile(candles, {
      gmtOffsetSeconds: options?.gmtOffsetSeconds || 0,
      ...(options?.session_volume_profile || options || {}),
    });
  }
  if (chartType === 'tpo') {
    return buildTPO(candles, {
      gmtOffsetSeconds: options?.gmtOffsetSeconds || 0,
      ...(options?.tpo || options || {}),
    });
  }
  if (chartType === 'heatmap') {
    return buildHeatmapChart(candles, options?.heatmap || options);
  }
  if (chartType === 'dom_heatmap') {
    return buildDomHeatmapChart(candles, options?.dom_heatmap || options);
  }
  if (chartType === 'smoothed_chart') {
    return buildSmoothedChart(candles, options?.smoothed_chart || options);
  }
  if (chartType === 'heikin_ashi') {
    return buildHeikinAshi(candles);
  }
  if (chartType === 'smoothed_ha') {
    return buildSmoothedHeikinAshi(candles, 5);
  }
  const baseResult =
    chartType === 'hollow_candles' ? buildHollowCandlesticks(candles) : buildCandlesticks(candles);

  const autoZoomCfg = options?.auto_zoom;
  if (
    autoZoomCfg?.enabled !== false &&
    chartType === 'auto_chart' &&
    Array.isArray(candles) &&
    candles.length > 0
  ) {
    if (autoZoomCfg.enableExochartZoomIn !== false && autoZoomCfg.enableFootprintZoomIn !== false) {
      const exoRes = buildExochart(candles, options?.exochart || options);
      for (let i = 0; i < baseResult.bars.length; i++) {
        const exoBar = exoRes.bars[i];
        if (exoBar) {
          baseResult.bars[i].exoRows = exoBar.exoRows;
          baseResult.bars[i].exoMaxVol = exoBar.exoMaxVol;
          baseResult.bars[i].exoPocPrice = exoBar.exoPocPrice;
          baseResult.bars[i].exoPocIdx = exoBar.exoPocIdx;
          baseResult.bars[i].exoVahPrice = exoBar.exoVahPrice;
          baseResult.bars[i].exoValPrice = exoBar.exoValPrice;
          baseResult.bars[i].exoDelta = exoBar.exoDelta;
          baseResult.bars[i].exoTotalAsk = exoBar.exoTotalAsk;
          baseResult.bars[i].exoTotalBid = exoBar.exoTotalBid;
          baseResult.bars[i].exoCvd = exoBar.exoCvd;
          baseResult.bars[i].exoMinDelta = exoBar.exoMinDelta;
          baseResult.bars[i].exoMaxDelta = exoBar.exoMaxDelta;
        }
      }
      baseResult.displayMode = exoRes.displayMode;
      baseResult.colorTheme = exoRes.colorTheme;
      baseResult.showPoc = exoRes.showPoc;
      baseResult.showValueArea = exoRes.showValueArea;
      baseResult.showStatsTable = exoRes.showStatsTable;
      baseResult.exoTotalAsk = exoRes.bars.reduce((acc, b) => acc + (b.exoTotalAsk || 0), 0);
      baseResult.exoTotalBid = exoRes.bars.reduce((acc, b) => acc + (b.exoTotalBid || 0), 0);
    }

    if (autoZoomCfg.enableSvpZoomOut !== false) {
      const svpRes = buildSessionVolumeProfile(candles, {
        gmtOffsetSeconds: options?.gmtOffsetSeconds || 0,
        ...(options?.session_volume_profile || options || {}),
      });
      baseResult.svpSessions = svpRes.svpSessions;
      baseResult.profileWidthPct = svpRes.profileWidthPct;
      baseResult.svpShowPoc = svpRes.showPoc;
      baseResult.showValueArea = svpRes.showValueArea;
      baseResult.splitUpDown = svpRes.splitUpDown;
    }

    if (autoZoomCfg.enableHeatmapZoomOut !== false) {
      const hmRes = buildHeatmapChart(candles, options?.heatmap || options);
      for (let i = 0; i < baseResult.bars.length; i++) {
        const hmBar = hmRes.bars[i];
        if (hmBar) {
          baseResult.bars[i].hmCells = hmBar.hmCells;
        }
      }
      baseResult.heatmapWalls = hmRes.heatmapWalls;
      baseResult.heatmapPalette = hmRes.palette;
      baseResult.heatmapThreshold = hmRes.threshold;
      baseResult.heatmapShowWalls = hmRes.showWalls;
      baseResult.heatmapShowColorScale = hmRes.showColorScale;
    }

    if (autoZoomCfg.enableRenkoZoomOut !== false) {
      const rBars = Array.isArray(options?.renkoBars) ? options.renkoBars : null;
      if (rBars && rBars.length > 0) {
        baseResult.renkoBars = rBars;
        baseResult.renkoBoxSize = Number(options?.renkoBoxSize) || 0;
      } else {
        const azMode = autoZoomCfg.renkoBoxMode && autoZoomCfg.renkoBoxMode !== 'chart'
          ? autoZoomCfg.renkoBoxMode
          : options?.boxMode || 'dr_devendra';
        const fallbackRenko = buildRenko(candles, {
          ...options,
          boxMode: azMode,
          devendraDivisor: autoZoomCfg.renkoDevendraDivisor ?? options?.devendraDivisor ?? 12,
          atrLength: autoZoomCfg.renkoAtrLength ?? options?.atrLength ?? 5,
          autoPreset: autoZoomCfg.renkoAutoPreset ?? options?.autoPreset ?? 'intraday',
          autoBricksPerDay: autoZoomCfg.renkoAutoBricksPerDay ?? options?.autoBricksPerDay ?? 14,
          fixedBoxSize: autoZoomCfg.renkoFixedBoxSize ?? options?.fixedBoxSize ?? 50,
          pctValue: autoZoomCfg.renkoPctValue ?? options?.pctValue ?? 0.25,
        });
        baseResult.renkoBars = fallbackRenko.bars;
        baseResult.renkoBoxSize = fallbackRenko.boxSize;
      }
    }
  }

  return baseResult;
}
