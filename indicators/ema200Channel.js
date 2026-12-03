/**
 * 2M 200 EMA ATR Trend Channel Indicator
 *
 * Strictly calculates 200 EMA and 14 ATR channel bands on a fixed 2-minute (2m) timeframe
 * (configurable), and projects the channel upper band, center 200 EMA, lower band, and
 * translucent fill onto any chart timeframe and chart type. Crossover signals are off by default.
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';

function computeTrueRange(candles) {
  const tr = new Array(candles.length).fill(0);
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = i > 0 ? candles[i - 1].close : c.high;
    tr[i] = Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  }
  return tr;
}

function rma(arr, length) {
  const alpha = 1 / Math.max(1, length);
  const res = new Array(arr.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    if (i < length) {
      sum += arr[i];
      if (i === length - 1) {
        res[i] = sum / length;
      }
    } else {
      res[i] = alpha * arr[i] + (1 - alpha) * res[i - 1];
    }
  }
  return res;
}

function computeEMA(arr, length) {
  const k = 2 / (length + 1);
  const res = new Array(arr.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    if (i < length) {
      sum += arr[i];
      if (i === length - 1) {
        res[i] = sum / length;
      }
    } else {
      res[i] = arr[i] * k + res[i - 1] * (1 - k);
    }
  }
  return res;
}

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
  name: '2m 200 EMA Channel',
  shortName: '2m 200 EMA',
  category: 'Trend & Momentum',
  description: '200 EMA with ATR volatility offset band calculated on a fixed 2-minute timeframe (configurable)',
  defaultParams: {
    timeframe: '2m',
    emaLength: 200,
    atrLength: 14,
    multiplier: 0.75,
    showChannel: true,
    showSignals: false, // Off by default as requested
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
      label: 'EMA Length',
      type: 'number',
      min: 10,
      max: 500,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'atrLength',
      label: 'ATR Length',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'multiplier',
      label: 'ATR Multiplier (Band Offset)',
      type: 'number',
      min: 0.1,
      max: 5.0,
      step: 0.05,
      tab: 'Inputs',
    },
    {
      key: 'showChannel',
      label: 'Show Channel Bands & Fill',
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
    const atrLen = Math.max(1, Math.floor(Number(params.atrLength ?? 14)));
    const mult = Math.max(0.05, Number(params.multiplier ?? 0.75));
    const showChannel = params.showChannel !== false;
    const showSignals = Boolean(params.showSignals); // default false
    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';

    const sourceCandles =
      typeof context.getCandlesForTimeframe === 'function' && tf !== 'chart'
        ? context.getCandlesForTimeframe(tf)
        : context.rawCandles || displayBars;

    if (!Array.isArray(sourceCandles) || sourceCandles.length === 0) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const closes = sourceCandles.map((c) => c.close);
    const rawEma = computeEMA(closes, emaLen);
    const tr = computeTrueRange(sourceCandles);
    const rawAtr = rma(tr, atrLen);

    const rawUpper = new Array(sourceCandles.length);
    const rawLower = new Array(sourceCandles.length);
    for (let i = 0; i < sourceCandles.length; i++) {
      const e = rawEma[i];
      const a = rawAtr[i];
      if (Number.isFinite(e) && Number.isFinite(a)) {
        rawUpper[i] = e + a * mult;
        rawLower[i] = e - a * mult;
      } else {
        rawUpper[i] = NaN;
        rawLower[i] = NaN;
      }
    }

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

      // Add Upper, Center EMA, and Lower lines
      const upperData = [];
      const emaData = [];
      const lowerData = [];

      for (let i = 0; i < displayBars.length; i++) {
        const bar = displayBars[i];
        const u = alignedUpper[i];
        const e = alignedEma[i];
        const l = alignedLower[i];
        if (Number.isFinite(e)) {
          upperData.push({ time: bar.time, value: u });
          emaData.push({ time: bar.time, value: e });
          lowerData.push({ time: bar.time, value: l });
        }
      }

      if (upperData.length > 0) {
        lines.push({
          id: 'ema-upper',
          color: hexToRgba(bullColor, 0.6),
          lineWidth: 1,
          lineStyle: 2, // Dashed
          data: upperData,
        });
        lines.push({
          id: 'ema-center',
          color: bullColor,
          lineWidth: 2,
          lineStyle: 0,
          data: emaData,
        });
        lines.push({
          id: 'ema-lower',
          color: hexToRgba(bearColor, 0.6),
          lineWidth: 1,
          lineStyle: 2, // Dashed
          data: lowerData,
        });
      }
    }

    const lastEma = alignedEma.at(-1);
    const lastUpper = alignedUpper.at(-1);
    const lastLower = alignedLower.at(-1);
    const priceLines = [];
    if (Number.isFinite(lastEma) && showChannel) {
      priceLines.push({
        price: lastEma,
        color: bullColor,
        lineWidth: 2,
        lineStyle: 1,
        axisLabelVisible: true,
        title: `200 EMA (${tf})`,
      });
    }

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
