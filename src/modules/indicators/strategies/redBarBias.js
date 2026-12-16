/**
 * Red Bar Bias — Multi-Timeframe Session-Wise Red Bar Scanner
 *
 * Checks the current trading session's first Red Bar across 5 timeframes
 * (default: 1m, 5m, 15m, 30m, 1h), ignoring the very first candle of the session.
 * Computes each timeframe's Red Bar line (default 50% Midpoint = (High + Low) / 2)
 * and evaluates live price position against each line:
 *   - Price > Red Bar Line => BULLISH
 *   - Price < Red Bar Line => BEARISH
 */

import { formatTimeframeCode, getIndicatorTimeframeOptions } from '../../../core/timeframes.js';

function getLocalDayKey(unixSec, gmtOffset = 0) {
  return Math.floor((unixSec + gmtOffset) / 86400);
}

function getLineLabelSuffix(lineSource) {
  switch (lineSource) {
    case 'upper':
      return '0.56';
    case 'lower':
      return '0.44';
    case 'high':
      return 'High';
    case 'low':
      return 'Low';
    case 'mid':
    default:
      return 'Mid';
  }
}

function extractSessionRedBars(candles, ignoreFirst, gmtOffset, lineSource) {
  if (!Array.isArray(candles) || candles.length === 0) {
    return { sessionRedBars: [], latestRedBar: null, hasLatestSession: false };
  }

  const sessionMap = new Map();
  for (const c of candles) {
    const dayKey = getLocalDayKey(c.time, gmtOffset);
    let sess = sessionMap.get(dayKey);
    if (!sess) {
      sess = { dayKey, candles: [], startTime: c.time, endTime: c.time };
      sessionMap.set(dayKey, sess);
    }
    sess.candles.push(c);
    sess.endTime = c.time;
  }

  const sessions = Array.from(sessionMap.values()).sort((a, b) => a.startTime - b.startTime);
  if (sessions.length === 0) {
    return { sessionRedBars: [], latestRedBar: null, hasLatestSession: false };
  }

  const startIndex = ignoreFirst ? 1 : 0;
  const sessionRedBars = [];
  let latestRedBar = null;

  for (let sIdx = 0; sIdx < sessions.length; sIdx++) {
    const sess = sessions[sIdx];
    const list = sess.candles;
    let firstRed = null;
    for (let i = startIndex; i < list.length; i++) {
      if (list[i].close < list[i].open) {
        firstRed = list[i];
        break;
      }
    }
    if (!firstRed) continue;

    const high = firstRed.high;
    const low = firstRed.low;
    const range = Math.max(0, high - low);
    const mid = (high + low) / 2;
    const lowLevel = low + 0.44 * range;
    const upLevel = low + 0.56 * range;

    let linePrice = mid;
    if (lineSource === 'upper') linePrice = upLevel;
    else if (lineSource === 'lower') linePrice = lowLevel;
    else if (lineSource === 'high') linePrice = high;
    else if (lineSource === 'low') linePrice = low;

    const record = {
      dayKey: sess.dayKey,
      activeTime: firstRed.time,
      sessionStart: sess.startTime,
      sessionEnd: sess.endTime,
      linePrice,
      mid,
      upLevel,
      lowLevel,
      high,
      low,
    };

    sessionRedBars.push(record);
    if (sIdx === sessions.length - 1) {
      latestRedBar = record;
    }
  }

  return {
    sessionRedBars,
    latestRedBar,
    hasLatestSession: sessions.length > 0,
  };
}

