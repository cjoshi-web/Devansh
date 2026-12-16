/**
 * Keep It Simple v2.0 (KIS v2.0) — Complete PineScript v6 Port
 *
 * Includes:
 *   01. Source Data (28 Source & Kernel Methods)
 *   02. Dynamic Step Line (6 Box Methods including Daily ATR %) & 7 Candle Color Modes
 *   03. Step Line Supertrend + Fill + BUY/SELL Signals
 *   04. Normal Supertrend 1 + Fill + BUY/SELL Signals
 *   05. Normal Supertrend 2 + Fill + BUY/SELL Signals
 *   06. HalfTrend (28 Sources)
 *   07. Moving Averages (Smart EMA Scaled/Fixed + 37 MA/Kernel types + Cloud + Crossover)
 *   11. Minimal Dashboard (ELITE SHIKHAR)
 *   13-19. Master Fib Levels, Open Zone, Institution Zone 1, Deflect Zone, Reversal Zone, CPR
 *
 * Disabled by default — user can toggle it on in the Indicators panel.
 */

import { getIndicatorTimeframeOptions, getStepSeconds, isIntradayTimeframe } from '../../../core/timeframes.js';
import {
  MA_TYPE_OPTIONS,
  STEP_SOURCE_OPTIONS,
  computeHeikinAshiArrays,
  computeTrueRange,
  ema,
  kernelRegression,
  resolveTransformedSeries,
  rma,
  rsi,
  sma,
} from '../shared/kisMath.js';

const DEFLECT_TILL_OPTIONS = [
  '09:15', '09:30', '09:45', '10:00', '10:15', '10:30', '10:45',
  '11:00', '11:15', '11:30', '11:45', '12:00', '12:15', '12:30',
  '12:45', '13:00', '13:15', '13:30', '13:45', '14:00', '14:15',
  '14:30', '14:45', '15:00', '15:15',
];

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#000000').replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

function getLocalDayKey(unixSec, gmtOffset) {
  return Math.floor((unixSec + gmtOffset) / 86400);
}

function getTimestampForLocalHM(unixSec, gmtOffset, hhmm) {
  const [hhStr, mmStr] = String(hhmm || '12:45').split(':');
  const hh = Number(hhStr) || 12;
  const mm = Number(mmStr) || 45;
  const localMidnight = getLocalDayKey(unixSec, gmtOffset) * 86400;
  return localMidnight + hh * 3600 + mm * 60 - gmtOffset;
}

/**
 * Projects an array of values computed on `sourceCandles` (each having `.time`)
 * onto `targetBars` (each having `.realTime ?? .time`) using step-forward alignment.
 */
function alignArrayToBars(sourceCandles, sourceValues, targetBars) {
  const out = new Array(targetBars.length).fill(NaN);
  if (!sourceCandles.length || !targetBars.length) return out;

  let p = -1;
  for (let i = 0; i < targetBars.length; i++) {
    const targetTime = targetBars[i].realTime ?? targetBars[i].time;
    while (p + 1 < sourceCandles.length && sourceCandles[p + 1].time <= targetTime) {
      p++;
    }
    if (p >= 0) {
      out[i] = sourceValues[p];
    }
  }
  return out;
}

function mapRealTimeToDisplayTime(realTime, displayBars) {
  if (!displayBars.length) return null;
  let lo = 0;
  let hi = displayBars.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const midReal = displayBars[mid].realTime ?? displayBars[mid].time;
    if (midReal <= realTime) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return displayBars[best].time;
}

function buildColoredSegments(points, { lineWidth = 2, lineType = 0, lastValueOnEnd = false, prefix = 'seg' }) {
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
        // Connect continuous lines smoothly on color change (stepline/linetype)
        if (lineType === 1 || pt.connectPrevious) {
          current.data.push({ time: pt.time, value: pt.value });
        }
        lines.push(current);
      }
      current = {
        id: `${prefix}-${lines.length}`,
        color: pt.color,
        lineWidth,
        lineType,
        lastValueVisible: false,
        data: [],
      };
      prevColor = pt.color;
    }

    current.data.push({ time: pt.time, value: pt.value });
  }

  if (current && current.data.length > 0) {
    if (lastValueOnEnd) current.lastValueVisible = true;
    lines.push(current);
  }

  return lines;
}

function computePineSupertrend(sourceArr, atrArr, factor, confirmArr) {
  const n = sourceArr.length;
  const buyLine = new Array(n).fill(NaN);
  const sellLine = new Array(n).fill(NaN);
  const direction = new Array(n).fill(1);

  let upper = NaN;
  let lower = NaN;
  let dir = 1;

  for (let i = 0; i < n; i++) {
    const src = sourceArr[i];
    const atr = atrArr[i];
    const conf = confirmArr[i];
    if (!Number.isFinite(src) || !Number.isFinite(atr) || !Number.isFinite(conf)) {
      direction[i] = dir;
      continue;
    }

    const upperBasic = src + factor * atr;
    const lowerBasic = src - factor * atr;
    const prevUpper = upper;
    const prevLower = lower;
    const prevConf = i > 0 && Number.isFinite(confirmArr[i - 1]) ? confirmArr[i - 1] : conf;

    upper = !Number.isFinite(prevUpper)
      ? upperBasic
      : upperBasic < prevUpper || prevConf > prevUpper
      ? upperBasic
      : prevUpper;

    lower = !Number.isFinite(prevLower)
      ? lowerBasic
      : lowerBasic > prevLower || prevConf < prevLower
      ? lowerBasic
      : prevLower;

    const prevDir = dir;
    if (Number.isFinite(prevUpper) && Number.isFinite(prevLower)) {
      if (prevDir === -1 && conf > prevUpper) {
        dir = 1;
      } else if (prevDir === 1 && conf < prevLower) {
        dir = -1;
      }
    }

    direction[i] = dir;
    if (dir === 1) {
      buyLine[i] = lower;
    } else {
      sellLine[i] = upper;
    }
  }

  return { buyLine, sellLine, direction };
}

function computeHalfTrend(htHigh, htLow, htClose, amplitude) {
  const n = htClose.length;
  const amp = Math.max(1, Math.floor(amplitude));
  const highMA = sma(htHigh, amp);
  const lowMA = sma(htLow, amp);

  const htLine = new Array(n).fill(NaN);
  const htTrendArr = new Array(n).fill(0);

  let trend = 0;
  let nextTrend = 0;
  let maxLowPrice = NaN;
  let minHighPrice = NaN;
  let up = 0;
  let down = 0;

  for (let i = 0; i < n; i++) {
    const h = htHigh[i];
    const l = htLow[i];
    const c = htClose[i];
    if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;

    if (!Number.isFinite(maxLowPrice)) maxLowPrice = i > 0 && Number.isFinite(htLow[i - 1]) ? htLow[i - 1] : l;
    if (!Number.isFinite(minHighPrice)) minHighPrice = i > 0 && Number.isFinite(htHigh[i - 1]) ? htHigh[i - 1] : h;

    let highestH = h;
    let lowestL = l;
    const start = Math.max(0, i - amp + 1);
    for (let j = start; j <= i; j++) {
      if (Number.isFinite(htHigh[j]) && htHigh[j] > highestH) highestH = htHigh[j];
      if (Number.isFinite(htLow[j]) && htLow[j] < lowestL) lowestL = htLow[j];
    }

    const hMa = Number.isFinite(highMA[i]) ? highMA[i] : h;
    const lMa = Number.isFinite(lowMA[i]) ? lowMA[i] : l;
    const prevLow = i > 0 && Number.isFinite(htLow[i - 1]) ? htLow[i - 1] : l;
    const prevHigh = i > 0 && Number.isFinite(htHigh[i - 1]) ? htHigh[i - 1] : h;

    if (nextTrend === 1) {
      maxLowPrice = Math.max(lowestL, maxLowPrice);
      if (hMa < maxLowPrice && c < prevLow) {
        trend = 1;
        nextTrend = 0;
        minHighPrice = highestH;
      }
    } else {
      minHighPrice = Math.min(highestH, minHighPrice);
      if (lMa > minHighPrice && c > prevHigh) {
        trend = 0;
        nextTrend = 1;
        maxLowPrice = lowestL;
      }
    }

    const prevTrend = i > 0 ? htTrendArr[i - 1] : trend;
    if (trend === 0) {
      if (i > 0 && prevTrend !== 0) {
        up = down;
      } else {
        up = up === 0 ? maxLowPrice : Math.max(maxLowPrice, up);
      }
    } else {
      if (i > 0 && prevTrend !== 1) {
        down = up;
      } else {
        down = down === 0 ? minHighPrice : Math.min(minHighPrice, down);
      }
    }

    htTrendArr[i] = trend;
    htLine[i] = trend === 0 ? up : down;
  }

  return { htLine, htTrendArr };
}

