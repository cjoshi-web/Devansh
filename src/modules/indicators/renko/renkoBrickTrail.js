/**
 * Renko Brick Trail — Fixed-Brick Trailing Stop
 *
 * Always calculates on underlying Renko brick logic and projects cleanly onto
 * any active chart type (Renko, Candlesticks, Heikin Ashi, Smoothing, etc.).
 */

import { RENKO_BOX_DEFAULT_PARAMS } from '../shared/renkoConfig.js';
import {
  dedupeMarkersByTime,
  fmtCompactPrice,
  getBrickDir,
  getRenkoSizingSchema,
  mapMarkerToDisplay,
  projectLegendMap,
  projectSeries,
  resolveRenkoSource,
  splitTrendLineData,
} from '../shared/renkoProjection.js';

const BULL_COLOR = '#089981';
const BEAR_COLOR = '#f23645';
const MUTED_COLOR = '#64748b';

export const renkoBrickTrailIndicator = {
  id: 'renko_brick_trail',
  name: 'Renko Brick Trail',
  shortName: 'Renko Brick Trail',
  category: 'Renko & Volatility',
  description:
    'Trailing stop locked to a fixed multiple of Renko brick size. Works on any chart type using background Renko logic.',
  defaultParams: {
    ...RENKO_BOX_DEFAULT_PARAMS,
    trailBricks: 2.5,
    showFlipMarkers: true,
    stepLine: true,
    bullColor: BULL_COLOR,
    bearColor: BEAR_COLOR,
    lineWidth: 2,
  },
  paramSchema: [
    ...getRenkoSizingSchema(),
    {
      key: 'trailBricks',
      label: 'Trail Distance (Bricks)',
      type: 'number',
      min: 1.5,
      max: 12,
      step: 0.5,
      section: 'Trail Inputs',
      tab: 'Inputs',
    },
    {
      key: 'showFlipMarkers',
      label: 'Show Flip Markers',
      type: 'boolean',
      section: 'Display',
      tab: 'Style',
    },
    {
      key: 'stepLine',
      label: 'Step Line Mode',
      type: 'boolean',
      section: 'Display',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Uptrend Stop Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Downtrend Stop Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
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
    const trailBricks = Math.max(1.5, Math.min(12, Number(p.trailBricks) || 2.5));
    const boxSize = src.boxSize;
    const trailDist = trailBricks * boxSize;
    const bullCol = p.bullColor || BULL_COLOR;
    const bearCol = p.bearColor || BEAR_COLOR;
    const lineWidth = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth) || 2)));

    if (rBars.length < 2) {
      return { lines: [], markers: [], legendMap: new Map(), latestSummary: null };
    }

    const stops = new Array(rBars.length).fill(NaN);
    const dirs = new Array(rBars.length).fill(1);
    const entriesByIdx = new Array(rBars.length).fill(null);
    const rawMarkers = [];

    let dir = getBrickDir(rBars[0]);
    let stop = dir > 0 ? rBars[0].high - trailDist : rBars[0].low + trailDist;
    stops[0] = stop;
    dirs[0] = dir;

    for (let i = 1; i < rBars.length; i++) {
      const b = rBars[i];
      if (dir > 0) {
        if (b.close < stop) {
          dir = -1;
          stop = b.low + trailDist;
          if (p.showFlipMarkers) {
            const mapped = mapMarkerToDisplay(
              { time: b.time, position: 'aboveBar', color: bearCol, shape: 'arrowDown', text: 'S' },
              b,
              src
            );
            if (mapped) rawMarkers.push(mapped);
          }
        } else {
          stop = Math.max(stop, b.high - trailDist);
        }
      } else {
        if (b.close > stop) {
          dir = 1;
          stop = b.high - trailDist;
          if (p.showFlipMarkers) {
            const mapped = mapMarkerToDisplay(
              { time: b.time, position: 'belowBar', color: bullCol, shape: 'arrowUp', text: 'B' },
              b,
              src
            );
            if (mapped) rawMarkers.push(mapped);
          }
        } else {
          stop = Math.min(stop, b.low + trailDist);
        }
      }
      stops[i] = stop;
      dirs[i] = dir;

      const distBricks = Math.abs(b.close - stop) / Math.max(1e-9, boxSize);
      entriesByIdx[i] = {
        items: [
          { text: `${dir > 0 ? 'Bull' : 'Bear'} SL ${fmtCompactPrice(stop)}`, color: dir > 0 ? bullCol : bearCol },
          { text: `${distBricks.toFixed(1)}B`, color: MUTED_COLOR },
        ],
        direction: dir,
      };
    }

    const projected = projectSeries(rBars, stops, src, (pt, i) => ({
      ...pt,
      dir: dirs[i],
    }));
    const lines = splitTrendLineData(
      projected,
      projected.map((pt) => pt.value),
      projected.map((pt) => pt.dir),
      bullCol,
      bearCol,
      `Trail(${trailBricks}B)`,
      lineWidth,
      0,
      p.stepLine ? 1 : 0
    );
    const { legendMap, latestSummary } = projectLegendMap(rBars, entriesByIdx, src);

    return {
      lines,
      markers: dedupeMarkersByTime(rawMarkers),
      legendMap,
      latestSummary,
    };
  },
};
