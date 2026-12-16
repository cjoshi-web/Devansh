/**
 * RSI (Relative Strength Index) Indicator — Separate Oscillator Sub-Pane
 *
 * Classic Wilder RSI oscillator with optional Signal MA smoothing, customizable
 * Overbought / Oversold reference levels, and live sub-pane readout.
 */

import { ema, rma, rsi, sma, wma } from '../shared/kisMath.js';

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

function applyMa(arr, type, len) {
  switch (type) {
    case 'EMA':
      return ema(arr, len);
    case 'WMA':
      return wma(arr, len);
    case 'RMA':
      return rma(arr, len);
    case 'SMA':
    default:
      return sma(arr, len);
  }
}

export const rsiIndicator = {
  id: 'rsi',
  name: 'RSI (Relative Strength Index)',
  shortName: 'RSI',
  pane: 'separate',
  category: 'Trend & Momentum',
  description:
    'Classic Relative Strength Index momentum oscillator with optional Signal MA and Overbought / Oversold levels',
  defaultParams: {
    length: 14,
    source: 'Close',
    showMa: true,
    maType: 'SMA',
    maLength: 14,
    overbought: 70,
    oversold: 30,
    color: '#a855f7',
    maColor: '#f59e0b',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'length',
      label: 'RSI Length',
      type: 'number',
      min: 2,
      max: 100,
      step: 1,
      section: 'RSI Inputs',
      tab: 'Inputs',
    },
    {
      key: 'source',
      label: 'Source',
      type: 'select',
      options: SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
      section: 'RSI Inputs',
      tab: 'Inputs',
    },
    {
      key: 'showMa',
      label: 'Show RSI Signal MA',
      type: 'boolean',
      section: 'Signal MA',
      tab: 'Inputs',
    },
    {
      key: 'maType',
      label: 'MA Type',
      type: 'select',
      options: ['SMA', 'EMA', 'WMA', 'RMA'].map((v) => ({ value: v, label: v })),
      section: 'Signal MA',
      tab: 'Inputs',
      showWhen: { key: 'showMa', equals: true },
    },
    {
      key: 'maLength',
      label: 'MA Length',
      type: 'number',
      min: 2,
      max: 100,
      step: 1,
      section: 'Signal MA',
      tab: 'Inputs',
      showWhen: { key: 'showMa', equals: true },
    },
    {
      key: 'overbought',
      label: 'Overbought Level',
      type: 'number',
      min: 55,
      max: 95,
      step: 1,
      section: 'Zones & Levels',
      tab: 'Inputs',
    },
    {
      key: 'oversold',
      label: 'Oversold Level',
      type: 'number',
      min: 5,
      max: 45,
      step: 1,
      section: 'Zones & Levels',
      tab: 'Inputs',
    },
    {
      key: 'color',
      label: 'RSI Line Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'maColor',
      label: 'Signal MA Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'showMa', equals: true },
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

    const len = Math.max(2, Math.min(100, Math.round(Number(p.length ?? 14))));
    const showMa = p.showMa !== false;
    const maType = p.maType || 'SMA';
    const maLen = Math.max(2, Math.min(100, Math.round(Number(p.maLength ?? 14))));
    const ob = Math.max(55, Math.min(95, Number(p.overbought ?? 70)));
    const os = Math.max(5, Math.min(45, Number(p.oversold ?? 30)));
    const color = p.color || '#a855f7';
    const maColor = p.maColor || '#f59e0b';
    const lineWidth = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth ?? 2))));

    const empty = {
      headerTitle: `RSI (${len})`,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      lines: [],
      priceLines: [],
      legendMap: new Map(),
      latestSummary: null,
    };
    if (n < 3) return empty;

    const srcArr = resolveSourceArray(list, p.source || 'Close');
    const rsiArr = rsi(srcArr, len);
    const maArr = showMa ? applyMa(rsiArr, maType, maLen) : null;

    const rsiData = [];
    const maData = [];
    const legendMap = new Map();

    for (let i = 0; i < n; i++) {
      const t = list[i].time;
      const v = rsiArr[i];
      const mv = maArr ? maArr[i] : NaN;
      if (Number.isFinite(v)) {
        rsiData.push({ time: t, value: v });
        const items = [{ text: `RSI ${v.toFixed(2)}`, color }];
        if (showMa && Number.isFinite(mv)) {
          items.push({ text: `${maType}(${maLen}) ${mv.toFixed(2)}`, color: maColor });
        }
        legendMap.set(t, {
          value: v,
          ma: mv,
          direction: v >= ob ? -1 : v <= os ? 1 : v >= 50 ? 1 : -1,
          items,
        });
      }
      if (showMa && Number.isFinite(mv)) {
        maData.push({ time: t, value: mv });
      }
    }

    const lines = [];
    if (rsiData.length > 0) {
      lines.push({
        shortLabel: 'RSI',
        color,
        lineWidth,
        lineType: 0,
        lastValueVisible: true,
        data: rsiData,
      });
    }
    if (showMa && maData.length > 0) {
      lines.push({
        shortLabel: 'MA',
        color: maColor,
        lineWidth: Math.max(1, lineWidth - 1),
        lineType: 0,
        lastValueVisible: true,
        data: maData,
      });
    }

    const priceLines = [
      {
        price: ob,
        color: 'rgba(239, 68, 68, 0.55)',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: `${ob}`,
      },
      {
        price: 50,
        color: 'rgba(148, 163, 184, 0.42)',
        lineWidth: 1,
        lineStyle: 1,
        axisLabelVisible: false,
        title: '50',
      },
      {
        price: os,
        color: 'rgba(16, 185, 129, 0.55)',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: `${os}`,
      },
    ];

    let latestSummary = null;
    for (let i = n - 1; i >= 0; i--) {
      if (legendMap.has(list[i].time)) {
        latestSummary = legendMap.get(list[i].time);
        break;
      }
    }

    return {
      headerTitle: showMa ? `RSI (${len}, ${maType} ${maLen})` : `RSI (${len})`,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      lines,
      priceLines,
      legendMap,
      latestSummary,
    };
  },
};
