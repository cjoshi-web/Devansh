/**
 * Renko Liquidity Sweep & Exhaustion Sniper (Overlay on Candlesticks)
 *
 * Combines Candlestick wicks & time-elapsed intelligence with Renko structure:
 *   1. Liquidity Sweep / Stop-Hunt Detector: Detects candle wicks piercing
 *      recent Renko swing highs/lows and closing back inside (Bull/Bear Traps).
 *   2. Time-vs-Brick Exhaustion: Tracks candles-per-brick; warns when an
 *      extended Renko run stalls for N+ candles at an extreme.
 *   3. Impulse Surge Zones: Highlights rapid multi-brick candles (institutional
 *      expansion) directly on the Candlestick chart.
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

function buildCandleIndexMap(candles) {
  const map = new Map();
  for (let i = 0; i < candles.length; i++) {
    map.set(candles[i].time, i);
  }
  return map;
}

export const renkoSweepExhaustionIndicator = {
  id: 'renko_sweep_exhaustion',
  name: 'Renko Sweep & Exhaustion',
  shortName: 'Sweep/Exh',
  category: 'Renko & Volatility',
  description: 'Detects Candlestick wick traps at Renko extremes, stalled brick exhaustion & impulse surges',
  defaultParams: {
    timeframe: 'chart',
    renkoBoxMode: 'atr',
    renkoAtrLength: 5,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
    showSweeps: true,
    wickRatioPct: 35,
    showExhaustion: true,
    minRunBricks: 3,
    stallCandles: 6,
    showSurgeZones: true,
    surgeBricks: 2,
    bullColor: '#089981',
    bearColor: '#f23645',
    warnColor: '#f59e0b',
    surgeColor: '#2962ff',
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
      key: 'wickRatioPct',
      label: 'Min Rejection Wick (%)',
      type: 'number',
      min: 10,
      max: 80,
      step: 5,
      tab: 'Inputs',
    },
    {
      key: 'minRunBricks',
      label: 'Exhaustion Min Brick Run',
      type: 'number',
      min: 2,
      max: 15,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'stallCandles',
      label: 'Exhaustion Stall Candles',
      type: 'number',
      min: 3,
      max: 30,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'surgeBricks',
      label: 'Surge Min Bricks / Candle',
      type: 'number',
      min: 2,
      max: 10,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'showSweeps',
      label: 'Show Liquidity Sweep Traps',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showExhaustion',
      label: 'Show Brick Exhaustion Warnings',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSurgeZones',
      label: 'Show Impulse Surge Zones',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish Trap Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish Trap Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'warnColor',
      label: 'Exhaustion Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'surgeColor',
      label: 'Impulse Surge Color',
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
    const sourceCandles =
      typeof context.getCandlesForTimeframe === 'function'
        ? context.getCandlesForTimeframe(tf)
        : context.rawCandles || displayBars;

    if (!Array.isArray(sourceBricks) || sourceBricks.length < 3 || !sourceCandles?.length) {
      return {
        lines: [],
        markers: [],
        zones: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: { ...renkoOpts, boxSize: renkoResult?.boxSize || 0, atrValue: renkoResult?.atrValue || 0 },
      };
    }

    const showSweeps = params.showSweeps !== false;
    const showExhaustion = params.showExhaustion !== false;
    const showSurgeZones = params.showSurgeZones !== false;
    const wickRatio = Math.max(0.1, Math.min(0.85, Number(params.wickRatioPct ?? 35) / 100));
    const minRunBricks = Math.max(2, Number(params.minRunBricks ?? 3));
    const stallCandles = Math.max(3, Number(params.stallCandles ?? 6));
    const surgeBricks = Math.max(2, Number(params.surgeBricks ?? 2));

    const bullColor = params.bullColor || '#089981';
    const bearColor = params.bearColor || '#f23645';
    const warnColor = params.warnColor || '#f59e0b';
    const surgeColor = params.surgeColor || '#2962ff';

    const candleIdxMap = buildCandleIndexMap(sourceCandles);
    const markers = [];
    const zones = [];
    const legendMap = new Map();

    // 1. Track Swing Extremes, Run Lengths, Candles-per-Brick & Surges across sourceBricks
    const brickMeta = [];
    let runDir = 0;
    let runCount = 0;
    let lastSwingHigh = null;
    let lastSwingLow = null;

    // Group bricks per underlying candle time for Impulse Surge detection
    const candleBrickGroups = new Map();

    for (let i = 0; i < sourceBricks.length; i++) {
      const b = sourceBricks[i];
      const dir = b.close >= b.open ? 1 : -1;
      const rt = b.realTime ?? b.time;
      const cIdx = candleIdxMap.has(rt) ? candleIdxMap.get(rt) : i;
      const prevCIdx = i > 0 ? brickMeta[i - 1].cIdx : cIdx;
      const candlesElapsed = Math.max(0, cIdx - prevCIdx);

      if (dir === runDir) {
        runCount++;
      } else {
        if (i > 0) {
          const extreme = sourceBricks[i - 1];
          if (runDir === 1) {
            lastSwingHigh = extreme.high;
          } else if (runDir === -1) {
            lastSwingLow = extreme.low;
          }
        }
        runDir = dir;
        runCount = 1;
      }

      brickMeta.push({
        realTime: rt,
        dir,
        runCount,
        candlesElapsed,
        cIdx,
        swingHigh: lastSwingHigh,
        swingLow: lastSwingLow,
        high: Math.max(b.open, b.close),
        low: Math.min(b.open, b.close),
      });

      if (!candleBrickGroups.has(rt)) {
        candleBrickGroups.set(rt, []);
      }
      candleBrickGroups.get(rt).push({ dir, high: Math.max(b.open, b.close), low: Math.min(b.open, b.close) });
    }

    // 2. Impulse Surge Zones (Candles that generated >= surgeBricks Renko bricks)
    if (showSurgeZones) {
      const surgeList = [];
      for (const [rt, grp] of candleBrickGroups.entries()) {
        if (grp.length < surgeBricks) continue;
        const startIdx = findBarIndexAtOrBefore(displayBars, rt);
        const endIdx = Math.min(displayBars.length - 1, startIdx + 8);
        const pTop = Math.max(...grp.map((g) => g.high));
        const pBot = Math.min(...grp.map((g) => g.low));
        const dominantDir = grp.at(-1).dir;
        surgeList.push({
          x1: displayBars[startIdx].time,
          x2: displayBars[endIdx].time,
          pTop,
          pBot,
          pMid: (pTop + pBot) / 2,
          fillColor: hexToRgba(surgeColor, 0.14),
          lineColor: hexToRgba(surgeColor, 0.7),
          lineWidth: 1,
          dashed: true,
          showTop: true,
          showBot: true,
          showMid: false,
          label: `Surge ${dominantDir === 1 ? '↑' : '↓'}${grp.length}B`,
          labelColor: surgeColor,
        });
      }
      // Keep last 5 surge zones to avoid clutter
      zones.push(...surgeList.slice(-5));
    }

    // 3. Exhaustion Warnings (brick stalled after run >= minRunBricks)
    if (showExhaustion) {
      let lastExhBarIdx = -10;
      for (let i = 1; i < brickMeta.length; i++) {
        const prev = brickMeta[i - 1];
        const curr = brickMeta[i];
        if (prev.runCount >= minRunBricks && curr.candlesElapsed >= stallCandles) {
          const barIdx = findBarIndexAtOrBefore(displayBars, curr.realTime);
          if (barIdx - lastExhBarIdx >= 4) {
            lastExhBarIdx = barIdx;
            const isUpRun = prev.dir === 1;
            markers.push({
              time: displayBars[barIdx].time,
              position: isUpRun ? 'aboveBar' : 'belowBar',
              color: warnColor,
              shape: 'circle',
              text: `Exh (${curr.candlesElapsed}c)`,
              size: 1,
            });
          }
        }
      }

      // Check live ongoing stall at the final candle
      const lastBrick = brickMeta.at(-1);
      const liveCandlesElapsed = (sourceCandles.length - 1) - lastBrick.cIdx;
      if (lastBrick.runCount >= minRunBricks && liveCandlesElapsed >= stallCandles) {
        const lastBarIdx = displayBars.length - 1;
        if (lastBarIdx - lastExhBarIdx >= 3) {
          const isUpRun = lastBrick.dir === 1;
          markers.push({
            time: displayBars[lastBarIdx].time,
            position: isUpRun ? 'aboveBar' : 'belowBar',
            color: warnColor,
            shape: 'circle',
            text: `Live Exh (${liveCandlesElapsed}c)`,
            size: 1,
          });
        }
      }
    }

    // 4. Liquidity Sweep / Wick Trap Detection across Candlesticks
    let lastSweepLabel = 'None';
    let ptr = -1;
    let lastBullSweepIdx = -10;
    let lastBearSweepIdx = -10;
    const sweepZones = [];

    for (let k = 0; k < displayBars.length; k++) {
      const bar = displayBars[k];
      const barRt = bar.realTime ?? bar.time;
      while (ptr + 1 < brickMeta.length && brickMeta[ptr + 1].realTime <= barRt) {
        ptr++;
      }
      if (ptr < 0) continue;

      const meta = brickMeta[ptr];
      const pace =
        meta.candlesElapsed >= stallCandles
          ? `Stalled (${meta.candlesElapsed}c)`
          : meta.candlesElapsed === 0
            ? 'Surge'
            : `${meta.candlesElapsed}c/B`;

      legendMap.set(bar.time, {
        value: bar.close,
        direction: meta.dir,
        displayText: `Run ${meta.dir === 1 ? '↑' : '↓'}${meta.runCount} · ${pace}`,
      });

      if (!showSweeps) continue;
      const range = bar.high - bar.low;
      if (!(range > 0)) continue;

      const upperWick = bar.high - Math.max(bar.open, bar.close);
      const lowerWick = Math.min(bar.open, bar.close) - bar.low;

      // Top Liquidity Sweep (Bear Trap / Bullish Reversal Trap at top? No: Bull Trap -> Price sweeps Swing High & closes back below -> Bearish!)
      if (
        Number.isFinite(meta.swingHigh) &&
        bar.high > meta.swingHigh &&
        bar.close <= meta.swingHigh &&
        upperWick / range >= wickRatio &&
        k - lastBearSweepIdx >= 4
      ) {
        lastBearSweepIdx = k;
        lastSweepLabel = 'Top Sweep ↓';
        markers.push({
          time: bar.time,
          position: 'aboveBar',
          color: bearColor,
          shape: 'arrowDown',
          text: 'Sweep ↓',
          size: 1,
        });
        const endIdx = Math.min(displayBars.length - 1, k + 5);
        sweepZones.push({
          x1: bar.time,
          x2: displayBars[endIdx].time,
          pTop: bar.high,
          pBot: meta.swingHigh,
          pMid: meta.swingHigh,
          fillColor: hexToRgba(bearColor, 0.14),
          lineColor: hexToRgba(bearColor, 0.85),
          lineWidth: 1,
          dashed: true,
          showTop: false,
          showBot: true,
          showMid: false,
          label: 'Sweep ↓',
          labelColor: bearColor,
        });
      }

      // Bottom Liquidity Sweep (Bear Trap -> Price sweeps Swing Low & closes back above -> Bullish!)
      if (
        Number.isFinite(meta.swingLow) &&
        bar.low < meta.swingLow &&
        bar.close >= meta.swingLow &&
        lowerWick / range >= wickRatio &&
        k - lastBullSweepIdx >= 4
      ) {
        lastBullSweepIdx = k;
        lastSweepLabel = 'Bot Sweep ↑';
        markers.push({
          time: bar.time,
          position: 'belowBar',
          color: bullColor,
          shape: 'arrowUp',
          text: 'Sweep ↑',
          size: 1,
        });
        const endIdx = Math.min(displayBars.length - 1, k + 5);
        sweepZones.push({
          x1: bar.time,
          x2: displayBars[endIdx].time,
          pTop: meta.swingLow,
          pBot: bar.low,
          pMid: meta.swingLow,
          fillColor: hexToRgba(bullColor, 0.14),
          lineColor: hexToRgba(bullColor, 0.85),
          lineWidth: 1,
          dashed: true,
          showTop: true,
          showBot: false,
          showMid: false,
          label: 'Sweep ↑',
          labelColor: bullColor,
        });
      }
    }

    zones.push(...sweepZones.slice(-6));

    const lastBrick = brickMeta.at(-1);
    const liveStall = (sourceCandles.length - 1) - lastBrick.cIdx;
    const livePace =
      liveStall >= stallCandles
        ? `Stalled ${liveStall}c`
        : lastBrick.candlesElapsed === 0
          ? 'Impulse Surge'
          : `${Math.max(1, liveStall)}c live`;

    const latestSummary = {
      value: displayBars.at(-1).close,
      direction: lastBrick.dir,
      displayText: `Run ${lastBrick.dir === 1 ? '↑' : '↓'}${lastBrick.runCount} · ${livePace}${lastSweepLabel !== 'None' ? ` · ${lastSweepLabel}` : ''}`,
    };

    return {
      lines: [],
      markers,
      zones,
      legendMap,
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
