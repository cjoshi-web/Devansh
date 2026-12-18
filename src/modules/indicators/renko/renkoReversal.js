/**
 * Renko Reversal — Moving-to-Fixed Fibonacci Barricading Zone (0.44 – 0.56)
 *
 * Barricades price directly on Renko bricks (and projects cleanly onto Candlesticks):
 *   1. On any Green (Bull) brick, calculates its 0.44–0.56 Fib zone around the 50% midpoint.
 *   2. As consecutive Green bricks print higher, the active 0.44–0.56 zone MOVES upward
 *      with each new Green brick.
 *   3. The moment price reverses and a Red (Bear) brick forms, that last highest Green
 *      brick's 0.44–0.56 zone LOCKS / FIXES at that swing level as an upper barricade,
 *      and a new moving 0.44–0.56 zone begins trailing on the Red bricks.
 *   4. Symmetrically, when Red bricks reverse upward into a Green brick, the lowest Red
 *      brick's 0.44–0.56 zone LOCKS / FIXES at that swing low as a lower barricade.
 */

import { getIndicatorTimeframeOptions } from '../../../core/timeframes.js';
import {
  RENKO_BOX_DEFAULT_PARAMS,
  buildResolvedRenkoInfo,
  createRenkoSizingSchema,
  extractRenkoOpts,
  projectRenkoPointsToBars,
} from '../shared/renkoConfig.js';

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

