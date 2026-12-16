/**
 * 9 & 15 EMA Cloud Indicator
 *
 * Computes 9 and 15 MAs with customizable MA type (VIDYA, KAMA, EMA, SMA, etc.) and translucent cloud fill.
 */

import { MA_TYPE_OPTIONS, computeHeikinAshiArrays, kernelRegression } from '../shared/kisMath.js';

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

export const ema9_15CloudIndicator = {
  id: 'ema_9_15_cloud',
  name: '9 & 15 EMA Cloud',
  shortName: '9 & 15 Cloud',
  category: 'Trend & Momentum',
  description: 'Translucent cloud fill between 9 and 15 MAs with customizable MA types (VIDYA, KAMA, EMA, etc.) and crossover signals',
  defaultParams: {
    fastLength: 9,
    fastMaType: 'EMA',
    slowLength: 15,
    slowMaType: 'EMA',
    bullColor: '#2dd4bf',
    bearColor: '#fb7185',
    showCloud: true,
    showLines: false,
    showSignals: false,
  },
  paramSchema: [
    { key: 'fastLength', label: 'Fast Length', type: 'number', min: 1, max: 100, step: 1, tab: 'Inputs' },
    {
      key: 'fastMaType',
      label: 'Fast MA Type',
      type: 'select',
      tab: 'Inputs',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'slowLength', label: 'Slow Length', type: 'number', min: 2, max: 200, step: 1, tab: 'Inputs' },
    {
      key: 'slowMaType',
      label: 'Slow MA Type',
      type: 'select',
      tab: 'Inputs',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'showCloud', label: 'Show Cloud Fill', type: 'boolean', tab: 'Style' },
    { key: 'showLines', label: 'Show EMA Lines', type: 'boolean', tab: 'Style' },
    { key: 'showSignals', label: 'Show Crossover Signals', type: 'boolean', tab: 'Style' },
    { key: 'bullColor', label: 'Bullish Color', type: 'color', tab: 'Style' },
    { key: 'bearColor', label: 'Bearish Color', type: 'color', tab: 'Style' },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const fastLen = Math.max(1, Math.floor(Number(params.fastLength ?? 9)));
    const fastMa = params.fastMaType || 'EMA';
    const slowLen = Math.max(2, Math.floor(Number(params.slowLength ?? 15)));
    const slowMa = params.slowMaType || 'EMA';
    const showCloud = params.showCloud !== false;
    const showLines = Boolean(params.showLines);
    const showSignals = Boolean(params.showSignals);
    const bullColor = params.bullColor || '#2dd4bf';
    const bearColor = params.bearColor || '#fb7185';

    const closes = displayBars.map((b) => b.close);
    const volumes = displayBars.map((b) => b.volume || 0);
    const isHaType = (t) =>
      t === 'Heikin Ashi' || t === 'Linear Regression Heikin Ashi' || t === 'Smoothed Heikin Ashi';
    const haClose =
      isHaType(fastMa) || isHaType(slowMa) ? computeHeikinAshiArrays(displayBars).haClose : null;

    const fastEma = kernelRegression(fastLen, fastMa, closes, volumes, haClose);
    const slowEma = kernelRegression(slowLen, slowMa, closes, volumes, haClose);

    const lines = [];
    const fills = [];
    const markers = [];
    const legendMap = new Map();
    const cloudPoints = [];

    const fastData = [];
    const slowData = [];

    for (let i = 0; i < displayBars.length; i++) {
      const bar = displayBars[i];
      const f = fastEma[i];
      const s = slowEma[i];
      if (!Number.isFinite(f) || !Number.isFinite(s)) continue;

      fastData.push({ time: bar.time, value: f });
      slowData.push({ time: bar.time, value: s });

      const isBull = f >= s;
      const col = isBull ? bullColor : bearColor;

      if (showCloud) {
        cloudPoints.push({
          time: bar.time,
          y1: f,
          y2: s,
          color: hexToRgba(col, 0.18),
        });
      }

      legendMap.set(bar.time, {
        fast: f,
        slow: s,
        direction: isBull ? 1 : -1,
      });

      if (showSignals && i > 0) {
        const prevF = fastEma[i - 1];
        const prevS = slowEma[i - 1];
        if (Number.isFinite(prevF) && Number.isFinite(prevS)) {
          if (prevF <= prevS && f > s) {
            markers.push({
              time: bar.time,
              position: 'belowBar',
              color: bullColor,
              shape: 'arrowUp',
              text: 'BUY',
              size: 1,
            });
          } else if (prevF >= prevS && f < s) {
            markers.push({
              time: bar.time,
              position: 'aboveBar',
              color: bearColor,
              shape: 'arrowDown',
              text: 'SELL',
              size: 1,
            });
          }
        }
      }
    }

    if (showCloud && cloudPoints.length > 0) {
      fills.push({ points: cloudPoints });
    }

    if (showLines && fastData.length > 0) {
      lines.push({
        id: 'ema-9',
        color: bullColor,
        lineWidth: 1.5,
        data: fastData,
      });
      lines.push({
        id: 'ema-15',
        color: bearColor,
        lineWidth: 1.5,
        data: slowData,
      });
    }

    const lastFast = fastEma.at(-1);
    const lastSlow = slowEma.at(-1);
    const priceLines = [];

    const latestSummary = Number.isFinite(lastFast)
      ? {
          fast: lastFast,
          slow: lastSlow,
          text: lastFast >= lastSlow ? 'BULLISH' : 'BEARISH',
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
