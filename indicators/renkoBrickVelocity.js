/**
 * Renko Brick Velocity / Brick Speed Indicator (Time-per-Brick Overlay)
 *
 * Renko removes time from the X-axis, hiding whether a brick took 2 minutes or
 * 2 hours to form. This indicator measures trading time per brick to detect:
 *   1. High Velocity Institutional Momentum Bursts (>= N consecutive fast bricks)
 *   2. Slow / Weak Trend Exhaustion (bricks taking much longer than rolling median)
 *   3. Bottom-Pane Velocity Speed Histogram Strip overlaid cleanly on both Renko & Candlesticks
 */

import { getIndicatorTimeframeOptions, getStepSeconds } from '../js/timeframes.js';

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#00bcd4').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(0, 188, 212, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function formatDuration(seconds) {
  const s = Math.max(1, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h < 24) return remM > 0 ? `${h}h${remM}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d`;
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

function computeRollingMedian(arr, idx, windowLen) {
  const start = Math.max(0, idx - windowLen + 1);
  const slice = [];
  for (let i = start; i <= idx; i++) {
    slice.push(arr[i]);
  }
  slice.sort((a, b) => a - b);
  const mid = slice.length >> 1;
  return slice.length % 2 === 1 ? slice[mid] : (slice[mid - 1] + slice[mid]) / 2;
}

