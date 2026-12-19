/**
 * Renko Box Breakout — Consolidation Box Range Breakout
 *
 * Always calculates on underlying Renko brick logic and projects cleanly onto
 * any active chart type (Renko, Candlesticks, Heikin Ashi, Smoothing, etc.).
 */

import { RENKO_BOX_DEFAULT_PARAMS } from '../shared/renkoConfig.js';
import {
  dedupeMarkersByTime,
  fmtCompactPrice,
  getRealTime,
  getRenkoSizingSchema,
  hexToRgba,
  mapMarkerToDisplay,
  mapRealTimeToDisplayBar,
  resolveRenkoSource,
} from '../shared/renkoProjection.js';

const BULL_COLOR = '#089981';
const BEAR_COLOR = '#f23645';
const MUTED_COLOR = '#64748b';

export const renkoBoxBreakoutIndicator = {
  id: 'renko_box_breakout',
  name: 'Renko Box Breakout',
  shortName: 'Renko Box BO',
  category: 'Renko & Volatility',
  description:
    'Detects tight horizontal Renko ranges and marks clean breakouts outside the box. Works on any chart type.',
  defaultParams: {
    ...RENKO_BOX_DEFAULT_PARAMS,
    minBricks: 6,
    maxRangeBricks: 3.0,
    maxBoxes: 12,
    showActiveBox: true,
    showBreakoutMarkers: true,
    boxFillColor: '#3b82f6',
    boxFillOpacity: 14,
    bullColor: BULL_COLOR,
    bearColor: BEAR_COLOR,
  },
  paramSchema: [
    ...getRenkoSizingSchema(),
    {
      key: 'minBricks',
      label: 'Min Bricks in Box',
      type: 'number',
      min: 3,
      max: 40,
      step: 1,
      section: 'Box Rules',
      tab: 'Inputs',
    },
    {
      key: 'maxRangeBricks',
      label: 'Max Height (Bricks)',
      type: 'number',
      min: 1.5,
      max: 10,
      step: 0.5,
      section: 'Box Rules',
      tab: 'Inputs',
    },
    {
      key: 'maxBoxes',
      label: 'Max Recent Boxes',
      type: 'number',
      min: 1,
      max: 40,
      step: 1,
      section: 'Box Rules',
      tab: 'Inputs',
    },
    {
      key: 'showActiveBox',
      label: 'Show Live Active Box',
      type: 'boolean',
      section: 'Display',
      tab: 'Style',
    },
    {
      key: 'showBreakoutMarkers',
      label: 'Show Breakout Markers',
      type: 'boolean',
      section: 'Display',
      tab: 'Style',
    },
    {
      key: 'boxFillColor',
      label: 'Box Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'boxFillOpacity',
      label: 'Box Opacity (%)',
      type: 'number',
      min: 4,
      max: 40,
      step: 2,
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Breakout Up Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Breakdown Color',
      type: 'color',
      section: 'Appearance',
      tab: 'Style',
    },
  ],

  calculate(bars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const src = resolveRenkoSource(bars, p, context);
    const rBars = src.renkoBars;
    const minBricks = Math.max(3, Math.min(40, Math.round(Number(p.minBricks) || 6)));
    const maxRangeBricks = Math.max(1.5, Math.min(12, Number(p.maxRangeBricks) || 3));
    const maxBoxes = Math.max(1, Math.min(40, Math.round(Number(p.maxBoxes) || 12)));
    const boxSize = src.boxSize;
    const maxHeight = maxRangeBricks * boxSize;
    const fillAlpha = Math.max(0.03, Math.min(0.45, (Number(p.boxFillOpacity) || 14) / 100));
    const bullCol = p.bullColor || BULL_COLOR;
    const bearCol = p.bearColor || BEAR_COLOR;
    const boxCol = p.boxFillColor || '#3b82f6';

    const zones = [];
    const rawMarkers = [];
    const legendMap = new Map();

    if (rBars.length < minBricks) {
      return { lines: [], zones, markers: [], legendMap, latestSummary: null };
    }

    const completedBoxes = [];
    let i = 0;
    while (i <= rBars.length - minBricks) {
      let hi = -Infinity;
      let lo = Infinity;
      for (let k = i; k < i + minBricks; k++) {
        hi = Math.max(hi, rBars[k].high);
        lo = Math.min(lo, rBars[k].low);
      }
      if (hi - lo <= maxHeight + boxSize * 0.05) {
        let endIdx = i + minBricks - 1;
        let breakoutDir = 0;
        let breakoutIdx = -1;
        for (let j = i + minBricks; j < rBars.length; j++) {
          const b = rBars[j];
          if (b.close > hi + boxSize * 0.01) {
            breakoutDir = 1;
            breakoutIdx = j;
            break;
          }
          if (b.close < lo - boxSize * 0.01) {
            breakoutDir = -1;
            breakoutIdx = j;
            break;
          }
          hi = Math.max(hi, b.high);
          lo = Math.min(lo, b.low);
          endIdx = j;
        }
        completedBoxes.push({
          startIdx: i,
          endIdx,
          top: hi,
          bot: lo,
          mid: (hi + lo) / 2,
          breakoutDir,
          breakoutIdx,
          isActive: breakoutDir === 0,
        });
        i = breakoutIdx >= 0 ? breakoutIdx + 1 : rBars.length;
      } else {
        i += 1;
      }
    }

    const kept = completedBoxes.slice(-maxBoxes);
    for (const box of kept) {
      if (box.isActive && !p.showActiveBox) continue;
      const startDisp = src.isExactDisplayRenko
        ? rBars[box.startIdx]
        : mapRealTimeToDisplayBar(getRealTime(rBars[box.startIdx]), src.displayBars);
      const endDisp = src.isExactDisplayRenko
        ? rBars[box.endIdx]
        : mapRealTimeToDisplayBar(getRealTime(rBars[box.endIdx]), src.displayBars);
      if (!startDisp || !endDisp) continue;

      const borderCol = box.breakoutDir > 0 ? bullCol : box.breakoutDir < 0 ? bearCol : boxCol;
      zones.push({
        x1: startDisp.time,
        x2: endDisp.time,
        pTop: box.top,
        pBot: box.bot,
        pMid: box.mid,
        fillColor: hexToRgba(box.isActive ? boxCol : borderCol, fillAlpha),
        borderColor: hexToRgba(borderCol, box.isActive ? 0.78 : 0.45),
        borderWidth: box.isActive ? 1.5 : 1,
        borderDash: box.isActive ? [4, 3] : undefined,
        extendToRightEdge: box.isActive,
      });

      if (
        !box.isActive &&
        p.showBreakoutMarkers &&
        box.breakoutIdx >= 0 &&
        box.breakoutIdx < rBars.length
      ) {
        const boBar = rBars[box.breakoutIdx];
        const mapped = mapMarkerToDisplay(
          {
            time: boBar.time,
            position: box.breakoutDir > 0 ? 'belowBar' : 'aboveBar',
            color: box.breakoutDir > 0 ? bullCol : bearCol,
            shape: box.breakoutDir > 0 ? 'arrowUp' : 'arrowDown',
            text: box.breakoutDir > 0 ? 'BO↑' : 'BO↓',
          },
          boBar,
          src
        );
        if (mapped) rawMarkers.push(mapped);
      }
    }

    const activeBox = kept.find((b) => b.isActive);
    const lastClosed = [...kept].reverse().find((b) => !b.isActive);
    const lastEntry = {
      items: activeBox
        ? [
            { text: `Box ${fmtCompactPrice(activeBox.bot)}–${fmtCompactPrice(activeBox.top)}`, color: boxCol },
            { text: `${activeBox.endIdx - activeBox.startIdx + 1}B`, color: MUTED_COLOR },
          ]
        : lastClosed
          ? [
              {
                text: `Last ${lastClosed.breakoutDir > 0 ? 'BO↑' : 'BO↓'}`,
                color: lastClosed.breakoutDir > 0 ? bullCol : bearCol,
              },
              { text: `${fmtCompactPrice(lastClosed.bot)}–${fmtCompactPrice(lastClosed.top)}`, color: MUTED_COLOR },
            ]
          : [{ text: 'No Box', color: MUTED_COLOR }],
      direction: lastClosed ? lastClosed.breakoutDir : 0,
    };

    const dispList = src.displayBars;
    if (dispList.length > 0) {
      legendMap.set(dispList[dispList.length - 1].time, lastEntry);
    }

    return {
      lines: [],
      zones,
      markers: dedupeMarkersByTime(rawMarkers),
      legendMap,
      latestSummary: lastEntry,
    };
  },
};
