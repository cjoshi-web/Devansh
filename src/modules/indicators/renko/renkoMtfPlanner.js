/**
 * MTF Renko Matrix, Brick Progress & Auto SL/Target Planner (Overlay on Candlesticks)
 *
 * Combines 7-Timeframe Renko Trend Alignment with Live Execution Levels:
 *   1. Auto SL (2-Brick Reversal), Target 1 (+NB), and Target 2 (+MB) price lines
 *      projected onto Candlesticks + optional historical Trailing SL line.
 *   2. Multi-Timeframe Renko Alignment Matrix (e.g. 1m, 5m, 15m, 30m, 1h, 1D, 1W)
 *      with run counts & overall Bull/Bear Confluence score.
 *   3. Live Brick Progress Gauge (% completion toward next brick & pts to SL).
 */

import { formatTimeframeCode, getIndicatorTimeframeOptions } from '../../../core/timeframes.js';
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

function getLatestBrickMetrics(sourceBricks, boxMode, boxSize, pctValue) {
  if (!Array.isArray(sourceBricks) || sourceBricks.length === 0) return null;
  const safeBox = Math.max(0.0001, Number(boxSize) || 1);
  const pctFrac = Math.max(0.0002, Math.min(0.5, (Number(pctValue) || 0.25) / 100));
  const isComp = boxMode === 'pct_compounding';

  const last = sourceBricks[sourceBricks.length - 1];
  const dir = last.close >= last.open ? 1 : -1;
  let runCount = 1;
  for (let i = sourceBricks.length - 2; i >= 0; i--) {
    const d = sourceBricks[i].close >= sourceBricks[i].open ? 1 : -1;
    if (d === dir) runCount++;
    else break;
  }

  const brickLow = Math.min(last.open, last.close);
  const brickHigh = Math.max(last.open, last.close);

  let slLevel;
  let contLevel;
  let brickBase;
  if (dir === 1) {
    brickBase = brickLow;
    slLevel = isComp ? brickLow * (1 - pctFrac) : brickLow - safeBox;
    contLevel = isComp ? brickHigh * (1 + pctFrac) : brickHigh + safeBox;
  } else {
    brickBase = brickHigh;
    slLevel = isComp ? brickHigh * (1 + pctFrac) : brickHigh + safeBox;
    contLevel = isComp ? brickLow * (1 - pctFrac) : brickLow - safeBox;
  }

  return {
    dir,
    runCount,
    brickLow,
    brickHigh,
    brickBase,
    slLevel,
    contLevel,
    lastClose: last.close,
    boxSize: safeBox,
  };
}

function projectTrailingSL(sourceBricks, displayBars, boxMode, boxSize, pctValue) {
  if (!sourceBricks.length || !displayBars.length) return [];
  const safeBox = Math.max(0.0001, Number(boxSize) || 1);
  const pctFrac = Math.max(0.0002, Math.min(0.5, (Number(pctValue) || 0.25) / 100));
  const isComp = boxMode === 'pct_compounding';

  const states = sourceBricks.map((b) => {
    const dir = b.close >= b.open ? 1 : -1;
    const low = Math.min(b.open, b.close);
    const high = Math.max(b.open, b.close);
    const sl =
      dir === 1
        ? isComp
          ? low * (1 - pctFrac)
          : low - safeBox
        : isComp
          ? high * (1 + pctFrac)
          : high + safeBox;
    return { realTime: b.realTime ?? b.time, dir, sl };
  });

  return projectRenkoPointsToBars(states, displayBars, (st, bar) => ({
    time: bar.time,
    dir: st.dir,
    value: st.sl,
  }));
}

