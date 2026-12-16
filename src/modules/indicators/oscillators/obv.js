/**
 * OBV (On-Balance Volume) Indicator — Separate Volume Momentum Sub-Pane
 *
 * Cumulative buying/selling volume flow with optional Moving Average signal line
 * and compact K/M/B number formatting.
 */

import { ema, rma, sma, wma } from '../shared/kisMath.js';

function applyMa(arr, type, len) {
  switch (type) {
    case 'SMA':
      return sma(arr, len);
    case 'WMA':
      return wma(arr, len);
    case 'RMA':
      return rma(arr, len);
    case 'EMA':
    default:
      return ema(arr, len);
  }
}

export function formatCompactObv(v) {
  if (!Number.isFinite(v)) return '—';
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${Math.round(abs)}`;
}

export const obvIndicator = {
  id: 'obv',
  name: 'OBV (On-Balance Volume)',
  shortName: 'OBV',
  pane: 'separate',
  category: 'Volume & Order Flow',
  description:
    'Cumulative On-Balance Volume flow tracker in a dedicated sub-pane with optional Signal MA',
  defaultParams: {
    showSignalMa: true,
    maType: 'EMA',
    maLength: 20,
    color: '#06b6d4',
    maColor: '#f59e0b',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'showSignalMa',
      label: 'Show Signal MA',
      type: 'boolean',
      section: 'Signal MA',
      tab: 'Inputs',
    },
    {
      key: 'maType',
      label: 'MA Type',
      type: 'select',
      options: ['EMA', 'SMA', 'WMA', 'RMA'].map((v) => ({ value: v, label: v })),
      section: 'Signal MA',
      tab: 'Inputs',
      showWhen: { key: 'showSignalMa', equals: true },
    },
    {
      key: 'maLength',
      label: 'MA Length',
      type: 'number',
      min: 2,
      max: 200,
      step: 1,
      section: 'Signal MA',
      tab: 'Inputs',
      showWhen: { key: 'showSignalMa', equals: true },
    },
    {
      key: 'color',
      label: 'OBV Line Color',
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

    const showMa = p.showSignalMa !== false;
    const maType = p.maType || 'EMA';
    const maLen = Math.max(2, Math.min(200, Math.round(Number(p.maLength ?? 20))));
    const color = p.color || '#06b6d4';
    const maColor = p.maColor || '#f59e0b';
    const lineWidth = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth ?? 2))));

    const empty = {
      headerTitle: 'OBV',
      priceFormat: { type: 'volume' },
      valueFormatter: formatCompactObv,
      lines: [],
      priceLines: [],
      legendMap: new Map(),
      latestSummary: null,
    };
    if (n === 0) return empty;

    const hasRealVol = list.some((b) => Number.isFinite(b.volume) && b.volume > 0);
    const obvArr = new Array(n);
    let cum = 0;
    for (let i = 0; i < n; i++) {
      const b = list[i];
      const vol = hasRealVol
        ? (Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 0)
        : Math.max(100, Math.round((Math.abs(b.high - b.low) + Math.abs(b.close - b.open) * 1.5) * 100));
      if (i === 0) {
        cum = b.close >= b.open ? vol : -vol;
      } else {
        const prevC = list[i - 1].close;
        if (b.close > prevC) cum += vol;
        else if (b.close < prevC) cum -= vol;
      }
      obvArr[i] = cum;
    }

    const maArr = showMa ? applyMa(obvArr, maType, maLen) : null;

    const obvData = [];
    const maData = [];
    const legendMap = new Map();

    for (let i = 0; i < n; i++) {
      const t = list[i].time;
      const v = obvArr[i];
      const mv = maArr ? maArr[i] : NaN;
      obvData.push({ time: t, value: v });
      if (showMa && Number.isFinite(mv)) {
        maData.push({ time: t, value: mv });
      }
      const items = [{ text: `OBV ${formatCompactObv(v)}`, color }];
      if (showMa && Number.isFinite(mv)) {
        items.push({ text: `${maType}(${maLen}) ${formatCompactObv(mv)}`, color: maColor });
      }
      legendMap.set(t, {
        value: v,
        ma: mv,
        direction: i > 0 ? (v >= obvArr[i - 1] ? 1 : -1) : 0,
        items,
      });
    }

    const lines = [
      {
        shortLabel: 'OBV',
        color,
        lineWidth,
        lineType: 0,
        lastValueVisible: true,
        data: obvData,
      },
    ];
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

    const latestSummary = legendMap.get(list[n - 1].time) || null;
    return {
      headerTitle: showMa ? `OBV (${maType} ${maLen})` : 'OBV',
      priceFormat: { type: 'volume' },
      valueFormatter: formatCompactObv,
      lines,
      priceLines: [],
      legendMap,
      latestSummary,
    };
  },
};
