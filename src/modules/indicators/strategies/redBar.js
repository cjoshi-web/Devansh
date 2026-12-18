/**
 * Red Bar Indicator
 *
 * Detects the first RED candle of each trading session on the 5-minute timeframe
 * (ignoring the very first 5m candle of the session).
 * Computes the midpoint of that Red Candle: mid = (high + low) / 2
 * Projects a 6% deviation zone around the midpoint (0.44 to 0.56 of the candle's range)
 * highlighted in red and extending until the end of the trading session.
 */

import { getIndicatorTimeframeOptions } from '../../../core/timeframes.js';

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#e11d48').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(225, 29, 72, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function getLocalDayKey(unixSec, gmtOffset = 0) {
  return Math.floor((unixSec + gmtOffset) / 86400);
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

export const redBarIndicator = {
  id: 'red_bar',
  name: 'Red Bar',
  shortName: 'Red Bar',
  category: 'Institutional & Zones',
  description: 'First 5m Red Bar after 1st candle. Midpoint = (High+Low)/2 with 0.44 to 0.56 (±6% deviation) zone extending through session',
  defaultParams: {
    timeframe: '5m',
    ignoreFirstCandle: true,
    deviationPct: 6,
    lowerRatio: 0.44,
    upperRatio: 0.56,
    showMeanLine: false,
    showMarkers: false,
    showPriceLines: false,
    showLabels: false,
    zoneColor: '#e11d48',
    lineWidth: 1,
    fillAlpha: 0.22,
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Base Timeframe (Default 5m)',
      type: 'timeframe',
      section: 'Session & Zone',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'ignoreFirstCandle',
      label: 'Ignore 1st Candle of Session',
      type: 'boolean',
      section: 'Session & Zone',
      tab: 'Inputs',
    },
    {
      key: 'deviationPct',
      label: 'Midpoint Deviation (±%)',
      hint: '6% maps to 0.44 – 0.56 of the first red candle range',
      type: 'number',
      min: 0.5,
      max: 45,
      step: 0.5,
      section: 'Session & Zone',
      tab: 'Inputs',
    },
    {
      key: 'lowerRatio',
      label: 'Lower Ratio',
      type: 'number',
      min: 0.01,
      max: 0.50,
      step: 0.01,
      section: 'Session & Zone',
      tab: 'Inputs',
    },
    {
      key: 'upperRatio',
      label: 'Upper Ratio',
      type: 'number',
      min: 0.50,
      max: 1.0,
      step: 0.01,
      section: 'Session & Zone',
      tab: 'Inputs',
    },
    {
      key: 'lineWidth',
      label: 'Border Width',
      type: 'number',
      min: 1,
      max: 4,
      step: 1,
      section: 'Colors & Appearance',
      tab: 'Style',
    },
    {
      key: 'fillAlpha',
      label: 'Zone Fill Opacity',
      type: 'number',
      min: 0.05,
      max: 0.8,
      step: 0.02,
      section: 'Colors & Appearance',
      tab: 'Style',
    },
    {
      key: 'showLabels',
      label: 'Show Zone & Line Labels',
      hint: 'Display ratios and tags on the chart',
      type: 'boolean',
      section: 'Labels & Visibility',
      tab: 'Style',
    },
    {
      key: 'showMeanLine',
      label: 'Show 50% Midpoint Line',
      hint: 'Center line halfway between red candle high & low',
      type: 'boolean',
      section: 'Labels & Visibility',
      tab: 'Style',
    },
    {
      key: 'showPriceLines',
      label: 'Full-Width Session Price Lines',
      hint: 'Extend latest zone top, bottom, and midpoint across the chart',
      type: 'boolean',
      section: 'Labels & Visibility',
      tab: 'Style',
    },
    {
      key: 'showMarkers',
      label: 'Show Session Marker',
      hint: 'Arrow above the first red candle of each session',
      type: 'boolean',
      section: 'Colors & Appearance',
      tab: 'Style',
    },
    {
      key: 'zoneColor',
      label: 'Zone Highlight Color',
      type: 'color',
      section: 'Colors & Appearance',
      tab: 'Style',
    },
  ],

  getRequiredTimeframes(params = {}) {
    const tf = params.timeframe || '5m';
    return tf && tf !== 'chart' ? [tf] : [];
  },

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || '5m';
    const ignoreFirst = params.ignoreFirstCandle !== false;
    const showMeanLine = params.showMeanLine === true;
    const showMarkers = params.showMarkers === true;
    const showPriceLines = params.showPriceLines === true;
    const showLabels = params.showLabels === true;
    const zoneColor = params.zoneColor || '#e11d48';
    const lineWidth = Math.max(0.8, Math.min(4, Number(params.lineWidth ?? 1)));
    const fillAlpha = Math.max(0.05, Math.min(0.8, Number(params.fillAlpha ?? 0.22)));
    const gmtOffset = Number(context.gmtOffsetSeconds ?? 0);

    // Determine ratios: 0.50 is midpoint, 6% deviation gives 0.44 and 0.56
    let effLowRatio = Number(params.lowerRatio ?? 0.44);
    let effUpRatio = Number(params.upperRatio ?? 0.56);

    if (Number.isFinite(params.deviationPct) && params.deviationPct !== 6) {
      const devFrac = params.deviationPct / 100;
      effLowRatio = Math.max(0, 0.50 - devFrac);
      effUpRatio = Math.min(1, 0.50 + devFrac);
    }

    const source5mCandles =
      typeof context.getCandlesForTimeframe === 'function' && tf !== 'chart'
        ? context.getCandlesForTimeframe(tf)
        : context.rawCandles || displayBars;

    if (!Array.isArray(source5mCandles) || source5mCandles.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    // 1. Group 5m candles into daily sessions
    const sessionMap = new Map();
    for (const c of source5mCandles) {
      const dayKey = getLocalDayKey(c.time, gmtOffset);
      let session = sessionMap.get(dayKey);
      if (!session) {
        session = { dayKey, candles: [], startTime: c.time, endTime: c.time };
        sessionMap.set(dayKey, session);
      }
      session.candles.push(c);
      session.endTime = c.time;
    }

    const zones = [];
    const markers = [];
    const legendMap = new Map();
    const priceLines = [];

    const sessions = Array.from(sessionMap.values()).sort((a, b) => a.startTime - b.startTime);
    let latestRedBarInfo = null;

    for (let sIdx = 0; sIdx < sessions.length; sIdx++) {
      const sess = sessions[sIdx];
      const candles = sess.candles;
      if (candles.length === 0) continue;

      // Ignore 1st candle of the session as requested
      const startIndex = ignoreFirst ? 1 : 0;
      let firstRedCandle = null;

      for (let i = startIndex; i < candles.length; i++) {
        const c = candles[i];
        if (c.close < c.open) {
          firstRedCandle = c;
          break;
        }
      }

      if (!firstRedCandle) continue;

      const high = firstRedCandle.high;
      const low = firstRedCandle.low;
      const range = Math.max(0, high - low);
      const mid = (high + low) / 2; // Midpoint (50%)

      // 6% deviation zone around midpoint (0.44 to 0.56 of candle range)
      const lowLevel = low + effLowRatio * range;
      const upLevel = low + effUpRatio * range;

      const isCurrentSession = sIdx === sessions.length - 1;

      // Map 5m candle timestamp to current chart display bar time
      const startDisplayTime = mapRealTimeToDisplayTime(firstRedCandle.time, displayBars);
      const endDisplayTime = isCurrentSession
        ? displayBars[displayBars.length - 1].time
        : mapRealTimeToDisplayTime(sess.endTime, displayBars);

      if (startDisplayTime == null || endDisplayTime == null) continue;

      // Project the 0.44 - 0.56 deviation zone from this red candle through the session
      zones.push({
        x1: startDisplayTime,
        x2: endDisplayTime,
        extendToRightEdge: isCurrentSession,
        pTop: upLevel,
        pBot: lowLevel,
        pMid: mid,
        fillColor: hexToRgba(zoneColor, fillAlpha),
        lineColor: hexToRgba(zoneColor, 0.85),
        lineWidth,
        dashed: true,
        showBorder: true,
        showTop: true,
        showBot: true,
        showMid: showMeanLine,
        label: showLabels ? `Red Bar (${effLowRatio.toFixed(2)}–${effUpRatio.toFixed(2)})` : '',
        labelPos: showLabels ? 'above' : 'none',
        labelColor: zoneColor,
      });

      if (showMarkers) {
        markers.push({
          time: startDisplayTime,
          position: 'aboveBar',
          color: zoneColor,
          shape: 'arrowDown',
          text: showLabels ? 'RB' : '',
          size: 1,
        });
      }

      const info = {
        mid,
        upLevel,
        lowLevel,
        effLowRatio,
        effUpRatio,
        barHigh: high,
        barLow: low,
        time: startDisplayTime,
      };

      if (isCurrentSession) {
        latestRedBarInfo = info;
      }

      // Map values across display bars in this session
      for (const bar of displayBars) {
        const barReal = bar.realTime ?? bar.time;
        if (barReal >= firstRedCandle.time && barReal <= sess.endTime) {
          legendMap.set(bar.time, {
            value: mid,
            upLevel,
            lowLevel,
            direction: -1,
            displayText: `Mid: ${mid.toFixed(1)} · Zone (${effLowRatio.toFixed(2)}-${effUpRatio.toFixed(2)}): ${lowLevel.toFixed(1)} - ${upLevel.toFixed(1)}`,
          });
        }
      }
    }

    if (latestRedBarInfo && showPriceLines) {
      if (showMeanLine) {
        priceLines.push({
          price: latestRedBarInfo.mid,
          color: hexToRgba(zoneColor, 0.85),
          lineWidth: Math.max(1, Math.min(4, Math.round(lineWidth))),
          lineStyle: 3, // LargeDashed
          axisLabelVisible: true,
          title: showLabels ? 'RB Mid' : '',
        });
      }
      priceLines.push({
        price: latestRedBarInfo.upLevel,
        color: zoneColor,
        lineWidth: Math.max(1, Math.min(4, Math.round(lineWidth))),
        lineStyle: 1, // Dotted
        axisLabelVisible: true,
        title: showLabels ? `RB ${latestRedBarInfo.effUpRatio.toFixed(2)}` : '',
      });
      priceLines.push({
        price: latestRedBarInfo.lowLevel,
        color: zoneColor,
        lineWidth: Math.max(1, Math.min(4, Math.round(lineWidth))),
        lineStyle: 1, // Dotted
        axisLabelVisible: true,
        title: showLabels ? `RB ${latestRedBarInfo.effLowRatio.toFixed(2)}` : '',
      });
    }

    const latestSummary = latestRedBarInfo
      ? {
          value: latestRedBarInfo.mid,
          upLevel: latestRedBarInfo.upLevel,
          lowLevel: latestRedBarInfo.lowLevel,
          direction: -1,
          displayText: `Mid ${latestRedBarInfo.mid.toFixed(1)} · Zone (${latestRedBarInfo.effLowRatio.toFixed(2)}-${latestRedBarInfo.effUpRatio.toFixed(2)}): ${latestRedBarInfo.lowLevel.toFixed(1)} - ${latestRedBarInfo.upLevel.toFixed(1)}`,
        }
      : null;

    return {
      lines: [],
      markers,
      zones,
      fills: [],
      priceLines,
      legendMap,
      latestSummary,
    };
  },
};
