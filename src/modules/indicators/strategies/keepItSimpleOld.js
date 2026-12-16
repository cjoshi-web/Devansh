/**
 * Keep It Simple Old (KIS Old) — PineScript v6 Port
 *
 * Includes:
 *   01. Source Data (28 Source & Kernel Methods)
 *   02. Dynamic Step Line (6 Box Methods including Daily ATR %) & Candle Colors
 *   03. Step Line Supertrend + Fill + BUY/SELL Labels
 *   04. Normal Supertrend 1 (Configurable Source) + Fill + BUY/SELL Labels
 *   05. Normal Supertrend 2 (Configurable Source) + Fill + BUY/SELL Labels
 *   06. HalfTrend (28 Sources)
 *   07-10. Moving Average 1, 2, 3 (42 MA/Kernel Types) + MA Cloud & Crossover (MA1 & MA2)
 *   11. Minimal Dashboard (ELITE SHIKHAR)
 *   12. RSI-50 Step Line (4-State Live Coloring + Cross Circle Markers)
 */

import {
  MA_TYPE_OPTIONS,
  STEP_SOURCE_OPTIONS,
  computeHeikinAshiArrays,
  computeTrueRange,
  kernelRegression,
  resolveTransformedSeries,
  rma,
  rsi,
  sma,
} from '../shared/kisMath.js';

const PRICE_SOURCE_OPTIONS = [
  'Open',
  'High',
  'Low',
  'Close',
  'HL2',
  'HLC3',
  'OHLC4',
  'HLCC4',
  'Step Line',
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
      getForDayKey: () => ({ current: NaN, prev: NaN }),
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
    if (idx < 0) return { current: NaN, prev: NaN };

    const isSameDay = dayKeys[idx] === targetDayKey;
    const prevIdx = isSameDay ? idx - 1 : idx;
    return {
      current: dailyAtrArr[idx],
      prev: prevIdx >= 0 ? dailyAtrArr[prevIdx] : NaN,
    };
  }

  return { getForDayKey };
}

function resolvePriceSource(srcStr, { openArr, highArr, lowArr, closeArr, stepPriceArr }) {
  const n = closeArr.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    switch (srcStr) {
      case 'Open':
        out[i] = openArr[i];
        break;
      case 'High':
        out[i] = highArr[i];
        break;
      case 'Low':
        out[i] = lowArr[i];
        break;
      case 'HL2':
        out[i] = (highArr[i] + lowArr[i]) / 2.0;
        break;
      case 'HLC3':
        out[i] = (highArr[i] + lowArr[i] + closeArr[i]) / 3.0;
        break;
      case 'OHLC4':
        out[i] = (openArr[i] + highArr[i] + lowArr[i] + closeArr[i]) / 4.0;
        break;
      case 'HLCC4':
        out[i] = (highArr[i] + lowArr[i] + closeArr[i] + closeArr[i]) / 4.0;
        break;
      case 'Step Line':
        out[i] = stepPriceArr[i];
        break;
      case 'Close':
      default:
        out[i] = closeArr[i];
        break;
    }
  }
  return out;
}

