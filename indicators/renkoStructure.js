/**
 * Renko Structure & Pattern Overlay (CHoCH / BOS / Double Top M / Double Bottom W)
 *
 * Extracts clean swing highs and swing lows from Renko bricks (zero wick noise),
 * maps them onto Candlesticks, and overlays:
 *   1. CHoCH (Change of Character) & BOS (Break of Structure) break lines & markers
 *   2. Exact Double Top (M-Top) & Double Bottom (W-Bottom) pattern boxes & signals
 *   3. Optional Renko Swing ZigZag wave projected onto Candlesticks
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#089981').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(8, 153, 129, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function findBarIndexAtOrBefore(displayBars, targetRealTime) {
  let lo = 0;
  let hi = displayBars.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = displayBars[mid].realTime ?? displayBars[mid].time;
    if (t <= targetRealTime) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export const renkoStructureIndicator = {
  id: 'renko_structure',
  name: 'Renko Structure & Patterns (CHoCH / M-W)',
  shortName: 'Renko Structure',
  category: 'Support & Resistance',
  description: 'Overlays Renko BOS / CHoCH structure breaks, M-Top / W-Bottom patterns & Swing ZigZag onto Candlesticks',
  defaultParams: {
    timeframe: 'chart',
    renkoBoxMode: 'atr',
    renkoAtrLength: 5,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
    minSwingBricks: 2,
    toleranceBricks: 1.2,
    maxStructures: 10,
    showStructureBreaks: true,
    showPatterns: true,
    showZigZag: true,
    bullColor: '#089981',
    bearColor: '#f23645',
    zigzagColor: '#787b86',
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Timeframe (Renko Base)',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'renkoBoxMode',
      label: 'Renko Brick Method',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'atr', label: 'ATR' },
        { value: 'fixed', label: 'Fixed Size' },
        { value: 'pct_ltp', label: 'Percentage (LTP)' },
        { value: 'pct_compounding', label: 'Percentage (Compounding)' },
      ],
    },
    {
      key: 'renkoAtrLength',
      label: 'Renko ATR Length',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', equals: 'atr' },
    },
    {
      key: 'renkoFixedBoxSize',
      label: 'Renko Fixed Brick Size',
      type: 'number',
      min: 0.01,
      max: 100000,
      step: 'any',
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', equals: 'fixed' },
    },
    {
      key: 'renkoPctValue',
      label: 'Renko Percentage (%)',
      type: 'number',
      min: 0.02,
      max: 50,
      step: 0.05,
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', in: ['pct_ltp', 'pct_compounding'] },
    },
    {
      key: 'minSwingBricks',
      label: 'Min Bricks Per Swing',
      type: 'number',
      min: 1,
      max: 10,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'toleranceBricks',
      label: 'M/W Match Tolerance (Bricks)',
      type: 'number',
      min: 0.2,
      max: 3.0,
      step: 0.1,
      tab: 'Inputs',
    },
    {
      key: 'maxStructures',
      label: 'Max Structure Breaks Shown',
      type: 'number',
      min: 2,
      max: 24,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'showStructureBreaks',
      label: 'Show CHoCH & BOS Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showPatterns',
      label: 'Show M-Top & W-Bottom Patterns',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showZigZag',
      label: 'Show Renko Swing ZigZag',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish Structure Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish Structure Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'zigzagColor',
      label: 'Swing ZigZag Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length < 5) {
      return { lines: [], markers: [], zones: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || 'chart';
    const validModes = new Set(['atr', 'fixed', 'pct_ltp', 'pct_compounding']);
    const boxMode = validModes.has(params.renkoBoxMode) ? params.renkoBoxMode : 'atr';
    const renkoOpts = {
      boxMode,
      atrLength: Math.max(1, Number(params.renkoAtrLength ?? 5)),
      fixedBoxSize: Math.max(0.01, Number(params.renkoFixedBoxSize ?? 50)),
      pctValue: Math.max(0.02, Math.min(50, Number(params.renkoPctValue ?? 0.25))),
    };

    const renkoResult =
      typeof context.buildRenkoForIndicator === 'function'
        ? context.buildRenkoForIndicator(tf, renkoOpts)
        : { bars: context.renkoBars || [], boxSize: 0, atrValue: 0 };

    const sourceBricks = renkoResult?.bars || [];
    if (!Array.isArray(sourceBricks) || sourceBricks.length < 4) {
      return {
        lines: [],
        markers: [],
        zones: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: { ...renkoOpts, boxSize: renkoResult?.boxSize || 0, atrValue: renkoResult?.atrValue || 0 },
      };
    }

    const minSwingBricks = Math.max(1, Math.floor(Number(params.minSwingBricks ?? 2)));
    const toleranceBricks = Math.max(0.2, Number(params.toleranceBricks ?? 1.2));
    const maxStructures = Math.max(2, Math.min(24, Math.floor(Number(params.maxStructures ?? 10))));
    const showStructureBreaks = params.showStructureBreaks !== false;
    const showPatterns = params.showPatterns !== false;
    const showZigZag = params.showZigZag !== false;

    const bullColor = params.bullColor || '#089981';
    const bearColor = params.bearColor || '#f23645';
    const zigzagColor = params.zigzagColor || '#787b86';

    // 1. Extract Renko Swing Highs & Lows
    const swings = [];
    let currentDir = sourceBricks[0].close >= sourceBricks[0].open ? 1 : -1;
    let runCount = 1;

    for (let i = 1; i < sourceBricks.length; i++) {
      const b = sourceBricks[i];
      const dir = b.close >= b.open ? 1 : -1;
      if (dir === currentDir) {
        runCount++;
      } else {
        if (runCount >= minSwingBricks) {
          const extreme = sourceBricks[i - 1];
          const realTime = extreme.realTime ?? extreme.time;
          const barIdx = findBarIndexAtOrBefore(displayBars, realTime);
          swings.push({
            type: currentDir === 1 ? 'high' : 'low',
            price: currentDir === 1 ? Math.max(extreme.high, extreme.close) : Math.min(extreme.low, extreme.close),
            realTime,
            confirmRealTime: b.realTime ?? b.time,
            barIdx,
            brickHeight: Math.max(0.01, Math.abs(extreme.high - extreme.low)),
          });
        }
        currentDir = dir;
        runCount = 1;
      }
    }

    const lines = [];
    const markers = [];
    const zones = [];
    const structureZones = [];
    const patternZones = [];

    // 2. Swing ZigZag Line projected onto Candlesticks
    if (showZigZag && swings.length >= 2) {
      const zzPoints = [];
      for (const sw of swings) {
        const t = displayBars[sw.barIdx].time;
        if (zzPoints.length > 0 && zzPoints[zzPoints.length - 1].time === t) {
          zzPoints[zzPoints.length - 1] = { time: t, value: sw.price };
        } else {
          zzPoints.push({ time: t, value: sw.price });
        }
      }
      if (zzPoints.length >= 2) {
        lines.push({
          id: 'renko-struct-zigzag',
          color: zigzagColor,
          lineWidth: 1,
          lineType: 0,
          lineStyle: 2, // Dashed
          lastValueVisible: false,
          data: zzPoints,
        });
      }
    }

    // 3. BOS & CHoCH Detection across Candlestick closes vs confirmed Renko swings
    let structTrend = 0; // 1 = bullish, -1 = bearish
    let activeHigh = null;
    let activeLow = null;
    let swIdx = 0;
    let lastEventText = 'Range';

    for (let k = 0; k < displayBars.length; k++) {
      const bar = displayBars[k];
      const barRt = bar.realTime ?? bar.time;

      // Activate swings whose confirmation flip brick has occurred by barRt
      while (swIdx < swings.length && swings[swIdx].confirmRealTime <= barRt) {
        const sw = swings[swIdx];
        if (sw.type === 'high') {
          activeHigh = { ...sw, broken: false };
        } else {
          activeLow = { ...sw, broken: false };
        }
        if (structTrend === 0 && activeHigh && activeLow) {
          structTrend = sw.type === 'high' ? -1 : 1;
        }
        swIdx++;
      }

      if (activeHigh && !activeHigh.broken && bar.close > activeHigh.price && k > activeHigh.barIdx) {
        activeHigh.broken = true;
        const isChoch = structTrend === -1;
        structTrend = 1;
        const lbl = isChoch ? 'CHoCH ↑' : 'BOS ↑';
        lastEventText = lbl;

        if (showStructureBreaks) {
          structureZones.push({
            x1: displayBars[activeHigh.barIdx].time,
            x2: bar.time,
            pTop: activeHigh.price,
            pBot: activeHigh.price,
            pMid: activeHigh.price,
            fillColor: null,
            lineColor: bullColor,
            lineWidth: isChoch ? 2 : 1,
            dashed: isChoch,
            showTop: true,
            showBot: false,
            showMid: false,
            label: lbl,
            labelColor: bullColor,
            labelPos: 'above',
          });
          if (isChoch) {
            markers.push({
              time: bar.time,
              position: 'belowBar',
              color: bullColor,
              shape: 'arrowUp',
              text: 'CHoCH ↑',
              size: 1,
            });
          }
        }
      }

      if (activeLow && !activeLow.broken && bar.close < activeLow.price && k > activeLow.barIdx) {
        activeLow.broken = true;
        const isChoch = structTrend === 1;
        structTrend = -1;
        const lbl = isChoch ? 'CHoCH ↓' : 'BOS ↓';
        lastEventText = lbl;

        if (showStructureBreaks) {
          structureZones.push({
            x1: displayBars[activeLow.barIdx].time,
            x2: bar.time,
            pTop: activeLow.price,
            pBot: activeLow.price,
            pMid: activeLow.price,
            fillColor: null,
            lineColor: bearColor,
            lineWidth: isChoch ? 2 : 1,
            dashed: isChoch,
            showTop: false,
            showBot: true,
            showMid: false,
            label: lbl,
            labelColor: bearColor,
            labelPos: 'below',
          });
          if (isChoch) {
            markers.push({
              time: bar.time,
              position: 'aboveBar',
              color: bearColor,
              shape: 'arrowDown',
              text: 'CHoCH ↓',
              size: 1,
            });
          }
        }
      }
    }

    zones.push(...structureZones.slice(-maxStructures));

    // 4. Double Top (M-Top) & Double Bottom (W-Bottom) Detection from Renko Swings
    if (showPatterns && swings.length >= 3) {
      for (let i = 2; i < swings.length; i++) {
        const s0 = swings[i - 2];
        const mid = swings[i - 1];
        const s2 = swings[i];
        const tol = Math.max(s2.brickHeight * toleranceBricks, s2.price * 0.0005);

        if (s0.type === 'high' && mid.type === 'low' && s2.type === 'high') {
          if (Math.abs(s2.price - s0.price) <= tol && s2.barIdx > s0.barIdx) {
            const topP = Math.max(s0.price, s2.price);
            const botP = Math.min(s0.price, s2.price) - s2.brickHeight * 0.35;
            patternZones.push({
              x1: displayBars[s0.barIdx].time,
              x2: displayBars[s2.barIdx].time,
              pTop: topP,
              pBot: botP,
              pMid: (topP + botP) / 2,
              fillColor: hexToRgba(bearColor, 0.14),
              lineColor: hexToRgba(bearColor, 0.8),
              lineWidth: 1,
              showTop: true,
              showBot: false,
              showMid: false,
              label: 'M-Top',
              labelColor: bearColor,
            });
            markers.push({
              time: displayBars[s2.barIdx].time,
              position: 'aboveBar',
              color: bearColor,
              shape: 'arrowDown',
              text: 'M-Top',
              size: 1,
            });
          }
        } else if (s0.type === 'low' && mid.type === 'high' && s2.type === 'low') {
          if (Math.abs(s2.price - s0.price) <= tol && s2.barIdx > s0.barIdx) {
            const botP = Math.min(s0.price, s2.price);
            const topP = Math.max(s0.price, s2.price) + s2.brickHeight * 0.35;
            patternZones.push({
              x1: displayBars[s0.barIdx].time,
              x2: displayBars[s2.barIdx].time,
              pTop: topP,
              pBot: botP,
              pMid: (topP + botP) / 2,
              fillColor: hexToRgba(bullColor, 0.14),
              lineColor: hexToRgba(bullColor, 0.8),
              lineWidth: 1,
              showTop: false,
              showBot: true,
              showMid: false,
              label: 'W-Bottom',
              labelColor: bullColor,
            });
            markers.push({
              time: displayBars[s2.barIdx].time,
              position: 'belowBar',
              color: bullColor,
              shape: 'arrowUp',
              text: 'W-Bottom',
              size: 1,
            });
          }
        }
      }
      zones.push(...patternZones.slice(-6));
    }

    const finalDir = structTrend || (sourceBricks.at(-1).close >= sourceBricks.at(-1).open ? 1 : -1);
    const latestSummary = {
      value: displayBars.at(-1).close,
      direction: finalDir,
      displayText: `${finalDir === 1 ? 'BULL' : 'BEAR'} · ${lastEventText}`,
    };

    return {
      lines,
      markers,
      zones,
      legendMap: new Map(),
      latestSummary,
      renkoInfo: {
        boxMode: renkoOpts.boxMode,
        atrLength: renkoOpts.atrLength,
        pctValue: renkoOpts.pctValue,
        boxSize: renkoResult?.boxSize || 0,
        atrValue: renkoResult?.atrValue || 0,
      },
    };
  },
};