export const redBarBiasIndicator = {
  id: 'red_bar_bias',
  name: 'Red Bar Bias',
  shortName: 'Red Bar Bias',
  category: 'Institutional & Zones',
  description:
    'Session-wise Multi-Timeframe Red Bar Bias across 1m, 5m, 15m, 30m, 1h (Price above Red Bar line = Bullish, below = Bearish)',

  defaultParams: {
    tf1: '1m',
    tf2: '5m',
    tf3: '15m',
    tf4: '30m',
    tf5: '1h',
    ignoreFirstCandle: true,
    lineSource: 'mid',
    showHud: true,
    showPriceLines: false,
    showSignals: false,
    colorCandles: false,
    bullColor: '#089981',
    bearColor: '#f23645',
  },

  paramSchema: [
    {
      key: 'ignoreFirstCandle',
      label: 'Ignore 1st Candle of Session',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'lineSource',
      label: 'Red Bar Reference Line',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'mid', label: 'Midpoint (50%)' },
        { value: 'upper', label: 'Upper Zone (0.56)' },
        { value: 'lower', label: 'Lower Zone (0.44)' },
        { value: 'high', label: 'Candle High' },
        { value: 'low', label: 'Candle Low' },
      ],
    },
    {
      key: 'tf1',
      label: 'Timeframe 1 (Default 1m)',
      type: 'timeframe',
      tab: 'MTF Timeframes',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf2',
      label: 'Timeframe 2 (Default 5m)',
      type: 'timeframe',
      tab: 'MTF Timeframes',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf3',
      label: 'Timeframe 3 (Default 15m)',
      type: 'timeframe',
      tab: 'MTF Timeframes',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf4',
      label: 'Timeframe 4 (Default 30m)',
      type: 'timeframe',
      tab: 'MTF Timeframes',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'tf5',
      label: 'Timeframe 5 (Default 1h)',
      type: 'timeframe',
      tab: 'MTF Timeframes',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'showHud',
      label: 'Show Red Bar Bias HUD Card',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showPriceLines',
      label: 'Show MTF Red Bar Lines on Chart',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showSignals',
      label: 'Show Confluence BUY/SELL Arrows',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'colorCandles',
      label: 'Color Candles by Overall Bias',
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
  ],

  getRequiredTimeframes(params = {}, chartInterval) {
    const slots = [
      params.tf1 || '1m',
      params.tf2 || '5m',
      params.tf3 || '15m',
      params.tf4 || '30m',
      params.tf5 || '1h',
    ];
    return [...new Set(slots.filter((tf) => tf && tf !== 'chart' && tf !== chartInterval))];
  },

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    if (n === 0) {
      return {
        lines: [],
        markers: [],
        priceLines: [],
        legendMap: new Map(),
        latestSummary: null,
        redBarBiasData: null,
      };
    }

    const ignoreFirst = p.ignoreFirstCandle !== false;
    const lineSource = p.lineSource || 'mid';
    const lineTag = getLineLabelSuffix(lineSource);
    const bullColor = p.bullColor || '#089981';
    const bearColor = p.bearColor || '#f23645';
    const gmtOffset = Number(context.gmtOffsetSeconds ?? 0);
    const chartInterval = context.interval || '5m';

    const rawCandles =
      Array.isArray(context.rawCandles) && context.rawCandles.length > 0 ? context.rawCandles : bars;
    const livePrice = rawCandles[rawCandles.length - 1].close;

    const tfSlots = [
      p.tf1 || '1m',
      p.tf2 || '5m',
      p.tf3 || '15m',
      p.tf4 || '30m',
      p.tf5 || '1h',
    ];

    const slotResults = tfSlots.map((rawTf) => {
      const resolvedTf = rawTf === 'chart' ? chartInterval : rawTf;
      const candles =
        resolvedTf === chartInterval
          ? rawCandles
          : typeof context.getCandlesForTimeframe === 'function'
            ? context.getCandlesForTimeframe(resolvedTf) || []
            : [];

      const extracted = extractSessionRedBars(candles, ignoreFirst, gmtOffset, lineSource);
      const dayLookup = new Map();
      for (const rec of extracted.sessionRedBars) {
        dayLookup.set(rec.dayKey, rec);
      }

      return {
        tf: resolvedTf,
        label: formatTimeframeCode(resolvedTf),
        dayLookup,
        latestRedBar: extracted.latestRedBar,
      };
    });

    // Historical bar-by-bar legend, optional signals & candle coloring
    const markers = [];
    const legendMap = new Map();
    const barColors = p.colorCandles ? new Map() : null;
    const totalCount = slotResults.length;

    let prevDir = 0;
    for (let i = 0; i < n; i++) {
      const bar = bars[i];
      const barReal = bar.realTime ?? bar.time;
      const barDayKey = getLocalDayKey(barReal, gmtOffset);
      const barPrice = bar.close;

      let bullCount = 0;
      let bearCount = 0;
      let refSum = 0;
      let refCount = 0;

      for (const slot of slotResults) {
        const rec = slot.dayLookup.get(barDayKey);
        if (!rec || barReal < rec.activeTime) continue;
        refSum += rec.linePrice;
        refCount++;
        if (barPrice > rec.linePrice) bullCount++;
        else if (barPrice < rec.linePrice) bearCount++;
      }

      const validCount = bullCount + bearCount;
      let dir = 0;
      let alignmentText = 'WAIT';
      if (validCount > 0) {
        if (bullCount > bearCount) {
          dir = 1;
          alignmentText = `${bullCount}/${totalCount} BULL`;
        } else if (bearCount > bullCount) {
          dir = -1;
          alignmentText = `${bearCount}/${totalCount} BEAR`;
        } else {
          dir = 0;
          alignmentText = `${bullCount}-${bearCount} SPLIT`;
        }
      }

      const avgRef = refCount > 0 ? refSum / refCount : NaN;
      legendMap.set(bar.time, {
        value: avgRef,
        bullCount,
        bearCount,
        validCount,
        totalCount,
        direction: dir,
        alignmentText,
      });

      if (barColors && dir !== 0) {
        barColors.set(bar.time, dir === 1 ? bullColor : bearColor);
      }

      if (p.showSignals && i > 0 && dir !== 0 && dir !== prevDir) {
        markers.push({
          time: bar.time,
          position: dir === 1 ? 'belowBar' : 'aboveBar',
          color: dir === 1 ? bullColor : bearColor,
          shape: dir === 1 ? 'arrowUp' : 'arrowDown',
          text: dir === 1 ? 'BUY' : 'SELL',
          size: 1,
        });
      }
      if (dir !== 0) prevDir = dir;
    }

    // Live current-session rows for HUD & latestSummary
    const rows = [];
    const priceLines = [];
    let liveBullCount = 0;
    let liveBearCount = 0;
    let latestSum = 0;
    let latestRefCount = 0;

    for (const slot of slotResults) {
      const rec = slot.latestRedBar;
      if (!rec) {
        rows.push({
          tf: slot.tf,
          label: slot.label,
          linePrice: null,
          diffPts: null,
          diffPct: null,
          dir: 0,
          status: 'WAIT',
        });
        continue;
      }

      const linePrice = rec.linePrice;
      const diffPts = livePrice - linePrice;
      const diffPct = linePrice !== 0 ? (diffPts / linePrice) * 100 : 0;
      let dir = 0;
      let status = 'FLAT';

      if (livePrice > linePrice) {
        dir = 1;
        status = 'BULL';
        liveBullCount++;
      } else if (livePrice < linePrice) {
        dir = -1;
        status = 'BEAR';
        liveBearCount++;
      }

      latestSum += linePrice;
      latestRefCount++;

      rows.push({
        tf: slot.tf,
        label: slot.label,
        linePrice,
        mid: rec.mid,
        diffPts,
        diffPct,
        dir,
        status,
      });

      if (p.showPriceLines) {
        priceLines.push({
          price: linePrice,
          color: dir === 1 ? bullColor : dir === -1 ? bearColor : '#94a3b8',
          lineWidth: 1,
          lineStyle: 2, // Dashed
          axisLabelVisible: true,
          title: `RB ${slot.label} ${lineTag}`,
        });
      }
    }

    const liveValidCount = liveBullCount + liveBearCount;
    let alignmentDir = 0;
    let alignmentText = 'WAIT';
    if (liveValidCount > 0) {
      if (liveBullCount > liveBearCount) {
        alignmentDir = 1;
        alignmentText = `${liveBullCount}/${totalCount} BULL`;
      } else if (liveBearCount > liveBullCount) {
        alignmentDir = -1;
        alignmentText = `${liveBearCount}/${totalCount} BEAR`;
      } else {
        alignmentDir = 0;
        alignmentText = `${liveBullCount}-${liveBearCount} SPLIT`;
      }
    }

    const liveAvgLine = latestRefCount > 0 ? latestSum / latestRefCount : NaN;
    const lastBarTime = bars[n - 1].time;
    const latestSummary = {
      value: liveAvgLine,
      livePrice,
      bullCount: liveBullCount,
      bearCount: liveBearCount,
      validCount: liveValidCount,
      totalCount,
      direction: alignmentDir,
      alignmentText,
      rows,
    };

    legendMap.set(lastBarTime, latestSummary);

    return {
      lines: [],
      markers,
      priceLines,
      barColors,
      legendMap,
      latestSummary,
      redBarBiasData:
        p.showHud !== false
          ? {
              lineTag,
              livePrice,
              bullCount: liveBullCount,
              bearCount: liveBearCount,
              validCount: liveValidCount,
              totalCount,
              alignmentDir,
              alignmentText,
              rows,
            }
          : null,
    };
  },
};
