/**
 * Chart Type Converters:
 *   1. Renko (ATR-based default + Fixed box size option, TradingView 2-box reversal)
 *   2. Candlesticks (Standard OHLC)
 *   3. Heikin Ashi (Smoothed OHLC)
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
  const devendraAtr6h =
    boxMode === 'dr_devendra'
      ? calculateDevendra6h5dATR(candles, sixHourCandles, dailyCandles, gmtOffsetSeconds)
      : 0;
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
    const baseAtr =
      devendraAtr6h > 0
        ? devendraAtr6h
        : calculateDevendra6h5dATR(candles, sixHourCandles, dailyCandles, gmtOffsetSeconds);
    boxSize = smartRound(Math.max(baseAtr / safeDivisor, minSafeBox));
  } else {
    boxSize = atrValue;
  }

  // Safety guard against degenerate tiny box sizes freezing the browser
  if (!Number.isFinite(boxSize) || boxSize <= 0) {
    boxSize = Math.max(atrValue, minSafeBox, 0.01);
  } else if (boxSize < minSafeBox) {
    boxSize = smartRound(minSafeBox);
  }

  const rawBricks = [];
  const firstPrice = candles[0].close;
  const MAX_BRICKS = 4500;
  let pendingMaxHigh = candles[0].high;
  let pendingMinLow = candles[0].low;
  let prevBrickTime = candles[0].time;
  let prevBrickCandleIdx = 0;

  if (boxMode === 'pct_compounding') {
    let brickLow = firstPrice;
    let brickHigh = firstPrice;
    let direction = 0;

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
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
    const anchor = Math.floor(firstPrice / boxSize) * boxSize;
    let brickLow = anchor;
    let brickHigh = anchor;
    let direction = 0; // 0 = unset, 1 = up, -1 = down

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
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
        while (price >= brickHigh + boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + boxSize;
          pushStdBrick(open, close);
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
        if (direction === 0) {
          while (price <= brickLow - boxSize && rawBricks.length < MAX_BRICKS) {
            const open = brickLow;
            const close = brickLow - boxSize;
            pushStdBrick(open, close);
            brickHigh = open;
            brickLow = close;
            direction = -1;
          }
        }
      } else if (direction === 1) {
        while (price >= brickHigh + boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + boxSize;
          pushStdBrick(open, close);
          brickLow = open;
          brickHigh = close;
        }
        // 2-box reversal from top (1 box below brickLow)
        while (price <= brickLow - boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow - boxSize;
          pushStdBrick(open, close);
          brickHigh = open;
          brickLow = close;
          direction = -1;
        }
      } else {
        while (price <= brickLow - boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow - boxSize;
          pushStdBrick(open, close);
          brickHigh = open;
          brickLow = close;
        }
        // 2-box reversal from bottom (1 box above brickHigh)
        while (price >= brickHigh + boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + boxSize;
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
    const first = candles[0];
    const last = candles[candles.length - 1];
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
      open: smartRound(brick.open),
      high: smartRound(brick.high),
      low: smartRound(brick.low),
      close: smartRound(brick.close),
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
    isNonLinearTime: true,
  };
}

export function transformChartData(candles, chartType, renkoSettings) {
  if (chartType === 'renko') {
    return buildRenko(candles, renkoSettings);
  }
  if (chartType === 'point_and_figure') {
    return buildPointAndFigure(candles, renkoSettings);
  }
  if (chartType === 'heikin_ashi') {
    return buildHeikinAshi(candles);
  }
  if (chartType === 'smoothed_ha') {
    return buildSmoothedHeikinAshi(candles, 5);
  }
  if (chartType === 'hollow_candles') {
    return buildHollowCandlesticks(candles);
  }
  return buildCandlesticks(candles);
}
