/**
 * Renko Supertrend Indicator
 *
 * Computes Supertrend directly on the chart's active Renko bricks by default (`timeframe: 'chart'`,
 * `renkoBoxMode: 'chart'`) and overlays the continuous Supertrend line and Buy/Sell signals
 * onto any chart type (Candlesticks, Heikin Ashi, or Renko).
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';
import {
  RENKO_BOX_DEFAULT_PARAMS,
  buildResolvedRenkoInfo,
  createRenkoSizingSchema,
  extractRenkoOpts,
  projectRenkoPointsToBars,
} from './renkoConfig.js';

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

export const renkoSupertrendIndicator = {
  id: 'renko_supertrend',
  name: 'Renko Supertrend',
  shortName: 'Renko ST',
  category: 'Renko & Volatility',
  description: 'Supertrend computed on chart Renko bricks by default and overlaid on any chart',
  defaultParams: {
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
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
      label: 'Renko Base Timeframe',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    ...createRenkoSizingSchema(),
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

  getRequiredTimeframes(params = {}) {
    const tf = params.timeframe || 'chart';
    return tf && tf !== 'chart' ? [tf] : [];
  },

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || 'chart';
    const renkoOpts = extractRenkoOpts(params);

    const renkoResult =
      typeof context.buildRenkoForIndicator === 'function'
        ? context.buildRenkoForIndicator(tf, renkoOpts)
        : { bars: context.renkoBars || [], boxSize: 0, atrValue: 0 };

    const sourceBricks = renkoResult?.bars || [];
    if (!Array.isArray(sourceBricks) || sourceBricks.length === 0) {
      return {
        lines: [],
        markers: [],
        zones: [],
        priceLines: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: buildResolvedRenkoInfo(renkoOpts, renkoResult),
      };
    }

    const period = Math.max(1, Math.floor(Number(params.atrPeriod ?? 10)));
    const factor = Math.max(0.1, Number(params.factor ?? 3.0));
    const showLine = params.showLine !== false;
    const showSignals = params.showSignals !== false;
    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';

    const rawSt = computeSupertrend(sourceBricks, period, factor);

    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceBricks.length === displayBars.length &&
      sourceBricks[0]?.time === displayBars[0]?.time;

    const projected = isDirectMatch
      ? rawSt.map((st) => ({
          time: st.time,
          realTime: st.realTime,
          value: st.value,
          dir: st.dir,
        }))
      : projectRenkoPointsToBars(rawSt, displayBars, (st, bar) => ({
          time: bar.time,
          realTime: bar.realTime ?? bar.time,
          value: st.value,
          dir: st.dir,
        }));

    // Deduplicate projected points by bar timestamp for clean candle alignment
    const timeMap = new Map();
    for (const pt of projected) {
      if (Number.isFinite(pt.value)) {
        timeMap.set(pt.time, pt);
      }
    }
    const uniqueProjected = Array.from(timeMap.values()).sort((a, b) => a.time - b.time);

    const lines = [];
    const markers = [];
    const legendMap = new Map();

    let currentSegment = null;
    let activeDir = null;

    for (let i = 0; i < uniqueProjected.length; i++) {
      const pt = uniqueProjected[i];

      if (activeDir !== pt.dir) {
        if (showLine && currentSegment && currentSegment.data.length > 0) {
          currentSegment.data.push({ time: pt.time, value: pt.value });
          lines.push(currentSegment);
        }
        if (showLine) {
          currentSegment = {
            id: `renko-st-seg-${lines.length}`,
            color: pt.dir === 1 ? bullColor : bearColor,
            lineWidth: 2,
            lineType: 0,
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

    const lastPt = uniqueProjected.at(-1);
    const priceLines = [];
    if (lastPt && Number.isFinite(lastPt.value) && showLine) {
      const isUp = lastPt.dir === 1;
      priceLines.push({
        price: lastPt.value,
        color: isUp ? bullColor : bearColor,
        lineWidth: 2,
        lineStyle: 2, // Dashed
        axisLabelVisible: true,
        title: `Renko ST (${period}, ${factor})`,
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
      renkoInfo: buildResolvedRenkoInfo(renkoOpts, renkoResult),
    };
  },
};
