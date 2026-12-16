/**
 * Swing Highway — Multi-Timeframe RSI Alignment Scanner
 *
 * Checks three higher-timeframe RSI momentum conditions simultaneously:
 *   1. Monthly (1M) RSI > 60
 *   2. Weekly  (1W) RSI > 60
 *   3. Daily   (1D) RSI > 50
 *
 * Displays a live PASS/WAIT checklist HUD on the chart, top-left legend values,
 * and optional BUY/EXIT alignment signals & candle highlights.
 */

import { rsi } from '../shared/kisMath.js';

const SOURCE_OPTIONS = ['Close', 'Open', 'High', 'Low', 'HL2', 'HLC3', 'OHLC4', 'HLCC4'];

function resolveSourceArray(candles, srcStr) {
  return candles.map((c) => {
    switch (srcStr) {
      case 'Open':
        return c.open;
      case 'High':
        return c.high;
      case 'Low':
        return c.low;
      case 'HL2':
        return (c.high + c.low) / 2.0;
      case 'HLC3':
        return (c.high + c.low + c.close) / 3.0;
      case 'OHLC4':
        return (c.open + c.high + c.low + c.close) / 4.0;
      case 'HLCC4':
        return (c.high + c.low + c.close + c.close) / 4.0;
      case 'Close':
      default:
        return c.close;
    }
  });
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

function getLatestFinite(arr) {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (Number.isFinite(arr[i])) return arr[i];
  }
  return NaN;
}

