/**
 * Live Renko Reversal Line Indicator (for Candlesticks, Heikin Ashi & Renko)
 *
 * Projects live Renko levels onto normal Candlestick charts:
 *   1. Trailing 2-Brick Reversal Step Line (Support in Uptrend / Resistance in Downtrend)
 *   2. Live Horizontal 2-Brick Reversal Trigger Line (exact price where Renko flips)
 *   3. Live Horizontal 1-Brick Base Warning Line (early top/bottom rejection warning)
 *   4. Live Horizontal Next Continuation Brick Line
 *   5. Translucent Active Renko Brick Band across current candles
 */

import { getIndicatorTimeframeOptions } from '../../../core/timeframes.js';
import { MA_TYPE_OPTIONS } from '../shared/kisMath.js';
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
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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

function computeBrickStates(sourceBricks, boxMode, boxSize, pctValue, reversalBricks = 2) {
  const safeBox = Math.max(0.0001, Number(boxSize) || 1);
  const pctFrac = Math.max(0.0002, Math.min(0.5, (Number(pctValue) || 0.25) / 100));
  const isCompounding = boxMode === 'pct_compounding';
  const revCount = Math.max(1, Math.min(10, Math.floor(Number(reversalBricks) || 2)));

  if (!Array.isArray(sourceBricks) || sourceBricks.length === 0) return [];

  let currentDir = sourceBricks[0].close >= sourceBricks[0].open ? 1 : -1;
  let extremeVal =
    currentDir === 1
      ? Math.max(sourceBricks[0].open, sourceBricks[0].close)
      : Math.min(sourceBricks[0].open, sourceBricks[0].close);

  return sourceBricks.map((b) => {
    const brickLow = Math.min(b.open, b.close);
    const brickHigh = Math.max(b.open, b.close);

    if (currentDir === 1) {
      if (brickHigh > extremeVal) {
        extremeVal = brickHigh;
      }
    } else {
      if (brickLow < extremeVal) {
        extremeVal = brickLow;
      }
    }

    let reversalLevel;
    let contLevel;

    if (currentDir === 1) {
      reversalLevel = isCompounding
        ? extremeVal * Math.pow(1 - pctFrac, revCount)
        : extremeVal - revCount * safeBox;
      contLevel = isCompounding ? extremeVal * (1 + pctFrac) : extremeVal + safeBox;

      if (brickLow <= reversalLevel) {
        currentDir = -1;
        extremeVal = brickLow;
        reversalLevel = isCompounding
          ? extremeVal * Math.pow(1 + pctFrac, revCount)
          : extremeVal + revCount * safeBox;
        contLevel = isCompounding ? extremeVal * (1 - pctFrac) : extremeVal - safeBox;
      }
    } else {
      reversalLevel = isCompounding
        ? extremeVal * Math.pow(1 + pctFrac, revCount)
        : extremeVal + revCount * safeBox;
      contLevel = isCompounding ? extremeVal * (1 - pctFrac) : extremeVal - safeBox;

      if (brickHigh >= reversalLevel) {
        currentDir = 1;
        extremeVal = brickHigh;
        reversalLevel = isCompounding
          ? extremeVal * Math.pow(1 - pctFrac, revCount)
          : extremeVal - revCount * safeBox;
        contLevel = isCompounding ? extremeVal * (1 + pctFrac) : extremeVal + safeBox;
      }
    }

    const brickBase = currentDir === 1 ? brickLow : brickHigh;

    return {
      time: b.time,
      realTime: b.realTime ?? b.time,
      dir: currentDir,
      brickLow,
      brickHigh,
      brickBase,
      reversalLevel,
      contLevel,
    };
  });
}

function projectStatesToDisplayBars(brickStates, displayBars) {
  return projectRenkoPointsToBars(brickStates, displayBars, (st, bar) => ({
    time: bar.time,
    realTime: bar.realTime ?? bar.time,
    dir: st.dir,
    value: st.reversalLevel,
    brickBase: st.brickBase,
    contLevel: st.contLevel,
  }));
}

