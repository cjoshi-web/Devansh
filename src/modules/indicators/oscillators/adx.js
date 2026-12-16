/**
 * ADX (Average Directional Index) Indicator — Separate Oscillator Sub-Pane
 *
 * Computes Wilder's +DI, -DI, and ADX with configurable DI Length, ADX Smoothing,
 * toggleable +DI/-DI lines, and Trend Threshold reference level.
 */

import { computeTrueRange, rma } from '../shared/kisMath.js';

export const adxIndicator = {
  id: 'adx',
  name: 'ADX (Average Directional Index)',
  shortName: 'ADX',
  pane: 'separate',
  category: 'Trend & Momentum',
  description:
    'Measures trend strength (ADX) alongside directional momentum lines (+DI and -DI) in a synchronized sub-pane',
  defaultParams: {
    diLength: 14,
    adxSmoothing: 14,
    showDI: true,
    threshold: 25,
    adxColor: '#f59e0b',
    plusDiColor: '#10b981',
    minusDiColor: '#ef4444',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'diLength',
      label: 'DI Length',
      type: 'number',
      min: 2,
      max: 100,
      step: 1,
      section: 'ADX Inputs',
      tab: 'Inputs',
    },
    {
      key: 'adxSmoothing',
      label: 'ADX Smoothing',
      type: 'number',
      min: 2,
      max: 100,
      step: 1,
      section: 'ADX Inputs',
      tab: 'Inputs',
    },
    {
      key: 'showDI',
      label: 'Show +DI and -DI Lines',
      type: 'boolean',
      section: 'ADX Inputs',
      tab: 'Inputs',
    },
    {
      key: 'threshold',
      label: 'Trend Threshold Line',
      type: 'number',
      min: 5,
      max: 60,
      step: 1,
      section: 'Reference Levels',
      tab: 'Inputs',
    },
    {
      key: 'adxColor',
      label: 'ADX Line Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'plusDiColor',
      label: '+DI Line Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'showDI', equals: true },
    },
    {
      key: 'minusDiColor',
      label: '-DI Line Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'showDI', equals: true },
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

    const empty = {
      headerTitle: `ADX (${p.diLength ?? 14}, ${p.adxSmoothing ?? 14})`,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      lines: [],
      priceLines: [],
      legendMap: new Map(),
      latestSummary: null,
    };
    if (n < 3) return empty;

    const diLen = Math.max(2, Math.min(100, Math.round(Number(p.diLength ?? 14))));
    const adxLen = Math.max(2, Math.min(100, Math.round(Number(p.adxSmoothing ?? 14))));
    const threshold = Math.max(5, Math.min(60, Number(p.threshold ?? 25)));
    const showDI = p.showDI !== false;
    const adxColor = p.adxColor || '#f59e0b';
    const plusColor = p.plusDiColor || '#10b981';
    const minusColor = p.minusDiColor || '#ef4444';
    const lineWidth = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth ?? 2))));

    const tr = computeTrueRange(list);
    const plusDm = new Array(n).fill(0);
    const minusDm = new Array(n).fill(0);

    for (let i = 1; i < n; i++) {
      const upMove = list[i].high - list[i - 1].high;
      const downMove = list[i - 1].low - list[i].low;
      plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
      minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
    }

    const atrRma = rma(tr, diLen);
    const smoothPlus = rma(plusDm, diLen);
    const smoothMinus = rma(minusDm, diLen);

    const plusDi = new Array(n).fill(NaN);
    const minusDi = new Array(n).fill(NaN);
    const dx = new Array(n).fill(NaN);

    for (let i = 0; i < n; i++) {
      const a = atrRma[i];
      if (!Number.isFinite(a) || a <= 0) continue;
      const pdi = (100 * smoothPlus[i]) / a;
      const mdi = (100 * smoothMinus[i]) / a;
      plusDi[i] = pdi;
      minusDi[i] = mdi;
      const denom = pdi + mdi;
      dx[i] = denom > 0 ? (100 * Math.abs(pdi - mdi)) / denom : 0;
    }

    const adxArr = rma(dx, adxLen);

    const adxData = [];
    const plusData = [];
    const minusData = [];
    const legendMap = new Map();

    for (let i = 0; i < n; i++) {
      const t = list[i].time;
      const a = adxArr[i];
      const pdi = plusDi[i];
      const mdi = minusDi[i];

      if (Number.isFinite(a)) adxData.push({ time: t, value: a });
      if (showDI && Number.isFinite(pdi)) plusData.push({ time: t, value: pdi });
      if (showDI && Number.isFinite(mdi)) minusData.push({ time: t, value: mdi });

      if (Number.isFinite(a) || Number.isFinite(pdi)) {
        const items = [];
        if (Number.isFinite(a)) {
          items.push({ text: `ADX ${a.toFixed(2)}`, color: adxColor });
        }
        if (showDI && Number.isFinite(pdi)) {
          items.push({ text: `+DI ${pdi.toFixed(1)}`, color: plusColor });
        }
        if (showDI && Number.isFinite(mdi)) {
          items.push({ text: `-DI ${mdi.toFixed(1)}`, color: minusColor });
        }
        legendMap.set(t, {
          value: Number.isFinite(a) ? a : pdi,
          adx: a,
          plusDi: pdi,
          minusDi: mdi,
          direction: Number.isFinite(pdi) && Number.isFinite(mdi) ? (pdi >= mdi ? 1 : -1) : 0,
          items,
        });
      }
    }

    const lines = [];
    if (adxData.length > 0) {
      lines.push({
        shortLabel: 'ADX',
        color: adxColor,
        lineWidth,
        lineType: 0,
        lastValueVisible: true,
        data: adxData,
      });
    }
    if (showDI && plusData.length > 0) {
      lines.push({
        shortLabel: '+DI',
        color: plusColor,
        lineWidth: Math.max(1, lineWidth - 1),
        lineType: 0,
        lastValueVisible: true,
        data: plusData,
      });
    }
    if (showDI && minusData.length > 0) {
      lines.push({
        shortLabel: '-DI',
        color: minusColor,
        lineWidth: Math.max(1, lineWidth - 1),
        lineType: 0,
        lastValueVisible: true,
        data: minusData,
      });
    }

    const priceLines = [
      {
        price: threshold,
        color: 'rgba(148, 163, 184, 0.5)',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: `${threshold}`,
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
      headerTitle: `ADX (${diLen}, ${adxLen})`,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      lines,
      priceLines,
      legendMap,
      latestSummary,
    };
  },
};
