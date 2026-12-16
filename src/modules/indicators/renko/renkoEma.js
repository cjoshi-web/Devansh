/**
 * Renko EMA Indicator
 *
 * Calculates any Moving Average (EMA, SMA, HMA, KAMA, VIDYA, DEMA, TEMA, etc.)
 * on background Renko bricks (just like Renko Supertrend) and projects the line
 * cleanly onto Candlesticks, Heikin Ashi, or any active chart type.
 *
 * Includes an "EMA Renko Based" toggle button:
 *   - ON  -> Background Renko brick calculation overlaid on the active chart
 *   - OFF -> Standard Normal MA calculated directly on chart candles/bars
 */

import { getIndicatorTimeframeOptions } from '../../../core/timeframes.js';
import {
  RENKO_BOX_DEFAULT_PARAMS,
  createRenkoSizingSchema,
  extractRenkoOpts,
  projectRenkoPointsToBars,
} from '../shared/renkoConfig.js';
import { MA_TYPE_OPTIONS, computeHeikinAshiArrays, kernelRegression } from '../shared/kisMath.js';

function extractSourceSeries(bars, sourceMode, useHa = false) {
  if (!Array.isArray(bars) || bars.length === 0) return [];
  if (useHa) {
    const { haOpen, haHigh, haLow, haClose } = computeHeikinAshiArrays(bars);
    if (sourceMode === 'Open') return haOpen;
    if (sourceMode === 'High') return haHigh;
    if (sourceMode === 'Low') return haLow;
    if (sourceMode === 'HL2') return bars.map((_, i) => (haHigh[i] + haLow[i]) / 2);
    if (sourceMode === 'HLC3') return bars.map((_, i) => (haHigh[i] + haLow[i] + haClose[i]) / 3);
    if (sourceMode === 'OHLC4') return bars.map((_, i) => (haOpen[i] + haHigh[i] + haLow[i] + haClose[i]) / 4);
    return haClose;
  }

  if (sourceMode === 'Open') return bars.map((b) => b.open);
  if (sourceMode === 'High') return bars.map((b) => b.high);
  if (sourceMode === 'Low') return bars.map((b) => b.low);
  if (sourceMode === 'HL2') return bars.map((b) => (b.high + b.low) / 2);
  if (sourceMode === 'HLC3') return bars.map((b) => (b.high + b.low + b.close) / 3);
  if (sourceMode === 'OHLC4') return bars.map((b) => (b.open + b.high + b.low + b.close) / 4);
  return bars.map((b) => b.close);
}

