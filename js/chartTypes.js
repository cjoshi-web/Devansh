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
    stepSeconds = 86400,
  } = options;

  const safePctValue = Math.max(0.02, Math.min(50, Number(pctValue) || 0.25));

  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      bars: [],
      realTimeMap: new Map(),
      boxSize: 0,
      atrValue: 0,
      boxMode,
      atrLength,
      pctValue: safePctValue,
      isNonLinearTime: true,
    };
  }

  const atrValue = calculateLatestATR(candles, atrLength);
  const latestClose = candles[candles.length - 1].close || 1;
  const minSafeBox = latestClose * 0.0002;
  const pctFraction = safePctValue / 100;

  let boxSize;
  if (boxMode === 'fixed' && Number(fixedBoxSize) > 0) {
    boxSize = Number(fixedBoxSize);
  } else if (boxMode === 'pct_ltp' || boxMode === 'pct_compounding') {
    boxSize = smartRound(Math.max(latestClose * pctFraction, minSafeBox));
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

  if (boxMode === 'pct_compounding') {
    let brickLow = firstPrice;
    let brickHigh = firstPrice;
    let direction = 0;

    for (let i = 0; i < candles.length; i++) {
      const price = candles[i].close;
      const realTime = candles[i].time;

      if (direction === 0) {
        while (price >= brickHigh * (1 + pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh * (1 + pctFraction);
          rawBricks.push({ realTime, open, high: close, low: open, close });
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
        if (direction === 0) {
          while (price <= brickLow * (1 - pctFraction) && rawBricks.length < MAX_BRICKS) {
            const open = brickLow;
            const close = brickLow * (1 - pctFraction);
            rawBricks.push({ realTime, open, high: open, low: close, close });
            brickHigh = open;
            brickLow = close;
            direction = -1;
          }
        }
      } else if (direction === 1) {
        while (price >= brickHigh * (1 + pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh * (1 + pctFraction);
          rawBricks.push({ realTime, open, high: close, low: open, close });
          brickLow = open;
          brickHigh = close;
        }
        // 2-box reversal down: 1 compounding brick below brickLow
        while (price <= brickLow * (1 - pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow * (1 - pctFraction);
          rawBricks.push({ realTime, open, high: open, low: close, close });
          brickHigh = open;
          brickLow = close;
          direction = -1;
        }
      } else {
        while (price <= brickLow * (1 - pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow * (1 - pctFraction);
          rawBricks.push({ realTime, open, high: open, low: close, close });
          brickHigh = open;
          brickLow = close;
        }
        // 2-box reversal up: 1 compounding brick above brickHigh
        while (price >= brickHigh * (1 + pctFraction) && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh * (1 + pctFraction);
          rawBricks.push({ realTime, open, high: close, low: open, close });
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
      }

      if (rawBricks.length >= MAX_BRICKS) break;
    }
  } else {
    const anchor = Math.floor(firstPrice / boxSize) * boxSize;
    let brickLow = anchor;
    let brickHigh = anchor;
    let direction = 0; // 0 = unset, 1 = up, -1 = down

    for (let i = 0; i < candles.length; i++) {
      const price = candles[i].close;
      const realTime = candles[i].time;

      if (direction === 0) {
        while (price >= brickHigh + boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + boxSize;
          rawBricks.push({ realTime, open, high: close, low: open, close });
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
        if (direction === 0) {
          while (price <= brickLow - boxSize && rawBricks.length < MAX_BRICKS) {
            const open = brickLow;
            const close = brickLow - boxSize;
            rawBricks.push({ realTime, open, high: open, low: close, close });
            brickHigh = open;
            brickLow = close;
            direction = -1;
          }
        }
      } else if (direction === 1) {
        while (price >= brickHigh + boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + boxSize;
          rawBricks.push({ realTime, open, high: close, low: open, close });
          brickLow = open;
          brickHigh = close;
        }
        // 2-box reversal from top (1 box below brickLow)
        while (price <= brickLow - boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow - boxSize;
          rawBricks.push({ realTime, open, high: open, low: close, close });
          brickHigh = open;
          brickLow = close;
          direction = -1;
        }
      } else {
        while (price <= brickLow - boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickLow;
          const close = brickLow - boxSize;
          rawBricks.push({ realTime, open, high: open, low: close, close });
          brickHigh = open;
          brickLow = close;
        }
        // 2-box reversal from bottom (1 box above brickHigh)
        while (price >= brickHigh + boxSize && rawBricks.length < MAX_BRICKS) {
          const open = brickHigh;
          const close = brickHigh + boxSize;
          rawBricks.push({ realTime, open, high: close, low: open, close });
          brickLow = open;
          brickHigh = close;
          direction = 1;
        }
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
      open: first.open,
      high: Math.max(first.open, last.close),
      low: Math.min(first.open, last.close),
      close: last.close,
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
      open: smartRound(brick.open),
      high: smartRound(brick.high),
      low: smartRound(brick.low),
      close: smartRound(brick.close),
    };
  });

  return {
    bars,
    realTimeMap,
    boxSize,
    atrValue,
    boxMode,
    atrLength,
    pctValue: safePctValue,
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

export function transformChartData(candles, chartType, renkoSettings) {
  if (chartType === 'renko') {
    return buildRenko(candles, renkoSettings);
  }
  if (chartType === 'heikin_ashi') {
    return buildHeikinAshi(candles);
  }
  return buildCandlesticks(candles);
}
