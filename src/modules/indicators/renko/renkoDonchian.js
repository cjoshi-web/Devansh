/**
 * Renko Donchian — Shifted N-Brick High/Low Breakout Channel
 *
 * Always calculates on underlying Renko brick logic and projects cleanly onto
 * any active chart type (Renko, Candlesticks, Heikin Ashi, Smoothing, etc.).
 */

import { RENKO_BOX_DEFAULT_PARAMS } from '../shared/renkoConfig.js';
import {
  dedupeMarkersByTime,
  fmtCompactPrice,
  getRenkoSizingSchema,
  mapMarkerToDisplay,
  projectLegendMap,
  projectSeries,
  resolveRenkoSource,
} from '../shared/renkoProjection.js';

const BULL_COLOR = '#089981';
const BEAR_COLOR = '#f23645';
const MUTED_COLOR = '#64748b';

export const renkoDonchianIndicator = {
  id: 'renko_donchian',
  name: 'Renko Donchian',
  shortName: 'Renko Donchian',
  category: 'Renko & Volatility',
  description:
    'Shifted N-brick Renko High/Low breakout channel with optional midline and breakout markers. Works on any chart type.',
  defaultParams: {
    ...RENKO_BOX_DEFAULT_PARAMS,
    length: 14,
    showMidline: true,
    showMarkers: true,
    stepLine: false,
    upperColor: BULL_COLOR,
    lowerColor: BEAR_COLOR,
    midColor: MUTED_COLOR,
    lineWidth: 2,
  },
  paramSchema: [
    ...getRenkoSizingSchema(),
    {
      key: 'length',
      label: 'Channel Length (Bricks)',
      type: 'number',
      min: 3,
      max: 120,
      step: 1,
      section: 'Channel Inputs',
      tab: 'Inputs',
    },
    {
      key: 'showMidline',
      label: 'Show Midline',
      type: 'boolean',
      section: 'Display',
      tab: 'Style',
    },
    {
      key: 'showMarkers',
      label: 'Show Breakout Markers',
      type: 'boolean',
      section: 'Display',
      tab: 'Style',
    },
    {
      key: 'stepLine',
      label: 'Step Line Style',
      type: 'boolean',
      section: 'Display',
      tab: 'Style',
    },
    {
      key: 'upperColor',
      label: 'Upper Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'lowerColor',
      label: 'Lower Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'midColor',
      label: 'Midline Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
      showWhen: { key: 'showMidline', equals: true },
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

  calculate(bars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const src = resolveRenkoSource(bars, p, context);
    const rBars = src.renkoBars;
    const len = Math.max(3, Math.min(120, Math.round(Number(p.length) || 14)));
    const lineType = p.stepLine ? 1 : 0;
    const lineWidth = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth) || 2)));
    const upperCol = p.upperColor || BULL_COLOR;
    const lowerCol = p.lowerColor || BEAR_COLOR;
    const midCol = p.midColor || MUTED_COLOR;

    if (rBars.length <= len) {
      return { lines: [], markers: [], legendMap: new Map(), latestSummary: null };
    }

    const hiArr = new Array(rBars.length).fill(NaN);
    const loArr = new Array(rBars.length).fill(NaN);
    const midArr = new Array(rBars.length).fill(NaN);
    const entriesByIdx = new Array(rBars.length).fill(null);
    const rawMarkers = [];
    let trendDir = 0;

    for (let i = len; i < rBars.length; i++) {
      let hi = -Infinity;
      let lo = Infinity;
      for (let k = i - len; k < i; k++) {
        if (rBars[k].high > hi) hi = rBars[k].high;
        if (rBars[k].low < lo) lo = rBars[k].low;
      }
      const mid = (hi + lo) / 2;
      const b = rBars[i];

      hiArr[i] = hi;
      loArr[i] = lo;
      midArr[i] = mid;

      if (b.close > hi && trendDir !== 1) {
        trendDir = 1;
        if (p.showMarkers) {
          const mapped = mapMarkerToDisplay(
            { time: b.time, position: 'belowBar', color: upperCol, shape: 'arrowUp', text: '↑' },
            b,
            src
          );
          if (mapped) rawMarkers.push(mapped);
        }
      } else if (b.close < lo && trendDir !== -1) {
        trendDir = -1;
        if (p.showMarkers) {
          const mapped = mapMarkerToDisplay(
            { time: b.time, position: 'aboveBar', color: lowerCol, shape: 'arrowDown', text: '↓' },
            b,
            src
          );
          if (mapped) rawMarkers.push(mapped);
        }
      }

      entriesByIdx[i] = {
        items: [
          { text: `H ${fmtCompactPrice(hi)}`, color: upperCol },
          { text: `L ${fmtCompactPrice(lo)}`, color: lowerCol },
        ],
        direction: trendDir,
      };
    }

    const upperData = projectSeries(rBars, hiArr, src).filter((pt) => Number.isFinite(pt.value));
    const lowerData = projectSeries(rBars, loArr, src).filter((pt) => Number.isFinite(pt.value));
    const midData = p.showMidline
      ? projectSeries(rBars, midArr, src).filter((pt) => Number.isFinite(pt.value))
      : [];
    const { legendMap, latestSummary } = projectLegendMap(rBars, entriesByIdx, src);

    const lines = [
      {
        shortLabel: `High(${len})`,
        color: upperCol,
        lineWidth,
        lineStyle: 0,
        lineType,
        lastValueVisible: false,
        disableAura: true,
        data: upperData,
      },
      {
        shortLabel: `Low(${len})`,
        color: lowerCol,
        lineWidth,
        lineStyle: 0,
        lineType,
        lastValueVisible: false,
        disableAura: true,
        data: lowerData,
      },
    ];
    if (p.showMidline && midData.length > 0) {
      lines.push({
        shortLabel: 'Mid',
        color: midCol,
        lineWidth: 1,
        lineStyle: 2,
        lineType,
        lastValueVisible: false,
        disableAura: true,
        data: midData,
      });
    }

    return {
      lines,
      markers: dedupeMarkersByTime(rawMarkers),
      legendMap,
      latestSummary,
    };
  },
};
