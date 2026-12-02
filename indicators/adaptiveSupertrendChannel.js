/**
 * Adaptive Supertrend & ATR Trailing Channel (Renko & Candlesticks Overlay)
 *
 * Combines noise-free Renko bricks (or native chart bars) with a volatility-adaptive
 * ATR trailing stop + outer ATR channel:
 *   - Dynamically widens the ATR multiplier during high-volatility expansions to
 *     prevent premature whipsaws, and tightens during calm trends to lock profit.
 *   - Draws colored Trailing Stop line-break segments, dashed Outer Channel line,
 *     optional translucent channel cloud fill, live SL priceLine, and Flip markers.
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';
import { computeTrueRange, ema, rma } from './kisMath.js';

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#089981').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(8, 153, 129, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function computeAdaptiveChannel(sourceBars, params) {
  const len = sourceBars.length;
  const atrPeriod = Math.max(2, Math.floor(Number(params.atrPeriod ?? 10)));
  const adaptLookback = Math.max(5, Math.floor(Number(params.adaptLookback ?? 20)));
  const minMult = Math.max(0.5, Number(params.minMultiplier ?? 1.8));
  const baseMult = Math.max(minMult, Number(params.baseMultiplier ?? 2.6));
  const maxMult = Math.max(baseMult, Number(params.maxMultiplier ?? 3.8));

  const tr = computeTrueRange(sourceBars);
  const atr = rma(tr, atrPeriod);
  const cleanAtr = atr.map((v, i) => (Number.isFinite(v) ? v : tr[i] || 0));
  const baseAtr = ema(cleanAtr, adaptLookback);

  const finalUpper = new Array(len).fill(NaN);
  const finalLower = new Array(len).fill(NaN);
  const trail = new Array(len).fill(NaN);
  const outer = new Array(len).fill(NaN);
  const direction = new Array(len).fill(1);
  const effMults = new Array(len).fill(baseMult);

  const startIdx = Math.min(len - 1, atrPeriod - 1);

  for (let i = startIdx; i < len; i++) {
    const curAtr = Math.max(cleanAtr[i], 1e-6);
    const refAtr = Number.isFinite(baseAtr[i]) && baseAtr[i] > 0 ? baseAtr[i] : curAtr;
    const volRatio = curAtr / refAtr;

    let mult;
    if (volRatio >= 1) {
      const t = Math.min(1, (volRatio - 1) / 0.75);
      mult = baseMult + (maxMult - baseMult) * t;
    } else {
      const t = Math.min(1, (1 - volRatio) / 0.45);
      mult = baseMult - (baseMult - minMult) * t;
    }
    effMults[i] = Math.round(mult * 100) / 100;

    const hl2 = (sourceBars[i].high + sourceBars[i].low) / 2;
    const basicUpper = hl2 + mult * curAtr;
    const basicLower = hl2 - mult * curAtr;

    if (i === startIdx || !Number.isFinite(finalUpper[i - 1])) {
      finalUpper[i] = basicUpper;
      finalLower[i] = basicLower;
      direction[i] = sourceBars[i].close >= hl2 ? 1 : -1;
      trail[i] = direction[i] === 1 ? finalLower[i] : finalUpper[i];
      outer[i] = direction[i] === 1 ? finalUpper[i] : finalLower[i];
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

    trail[i] = direction[i] === 1 ? finalLower[i] : finalUpper[i];
    outer[i] = direction[i] === 1 ? finalUpper[i] : finalLower[i];
  }

  const points = [];
  for (let i = startIdx; i < len; i++) {
    if (!Number.isFinite(trail[i])) continue;
    points.push({
      time: sourceBars[i].time,
      realTime: sourceBars[i].realTime ?? sourceBars[i].time,
      value: trail[i],
      outerValue: outer[i],
      close: sourceBars[i].close,
      direction: direction[i],
      effMult: effMults[i],
    });
  }
  return points;
}

function projectToDisplayBars(sourcePoints, displayBars) {
  if (!sourcePoints.length || !displayBars.length) return [];
  const out = [];
  let p = -1;
  for (const bar of displayBars) {
    const rt = bar.realTime ?? bar.time;
    while (p + 1 < sourcePoints.length && sourcePoints[p + 1].realTime <= rt) p++;
    if (p < 0) continue;
    const src = sourcePoints[p];
    out.push({
      time: bar.time,
      realTime: rt,
      value: src.value,
      outerValue: src.outerValue,
      close: bar.close,
      direction: src.direction,
      effMult: src.effMult,
    });
  }
  return out;
}

export const adaptiveSupertrendChannelIndicator = {
  id: 'adaptive_supertrend_channel',
  name: 'Adaptive Supertrend & ATR Channel',
  shortName: 'Adaptive ST',
  category: 'Trend',
  description: 'Volatility-adaptive ATR Trailing Stop & outer channel on Renko or Candlesticks',
  defaultParams: {
    calcSource: 'renko',
    timeframe: 'chart',
    renkoBoxMode: 'atr',
    renkoAtrLength: 5,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
    atrPeriod: 10,
    adaptLookback: 20,
    baseMultiplier: 2.6,
    minMultiplier: 1.8,
    maxMultiplier: 3.8,
    showOuterChannel: true,
    showChannelFill: true,
    showSignals: true,
    showLiveSL: true,
    bullColor: '#089981',
    bearColor: '#f23645',
    channelAlpha: 10,
  },
  paramSchema: [
    {
      key: 'calcSource',
      label: 'Calculation Base',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'renko', label: 'Renko Bricks (Noise-Free)' },
        { value: 'chart', label: 'Chart Bars (OHLC)' },
      ],
    },
    {
      key: 'timeframe',
      label: 'Timeframe',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'renkoBoxMode',
      label: 'Renko Brick Method',
      type: 'select',
      tab: 'Inputs',
      showWhen: { key: 'calcSource', equals: 'renko' },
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
      key: 'atrPeriod',
      label: 'ATR Period',
      type: 'number',
      min: 2,
      max: 100,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'adaptLookback',
      label: 'Volatility Adaptation Lookback',
      type: 'number',
      min: 5,
      max: 100,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'baseMultiplier',
      label: 'Base ATR Multiplier',
      type: 'number',
      min: 0.5,
      max: 10,
      step: 0.1,
      tab: 'Inputs',
    },
    {
      key: 'minMultiplier',
      label: 'Min Tight Multiplier (Low Vol)',
      type: 'number',
      min: 0.5,
      max: 8,
      step: 0.1,
      tab: 'Inputs',
    },
    {
      key: 'maxMultiplier',
      label: 'Max Wide Multiplier (High Vol)',
      type: 'number',
      min: 1,
      max: 12,
      step: 0.1,
      tab: 'Inputs',
    },
    {
      key: 'showOuterChannel',
      label: 'Show Opposite Outer ATR Channel',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showChannelFill',
      label: 'Show Trailing Channel Cloud Fill',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSignals',
      label: 'Show Exit / Flip Buy & Sell Markers',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showLiveSL',
      label: 'Show Live Trailing SL Price Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'channelAlpha',
      label: 'Channel Fill Opacity (%)',
      type: 'number',
      min: 3,
      max: 35,
      step: 1,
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
    if (!Array.isArray(displayBars) || displayBars.length < 4) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const calcSource = params.calcSource === 'chart' ? 'chart' : 'renko';
    const tf = params.timeframe || 'chart';
    const validModes = new Set(['atr', 'fixed', 'pct_ltp', 'pct_compounding']);
    const boxMode = validModes.has(params.renkoBoxMode) ? params.renkoBoxMode : 'atr';
    const renkoOpts = {
      boxMode,
      atrLength: Math.max(1, Number(params.renkoAtrLength ?? 5)),
      fixedBoxSize: Math.max(0.01, Number(params.renkoFixedBoxSize ?? 50)),
      pctValue: Math.max(0.02, Math.min(50, Number(params.renkoPctValue ?? 0.25))),
    };

    let sourceBars = displayBars;
    let renkoResult = null;
    if (calcSource === 'renko') {
      renkoResult =
        typeof context.buildRenkoForIndicator === 'function'
          ? context.buildRenkoForIndicator(tf, renkoOpts)
          : { bars: context.renkoBars || [], boxSize: 0, atrValue: 0 };
      sourceBars = renkoResult?.bars || [];
    } else if (tf !== 'chart' && typeof context.getCandlesForTimeframe === 'function') {
      sourceBars = context.getCandlesForTimeframe(tf) || [];
    }

    if (!Array.isArray(sourceBars) || sourceBars.length < 4) {
      return {
        lines: [],
        markers: [],
        fills: [],
        priceLines: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: { ...renkoOpts, boxSize: renkoResult?.boxSize || 0, atrValue: renkoResult?.atrValue || 0 },
      };
    }

    const showOuterChannel = params.showOuterChannel !== false;
    const showChannelFill = params.showChannelFill !== false;
    const showSignals = params.showSignals !== false;
    const showLiveSL = params.showLiveSL !== false;
    const bullColor = params.bullColor || '#089981';
    const bearColor = params.bearColor || '#f23645';
    const fillAlpha = Math.max(0.03, Math.min(0.35, Number(params.channelAlpha ?? 10) / 100));

    const rawPoints = computeAdaptiveChannel(sourceBars, params);
    const isDirectMatch =
      sourceBars.length === displayBars.length &&
      sourceBars[0]?.time === displayBars[0]?.time &&
      sourceBars.at(-1)?.close === displayBars.at(-1)?.close;

    const points = isDirectMatch ? rawPoints : projectToDisplayBars(rawPoints, displayBars);
    if (points.length === 0) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const lines = [];
    const markers = [];
    const legendMap = new Map();
    const fillPoints = [];

    let trailSeg = null;
    let outerSeg = null;
    let activeDir = null;

    for (const pt of points) {
      const c = pt.direction === 1 ? bullColor : bearColor;
      if (activeDir !== pt.direction) {
        if (activeDir !== null && showChannelFill) {
          fillPoints.push({ time: pt.time, color: null });
        }
        if (trailSeg && trailSeg.data.length > 0) lines.push(trailSeg);
        if (outerSeg && outerSeg.data.length > 0) lines.push(outerSeg);

        trailSeg = {
          id: `adapt-st-trail-${lines.length}`,
          color: c,
          lineWidth: 2,
          lineType: 0,
          lastValueVisible: false,
          data: [],
        };

        if (showOuterChannel) {
          outerSeg = {
            id: `adapt-st-outer-${lines.length}`,
            color: hexToRgba(c, 0.55),
            lineWidth: 1,
            lineType: 0,
            lineStyle: 2, // Dashed
            lastValueVisible: false,
            data: [],
          };
        }

        if (activeDir !== null && showSignals) {
          markers.push({
            time: pt.time,
            position: pt.direction === 1 ? 'belowBar' : 'aboveBar',
            color: c,
            shape: pt.direction === 1 ? 'arrowUp' : 'arrowDown',
            text: pt.direction === 1 ? 'Flip ↑' : 'Flip ↓',
            size: 1,
          });
        }
        activeDir = pt.direction;
      }

      if (trailSeg) trailSeg.data.push({ time: pt.time, value: pt.value });
      if (showOuterChannel && outerSeg && Number.isFinite(pt.outerValue)) {
        outerSeg.data.push({ time: pt.time, value: pt.outerValue });
      }

      if (showChannelFill) {
        fillPoints.push({
          time: pt.time,
          y1: pt.value,
          y2: pt.close,
          color: hexToRgba(c, fillAlpha),
        });
      }

      legendMap.set(pt.time, {
        value: pt.value,
        direction: pt.direction,
        effMult: pt.effMult,
        outerValue: pt.outerValue,
        displayText: `${pt.value.toFixed(2)} · ${pt.direction === 1 ? 'BULL' : 'BEAR'} (${pt.effMult}x)`,
      });
    }

    if (trailSeg && trailSeg.data.length > 0) lines.push(trailSeg);
    if (outerSeg && outerSeg.data.length > 0) lines.push(outerSeg);

    const lastPt = points.at(-1);
    const priceLines = [];
    if (lastPt && showLiveSL) {
      const c = lastPt.direction === 1 ? bullColor : bearColor;
      priceLines.push({
        price: lastPt.value,
        color: c,
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: `Adaptive SL (${lastPt.effMult}x)`,
      });
    }

    return {
      lines,
      markers: markers.slice(-36),
      fills: showChannelFill && fillPoints.length >= 2 ? [{ points: fillPoints }] : [],
      priceLines,
      legendMap,
      latestSummary: lastPt
        ? {
            value: lastPt.value,
            direction: lastPt.direction,
            effMult: lastPt.effMult,
            outerValue: lastPt.outerValue,
          }
        : null,
      renkoInfo: {
        calcSource,
        ...renkoOpts,
        boxSize: renkoResult?.boxSize || 0,
        atrValue: renkoResult?.atrValue || 0,
      },
    };
  },
};
