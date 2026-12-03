/**
 * TradingView-Style Supertrend Indicator
 *
 * Computes ATR-based trailing bands, line color flipping (Bullish green / Bearish red),
 * continuous straight line segments (`lineType: 0`), and Buy/Sell flip signals.
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';
import { transformChartData } from '../js/chartTypes.js';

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

function computeSupertrend(candles, period, multiplier) {
  if (!candles || candles.length === 0) return [];

  const tr = computeTrueRange(candles);
  const atr = rma(tr, period);

  const st = new Array(candles.length);
  let dir = 1; // 1 = Bullish, -1 = Bearish
  let finalUpper = 0;
  let finalLower = 0;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const hl2 = (c.high + c.low) / 2;
    const atrVal = Number.isFinite(atr[i]) ? atr[i] : 0;

    const basicUpper = hl2 + multiplier * atrVal;
    const basicLower = hl2 - multiplier * atrVal;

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
      dir = c.close >= hl2 ? 1 : -1;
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
  description: 'Classic TradingView Supertrend straight line with ATR bands, color flip, and Buy/Sell signals',
  defaultParams: {
    timeframe: 'chart',
    atrPeriod: 10,
    factor: 3.0,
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
    const showLine = params.showLine !== false;
    const showSignals = params.showSignals !== false;
    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';

    const tf = params.timeframe || 'chart';
    const chartType = context.chartType || 'candlesticks';
    const isDirectRenko = tf === 'chart' && chartType === 'renko';

    let sourceCandles;
    if (isDirectRenko) {
      sourceCandles = displayBars;
    } else {
      const rawCandles = context.rawCandles || displayBars;
      const renkoSettings = context.renkoConfig || {};
      const transformed = transformChartData(rawCandles, chartType, renkoSettings);
      sourceCandles = transformed.bars && transformed.bars.length > 0 ? transformed.bars : rawCandles;
    }

    const rawSt = computeSupertrend(sourceCandles, period, factor);
    const alignedSt = isDirectRenko ? rawSt : alignSupertrendToDisplay(rawSt, displayBars);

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
          currentSegment.data.push({ time: pt.time, value: pt.value });
          lines.push(currentSegment);
        }
        if (showLine) {
          currentSegment = {
            id: `st-seg-${lines.length}`,
            color: pt.dir === 1 ? bullColor : bearColor,
            lineWidth: 2,
            lineType: 0, // Normal continuous straight line
            lastValueVisible: false,
            data: [{ time: pt.time, value: pt.value }],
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
    if (lastPt && Number.isFinite(lastPt.value) && showLine) {
      const isUp = lastPt.dir === 1;
      priceLines.push({
        price: lastPt.value,
        color: isUp ? bullColor : bearColor,
        lineWidth: 2,
        lineStyle: 2, // Dashed
        axisLabelVisible: true,
        title: `Supertrend (${period}, ${factor})`,
      });
    }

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
