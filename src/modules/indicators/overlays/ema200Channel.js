/**
 * 200 EMA High/Low Channel Indicator
 *
 * Calculates Upper Band (200 EMA of High) and Lower Band (200 EMA of Low)
 * with a center midline and translucent channel fill (patti) on a configurable timeframe (default 2m).
 */

import { getIndicatorTimeframeOptions } from '../../../core/timeframes.js';
import { MA_TYPE_OPTIONS, computeHeikinAshiArrays, kernelRegression } from '../shared/kisMath.js';

function alignArrayToBars(sourceCandles, sourceValues, targetBars) {
  const out = new Array(targetBars.length).fill(NaN);
  if (!sourceCandles.length || !targetBars.length) return out;

  let p = -1;
  for (let i = 0; i < targetBars.length; i++) {
    const targetTime = targetBars[i].realTime ?? targetBars[i].time;
    while (p + 1 < sourceCandles.length && (sourceCandles[p + 1].realTime ?? sourceCandles[p + 1].time) <= targetTime) {
      p++;
    }
    if (p >= 0) {
      out[i] = sourceValues[p];
    }
  }
  return out;
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#059669').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(5, 150, 105, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

export const ema200ChannelIndicator = {
  id: 'ema_200_channel',
  name: '200 EMA High/Low Channel',
  shortName: '200 EMA H/L',
  category: 'Trend & Momentum',
  description: '200 EMA Channel computed from High (Upper Band) and Low (Lower Band) prices on a configurable timeframe',
  defaultParams: {
    timeframe: '2m',
    emaLength: 200,
    maType: 'EMA',
    showChannel: true,
    showBands: true,
    showMidLine: false,
    showSignals: false,
    bullColor: '#059669',
    bearColor: '#e11d48',
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Calculation Timeframe (Default 2m)',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'emaLength',
      label: 'MA Length',
      type: 'number',
      min: 10,
      max: 500,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'maType',
      label: 'MA Type',
      type: 'select',
      tab: 'Inputs',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    {
      key: 'showChannel',
      label: 'Show Cloud Fill',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showBands',
      label: 'Show High / Low Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showMidLine',
      label: 'Show Midline',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSignals',
      label: 'Show Crossover Signals (Off by default)',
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
    const tf = params.timeframe || '2m';
    return tf && tf !== 'chart' ? [tf] : [];
  },

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || '2m';
    const emaLen = Math.max(1, Math.floor(Number(params.emaLength ?? 200)));
    const maType = params.maType || 'EMA';
    const showChannel = params.showChannel !== false;
    const showBands = params.showBands !== false;
    const showMidLine = Boolean(params.showMidLine);
    const showSignals = Boolean(params.showSignals);
    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';

    const sourceCandles =
      tf === 'chart'
        ? displayBars
        : typeof context.getCandlesForTimeframe === 'function'
          ? context.getCandlesForTimeframe(tf)
          : context.rawCandles || displayBars;

    if (!Array.isArray(sourceCandles) || sourceCandles.length === 0) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const highs = sourceCandles.map((c) => c.high);
    const lows = sourceCandles.map((c) => c.low);
    const volumes = sourceCandles.map((c) => c.volume || 0);
    const needsHa =
      maType === 'Heikin Ashi' ||
      maType === 'Linear Regression Heikin Ashi' ||
      maType === 'Smoothed Heikin Ashi';
    const haArrays = needsHa ? computeHeikinAshiArrays(sourceCandles) : null;

    const rawUpper = kernelRegression(emaLen, maType, highs, volumes, haArrays?.haHigh || null); // MA of High
    const rawLower = kernelRegression(emaLen, maType, lows, volumes, haArrays?.haLow || null);   // MA of Low
    const rawEma = rawUpper.map((u, i) => {
      const l = rawLower[i];
      return Number.isFinite(u) && Number.isFinite(l) ? (u + l) / 2 : NaN;
    });

    const isDirect =
      tf === 'chart' && sourceCandles.length === displayBars.length;

    const alignedEma = isDirect ? rawEma : alignArrayToBars(sourceCandles, rawEma, displayBars);
    const alignedUpper = isDirect ? rawUpper : alignArrayToBars(sourceCandles, rawUpper, displayBars);
    const alignedLower = isDirect ? rawLower : alignArrayToBars(sourceCandles, rawLower, displayBars);

    const lines = [];
    const fills = [];
    const markers = [];
    const legendMap = new Map();

    const fillPoints = [];
    let prevDir = null;

    for (let i = 0; i < displayBars.length; i++) {
      const bar = displayBars[i];
      const time = bar.time;
      const emaVal = alignedEma[i];
      const upperVal = alignedUpper[i];
      const lowerVal = alignedLower[i];

      if (!Number.isFinite(emaVal) || !Number.isFinite(upperVal) || !Number.isFinite(lowerVal)) {
        continue;
      }

      const isBull = bar.close >= emaVal;
      const dir = isBull ? 1 : -1;
      const col = isBull ? bullColor : bearColor;

      if (showChannel) {
        fillPoints.push({
          time,
          y1: upperVal,
          y2: lowerVal,
          color: hexToRgba(col, 0.12),
        });
      }

      legendMap.set(time, {
        value: emaVal,
        upper: upperVal,
        lower: lowerVal,
        direction: dir,
      });

      if (showSignals && prevDir !== null && prevDir !== dir) {
        if (dir === 1) {
          markers.push({
            time,
            position: 'belowBar',
            color: bullColor,
            shape: 'arrowUp',
            text: 'BUY',
            size: 1,
          });
        } else {
          markers.push({
            time,
            position: 'aboveBar',
            color: bearColor,
            shape: 'arrowDown',
            text: 'SELL',
            size: 1,
          });
        }
      }
      prevDir = dir;
    }

    if (showChannel && fillPoints.length > 0) {
      fills.push({ points: fillPoints });
    }

    if (showBands || showMidLine) {
      const upperData = [];
      const emaData = [];
      const lowerData = [];

      for (let i = 0; i < displayBars.length; i++) {
        const bar = displayBars[i];
        const u = alignedUpper[i];
        const e = alignedEma[i];
        const l = alignedLower[i];
        if (Number.isFinite(e) && Number.isFinite(u) && Number.isFinite(l)) {
          upperData.push({ time: bar.time, value: u });
          emaData.push({ time: bar.time, value: e });
          lowerData.push({ time: bar.time, value: l });
        }
      }

      if (showBands && upperData.length > 0) {
        lines.push({
          id: 'ema-upper',
          color: hexToRgba(bullColor, 0.72),
          lineWidth: 1,
          lineStyle: 0,
          disableAura: true,
          data: upperData,
        });
        lines.push({
          id: 'ema-lower',
          color: hexToRgba(bearColor, 0.72),
          lineWidth: 1,
          lineStyle: 0,
          disableAura: true,
          data: lowerData,
        });
      }

      if (showMidLine && emaData.length > 0) {
        lines.push({
          id: 'ema-center',
          color: bullColor,
          lineWidth: 2,
          lineStyle: 0,
          data: emaData,
        });
      }
    }

    const lastEma = alignedEma.at(-1);
    const lastUpper = alignedUpper.at(-1);
    const lastLower = alignedLower.at(-1);
    const priceLines = [];

    const latestSummary = Number.isFinite(lastEma)
      ? {
          value: lastEma,
          upper: lastUpper,
          lower: lastLower,
          direction: displayBars.at(-1).close >= lastEma ? 1 : -1,
          text: displayBars.at(-1).close >= lastEma ? 'BULLISH' : 'BEARISH',
        }
      : null;

    return {
      lines,
      markers,
      fills,
      zones: [],
      priceLines,
      legendMap,
      latestSummary,
    };
  },
};
