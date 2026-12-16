/**
 * Renko SMC — Smart Money Concepts on Renko Charts
 *
 * Implements institutional Smart Money Concepts tailored cleanly for Renko bricks
 * (and projected seamlessly onto Candlesticks & Heikin Ashi):
 *   1. Market Structure: BOS (Break of Structure) & CHoCH (Change of Character)
 *   2. Order Blocks (OB): Last opposite-color brick before impulsive BOS/CHoCH moves
 *      with automatic mitigation tracking & active right-edge projection
 *   3. Liquidity Pools: Equal Highs (EQH) & Equal Lows (EQL)
 *   4. Equilibrium (50% EQ): Premium vs Discount Zone readout between structural swings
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

export const renkoSmcIndicator = {
  id: 'renko_smc',
  name: 'Renko SMC',
  shortName: 'Renko SMC',
  category: 'Institutional & Zones',
  description:
    'Smart Money Concepts on Renko: BOS & CHoCH Structure, Bullish/Bearish Order Blocks, Equal Highs/Lows Liquidity & 50% Equilibrium',

  defaultParams: {
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
    swingBricks: 2,
    maxOrderBlocks: 6,
    maxStructureLines: 8,
    hideMitigatedOB: true,
    showStructure: true,
    showOrderBlocks: true,
    showLiquidity: true,
    showEquilibrium: true,
    showChochSignals: true,
    bullColor: '#089981',
    bearColor: '#f23645',
    liqColor: '#f59e0b',
    eqColor: '#3b82f6',
    obOpacity: 20,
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
      key: 'swingBricks',
      label: 'Structure Swing Sensitivity (Bricks)',
      type: 'number',
      min: 1,
      max: 10,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'maxOrderBlocks',
      label: 'Max Active Order Blocks',
      type: 'number',
      min: 2,
      max: 20,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'maxStructureLines',
      label: 'Max BOS / CHoCH Lines',
      type: 'number',
      min: 2,
      max: 24,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'hideMitigatedOB',
      label: 'Hide Mitigated (Broken) Order Blocks',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'showStructure',
      label: 'Show BOS & CHoCH Structure Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showOrderBlocks',
      label: 'Show Bull & Bear Order Blocks (OB)',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showLiquidity',
      label: 'Show Equal Highs / Lows (EQH / EQL)',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showEquilibrium',
      label: 'Show 50% Equilibrium Price Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showChochSignals',
      label: 'Show CHoCH BUY / SELL Arrows',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish (BOS / Bull OB) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish (BOS / Bear OB) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'liqColor',
      label: 'Liquidity (EQH / EQL) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'eqColor',
      label: 'Equilibrium (50%) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'obOpacity',
      label: 'Order Block Fill Opacity (%)',
      type: 'number',
      min: 5,
      max: 60,
      step: 1,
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
    if (!Array.isArray(sourceBricks) || sourceBricks.length < 4) {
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

    const swingBricks = Math.max(1, Math.min(10, Math.floor(Number(p.swingBricks ?? 2))));
    const maxOrderBlocks = Math.max(2, Math.min(20, Math.floor(Number(p.maxOrderBlocks ?? 6))));
    const maxStructureLines = Math.max(2, Math.min(24, Math.floor(Number(p.maxStructureLines ?? 8))));
    const hideMitigatedOB = p.hideMitigatedOB !== false;

    const showStructure = p.showStructure !== false;
    const showOrderBlocks = p.showOrderBlocks !== false;
    const showLiquidity = p.showLiquidity !== false;
    const showEquilibrium = p.showEquilibrium !== false;
    const showChochSignals = p.showChochSignals !== false;

    const bullColor = p.bullColor || '#089981';
    const bearColor = p.bearColor || '#f23645';
    const liqColor = p.liqColor || '#f59e0b';
    const eqColor = p.eqColor || '#3b82f6';
    const fillAlpha = Math.max(0.05, Math.min(0.6, Number(p.obOpacity ?? 20) / 100));

    const safeBox = Math.max(
      0.0001,
      Number(renkoResult.boxSize) || Math.abs(sourceBricks[0].close - sourceBricks[0].open) || 1
    );
    const eqTol = 0.55 * safeBox;

    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceBricks.length === displayBars.length &&
      sourceBricks[0]?.time === displayBars[0]?.time &&
      sourceBricks.at(-1)?.close === displayBars.at(-1)?.close;

    // Step 1: Detect Structural Swings, BOS / CHoCH, Order Blocks, Equal Highs / Lows
    let currentDir = sourceBricks[0].close >= sourceBricks[0].open ? 1 : -1;
    let runCount = 1;
    let smcTrend = currentDir;

    let activeHigh = null; // Unbroken Swing High
    let activeLow = null; // Unbroken Swing Low
    let prevSwingHigh = null;
    let prevSwingLow = null;
    let rangeHigh = Math.max(sourceBricks[0].open, sourceBricks[0].close);
    let rangeLow = Math.min(sourceBricks[0].open, sourceBricks[0].close);

    const structureEvents = [];
    const orderBlocks = [];
    const liquidityPools = [];
    const brickStates = [];
    let lastEventLabel = 'RANGE';

    for (let i = 0; i < sourceBricks.length; i++) {
      const b = sourceBricks[i];
      const dir = b.close >= b.open ? 1 : -1;
      const bHigh = Math.max(b.open, b.close);
      const bLow = Math.min(b.open, b.close);
      const bRealTime = b.realTime ?? b.time;

      if (i > 0) {
        if (dir === currentDir) {
          runCount++;
        } else {
          if (runCount >= swingBricks) {
            const turnIdx = i - 1;
            const turnBrick = sourceBricks[turnIdx];
            const turnReal = turnBrick.realTime ?? turnBrick.time;

            if (currentDir === 1) {
              const shPrice = Math.max(turnBrick.open, turnBrick.close);
              if (prevSwingHigh && Math.abs(shPrice - prevSwingHigh.price) <= eqTol) {
                liquidityPools.push({
                  type: 'EQH',
                  fromIdx: prevSwingHigh.idx,
                  fromRealTime: prevSwingHigh.realTime,
                  toIdx: turnIdx,
                  toRealTime: turnReal,
                  price: (shPrice + prevSwingHigh.price) / 2,
                });
              }
              const sh = { idx: turnIdx, time: turnBrick.time, realTime: turnReal, price: shPrice };
              prevSwingHigh = sh;
              activeHigh = sh;
              rangeHigh = shPrice;
            } else {
              const slPrice = Math.min(turnBrick.open, turnBrick.close);
              if (prevSwingLow && Math.abs(slPrice - prevSwingLow.price) <= eqTol) {
                liquidityPools.push({
                  type: 'EQL',
                  fromIdx: prevSwingLow.idx,
                  fromRealTime: prevSwingLow.realTime,
                  toIdx: turnIdx,
                  toRealTime: turnReal,
                  price: (slPrice + prevSwingLow.price) / 2,
                });
              }
              const sl = { idx: turnIdx, time: turnBrick.time, realTime: turnReal, price: slPrice };
              prevSwingLow = sl;
              activeLow = sl;
              rangeLow = slPrice;
            }
          }
          currentDir = dir;
          runCount = 1;
        }
      }

      // Check Bullish Break of activeHigh (BOS ↑ or CHoCH ↑)
      if (activeHigh && dir === 1 && bHigh > activeHigh.price + safeBox * 0.05) {
        const isChoch = smcTrend === -1;
        const kind = isChoch ? 'CHoCH' : 'BOS';
        smcTrend = 1;
        lastEventLabel = `${kind} ↑`;
        rangeHigh = bHigh;
        if (prevSwingLow) rangeLow = prevSwingLow.price;

        structureEvents.push({
          kind,
          dir: 1,
          price: activeHigh.price,
          fromIdx: activeHigh.idx,
          fromRealTime: activeHigh.realTime,
          toIdx: i,
          toRealTime: bRealTime,
        });

        // Locate last opposite (Red) brick between activeHigh and break brick for Bullish Order Block
        let obIdx = -1;
        for (let k = i - 1; k >= Math.max(0, activeHigh.idx - 2); k--) {
          if (sourceBricks[k].close < sourceBricks[k].open) {
            obIdx = k;
            break;
          }
        }
        if (obIdx >= 0) {
          const obBrick = sourceBricks[obIdx];
          orderBlocks.push({
            dir: 1,
            label: isChoch ? 'Bull OB (CHoCH)' : 'Bull OB',
            pTop: Math.max(obBrick.open, obBrick.close),
            pBot: Math.min(obBrick.open, obBrick.close),
            startBrickIdx: obIdx,
            startRealTime: obBrick.realTime ?? obBrick.time,
            confirmBrickIdx: i,
            confirmRealTime: bRealTime,
          });
        }

        activeHigh = null;
      }

      // Check Bearish Break of activeLow (BOS ↓ or CHoCH ↓)
      if (activeLow && dir === -1 && bLow < activeLow.price - safeBox * 0.05) {
        const isChoch = smcTrend === 1;
        const kind = isChoch ? 'CHoCH' : 'BOS';
        smcTrend = -1;
        lastEventLabel = `${kind} ↓`;
        rangeLow = bLow;
        if (prevSwingHigh) rangeHigh = prevSwingHigh.price;

        structureEvents.push({
          kind,
          dir: -1,
          price: activeLow.price,
          fromIdx: activeLow.idx,
          fromRealTime: activeLow.realTime,
          toIdx: i,
          toRealTime: bRealTime,
        });

        // Locate last opposite (Green) brick before bearish drop for Bearish Order Block
        let obIdx = -1;
        for (let k = i - 1; k >= Math.max(0, activeLow.idx - 2); k--) {
          if (sourceBricks[k].close >= sourceBricks[k].open) {
            obIdx = k;
            break;
          }
        }
        if (obIdx >= 0) {
          const obBrick = sourceBricks[obIdx];
          orderBlocks.push({
            dir: -1,
            label: isChoch ? 'Bear OB (CHoCH)' : 'Bear OB',
            pTop: Math.max(obBrick.open, obBrick.close),
            pBot: Math.min(obBrick.open, obBrick.close),
            startBrickIdx: obIdx,
            startRealTime: obBrick.realTime ?? obBrick.time,
            confirmBrickIdx: i,
            confirmRealTime: bRealTime,
          });
        }

        activeLow = null;
      }

      if (bHigh > rangeHigh && smcTrend === 1) rangeHigh = bHigh;
      if (bLow < rangeLow && smcTrend === -1) rangeLow = bLow;

      const eqPrice = (rangeHigh + rangeLow) / 2;
      const zonePos = b.close >= eqPrice ? 'Premium' : 'Discount';

      brickStates.push({
        time: b.time,
        realTime: bRealTime,
        dir: smcTrend,
        eqPrice,
        zonePos,
        eventLabel: lastEventLabel,
      });
    }

    // Step 2: Zones & Markers
    const zones = [];
    const markers = [];
    const lastBarIdx = displayBars.length - 1;

    const resolveIdx = (brickIdx, realTime) =>
      isDirectMatch ? brickIdx : findBarIndexAtOrBefore(displayBars, realTime);

    // 2A. Order Block Zones with Mitigation Tracking
    const activeOBSummaries = [];
    if (showOrderBlocks) {
      const processedOBs = [];
      for (const ob of orderBlocks) {
        const startIdx = resolveIdx(ob.startBrickIdx, ob.startRealTime);
        const checkStartIdx = isDirectMatch
          ? ob.confirmBrickIdx + 1
          : findFirstBarIndexAfter(displayBars, ob.confirmRealTime);

        let mitigatedIdx = -1;
        for (let k = Math.max(startIdx + 1, checkStartIdx); k < displayBars.length; k++) {
          const bar = displayBars[k];
          if (ob.dir === 1 && bar.close < ob.pBot) {
            mitigatedIdx = k;
            break;
          }
          if (ob.dir === -1 && bar.close > ob.pTop) {
            mitigatedIdx = k;
            break;
          }
        }

        const isMitigated = mitigatedIdx >= 0;
        if (hideMitigatedOB && isMitigated) continue;

        const endIdx = isMitigated ? mitigatedIdx : lastBarIdx;
        processedOBs.push({
          ...ob,
          startIdx,
          endIdx,
          isMitigated,
        });
      }

      const selectedOBs = processedOBs.slice(-maxOrderBlocks);
      for (const ob of selectedOBs) {
        const col = ob.dir === 1 ? bullColor : bearColor;
        const pMid = (ob.pTop + ob.pBot) / 2;
        if (!ob.isMitigated) {
          activeOBSummaries.push({ dir: ob.dir, mid: pMid });
        }

        zones.push({
          x1: displayBars[ob.startIdx].time,
          x2: displayBars[ob.endIdx].time,
          extendToRightEdge: !ob.isMitigated,
          pTop: ob.pTop,
          pBot: ob.pBot,
          pMid,
          fillColor: hexToRgba(col, ob.isMitigated ? fillAlpha * 0.4 : fillAlpha),
          lineColor: hexToRgba(col, ob.isMitigated ? 0.35 : 0.88),
          lineWidth: 1.2,
          dashed: false,
          showBorder: true,
          showTop: true,
          showBot: true,
          showMid: false,
          label: `${ob.label} ${formatCompactPrice(ob.pBot)}–${formatCompactPrice(ob.pTop)}`,
          labelPos: ob.dir === 1 ? 'below' : 'above',
          labelColor: col,
        });
      }
    }

    // 2B. BOS / CHoCH Structure Lines & CHoCH Reversal Arrows
    if (showStructure) {
      const recentStructs = structureEvents.slice(-maxStructureLines);
      for (const ev of recentStructs) {
        const startIdx = resolveIdx(ev.fromIdx, ev.fromRealTime);
        const endIdx = resolveIdx(ev.toIdx, ev.toRealTime);
        if (endIdx < startIdx) continue;

        const col = ev.dir === 1 ? bullColor : bearColor;
        zones.push({
          x1: displayBars[startIdx].time,
          x2: displayBars[endIdx].time,
          extendToRightEdge: false,
          pTop: ev.price,
          pBot: ev.price,
          fillColor: null,
          lineColor: hexToRgba(col, 0.92),
          lineWidth: ev.kind === 'CHoCH' ? 1.8 : 1.4,
          dashed: ev.kind === 'BOS',
          showBorder: false,
          showTop: true,
          showBot: false,
          showMid: false,
          label: `${ev.kind} ${ev.dir === 1 ? '↑' : '↓'}`,
          labelPos: ev.dir === 1 ? 'above' : 'below',
          labelColor: col,
        });
      }
    }

    if (showChochSignals) {
      for (const ev of structureEvents) {
        if (ev.kind !== 'CHoCH') continue;
        const idx = resolveIdx(ev.toIdx, ev.toRealTime);
        markers.push({
          time: displayBars[idx].time,
          position: ev.dir === 1 ? 'belowBar' : 'aboveBar',
          color: ev.dir === 1 ? bullColor : bearColor,
          shape: ev.dir === 1 ? 'arrowUp' : 'arrowDown',
          text: ev.dir === 1 ? 'BUY' : 'SELL',
          size: 1,
        });
      }
    }

    // 2C. Equal Highs / Equal Lows Liquidity Lines
    if (showLiquidity) {
      const recentLiq = liquidityPools.slice(-6);
      for (const lq of recentLiq) {
        const startIdx = resolveIdx(lq.fromIdx, lq.fromRealTime);
        const endIdx = resolveIdx(lq.toIdx, lq.toRealTime);
        if (endIdx < startIdx) continue;

        zones.push({
          x1: displayBars[startIdx].time,
          x2: displayBars[endIdx].time,
          extendToRightEdge: false,
          pTop: lq.price,
          pBot: lq.price,
          fillColor: null,
          lineColor: hexToRgba(liqColor, 0.92),
          lineWidth: 1.4,
          dashed: true,
          showBorder: false,
          showTop: true,
          showBot: false,
          showMid: false,
          label: `${lq.type} $$`,
          labelPos: lq.type === 'EQH' ? 'above' : 'below',
          labelColor: liqColor,
        });
      }
    }

    // Step 3: 50% Equilibrium Live Price Line
    const priceLines = [];
    const lastState = brickStates.at(-1);
    if (showEquilibrium && lastState && Number.isFinite(lastState.eqPrice)) {
      priceLines.push({
        price: lastState.eqPrice,
        color: hexToRgba(eqColor, 0.85),
        lineWidth: 1,
        lineStyle: 3, // LargeDashed
        axisLabelVisible: true,
        title: `50% EQ (${lastState.zonePos})`,
      });
    }

    // Step 4: Project Legend Map
    const projected = isDirectMatch
      ? brickStates
      : projectRenkoPointsToBars(brickStates, displayBars, (st, bar) => ({
          time: bar.time,
          realTime: bar.realTime ?? bar.time,
          dir: st.dir,
          eqPrice: st.eqPrice,
          zonePos: st.zonePos,
          eventLabel: st.eventLabel,
        }));

    const legendMap = new Map();
    const latestOb = activeOBSummaries.at(-1);
    const obTag = latestOb
      ? ` · ${latestOb.dir === 1 ? 'Bull OB' : 'Bear OB'} ${formatCompactPrice(latestOb.mid)}`
      : '';

    for (const pt of projected) {
      const trendTxt = pt.dir === 1 ? 'Bullish' : 'Bearish';
      legendMap.set(pt.time, {
        value: pt.eqPrice,
        direction: pt.dir,
        alignmentText: pt.eventLabel,
        displayText: `${trendTxt} (${pt.eventLabel}) · ${pt.zonePos} · EQ ${formatCompactPrice(pt.eqPrice)}`,
      });
    }

    const latestSummary = lastState
      ? {
          value: lastState.eqPrice,
          direction: lastState.dir,
          alignmentText: lastState.eventLabel,
          displayText: `${lastState.dir === 1 ? 'Bullish' : 'Bearish'} (${lastState.eventLabel}) · ${lastState.zonePos}${obTag}`,
        }
      : null;

    return {
      lines: [],
      markers,
      zones,
      priceLines,
      legendMap,
      latestSummary,
      renkoInfo: buildResolvedRenkoInfo(renkoOpts, renkoResult),
    };
  },
};