export const renkoEmaIndicator = {
  id: 'renko_ema',
  name: 'Renko EMA',
  shortName: 'Renko EMA',
  category: 'Trend & Momentum',
  description:
    'EMA / Moving Average calculated on background Renko bricks and overlaid on Candlesticks or any chart, with a 1-click toggle between Renko-Based and Normal EMA.',
  defaultParams: {
    renkoBased: true,
    maType: 'EMA',
    length: 5,
    sourceMode: 'Close',
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
    dynamicColor: true,
    showSignals: false,
    bullColor: '#059669',
    bearColor: '#e11d48',
    defaultColor: '#2962ff',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'renkoBased',
      label: 'EMA Renko Based (ON = Renko Bricks · OFF = Normal EMA)',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'maType',
      label: 'MA Type',
      type: 'select',
      tab: 'Inputs',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    {
      key: 'length',
      label: 'MA Length',
      type: 'number',
      min: 1,
      max: 500,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'sourceMode',
      label: 'Source',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'Close', label: 'Close' },
        { value: 'HL2', label: 'HL2' },
        { value: 'HLC3', label: 'HLC3' },
        { value: 'OHLC4', label: 'OHLC4' },
        { value: 'Open', label: 'Open' },
        { value: 'High', label: 'High' },
        { value: 'Low', label: 'Low' },
      ],
    },
    {
      key: 'timeframe',
      label: 'Calculation Timeframe',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    ...createRenkoSizingSchema({ showWhenSourceKey: 'renkoBased', showWhenSourceVal: true }),
    {
      key: 'dynamicColor',
      label: 'Dynamic Trend Color (Bullish Green / Bearish Red)',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSignals',
      label: 'Show Buy / Sell Crossover Signals',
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
      label: 'Bearish Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'defaultColor',
      label: 'Static Line Color (When Dynamic Off)',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'lineWidth',
      label: 'Line Width',
      type: 'number',
      min: 1,
      max: 5,
      step: 1,
      tab: 'Style',
    },
  ],

  getRequiredTimeframes(params = {}, chartInterval = '5m') {
    const tfs = new Set();
    const tf = params.timeframe || 'chart';
    if (tf && tf !== 'chart' && tf !== chartInterval) {
      tfs.add(tf);
    }
    if (params.renkoBased !== false) {
      if (params.renkoBoxMode === 'auto_vol' && chartInterval !== '1d') {
        tfs.add('1d');
      }
      if (params.renkoBoxMode === 'dr_devendra' && chartInterval !== '6h') {
        tfs.add('6h');
      }
    }
    return [...tfs];
  },

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const renkoBased = params.renkoBased !== false;
    const maType = params.maType || 'EMA';
    const length = Math.max(1, Math.min(500, Math.floor(Number(params.length ?? 5))));
    const sourceMode = params.sourceMode || 'Close';
    const tf = params.timeframe || 'chart';
    const dynamicColor = params.dynamicColor !== false;
    const showSignals = params.showSignals === true;
    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';
    const defaultColor = params.defaultColor || '#2962ff';
    const lineWidth = Math.max(1, Math.min(5, Math.floor(Number(params.lineWidth ?? 2))));

    let alignedPoints = [];

    if (renkoBased) {
      const renkoOpts = extractRenkoOpts(params);
      const getCandles = context?.getCandlesForTimeframe;
      const baseCandles =
        typeof getCandles === 'function' && tf !== 'chart'
          ? getCandles(tf)
          : context?.rawCandles || displayBars;

      const buildRenkoFn = context?.buildRenkoForIndicator;
      const renkoResult =
        typeof buildRenkoFn === 'function'
          ? buildRenkoFn(tf, renkoOpts)
          : { bars: baseCandles, boxSize: 10, atrValue: 10 };

      const sourceBricks = renkoResult?.bars || [];
      if (sourceBricks.length === 0) {
        return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
      }

      const rawSrc = extractSourceSeries(sourceBricks, sourceMode, false);
      const volumes = sourceBricks.map((b) => b.volume || 0);
      const needsHa =
        maType === 'Heikin Ashi' ||
        maType === 'Linear Regression Heikin Ashi' ||
        maType === 'Smoothed Heikin Ashi';
      const haSrc = needsHa ? extractSourceSeries(sourceBricks, sourceMode, true) : null;
      const maValues = kernelRegression(length, maType, rawSrc, volumes, haSrc);

      const rawPoints = [];
      for (let i = 0; i < sourceBricks.length; i++) {
        const val = maValues[i];
        if (!Number.isFinite(val)) continue;
        const b = sourceBricks[i];
        rawPoints.push({
          time: b.time,
          realTime: b.realTime ?? b.time,
          value: val,
          srcClose: b.close,
        });
      }

      alignedPoints = projectRenkoPointsToBars(rawPoints, displayBars, (pt, bar) => ({
        time: bar.time,
        realTime: bar.realTime ?? bar.time,
        value: pt.value,
        barClose: bar.close,
      }));
    } else {
      const isDirectChart = !tf || tf === 'chart' || tf === context?.interval;
      const sourceBars = isDirectChart
        ? displayBars
        : typeof context?.getCandlesForTimeframe === 'function'
          ? context.getCandlesForTimeframe(tf)
          : context?.rawCandles || displayBars;

      if (!Array.isArray(sourceBars) || sourceBars.length === 0) {
        return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
      }

      const rawSrc = extractSourceSeries(sourceBars, sourceMode, false);
      const volumes = sourceBars.map((b) => b.volume || 0);
      const needsHa =
        maType === 'Heikin Ashi' ||
        maType === 'Linear Regression Heikin Ashi' ||
        maType === 'Smoothed Heikin Ashi';
      const haSrc = needsHa ? extractSourceSeries(sourceBars, sourceMode, true) : null;
      const maValues = kernelRegression(length, maType, rawSrc, volumes, haSrc);

      if (isDirectChart) {
        for (let i = 0; i < displayBars.length; i++) {
          const val = maValues[i];
          if (!Number.isFinite(val)) continue;
          const bar = displayBars[i];
          alignedPoints.push({
            time: bar.time,
            realTime: bar.realTime ?? bar.time,
            value: val,
            barClose: bar.close,
          });
        }
      } else {
        const rawPoints = [];
        for (let i = 0; i < sourceBars.length; i++) {
          const val = maValues[i];
          if (!Number.isFinite(val)) continue;
          const b = sourceBars[i];
          rawPoints.push({
            time: b.time,
            realTime: b.realTime ?? b.time,
            value: val,
            srcClose: b.close,
          });
        }

        alignedPoints = projectRenkoPointsToBars(rawPoints, displayBars, (pt, bar) => ({
          time: bar.time,
          realTime: bar.realTime ?? bar.time,
          value: pt.value,
          barClose: bar.close,
        }));
      }
    }

    const lines = [];
    const markers = [];
    const legendMap = new Map();

    if (dynamicColor) {
      let currentSeg = null;
      let activeDir = null;

      for (let i = 0; i < alignedPoints.length; i++) {
        const pt = alignedPoints[i];
        if (!Number.isFinite(pt.value)) continue;

        const isBull = pt.barClose >= pt.value;
        const dir = isBull ? 1 : -1;
        const col = isBull ? bullColor : bearColor;

        if (activeDir !== dir) {
          if (currentSeg && currentSeg.data.length > 0) {
            currentSeg.data.push({ time: pt.time, value: pt.value });
            lines.push(currentSeg);
          }
          currentSeg = {
            id: `renko-ema-seg-${lines.length}`,
            color: col,
            lineWidth,
            lineType: 0,
            lastValueVisible: false,
            data: [],
          };

          if (activeDir !== null && showSignals) {
            markers.push({
              time: pt.time,
              position: isBull ? 'belowBar' : 'aboveBar',
              color: col,
              shape: isBull ? 'arrowUp' : 'arrowDown',
              text: isBull ? 'BUY' : 'SELL',
              size: 1,
            });
          }

          activeDir = dir;
        }

        if (currentSeg) {
          currentSeg.data.push({ time: pt.time, value: pt.value });
        }

        legendMap.set(pt.time, {
          value: pt.value,
          direction: dir,
          renkoBased,
          maType,
          length,
        });
      }

      if (currentSeg && currentSeg.data.length > 0) {
        lines.push(currentSeg);
      }
    } else {
      const data = [];
      let prevDir = null;
      for (let i = 0; i < alignedPoints.length; i++) {
        const pt = alignedPoints[i];
        if (!Number.isFinite(pt.value)) continue;
        const isBull = pt.barClose >= pt.value;
        const dir = isBull ? 1 : -1;

        if (prevDir !== null && prevDir !== dir && showSignals) {
          markers.push({
            time: pt.time,
            position: isBull ? 'belowBar' : 'aboveBar',
            color: isBull ? bullColor : bearColor,
            shape: isBull ? 'arrowUp' : 'arrowDown',
            text: isBull ? 'BUY' : 'SELL',
            size: 1,
          });
        }
        prevDir = dir;

        data.push({ time: pt.time, value: pt.value });
        legendMap.set(pt.time, {
          value: pt.value,
          direction: dir,
          renkoBased,
          maType,
          length,
        });
      }

      if (data.length > 0) {
        lines.push({
          id: 'renko-ema-line',
          color: defaultColor,
          lineWidth,
          lineType: 0,
          lastValueVisible: false,
          data,
        });
      }
    }

    const lastPt = alignedPoints.at(-1);
    const latestSummary =
      lastPt && Number.isFinite(lastPt.value)
        ? {
            value: lastPt.value,
            direction: lastPt.barClose >= lastPt.value ? 1 : -1,
            renkoBased,
            maType,
            length,
            text: lastPt.barClose >= lastPt.value ? 'BULL' : 'BEAR',
          }
        : null;

    return {
      lines,
      markers,
      zones: [],
      priceLines: [],
      legendMap,
      latestSummary,
    };
  },
};