export const swingHighwayIndicator = {
  id: 'swing_highway',
  name: 'Swing Highway',
  shortName: 'Swing Highway',
  category: 'Trend & Momentum',
  description:
    'Multi-Timeframe RSI Scanner verifying Monthly RSI > 60, Weekly RSI > 60, and Daily RSI > 50 with live HUD & alignment signals',

  defaultParams: {
    rsiLength: 14,
    rsiSource: 'Close',
    monthlyThreshold: 60,
    weeklyThreshold: 60,
    dailyThreshold: 50,
    comparisonMode: 'gt',
    showHud: true,
    showSignals: true,
    showExitSignals: false,
    colorCandles: false,
    bullColor: '#059669',
    bearColor: '#e11d48',
  },

  paramSchema: [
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
      key: 'rsiSource',
      label: 'RSI Source',
      type: 'select',
      tab: 'Inputs',
      options: SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    {
      key: 'monthlyThreshold',
      label: 'Monthly (1M) RSI Above',
      type: 'number',
      min: 1,
      max: 99,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'weeklyThreshold',
      label: 'Weekly (1W) RSI Above',
      type: 'number',
      min: 1,
      max: 99,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'dailyThreshold',
      label: 'Daily (1D) RSI Above',
      type: 'number',
      min: 1,
      max: 99,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'comparisonMode',
      label: 'Condition Operator',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'gt', label: 'Strictly Above (>)' },
        { value: 'gte', label: 'Above or Equal (>=)' },
      ],
    },
    {
      key: 'showHud',
      label: 'Show Swing Highway HUD Card',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSignals',
      label: 'Show Alignment BUY Signals',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showExitSignals',
      label: 'Show Exit SELL Signals',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'colorCandles',
      label: 'Highlight Candles When Highway Open',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Pass / Bullish Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Fail / Bearish Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  getRequiredTimeframes(_params = {}, chartInterval = '1d') {
    return ['1mo', '1wk', '1d'].filter((tf) => tf !== chartInterval);
  },

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    if (n === 0) {
      return {
        lines: [],
        markers: [],
        legendMap: new Map(),
        latestSummary: null,
        swingHighwayData: null,
      };
    }

    const rsiLen = Math.max(2, Math.round(Number(p.rsiLength) || 14));
    const rsiSource = p.rsiSource || 'Close';
    const monthlyThreshold = Number(p.monthlyThreshold ?? 60);
    const weeklyThreshold = Number(p.weeklyThreshold ?? 60);
    const dailyThreshold = Number(p.dailyThreshold ?? 50);
    const isGte = p.comparisonMode === 'gte';
    const bullColor = p.bullColor || '#059669';
    const bearColor = p.bearColor || '#e11d48';

    const checkCond = (val, thresh) =>
      Number.isFinite(val) && (isGte ? val >= thresh : val > thresh);

    const chartInterval = context.interval || '1d';
    const rawCandles =
      Array.isArray(context.rawCandles) && context.rawCandles.length > 0
        ? context.rawCandles
        : bars;

    const getTfCandles = (tf) => {
      if (tf === chartInterval) return rawCandles;
      const list = context.getCandlesForTimeframe?.(tf);
      return Array.isArray(list) ? list : [];
    };

    const mCandles = getTfCandles('1mo');
    const wCandles = getTfCandles('1wk');
    const dCandles = getTfCandles('1d');

    const mRsiRaw = mCandles.length > 0 ? rsi(resolveSourceArray(mCandles, rsiSource), rsiLen) : [];
    const wRsiRaw = wCandles.length > 0 ? rsi(resolveSourceArray(wCandles, rsiSource), rsiLen) : [];
    const dRsiRaw = dCandles.length > 0 ? rsi(resolveSourceArray(dCandles, rsiSource), rsiLen) : [];

    const mAligned = alignArrayToBars(mCandles, mRsiRaw, bars);
    const wAligned = alignArrayToBars(wCandles, wRsiRaw, bars);
    const dAligned = alignArrayToBars(dCandles, dRsiRaw, bars);

    const markers = [];
    const legendMap = new Map();
    const barColors = p.colorCandles ? new Map() : null;

    let prevAllPass = null;
    for (let i = 0; i < n; i++) {
      const mVal = mAligned[i];
      const wVal = wAligned[i];
      const dVal = dAligned[i];
      const mOk = checkCond(mVal, monthlyThreshold);
      const wOk = checkCond(wVal, weeklyThreshold);
      const dOk = checkCond(dVal, dailyThreshold);
      const allOk = mOk && wOk && dOk;

      legendMap.set(bars[i].time, {
        value: dVal,
        mRsi: mVal,
        wRsi: wVal,
        dRsi: dVal,
        mPass: mOk,
        wPass: wOk,
        dPass: dOk,
        allPass: allOk,
        direction: allOk ? 1 : -1,
      });

      if (barColors && allOk) {
        barColors.set(bars[i].time, bullColor);
      }

      if (prevAllPass !== null) {
        if (!prevAllPass && allOk && p.showSignals) {
          markers.push({
            time: bars[i].time,
            position: 'belowBar',
            color: bullColor,
            shape: 'arrowUp',
            text: 'BUY',
            size: 1,
          });
        } else if (prevAllPass && !allOk && p.showExitSignals) {
          markers.push({
            time: bars[i].time,
            position: 'aboveBar',
            color: bearColor,
            shape: 'arrowDown',
            text: 'SELL',
            size: 1,
          });
        }
      }
      prevAllPass = allOk;
    }

    const mLatest = getLatestFinite(mRsiRaw);
    const wLatest = getLatestFinite(wRsiRaw);
    const dLatest = getLatestFinite(dRsiRaw);

    const mPass = checkCond(mLatest, monthlyThreshold);
    const wPass = checkCond(wLatest, weeklyThreshold);
    const dPass = checkCond(dLatest, dailyThreshold);
    const passCount = (mPass ? 1 : 0) + (wPass ? 1 : 0) + (dPass ? 1 : 0);
    const allPass = mPass && wPass && dPass;

    // Ensure the latest bar's legend entry matches the live HUD values
    const lastBarTime = bars[n - 1].time;
    legendMap.set(lastBarTime, {
      value: dLatest,
      mRsi: mLatest,
      wRsi: wLatest,
      dRsi: dLatest,
      mPass,
      wPass,
      dPass,
      allPass,
      direction: allPass ? 1 : -1,
    });

    const latestSummary = {
      value: dLatest,
      mRsi: mLatest,
      wRsi: wLatest,
      dRsi: dLatest,
      mPass,
      wPass,
      dPass,
      allPass,
      passCount,
      direction: allPass ? 1 : -1,
    };

    const opSym = isGte ? '≥' : '>';

    return {
      lines: [],
      markers,
      barColors,
      legendMap,
      latestSummary,
      swingHighwayData:
        p.showHud !== false
          ? {
              rsiLength: rsiLen,
              allPass,
              passCount,
              operator: opSym,
              rows: [
                {
                  tf: 'Monthly',
                  code: '1M',
                  rsi: mLatest,
                  threshold: monthlyThreshold,
                  pass: mPass,
                },
                {
                  tf: 'Weekly',
                  code: '1W',
                  rsi: wLatest,
                  threshold: weeklyThreshold,
                  pass: wPass,
                },
                {
                  tf: 'Daily',
                  code: '1D',
                  rsi: dLatest,
                  threshold: dailyThreshold,
                  pass: dPass,
                },
              ],
            }
          : null,
    };
  },
};