function buildDailyAtrLookup(dailyCandles, atrLength, gmtOffset) {
  if (!Array.isArray(dailyCandles) || dailyCandles.length === 0) {
    return {
      dailyCandles: [],
      dailyAtrArr: [],
      getForDayKey: () => ({ current: NaN, prev: NaN, prevBar: null }),
    };
  }
  const tr = computeTrueRange(dailyCandles);
  const dailyAtrArr = rma(tr, atrLength);
  const dayKeys = dailyCandles.map((c) => getLocalDayKey(c.time, gmtOffset));

  function getForDayKey(targetDayKey) {
    let idx = -1;
    let lo = 0;
    let hi = dayKeys.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (dayKeys[mid] <= targetDayKey) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (idx < 0) return { current: NaN, prev: NaN, prevBar: null };

    const isSameDay = dayKeys[idx] === targetDayKey;
    const prevIdx = isSameDay ? idx - 1 : idx;
    return {
      current: dailyAtrArr[idx],
      prev: prevIdx >= 0 ? dailyAtrArr[prevIdx] : NaN,
      prevBar: prevIdx >= 0 ? dailyCandles[prevIdx] : null,
    };
  }

  return { dailyCandles, dailyAtrArr, getForDayKey };
}

export const keepItSimpleIndicator = {
  id: 'keep_it_simple',
  name: 'Keep It Simple v2.0',
  shortName: 'KIS v2.0',
  category: 'Institutional & Zones',
  description:
    'Dynamic Step Line (28 sources & 6 box methods), 3 Supertrends, HalfTrend, Smart EMA + 37 MAs/Kernels, Dashboard, Institutional/Reversal/Deflect/Open Zones & CPR',

  defaultParams: {
    // 01. Source Data
    stepDataSource: 'Real Price',
    stepSrcLength: 9,

    // 02. Dynamic Step Line & Candle Color
    showStep: true,
    stepColorMode: 'Normal Step Line',
    candleColorMode: 'Smart EMA',
    candleUpColor: '#00ff00',
    candleDownColor: '#ff0000',
    candleNeutralColor: '#9c27b0',
    stepMode: 'Daily ATR %',
    valueInput: 0.1,
    atrLength: 5,
    tradingHours: 6.5,
    dailyATRMult: 0.25,
    reversalProtection: 0,
    stepBullColor: '#00bcd4',
    stepBearColor: '#e91e63',

    // 03. Step Line Supertrend
    showStepST: false,
    showStepSTLabels: false,
    stepSTLength: 20,
    stepSTFactor: 4.0,
    stepSTBuyColor: '#00ff00',
    stepSTSellColor: '#ff0000',

    // 04. Normal Supertrend 1
    showST1: false,
    showST1Labels: false,
    st1Length: 10,
    st1Factor: 1.5,

    // 05. Normal Supertrend 2
    showST2: false,
    showST2Labels: false,
    st2Length: 10,
    st2Factor: 3.0,

    // 06. HalfTrend
    showHT: false,
    htSourceStr: 'Real Price',
    htSrcLength: 9,
    amplitude: 2,
    htUpColor: '#2962ff',
    htDownColor: '#e91e63',

    // 07. Moving Average
    esShowSmart: false,
    esSmartMode: 'Scaled',
    esSmartLen: 5,
    esSmartBase: '30m',
    showEMA: false,
    emaType: 'EMA',
    emaLen: 10,
    emaColor: '#ff0000',
    showEMACloud: false,
    showEMACross: false,

    // 11. Dashboard
    showDash: false,
    dashSizeStr: 'Normal',

    // 13. Master Fib Levels
    esFibTop: 0.56,
    esFibMid: 0.5,
    esFibBottom: 0.44,
    esShowTop: false,
    esShowMid: false,
    esShowBot: false,
    esShowFill: true,

    // 14. Open Zone
    esShowOpen: false,
    esOpenTf: '5m',
    esOpenCol: '#787b86',

    // 15. Institution Zone
    esShowInst1: true,
    esInst1Tf: '5m',
    esInst1Col: '#ff0000',

    // 16. Deflect Zone
    esShowDef: false,
    esDefTf: '30m',
    esDefLen: 5,
    esDefCol: '#7393b3',
    esDefStart: 'From Candle Start',
    esDefTill: '12:45',

    // 18. Reversal Zone
    esShowRev: true,
    esRevTf: '30m',
    esRevCol: '#ff9800',
    esRevStart: 'From Candle Start',

    // 19. CPR
    esShowCpr: false,
    esCprCentralLine: '#000000',
    esCprZoneColor: false,
    esCprUpperCol: '#089981',
    esCprLowerCol: '#f23645',
    esCprZoneTransp: 75,
  },

  paramSchema: [
    // 01. Source Data
    {
      key: 'stepDataSource',
      label: 'Step Data Source',
      type: 'select',
      group: '01. Source Data',
      options: STEP_SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'stepSrcLength', label: 'Source Length', type: 'number', min: 1, max: 500, step: 1, group: '01. Source Data' },

    // 02. Dynamic Step Line
    { key: 'showStep', label: 'Show Step Line', type: 'boolean', group: '02. Dynamic Step Line' },
    {
      key: 'stepColorMode',
      label: 'Step Line Color',
      type: 'select',
      group: '02. Dynamic Step Line',
      options: [
        { value: 'Normal Step Line', label: 'Normal Step Line' },
        { value: 'Dynamic Candles Breakout/Breakdown', label: 'Dynamic Candles Breakout/Breakdown' },
      ],
    },
    {
      key: 'candleColorMode',
      label: 'Candle Colors',
      type: 'select',
      group: '02. Dynamic Step Line',
      options: [
        { value: 'None', label: 'None' },
        { value: 'As Per Step Line', label: 'As Per Step Line' },
        { value: 'As Per Step Line Breakout/Breakdown', label: 'As Per Step Line Breakout/Breakdown' },
        { value: 'RSI', label: 'RSI' },
        { value: 'Supertrend 1 & 2', label: 'Supertrend 1 & 2' },
        { value: 'HalfTrend', label: 'HalfTrend' },
        { value: 'Smart EMA', label: 'Smart EMA' },
      ],
    },
    { key: 'candleUpColor', label: 'Candle Up Color', type: 'color', group: '02. Dynamic Step Line' },
    { key: 'candleDownColor', label: 'Candle Down Color', type: 'color', group: '02. Dynamic Step Line' },
    { key: 'candleNeutralColor', label: 'Candle Neutral Color', type: 'color', group: '02. Dynamic Step Line' },
    {
      key: 'stepMode',
      label: 'Box Method',
      type: 'select',
      group: '02. Dynamic Step Line',
      options: [
        { value: 'Fixed Points', label: 'Fixed Points' },
        { value: 'Percentage (Fixed)', label: 'Percentage (Fixed)' },
        { value: 'Percentage (Compounding)', label: 'Percentage (Compounding)' },
        { value: 'ATR Points', label: 'ATR Points' },
        { value: 'Session ATR', label: 'Session ATR' },
        { value: 'Daily ATR %', label: 'Daily ATR %' },
      ],
    },
    { key: 'valueInput', label: 'Input (Points or %)', type: 'number', min: 0.001, max: 100000, step: 'any', group: '02. Dynamic Step Line' },
    { key: 'atrLength', label: 'ATR Length', type: 'number', min: 1, max: 200, step: 1, group: '02. Dynamic Step Line' },
    { key: 'tradingHours', label: 'Trading Hours', type: 'number', min: 1, max: 24, step: 0.5, group: '02. Dynamic Step Line' },
    { key: 'dailyATRMult', label: 'Daily ATR Multiplier', type: 'number', min: 0.01, max: 20, step: 0.05, group: '02. Dynamic Step Line' },
    { key: 'reversalProtection', label: 'Reversal Protection (Bricks)', type: 'number', min: 0, max: 10, step: 1, group: '02. Dynamic Step Line' },
    { key: 'stepBullColor', label: 'Step Up Color', type: 'color', group: '02. Dynamic Step Line' },
    { key: 'stepBearColor', label: 'Step Down Color', type: 'color', group: '02. Dynamic Step Line' },

    // 03. Step Line Supertrend
    { key: 'showStepST', label: 'Show Step Supertrend', type: 'boolean', group: '03. Step Line Supertrend' },
    { key: 'showStepSTLabels', label: 'Show BUY/SELL Labels', type: 'boolean', group: '03. Step Line Supertrend' },
    { key: 'stepSTLength', label: 'ATR Length', type: 'number', min: 1, max: 200, step: 1, group: '03. Step Line Supertrend' },
    { key: 'stepSTFactor', label: 'Multiplier', type: 'number', min: 0.1, max: 20, step: 0.1, group: '03. Step Line Supertrend' },
    { key: 'stepSTBuyColor', label: 'Buy Color', type: 'color', group: '03. Step Line Supertrend' },
    { key: 'stepSTSellColor', label: 'Sell Color', type: 'color', group: '03. Step Line Supertrend' },

    // 04. Normal Supertrend 1
    { key: 'showST1', label: 'Show Supertrend 1', type: 'boolean', group: '04. Normal Supertrend 1' },
    { key: 'showST1Labels', label: 'Show BUY/SELL Labels', type: 'boolean', group: '04. Normal Supertrend 1' },
    { key: 'st1Length', label: 'ATR Length', type: 'number', min: 1, max: 200, step: 1, group: '04. Normal Supertrend 1' },
    { key: 'st1Factor', label: 'Multiplier', type: 'number', min: 0.1, max: 20, step: 0.1, group: '04. Normal Supertrend 1' },

    // 05. Normal Supertrend 2
    { key: 'showST2', label: 'Show Supertrend 2', type: 'boolean', group: '05. Normal Supertrend 2' },
    { key: 'showST2Labels', label: 'Show BUY/SELL Labels', type: 'boolean', group: '05. Normal Supertrend 2' },
    { key: 'st2Length', label: 'ATR Length', type: 'number', min: 1, max: 200, step: 1, group: '05. Normal Supertrend 2' },
    { key: 'st2Factor', label: 'Multiplier', type: 'number', min: 0.1, max: 20, step: 0.1, group: '05. Normal Supertrend 2' },

    // 06. HalfTrend
    { key: 'showHT', label: 'Show HalfTrend', type: 'boolean', group: '06. HalfTrend' },
    {
      key: 'htSourceStr',
      label: 'HalfTrend Source',
      type: 'select',
      group: '06. HalfTrend',
      options: STEP_SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'htSrcLength', label: 'Source Length', type: 'number', min: 1, max: 500, step: 1, group: '06. HalfTrend' },
    { key: 'amplitude', label: 'Amplitude', type: 'number', min: 1, max: 100, step: 1, group: '06. HalfTrend' },
    { key: 'htUpColor', label: 'Uptrend Color', type: 'color', group: '06. HalfTrend' },
    { key: 'htDownColor', label: 'Downtrend Color', type: 'color', group: '06. HalfTrend' },

    // 07. Moving Average
    { key: 'esShowSmart', label: 'Show Smart EMA', type: 'boolean', group: '07. Moving Average' },
    {
      key: 'esSmartMode',
      label: 'Smart EMA Mode',
      type: 'select',
      group: '07. Moving Average',
      options: [
        { value: 'Scaled', label: 'Scaled' },
        { value: 'Fixed (Base TF)', label: 'Fixed (Base TF)' },
      ],
    },
    { key: 'esSmartLen', label: 'Smart EMA Length (Base TF)', type: 'number', min: 1, max: 500, step: 1, group: '07. Moving Average' },
    {
      key: 'esSmartBase',
      label: 'Smart EMA Base Timeframe',
      type: 'timeframe',
      group: '07. Moving Average',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
    },
    { key: 'showEMA', label: 'Show EMA', type: 'boolean', group: '07. Moving Average' },
    {
      key: 'emaType',
      label: 'MV Type',
      type: 'select',
      group: '07. Moving Average',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'emaLen', label: 'Length', type: 'number', min: 1, max: 500, step: 1, group: '07. Moving Average' },
    { key: 'emaColor', label: 'Color', type: 'color', group: '07. Moving Average' },
    { key: 'showEMACloud', label: 'Show Cloud (Smart EMA & EMA)', type: 'boolean', group: '07. Moving Average' },
    { key: 'showEMACross', label: 'Show Crossover (Smart EMA & EMA)', type: 'boolean', group: '07. Moving Average' },

    // 11. Dashboard Settings
    { key: 'showDash', label: 'Show Dashboard', type: 'boolean', group: '11. Dashboard Settings' },
    {
      key: 'dashSizeStr',
      label: 'Dashboard Text Size',
      type: 'select',
      group: '11. Dashboard Settings',
      options: [
        { value: 'Tiny', label: 'Tiny' },
        { value: 'Small', label: 'Small' },
        { value: 'Normal', label: 'Normal' },
        { value: 'Large', label: 'Large' },
      ],
    },

    // 13. Master Fib Levels
    { key: 'esFibTop', label: 'Fib Top', type: 'number', min: 0, max: 1, step: 0.01, group: '13. Master Fib Levels' },
    { key: 'esFibMid', label: 'Fib Mid', type: 'number', min: 0, max: 1, step: 0.01, group: '13. Master Fib Levels' },
    { key: 'esFibBottom', label: 'Fib Bottom', type: 'number', min: 0, max: 1, step: 0.01, group: '13. Master Fib Levels' },
    { key: 'esShowTop', label: 'Show Top Line', type: 'boolean', group: '13. Master Fib Levels' },
    { key: 'esShowMid', label: 'Show Mid Line', type: 'boolean', group: '13. Master Fib Levels' },
    { key: 'esShowBot', label: 'Show Bottom Line', type: 'boolean', group: '13. Master Fib Levels' },
    { key: 'esShowFill', label: 'Show Fill', type: 'boolean', group: '13. Master Fib Levels' },

    // 14. Open Zone
    { key: 'esShowOpen', label: 'Show Open Zone', type: 'boolean', group: '14. Open Zone' },
    {
      key: 'esOpenTf',
      label: 'Open Candle Timeframe',
      type: 'timeframe',
      group: '14. Open Zone',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
    },
    { key: 'esOpenCol', label: 'Open Zone Color', type: 'color', group: '14. Open Zone' },

    // 15. Institution Zone
    { key: 'esShowInst1', label: 'Show Institution Zone 1', type: 'boolean', group: '15. Institution Zone' },
    {
      key: 'esInst1Tf',
      label: 'Institution Zone 1 TF',
      type: 'timeframe',
      group: '15. Institution Zone',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
    },
    { key: 'esInst1Col', label: 'Institution Zone 1 Color', type: 'color', group: '15. Institution Zone' },

    // 16. Deflect Zone
    { key: 'esShowDef', label: 'Show Deflect Zone', type: 'boolean', group: '16. Deflect Zone' },
    {
      key: 'esDefTf',
      label: 'Deflect Zone Timeframe',
      type: 'timeframe',
      group: '16. Deflect Zone',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
    },
    { key: 'esDefLen', label: 'Deflect EMA Length', type: 'number', min: 1, max: 200, step: 1, group: '16. Deflect Zone' },
    { key: 'esDefCol', label: 'Deflect Zone Color', type: 'color', group: '16. Deflect Zone' },
    {
      key: 'esDefStart',
      label: 'Zone Start',
      type: 'select',
      group: '16. Deflect Zone',
      options: [
        { value: 'From Candle Start', label: 'From Candle Start' },
        { value: 'From Candle End', label: 'From Candle End' },
      ],
    },
    {
      key: 'esDefTill',
      label: 'Deflect Zone Till',
      type: 'select',
      group: '16. Deflect Zone',
      options: DEFLECT_TILL_OPTIONS.map((v) => ({ value: v, label: v })),
    },

    // 18. Reversal Zone
    { key: 'esShowRev', label: 'Show Reversal Zone', type: 'boolean', group: '18. Reversal Zone' },
    {
      key: 'esRevTf',
      label: 'Reversal Zone Timeframe',
      type: 'timeframe',
      group: '18. Reversal Zone',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
    },
    { key: 'esRevCol', label: 'Reversal Zone Color', type: 'color', group: '18. Reversal Zone' },
    {
      key: 'esRevStart',
      label: 'Zone Start',
      type: 'select',
      group: '18. Reversal Zone',
      options: [
        { value: 'From Candle Start', label: 'From Candle Start' },
        { value: 'From Candle End', label: 'From Candle End' },
      ],
    },

    // 19. CPR
    { key: 'esShowCpr', label: 'Show CPR', type: 'boolean', group: '19. CPR' },
    { key: 'esCprCentralLine', label: 'CPR Central Line', type: 'color', group: '19. CPR' },
    { key: 'esCprZoneColor', label: 'CPR Zone Color', type: 'boolean', group: '19. CPR' },
    { key: 'esCprUpperCol', label: 'CPR Above Central Color', type: 'color', group: '19. CPR' },
    { key: 'esCprLowerCol', label: 'CPR Below Central Color', type: 'color', group: '19. CPR' },
    { key: 'esCprZoneTransp', label: 'CPR Zone Transparency', type: 'number', min: 0, max: 100, step: 1, group: '19. CPR' },
  ],

  getRequiredTimeframes(params = {}, chartInterval = '1d') {
    const p = { ...this.defaultParams, ...params };
    const tfs = new Set();

    const needDaily =
      p.stepMode === 'Session ATR' ||
      p.stepMode === 'Daily ATR %' ||
      p.showDash ||
      p.esShowCpr;
    if (needDaily && chartInterval !== '1d') {
      tfs.add('1d');
    }

    const calcSmart =
      p.esShowSmart || p.showEMACloud || p.showEMACross || p.candleColorMode === 'Smart EMA';
    if (calcSmart && p.esSmartMode === 'Fixed (Base TF)' && p.esSmartBase && p.esSmartBase !== chartInterval) {
      tfs.add(p.esSmartBase);
    }

    if (isIntradayTimeframe(chartInterval)) {
      if (p.esShowOpen && p.esOpenTf && p.esOpenTf !== chartInterval) tfs.add(p.esOpenTf);
      if (p.esShowInst1 && p.esInst1Tf && p.esInst1Tf !== chartInterval) tfs.add(p.esInst1Tf);
      if (p.esShowDef && p.esDefTf && p.esDefTf !== chartInterval) tfs.add(p.esDefTf);
      if (p.esShowRev && p.esRevTf && p.esRevTf !== chartInterval) tfs.add(p.esRevTf);
    }

    return Array.from(tfs);
  },

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    if (n === 0) {
      return { lines: [], markers: [], legendMap: new Map(), latestSummary: null, zones: [], fills: [] };
    }

    const chartInterval = context.interval || '1d';
    const gmtOffset = Number(context.gmtOffsetSeconds || 0);
    const rawCandles = Array.isArray(context.rawCandles) && context.rawCandles.length > 0
      ? context.rawCandles
      : bars;

    // 1. Standard Candle Data + Heikin Ashi Base on Raw Candles
    const stdOpens = rawCandles.map((c) => c.open);
    const stdHighs = rawCandles.map((c) => c.high);
    const stdLows = rawCandles.map((c) => c.low);
    const stdCloses = rawCandles.map((c) => c.close);
    const stdVolumes = rawCandles.map((c) => c.volume || 0);
    const stdTRRaw = computeTrueRange(rawCandles);
    const { haHigh: haHighRaw, haLow: haLowRaw, haClose: haCloseRaw } = computeHeikinAshiArrays(rawCandles);

    // Align raw series onto displayBars (1-to-1 on Candlesticks/HA, step-projected on Renko)
    const isDirect =
      rawCandles.length === n &&
      rawCandles[0]?.time === bars[0]?.time &&
      rawCandles[n - 1]?.time === bars[n - 1]?.time;

    const stdOpen = isDirect ? stdOpens : alignArrayToBars(rawCandles, stdOpens, bars);
    const stdHigh = isDirect ? stdHighs : alignArrayToBars(rawCandles, stdHighs, bars);
    const stdLow = isDirect ? stdLows : alignArrayToBars(rawCandles, stdLows, bars);
    const stdClose = isDirect ? stdCloses : alignArrayToBars(rawCandles, stdCloses, bars);
    const stdTR = isDirect ? stdTRRaw : alignArrayToBars(rawCandles, stdTRRaw, bars);
    const nativeOpen = bars.map((b) => b.open);
    const nativeHigh = bars.map((b) => b.high);
    const nativeLow = bars.map((b) => b.low);
    const nativeClose = bars.map((b) => b.close);

    // Daily candles for Daily ATR %, Session ATR, Dashboard, and CPR
    const dailyCandles =
      chartInterval === '1d'
        ? rawCandles
        : context.getCandlesForTimeframe?.('1d') || [];
    const dailyLookup = buildDailyAtrLookup(dailyCandles, Math.max(1, Number(p.atrLength) || 5), gmtOffset);

    // 2. Step Source & Step Distance
    const stepSrcRaw =
      p.stepDataSource === 'Chart Native'
        ? nativeClose
        : alignArrayToBars(
            rawCandles,
            resolveTransformedSeries({
              method: p.stepDataSource,
              stdArr: stdCloses,
              nativeArr: stdCloses,
              haArr: haCloseRaw,
              volumes: stdVolumes,
              length: p.stepSrcLength,
            }),
            bars
          );

    const stepAtrLen = Math.max(1, Number(p.atrLength) || 5);
    const stepATRRaw = p.stepMode === 'ATR Points' ? rma(stdTRRaw, stepAtrLen) : [];
    const stepATR = p.stepMode === 'ATR Points'
      ? (isDirect ? stepATRRaw : alignArrayToBars(rawCandles, stepATRRaw, bars))
      : [];

    const tradingHours = Math.max(1, Number(p.tradingHours) || 6.5);
    const dailyATRMult = Math.max(0.01, Number(p.dailyATRMult) || 0.25);
    const valueInput = Math.max(0.001, Number(p.valueInput) || 0.1);
    const revProt = Math.max(0, Math.min(10, Math.floor(Number(p.reversalProtection) || 0)));

    const stepPriceArr = new Array(n).fill(NaN);
    const stepDirArr = new Array(n).fill(0);
    const colorDirArr = new Array(n).fill(0);
    const stepDistArr = new Array(n).fill(NaN);

    let stepPrice = NaN;
    let stepDirection = 0;
    let reversalCount = 0;
    let lastDayKey = null;
    let prevDailyATR = NaN;
    let latestDailyATR = NaN;

    for (let i = 0; i < n; i++) {
      const sSrc = stepSrcRaw[i];
      const realT = bars[i].realTime ?? bars[i].time;
      const dayKey = getLocalDayKey(realT, gmtOffset);
      const dayInfo = dailyLookup.getForDayKey(dayKey);
      latestDailyATR = dayInfo.current;

      if (dayKey !== lastDayKey) {
        lastDayKey = dayKey;
        if (Number.isFinite(dayInfo.prev)) {
          prevDailyATR = dayInfo.prev;
        } else if (Number.isFinite(dayInfo.current)) {
          prevDailyATR = dayInfo.current;
        }
      }

      let dist = NaN;
      if (p.stepMode === 'Fixed Points') {
        dist = valueInput;
      } else if (p.stepMode === 'ATR Points') {
        dist = stepATR[i];
      } else if (p.stepMode === 'Session ATR') {
        dist = Number.isFinite(dayInfo.current) ? dayInfo.current / tradingHours / 2.0 : NaN;
      } else if (p.stepMode === 'Percentage (Fixed)') {
        dist = Number.isFinite(sSrc) ? sSrc * (valueInput / 100.0) : NaN;
      } else if (p.stepMode === 'Daily ATR %') {
        dist = Number.isFinite(prevDailyATR) ? prevDailyATR * dailyATRMult : NaN;
      }

      if (!Number.isFinite(stepPrice)) {
        if (Number.isFinite(sSrc)) {
          stepPrice = sSrc;
          stepDirection = 0;
          reversalCount = 0;
        }
      } else if (Number.isFinite(sSrc) && sSrc > 0) {
        if (p.stepMode === 'Percentage (Compounding)') {
          const pct = valueInput / 100.0;
          if (sSrc >= stepPrice * (1 + pct)) {
            const bricks = Math.floor(Math.log(sSrc / stepPrice) / Math.log(1 + pct));
            if (bricks > 0) {
              stepPrice *= Math.pow(1 + pct, bricks);
              if (stepDirection === 0) stepDirection = 1;
              else if (stepDirection === 1) reversalCount = 0;
              else if (stepDirection === -1) {
                reversalCount += bricks;
                if (reversalCount > revProt) {
                  stepDirection = 1;
                  reversalCount = 0;
                }
              }
            }
          } else if (sSrc <= stepPrice * (1 - pct)) {
            const bricks = Math.floor(Math.log(stepPrice / sSrc) / -Math.log(1 - pct));
            if (bricks > 0) {
              stepPrice *= Math.pow(1 - pct, bricks);
              if (stepDirection === 0) stepDirection = -1;
              else if (stepDirection === -1) reversalCount = 0;
              else if (stepDirection === 1) {
                reversalCount += bricks;
                if (reversalCount > revProt) {
                  stepDirection = -1;
                  reversalCount = 0;
                }
              }
            }
          }
          dist = stepPrice * pct;
        } else if (Number.isFinite(dist) && dist > 0) {
          if (sSrc >= stepPrice + dist) {
            const bricks = Math.floor((sSrc - stepPrice) / dist);
            if (bricks > 0) {
              stepPrice += bricks * dist;
              if (stepDirection === 0) stepDirection = 1;
              else if (stepDirection === 1) reversalCount = 0;
              else if (stepDirection === -1) {
                reversalCount += bricks;
                if (reversalCount > revProt) {
                  stepDirection = 1;
                  reversalCount = 0;
                }
              }
            }
          } else if (sSrc <= stepPrice - dist) {
            const bricks = Math.floor((stepPrice - sSrc) / dist);
            if (bricks > 0) {
              stepPrice -= bricks * dist;
              if (stepDirection === 0) stepDirection = -1;
              else if (stepDirection === -1) reversalCount = 0;
              else if (stepDirection === 1) {
                reversalCount += bricks;
                if (reversalCount > revProt) {
                  stepDirection = -1;
                  reversalCount = 0;
                }
              }
            }
          }
        }
      }

      let colorDir = stepDirection;
      if (p.stepColorMode === 'Dynamic Candles Breakout/Breakdown' && Number.isFinite(sSrc) && Number.isFinite(stepPrice)) {
        if (sSrc > stepPrice) colorDir = 1;
        else if (sSrc < stepPrice) colorDir = -1;
      }

      stepPriceArr[i] = stepPrice;
      stepDirArr[i] = stepDirection;
      colorDirArr[i] = colorDir;
      stepDistArr[i] = dist;
    }

    const lines = [];
    const markers = [];
    const fills = [];
    const zones = [];

    // Emit Step Line (LineType.WithSteps = 1)
    if (p.showStep) {
      const stepPoints = bars.map((b, i) => ({
        time: b.time,
        value: stepPriceArr[i],
        color:
          colorDirArr[i] === 1
            ? p.stepBullColor
            : colorDirArr[i] === -1
            ? p.stepBearColor
            : '#787b86',
      }));
      lines.push(
        ...buildColoredSegments(stepPoints, {
          lineWidth: 3,
          lineType: 1,
          lastValueOnEnd: false,
          prefix: 'kis-step',
        })
      );
    }

    // Helper for adding linebr Supertrend + Fill + BUY/SELL markers
    function addSupertrendOverlay({
      prefix,
      showLine,
      showLabels,
      buyLine,
      sellLine,
      dirArr,
      buyColor,
      sellColor,
    }) {
      if (!showLine) return;
      const buyPts = [];
      const sellPts = [];
      for (let i = 0; i < n; i++) {
        const t = bars[i].time;
        if (Number.isFinite(buyLine[i])) {
          buyPts.push({ time: t, value: buyLine[i], color: buyColor });
        } else if (buyPts.length > 0 && Number.isFinite(buyPts[buyPts.length - 1].value)) {
          buyPts.push({ time: t, value: NaN, color: buyColor });
        }
        if (Number.isFinite(sellLine[i])) {
          sellPts.push({ time: t, value: sellLine[i], color: sellColor });
        } else if (sellPts.length > 0 && Number.isFinite(sellPts[sellPts.length - 1].value)) {
          sellPts.push({ time: t, value: NaN, color: sellColor });
        }

        if (showLabels && i > 0) {
          if (dirArr[i] === 1 && dirArr[i - 1] === -1 && Number.isFinite(buyLine[i])) {
            markers.push({
              time: t,
              position: 'belowBar',
              color: buyColor,
              shape: 'arrowUp',
              text: 'BUY',
              size: 1,
            });
          } else if (dirArr[i] === -1 && dirArr[i - 1] === 1 && Number.isFinite(sellLine[i])) {
            markers.push({
              time: t,
              position: 'aboveBar',
              color: sellColor,
              shape: 'arrowDown',
              text: 'SELL',
              size: 1,
            });
          }
        }
      }

      lines.push(...buildColoredSegments(buyPts, { lineWidth: 1, lineType: 0, prefix: `${prefix}-b` }));
      lines.push(...buildColoredSegments(sellPts, { lineWidth: 1, lineType: 0, prefix: `${prefix}-s` }));

      // Subtle fill between ST line and close (matching color.new(..., 92) -> alpha 0.08)
      const bandPoints = bars.map((b, i) => {
        const stVal = Number.isFinite(buyLine[i]) ? buyLine[i] : sellLine[i];
        const col = Number.isFinite(buyLine[i])
          ? hexToRgba(buyColor, 0.08)
          : Number.isFinite(sellLine[i])
          ? hexToRgba(sellColor, 0.08)
          : null;
        return { time: b.time, y1: stVal, y2: b.close, color: col };
      });
      fills.push({ id: `${prefix}-fill`, points: bandPoints });
    }

    // 3. Step Line Supertrend
    if (p.showStepST) {
      const stepSTATR = isDirect
        ? rma(stdTRRaw, Math.max(1, Number(p.stepSTLength) || 20))
        : alignArrayToBars(rawCandles, rma(stdTRRaw, Math.max(1, Number(p.stepSTLength) || 20)), bars);
      const stepSTRes = computePineSupertrend(
        stepPriceArr,
        stepSTATR,
        Math.max(0.1, Number(p.stepSTFactor) || 4.0),
        stepPriceArr
      );
      addSupertrendOverlay({
        prefix: 'kis-stepst',
        showLine: p.showStepST,
        showLabels: p.showStepSTLabels,
        buyLine: stepSTRes.buyLine,
        sellLine: stepSTRes.sellLine,
        dirArr: stepSTRes.direction,
        buyColor: p.stepSTBuyColor,
        sellColor: p.stepSTSellColor,
      });
    }

    // 4. Normal Supertrend 1
    let st1Dir = new Array(n).fill(0);
    if (p.showST1 || p.candleColorMode === 'Supertrend 1 & 2') {
      const st1ATR = rma(stdTRRaw, Math.max(1, Number(p.st1Length) || 10));
      const hl2Raw = rawCandles.map((c) => (c.high + c.low) / 2.0);
      const rawRes = computePineSupertrend(
        hl2Raw,
        st1ATR,
        Math.max(0.1, Number(p.st1Factor) || 1.5),
        stdCloses
      );
      const buy1 = isDirect ? rawRes.buyLine : alignArrayToBars(rawCandles, rawRes.buyLine, bars);
      const sell1 = isDirect ? rawRes.sellLine : alignArrayToBars(rawCandles, rawRes.sellLine, bars);
      st1Dir = isDirect ? rawRes.direction : alignArrayToBars(rawCandles, rawRes.direction, bars);
      addSupertrendOverlay({
        prefix: 'kis-st1',
        showLine: p.showST1,
        showLabels: p.showST1Labels,
        buyLine: buy1,
        sellLine: sell1,
        dirArr: st1Dir,
        buyColor: '#00ff00',
        sellColor: '#ff0000',
      });
    }

    // 5. Normal Supertrend 2
    let st2Dir = new Array(n).fill(0);
    if (p.showST2 || p.candleColorMode === 'Supertrend 1 & 2') {
      const st2ATR = rma(stdTRRaw, Math.max(1, Number(p.st2Length) || 10));
      const hl2Raw = rawCandles.map((c) => (c.high + c.low) / 2.0);
      const rawRes = computePineSupertrend(
        hl2Raw,
        st2ATR,
        Math.max(0.1, Number(p.st2Factor) || 3.0),
        stdCloses
      );
      const buy2 = isDirect ? rawRes.buyLine : alignArrayToBars(rawCandles, rawRes.buyLine, bars);
      const sell2 = isDirect ? rawRes.sellLine : alignArrayToBars(rawCandles, rawRes.sellLine, bars);
      st2Dir = isDirect ? rawRes.direction : alignArrayToBars(rawCandles, rawRes.direction, bars);
      addSupertrendOverlay({
        prefix: 'kis-st2',
        showLine: p.showST2,
        showLabels: p.showST2Labels,
        buyLine: buy2,
        sellLine: sell2,
        dirArr: st2Dir,
        buyColor: '#00ff00',
        sellColor: '#ff0000',
      });
    }

    // 6. HalfTrend
    let htTrendArr = new Array(n).fill(0);
    if (p.showHT || p.candleColorMode === 'HalfTrend') {
      const htLen = Math.max(1, Number(p.htSrcLength) || 9);
      const htAmp = Math.max(1, Number(p.amplitude) || 2);
      if (p.htSourceStr === 'Chart Native') {
        const htRes = computeHalfTrend(nativeHigh, nativeLow, nativeClose, htAmp);
        htTrendArr = htRes.htTrendArr;
        if (p.showHT) {
          const pts = bars.map((b, i) => ({
            time: b.time,
            value: htRes.htLine[i],
            color: htTrendArr[i] === 0 ? p.htUpColor : p.htDownColor,
            connectPrevious: true,
          }));
          lines.push(...buildColoredSegments(pts, { lineWidth: 2, prefix: 'kis-ht' }));
        }
      } else {
        const htH = resolveTransformedSeries({
          method: p.htSourceStr,
          stdArr: stdHighs,
          nativeArr: stdHighs,
          haArr: haHighRaw,
          volumes: stdVolumes,
          length: htLen,
        });
        const htL = resolveTransformedSeries({
          method: p.htSourceStr,
          stdArr: stdLows,
          nativeArr: stdLows,
          haArr: haLowRaw,
          volumes: stdVolumes,
          length: htLen,
        });
        const htC = resolveTransformedSeries({
          method: p.htSourceStr,
          stdArr: stdCloses,
          nativeArr: stdCloses,
          haArr: haCloseRaw,
          volumes: stdVolumes,
          length: htLen,
        });
        const rawHt = computeHalfTrend(htH, htL, htC, htAmp);
        htTrendArr = isDirect ? rawHt.htTrendArr : alignArrayToBars(rawCandles, rawHt.htTrendArr, bars);
        const alignedHtLine = isDirect ? rawHt.htLine : alignArrayToBars(rawCandles, rawHt.htLine, bars);
        if (p.showHT) {
          const pts = bars.map((b, i) => ({
            time: b.time,
            value: alignedHtLine[i],
            color: htTrendArr[i] === 0 ? p.htUpColor : p.htDownColor,
            connectPrevious: true,
          }));
          lines.push(...buildColoredSegments(pts, { lineWidth: 2, prefix: 'kis-ht' }));
        }
      }
    }

    // 7. Moving Averages & Cloud / Crossover
    const calcSmartEMA =
      p.esShowSmart || p.showEMACloud || p.showEMACross || p.candleColorMode === 'Smart EMA';
    const calcEMA =
      p.showEMA || p.showEMACloud || p.showEMACross || p.candleColorMode === 'Smart EMA';

    let smartEmaArr = new Array(n).fill(NaN);
    if (calcSmartEMA) {
      const smartBaseLen = Math.max(1, Number(p.esSmartLen) || 5);
      if (p.esSmartMode === 'Fixed (Base TF)') {
        const baseTf = p.esSmartBase || '30m';
        const baseCandles =
          baseTf === chartInterval
            ? rawCandles
            : context.getCandlesForTimeframe?.(baseTf) || [];
        if (baseCandles.length > 0) {
          const baseEma = ema(
            baseCandles.map((c) => c.close),
            smartBaseLen
          );
          smartEmaArr = alignArrayToBars(baseCandles, baseEma, bars);
        } else {
          smartEmaArr = alignArrayToBars(rawCandles, ema(stdCloses, smartBaseLen), bars);
        }
      } else {
        const tfMin = getStepSeconds(chartInterval) / 60.0;
        const baseMin = getStepSeconds(p.esSmartBase || '30m') / 60.0;
        const scaledLen =
          tfMin >= baseMin ? smartBaseLen : Math.max(1, Math.round((smartBaseLen * baseMin) / tfMin));
        const rawSmart = ema(stdCloses, scaledLen);
        smartEmaArr = isDirect ? rawSmart : alignArrayToBars(rawCandles, rawSmart, bars);
      }

      if (p.esShowSmart) {
        const pts = bars
          .map((b, i) => ({ time: b.time, value: smartEmaArr[i] }))
          .filter((pt) => Number.isFinite(pt.value));
        if (pts.length > 0) {
          lines.push({
            id: 'kis-smart-ema',
            color: '#2962ff',
            lineWidth: 2,
            lastValueVisible: false,
            data: pts,
          });
        }
      }
    }

    let emaValArr = new Array(n).fill(NaN);
    if (calcEMA) {
      const maLen = Math.max(1, Number(p.emaLen) || 10);
      const rawEmaVal = kernelRegression(maLen, p.emaType || 'EMA', stdCloses, stdVolumes, haCloseRaw);
      emaValArr = isDirect ? rawEmaVal : alignArrayToBars(rawCandles, rawEmaVal, bars);

      if (p.showEMA) {
        const pts = bars
          .map((b, i) => ({ time: b.time, value: emaValArr[i] }))
          .filter((pt) => Number.isFinite(pt.value));
        if (pts.length > 0) {
          lines.push({
            id: 'kis-ema',
            color: p.emaColor || '#ff0000',
            lineWidth: 1,
            lastValueVisible: false,
            data: pts,
          });
        }
      }
    }

    if (p.showEMACloud && calcSmartEMA && calcEMA) {
      const cloudPts = bars.map((b, i) => {
        const sVal = smartEmaArr[i];
        const eVal = emaValArr[i];
        if (!Number.isFinite(sVal) || !Number.isFinite(eVal)) {
          return { time: b.time, y1: NaN, y2: NaN, color: null };
        }
        return {
          time: b.time,
          y1: sVal,
          y2: eVal,
          color: eVal > sVal ? 'rgba(0, 255, 0, 0.15)' : 'rgba(255, 0, 0, 0.15)',
        };
      });
      fills.push({ id: 'kis-ema-cloud', points: cloudPts });
    }

    if (p.showEMACross && calcSmartEMA && calcEMA) {
      for (let i = 1; i < n; i++) {
        const prevE = emaValArr[i - 1];
        const prevS = smartEmaArr[i - 1];
        const currE = emaValArr[i];
        const currS = smartEmaArr[i];
        if (
          !Number.isFinite(prevE) ||
          !Number.isFinite(prevS) ||
          !Number.isFinite(currE) ||
          !Number.isFinite(currS)
        ) {
          continue;
        }
        if (prevE <= prevS && currE > currS) {
          markers.push({
            time: bars[i].time,
            position: 'belowBar',
            color: '#00c853',
            shape: 'arrowUp',
            text: 'BUY',
            size: 1,
          });
        } else if (prevE >= prevS && currE < currS) {
          markers.push({
            time: bars[i].time,
            position: 'aboveBar',
            color: '#ff1744',
            shape: 'arrowDown',
            text: 'SELL',
            size: 1,
          });
        }
      }
    }

    // 12. Candle Colors
    let barColors = null;
    if (p.candleColorMode && p.candleColorMode !== 'None') {
      barColors = new Map();
      const rsiArr = p.candleColorMode === 'RSI' ? rsi(nativeClose, 14) : null;
      for (let i = 0; i < n; i++) {
        let col = p.candleNeutralColor;
        if (p.candleColorMode === 'As Per Step Line') {
          col =
            colorDirArr[i] === 1
              ? p.stepBullColor
              : colorDirArr[i] === -1
              ? p.stepBearColor
              : p.candleNeutralColor;
        } else if (p.candleColorMode === 'As Per Step Line Breakout/Breakdown') {
          const s = stepSrcRaw[i];
          const sp = stepPriceArr[i];
          col =
            Number.isFinite(s) && Number.isFinite(sp)
              ? s > sp
                ? p.stepBullColor
                : s < sp
                ? p.stepBearColor
                : p.candleNeutralColor
              : p.candleNeutralColor;
        } else if (p.candleColorMode === 'RSI') {
          const r = rsiArr[i];
          col =
            Number.isFinite(r)
              ? r > 50
                ? p.candleUpColor
                : r < 50
                ? p.candleDownColor
                : p.candleNeutralColor
              : p.candleNeutralColor;
        } else if (p.candleColorMode === 'Smart EMA') {
          const e = emaValArr[i];
          const s = smartEmaArr[i];
          col =
            Number.isFinite(e) && Number.isFinite(s)
              ? e > s
                ? p.candleUpColor
                : e < s
                ? p.candleDownColor
                : p.candleNeutralColor
              : p.candleNeutralColor;
        } else if (p.candleColorMode === 'HalfTrend') {
          col = htTrendArr[i] === 0 ? p.candleUpColor : p.candleDownColor;
        } else if (p.candleColorMode === 'Supertrend 1 & 2') {
          col =
            st1Dir[i] === 1 && st2Dir[i] === 1
              ? p.candleUpColor
              : st1Dir[i] === -1 && st2Dir[i] === -1
              ? p.candleDownColor
              : p.candleNeutralColor;
        }
        barColors.set(bars[i].time, col);
      }
    }

    // 13-19. Intraday Zones & CPR (Open, Institution, Deflect, Reversal, CPR)
    const intradayOk = isIntradayTimeframe(chartInterval);
    if (intradayOk && rawCandles.length > 0) {
      const fibTop = Number(p.esFibTop ?? 0.56);
      const fibMid = Number(p.esFibMid ?? 0.5);
      const fibBot = Number(p.esFibBottom ?? 0.44);
      const fadeColor = 'rgba(128, 128, 128, 0.12)';
      const borderColor = '#131722';

      // Build day sessions from rawCandles
      const sessions = [];
      let currDay = null;
      let currSess = null;
      for (const c of rawCandles) {
        const dk = getLocalDayKey(c.time, gmtOffset);
        if (dk !== currDay) {
          currDay = dk;
          currSess = {
            dayKey: dk,
            startReal: c.time,
            endReal: c.time,
          };
          sessions.push(currSess);
        } else if (currSess) {
          currSess.endReal = c.time;
        }
      }

      const mapZoneToDisplay = (z) => {
        const x1 = mapRealTimeToDisplayTime(z.x1Real, bars);
        const x2 = mapRealTimeToDisplayTime(z.x2Real, bars);
        if (x1 == null || x2 == null) return null;
        return {
          x1,
          x2,
          pTop: z.pTop,
          pBot: z.pBot,
          pMid: z.pMid,
          fillColor: p.esShowFill ? z.fillColor : null,
          lineColor: z.lineColor || borderColor,
          showTop: Boolean(z.showTop ?? p.esShowTop),
          showMid: Boolean(z.showMid ?? p.esShowMid),
          showBot: Boolean(z.showBot ?? p.esShowBot),
          lineWidth: 2,
          isLineOnly: Boolean(z.isLineOnly),
        };
      };

      const makeFibZone = (x1Real, low, high, x2Real, fillColor) => {
        const rng = high - low;
        return {
          x1Real,
          x2Real: Math.max(x1Real, x2Real),
          pBot: low + rng * fibBot,
          pTop: low + rng * fibTop,
          pMid: low + rng * fibMid,
          fillColor,
        };
      };

      const getTfCandles = (tf) => {
        if (!tf || tf === chartInterval) return rawCandles;
        const mtf = context.getCandlesForTimeframe?.(tf);
        return Array.isArray(mtf) && mtf.length > 0 ? mtf : rawCandles;
      };

      // Group any TF candles by local dayKey
      const groupByDay = (candles) => {
        const map = new Map();
        for (const c of candles) {
          const dk = getLocalDayKey(c.time, gmtOffset);
          if (!map.has(dk)) map.set(dk, []);
          map.get(dk).push(c);
        }
        return map;
      };

      // 14. Open Zone
      if (p.esShowOpen) {
        const openCandles = getTfCandles(p.esOpenTf);
        const openByDay = groupByDay(openCandles);
        const fillCol = hexToRgba(p.esOpenCol || '#787b86', 0.30);
        for (const sess of sessions) {
          const dayBars = openByDay.get(sess.dayKey);
          if (!dayBars || dayBars.length === 0) continue;
          const first = dayBars[0];
          const z = makeFibZone(first.time, first.low, first.high, sess.endReal, fillCol);
          const mapped = mapZoneToDisplay(z);
          if (mapped) zones.push(mapped);
        }
      }

      // 15. Institution Zone 1
      if (p.esShowInst1) {
        const instCandles = getTfCandles(p.esInst1Tf);
        const instByDay = groupByDay(instCandles);
        const fillCol = hexToRgba(p.esInst1Col || '#ff0000', 0.70);
        for (const sess of sessions) {
          const dayBars = instByDay.get(sess.dayKey);
          if (!dayBars || dayBars.length < 2) continue;
          const bear = dayBars.find((c) => c.time > sess.startReal && c.close < c.open);
          if (!bear) continue;
          const z = makeFibZone(bear.time, bear.low, bear.high, sess.endReal, fillCol);
          const mapped = mapZoneToDisplay(z);
          if (mapped) zones.push(mapped);
        }
      }

      // 16. Deflect Zone
      if (p.esShowDef) {
        const defCandles = getTfCandles(p.esDefTf);
        const defStepSec = getStepSeconds(p.esDefTf || '30m');
        const defEma = ema(
          defCandles.map((c) => c.close),
          Math.max(1, Number(p.esDefLen) || 5)
        );
        const defByDay = new Map();
        defCandles.forEach((c, idx) => {
          const dk = getLocalDayKey(c.time, gmtOffset);
          if (!defByDay.has(dk)) defByDay.set(dk, []);
          defByDay.get(dk).push({ c, emaVal: defEma[idx] });
        });

        const fillCol = hexToRgba(p.esDefCol || '#7393b3', 0.30);
        for (const sess of sessions) {
          const dayItems = defByDay.get(sess.dayKey);
          if (!dayItems || dayItems.length === 0) continue;
          const tillTs = getTimestampForLocalHM(sess.startReal, gmtOffset, p.esDefTill);
          const dayZones = [];
          let prevDeflect = false;
          let prevSide = 0;
          let prevClose = NaN;

          for (const { c, emaVal } of dayItems) {
            if (c.time < sess.startReal || !Number.isFinite(emaVal)) continue;
            const isAbove = c.low > emaVal;
            const isBelow = c.high < emaVal;
            if (isAbove || isBelow) {
              const side = isAbove ? 1 : -1;
              const cont = prevDeflect && side === prevSide;
              const ok = !cont || (side === -1 ? c.close < prevClose : c.close > prevClose);
              if (ok && c.time <= tillTs) {
                if (cont && dayZones.length > 0) {
                  dayZones.pop();
                }
                if (dayZones.length > 0) {
                  dayZones[dayZones.length - 1].fillColor = fadeColor;
                }
                const dStart = p.esDefStart === 'From Candle End' ? c.time + defStepSec : c.time;
                dayZones.push(makeFibZone(dStart, c.low, c.high, sess.endReal, fillCol));
              }
              if (ok) {
                prevClose = c.close;
                prevSide = side;
              }
              prevDeflect = true;
            } else {
              prevDeflect = false;
            }
          }

          for (const z of dayZones) {
            const mapped = mapZoneToDisplay(z);
            if (mapped) zones.push(mapped);
          }
        }
      }

      // 18. Reversal Zone
      if (p.esShowRev) {
        const revCandles = getTfCandles(p.esRevTf);
        const revStepSec = getStepSeconds(p.esRevTf || '30m');
        const revByDay = groupByDay(revCandles);
        const fillCol = hexToRgba(p.esRevCol || '#ff9800', 0.50);

        for (const sess of sessions) {
          const dayBars = revByDay.get(sess.dayKey);
          if (!dayBars || dayBars.length === 0) continue;
          const dayZones = [];
          let chDir = 0;
          let chTop = NaN;
          let chBot = NaN;

          for (const rv of dayBars) {
            if (rv.time < sess.startReal) continue;
            const rng = rv.high - rv.low;
            const zt = rv.low + rng * fibTop;
            const zb = rv.low + rng * fibBot;
            let newDir = chDir;
            let doDraw = false;
            let doShift = false;

            if (chDir === 0) {
              newDir = rv.close < rv.open ? -1 : 1;
              doDraw = true;
            } else if (chDir === -1) {
              if (rv.close > chTop) {
                newDir = 1;
                doDraw = true;
              } else if (zb < chBot) {
                doDraw = true;
                doShift = true;
              }
            } else {
              if (rv.close < chBot) {
                newDir = -1;
                doDraw = true;
              } else if (zt > chTop) {
                doDraw = true;
                doShift = true;
              }
            }

            if (doDraw) {
              const rStart = p.esRevStart === 'From Candle End' ? rv.time + revStepSec : rv.time;
              if (doShift && dayZones.length > 0) {
                dayZones.pop();
                if (dayZones.length > 0) {
                  dayZones[dayZones.length - 1].x2Real = rStart;
                }
              } else if (dayZones.length > 0) {
                dayZones[dayZones.length - 1].x2Real = rStart;
                dayZones[dayZones.length - 1].fillColor = fadeColor;
              }
              chDir = newDir;
              chTop = zt;
              chBot = zb;
              dayZones.push(makeFibZone(rStart, rv.low, rv.high, sess.endReal, fillCol));
            }
          }

          if (dayZones.length > 0) {
            dayZones[dayZones.length - 1].x2Real = sess.endReal;
          }
          for (const z of dayZones) {
            const mapped = mapZoneToDisplay(z);
            if (mapped) zones.push(mapped);
          }
        }
      }

      // 19. CPR (Previous Day)
      if (p.esShowCpr) {
        const cprAlpha = Math.max(0, Math.min(1, 1 - (Number(p.esCprZoneTransp ?? 75) / 100)));
        for (const sess of sessions) {
          const prevDayBar = dailyLookup.getForDayKey(sess.dayKey).prevBar;
          if (!prevDayBar) continue;
          const pivot = (prevDayBar.high + prevDayBar.low + prevDayBar.close) / 3.0;
          const bc = (prevDayBar.high + prevDayBar.low) / 2.0;
          const tc = 2.0 * pivot - bc;
          const cprHi = Math.max(tc, bc);
          const cprLo = Math.min(tc, bc);

          const x1 = mapRealTimeToDisplayTime(sess.startReal, bars);
          const x2 = mapRealTimeToDisplayTime(sess.endReal, bars);
          if (x1 == null || x2 == null) continue;

          // Central line
          zones.push({
            x1,
            x2,
            pTop: pivot,
            pBot: pivot,
            pMid: pivot,
            fillColor: null,
            lineColor: p.esCprCentralLine || '#000000',
            showTop: false,
            showMid: true,
            showBot: false,
            lineWidth: 2,
          });

          if (p.esCprZoneColor) {
            zones.push({
              x1,
              x2,
              pTop: cprHi,
              pBot: pivot,
              pMid: pivot,
              fillColor: hexToRgba(p.esCprUpperCol || '#089981', cprAlpha),
              lineColor: 'transparent',
              showTop: false,
              showMid: false,
              showBot: false,
              lineWidth: 1,
            });
            zones.push({
              x1,
              x2,
              pTop: pivot,
              pBot: cprLo,
              pMid: pivot,
              fillColor: hexToRgba(p.esCprLowerCol || '#f23645', cprAlpha),
              lineColor: 'transparent',
              showTop: false,
              showMid: false,
              showBot: false,
              lineWidth: 1,
            });
          }
        }
      }
    }

    // Legend & Dashboard Snapshot
    const legendMap = new Map();
    for (let i = 0; i < n; i++) {
      const val = stepPriceArr[i];
      if (!Number.isFinite(val)) continue;
      legendMap.set(bars[i].time, {
        value: val,
        direction: colorDirArr[i] === 0 ? 1 : colorDirArr[i],
        signal: null,
      });
    }

    const lastStep = stepPriceArr[n - 1];
    const lastDir = colorDirArr[n - 1];
    const lastStepDir = stepDirArr[n - 1];
    const lastDist = stepDistArr[n - 1];

    let nextUpLevel = NaN;
    let nextDownLevel = NaN;
    if (Number.isFinite(lastStep)) {
      if (p.stepMode === 'Percentage (Compounding)') {
        const pct = valueInput / 100.0;
        nextUpLevel = lastStep * (1 + pct);
        nextDownLevel = lastStep * (1 - pct);
      } else if (Number.isFinite(lastDist)) {
        nextUpLevel = lastStep + lastDist;
        nextDownLevel = lastStep - lastDist;
      }
    }

    const latestSummary = Number.isFinite(lastStep)
      ? { value: lastStep, direction: lastDir === 0 ? 1 : lastDir }
      : null;

    const masterATR = p.stepMode === 'Daily ATR %' ? prevDailyATR : latestDailyATR;
    const brickPct =
      Number.isFinite(lastStep) && lastStep > 0 && Number.isFinite(lastDist)
        ? (lastDist / lastStep) * 100
        : NaN;

    return {
      lines,
      markers,
      fills,
      zones,
      barColors,
      legendMap,
      latestSummary,
      dashboardData: p.showDash
        ? {
            size: p.dashSizeStr || 'Normal',
            stepMode: p.stepMode,
            masterATR,
            brickSize: lastDist,
            brickPct,
            currentLevel: lastStep,
            nextUpLevel,
            nextDownLevel,
            stepDirection: lastStepDir,
          }
        : null,
      kisInfo: {
        intradayOk,
        stepMode: p.stepMode,
        brickSize: lastDist,
        dailyATR: masterATR,
      },
    };
  },
};
