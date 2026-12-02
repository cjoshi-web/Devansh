/**
 * RSI Step Line (50-Level Price Overlay Indicator)
 *
 * Overlays a staircase Step Line directly on Candlesticks / Renko / Heikin Ashi
 * driven by RSI crossing above or below 50:
 *   - RSI >= 50: Step Line turns GREEN and trails as bullish support below candles
 *   - RSI < 50:  Step Line turns RED and tracks bearish resistance / lower floor
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';
import { computeTrueRange, rma, rsi } from './kisMath.js';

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

function getSourceSeries(bars, sourceType) {
  return bars.map((b) => {
    if (sourceType === 'hlc3') return (b.high + b.low + b.close) / 3;
    if (sourceType === 'ohlc4') return (b.open + b.high + b.low + b.close) / 4;
    if (sourceType === 'hl2') return (b.high + b.low) / 2;
    return b.close;
  });
}

function alignToDisplayBars(sourceBars, sourceValues, displayBars) {
  if (!sourceBars.length || !displayBars.length) return [];
  const out = new Array(displayBars.length).fill(NaN);
  let p = -1;
  for (let i = 0; i < displayBars.length; i++) {
    const rt = displayBars[i].realTime ?? displayBars[i].time;
    while (p + 1 < sourceBars.length && (sourceBars[p + 1].realTime ?? sourceBars[p + 1].time) <= rt) {
      p++;
    }
    if (p >= 0) out[i] = sourceValues[p];
  }
  return out;
}

export const rsiStepLineIndicator = {
  id: 'rsi_step_line',
  name: 'RSI Step Line (50-Level Overlay)',
  shortName: 'RSI Step',
  category: 'Trend',
  description: 'Price-overlay RSI Step Line: Green when RSI >= 50, Red when RSI < 50 directly on candles',
  defaultParams: {
    timeframe: 'chart',
    rsiLength: 14,
    rsiLevel: 50,
    rsiSource: 'close',
    stepMode: 'trailing_step',
    atrPadding: 0.4,
    stepSensitivity: 0.35,
    showSignals: true,
    showFill: true,
    showLiveLine: true,
    bullColor: '#089981',
    bearColor: '#f23645',
    fillOpacity: 10,
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'RSI Timeframe',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'rsiLength',
      label: 'RSI Length',
      type: 'number',
      min: 2,
      max: 100,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'rsiLevel',
      label: 'RSI Bull/Bear Threshold',
      type: 'number',
      min: 20,
      max: 80,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'rsiSource',
      label: 'RSI Price Source',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'close', label: 'Close' },
        { value: 'hlc3', label: 'HLC3' },
        { value: 'ohlc4', label: 'OHLC4' },
        { value: 'hl2', label: 'HL2' },
      ],
    },
    {
      key: 'stepMode',
      label: 'Step Line Placement Mode',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'trailing_step', label: 'Trailing Step (Green Below / Red Above)' },
        { value: 'always_below', label: 'Always Below Price (Green >50 / Red <50)' },
        { value: 'cross_pivot', label: 'Flat 50-Cross Pivot Step' },
      ],
    },
    {
      key: 'atrPadding',
      label: 'Distance from Candles (x ATR)',
      type: 'number',
      min: 0,
      max: 3,
      step: 0.1,
      tab: 'Inputs',
    },
    {
      key: 'stepSensitivity',
      label: 'Step Quantize Size (x ATR, 0 = smooth)',
      type: 'number',
      min: 0,
      max: 2,
      step: 0.05,
      tab: 'Inputs',
    },
    {
      key: 'showSignals',
      label: 'Show RSI 50 Cross Markers',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showFill',
      label: 'Show Cloud Fill to Price',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showLiveLine',
      label: 'Show Live Step Level Price Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'fillOpacity',
      label: 'Cloud Fill Opacity (%)',
      type: 'number',
      min: 3,
      max: 35,
      step: 1,
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish Color (RSI >= Threshold)',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish Color (RSI < Threshold)',
      type: 'color',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length < 4) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || 'chart';
    const rsiLength = Math.max(2, Math.floor(Number(params.rsiLength ?? 14)));
    const rsiLevel = Math.max(10, Math.min(90, Number(params.rsiLevel ?? 50)));
    const rsiSource = params.rsiSource || 'close';
    const stepMode = params.stepMode || 'trailing_step';
    const atrPadding = Math.max(0, Number(params.atrPadding ?? 0.4));
    const stepSensitivity = Math.max(0, Number(params.stepSensitivity ?? 0.35));

    const showSignals = params.showSignals !== false;
    const showFill = params.showFill !== false;
    const showLiveLine = params.showLiveLine !== false;
    const bullColor = params.bullColor || '#089981';
    const bearColor = params.bearColor || '#f23645';
    const fillAlpha = Math.max(0.03, Math.min(0.35, Number(params.fillOpacity ?? 10) / 100));

    let rsiSourceBars = displayBars;
    if (tf !== 'chart' && typeof context.getCandlesForTimeframe === 'function') {
      const mtf = context.getCandlesForTimeframe(tf);
      if (Array.isArray(mtf) && mtf.length >= rsiLength + 2) {
        rsiSourceBars = mtf;
      }
    }

    const srcArr = getSourceSeries(rsiSourceBars, rsiSource);
    const rawRsi = rsi(srcArr, rsiLength);
    const isDirect =
      rsiSourceBars.length === displayBars.length &&
      rsiSourceBars[0]?.time === displayBars[0]?.time &&
      rsiSourceBars.at(-1)?.close === displayBars.at(-1)?.close;

    const rsiVals = isDirect ? rawRsi : alignToDisplayBars(rsiSourceBars, rawRsi, displayBars);

    const tr = computeTrueRange(displayBars);
    const atrArr = rma(tr, 14);
    const fallbackAtr = Math.max(
      0.01,
      displayBars.reduce((acc, b) => acc + Math.max(0, b.high - b.low), 0) / displayBars.length
    );

    const points = [];
    let prevStep = NaN;
    let prevDir = null;

    for (let i = 0; i < displayBars.length; i++) {
      const bar = displayBars[i];
      const rVal = rsiVals[i];
      if (!Number.isFinite(rVal)) continue;

      const curAtr = Number.isFinite(atrArr[i]) && atrArr[i] > 0 ? atrArr[i] : fallbackAtr;
      const dir = rVal >= rsiLevel ? 1 : -1;
      const pad = curAtr * atrPadding;
      const stepUnit = curAtr * stepSensitivity;

      const quantizeUp = (val, base) => {
        if (stepUnit <= 0) return Math.max(val, base);
        const steps = Math.floor((val - base) / stepUnit);
        return steps >= 1 ? base + steps * stepUnit : base;
      };
      const quantizeDown = (val, base) => {
        if (stepUnit <= 0) return Math.min(val, base);
        const steps = Math.floor((base - val) / stepUnit);
        return steps >= 1 ? base - steps * stepUnit : base;
      };

      let stepVal;
      if (stepMode === 'cross_pivot') {
        if (prevDir !== dir || !Number.isFinite(prevStep)) {
          stepVal = dir === 1 ? bar.low - pad : bar.high + pad;
        } else {
          stepVal = prevStep;
        }
      } else if (stepMode === 'always_below') {
        const floorTarget = bar.low - pad;
        if (prevDir !== dir || !Number.isFinite(prevStep)) {
          stepVal = floorTarget;
        } else if (dir === 1) {
          stepVal = quantizeUp(floorTarget, prevStep);
        } else {
          // Track below candles in red while RSI < threshold, stepping down/holding smoothly
          stepVal =
            floorTarget < prevStep
              ? quantizeDown(floorTarget, prevStep)
              : stepUnit > 0
                ? Math.min(floorTarget, prevStep + stepUnit * 0.5)
                : floorTarget;
        }
      } else {
        // Default: 'trailing_step' — Green rising steps below candles (>50), Red falling steps above candles (<50)
        if (dir === 1) {
          const bullTarget = bar.low - pad;
          if (prevDir !== 1 || !Number.isFinite(prevStep)) {
            stepVal = bullTarget;
          } else {
            stepVal = bullTarget > prevStep ? quantizeUp(bullTarget, prevStep) : prevStep;
          }
        } else {
          const bearTarget = bar.high + pad;
          if (prevDir !== -1 || !Number.isFinite(prevStep)) {
            stepVal = bearTarget;
          } else {
            stepVal = bearTarget < prevStep ? quantizeDown(bearTarget, prevStep) : prevStep;
          }
        }
      }

      prevStep = stepVal;
      prevDir = dir;

      points.push({
        time: bar.time,
        value: stepVal,
        close: bar.close,
        rsi: rVal,
        direction: dir,
      });
    }

    if (points.length === 0) {
      return { lines: [], markers: [], fills: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const lines = [];
    const markers = [];
    const fillPoints = [];
    const legendMap = new Map();

    let seg = null;
    let activeDir = null;

    for (const pt of points) {
      const c = pt.direction === 1 ? bullColor : bearColor;
      if (activeDir !== pt.direction) {
        if (activeDir !== null && showFill) {
          fillPoints.push({ time: pt.time, color: null });
        }
        if (seg && seg.data.length > 0) {
          lines.push(seg);
        }
        seg = {
          id: `rsi-step-seg-${lines.length}`,
          color: c,
          lineWidth: 2,
          lineType: 1, // StepLine staircase
          lastValueVisible: false,
          data: [],
        };

        if (activeDir !== null && showSignals) {
          markers.push({
            time: pt.time,
            position: pt.direction === 1 ? 'belowBar' : 'aboveBar',
            color: c,
            shape: pt.direction === 1 ? 'arrowUp' : 'arrowDown',
            text: pt.direction === 1 ? `RSI>${rsiLevel}` : `RSI<${rsiLevel}`,
            size: 1,
          });
        }
        activeDir = pt.direction;
      }

      if (seg) seg.data.push({ time: pt.time, value: pt.value });
      if (showFill) {
        fillPoints.push({
          time: pt.time,
          y1: pt.value,
          y2: pt.close,
          color: hexToRgba(c, fillAlpha),
        });
      }

      legendMap.set(pt.time, {
        value: pt.value,
        rsi: pt.rsi,
        direction: pt.direction,
        displayText: `RSI ${pt.rsi.toFixed(1)} (${pt.direction === 1 ? `≥${rsiLevel}` : `<${rsiLevel}`})`,
      });
    }

    if (seg && seg.data.length > 0) lines.push(seg);

    const lastPt = points.at(-1);
    const priceLines = [];
    if (lastPt && showLiveLine) {
      priceLines.push({
        price: lastPt.value,
        color: lastPt.direction === 1 ? bullColor : bearColor,
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: `RSI ${lastPt.rsi.toFixed(0)} Step`,
      });
    }

    return {
      lines,
      markers: markers.slice(-36),
      fills: showFill && fillPoints.length >= 2 ? [{ points: fillPoints }] : [],
      priceLines,
      legendMap,
      latestSummary: lastPt
        ? {
            value: lastPt.value,
            rsi: lastPt.rsi,
            direction: lastPt.direction,
            displayText: `RSI ${lastPt.rsi.toFixed(1)} (${lastPt.direction === 1 ? `≥${rsiLevel}` : `<${rsiLevel}`})`,
          }
        : null,
    };
  },
};
