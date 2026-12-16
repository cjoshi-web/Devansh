/**
 * EMA (Exponential Moving Average) Indicator
 *
 * Classic configurable EMA with Source, Timeframe (Chart or MTF), optional Slope Coloring,
 * and optional Secondary EMA line.
 */

import { formatTimeframeCode, getIndicatorTimeframeOptions, getStepSeconds } from '../../../core/timeframes.js';
import { ema } from '../shared/kisMath.js';

const SOURCE_OPTIONS = ['Close', 'Open', 'High', 'Low', 'HL2', 'HLC3', 'OHLC4'];

function resolveSourceArray(bars, srcStr) {
  return bars.map((b) => {
    switch (srcStr) {
      case 'Open':
        return b.open;
      case 'High':
        return b.high;
      case 'Low':
        return b.low;
      case 'HL2':
        return (b.high + b.low) / 2;
      case 'HLC3':
        return (b.high + b.low + b.close) / 3;
      case 'OHLC4':
        return (b.open + b.high + b.low + b.close) / 4;
      case 'Close':
      default:
        return b.close;
    }
  });
}

function projectMtfValuesToDisplayBars(displayBars, tfCandles, values) {
  const out = new Array(displayBars.length).fill(NaN);
  if (!tfCandles.length || !displayBars.length) return out;
  let k = 0;
  for (let i = 0; i < displayBars.length; i++) {
    const bt = displayBars[i].realTime ?? displayBars[i].time;
    while (k + 1 < tfCandles.length && (tfCandles[k + 1].realTime ?? tfCandles[k + 1].time) <= bt) {
      k++;
    }
    if ((tfCandles[k].realTime ?? tfCandles[k].time) <= bt) {
      out[i] = values[k];
    }
  }
  return out;
}