function formatCompactPrice(val) {
  if (!Number.isFinite(val)) return '';
  const abs = Math.abs(val);
  const decimals = abs >= 100 ? 1 : abs >= 1 ? 2 : 4;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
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

function findFirstBarIndexAfter(displayBars, targetRealTime) {
  let lo = 0;
  let hi = displayBars.length - 1;
  let ans = displayBars.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = displayBars[mid].realTime ?? displayBars[mid].time;
    if (t > targetRealTime) {
      ans = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return ans;
}

function computeBrickFib(brick, lowerRatio, upperRatio, useWicks) {
  const low = useWicks
    ? Math.min(brick.low, brick.open, brick.close)
    : Math.min(brick.open, brick.close);
  const high = useWicks
    ? Math.max(brick.high, brick.open, brick.close)
    : Math.max(brick.open, brick.close);
  const range = Math.max(0, high - low);
  const mid = (high + low) / 2;
  const pBot = low + lowerRatio * range;
  const pTop = low + upperRatio * range;
  return { high, low, mid, pBot, pTop };
}

export const renkoReversalIndicator = {
  id: 'renko_reversal',
  name: 'Renko Reversal',
  shortName: 'Renko Reversal',
  category: 'Renko & Volatility',
  description:
    'Trailing Renko 0.44–0.56 Fib barricade that moves with consecutive bricks and fixes at swing extremes on reversal',

  defaultParams: {
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
    lowerRatio: 0.44,
    upperRatio: 0.56,
    useWicks: false,
    maxFixedZones: 10,
    stopAtMitigation: true,
    hideMitigated: false,
    showActiveZone: true,
    showTrailingMidLine: true,
    showZoneMidLine: false,
    showPriceLines: false,
    showLabels: false,
    showReversalSignals: false,
    bullColor: '#089981',
    bearColor: '#f23645',
    fillAlpha: 0.24,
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
      key: 'lowerRatio',
      label: 'Lower Fib Ratio (Default 0.44)',
      type: 'number',
      min: 0.01,
      max: 0.5,
      step: 0.01,
      tab: 'Inputs',
    },
    {
      key: 'upperRatio',
      label: 'Upper Fib Ratio (Default 0.56)',
      type: 'number',
      min: 0.5,
      max: 0.99,
      step: 0.01,
      tab: 'Inputs',
    },
    {
      key: 'useWicks',
      label: 'Include Renko Wicks in Fib Range',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'maxFixedZones',
      label: 'Max Fixed Reversal Zones',
      type: 'number',
      min: 2,
      max: 30,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'stopAtMitigation',
      label: 'Stop Fixed Zone When Broken',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'hideMitigated',
      label: 'Hide Broken Fixed Zones',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'showActiveZone',
      label: 'Show Live Moving Brick Zone',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showTrailingMidLine',
      label: 'Show Moving 50% Midpoint Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showLabels',
      label: 'Show Zone & Line Labels',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showZoneMidLine',
      label: 'Show Zone Midpoint (50%) Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showPriceLines',
      label: 'Show Live Barricade Price Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showReversalSignals',
      label: 'Show Reversal Lock Arrows',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish (Green Brick) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish (Red Brick) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'fillAlpha',
      label: 'Zone Fill Opacity',
      type: 'number',
      min: 0.06,
      max: 0.75,
      step: 0.02,
      tab: 'Style',
    },
  ],

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = p.timeframe || 'chart';
    const renkoOpts = extractRenkoOpts(p);

    const renkoResult =
      typeof context.buildRenkoForIndicator === 'function'
        ? context.buildRenkoForIndicator(tf, renkoOpts)
        : { bars: context.renkoBars || [], boxSize: 0, atrValue: 0 };

    const sourceBricks = renkoResult?.bars || [];
    if (!Array.isArray(sourceBricks) || sourceBricks.length === 0) {
      return {
        lines: [],
        markers: [],
        zones: [],
        priceLines: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: buildResolvedRenkoInfo(renkoOpts, renkoResult),
      };
    }

    let lowerRatio = Math.max(0.01, Math.min(0.49, Number(p.lowerRatio ?? 0.44)));
    let upperRatio = Math.max(0.51, Math.min(0.99, Number(p.upperRatio ?? 0.56)));
    if (lowerRatio >= upperRatio) {
      lowerRatio = 0.44;
      upperRatio = 0.56;
    }

    const useWicks = Boolean(p.useWicks);
    const maxFixedZones = Math.max(2, Math.min(30, Math.floor(Number(p.maxFixedZones ?? 10))));
    const stopAtMitigation = p.stopAtMitigation !== false;
    const hideMitigated = Boolean(p.hideMitigated);
    const showActiveZone = p.showActiveZone !== false;
    const showTrailingMidLine = p.showTrailingMidLine !== false;
    const showZoneMidLine = p.showZoneMidLine === true;
    const showPriceLines = p.showPriceLines === true;
    const showLabels = p.showLabels === true;
    const showReversalSignals = Boolean(p.showReversalSignals);

    const bullColor = p.bullColor || '#089981';
    const bearColor = p.bearColor || '#f23645';
    const fillAlpha = Math.max(0.06, Math.min(0.75, Number(p.fillAlpha ?? 0.24)));

    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceBricks.length === displayBars.length &&
      sourceBricks[0]?.time === displayBars[0]?.time &&
      sourceBricks.at(-1)?.close === displayBars.at(-1)?.close;

    // Step 1: Walk bricks sequentially — trailing zone moves with every consecutive
    // same-direction brick, and LOCKS (fixes) onto the extreme brick whenever direction reverses.
    const brickStates = [];
    const fixedRecords = [];

    let activeDir = sourceBricks[0].close >= sourceBricks[0].open ? 1 : -1;
    let activeExtremeIdx = 0;

    for (let i = 0; i < sourceBricks.length; i++) {
      const b = sourceBricks[i];
      const dir = b.close >= b.open ? 1 : -1;

      if (i > 0 && dir !== activeDir) {
        // Reversal occurred on brick i -> lock/fix the extreme brick from the previous run!
        const lockedBrick = sourceBricks[activeExtremeIdx];
        const lockedFib = computeBrickFib(lockedBrick, lowerRatio, upperRatio, useWicks);
        fixedRecords.push({
          lockedDir: activeDir, // +1 = top bull extreme (upper barricade), -1 = bottom bear extreme (lower barricade)
          lockedBrickIdx: activeExtremeIdx,
          lockedTime: lockedBrick.time,
          lockedRealTime: lockedBrick.realTime ?? lockedBrick.time,
          confirmBrickIdx: i,
          confirmTime: b.time,
          confirmRealTime: b.realTime ?? b.time,
          ...lockedFib,
        });

        activeDir = dir;
        activeExtremeIdx = i;
      } else {
        activeExtremeIdx = i;
      }

      const movingFib = computeBrickFib(b, lowerRatio, upperRatio, useWicks);
      brickStates.push({
        time: b.time,
        realTime: b.realTime ?? b.time,
        dir,
        ...movingFib,
      });
    }

    // Step 2: Project trailing 50% midpoint line & legend map across display bars
    const projected = isDirectMatch
      ? brickStates.map((st, idx) => ({
          idx,
          time: st.time,
          dir: st.dir,
          value: st.mid,
          pTop: st.pTop,
          pBot: st.pBot,
        }))
      : projectRenkoPointsToBars(brickStates, displayBars, (st, bar) => ({
          time: bar.time,
          dir: st.dir,
          value: st.mid,
          pTop: st.pTop,
          pBot: st.pBot,
        }));

    const lines = [];
    const markers = [];
    const legendMap = new Map();

    let seg = null;
    let prevSegDir = null;

    for (let i = 0; i < projected.length; i++) {
      const pt = projected[i];
      if (prevSegDir !== pt.dir) {
        if (showTrailingMidLine && seg && seg.data.length > 0) {
          lines.push(seg);
        }
        if (showTrailingMidLine) {
          seg = {
            id: `renko-reversal-mid-${lines.length}`,
            color: pt.dir === 1 ? bullColor : bearColor,
            lineWidth: 2,
            lineType: 1, // StepLine
            lastValueVisible: false,
            data: [],
          };
        }
        if (prevSegDir !== null && showReversalSignals) {
          markers.push({
            time: pt.time,
            position: pt.dir === 1 ? 'belowBar' : 'aboveBar',
            color: pt.dir === 1 ? bullColor : bearColor,
            shape: pt.dir === 1 ? 'arrowUp' : 'arrowDown',
            text: pt.dir === 1 ? 'BUY' : 'SELL',
            size: 1,
          });
        }
        prevSegDir = pt.dir;
      }

      if (showTrailingMidLine && seg) {
        seg.data.push({ time: pt.time, value: pt.value });
      }

      legendMap.set(pt.time, {
        value: pt.value,
        pTop: pt.pTop,
        pBot: pt.pBot,
        direction: pt.dir,
        displayText: `Mid ${formatCompactPrice(pt.value)} · Fib (${lowerRatio.toFixed(2)}–${upperRatio.toFixed(2)}): ${formatCompactPrice(pt.pBot)}–${formatCompactPrice(pt.pTop)}`,
      });
    }
    if (showTrailingMidLine && seg && seg.data.length > 0) {
      lines.push(seg);
    }

    // Step 3: Build FIXED reversal barricade zones + LIVE moving zone
    const zones = [];
    const lastBarIdx = displayBars.length - 1;
    const processedFixed = [];

    for (const rec of fixedRecords) {
      const startIdx = isDirectMatch
        ? rec.lockedBrickIdx
        : findBarIndexAtOrBefore(displayBars, rec.lockedRealTime);
      const checkStartIdx = isDirectMatch
        ? rec.confirmBrickIdx
        : findFirstBarIndexAfter(displayBars, rec.confirmRealTime);

      let mitigatedIdx = -1;
      for (let k = Math.max(startIdx + 1, checkStartIdx); k < displayBars.length; k++) {
        const bar = displayBars[k];
        if (rec.lockedDir === 1 && bar.close > rec.pTop) {
          mitigatedIdx = k;
          break;
        }
        if (rec.lockedDir === -1 && bar.close < rec.pBot) {
          mitigatedIdx = k;
          break;
        }
      }

      const isMitigated = mitigatedIdx >= 0;
      if (hideMitigated && isMitigated) continue;

      const endIdx =
        stopAtMitigation && isMitigated ? mitigatedIdx : lastBarIdx;
      const extendToRightEdge = !(stopAtMitigation && isMitigated);

      processedFixed.push({
        ...rec,
        startIdx,
        endIdx,
        isMitigated,
        extendToRightEdge,
      });
    }

    const recentFixed = processedFixed.slice(-maxFixedZones);
    for (const z of recentFixed) {
      // A locked Green peak acts as an upper Bull-exhaustion/Bearish-reversal barricade;
      // a locked Red trough acts as a lower Bear-exhaustion/Bullish-reversal barricade.
      const col = z.lockedDir === 1 ? bullColor : bearColor;
      const effAlpha = z.isMitigated ? fillAlpha * 0.45 : fillAlpha;
      const borderAlpha = z.isMitigated ? 0.45 : 0.9;

      zones.push({
        x1: displayBars[z.startIdx].time,
        x2: displayBars[z.endIdx].time,
        extendToRightEdge: z.extendToRightEdge,
        pTop: z.pTop,
        pBot: z.pBot,
        pMid: z.mid,
        fillColor: hexToRgba(col, effAlpha),
        lineColor: hexToRgba(col, borderAlpha),
        lineWidth: 1.2,
        dashed: false,
        showBorder: true,
        showTop: true,
        showBot: true,
        showMid: showZoneMidLine,
        label: showLabels ? `Fixed ${z.lockedDir === 1 ? 'Top' : 'Low'} ${formatCompactPrice(z.mid)}` : '',
        labelPos: showLabels ? (z.lockedDir === 1 ? 'above' : 'below') : 'none',
        labelColor: col,
      });
    }

    const activeState = brickStates.at(-1);
    const priceLines = [];

    if (activeState) {
      const isBull = activeState.dir === 1;
      const activeCol = isBull ? bullColor : bearColor;

      if (showActiveZone) {
        const startIdx = isDirectMatch
          ? displayBars.length - 1
          : findBarIndexAtOrBefore(displayBars, activeState.realTime);
        zones.push({
          x1: displayBars[startIdx].time,
          x2: displayBars[lastBarIdx].time,
          extendToRightEdge: true,
          pTop: activeState.pTop,
          pBot: activeState.pBot,
          pMid: activeState.mid,
          fillColor: hexToRgba(activeCol, Math.min(0.75, fillAlpha * 1.15)),
          lineColor: hexToRgba(activeCol, 0.95),
          lineWidth: 1.4,
          dashed: true,
          showBorder: true,
          showTop: true,
          showBot: true,
          showMid: showZoneMidLine,
          label: showLabels ? `Live ${isBull ? 'Bull' : 'Bear'} (${lowerRatio.toFixed(2)}–${upperRatio.toFixed(2)})` : '',
          labelPos: showLabels ? (isBull ? 'above' : 'below') : 'none',
          labelColor: activeCol,
        });
      }

      if (showPriceLines) {
        priceLines.push({
          price: activeState.mid,
          color: hexToRgba(activeCol, 0.9),
          lineWidth: 1,
          lineStyle: 2, // Dashed
          axisLabelVisible: true,
          title: showLabels ? `Live Mid (${formatCompactPrice(activeState.mid)})` : '',
        });

        // Also highlight the latest active Fixed Barricade Midpoint from the opposite swing
        const latestActiveFixed = recentFixed.filter((z) => !z.isMitigated).at(-1);
        if (latestActiveFixed) {
          const fixCol = latestActiveFixed.lockedDir === 1 ? bullColor : bearColor;
          priceLines.push({
            price: latestActiveFixed.mid,
            color: hexToRgba(fixCol, 0.75),
            lineWidth: 1,
            lineStyle: 3, // LargeDashed
            axisLabelVisible: true,
            title: showLabels ? `Fixed ${latestActiveFixed.lockedDir === 1 ? 'Top' : 'Low'}` : '',
          });
        }
      }
    }

    const latestPt = projected.at(-1);
    const latestFixed = recentFixed.at(-1);
    const latestSummary = latestPt
      ? {
          value: latestPt.value,
          pTop: latestPt.pTop,
          pBot: latestPt.pBot,
          fixedMid: latestFixed?.mid ?? null,
          direction: latestPt.dir,
          displayText: latestFixed
            ? `Live ${formatCompactPrice(latestPt.value)} · Fixed ${formatCompactPrice(latestFixed.mid)}`
            : `Live ${formatCompactPrice(latestPt.value)} (${formatCompactPrice(latestPt.pBot)}–${formatCompactPrice(latestPt.pTop)})`,
        }
      : null;

    return {
      lines,
      markers,
      zones,
      priceLines,
      legendMap,
      latestSummary,
      renkoInfo: buildResolvedRenkoInfo(renkoOpts, renkoResult),
    };
  },
};