export const renkoReversalLineIndicator = {
  id: 'renko_reversal_line',
  name: 'Renko Line',
  shortName: 'Renko Line',
  category: 'Renko & Volatility',
  description: 'Trailing Renko line with default 2-brick reversal trigger, live continuation & flip Buy/Sell markers',
  defaultParams: {
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
    maType: 'None',
    maLength: 5,
    reversalBricks: 2,
    showTrailingLine: true,
    showFlipSignals: true,
    showReversalTrigger: true,
    showBrickBase: true,
    showContinuationLine: true,
    showActiveBrickBand: true,
    bullColor: '#059669',
    bearColor: '#e11d48',
    contColor: '#2962ff',
    warnColor: '#f59e0b',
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
      key: 'maType',
      label: 'Source Smoothing (MA Type)',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'None', label: 'None (Classic Raw Price)' },
        ...MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
      ],
    },
    {
      key: 'maLength',
      label: 'Smoothing MA Length',
      type: 'number',
      min: 1,
      max: 200,
      step: 1,
      tab: 'Inputs',
      showWhen: { key: 'maType', notEquals: 'None' },
    },
    {
      key: 'reversalBricks',
      label: 'Reversal Bricks (Default 2)',
      type: 'number',
      min: 1,
      max: 10,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'showReversalTrigger',
      label: 'Live Reversal Trigger Line',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'showBrickBase',
      label: 'Live 1-Brick Base (Early Warning)',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'showContinuationLine',
      label: 'Live Next Continuation Brick Line',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'showTrailingLine',
      label: 'Trailing Historical Reversal Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showFlipSignals',
      label: 'Show Flip Buy / Sell Markers',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showActiveBrickBand',
      label: 'Highlight Current Active Renko Brick',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish / Up Trigger Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish / Down Trigger Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'warnColor',
      label: 'Brick Base Warning Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'contColor',
      label: 'Next Continuation Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || 'chart';
    const renkoOpts = extractRenkoOpts(params);
    const maType = params.maType || 'None';
    const maLength = Math.max(1, Math.floor(Number(params.maLength ?? 5)));
    if (maType !== 'None') {
      renkoOpts.sourceMaType = maType;
      renkoOpts.sourceMaLength = maLength;
    }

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

    const reversalBricks = Math.max(1, Math.min(10, Math.floor(Number(params.reversalBricks ?? 2))));
    const showTrailingLine = params.showTrailingLine !== false;
    const showFlipSignals = params.showFlipSignals !== false;
    const showReversalTrigger = params.showReversalTrigger !== false;
    const showBrickBase = params.showBrickBase !== false;
    const showContinuationLine = params.showContinuationLine !== false;
    const showActiveBrickBand = params.showActiveBrickBand !== false;

    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';
    const warnColor = params.warnColor || '#f59e0b';
    const contColor = params.contColor || '#2962ff';

    const effBoxMode = renkoResult?.boxMode || renkoOpts.boxMode;
    const effPctValue = renkoResult?.pctValue ?? renkoOpts.pctValue;

    const brickStates = computeBrickStates(
      sourceBricks,
      effBoxMode,
      renkoResult.boxSize,
      effPctValue,
      reversalBricks
    );

    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceBricks.length === displayBars.length &&
      sourceBricks[0]?.time === displayBars[0]?.time &&
      sourceBricks.at(-1)?.close === displayBars.at(-1)?.close;

    const points = isDirectMatch
      ? brickStates.map((st) => ({
          time: st.time,
          realTime: st.realTime,
          dir: st.dir,
          value: st.reversalLevel,
          brickBase: st.brickBase,
          contLevel: st.contLevel,
        }))
      : projectStatesToDisplayBars(brickStates, displayBars);

    const lines = [];
    const markers = [];
    const legendMap = new Map();

    let currentSegment = null;
    let activeDir = null;

    for (const pt of points) {
      if (activeDir !== pt.dir) {
        if (showTrailingLine && currentSegment && currentSegment.data.length > 0) {
          lines.push(currentSegment);
        }
        if (showTrailingLine) {
          currentSegment = {
            id: `renko-rev-seg-${lines.length}`,
            color: pt.dir === 1 ? bullColor : bearColor,
            lineWidth: 2,
            lineType: 1, // StepLine style on Lightweight Charts
            lastValueVisible: false,
            data: [],
          };
        }

        if (activeDir !== null && showFlipSignals) {
          if (pt.dir === 1) {
            markers.push({
              time: pt.time,
              position: 'belowBar',
              color: bullColor,
              shape: 'arrowUp',
              text: 'BUY',
              size: 1,
            });
          } else {
            markers.push({
              time: pt.time,
              position: 'aboveBar',
              color: bearColor,
              shape: 'arrowDown',
              text: 'SELL',
              size: 1,
            });
          }
        }
        activeDir = pt.dir;
      }

      if (showTrailingLine && currentSegment) {
        currentSegment.data.push({ time: pt.time, value: pt.value });
      }
      legendMap.set(pt.time, {
        value: pt.value,
        direction: pt.dir,
        brickBase: pt.brickBase,
        contLevel: pt.contLevel,
      });
    }

    if (showTrailingLine && currentSegment && currentSegment.data.length > 0) {
      lines.push(currentSegment);
    }

    const lastState = brickStates.at(-1);
    const priceLines = [];
    const zones = [];

    if (lastState) {
      const isUp = lastState.dir === 1;
      if (showReversalTrigger) {
        priceLines.push({
          price: lastState.reversalLevel,
          color: isUp ? bearColor : bullColor,
          lineWidth: 2,
          lineStyle: 2, // Dashed
          axisLabelVisible: true,
          title: isUp ? `Rev ↓ (${reversalBricks}B)` : `Rev ↑ (${reversalBricks}B)`,
        });
      }
      if (showBrickBase) {
        priceLines.push({
          price: lastState.brickBase,
          color: warnColor,
          lineWidth: 1,
          lineStyle: 3, // LargeDashed
          axisLabelVisible: true,
          title: 'Brick Base',
        });
      }
      if (showContinuationLine) {
        priceLines.push({
          price: lastState.contLevel,
          color: contColor,
          lineWidth: 1,
          lineStyle: 1, // Dotted
          axisLabelVisible: true,
          title: isUp ? 'Next ↑' : 'Next ↓',
        });
      }
      if (showActiveBrickBand) {
        const startIdx = isDirectMatch
          ? displayBars.length - 1
          : findBarIndexAtOrBefore(displayBars, lastState.realTime);
        const endIdx = displayBars.length - 1;
        const bandColor = isUp ? bullColor : bearColor;
        zones.push({
          x1: displayBars[startIdx].time,
          x2: displayBars[endIdx].time,
          extendToRightEdge: true,
          pTop: lastState.brickHigh,
          pBot: lastState.brickLow,
          pMid: (lastState.brickHigh + lastState.brickLow) / 2,
          fillColor: hexToRgba(bandColor, 0.1),
          lineColor: hexToRgba(bandColor, 0.4),
          lineWidth: 1,
          showTop: true,
          showBot: true,
          showMid: false,
          label: isUp ? 'Live Brick ↑' : 'Live Brick ↓',
          labelColor: bandColor,
        });
      }
    }

    const latestPt = points.at(-1);
    const latestSummary = latestPt
      ? {
          value: latestPt.value,
          direction: latestPt.dir,
          revBricks: reversalBricks,
          brickBase: latestPt.brickBase,
          contLevel: latestPt.contLevel,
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