export const renkoBrickVelocityIndicator = {
  id: 'renko_brick_velocity',
  name: 'Renko Brick Velocity (Speed)',
  shortName: 'Brick Velocity',
  category: 'Renko & Volatility',
  description: 'Time-per-Brick speed overlay detecting Institutional Momentum bursts vs slow Weak Trends',
  defaultParams: {
    timeframe: 'chart',
    renkoBoxMode: 'atr',
    renkoAtrLength: 5,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
    lookbackBricks: 20,
    fastRatio: 0.65,
    slowRatio: 2.4,
    burstMinBricks: 3,
    showVelocityStrip: true,
    showMomentumBursts: true,
    showSlowWarnings: true,
    colorBarsByVelocity: false,
    fastBullColor: '#00bfa5',
    fastBearColor: '#ff4081',
    slowColor: '#94a3b8',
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
      key: 'lookbackBricks',
      label: 'Median Speed Lookback (Bricks)',
      type: 'number',
      min: 5,
      max: 60,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'burstMinBricks',
      label: 'Min Fast Bricks for Momentum Burst',
      type: 'number',
      min: 2,
      max: 10,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'fastRatio',
      label: 'Fast Brick Threshold (x Median)',
      type: 'number',
      min: 0.2,
      max: 0.95,
      step: 0.05,
      tab: 'Inputs',
    },
    {
      key: 'slowRatio',
      label: 'Slow / Weak Threshold (x Median)',
      type: 'number',
      min: 1.5,
      max: 8,
      step: 0.1,
      tab: 'Inputs',
    },
    {
      key: 'showVelocityStrip',
      label: 'Show Speed Histogram Strip (Bottom)',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showMomentumBursts',
      label: 'Show Institutional Momentum Burst Zones',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSlowWarnings',
      label: 'Show Slow / Weak Trend Markers',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'colorBarsByVelocity',
      label: 'Color Chart Bars by Velocity',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'fastBullColor',
      label: 'Fast Bull Momentum Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'fastBearColor',
      label: 'Fast Bear Momentum Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'slowColor',
      label: 'Slow / Weak Brick Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return {
        lines: [],
        markers: [],
        zones: [],
        velocityBars: [],
        legendMap: new Map(),
        latestSummary: null,
      };
    }

    const tf = params.timeframe || 'chart';
    const resolvedTf = tf === 'chart' ? context.interval || '15m' : tf;
    const baseStepSec = Math.max(60, getStepSeconds(resolvedTf));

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
    if (!Array.isArray(sourceBricks) || sourceBricks.length < 3) {
      return {
        lines: [],
        markers: [],
        zones: [],
        velocityBars: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: { ...renkoOpts, boxSize: renkoResult?.boxSize || 0, atrValue: renkoResult?.atrValue || 0 },
      };
    }

    const lookbackBricks = Math.max(5, Math.min(60, Math.floor(Number(params.lookbackBricks ?? 20))));
    const fastRatio = Math.max(0.15, Math.min(0.95, Number(params.fastRatio ?? 0.65)));
    const slowRatio = Math.max(1.5, Math.min(10, Number(params.slowRatio ?? 2.4)));
    const burstMinBricks = Math.max(2, Math.min(10, Math.floor(Number(params.burstMinBricks ?? 3))));

    const showVelocityStrip = params.showVelocityStrip !== false;
    const showMomentumBursts = params.showMomentumBursts !== false;
    const showSlowWarnings = params.showSlowWarnings !== false;
    const colorBarsByVelocity = Boolean(params.colorBarsByVelocity);

    const fastBullColor = params.fastBullColor || '#00bfa5';
    const fastBearColor = params.fastBearColor || '#ff4081';
    const slowColor = params.slowColor || '#94a3b8';

    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceBricks.length === displayBars.length &&
      sourceBricks[0]?.time === displayBars[0]?.time &&
      sourceBricks.at(-1)?.close === displayBars.at(-1)?.close;

    // 1. Compute trading-time seconds per brick (avoids overnight/weekend gap distortion!)
    const sameTimeCounts = new Map();
    for (const b of sourceBricks) {
      const rt = b.realTime ?? b.time;
      sameTimeCounts.set(rt, (sameTimeCounts.get(rt) || 0) + 1);
    }

    const tradingDurations = sourceBricks.map((b) => {
      const rt = b.realTime ?? b.time;
      const cc = Number(b.candleCount ?? 1);
      if (cc <= 0) {
        const burstCount = Math.max(2, sameTimeCounts.get(rt) || 2);
        return Math.max(1, baseStepSec / burstCount);
      }
      return Math.max(1, cc * baseStepSec);
    });

    const analyzed = sourceBricks.map((b, i) => {
      const dir = b.close >= b.open ? 1 : -1;
      const durSec = tradingDurations[i];
      const medSec = Math.max(1, computeRollingMedian(tradingDurations, i, lookbackBricks));
      const speedMult = medSec / durSec; // > 1 means faster than normal
      const isFast = durSec <= medSec * fastRatio;
      const isSlow = durSec >= medSec * slowRatio;
      const targetIdx = isDirectMatch
        ? i
        : findBarIndexAtOrBefore(displayBars, b.realTime ?? b.time);

      return {
        idx: i,
        brick: b,
        dir,
        durSec,
        medSec,
        speedMult,
        isFast,
        isSlow,
        targetIdx,
      };
    });

    // 2. Detect Institutional Momentum Bursts (consecutive fast bricks in same direction)
    const burstRuns = [];
    let runStart = -1;
    let runDir = 0;

    for (let i = 0; i < analyzed.length; i++) {
      const a = analyzed[i];
      if (a.isFast && (runStart === -1 || runDir === a.dir)) {
        if (runStart === -1) {
          runStart = i;
          runDir = a.dir;
        }
      } else {
        if (runStart !== -1 && i - runStart >= burstMinBricks) {
          burstRuns.push({ start: runStart, end: i - 1, dir: runDir });
        }
        if (a.isFast) {
          runStart = i;
          runDir = a.dir;
        } else {
          runStart = -1;
          runDir = 0;
        }
      }
    }
    if (runStart !== -1 && analyzed.length - runStart >= burstMinBricks) {
      burstRuns.push({ start: runStart, end: analyzed.length - 1, dir: runDir });
    }

    const burstBrickIndices = new Set();
    for (const r of burstRuns) {
      for (let k = r.start; k <= r.end; k++) burstBrickIndices.add(k);
    }

    const zones = [];
    const markers = [];
    const seenSlowTimes = new Set();

    if (showMomentumBursts) {
      for (const r of burstRuns.slice(-10)) {
        const firstA = analyzed[r.start];
        const lastA = analyzed[r.end];
        const x1Bar = displayBars[firstA.targetIdx];
        const x2Bar = displayBars[lastA.targetIdx];
        if (!x1Bar || !x2Bar) continue;

        let pTop = -Infinity;
        let pBot = Infinity;
        let totalDur = 0;
        for (let k = r.start; k <= r.end; k++) {
          const bk = analyzed[k].brick;
          pTop = Math.max(pTop, bk.high, bk.close, bk.open);
          pBot = Math.min(pBot, bk.low, bk.close, bk.open);
          totalDur += analyzed[k].durSec;
        }
        const count = r.end - r.start + 1;
        const color = r.dir === 1 ? fastBullColor : fastBearColor;

        zones.push({
          x1: x1Bar.time,
          x2: x2Bar.time,
          pTop,
          pBot,
          pMid: (pTop + pBot) / 2,
          fillColor: hexToRgba(color, 0.14),
          lineColor: hexToRgba(color, 0.78),
          lineWidth: 1,
          dashed: true,
          showTop: true,
          showBot: true,
          showMid: false,
          label: `Inst. ${r.dir === 1 ? '↑' : '↓'}${count}B (${formatDuration(totalDur)})`,
          labelPos: r.dir === 1 ? 'above' : 'below',
          labelColor: color,
        });

        markers.push({
          time: x1Bar.time,
          position: r.dir === 1 ? 'belowBar' : 'aboveBar',
          color,
          shape: r.dir === 1 ? 'arrowUp' : 'arrowDown',
          text: `Fast ${count}B`,
          size: 1,
        });
      }
    }

    if (showSlowWarnings) {
      for (let i = Math.max(5, analyzed.length - 120); i < analyzed.length; i++) {
        const a = analyzed[i];
        if (!a.isSlow) continue;
        const bar = displayBars[a.targetIdx];
        if (!bar || seenSlowTimes.has(bar.time)) continue;
        seenSlowTimes.add(bar.time);
        markers.push({
          time: bar.time,
          position: a.dir === 1 ? 'aboveBar' : 'belowBar',
          color: slowColor,
          shape: 'circle',
          text: `Slow ${formatDuration(a.durSec)}`,
          size: 1,
        });
      }
    }

    // 3. Build Bottom-Pane Velocity Strip + Optional Bar Colors + Legend Map
    const velocityByBarTime = new Map();
    const barColors = colorBarsByVelocity ? new Map() : null;
    const legendMap = new Map();

    for (const a of analyzed) {
      const bar = displayBars[a.targetIdx];
      if (!bar) continue;

      const isBurst = burstBrickIndices.has(a.idx);
      const ratio = Math.max(0.14, Math.min(1.0, a.speedMult / 2.6));
      const baseColor = a.dir === 1 ? fastBullColor : fastBearColor;
      const vbColor = isBurst || a.isFast
        ? hexToRgba(baseColor, isBurst ? 0.88 : 0.65)
        : a.isSlow
          ? hexToRgba(slowColor, 0.42)
          : hexToRgba(baseColor, 0.34);

      const prev = velocityByBarTime.get(bar.time);
      if (!prev || ratio > prev.ratio) {
        velocityByBarTime.set(bar.time, {
          time: bar.time,
          ratio,
          color: vbColor,
          isBurst,
          isSlow: a.isSlow,
        });
      }

      if (barColors && (isBurst || a.isFast || a.isSlow)) {
        barColors.set(bar.time, isBurst ? baseColor : a.isSlow ? slowColor : baseColor);
      }

      const tag = isBurst
        ? 'Inst. Momentum'
        : a.isFast
          ? 'Fast'
          : a.isSlow
            ? 'Weak / Slow'
            : 'Normal';
      legendMap.set(bar.time, {
        value: a.durSec,
        direction: a.isSlow ? 0 : a.dir,
        speedMult: a.speedMult,
        displayText: `${formatDuration(a.durSec)}/B · ${a.speedMult.toFixed(1)}x (${tag})`,
      });
    }

    // Forward-fill legendMap on Candlesticks so every candle shows current Renko brick velocity
    if (!isDirectMatch && legendMap.size > 0) {
      let lastInfo = null;
      for (const bar of displayBars) {
        if (legendMap.has(bar.time)) {
          lastInfo = legendMap.get(bar.time);
        } else if (lastInfo) {
          legendMap.set(bar.time, lastInfo);
        }
      }
    }

    const velocityBars = showVelocityStrip
      ? displayBars
          .map((bar) => velocityByBarTime.get(bar.time))
          .filter(Boolean)
      : [];

    const lastA = analyzed.at(-1);
    const latestSummary = lastA
      ? {
          value: lastA.durSec,
          direction: lastA.isSlow ? 0 : lastA.dir,
          speedMult: lastA.speedMult,
          displayText: `${formatDuration(lastA.durSec)}/B · ${lastA.speedMult.toFixed(1)}x (${
            burstBrickIndices.has(lastA.idx)
              ? 'Inst. Momentum'
              : lastA.isFast
                ? 'Fast'
                : lastA.isSlow
                  ? 'Weak / Slow'
                  : 'Normal'
          })`,
        }
      : null;

    return {
      lines: [],
      markers: markers.slice(-30),
      zones,
      velocityBars,
      barColors,
      legendMap,
      latestSummary,
      renkoInfo: {
        ...renkoOpts,
        boxSize: renkoResult?.boxSize || 0,
        atrValue: renkoResult?.atrValue || 0,
      },
    };
  },
};
