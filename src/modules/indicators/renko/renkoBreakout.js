/**
 * Renko Breakout — Simple & Clear Swing Breakout Indicator
 *
 * Designed to be effortless to read on Renko charts (and Candlesticks):
 *   1. Draws two clear live trigger levels:
 *        - Green Line ("Breakout ↑"): Price breaking above this = Bullish BUY signal
 *        - Red Line   ("Breakdown ↓"): Price breaking below this = Bearish SELL signal
 *   2. Fires clean BUY / SELL badges right on the breakout brick.
 *   3. Shows the last few completed breakout lines clearly without chart clutter.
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

export const renkoBreakoutIndicator = {
  id: 'renko_breakout',
  name: 'Renko Breakout',
  shortName: 'Renko Breakout',
  category: 'Renko & Volatility',
  description:
    'Easy-to-read Renko Breakout lines (Above = BUY, Below = SELL) with live Resistance & Support trigger levels',

  defaultParams: {
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
    minSwingBricks: 2,
    doubleToleranceBricks: 0.6,
    maxBrokenLines: 4,
    showLiveLevels: true,
    showBreakoutLines: true,
    showBreakoutSignals: true,
    showPriceLines: false,
    showStructureLabels: false,
    showLiveChannel: false,
    colorBreakoutBricks: false,
    bullColor: '#089981',
    bearColor: '#f23645',
    channelColor: '#2962ff',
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
      key: 'minSwingBricks',
      label: 'Sensitivity (Bricks per Turn)',
      type: 'number',
      min: 1,
      max: 10,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'maxBrokenLines',
      label: 'Recent Breakouts Shown',
      type: 'number',
      min: 1,
      max: 15,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'showLiveLevels',
      label: 'Show Live Breakout / Breakdown Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showBreakoutSignals',
      label: 'Show BUY / SELL Breakout Badges',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showBreakoutLines',
      label: 'Show Recent Broken Levels',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showPriceLines',
      label: 'Show Price Axis Labels (BO ↑ / BD ↓)',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showStructureLabels',
      label: 'Show Swing Labels (Optional)',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showLiveChannel',
      label: 'Shade Active Range Box',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'colorBreakoutBricks',
      label: 'Highlight Breakout Bricks',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish (Up Breakout) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish (Down Breakdown) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'channelColor',
      label: 'Range Box Shade Color',
      type: 'color',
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
    if (!Array.isArray(sourceBricks) || sourceBricks.length < 3) {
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

    const minSwingBricks = Math.max(1, Math.min(10, Math.floor(Number(p.minSwingBricks ?? 2))));
    const safeBox = Math.max(0.0001, Number(renkoResult.boxSize) || Math.abs(sourceBricks[0].close - sourceBricks[0].open) || 1);
    const doubleTol = Math.max(0.05, Number(p.doubleToleranceBricks ?? 0.6)) * safeBox;
    const maxBrokenLines = Math.max(1, Math.min(15, Math.floor(Number(p.maxBrokenLines ?? 4))));

    const showLiveLevels = p.showLiveLevels !== false;
    const showStructureLabels = Boolean(p.showStructureLabels);
    const showBreakoutLines = p.showBreakoutLines !== false;
    const showBreakoutSignals = p.showBreakoutSignals !== false;
    const showLiveChannel = Boolean(p.showLiveChannel);
    const showPriceLines = p.showPriceLines !== false;
    const colorBreakoutBricks = Boolean(p.colorBreakoutBricks);

    const bullColor = p.bullColor || '#089981';
    const bearColor = p.bearColor || '#f23645';
    const channelColor = p.channelColor || '#2962ff';

    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceBricks.length === displayBars.length &&
      sourceBricks[0]?.time === displayBars[0]?.time &&
      sourceBricks.at(-1)?.close === displayBars.at(-1)?.close;

    let currentDir = sourceBricks[0].close >= sourceBricks[0].open ? 1 : -1;
    let runCount = 1;

    let prevSwingHigh = null;
    let prevSwingLow = null;
    let activeRes = null;
    let activeSup = null;
    let biasDir = currentDir;

    const swingEvents = [];
    const breakoutEvents = [];
    const brickStates = [];
    const breakoutBrickTimes = new Map();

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
          if (runCount >= minSwingBricks) {
            const turnIdx = i - 1;
            const turnBrick = sourceBricks[turnIdx];
            const turnRealTime = turnBrick.realTime ?? turnBrick.time;

            if (currentDir === 1) {
              const shPrice = Math.max(turnBrick.open, turnBrick.close);
              let tag = 'High';
              if (prevSwingHigh) {
                tag =
                  Math.abs(shPrice - prevSwingHigh.price) <= doubleTol
                    ? 'DT'
                    : shPrice > prevSwingHigh.price
                      ? 'HH'
                      : 'LH';
              }
              const shObj = {
                type: 'high',
                idx: turnIdx,
                time: turnBrick.time,
                realTime: turnRealTime,
                price: shPrice,
                tag,
              };
              swingEvents.push(shObj);
              prevSwingHigh = shObj;
              activeRes = shObj;
            } else {
              const slPrice = Math.min(turnBrick.open, turnBrick.close);
              let tag = 'Low';
              if (prevSwingLow) {
                tag =
                  Math.abs(slPrice - prevSwingLow.price) <= doubleTol
                    ? 'DB'
                    : slPrice > prevSwingLow.price
                      ? 'HL'
                      : 'LL';
              }
              const slObj = {
                type: 'low',
                idx: turnIdx,
                time: turnBrick.time,
                realTime: turnRealTime,
                price: slPrice,
                tag,
              };
              swingEvents.push(slObj);
              prevSwingLow = slObj;
              activeSup = slObj;
            }
          }
          currentDir = dir;
          runCount = 1;
        }
      }

      if (activeRes && dir === 1 && bHigh > activeRes.price + safeBox * 0.05) {
        biasDir = 1;
        breakoutEvents.push({
          dir: 1,
          level: activeRes.price,
          fromIdx: activeRes.idx,
          fromRealTime: activeRes.realTime,
          toIdx: i,
          toRealTime: bRealTime,
        });
        if (colorBreakoutBricks) {
          breakoutBrickTimes.set(bRealTime, bullColor);
        }
        activeRes = null;
      }

      if (activeSup && dir === -1 && bLow < activeSup.price - safeBox * 0.05) {
        biasDir = -1;
        breakoutEvents.push({
          dir: -1,
          level: activeSup.price,
          fromIdx: activeSup.idx,
          fromRealTime: activeSup.realTime,
          toIdx: i,
          toRealTime: bRealTime,
        });
        if (colorBreakoutBricks) {
          breakoutBrickTimes.set(bRealTime, bearColor);
        }
        activeSup = null;
      }

      const resRef = activeRes?.price ?? prevSwingHigh?.price ?? bHigh;
      const supRef = activeSup?.price ?? prevSwingLow?.price ?? bLow;

      brickStates.push({
        time: b.time,
        realTime: bRealTime,
        dir: biasDir,
        resLevel: activeRes?.price ?? null,
        supLevel: activeSup?.price ?? null,
        refValue: biasDir === 1 ? resRef : supRef,
      });
    }

    const markers = [];
    const resolveDisplayTime = (idx, realTime) => {
      if (isDirectMatch) return displayBars[idx]?.time ?? displayBars.at(-1).time;
      const barIdx = findBarIndexAtOrBefore(displayBars, realTime);
      return displayBars[barIdx]?.time ?? displayBars.at(-1).time;
    };

    if (showStructureLabels) {
      for (const sw of swingEvents) {
        const t = resolveDisplayTime(sw.idx, sw.realTime);
        const isHigh = sw.type === 'high';
        markers.push({
          time: t,
          position: isHigh ? 'aboveBar' : 'belowBar',
          color: isHigh ? bearColor : bullColor,
          shape: 'circle',
          text: sw.tag,
          size: 0.8,
        });
      }
    }

    if (showBreakoutSignals) {
      for (const ev of breakoutEvents) {
        const t = resolveDisplayTime(ev.toIdx, ev.toRealTime);
        markers.push({
          time: t,
          position: ev.dir === 1 ? 'belowBar' : 'aboveBar',
          color: ev.dir === 1 ? bullColor : bearColor,
          shape: ev.dir === 1 ? 'arrowUp' : 'arrowDown',
          text: ev.dir === 1 ? 'BUY' : 'SELL',
          size: 1,
        });
      }
    }

    const zones = [];
    const lastBarIdx = displayBars.length - 1;

    if (showBreakoutLines) {
      const recentBreakouts = breakoutEvents.slice(-maxBrokenLines);
      for (const ev of recentBreakouts) {
        const startIdx = isDirectMatch
          ? ev.fromIdx
          : findBarIndexAtOrBefore(displayBars, ev.fromRealTime);
        const endIdx = isDirectMatch
          ? ev.toIdx
          : findBarIndexAtOrBefore(displayBars, ev.toRealTime);
        if (endIdx < startIdx) continue;

        const col = ev.dir === 1 ? bullColor : bearColor;
        zones.push({
          x1: displayBars[startIdx].time,
          x2: displayBars[endIdx].time,
          extendToRightEdge: false,
          pTop: ev.level,
          pBot: ev.level,
          fillColor: null,
          lineColor: hexToRgba(col, 0.85),
          lineWidth: 1.6,
          dashed: true,
          showBorder: false,
          showTop: true,
          showBot: false,
          showMid: false,
          label: `${ev.dir === 1 ? 'BO ↑' : 'BD ↓'} ${formatCompactPrice(ev.level)}`,
          labelPos: ev.dir === 1 ? 'above' : 'below',
          labelColor: col,
        });
      }
    }

    // Clear live horizontal Breakout / Breakdown rays from active swing bricks to right edge
    if (showLiveLevels) {
      if (activeRes) {
        const startIdx = isDirectMatch
          ? activeRes.idx
          : findBarIndexAtOrBefore(displayBars, activeRes.realTime);
        zones.push({
          x1: displayBars[startIdx].time,
          x2: displayBars[lastBarIdx].time,
          extendToRightEdge: true,
          pTop: activeRes.price,
          pBot: activeRes.price,
          fillColor: null,
          lineColor: hexToRgba(bullColor, 0.95),
          lineWidth: 2,
          dashed: true,
          showBorder: false,
          showTop: true,
          showBot: false,
          showMid: false,
          label: `Breakout ↑ ${formatCompactPrice(activeRes.price)}`,
          labelPos: 'above',
          labelColor: bullColor,
        });
      }
      if (activeSup) {
        const startIdx = isDirectMatch
          ? activeSup.idx
          : findBarIndexAtOrBefore(displayBars, activeSup.realTime);
        zones.push({
          x1: displayBars[startIdx].time,
          x2: displayBars[lastBarIdx].time,
          extendToRightEdge: true,
          pTop: activeSup.price,
          pBot: activeSup.price,
          fillColor: null,
          lineColor: hexToRgba(bearColor, 0.95),
          lineWidth: 2,
          dashed: true,
          showBorder: false,
          showTop: true,
          showBot: false,
          showMid: false,
          label: `Breakdown ↓ ${formatCompactPrice(activeSup.price)}`,
          labelPos: 'below',
          labelColor: bearColor,
        });
      }
    }

    if (showLiveChannel && activeRes && activeSup && activeRes.price > activeSup.price) {
      const boxStartReal = Math.min(activeRes.realTime, activeSup.realTime);
      const startIdx = isDirectMatch
        ? Math.min(activeRes.idx, activeSup.idx)
        : findBarIndexAtOrBefore(displayBars, boxStartReal);
      zones.push({
        x1: displayBars[startIdx].time,
        x2: displayBars[lastBarIdx].time,
        extendToRightEdge: true,
        pTop: activeRes.price,
        pBot: activeSup.price,
        fillColor: hexToRgba(channelColor, 0.08),
        lineColor: hexToRgba(channelColor, 0.45),
        lineWidth: 1,
        dashed: true,
        showBorder: false,
        showTop: false,
        showBot: false,
        showMid: false,
      });
    }

    const priceLines = [];
    if (showPriceLines) {
      if (activeRes) {
        priceLines.push({
          price: activeRes.price,
          color: hexToRgba(bullColor, 0.9),
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: 'Breakout ↑',
        });
      }
      if (activeSup) {
        priceLines.push({
          price: activeSup.price,
          color: hexToRgba(bearColor, 0.9),
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: 'Breakdown ↓',
        });
      }
    }

    const projected = isDirectMatch
      ? brickStates.map((st) => ({
          time: st.time,
          realTime: st.realTime,
          dir: st.dir,
          value: st.refValue,
          resLevel: st.resLevel,
          supLevel: st.supLevel,
        }))
      : projectRenkoPointsToBars(brickStates, displayBars, (st, bar) => ({
          time: bar.time,
          realTime: bar.realTime ?? bar.time,
          dir: st.dir,
          value: st.refValue,
          resLevel: st.resLevel,
          supLevel: st.supLevel,
        }));

    const legendMap = new Map();
    const barColors = colorBreakoutBricks && breakoutBrickTimes.size > 0 ? new Map() : null;

    for (const pt of projected) {
      const biasTxt = pt.dir === 1 ? 'BULL BO' : 'BEAR BD';
      const upTxt = Number.isFinite(pt.resLevel) ? `Up > ${formatCompactPrice(pt.resLevel)}` : '';
      const dnTxt = Number.isFinite(pt.supLevel) ? `Dn < ${formatCompactPrice(pt.supLevel)}` : '';
      const lvls = [upTxt, dnTxt].filter(Boolean).join(' · ');

      legendMap.set(pt.time, {
        value: pt.value,
        direction: pt.dir,
        resLevel: pt.resLevel,
        supLevel: pt.supLevel,
        alignmentText: pt.dir === 1 ? 'BO ↑' : 'BD ↓',
        displayText: lvls ? `${biasTxt} · ${lvls}` : biasTxt,
      });

      if (barColors && breakoutBrickTimes.has(pt.realTime)) {
        barColors.set(pt.time, breakoutBrickTimes.get(pt.realTime));
      }
    }

    const latestPt = projected.at(-1);
    const latestSummary = latestPt
      ? {
          value: latestPt.value,
          direction: latestPt.dir,
          resLevel: latestPt.resLevel,
          supLevel: latestPt.supLevel,
          alignmentText: latestPt.dir === 1 ? 'BO ↑' : 'BD ↓',
          displayText: [
            latestPt.dir === 1 ? 'BULL BO' : 'BEAR BD',
            Number.isFinite(latestPt.resLevel) ? `Up > ${formatCompactPrice(latestPt.resLevel)}` : '',
            Number.isFinite(latestPt.supLevel) ? `Dn < ${formatCompactPrice(latestPt.supLevel)}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
        }
      : null;

    return {
      lines: [],
      markers,
      zones,
      priceLines,
      barColors,
      legendMap,
      latestSummary,
      renkoInfo: buildResolvedRenkoInfo(renkoOpts, renkoResult),
    };
  },
};
