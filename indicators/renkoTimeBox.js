/**
 * Renko Time-Based Grouping Indicator (Renko TimeBox)
 * 
 * Groups Renko bricks by time intervals and draws bounding lines/zones over the chart.
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';
import {
  RENKO_BOX_DEFAULT_PARAMS,
  buildResolvedRenkoInfo,
  createRenkoSizingSchema,
  extractRenkoOpts,
} from './renkoConfig.js';

export const renkoTimeBoxIndicator = {
  id: 'renko_time_box',
  name: 'Renko TimeBox',
  shortName: 'Renko TimeBox',
  category: 'Renko & Volatility',
  description: 'Overlays time-based grouping lines and duration zones on Renko and price charts',
  defaultParams: {
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
    groupIntervalMin: 60,
    showBackgroundZone: true,
    showBorderLines: true,
    boxColor: 'rgba(56, 189, 248, 0.15)',
    borderColor: '#38bdf8',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Timeframe (Renko Base)',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    ...createRenkoSizingSchema(),
    {
      key: 'groupIntervalMin',
      label: 'Time Group Window (Minutes)',
      type: 'number',
      min: 1,
      max: 1440,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'showBackgroundZone',
      label: 'Show Background Time Box',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showBorderLines',
      label: 'Show High/Low Boundary Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'boxColor',
      label: 'Box Background Fill',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'borderColor',
      label: 'Boundary Line Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'lineWidth',
      label: 'Line Thickness',
      type: 'number',
      min: 1,
      max: 4,
      step: 1,
      tab: 'Style',
    },
  ],
  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length < 2) {
      return { lines: [], zones: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || 'chart';
    const renkoOpts = extractRenkoOpts(params);

    const renkoResult =
      typeof context.buildRenkoForIndicator === 'function'
        ? context.buildRenkoForIndicator(tf, renkoOpts)
        : { bars: context.renkoBars || [], boxSize: 0, atrValue: 0 };

    const renkoBricks = renkoResult?.bars || [];
    if (!Array.isArray(renkoBricks) || renkoBricks.length === 0) {
      return { lines: [], zones: [], legendMap: new Map(), latestSummary: null };
    }

    const windowSec = Math.max(60, Number(params.groupIntervalMin || 60) * 60);
    const showZone = Boolean(params.showBackgroundZone ?? true);
    const showLines = Boolean(params.showBorderLines ?? true);
    const boxCol = params.boxColor || 'rgba(56, 189, 248, 0.15)';
    const borderCol = params.borderColor || '#38bdf8';
    const lWidth = Number(params.lineWidth || 2);

    const groupsMap = new Map();
    for (const b of renkoBricks) {
      const t = b.realTime ?? b.time;
      const winKey = Math.floor(t / windowSec) * windowSec;
      if (!groupsMap.has(winKey)) {
        groupsMap.set(winKey, {
          startTime: winKey,
          endTime: winKey + windowSec,
          minPrice: Infinity,
          maxPrice: -Infinity,
          count: 0,
        });
      }
      const grp = groupsMap.get(winKey);
      grp.minPrice = Math.min(grp.minPrice, b.open, b.close, b.low || grp.minPrice);
      grp.maxPrice = Math.max(grp.maxPrice, b.open, b.close, b.high || grp.maxPrice);
      grp.count++;
      grp.endTime = Math.max(grp.endTime, t);
    }

    const zones = [];
    const linesMapHigh = new Map();
    const linesMapLow = new Map();

    for (const grp of groupsMap.values()) {
      if (showZone) {
        // Use proper zone coordinate properties { x1, x2, pTop, pMid, pBot, fillColor, ... }
        zones.push({
          x1: grp.startTime,
          x2: grp.endTime,
          pTop: grp.maxPrice,
          pBot: grp.minPrice,
          pMid: (grp.maxPrice + grp.minPrice) / 2,
          fillColor: boxCol,
          lineColor: borderCol,
          lineWidth: lWidth,
          showBorder: true,
          label: `${grp.count} Bricks (${Math.round((grp.endTime - grp.startTime) / 60)}m)`,
          labelPos: 'center',
        });
      }

      for (const b of displayBars) {
        const bt = b.realTime ?? b.time;
        if (bt >= grp.startTime && bt <= grp.endTime + windowSec) {
          if (showLines) {
            linesMapHigh.set(b.time, grp.maxPrice);
            linesMapLow.set(b.time, grp.minPrice);
          }
        }
      }
    }

    const lines = [];
    if (showLines && linesMapHigh.size > 0) {
      const highData = [];
      const lowData = [];
      for (const b of displayBars) {
        const t = b.time;
        if (linesMapHigh.has(t)) {
          highData.push({ time: t, value: linesMapHigh.get(t) });
          lowData.push({ time: t, value: linesMapLow.get(t) });
        }
      }
      lines.push({
        name: 'TimeBox High',
        color: borderCol,
        lineWidth: lWidth,
        data: highData,
      });
      lines.push({
        name: 'TimeBox Low',
        color: borderCol,
        lineWidth: lWidth,
        data: lowData,
        lineStyle: 2,
      });
    }

    const lastGrp = Array.from(groupsMap.values()).pop();
    const latestSummary = lastGrp
      ? `TimeBox: ${lastGrp.count} bricks in ${Math.round((lastGrp.endTime - lastGrp.startTime) / 60)}m`
      : 'TimeBox Active';

    return {
      lines,
      zones,
      legendMap: new Map(),
      latestSummary,
    };
  },
};
