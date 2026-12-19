/**
 * Shared Renko-Logic Resolution & Cross-Chart Projection Helpers
 *
 * Allows Renko-native indicators to ALWAYS calculate on true underlying Renko
 * bricks and project lines, markers, zones, and legend values onto ANY active
 * chart type (Renko, Candlesticks, Heikin Ashi, Smoothing, Bars, Line, etc.).
 */

import { buildRenko } from '../../chart/chartTypes.js';
import {
  createRenkoSizingSchema,
  extractRenkoOpts,
  projectRenkoPointsToBars,
} from './renkoConfig.js';

export function getRenkoSizingSchema() {
  return createRenkoSizingSchema().map((f) => ({
    ...f,
    section: f.section || 'Renko Logic Source',
  }));
}

export function getRealTime(bar) {
  return Number.isFinite(bar?.realTime) ? bar.realTime : bar?.time;
}

export function getBrickDir(bar, prevClose = null) {
  if (!bar) return 1;
  if (bar.close > bar.open) return 1;
  if (bar.close < bar.open) return -1;
  if (Number.isFinite(prevClose)) {
    if (bar.close > prevClose) return 1;
    if (bar.close < prevClose) return -1;
  }
  return 1;
}

export function inferBoxSize(bars, explicitBoxSize = null) {
  const ctxBox = Number(explicitBoxSize);
  if (Number.isFinite(ctxBox) && ctxBox > 0) return ctxBox;
  const diffs = [];
  const start = Math.max(0, bars.length - 60);
  for (let i = start; i < bars.length; i++) {
    const d = Math.abs(bars[i].close - bars[i].open);
    if (Number.isFinite(d) && d > 0) diffs.push(d);
  }
  if (diffs.length === 0) return 1;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)] || 1;
}

export function resolveRenkoSource(displayBars, params = {}, context = {}) {
  const disp = Array.isArray(displayBars) ? displayBars : [];
  const renkoOpts = extractRenkoOpts(params);
  let result = null;

  if (typeof context?.buildRenkoForIndicator === 'function') {
    try {
      result = context.buildRenkoForIndicator('chart', renkoOpts);
    } catch {
      result = null;
    }
  }

  let rBars = Array.isArray(result?.bars) ? result.bars : [];
  let boxSize = Number(result?.boxSize);

  if (
    rBars.length === 0 &&
    Array.isArray(context?.renkoBars) &&
    context.renkoBars.length > 0 &&
    renkoOpts.boxMode === 'chart'
  ) {
    rBars = context.renkoBars;
    boxSize = Number(context?.renkoConfig?.boxSize);
  }

  if (rBars.length === 0 && Array.isArray(context?.rawCandles) && context.rawCandles.length > 1) {
    try {
      const built = buildRenko(context.rawCandles, {
        boxMode: renkoOpts.boxMode === 'chart' ? 'atr' : renkoOpts.boxMode,
        atrLength: renkoOpts.atrLength || 5,
        fixedBoxSize: renkoOpts.fixedBoxSize || 50,
        pctValue: renkoOpts.pctValue || 0.25,
        autoPreset: renkoOpts.autoPreset || 'intraday',
        autoBricksPerDay: renkoOpts.autoBricksPerDay || 14,
        devendraDivisor: renkoOpts.devendraDivisor || 12,
      });
      if (Array.isArray(built?.bars) && built.bars.length > 0) {
        rBars = built.bars;
        boxSize = Number(built.boxSize);
      }
    } catch {
      // Ignore
    }
  }

  if (rBars.length === 0) {
    rBars = disp;
    boxSize = Number(context?.renkoConfig?.boxSize);
  }

  const isExactDisplayRenko =
    disp.length > 0 &&
    rBars.length === disp.length &&
    disp[0]?.time === rBars[0]?.time &&
    disp[disp.length - 1]?.time === rBars[rBars.length - 1]?.time &&
    disp[0]?.close === rBars[0]?.close &&
    disp[disp.length - 1]?.close === rBars[rBars.length - 1]?.close;

  return {
    renkoBars: rBars,
    displayBars: disp,
    boxSize: inferBoxSize(rBars, boxSize),
    isExactDisplayRenko,
    chartType: context?.chartType || 'renko',
  };
}