export const renkoMtfPlannerIndicator = {
  id: 'renko_mtf_planner',
  name: 'Renko Bias Dashboard',
  shortName: 'Renko Bias',
  category: 'Renko & Volatility',
  description: 'Multi-Timeframe Renko Bias Dashboard, Live Brick Progress gauge & Auto SL / T1 / T2 levels',
  defaultParams: {
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
    tf1: '1m',
    tf2: '5m',
    tf3: '15m',
    tf4: '30m',
    tf5: '1h',
    tf6: '1d',
    tf7: '1wk',
    target1Bricks: 2,
    target2Bricks: 4,
    showMatrixHud: true,
    showTradeLevels: true,
    showTrailingSL: true,
    showTargetZone: true,
    bullColor: '#089981',
    bearColor: '#f23645',
    targetColor: '#2962ff',
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Execution Timeframe',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    ...createRenkoSizingSchema(),
    {
      key: 'target1Bricks',
      label: 'Target 1 (Bricks)',
      type: 'number',
      min: 1,
      max: 15,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'target2Bricks',
      label: 'Target 2 (Bricks)',
      type: 'number',
      min: 2,
      max: 30,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'tf1',
      label: 'Matrix TF 1',
      type: 'timeframe',
      tab: 'MTF Matrix',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf2',
      label: 'Matrix TF 2',
      type: 'timeframe',
      tab: 'MTF Matrix',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf3',
      label: 'Matrix TF 3',
      type: 'timeframe',
      tab: 'MTF Matrix',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf4',
      label: 'Matrix TF 4',
      type: 'timeframe',
      tab: 'MTF Matrix',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf5',
      label: 'Matrix TF 5',
      type: 'timeframe',
      tab: 'MTF Matrix',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf6',
      label: 'Matrix TF 6',
      type: 'timeframe',
      tab: 'MTF Matrix',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf7',
      label: 'Matrix TF 7',
      type: 'timeframe',
      tab: 'MTF Matrix',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'showMatrixHud',
      label: 'Show MTF Matrix & Progress HUD',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showTradeLevels',
      label: 'Show Auto SL / T1 / T2 Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showTrailingSL',
      label: 'Show Trailing SL Line on Candles',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showTargetZone',
      label: 'Shade Target 1 Zone',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish / SL Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'targetColor',
      label: 'Target Lines Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  getRequiredTimeframes(params = {}, chartInterval) {
    const slots = [
      params.timeframe,
      params.tf1,
      params.tf2,
      params.tf3,
      params.tf4,
      params.tf5,
      params.tf6,
      params.tf7,
    ];
    return [...new Set(slots.filter((tf) => tf && tf !== 'chart' && tf !== chartInterval))];
  },

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || 'chart';
    const renkoOpts = extractRenkoOpts(params);

    const execRenko =
      typeof context.buildRenkoForIndicator === 'function'
        ? context.buildRenkoForIndicator(tf, renkoOpts)
        : { bars: context.renkoBars || [], boxSize: 0, atrValue: 0 };

    const execBricks = execRenko?.bars || [];
    const effBoxMode = execRenko?.boxMode || renkoOpts.boxMode;
    const effPctValue = execRenko?.pctValue ?? renkoOpts.pctValue;
    const execMetrics = getLatestBrickMetrics(
      execBricks,
      effBoxMode,
      execRenko?.boxSize,
      effPctValue
    );

    if (!execMetrics) {
      return {
        lines: [],
        markers: [],
        zones: [],
        priceLines: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: buildResolvedRenkoInfo(renkoOpts, execRenko),
      };
    }

    const showMatrixHud = params.showMatrixHud !== false;
    const showTradeLevels = params.showTradeLevels !== false;
    const showTrailingSL = params.showTrailingSL !== false;
    const showTargetZone = params.showTargetZone !== false;
    const t1Bricks = Math.max(1, Number(params.target1Bricks ?? 2));
    const t2Bricks = Math.max(t1Bricks + 1, Number(params.target2Bricks ?? 4));

    const bullColor = params.bullColor || '#089981';
    const bearColor = params.bearColor || '#f23645';
    const targetColor = params.targetColor || '#2962ff';

    const pctFrac = Math.max(0.0002, Math.min(0.5, effPctValue / 100));
    const isComp = effBoxMode === 'pct_compounding';
    const isBull = execMetrics.dir === 1;

    const target1Price = isBull
      ? isComp
        ? execMetrics.brickHigh * Math.pow(1 + pctFrac, t1Bricks)
        : execMetrics.brickHigh + t1Bricks * execMetrics.boxSize
      : isComp
        ? execMetrics.brickLow * Math.pow(1 - pctFrac, t1Bricks)
        : execMetrics.brickLow - t1Bricks * execMetrics.boxSize;

    const target2Price = isBull
      ? isComp
        ? execMetrics.brickHigh * Math.pow(1 + pctFrac, t2Bricks)
        : execMetrics.brickHigh + t2Bricks * execMetrics.boxSize
      : isComp
        ? execMetrics.brickLow * Math.pow(1 - pctFrac, t2Bricks)
        : execMetrics.brickLow - t2Bricks * execMetrics.boxSize;

    // 1. Trailing SL step line on Candlesticks
    const lines = [];
    if (showTrailingSL) {
      const pts = projectTrailingSL(
        execBricks,
        displayBars,
        effBoxMode,
        execMetrics.boxSize,
        effPctValue
      );
      let seg = null;
      let activeDir = null;
      for (const pt of pts) {
        if (activeDir !== pt.dir) {
          if (seg && seg.data.length > 0) lines.push(seg);
          seg = {
            id: `renko-mtf-sl-${lines.length}`,
            color: pt.dir === 1 ? bullColor : bearColor,
            lineWidth: 2,
            lineType: 1,
            lineStyle: 2,
            lastValueVisible: false,
            data: [],
          };
          activeDir = pt.dir;
        }
        seg.data.push({ time: pt.time, value: pt.value });
      }
      if (seg && seg.data.length > 0) lines.push(seg);
    }

    // 2. Auto Trade Levels (SL, T1, T2) as horizontal PriceLines
    const priceLines = [];
    if (showTradeLevels) {
      priceLines.push({
        price: execMetrics.slLevel,
        color: bearColor,
        lineWidth: 2,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'Renko SL',
      });
      priceLines.push({
        price: target1Price,
        color: targetColor,
        lineWidth: 1,
        lineStyle: 1,
        axisLabelVisible: true,
        title: `T1 (+${t1Bricks}B)`,
      });
      priceLines.push({
        price: target2Price,
        color: bullColor,
        lineWidth: 1,
        lineStyle: 1,
        axisLabelVisible: true,
        title: `T2 (+${t2Bricks}B)`,
      });
    }

    // 3. Subtle Target 1 Zone shading on last few candles
    const zones = [];
    if (showTargetZone && showTradeLevels) {
      const startIdx = Math.max(0, displayBars.length - 10);
      const pTop = isBull ? target1Price : execMetrics.brickLow;
      const pBot = isBull ? execMetrics.brickHigh : target1Price;
      zones.push({
        x1: displayBars[startIdx].time,
        x2: displayBars.at(-1).time,
        extendToRightEdge: true,
        pTop,
        pBot,
        pMid: (pTop + pBot) / 2,
        fillColor: hexToRgba(targetColor, 0.06),
        lineColor: 'transparent',
        lineWidth: 0,
        showTop: false,
        showBot: false,
        showMid: false,
        label: `Target Zone (+${t1Bricks}B)`,
        labelColor: targetColor,
      });
    }

    // 4. Multi-Timeframe Renko Alignment Matrix
    const tfSlots = [
      params.tf1 || '1m',
      params.tf2 || '5m',
      params.tf3 || '15m',
      params.tf4 || '30m',
      params.tf5 || '1h',
      params.tf6 || '1d',
      params.tf7 || '1wk',
    ];
    const uniqueSlots = [...new Set(tfSlots)];
    const matrixRows = [];
    let bullCount = 0;
    let validCount = 0;

    for (const slotTf of uniqueSlots) {
      const resolvedTf = slotTf === 'chart' ? context.interval : slotTf;
      const r =
        typeof context.buildRenkoForIndicator === 'function'
          ? context.buildRenkoForIndicator(slotTf, renkoOpts)
          : null;
      const m = r?.bars?.length
        ? getLatestBrickMetrics(r.bars, r.boxMode || effBoxMode, r.boxSize, r.pctValue ?? effPctValue)
        : null;

      if (m) {
        validCount++;
        if (m.dir === 1) bullCount++;
        matrixRows.push({
          tf: formatTimeframeCode(resolvedTf),
          dir: m.dir,
          runCount: m.runCount,
          boxSize: m.boxSize,
        });
      } else {
        matrixRows.push({
          tf: formatTimeframeCode(resolvedTf),
          dir: 0,
          runCount: 0,
          boxSize: 0,
        });
      }
    }

    // 5. Live Brick Progress Gauge against latest Candlestick Close
    const liveClose = displayBars.at(-1).close;
    const span = Math.abs(execMetrics.contLevel - execMetrics.brickBase) || execMetrics.boxSize;
    const rawProg = isBull
      ? ((liveClose - execMetrics.brickBase) / span) * 100
      : ((execMetrics.brickBase - liveClose) / span) * 100;
    const progressPct = Math.max(0, Math.min(100, rawProg));
    const toNextPts = isBull
      ? Math.max(0, execMetrics.contLevel - liveClose)
      : Math.max(0, liveClose - execMetrics.contLevel);
    const toSlPts = isBull
      ? Math.max(0, liveClose - execMetrics.slLevel)
      : Math.max(0, execMetrics.slLevel - liveClose);

    const alignmentBull = bullCount >= Math.ceil(Math.max(1, validCount) * 0.6);
    const alignmentBear = validCount - bullCount >= Math.ceil(Math.max(1, validCount) * 0.6);
    const alignmentText =
      validCount > 0
        ? alignmentBull
          ? `${bullCount}/${validCount} BULL`
          : alignmentBear
            ? `${validCount - bullCount}/${validCount} BEAR`
            : `${bullCount}/${validCount} MIXED`
        : 'N/A';

    const matrixData = showMatrixHud
      ? {
          execTf: formatTimeframeCode(tf === 'chart' ? context.interval : tf),
          execDir: execMetrics.dir,
          alignmentText,
          alignmentDir: alignmentBull ? 1 : alignmentBear ? -1 : 0,
          rows: matrixRows,
          progressPct,
          toNextPts,
          toSlPts,
          slLevel: execMetrics.slLevel,
          t1Level: target1Price,
          t2Level: target2Price,
        }
      : null;

    return {
      lines,
      markers: [],
      zones,
      priceLines,
      legendMap: new Map(),
      latestSummary: {
        value: execMetrics.slLevel,
        direction: execMetrics.dir,
        t1: target1Price,
        t2: target2Price,
        alignmentText,
      },
      matrixData,
      renkoInfo: buildResolvedRenkoInfo(renkoOpts, execRenko),
    };
  },
};
