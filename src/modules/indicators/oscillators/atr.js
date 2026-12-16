/**
 * ATR (Average True Range) Indicator — Separate Volatility Sub-Pane
 *
 * Measures market volatility using True Range smoothed with RMA (Wilder), SMA, EMA, or WMA,
 * with an optional Signal Moving Average line.
 */

import { computeTrueRange, ema, rma, sma, wma } from '../shared/kisMath.js';

function applySmoothing(arr, method, len) {
  switch (method) {
    case 'SMA':
      return sma(arr, len);
    case 'EMA':
      return ema(arr, len);
    case 'WMA':
      return wma(arr, len);
    case 'RMA':
    default:
      return rma(arr, len);
  }
}

function getDynamicPrecision(val) {
  if (!Number.isFinite(val) || val === 0) return { precision: 2, minMove: 0.01 };
  const abs = Math.abs(val);
  if (abs >= 5) return { precision: 2, minMove: 0.01 };
  if (abs >= 0.5) return { precision: 3, minMove: 0.001 };
  if (abs >= 0.05) return { precision: 4, minMove: 0.0001 };
  return { precision: 5, minMove: 0.00001 };
}

export const atrIndicator = {
  id: 'atr',
  name: 'ATR (Average True Range)',
  shortName: 'ATR',
  pane: 'separate',
  category: 'Volatility',
  description:
    'Average True Range volatility oscillator with selectable Smoothing (RMA, SMA, EMA, WMA) and optional Signal MA',
  defaultParams: {
    length: 14,
    smoothing: 'RMA',
    showSignalMa: false,
    signalLength: 9,
    color: '#ef4444',
    signalColor: '#f59e0b',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'length',
      label: 'ATR Length',
      type: 'number',
      min: 1,
      max: 200,
      step: 1,
      section: 'ATR Inputs',
      tab: 'Inputs',
    },
    {
      key: 'smoothing',
      label: 'Smoothing',
      type: 'select',
      options: [
        { value: 'RMA', label: 'RMA (Wilder — Standard)' },
        { value: 'SMA', label: 'SMA' },
        { value: 'EMA', label: 'EMA' },
        { value: 'WMA', label: 'WMA' },
      ],
      section: 'ATR Inputs',
      tab: 'Inputs',
    },
    {
      key: 'showSignalMa',
      label: 'Show Signal MA',
      type: 'boolean',
      section: 'Signal MA (Optional)',
      tab: 'Inputs',
    },
    {
      key: 'signalLength',
      label: 'Signal MA Length',
      type: 'number',
      min: 2,
      max: 100,
      step: 1,
      section: 'Signal MA (Optional)',
      tab: 'Inputs',
      showWhen: { key: 'showSignalMa', equals: true },
    },
    {
      key: 'color',
      label: 'ATR Line Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'signalColor',
      label: 'Signal MA Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'showSignalMa', equals: true },
    },
    {
      key: 'lineWidth',
      label: 'Line Width',
      type: 'number',
      min: 1,
      max: 4,
      step: 1,
      section: 'Appearance',
      tab: 'Style',
    },
  ],

  calculate(bars, rawParams = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const list = Array.isArray(bars) ? bars : [];
    const n = list.length;

    const len = Math.max(1, Math.min(200, Math.round(Number(p.length ?? 14))));
    const smoothing = p.smoothing || 'RMA';
    const sigLen = Math.max(2, Math.min(100, Math.round(Number(p.signalLength ?? 9))));
    const showSig = Boolean(p.showSignalMa);
    const color = p.color || '#ef4444';
    const sigColor = p.signalColor || '#f59e0b';
    const lineWidth = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth ?? 2))));

    const empty = {
      headerTitle: `ATR (${len} · ${smoothing})`,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      lines: [],
      priceLines: [],
      legendMap: new Map(),
      latestSummary: null,
    };
    if (n === 0) return empty;

    const tr = computeTrueRange(list);
    const atrArr = applySmoothing(tr, smoothing, len);
    const sigArr = showSig ? ema(atrArr, sigLen) : null;

    let sampleAtr = NaN;
    for (let i = n - 1; i >= 0; i--) {
      if (Number.isFinite(atrArr[i])) {
        sampleAtr = atrArr[i];
        break;
      }
    }
    const { precision, minMove } = getDynamicPrecision(sampleAtr);
    const fmt = (v) => (Number.isFinite(v) ? v.toFixed(precision) : '—');

    const atrData = [];
    const sigData = [];
    const legendMap = new Map();

    for (let i = 0; i < n; i++) {
      const t = list[i].time;
      const v = atrArr[i];
      const sv = sigArr ? sigArr[i] : NaN;
      if (Number.isFinite(v)) {
        atrData.push({ time: t, value: v });
        const items = [{ text: `ATR ${fmt(v)}`, color }];
        if (showSig && Number.isFinite(sv)) {
          items.push({ text: `EMA(${sigLen}) ${fmt(sv)}`, color: sigColor });
        }
        legendMap.set(t, {
          value: v,
          signal: sv,
          precision,
          items,
        });
      }
      if (showSig && Number.isFinite(sv)) {
        sigData.push({ time: t, value: sv });
      }
    }

    const lines = [];
    if (atrData.length > 0) {
      lines.push({
        shortLabel: 'ATR',
        color,
        lineWidth,
        lineType: 0,
        lastValueVisible: true,
        data: atrData,
      });
    }
    if (showSig && sigData.length > 0) {
      lines.push({
        shortLabel: 'Signal',
        color: sigColor,
        lineWidth: Math.max(1, lineWidth - 1),
        lineType: 0,
        lastValueVisible: true,
        data: sigData,
      });
    }

    let latestSummary = null;
    for (let i = n - 1; i >= 0; i--) {
      if (legendMap.has(list[i].time)) {
        latestSummary = legendMap.get(list[i].time);
        break;
      }
    }

    return {
      headerTitle: `ATR (${len} · ${smoothing})`,
      priceFormat: { type: 'price', precision, minMove },
      valueFormatter: (v) => fmt(v),
      lines,
      priceLines: [],
      legendMap,
      latestSummary,
    };
  },
};