export function mapRealTimeToDisplayBar(targetRealTime, displayBars) {
  if (!Array.isArray(displayBars) || displayBars.length === 0) return null;
  let lo = 0;
  let hi = displayBars.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = getRealTime(displayBars[mid]);
    if (t <= targetRealTime) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return displayBars[ans];
}

export function projectSeries(renkoBars, values, src, extraFn = null) {
  const { displayBars, isExactDisplayRenko } = src;
  if (isExactDisplayRenko) {
    return renkoBars.map((b, i) => {
      const base = { time: b.time, value: values[i] };
      return extraFn ? extraFn(base, i, b) : base;
    });
  }
  const sourcePoints = renkoBars.map((b, i) => {
    const base = { time: b.time, realTime: getRealTime(b), value: values[i], _idx: i };
    return extraFn ? extraFn(base, i, b) : base;
  });
  return projectRenkoPointsToBars(sourcePoints, displayBars, (pt, bar) => ({
    ...pt,
    time: bar.time,
  }));
}

export function projectLegendMap(renkoBars, entriesByIdx, src) {
  const { displayBars, isExactDisplayRenko } = src;
  const legendMap = new Map();
  let latestSummary = null;

  if (isExactDisplayRenko) {
    for (let i = 0; i < renkoBars.length; i++) {
      const entry = entriesByIdx[i];
      if (!entry) continue;
      legendMap.set(renkoBars[i].time, entry);
      latestSummary = entry;
    }
    return { legendMap, latestSummary };
  }

  const srcPts = [];
  for (let i = 0; i < renkoBars.length; i++) {
    if (!entriesByIdx[i]) continue;
    srcPts.push({
      time: renkoBars[i].time,
      realTime: getRealTime(renkoBars[i]),
      entry: entriesByIdx[i],
    });
  }
  const projected = projectRenkoPointsToBars(srcPts, displayBars, (pt, bar) => ({
    time: bar.time,
    entry: pt.entry,
  }));
  for (const pt of projected) {
    legendMap.set(pt.time, pt.entry);
    latestSummary = pt.entry;
  }
  return { legendMap, latestSummary };
}

export function mapMarkerToDisplay(marker, renkoBar, src) {
  if (src.isExactDisplayRenko) return marker;
  const mappedBar = mapRealTimeToDisplayBar(getRealTime(renkoBar), src.displayBars);
  if (!mappedBar) return null;
  return { ...marker, time: mappedBar.time };
}

export function dedupeMarkersByTime(markers) {
  const byTime = new Map();
  for (const m of markers) {
    if (!m || m.time == null) continue;
    byTime.set(m.time, m);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

export function hexToRgba(hex, alpha = 0.14) {
  const raw = String(hex || '#2962ff').trim();
  if (raw.startsWith('rgba(') || raw.startsWith('rgb(')) return raw;
  const clean = raw.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(41, 98, 255, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

export function fmtCompactPrice(val) {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toFixed(1);
  if (abs >= 10) return val.toFixed(2);
  if (abs >= 1) return val.toFixed(3);
  return val.toFixed(4);
}

export function splitTrendLineData(
  bars,
  values,
  dirs,
  bullColor,
  bearColor,
  labelBase,
  lineWidth,
  lineStyle,
  lineType = 0
) {
  const bullData = [];
  const bearData = [];
  for (let i = 0; i < bars.length; i++) {
    const t = bars[i].time;
    const v = values[i];
    const d = dirs[i];
    if (!Number.isFinite(v) || t == null) {
      bullData.push({ time: t, value: NaN });
      bearData.push({ time: t, value: NaN });
      continue;
    }
    const prevDir = i > 0 ? dirs[i - 1] : d;
    if (d >= 0) {
      bullData.push({ time: t, value: v });
      if (prevDir < 0) bearData.push({ time: t, value: v });
      else bearData.push({ time: t, value: NaN });
    } else {
      bearData.push({ time: t, value: v });
      if (prevDir >= 0) bullData.push({ time: t, value: v });
      else bullData.push({ time: t, value: NaN });
    }
  }
  return [
    {
      shortLabel: `${labelBase} ↑`,
      color: bullColor,
      lineWidth,
      lineStyle,
      lineType,
      lastValueVisible: false,
      disableAura: false,
      data: bullData,
    },
    {
      shortLabel: `${labelBase} ↓`,
      color: bearColor,
      lineWidth,
      lineStyle,
      lineType,
      lastValueVisible: false,
      disableAura: false,
      data: bearData,
    },
  ];
}
