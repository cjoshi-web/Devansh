/**
 * TradingView-Style Supertrend Indicator with Customizable MA Types & Sources
 */

import { getIndicatorTimeframeOptions } from '../../../core/timeframes.js';
import { transformChartData } from '../../chart/chartTypes.js';
import { MA_TYPE_OPTIONS, computeHeikinAshiArrays, kernelRegression } from '../shared/kisMath.js';

function computeTrueRange(candles) {
  const tr = new Array(candles.length).fill(0);
  for (let i = 0; i < candles.length; i++) {
    const high = candles[i].high;
    const low = candles[i].low;
    const prevClose = i > 0 ? candles[i - 1].close : high;
    const hl = high - low;
    const hc = Math.abs(high - prevClose);
    const lc = Math.abs(low - prevClose);
    tr[i] = Math.max(hl, hc, lc);
  }
  return tr;
}

function rma(arr, length) {
  const alpha = 1 / Math.max(1, length);
  const res = new Array(arr.length).fill(0);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    if (i < length) {
      sum += arr[i];
      if (i === length - 1) {
        res[i] = sum / length;
      } else {
        res[i] = sum / (i + 1);
      }
    } else {
      res[i] = alpha * arr[i] + (1 - alpha) * res[i - 1];
    }
  }
  return res;
}

function computeSupertrend(candles, period, multiplier, maType, maLength, sourceMode) {
  if (!candles || candles.length === 0) return [];

  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const volumes = candles.map((c) => c.volume || 0);

  let rawSrc;
  if (sourceMode === 'Close') rawSrc = closes;
  else if (sourceMode === 'High') rawSrc = highs;
  else if (sourceMode === 'Low') rawSrc = lows;
  else if (sourceMode === 'HLC3') rawSrc = candles.map((c) => (c.high + c.low + c.close) / 3);
  else rawSrc = candles.map((c) => (c.high + c.low) / 2); // HL2 default

  const useSmoothing = maType && maType !== 'None';
  const needsHa =
    useSmoothing &&
    (maType === 'Heikin Ashi' ||
      maType === 'Linear Regression Heikin Ashi' ||
      maType === 'Smoothed Heikin Ashi');
  let haSrc = null;
  if (needsHa) {
    const { haHigh, haLow, haClose } = computeHeikinAshiArrays(candles);
    if (sourceMode === 'Close') haSrc = haClose;
    else if (sourceMode === 'High') haSrc = haHigh;
    else if (sourceMode === 'Low') haSrc = haLow;
    else if (sourceMode === 'HLC3') haSrc = candles.map((_, idx) => (haHigh[idx] + haLow[idx] + haClose[idx]) / 3);
    else haSrc = candles.map((_, idx) => (haHigh[idx] + haLow[idx]) / 2);
  }
  const smoothedSrc = useSmoothing ? kernelRegression(maLength, maType, rawSrc, volumes, haSrc) : rawSrc;

  const tr = computeTrueRange(candles);
  const atr = rma(tr, period);

  const st = new Array(candles.length);
  let dir = 1;
  let finalUpper = 0;
  let finalLower = 0;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const srcVal = Number.isFinite(smoothedSrc[i]) ? smoothedSrc[i] : (c.high + c.low) / 2;
    const atrVal = Number.isFinite(atr[i]) ? atr[i] : 0;

    const basicUpper = srcVal + multiplier * atrVal;
    const basicLower = srcVal - multiplier * atrVal;

    const prevClose = i > 0 ? candles[i - 1].close : c.close;

    if (i === 0) {
      finalUpper = basicUpper;
      finalLower = basicLower;
    } else {
      finalUpper =
        basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
      finalLower =
        basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;
    }

    if (i === 0) {
      dir = c.close >= srcVal ? 1 : -1;
    } else {
      if (dir === 1) {
        if (c.close < finalLower) {
          dir = -1;
        }
      } else {
        if (c.close > finalUpper) {
          dir = 1;
        }
      }
    }

    const value = dir === 1 ? finalLower : finalUpper;

    st[i] = {
      time: c.time,
      realTime: c.realTime ?? c.time,
      value,
      dir,
    };
  }

  return st;
}

function alignSupertrendToDisplay(stPoints, displayBars) {
  if (!stPoints.length || !displayBars.length) return [];
  const out = [];
  let p = -1;
  for (let i = 0; i < displayBars.length; i++) {
    const targetTime = displayBars[i].realTime ?? displayBars[i].time;
    while (p + 1 < stPoints.length && stPoints[p + 1].realTime <= targetTime) {
      p++;
    }
    if (p >= 0) {
      const pt = stPoints[p];
      out.push({
        time: displayBars[i].time,
        realTime: targetTime,
        value: pt.value,
        dir: pt.dir,
      });
    }
  }
  return out;
}

