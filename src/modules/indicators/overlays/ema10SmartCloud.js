/**
 * 10 EMA + Smart EMA Cloud Indicator
 *
 * Computes Fast MA and Smart/Slow MA with customizable MA type (VIDYA, KAMA, EMA, SMA, etc.),
 * translucent cloud fill, and crossover BUY/SELL signal markers.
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

export const ema10SmartCloudIndicator = {
  id: 'ema_10_smart_cloud',
  name: '10 EMA + Smart EMA Cloud',
  shortName: '10 & Smart Cloud',
  category: 'Trend & Momentum',
  description: 'Translucent cloud fill between Fast MA and Smart/Slow MA with customizable MA types and crossover signals',
  defaultParams: {
    fastLength: 10,
    fastMaType: 'EMA',
    enableSmartSlow: true,
    slowNormalLength: 50,
    slowMaType: 'EMA',
    showCloud: true,
    showLines: false,
    showSignals: false,
    bullColor: '#059669',
    bearColor: '#e11d48',
  },
  paramSchema: [
    { key: 'fastLength', label: 'Fast Length', type: 'number', min: 1, max: 200, step: 1, tab: 'Inputs' },
    {
      key: 'fastMaType',
      label: 'Fast MA Type',
      type: 'select',
      tab: 'Inputs',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'enableSmartSlow', label: 'Enable Smart Mode for Slow MA', type: 'boolean', tab: 'Inputs' },
    { key: 'slowNormalLength', label: 'Slow Normal Length', type: 'number', min: 5, max: 500, step: 1, tab: 'Inputs' },
    {
      key: 'slowMaType',
      label: 'Slow MA Type',
      type: 'select',
      tab: 'Inputs',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'showCloud', label: 'Show Translucent Cloud Fill', type: 'boolean', tab: 'Style' },
    { key: 'showLines', label: 'Show EMA Lines', type: 'boolean', tab: 'Style' },
    { key: 'showSignals', label: 'Show Crossover Signals', type: 'boolean', tab: 'Style' },
    { key: 'bullColor', label: 'Bullish Cloud Color', type: 'color', tab: 'Style' },
    { key: 'bearColor', label: 'Bearish Cloud Color', type: 'color', tab: 'Style' },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const fastLen = Math.max(1, Math.floor(Number(params.fastLength ?? 10)));
    const fastMa = params.fastMaType || 'EMA';
    const enableSmart = params.enableSmartSlow !== false;
    const slowNorm = Math.max(2, Math.floor(Number(params.slowNormalLength ?? 50)));
    const slowMa = params.slowMaType || 'EMA';
    const showCloud = params.showCloud !== false;
    const showLines = Boolean(params.showLines);
    const showSignals = Boolean(params.showSignals);
    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';

    const closes = displayBars.map((b) => b.close);
    const volumes = displayBars.map((b) => b.volume || 0);
    const isHaType = (t) =>
      t === 'Heikin Ashi' || t === 'Linear Regression Heikin Ashi' || t === 'Smoothed Heikin Ashi';
    const haClose =
      isHaType(fastMa) || isHaType(slowMa) ? computeHeikinAshiArrays(displayBars).haClose : null;

    const fastEma = kernelRegression(fastLen, fastMa, closes, volumes, haClose);

    const parseIntervalMins = (iv) => {
      if (!iv || iv === 'chart') return null;
      const m = /^(\d+)(m|h|d|wk|mo)$/i.exec(String(iv).trim());
      if (!m) return null;
      const count = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (unit === 'm') return count;
      if (unit === 'h') return count * 60;
      if (unit === 'd') return count * 1440;
      if (unit === 'wk') return count * 10080;
      if (unit === 'mo') return count * 43200;
      return null;
    };
    const intervalMins =
      parseIntervalMins(context.interval) ??
      (displayBars.length >= 2
        ? Math.max(
            1,
            Math.round(
              Math.abs(
                (displayBars[displayBars.length - 1].realTime ?? displayBars[displayBars.length - 1].time) -
                  (displayBars[displayBars.length - 2].realTime ?? displayBars[displayBars.length - 2].time)
              ) / 60
            )
          )
        : 5);

    let slowLen = slowNorm;
    if (enableSmart && intervalMins <= 30) {
      slowLen = Math.max(2, Math.round(150 / Math.max(1, intervalMins)));
    }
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
          color: hexToRgba(col, 0.16),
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
        id: 'ema-fast-10',
        color: bullColor,
        lineWidth: 2,
        data: fastData,
      });
      lines.push({
        id: 'ema-slow-smart',
        color: bearColor,
        lineWidth: 2,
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
