/**
 * Supertrend Indicator (TradingView Pine Script ta.supertrend compatible)
 *
 * Always calculates on Renko bricks (default ATR 5, editable in Supertrend settings,
 * plus Multi-Timeframe support), then projects true line-break segments
 * (plot.style_linebr: green #089981 / red #f23645) and Buy / Sell signal markers
 * onto whatever chart type is displayed (Renko, Candlesticks, or Heikin Ashi).
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';

function computeRawSupertrend(sourceBars, period, multiplier) {
  const len = sourceBars.length;
  const tr = new Array(len);
  const atr = new Array(len).fill(NaN);

  for (let i = 0; i < len; i++) {
    const b = sourceBars[i];
    if (i === 0) {
      tr[i] = Math.max(0, b.high - b.low);
    } else {
      const prevClose = sourceBars[i - 1].close;
      tr[i] = Math.max(
        b.high - b.low,
        Math.abs(b.high - prevClose),
        Math.abs(b.low - prevClose)
      );
    }
  }

  let rmaSum = 0;
  for (let i = 0; i < period; i++) {
    rmaSum += tr[i];
  }
  atr[period - 1] = rmaSum / period;
  for (let i = period; i < len; i++) {
    atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
  }

  const finalUpper = new Array(len).fill(NaN);
  const finalLower = new Array(len).fill(NaN);
  const supertrend = new Array(len).fill(NaN);
  const direction = new Array(len).fill(1);
  const startIdx = period - 1;

  for (let i = startIdx; i < len; i++) {
    const hl2 = (sourceBars[i].high + sourceBars[i].low) / 2;
    const basicUpper = hl2 + multiplier * atr[i];
    const basicLower = hl2 - multiplier * atr[i];

    if (i === startIdx) {
      finalUpper[i] = basicUpper;
      finalLower[i] = basicLower;
      direction[i] = sourceBars[i].close >= hl2 ? 1 : -1;
      supertrend[i] = direction[i] === 1 ? finalLower[i] : finalUpper[i];
      continue;
    }

    const prevClose = sourceBars[i - 1].close;
    const prevUpper = finalUpper[i - 1];
    const prevLower = finalLower[i - 1];

    finalLower[i] =
      basicLower > prevLower || prevClose < prevLower ? basicLower : prevLower;
    finalUpper[i] =
      basicUpper < prevUpper || prevClose > prevUpper ? basicUpper : prevUpper;

    const prevDir = direction[i - 1];
    if (prevDir === -1) {
      direction[i] = sourceBars[i].close > finalUpper[i] ? 1 : -1;
    } else {
      direction[i] = sourceBars[i].close < finalLower[i] ? -1 : 1;
    }

    supertrend[i] = direction[i] === 1 ? finalLower[i] : finalUpper[i];
  }

  const points = [];
  for (let i = startIdx; i < len; i++) {
    if (!Number.isFinite(supertrend[i])) continue;
    points.push({
      time: sourceBars[i].time,
      realTime: sourceBars[i].realTime ?? sourceBars[i].time,
      value: supertrend[i],
      direction: direction[i],
    });
  }
  return points;
}

function buildSegmentsAndMarkers(points, showSignals) {
  const lines = [];
  const markers = [];
  const legendMap = new Map();

  let currentSegment = null;
  let activeDir = null;

  for (const pt of points) {
    let signal = null;

    if (activeDir !== pt.direction) {
      if (currentSegment && currentSegment.data.length > 0) {
        lines.push(currentSegment);
      }
      currentSegment = {
        id: `supertrend-seg-${lines.length}`,
        color: pt.direction === 1 ? '#089981' : '#f23645',
        lineWidth: 2,
        lastValueVisible: false,
        data: [],
      };

      if (activeDir !== null) {
        if (pt.direction === 1) {
          signal = 'BUY';
          if (showSignals) {
            markers.push({
              time: pt.time,
              position: 'belowBar',
              color: '#089981',
              shape: 'arrowUp',
              text: 'Buy',
              size: 1,
            });
          }
        } else {
          signal = 'SELL';
          if (showSignals) {
            markers.push({
              time: pt.time,
              position: 'aboveBar',
              color: '#f23645',
              shape: 'arrowDown',
              text: 'Sell',
              size: 1,
            });
          }
        }
      }
      activeDir = pt.direction;
    }

    currentSegment.data.push({ time: pt.time, value: pt.value });
    legendMap.set(pt.time, {
      value: pt.value,
      direction: pt.direction,
      signal,
    });
  }

  if (currentSegment && currentSegment.data.length > 0) {
    currentSegment.lastValueVisible = true;
    lines.push(currentSegment);
  }

  const last = points.at(-1);
  const latestSummary = last
    ? { value: last.value, direction: last.direction }
    : null;

  return { lines, markers, legendMap, latestSummary };
}

function projectPointsToDisplayBars(sourcePoints, displayBars) {
  if (!sourcePoints.length || !displayBars.length) return [];

  const projected = [];
  let p = -1;

  for (const bar of displayBars) {
    const barRealTime = bar.realTime ?? bar.time;
    while (p + 1 < sourcePoints.length && sourcePoints[p + 1].realTime <= barRealTime) {
      p++;
    }
    if (p < 0) continue;

    const pt = sourcePoints[p];
    projected.push({
      time: bar.time,
      realTime: barRealTime,
      value: pt.value,
      direction: pt.direction,
    });
  }

  return projected;
}

export const supertrendIndicator = {
  id: 'supertrend',
  name: 'Supertrend',
  shortName: 'Supertrend',
  category: 'Trend',
  description: 'Renko-based ATR trend overlay (default ATR 5) with MTF & Buy/Sell signals',
  defaultParams: {
    period: 10,
    multiplier: 3,
    timeframe: 'chart',
    renkoBoxMode: 'atr',
    renkoAtrLength: 5,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
    showSignals: true,
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Timeframe (Renko Base)',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'renkoBoxMode',
      label: 'Renko Brick Method',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'atr', label: 'ATR' },
        { value: 'fixed', label: 'Fixed Size' },
        { value: 'pct_ltp', label: 'Percentage (LTP)' },
        { value: 'pct_compounding', label: 'Percentage (Compounding)' },
      ],
    },
    {
      key: 'renkoAtrLength',
      label: 'Renko ATR Length',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', equals: 'atr' },
    },
    {
      key: 'renkoFixedBoxSize',
      label: 'Renko Fixed Brick Size',
      type: 'number',
      min: 0.01,
      max: 100000,
      step: 'any',
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', equals: 'fixed' },
    },
    {
      key: 'renkoPctValue',
      label: 'Renko Percentage (%)',
      type: 'number',
      min: 0.02,
      max: 50,
      step: 0.05,
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', in: ['pct_ltp', 'pct_compounding'] },
    },
    {
      key: 'period',
      label: 'Supertrend ATR Length',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'multiplier',
      label: 'Factor (Multiplier)',
      type: 'number',
      min: 0.5,
      max: 20,
      step: 0.1,
      tab: 'Inputs',
    },
    {
      key: 'showSignals',
      label: 'Show Buy / Sell Signals',
      type: 'boolean',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    const period = Math.max(1, Number(params.period ?? 10));
    const multiplier = Math.max(0.1, Number(params.multiplier ?? 3));
    const showSignals = params.showSignals !== false;
    const tf = params.timeframe || 'chart';
    const validModes = new Set(['atr', 'fixed', 'pct_ltp', 'pct_compounding']);
    const boxMode = validModes.has(params.renkoBoxMode) ? params.renkoBoxMode : 'atr';
    const renkoOpts = {
      boxMode,
      atrLength: Math.max(1, Number(params.renkoAtrLength ?? 5)),
      fixedBoxSize: Math.max(0.01, Number(params.renkoFixedBoxSize ?? 50)),
      pctValue: Math.max(0.02, Math.min(50, Number(params.renkoPctValue ?? 0.25))),
    };

    const renkoResult =
      typeof context.buildRenkoForIndicator === 'function'
        ? context.buildRenkoForIndicator(tf, renkoOpts)
        : { bars: context.renkoBars || displayBars, boxSize: 0, atrValue: 0 };

    const sourceRenkoBars = renkoResult?.bars || [];

    if (!Array.isArray(sourceRenkoBars) || sourceRenkoBars.length < period + 2) {
      return {
        lines: [],
        markers: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: renkoResult,
      };
    }

    const rawPoints = computeRawSupertrend(sourceRenkoBars, period, multiplier);

    // Direct 1-to-1 match only when displayed chart is Renko with identical timeframe and brick count/times
    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceRenkoBars.length === displayBars.length &&
      sourceRenkoBars[0]?.time === displayBars[0]?.time &&
      sourceRenkoBars.at(-1)?.close === displayBars.at(-1)?.close;

    const finalPoints = isDirectMatch
      ? rawPoints
      : projectPointsToDisplayBars(rawPoints, displayBars);

    return {
      ...buildSegmentsAndMarkers(finalPoints, showSignals),
      renkoInfo: {
        boxMode: renkoOpts.boxMode,
        atrLength: renkoOpts.atrLength,
        pctValue: renkoOpts.pctValue,
        boxSize: renkoResult.boxSize,
        atrValue: renkoResult.atrValue,
      },
    };
  },
};
