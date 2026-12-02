/**
 * Renko Synthetic Wicks & Intra-Brick Tail Overlay (Renko & Candlesticks)
 *
 * Traditional Renko bricks hide intra-brick pullbacks (e.g. price pulling back
 * 70–90% toward reversal before resuming trend). This indicator recovers exact
 * intra-brick extremes (wickHigh / wickLow) from source OHLC candles:
 *   - On Renko charts: overlays vertical Synthetic Wicks directly behind/through
 *     every brick + highlights heavy Rejection Pins (Long Lower/Upper Tails).
 *   - On Candlesticks / Heikin Ashi: overlays Renko intra-brick rejection zones
 *     & Pin markers showing hidden buying/selling absorption inside each brick.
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

export const renkoSyntheticWicksIndicator = {
  id: 'renko_synthetic_wicks',
  name: 'Renko Synthetic Wicks & Tails',
  shortName: 'Renko Wicks',
  category: 'Renko & Volatility',
  description: 'Reveals hidden intra-brick pullbacks & rejection tails on Renko bricks and Candlesticks',
  defaultParams: {
    timeframe: 'chart',
    renkoBoxMode: 'atr',
    renkoAtrLength: 5,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
    rejectionPct: 45,
    maxTailZones: 14,
    showPinMarkers: true,
    showTailZonesOnCandles: true,
    bullWickColor: '#089981',
    bearWickColor: '#f23645',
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
      key: 'rejectionPct',
      label: 'Strong Rejection Wick (% of Brick)',
      type: 'number',
      min: 15,
      max: 190,
      step: 5,
      tab: 'Inputs',
    },
    {
      key: 'maxTailZones',
      label: 'Max Tail Zones (Candlesticks)',
      type: 'number',
      min: 4,
      max: 30,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'showPinMarkers',
      label: 'Show Rejection Pin Markers',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showTailZonesOnCandles',
      label: 'Highlight Tail Zones on Candlesticks',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullWickColor',
      label: 'Lower / Buying Wick Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearWickColor',
      label: 'Upper / Selling Wick Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], wicks: [], legendMap: new Map(), latestSummary: null };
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
    if (!Array.isArray(sourceBricks) || sourceBricks.length === 0) {
      return {
        lines: [],
        markers: [],
        zones: [],
        wicks: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: { ...renkoOpts, boxSize: 0, atrValue: 0 },
      };
    }

    const rejectionFrac = Math.max(0.15, Math.min(1.9, Number(params.rejectionPct ?? 45) / 100));
    const maxTailZones = Math.max(4, Math.min(30, Math.floor(Number(params.maxTailZones ?? 14))));
    const showPinMarkers = params.showPinMarkers !== false;
    const showTailZonesOnCandles = params.showTailZonesOnCandles !== false;
    const bullWickColor = params.bullWickColor || '#089981';
    const bearWickColor = params.bearWickColor || '#f23645';

    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceBricks.length === displayBars.length &&
      sourceBricks[0]?.time === displayBars[0]?.time &&
      sourceBricks.at(-1)?.close === displayBars.at(-1)?.close;

    const wicks = [];
    const markers = [];
    const tailZones = [];
    const legendMap = new Map();
    const seenMarkers = new Set();

    let latestSummary = null;

    for (let i = 0; i < sourceBricks.length; i++) {
      const b = sourceBricks[i];
      const isBull = b.close >= b.open;
      const brickTop = Math.max(b.open, b.close);
      const brickBot = Math.min(b.open, b.close);
      const brickH = Math.max(0.0001, brickTop - brickBot);

      const wickHigh = Number.isFinite(b.wickHigh) ? Math.max(brickTop, b.wickHigh) : brickTop;
      const wickLow = Number.isFinite(b.wickLow) ? Math.min(brickBot, b.wickLow) : brickBot;

      const upperLen = Math.max(0, wickHigh - brickTop);
      const lowerLen = Math.max(0, brickBot - wickLow);
      const upperPct = Math.round((upperLen / brickH) * 100);
      const lowerPct = Math.round((lowerLen / brickH) * 100);

      const isHighPin = upperLen >= brickH * rejectionFrac;
      const isLowPin = lowerLen >= brickH * rejectionFrac;

      const targetIdx = isDirectMatch
        ? i
        : findBarIndexAtOrBefore(displayBars, b.realTime ?? b.time);
      const targetBar = displayBars[targetIdx];
      if (!targetBar) continue;

      if (isDirectMatch) {
        if (upperLen > 0 || lowerLen > 0) {
          wicks.push({
            time: targetBar.time,
            brickTop,
            brickBot,
            wickHigh,
            wickLow,
            highColor: isHighPin ? bearWickColor : hexToRgba(bearWickColor, 0.72),
            lowColor: isLowPin ? bullWickColor : hexToRgba(bullWickColor, 0.72),
            lineWidth: isHighPin || isLowPin ? 2 : 1.5,
            isHighlight: isHighPin || isLowPin,
            isHighPin,
            isLowPin,
          });
        }
      } else if ((isLowPin || isHighPin) && showTailZonesOnCandles) {
        const startIdx = findBarIndexAtOrBefore(displayBars, b.startRealTime ?? b.realTime ?? b.time);
        const xStart = displayBars[Math.min(startIdx, targetIdx)].time;
        const xEnd = targetBar.time;

        if (isLowPin) {
          tailZones.push({
            x1: xStart,
            x2: xEnd,
            pTop: brickBot,
            pBot: wickLow,
            pMid: (brickBot + wickLow) / 2,
            fillColor: hexToRgba(bullWickColor, 0.14),
            lineColor: hexToRgba(bullWickColor, 0.8),
            lineWidth: 1,
            dashed: true,
            showTop: false,
            showBot: true,
            showMid: false,
            label: `Tail ↑ ${lowerPct}%`,
            labelPos: 'below',
            labelColor: bullWickColor,
          });
        }
        if (isHighPin) {
          tailZones.push({
            x1: xStart,
            x2: xEnd,
            pTop: wickHigh,
            pBot: brickTop,
            pMid: (wickHigh + brickTop) / 2,
            fillColor: hexToRgba(bearWickColor, 0.14),
            lineColor: hexToRgba(bearWickColor, 0.8),
            lineWidth: 1,
            dashed: true,
            showTop: true,
            showBot: false,
            showMid: false,
            label: `Tail ↓ ${upperPct}%`,
            labelPos: 'above',
            labelColor: bearWickColor,
          });
        }
      }

      if (showPinMarkers) {
        if (isLowPin && isBull && !seenMarkers.has(`L:${targetBar.time}`)) {
          seenMarkers.add(`L:${targetBar.time}`);
          markers.push({
            time: targetBar.time,
            position: 'belowBar',
            color: bullWickColor,
            shape: 'arrowUp',
            text: `Tail ${lowerPct}%`,
            size: 1,
          });
        } else if (isHighPin && !isBull && !seenMarkers.has(`H:${targetBar.time}`)) {
          seenMarkers.add(`H:${targetBar.time}`);
          markers.push({
            time: targetBar.time,
            position: 'aboveBar',
            color: bearWickColor,
            shape: 'arrowDown',
            text: `Tail ${upperPct}%`,
            size: 1,
          });
        }
      }

      const dominantDir = lowerPct >= upperPct ? 1 : -1;
      const tailLabel =
        lowerPct === 0 && upperPct === 0
          ? 'Clean Brick'
          : lowerPct >= upperPct
            ? `Lower Tail ${lowerPct}%${isLowPin ? ' (Pin ↑)' : ''}`
            : `Upper Tail ${upperPct}%${isHighPin ? ' (Pin ↓)' : ''}`;

      const entry = {
        value: dominantDir === 1 ? wickLow : wickHigh,
        direction: isBull ? 1 : -1,
        lowerPct,
        upperPct,
        displayText: tailLabel,
      };
      legendMap.set(targetBar.time, entry);
      latestSummary = entry;
    }

    // Forward-fill legendMap on Candlesticks so hovering between brick completions keeps latest tail info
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

    return {
      lines: [],
      markers: markers.slice(-30),
      zones: tailZones.slice(-maxTailZones),
      wicks,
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
