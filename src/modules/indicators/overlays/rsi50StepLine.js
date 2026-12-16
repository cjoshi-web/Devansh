/**
 * RSI 50 Step Line Indicator (Standalone)
 *
 * Captures the closing price whenever RSI crosses 50 (above or below)
 * and holds that horizontal step level until the next RSI-50 cross.
 * Styled cleanly with two colors only: Green (Bullish) and Red (Bearish).
 */

import { rsi } from '../shared/kisMath.js';

const SOURCE_OPTIONS = ['Close', 'Open', 'High', 'Low', 'HL2', 'HLC3', 'OHLC4', 'HLCC4'];

function resolveSourceArray(bars, srcStr) {
  return bars.map((b) => {
    switch (srcStr) {
      case 'Open':
        return b.open;
      case 'High':
        return b.high;
      case 'Low':
        return b.low;
      case 'HL2':
        return (b.high + b.low) / 2.0;
      case 'HLC3':
        return (b.high + b.low + b.close) / 3.0;
      case 'OHLC4':
        return (b.open + b.high + b.low + b.close) / 4.0;
      case 'HLCC4':
        return (b.high + b.low + b.close + b.close) / 4.0;
      case 'Close':
      default:
        return b.close;
    }
  });
}

function buildColoredStepSegments(points, { lineWidth = 2, prefix = 'rsi50' }) {
  const lines = [];
  let current = null;
  let prevColor = null;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (!Number.isFinite(pt.value)) {
      if (current && current.data.length > 0) {
        lines.push(current);
        current = null;
      }
      prevColor = null;
      continue;
    }

    if (pt.color !== prevColor) {
      if (current && current.data.length > 0) {
        current.data.push({ time: pt.time, value: pt.value });
        lines.push(current);
      }
      current = {
        id: `${prefix}-${lines.length}`,
        color: pt.color,
        lineWidth,
        lineType: 1,
        lastValueVisible: false,
        data: [],
      };
      prevColor = pt.color;
    }

    current.data.push({ time: pt.time, value: pt.value });
  }

  if (current && current.data.length > 0) {
    lines.push(current);
  }

  return lines;
}

export const rsi50StepLineIndicator = {
  id: 'rsi_50_step_line',
  name: 'RSI 50 Step Line',
  shortName: 'RSI 50 Step Line',
  category: 'Support & Resistance',
  description:
    'Horizontal step line anchored to close price on every RSI-50 cross with clean Green & Red coloring',

  defaultParams: {
    rsiLength: 9,
    rsiSource: 'Close',
    colorMode: 'Price vs Level',
    bullColor: '#00c853',
    bearColor: '#ff1744',
    lineWidth: 2,
    showCrossDots: true,
    showSignals: false,
  },

  paramSchema: [
    {
      key: 'rsiLength',
      label: 'RSI Length',
      type: 'number',
      min: 1,
      max: 200,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'rsiSource',
      label: 'RSI Source',
      type: 'select',
      tab: 'Inputs',
      options: SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    {
      key: 'colorMode',
      label: 'Green / Red Condition',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'Price vs Level', label: 'Price Above/Below Step Level' },
        { value: 'RSI vs 50', label: 'RSI Above/Below 50' },
      ],
    },
    {
      key: 'bullColor',
      label: 'Green (Bullish) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Red (Bearish) Color',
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
    {
      key: 'showCrossDots',
      label: 'Show Cross Dots',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSignals',
      label: 'Show BUY / SELL Labels',
      type: 'boolean',
      tab: 'Style',
    },
  ],

  calculate(displayBars, rawParams = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    if (n === 0) {
      return { lines: [], markers: [], dots: [], legendMap: new Map(), latestSummary: null };
    }

    const rsiLen = Math.max(1, Math.round(Number(p.rsiLength) || 9));
    const lineWidth = Math.max(1, Math.min(5, Math.round(Number(p.lineWidth) || 2)));
    const bullColor = p.bullColor || '#00c853';
    const bearColor = p.bearColor || '#ff1744';

    const srcArr = resolveSourceArray(bars, p.rsiSource || 'Close');
    const rsiVals = rsi(srcArr, rsiLen);

    const stepPoints = [];
    const dots = [];
    const markers = [];
    const legendMap = new Map();

    let rsiLevel = NaN;
    let prevDir = 0;

    for (let i = 0; i < n; i++) {
      const currRsi = rsiVals[i];
      const prevRsi = i > 0 ? rsiVals[i - 1] : NaN;
      const c = bars[i].close;

      let crossed = false;
      if (Number.isFinite(currRsi) && Number.isFinite(prevRsi)) {
        crossed = (prevRsi <= 50 && currRsi > 50) || (prevRsi >= 50 && currRsi < 50);
      }

      if (crossed) {
        rsiLevel = c;
      }

      if (Number.isFinite(rsiLevel) && Number.isFinite(currRsi)) {
        let isBull;
        if (p.colorMode === 'RSI vs 50') {
          isBull = currRsi >= 50;
        } else {
          if (c > rsiLevel) isBull = true;
          else if (c < rsiLevel) isBull = false;
          else isBull = currRsi >= 50;
        }

        const dir = isBull ? 1 : -1;
        const color = isBull ? bullColor : bearColor;

        stepPoints.push({
          time: bars[i].time,
          value: rsiLevel,
          color,
        });

        legendMap.set(bars[i].time, {
          value: rsiLevel,
          direction: dir,
          rsi: currRsi,
          signal: null,
        });

        if (crossed && p.showCrossDots) {
          dots.push({
            time: bars[i].time,
            price: c,
            color,
            radius: 4,
          });
        }

        if (p.showSignals && prevDir !== 0 && dir !== prevDir) {
          markers.push({
            time: bars[i].time,
            position: dir === 1 ? 'belowBar' : 'aboveBar',
            color,
            shape: dir === 1 ? 'arrowUp' : 'arrowDown',
            text: dir === 1 ? 'BUY' : 'SELL',
            size: 1,
          });
        }

        prevDir = dir;
      } else {
        stepPoints.push({
          time: bars[i].time,
          value: NaN,
          color: bullColor,
        });
      }
    }

    const lines = buildColoredStepSegments(stepPoints, {
      lineWidth,
      prefix: 'rsi50-step',
    });

    const latestTime = bars[n - 1].time;
    const latestSummary = legendMap.get(latestTime) || null;

    return {
      lines,
      markers,
      dots,
      legendMap,
      latestSummary,
    };
  },
};