export const supertrendIndicator = {
  id: 'supertrend',
  name: 'Supertrend',
  shortName: 'Supertrend',
  category: 'Trend & Momentum',
  description: 'Classic Supertrend with customizable MA Types (VIDYA, KAMA, EMA, etc.), ATR bands, and signals',
  defaultParams: {
    timeframe: 'chart',
    atrPeriod: 10,
    factor: 3.0,
    maType: 'None',
    maLength: 10,
    sourceMode: 'HL2',
    showSignals: true,
    showLine: true,
    bullColor: '#059669',
    bearColor: '#e11d48',
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Timeframe',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'atrPeriod',
      label: 'ATR Length',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'factor',
      label: 'Factor (Multiplier)',
      type: 'number',
      min: 0.1,
      max: 20,
      step: 0.1,
      tab: 'Inputs',
    },
    {
      key: 'maType',
      label: 'Source Smoothing (MA Type)',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'None', label: 'None (Classic Raw Price)' },
        ...MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
      ],
    },
    {
      key: 'maLength',
      label: 'Smoothing MA Length',
      type: 'number',
      min: 1,
      max: 200,
      step: 1,
      tab: 'Inputs',
      showWhen: { key: 'maType', notEquals: 'None' },
    },
    {
      key: 'sourceMode',
      label: 'Source',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'HL2', label: 'HL2' },
        { value: 'Close', label: 'Close' },
        { value: 'High', label: 'High' },
        { value: 'Low', label: 'Low' },
        { value: 'HLC3', label: 'HLC3' },
      ],
    },
    {
      key: 'showLine',
      label: 'Show Supertrend Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSignals',
      label: 'Show Buy / Sell Flip Signals',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const period = Math.max(1, Math.floor(Number(params.atrPeriod ?? 10)));
    const factor = Math.max(0.1, Number(params.factor ?? 3.0));
    const maType = params.maType || 'None';
    const maLength = Math.max(1, Math.floor(Number(params.maLength ?? period)));
    const sourceMode = params.sourceMode || 'HL2';
    const showLine = params.showLine !== false;
    const showSignals = params.showSignals !== false;
    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';

    const tf = params.timeframe || 'chart';
    const chartType = context.chartType || 'candlesticks';
    const isDirectChart = !tf || tf === 'chart' || tf === context.interval;

    let sourceCandles;
    if (isDirectChart) {
      sourceCandles = displayBars;
    } else {
      const tfCandles =
        typeof context.getCandlesForTimeframe === 'function'
          ? context.getCandlesForTimeframe(tf)
          : context.rawCandles || displayBars;
      const baseCandles =
        Array.isArray(tfCandles) && tfCandles.length > 0
          ? tfCandles
          : context.rawCandles || displayBars;
      const chartOpts = {
        ...(context.renkoConfig || {}),
        ...(context.chartSettings || {}),
        gmtOffsetSeconds: context.gmtOffsetSeconds || 0,
      };
      const transformed = transformChartData(baseCandles, chartType, chartOpts);
      sourceCandles = transformed.bars && transformed.bars.length > 0 ? transformed.bars : baseCandles;
    }

    const rawSt = computeSupertrend(sourceCandles, period, factor, maType, maLength, sourceMode);
    const alignedSt = isDirectChart ? rawSt : alignSupertrendToDisplay(rawSt, displayBars);

    const lines = [];
    const markers = [];
    const legendMap = new Map();

    let currentSegment = null;
    let activeDir = null;

    for (let i = 0; i < alignedSt.length; i++) {
      const pt = alignedSt[i];
      if (!Number.isFinite(pt.value)) continue;

      if (activeDir !== pt.dir) {
        if (showLine && currentSegment && currentSegment.data.length > 0) {
          lines.push(currentSegment);
        }
        if (showLine) {
          currentSegment = {
            id: `st-seg-${lines.length}`,
            color: pt.dir === 1 ? bullColor : bearColor,
            lineWidth: 2,
            lineType: 0,
            lastValueVisible: false,
            data: [],
          };
        }

        if (activeDir !== null && showSignals) {
          if (pt.dir === 1) {
            markers.push({
              time: pt.time,
              position: 'belowBar',
              color: bullColor,
              shape: 'arrowUp',
              text: 'BUY',
              size: 1,
            });
          } else {
            markers.push({
              time: pt.time,
              position: 'aboveBar',
              color: bearColor,
              shape: 'arrowDown',
              text: 'SELL',
              size: 1,
            });
          }
        }
        activeDir = pt.dir;
      }

      if (showLine && currentSegment) {
        currentSegment.data.push({ time: pt.time, value: pt.value });
      }
      legendMap.set(pt.time, {
        value: pt.value,
        direction: pt.dir,
      });
    }

    if (showLine && currentSegment && currentSegment.data.length > 0) {
      lines.push(currentSegment);
    }

    const lastPt = alignedSt.at(-1);
    const priceLines = [];

    const latestSummary = lastPt
      ? {
          value: lastPt.value,
          direction: lastPt.dir,
          text: lastPt.dir === 1 ? 'BULLISH' : 'BEARISH',
        }
      : null;

    return {
      lines,
      markers,
      zones: [],
      priceLines,
      legendMap,
      latestSummary,
    };
  },
};