export const keepItSimpleOldIndicator = {
  id: 'keep_it_simple_old',
  name: 'Keep It Simple Old',
  shortName: 'KIS Old',
  category: 'Renko & Volatility',
  description:
    'Classic Keep It Simple: Dynamic Step Line (28 sources, 6 box methods), Step/Normal Supertrends 1 & 2, HalfTrend, 3 Moving Averages (42 types + Cloud/Cross), Dashboard & RSI-50 Step Line',

  defaultParams: {
    // 01. Source Data
    stepDataSource: 'Real Price',
    stepSrcLength: 9,

    // 02. Dynamic Step Line
    showStep: true,
    stepColorMode: 'Normal Step Line',
    candleColorMode: 'None',
    stepMode: 'Percentage (Compounding)',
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
    st1SourceStr: 'HL2',
    st1Length: 20,
    st1Factor: 4.0,
    st1BuyColor: '#00ff00',
    st1SellColor: '#ff0000',

    // 05. Normal Supertrend 2
    showST2: false,
    showST2Labels: false,
    st2SourceStr: 'HL2',
    st2Length: 10,
    st2Factor: 1.6,
    st2BuyColor: '#00ff00',
    st2SellColor: '#ff0000',

    // 06. HalfTrend
    showHT: false,
    htSourceStr: 'Real Price',
    htSrcLength: 9,
    amplitude: 2,
    htUpColor: '#2962ff',
    htDownColor: '#e91e63',

    // 07-09. Moving Averages
    showMA1: false,
    ma1Type: 'EMA',
    ma1Len: 5,
    ma1Color: '#ff0000',

    showMA2: false,
    ma2Type: 'EMA',
    ma2Len: 21,
    ma2Color: '#00c853',

    showMA3: false,
    ma3Type: 'EMA',
    ma3Len: 44,
    ma3Color: '#2962ff',

    // 10. MA Crossover
    showMACloud: false,
    showMACross: false,

    // 11. Dashboard Settings
    showDash: false,
    dashSizeStr: 'Normal',

    // 12. RSI-50 Step Line
    showRSI: false,
    rsiLength: 9,
    rsiSource: 'Close',
    rsiLineWidth: 2,
    colorAboveRising: '#00ff00',
    colorAboveFalling: '#006400',
    colorBelowFalling: '#ff0000',
    colorBelowRising: '#8b0000',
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
      ],
    },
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
    { key: 'reversalProtection', label: 'Step Reversal Protection (Bricks)', type: 'number', min: 0, max: 10, step: 1, group: '02. Dynamic Step Line' },
    { key: 'stepBullColor', label: 'Up Color', type: 'color', group: '02. Dynamic Step Line' },
    { key: 'stepBearColor', label: 'Down Color', type: 'color', group: '02. Dynamic Step Line' },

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
    {
      key: 'st1SourceStr',
      label: 'Source',
      type: 'select',
      group: '04. Normal Supertrend 1',
      options: PRICE_SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'st1Length', label: 'ATR Length', type: 'number', min: 1, max: 200, step: 1, group: '04. Normal Supertrend 1' },
    { key: 'st1Factor', label: 'Multiplier', type: 'number', min: 0.1, max: 20, step: 0.1, group: '04. Normal Supertrend 1' },
    { key: 'st1BuyColor', label: 'Buy Color', type: 'color', group: '04. Normal Supertrend 1' },
    { key: 'st1SellColor', label: 'Sell Color', type: 'color', group: '04. Normal Supertrend 1' },

    // 05. Normal Supertrend 2
    { key: 'showST2', label: 'Show Supertrend 2', type: 'boolean', group: '05. Normal Supertrend 2' },
    { key: 'showST2Labels', label: 'Show BUY/SELL Labels', type: 'boolean', group: '05. Normal Supertrend 2' },
    {
      key: 'st2SourceStr',
      label: 'Source',
      type: 'select',
      group: '05. Normal Supertrend 2',
      options: PRICE_SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'st2Length', label: 'ATR Length', type: 'number', min: 1, max: 200, step: 1, group: '05. Normal Supertrend 2' },
    { key: 'st2Factor', label: 'Multiplier', type: 'number', min: 0.1, max: 20, step: 0.1, group: '05. Normal Supertrend 2' },
    { key: 'st2BuyColor', label: 'Buy Color', type: 'color', group: '05. Normal Supertrend 2' },
    { key: 'st2SellColor', label: 'Sell Color', type: 'color', group: '05. Normal Supertrend 2' },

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

    // 07. Moving Average 1
    { key: 'showMA1', label: 'Show MA 1', type: 'boolean', group: '07. Moving Average 1' },
    {
      key: 'ma1Type',
      label: 'MV Type',
      type: 'select',
      group: '07. Moving Average 1',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'ma1Len', label: 'Length', type: 'number', min: 1, max: 500, step: 1, group: '07. Moving Average 1' },
    { key: 'ma1Color', label: 'Color', type: 'color', group: '07. Moving Average 1' },

    // 08. Moving Average 2
    { key: 'showMA2', label: 'Show MA 2', type: 'boolean', group: '08. Moving Average 2' },
    {
      key: 'ma2Type',
      label: 'MV Type',
      type: 'select',
      group: '08. Moving Average 2',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'ma2Len', label: 'Length', type: 'number', min: 1, max: 500, step: 1, group: '08. Moving Average 2' },
    { key: 'ma2Color', label: 'Color', type: 'color', group: '08. Moving Average 2' },

    // 09. Moving Average 3
    { key: 'showMA3', label: 'Show MA 3', type: 'boolean', group: '09. Moving Average 3' },
    {
      key: 'ma3Type',
      label: 'MV Type',
      type: 'select',
      group: '09. Moving Average 3',
      options: MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'ma3Len', label: 'Length', type: 'number', min: 1, max: 500, step: 1, group: '09. Moving Average 3' },
    { key: 'ma3Color', label: 'Color', type: 'color', group: '09. Moving Average 3' },

    // 10. MA Crossover
    { key: 'showMACloud', label: 'Show Clouds (MA 1 & MA 2)', type: 'boolean', group: '10. MA Crossover' },
    { key: 'showMACross', label: 'Show Crossover (MA 1 & MA 2)', type: 'boolean', group: '10. MA Crossover' },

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

    // 12. RSI-50 Step Line
    { key: 'showRSI', label: 'Show RSI-50 Step Line', type: 'boolean', group: '12. RSI-50 Step Line' },
    { key: 'rsiLength', label: 'RSI Length', type: 'number', min: 1, max: 200, step: 1, group: '12. RSI-50 Step Line' },
    {
      key: 'rsiSource',
      label: 'RSI Source',
      type: 'select',
      group: '12. RSI-50 Step Line',
      options: PRICE_SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { key: 'rsiLineWidth', label: 'Line Width', type: 'number', min: 1, max: 5, step: 1, group: '12. RSI-50 Step Line' },
    { key: 'colorAboveRising', label: 'Above + Rising (Bullish, Strengthening)', type: 'color', group: '12. RSI-50 Step Line' },
    { key: 'colorAboveFalling', label: 'Above + Falling (Bullish, Fading)', type: 'color', group: '12. RSI-50 Step Line' },
    { key: 'colorBelowFalling', label: 'Below + Falling (Bearish, Strengthening)', type: 'color', group: '12. RSI-50 Step Line' },
    { key: 'colorBelowRising', label: 'Below + Rising (Bearish, Recovering)', type: 'color', group: '12. RSI-50 Step Line' },
  ],

  getRequiredTimeframes(params = {}, chartInterval = '1d') {
    const p = { ...this.defaultParams, ...params };
    const needDaily =
      p.stepMode === 'Session ATR' ||
      p.stepMode === 'Daily ATR %' ||
      p.showDash;
    if (needDaily && chartInterval !== '1d') {
      return ['1d'];
    }
    return [];
  },

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    if (n === 0) {
      return { lines: [], markers: [], legendMap: new Map(), latestSummary: null, fills: [], dots: [] };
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

    const isDirect =
      rawCandles.length === n &&
      rawCandles[0]?.time === bars[0]?.time &&
      rawCandles[n - 1]?.time === bars[n - 1]?.time;

    const stdOpen = isDirect ? stdOpens : alignArrayToBars(rawCandles, stdOpens, bars);
    const stdHigh = isDirect ? stdHighs : alignArrayToBars(rawCandles, stdHighs, bars);
    const stdLow = isDirect ? stdLows : alignArrayToBars(rawCandles, stdLows, bars);
    const stdClose = isDirect ? stdCloses : alignArrayToBars(rawCandles, stdCloses, bars);
    const stdTR = isDirect ? stdTRRaw : alignArrayToBars(rawCandles, stdTRRaw, bars);

    const nativeHigh = bars.map((b) => b.high);
    const nativeLow = bars.map((b) => b.low);
    const nativeClose = bars.map((b) => b.close);

    // Daily candles for Daily ATR %, Session ATR, Dashboard
    const dailyCandles =
      chartInterval === '1d'
        ? rawCandles
        : context.getCandlesForTimeframe?.('1d') || [];
    const dailyLookup = buildDailyAtrLookup(dailyCandles, Math.max(1, Number(p.atrLength) || 5), gmtOffset);

    // 2. Step Source & Dynamic Step Line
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
    const dots = [];

    // Emit Step Line (stepline)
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
          prefix: 'kisold-step',
        })
      );
    }

    // Candle Colors
    let barColors = null;
    if (p.candleColorMode && p.candleColorMode !== 'None') {
      barColors = new Map();
      for (let i = 0; i < n; i++) {
        let col = '#787b86';
        if (p.candleColorMode === 'As Per Step Line') {
          col =
            colorDirArr[i] === 1
              ? p.stepBullColor
              : colorDirArr[i] === -1
              ? p.stepBearColor
              : '#787b86';
        } else if (p.candleColorMode === 'As Per Step Line Breakout/Breakdown') {
          const s = stepSrcRaw[i];
          const sp = stepPriceArr[i];
          col =
            Number.isFinite(s) && Number.isFinite(sp)
              ? s > sp
                ? p.stepBullColor
                : s < sp
                ? p.stepBearColor
                : '#787b86'
              : '#787b86';
        }
        barColors.set(bars[i].time, col);
      }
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
      const stepSTATRRaw = rma(stdTRRaw, Math.max(1, Number(p.stepSTLength) || 20));
      const stepSTATR = isDirect ? stepSTATRRaw : alignArrayToBars(rawCandles, stepSTATRRaw, bars);
      const stepSTRes = computePineSupertrend(
        stepPriceArr,
        stepSTATR,
        Math.max(0.1, Number(p.stepSTFactor) || 4.0),
        stepPriceArr
      );
      addSupertrendOverlay({
        prefix: 'kisold-stepst',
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
    if (p.showST1) {
      const st1ATR = isDirect
        ? rma(stdTRRaw, Math.max(1, Number(p.st1Length) || 20))
        : alignArrayToBars(rawCandles, rma(stdTRRaw, Math.max(1, Number(p.st1Length) || 20)), bars);
      const st1Source = resolvePriceSource(p.st1SourceStr, {
        openArr: stdOpen,
        highArr: stdHigh,
        lowArr: stdLow,
        closeArr: stdClose,
        stepPriceArr,
      });
      const st1Res = computePineSupertrend(
        st1Source,
        st1ATR,
        Math.max(0.1, Number(p.st1Factor) || 4.0),
        stdClose
      );
      addSupertrendOverlay({
        prefix: 'kisold-st1',
        showLine: p.showST1,
        showLabels: p.showST1Labels,
        buyLine: st1Res.buyLine,
        sellLine: st1Res.sellLine,
        dirArr: st1Res.direction,
        buyColor: p.st1BuyColor,
        sellColor: p.st1SellColor,
      });
    }

    // 5. Normal Supertrend 2
    if (p.showST2) {
      const st2ATR = isDirect
        ? rma(stdTRRaw, Math.max(1, Number(p.st2Length) || 10))
        : alignArrayToBars(rawCandles, rma(stdTRRaw, Math.max(1, Number(p.st2Length) || 10)), bars);
      const st2Source = resolvePriceSource(p.st2SourceStr, {
        openArr: stdOpen,
        highArr: stdHigh,
        lowArr: stdLow,
        closeArr: stdClose,
        stepPriceArr,
      });
      const st2Res = computePineSupertrend(
        st2Source,
        st2ATR,
        Math.max(0.1, Number(p.st2Factor) || 1.6),
        stdClose
      );
      addSupertrendOverlay({
        prefix: 'kisold-st2',
        showLine: p.showST2,
        showLabels: p.showST2Labels,
        buyLine: st2Res.buyLine,
        sellLine: st2Res.sellLine,
        dirArr: st2Res.direction,
        buyColor: p.st2BuyColor,
        sellColor: p.st2SellColor,
      });
    }

    // 6. HalfTrend
    if (p.showHT) {
      const htLen = Math.max(1, Number(p.htSrcLength) || 9);
      const htAmp = Math.max(1, Number(p.amplitude) || 2);
      if (p.htSourceStr === 'Chart Native') {
        const htRes = computeHalfTrend(nativeHigh, nativeLow, nativeClose, htAmp);
        const pts = bars.map((b, i) => ({
          time: b.time,
          value: htRes.htLine[i],
          color: htRes.htTrendArr[i] === 0 ? p.htUpColor : p.htDownColor,
          connectPrevious: true,
        }));
        lines.push(...buildColoredSegments(pts, { lineWidth: 2, prefix: 'kisold-ht' }));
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
        const htTrendArr = isDirect ? rawHt.htTrendArr : alignArrayToBars(rawCandles, rawHt.htTrendArr, bars);
        const alignedHtLine = isDirect ? rawHt.htLine : alignArrayToBars(rawCandles, rawHt.htLine, bars);
        const pts = bars.map((b, i) => ({
          time: b.time,
          value: alignedHtLine[i],
          color: htTrendArr[i] === 0 ? p.htUpColor : p.htDownColor,
          connectPrevious: true,
        }));
        lines.push(...buildColoredSegments(pts, { lineWidth: 2, prefix: 'kisold-ht' }));
      }
    }

    // 7-10. Moving Averages 1, 2, 3 + Cloud & Crossover (MA 1 & MA 2)
    const calcMA1 = p.showMA1 || p.showMACloud || p.showMACross;
    const calcMA2 = p.showMA2 || p.showMACloud || p.showMACross;
    const calcMA3 = p.showMA3;

    let ma1Arr = new Array(n).fill(NaN);
    if (calcMA1) {
      const rawMA1 = kernelRegression(Math.max(1, Number(p.ma1Len) || 5), p.ma1Type || 'EMA', stdCloses, stdVolumes, haCloseRaw);
      ma1Arr = isDirect ? rawMA1 : alignArrayToBars(rawCandles, rawMA1, bars);
      if (p.showMA1) {
        const pts = bars
          .map((b, i) => ({ time: b.time, value: ma1Arr[i] }))
          .filter((pt) => Number.isFinite(pt.value));
        if (pts.length > 0) {
          lines.push({
            id: 'kisold-ma1',
            color: p.ma1Color || '#ff0000',
            lineWidth: 1,
            lastValueVisible: false,
            data: pts,
          });
        }
      }
    }

    let ma2Arr = new Array(n).fill(NaN);
    if (calcMA2) {
      const rawMA2 = kernelRegression(Math.max(1, Number(p.ma2Len) || 21), p.ma2Type || 'EMA', stdCloses, stdVolumes, haCloseRaw);
      ma2Arr = isDirect ? rawMA2 : alignArrayToBars(rawCandles, rawMA2, bars);
      if (p.showMA2) {
        const pts = bars
          .map((b, i) => ({ time: b.time, value: ma2Arr[i] }))
          .filter((pt) => Number.isFinite(pt.value));
        if (pts.length > 0) {
          lines.push({
            id: 'kisold-ma2',
            color: p.ma2Color || '#00c853',
            lineWidth: 1,
            lastValueVisible: false,
            data: pts,
          });
        }
      }
    }

    if (calcMA3) {
      const rawMA3 = kernelRegression(Math.max(1, Number(p.ma3Len) || 44), p.ma3Type || 'EMA', stdCloses, stdVolumes, haCloseRaw);
      const ma3Arr = isDirect ? rawMA3 : alignArrayToBars(rawCandles, rawMA3, bars);
      const pts = bars
        .map((b, i) => ({ time: b.time, value: ma3Arr[i] }))
        .filter((pt) => Number.isFinite(pt.value));
      if (pts.length > 0) {
        lines.push({
          id: 'kisold-ma3',
          color: p.ma3Color || '#2962ff',
          lineWidth: 1,
          lastValueVisible: false,
          data: pts,
        });
      }
    }

    if (p.showMACloud && calcMA1 && calcMA2) {
      const cloudPts = bars.map((b, i) => {
        const v1 = ma1Arr[i];
        const v2 = ma2Arr[i];
        if (!Number.isFinite(v1) || !Number.isFinite(v2)) {
          return { time: b.time, y1: NaN, y2: NaN, color: null };
        }
        return {
          time: b.time,
          y1: v1,
          y2: v2,
          color: v1 > v2 ? 'rgba(0, 255, 0, 0.08)' : 'rgba(255, 0, 0, 0.08)',
        };
      });
      fills.push({ id: 'kisold-ma-cloud', points: cloudPts });
    }

    if (p.showMACross && calcMA1 && calcMA2) {
      for (let i = 1; i < n; i++) {
        const prev1 = ma1Arr[i - 1];
        const prev2 = ma2Arr[i - 1];
        const curr1 = ma1Arr[i];
        const curr2 = ma2Arr[i];
        if (
          !Number.isFinite(prev1) ||
          !Number.isFinite(prev2) ||
          !Number.isFinite(curr1) ||
          !Number.isFinite(curr2)
        ) {
          continue;
        }
        if (prev1 <= prev2 && curr1 > curr2) {
          markers.push({
            time: bars[i].time,
            position: 'belowBar',
            color: '#00ff00',
            shape: 'arrowUp',
            text: 'BUY',
            size: 1,
          });
        } else if (prev1 >= prev2 && curr1 < curr2) {
          markers.push({
            time: bars[i].time,
            position: 'aboveBar',
            color: '#ff0000',
            shape: 'arrowDown',
            text: 'SELL',
            size: 1,
          });
        }
      }
    }

    // 12. RSI-50 Step Line
    if (p.showRSI) {
      const rsiLen = Math.max(1, Number(p.rsiLength) || 9);
      const rsiLw = Math.max(1, Math.min(5, Math.round(Number(p.rsiLineWidth) || 2)));
      const rsiSrcArr = resolvePriceSource(p.rsiSource || 'Close', {
        openArr: bars.map((b) => b.open),
        highArr: nativeHigh,
        lowArr: nativeLow,
        closeArr: nativeClose,
        stepPriceArr,
      });
      const rsiVals = rsi(rsiSrcArr, rsiLen);
      const rsiPoints = [];
      let rsiLevel = NaN;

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
          const rsiAbove = c > rsiLevel;
          const rsiRising = Number.isFinite(prevRsi) ? currRsi > prevRsi : true;
          const stateColor = rsiAbove
            ? (rsiRising ? p.colorAboveRising : p.colorAboveFalling)
            : (!rsiRising ? p.colorBelowFalling : p.colorBelowRising);

          rsiPoints.push({
            time: bars[i].time,
            value: rsiLevel,
            color: stateColor,
          });

          if (crossed) {
            dots.push({
              time: bars[i].time,
              price: c,
              color: stateColor,
              radius: 4,
            });
          }
        } else {
          rsiPoints.push({
            time: bars[i].time,
            value: NaN,
            color: '#787b86',
          });
        }
      }

      lines.push(
        ...buildColoredSegments(rsiPoints, {
          lineWidth: rsiLw,
          lineType: 1,
          lastValueOnEnd: false,
          prefix: 'kisold-rsi50',
        })
      );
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
      dots,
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
        stepMode: p.stepMode,
        brickSize: lastDist,
        dailyATR: masterATR,
      },
    };
  },
};