export const emaIndicator = {
  id: 'ema',
  name: 'EMA (Exponential Moving Average)',
  shortName: 'EMA',
  category: 'Trend & Momentum',
  description:
    'Classic Exponential Moving Average with configurable Length, Price Source, optional Multi-Timeframe & Secondary EMA',
  defaultParams: {
    length: 20,
    source: 'Close',
    timeframe: 'chart',
    showEma2: false,
    length2: 50,
    colorBySlope: false,
    color: '#38bdf8',
    bullColor: '#10b981',
    bearColor: '#ef4444',
    color2: '#f59e0b',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'length',
      label: 'EMA Length',
      type: 'number',
      min: 1,
      max: 500,
      step: 1,
      section: 'EMA Settings',
      tab: 'Inputs',
    },
    {
      key: 'source',
      label: 'Source',
      type: 'select',
      options: SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
      section: 'EMA Settings',
      tab: 'Inputs',
    },
    {
      key: 'timeframe',
      label: 'Timeframe',
      type: 'timeframe',
      options: getIndicatorTimeframeOptions,
      section: 'EMA Settings',
      tab: 'Inputs',
    },
    {
      key: 'showEma2',
      label: 'Add Secondary EMA',
      type: 'boolean',
      section: 'Secondary EMA (Optional)',
      tab: 'Inputs',
    },
    {
      key: 'length2',
      label: 'Secondary EMA Length',
      type: 'number',
      min: 1,
      max: 500,
      step: 1,
      section: 'Secondary EMA (Optional)',
      tab: 'Inputs',
      showWhen: { key: 'showEma2', equals: true },
    },
    {
      key: 'colorBySlope',
      label: 'Color by Slope (Rising Green / Falling Red)',
      type: 'boolean',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'color',
      label: 'EMA Line Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'colorBySlope', equals: false },
    },
    {
      key: 'bullColor',
      label: 'Rising Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'colorBySlope', equals: true },
    },
    {
      key: 'bearColor',
      label: 'Falling Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'colorBySlope', equals: true },
    },
    {
      key: 'color2',
      label: 'Secondary EMA Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'showEma2', equals: true },
    },
    {
      key: 'lineWidth',
      label: 'Line Width',
      type: 'number',
      min: 1,
      max: 5,
      step: 1,
      section: 'Appearance',
      tab: 'Style',
    },
  ],

  getRequiredTimeframes(params = {}, chartInterval = '1d') {
    const tf = params.timeframe || 'chart';
    if (!tf || tf === 'chart' || tf === chartInterval) return [];
    return [tf];
  },

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    const empty = { lines: [], markers: [], legendMap: new Map(), latestSummary: null };
    if (n === 0) return empty;

    const len1 = Math.max(1, Math.min(500, Math.round(Number(p.length ?? 20))));
    const len2 = Math.max(1, Math.min(500, Math.round(Number(p.length2 ?? 50))));
    const srcName = p.source || 'Close';
    const tf = p.timeframe || 'chart';
    const chartInterval = context.interval || '1d';
    const lineWidth = Math.max(1, Math.min(5, Math.round(Number(p.lineWidth ?? 2))));
    const color = p.color || '#38bdf8';
    const bullCol = p.bullColor || '#10b981';
    const bearCol = p.bearColor || '#ef4444';
    const color2 = p.color2 || '#f59e0b';

    let calcBars = bars;
    let isMtf = false;
    if (tf && tf !== 'chart' && tf !== chartInterval) {
      const mtfCandles = context.getCandlesForTimeframe?.(tf);
      if (Array.isArray(mtfCandles) && mtfCandles.length >= len1) {
        calcBars = mtfCandles;
        isMtf = true;
      }
    }

    const srcArr = resolveSourceArray(calcBars, srcName);
    const rawEma1 = ema(srcArr, len1);
    const ema1 = isMtf ? projectMtfValuesToDisplayBars(bars, calcBars, rawEma1) : rawEma1;

    let ema2 = null;
    if (p.showEma2) {
      const rawEma2 = ema(srcArr, len2);
      ema2 = isMtf ? projectMtfValuesToDisplayBars(bars, calcBars, rawEma2) : rawEma2;
    }

    const lines = [];
    const legendMap = new Map();

    if (p.colorBySlope) {
      let curSeg = null;
      let curDir = null;
      for (let i = 0; i < n; i++) {
        const val = ema1[i];
        if (!Number.isFinite(val)) continue;
        const prev = i > 0 ? ema1[i - 1] : val;
        const dir = val >= (Number.isFinite(prev) ? prev : val) ? 1 : -1;
        const segCol = dir === 1 ? bullCol : bearCol;
        if (curDir !== dir) {
          if (curSeg && curSeg.data.length > 0) {
            curSeg.data.push({ time: bars[i].time, value: val });
            lines.push(curSeg);
          }
          curSeg = { color: segCol, lineWidth, lineType: 0, data: [] };
          curDir = dir;
        }
        curSeg.data.push({ time: bars[i].time, value: val });
        legendMap.set(bars[i].time, {
          value: val,
          direction: dir,
          ema2: ema2 ? ema2[i] : null,
          color: segCol,
        });
      }
      if (curSeg && curSeg.data.length > 0) lines.push(curSeg);
    } else {
      const data1 = [];
      for (let i = 0; i < n; i++) {
        const val = ema1[i];
        if (!Number.isFinite(val)) continue;
        data1.push({ time: bars[i].time, value: val });
        legendMap.set(bars[i].time, {
          value: val,
          direction: bars[i].close >= val ? 1 : -1,
          ema2: ema2 ? ema2[i] : null,
          color,
        });
      }
      if (data1.length > 0) {
        lines.push({ color, lineWidth, lineType: 0, data: data1 });
      }
    }

    if (ema2) {
      const data2 = [];
      for (let i = 0; i < n; i++) {
        if (Number.isFinite(ema2[i])) {
          data2.push({ time: bars[i].time, value: ema2[i] });
        }
      }
      if (data2.length > 0) {
        lines.push({ color: color2, lineWidth, lineType: 0, data: data2 });
      }
    }

    const latestSummary = legendMap.get(bars[n - 1].time) || null;
    return {
      lines,
      markers: [],
      legendMap,
      latestSummary,
    };
  },
};
