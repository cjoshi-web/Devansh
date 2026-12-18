/**
 * High Low Indicator (Multi-Timeframe Session First-Candle & All-Candles High/Low)
 *
 * - Default Timeframe: 30m (configurable to any timeframe or custom interval)
 * - Default Mode: Only First Candle of each session/day
 * - Optional Mode: All Candles of the chosen timeframe
 */

import {
  formatTimeframeCode,
  getIndicatorTimeframeOptions,
  getStepSeconds,
  isIntradayTimeframe,
} from '../../../core/timeframes.js';

function hexToRgba(hex, alpha) {
  if (!hex || typeof hex !== 'string') return `rgba(16, 185, 129, ${alpha})`;
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length >= 6) {
    const num = parseInt(clean.slice(0, 6), 16);
    if (Number.isFinite(num)) {
      return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
    }
  }
  return `rgba(16, 185, 129, ${alpha})`;
}

function formatPriceCompact(v) {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  const dec = abs >= 1000 ? 1 : abs >= 10 ? 2 : 4;
  return v.toLocaleString('en-US', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function getSessionKey(unixSec, tf, gmtOffsetSeconds = 0) {
  const localSec = unixSec + gmtOffsetSeconds;
  if (isIntradayTimeframe(tf)) {
    return String(Math.floor(localSec / 86400));
  }
  const d = new Date(localSec * 1000);
  const lower = String(tf || '').toLowerCase();
  if (lower.endsWith('d')) {
    return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
  }
  return `${d.getUTCFullYear()}`;
}

function synthesizeHigherTimeframe(candles, tf, gmtOffsetSeconds = 0) {
  const stepSec = getStepSeconds(tf);
  if (!Array.isArray(candles) || candles.length === 0 || !stepSec) return [];

  const isIntraday = isIntradayTimeframe(tf);
  const out = [];
  let currentDayKey = null;
  let phaseAnchor = 0;
  let curKey = null;
  let cur = null;

  for (const c of candles) {
    const rt = c.realTime ?? c.time;
    if (!Number.isFinite(rt)) continue;

    let bucketKey;
    if (isIntraday) {
      const dayKey = Math.floor((rt + gmtOffsetSeconds) / 86400);
      if (dayKey !== currentDayKey) {
        currentDayKey = dayKey;
        phaseAnchor = rt;
      }
      const idx = Math.floor((rt - phaseAnchor) / stepSec);
      bucketKey = `${dayKey}:${idx}`;
    } else {
      bucketKey = String(Math.floor((rt + gmtOffsetSeconds) / stepSec));
    }

    if (bucketKey !== curKey) {
      if (cur) out.push(cur);
      curKey = bucketKey;
      cur = {
        time: c.time,
        realTime: rt,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      };
    } else if (cur) {
      if (c.high > cur.high) cur.high = c.high;
      if (c.low < cur.low) cur.low = c.low;
      cur.close = c.close;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function normalizeTimeframeCandles(candles, rawCandles, tf, tfSec, gmtOffsetSeconds = 0) {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  const isIntraday = isIntradayTimeframe(tf);
  const out = [];
  let currentDayKey = null;
  let phaseAnchor = 0;
  let lastBucketKey = null;

  for (const c of candles) {
    const rt = c.realTime ?? c.time;
    if (!Number.isFinite(rt) || !Number.isFinite(c.high) || !Number.isFinite(c.low)) continue;

    let bucketKey;
    if (isIntraday && tfSec > 0) {
      const dayKey = Math.floor((rt + gmtOffsetSeconds) / 86400);
      if (dayKey !== currentDayKey) {
        currentDayKey = dayKey;
        phaseAnchor = rt;
      }
      const idx = Math.floor((rt - phaseAnchor) / tfSec);
      bucketKey = `${dayKey}:${idx}`;
    } else {
      bucketKey = getSessionKey(rt, tf, gmtOffsetSeconds) + ':' + rt;
    }

    if (bucketKey === lastBucketKey && out.length > 0) {
      const prev = out[out.length - 1];
      prev.high = Math.max(prev.high, c.high);
      prev.low = Math.min(prev.low, c.low);
      prev.close = c.close;
    } else {
      lastBucketKey = bucketKey;
      out.push({
        time: c.time,
        realTime: rt,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      });
    }
  }

  // Keep the latest forming HTF candle's high/low synced with finer rawCandles
  if (out.length > 0 && Array.isArray(rawCandles) && rawCandles.length > 0 && tfSec > 0) {
    const last = out[out.length - 1];
    const startRt = last.realTime ?? last.time;
    const endRt = startRt + tfSec;
    for (let i = rawCandles.length - 1; i >= 0; i--) {
      const rc = rawCandles[i];
      const rrt = rc.realTime ?? rc.time;
      if (!Number.isFinite(rrt)) continue;
      if (rrt < startRt) break;
      if (rrt < endRt) {
        if (Number.isFinite(rc.high) && rc.high > last.high) last.high = rc.high;
        if (Number.isFinite(rc.low) && rc.low < last.low) last.low = rc.low;
      }
    }
  }

  return out;
}

function getDashPattern(lineStyle) {
  if (lineStyle === 'dashed') return [6, 4];
  if (lineStyle === 'dotted') return [2, 3];
  return undefined;
}

function getLwLineStyle(lineStyle) {
  if (lineStyle === 'dashed') return 2;
  if (lineStyle === 'dotted') return 1;
  return 0;
}

export const highLowIndicator = {
  id: 'high_low',
  name: 'High Low',
  shortName: 'High Low',
  category: 'Institutional & Zones',
  description:
    'Plots High & Low levels from a chosen timeframe (default 30m) — either Only First Candle per session/day (default) or All Candles.',
  defaultParams: {
    timeframe: '30m',
    candleMode: 'first_candle',
    maxSessions: 25,
    lookbackCandles: 80,
    extendCurrentToRight: true,
    showZoneFill: true,
    showLabels: false,
    highColor: '#10b981',
    lowColor: '#ef4444',
    lineWidth: 2,
    lineStyle: 'solid',
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Candle Timeframe',
      hint: 'Default is 30m — switch to any timeframe anytime',
      type: 'timeframe',
      options: () => getIndicatorTimeframeOptions().filter((o) => o.value !== 'chart'),
      section: 'Timeframe & Candle Mode',
      tab: 'Inputs',
    },
    {
      key: 'candleMode',
      label: 'Plot Mode',
      hint: 'Only First Candle of each session/day, or every candle',
      type: 'select',
      options: [
        { value: 'first_candle', label: 'Only First Candle (Default)' },
        { value: 'all_candles', label: 'All Candles' },
      ],
      section: 'Timeframe & Candle Mode',
      tab: 'Inputs',
    },
    {
      key: 'maxSessions',
      label: 'Sessions / Days to Show',
      hint: 'Recent trading days/sessions plotted',
      type: 'number',
      min: 1,
      max: 120,
      step: 1,
      section: 'Range & Display',
      tab: 'Inputs',
      showWhen: { key: 'candleMode', equals: 'first_candle' },
    },
    {
      key: 'lookbackCandles',
      label: 'Candles to Show',
      hint: 'Recent timeframe candles plotted',
      type: 'number',
      min: 1,
      max: 400,
      step: 1,
      section: 'Range & Display',
      tab: 'Inputs',
      showWhen: { key: 'candleMode', equals: 'all_candles' },
    },
    {
      key: 'extendCurrentToRight',
      label: 'Extend Active High / Low to Right Edge',
      type: 'boolean',
      section: 'Range & Display',
      tab: 'Inputs',
    },
    {
      key: 'highColor',
      label: 'High Line Color',
      type: 'color',
      section: 'Line Colors & Style',
      tab: 'Style',
    },
    {
      key: 'lowColor',
      label: 'Low Line Color',
      type: 'color',
      section: 'Line Colors & Style',
      tab: 'Style',
    },
    {
      key: 'lineWidth',
      label: 'Line Thickness',
      type: 'number',
      min: 1,
      max: 5,
      step: 1,
      section: 'Line Colors & Style',
      tab: 'Style',
    },
    {
      key: 'lineStyle',
      label: 'Line Style',
      type: 'select',
      options: [
        { value: 'solid', label: 'Solid' },
        { value: 'dashed', label: 'Dashed' },
        { value: 'dotted', label: 'Dotted' },
      ],
      section: 'Line Colors & Style',
      tab: 'Style',
    },
    {
      key: 'showZoneFill',
      label: 'Show High–Low Range Fill',
      hint: 'Subtle translucent shading between High and Low',
      type: 'boolean',
      section: 'Labels & Shading',
      tab: 'Style',
    },
    {
      key: 'showLabels',
      label: 'Show High / Low Labels',
      type: 'boolean',
      section: 'Labels & Shading',
      tab: 'Style',
    },
  ],

  getRequiredTimeframes(params = {}, chartInterval = '1d') {
    const tf = params.timeframe && params.timeframe !== 'chart' ? params.timeframe : '30m';
    if (!tf || tf === chartInterval) return [];
    return [tf];
  },

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    const empty = {
      lines: [],
      markers: [],
      zones: [],
      dots: [],
      legendMap: new Map(),
      latestSummary: null,
    };
    if (n === 0) return empty;

    const tf = p.timeframe && p.timeframe !== 'chart' ? p.timeframe : '30m';
    const tfCode = formatTimeframeCode(tf) || tf;
    const tfSec = getStepSeconds(tf);
    const chartInterval = context.interval || '1d';
    const chartSec = getStepSeconds(chartInterval);
    const gmtOffset = Number(context.gmtOffsetSeconds || 0);
    const candleMode = p.candleMode === 'all_candles' ? 'all_candles' : 'first_candle';

    const rawCandles =
      Array.isArray(context.rawCandles) && context.rawCandles.length > 0 ? context.rawCandles : bars;

    let tfCandles = [];
    if (tf === chartInterval) {
      tfCandles = rawCandles;
    } else {
      const fetched = context.getCandlesForTimeframe?.(tf);
      if (Array.isArray(fetched) && fetched.length > 0) {
        tfCandles = fetched;
      } else if (chartSec < tfSec) {
        tfCandles = synthesizeHigherTimeframe(rawCandles, tf, gmtOffset);
      } else {
        tfCandles = rawCandles;
      }
    }

    if (!Array.isArray(tfCandles) || tfCandles.length === 0) {
      return empty;
    }

    tfCandles = normalizeTimeframeCandles(tfCandles, rawCandles, tf, tfSec, gmtOffset);
    if (tfCandles.length === 0) {
      return empty;
    }

    const highColor = p.highColor || '#10b981';
    const lowColor = p.lowColor || '#ef4444';
    const lineWidth = Math.max(1, Math.min(5, Math.round(Number(p.lineWidth ?? 2))));
    const lineStyle = p.lineStyle || 'solid';
    const dashPattern = getDashPattern(lineStyle);
    const extendRight = p.extendCurrentToRight !== false;
    const showZoneFill = p.showZoneFill !== false;
    const showLabels = p.showLabels !== false;
    const fillAlpha = 0.08;
    const fillRgba = hexToRgba(highColor, fillAlpha);

    const barInfos = bars.map((b, idx) => {
      const rt = b.realTime ?? b.time;
      return {
        bar: b,
        idx,
        rt,
        sessionKey: getSessionKey(rt, tf, gmtOffset),
      };
    });

    const zones = [];
    const dots = [];
    const lines = [];
    const legendMap = new Map();
    let latestHigh = null;
    let latestLow = null;

    if (candleMode === 'first_candle') {
      const maxSessions = Math.max(1, Math.min(120, Math.round(Number(p.maxSessions ?? 25))));

      // Group display bars by session key
      const barsBySession = new Map();
      for (const info of barInfos) {
        if (!barsBySession.has(info.sessionKey)) {
          barsBySession.set(info.sessionKey, []);
        }
        barsBySession.get(info.sessionKey).push(info);
      }

      // First timeframe candle per session
      const firstCandleBySession = new Map();
      for (const c of tfCandles) {
        const rt = c.realTime ?? c.time;
        if (!Number.isFinite(rt) || !Number.isFinite(c.high) || !Number.isFinite(c.low)) continue;
        const sKey = getSessionKey(rt, tf, gmtOffset);
        if (!firstCandleBySession.has(sKey)) {
          firstCandleBySession.set(sKey, {
            key: sKey,
            candle: c,
            rt,
          });
        }
      }

      const activeSessions = [];
      for (const entry of firstCandleBySession.values()) {
        const sBars = barsBySession.get(entry.key);
        if (sBars && sBars.length > 0) {
          activeSessions.push({
            ...entry,
            bars: sBars,
          });
        }
      }

      const visibleSessions = activeSessions.slice(-maxSessions);
      const lastIdx = visibleSessions.length - 1;

      for (let i = 0; i < visibleSessions.length; i++) {
        const sess = visibleSessions[i];
        const isLatest = i === lastIdx;
        const hi = sess.candle.high;
        const lo = sess.candle.low;
        const sBars = sess.bars;

        // Start from first chart bar >= first candle open (fallback to session's first visible bar)
        let startIdx = sBars.findIndex((b) => b.rt >= sess.rt);
        if (startIdx < 0) startIdx = 0;
        const spanBars = sBars.slice(startIdx);
        if (spanBars.length === 0) continue;

        const x1 = spanBars[0].bar.time;
        const x2 = spanBars[spanBars.length - 1].bar.time;
        const shouldExtend = isLatest && extendRight;

        if (showZoneFill && hi > lo) {
          zones.push({
            x1,
            x2,
            extendToRightEdge: shouldExtend,
            pTop: hi,
            pBot: lo,
            pMid: (hi + lo) / 2,
            fillColor: fillRgba,
            lineColor: 'transparent',
            showTop: false,
            showBot: false,
            showMid: false,
          });
        }

        zones.push({
          x1,
          x2,
          extendToRightEdge: shouldExtend,
          pTop: hi,
          pBot: hi,
          pMid: hi,
          lineColor: highColor,
          lineWidth,
          dashPattern,
          showTop: true,
          showBot: false,
          showMid: false,
          ...(showLabels
            ? isLatest
              ? {
                  label: `${tfCode} 1st H · ${formatPriceCompact(hi)}`,
                  labelStyle: 'pill',
                  pillBg: highColor,
                  pillPrice: hi,
                }
              : {
                  label: `${tfCode} H`,
                  labelPos: 'above',
                  labelColor: highColor,
                }
            : {}),
        });

        zones.push({
          x1,
          x2,
          extendToRightEdge: shouldExtend,
          pTop: lo,
          pBot: lo,
          pMid: lo,
          lineColor: lowColor,
          lineWidth,
          dashPattern,
          showTop: false,
          showBot: true,
          showMid: false,
          ...(showLabels
            ? isLatest
              ? {
                  label: `${tfCode} 1st L · ${formatPriceCompact(lo)}`,
                  labelStyle: 'pill',
                  pillBg: lowColor,
                  pillPrice: lo,
                }
              : {
                  label: `${tfCode} L`,
                  labelPos: 'below',
                  labelColor: lowColor,
                }
            : {}),
        });

        if (spanBars.length > 1) {
          dots.push({ time: x1, price: hi, radius: 2.6, color: highColor });
          dots.push({ time: x1, price: lo, radius: 2.6, color: lowColor });
        }

        for (const bInfo of spanBars) {
          legendMap.set(bInfo.bar.time, {
            value: hi,
            high: hi,
            low: lo,
            tfCode,
            modeLabel: '1st',
            highColor,
            lowColor,
          });
        }

        if (isLatest) {
          latestHigh = hi;
          latestLow = lo;
        }
      }
    } else {
      // candleMode === 'all_candles'
      const lookbackCandles = Math.max(1, Math.min(400, Math.round(Number(p.lookbackCandles ?? 80))));

      // Build clean chronological windows [startRt, endRt) for each tf candle
      const windows = [];
      for (let i = 0; i < tfCandles.length; i++) {
        const c = tfCandles[i];
        const cStart = c.realTime ?? c.time;
        if (!Number.isFinite(cStart) || !Number.isFinite(c.high) || !Number.isFinite(c.low)) continue;
        const next = tfCandles[i + 1];
        const nextStart = next ? (next.realTime ?? next.time) : cStart + tfSec;
        const cEnd = nextStart > cStart ? Math.min(nextStart, cStart + tfSec) : cStart + tfSec;
        windows.push({
          candle: c,
          startRt: cStart,
          endRt: cEnd,
          bars: [],
        });
      }

      if (chartSec < tfSec) {
        // Multi-bar per timeframe candle (e.g. 1m/5m/15m chart showing 30m High Low)
        let wIdx = 0;
        for (const info of barInfos) {
          while (wIdx < windows.length - 1 && info.rt >= windows[wIdx].endRt) {
            wIdx++;
          }
          const win = windows[wIdx];
          if (win && info.rt >= win.startRt && info.rt < win.endRt) {
            win.bars.push(info);
          }
        }

        const matched = windows.filter((w) => w.bars.length > 0).slice(-lookbackCandles);
        const lastIdx = matched.length - 1;

        for (let i = 0; i < matched.length; i++) {
          const item = matched[i];
          const isLatest = i === lastIdx;
          const hi = item.candle.high;
          const lo = item.candle.low;
          const x1 = item.bars[0].bar.time;
          const x2 = item.bars[item.bars.length - 1].bar.time;
          const shouldExtend = isLatest && extendRight;

          if (showZoneFill && hi > lo) {
            zones.push({
              x1,
              x2,
              extendToRightEdge: shouldExtend,
              pTop: hi,
              pBot: lo,
              pMid: (hi + lo) / 2,
              fillColor: fillRgba,
              lineColor: 'transparent',
              showTop: false,
              showBot: false,
              showMid: false,
            });
          }

          zones.push({
            x1,
            x2,
            extendToRightEdge: shouldExtend,
            pTop: hi,
            pBot: hi,
            pMid: hi,
            lineColor: highColor,
            lineWidth,
            dashPattern,
            showTop: true,
            showBot: false,
            showMid: false,
            ...(showLabels && isLatest
              ? {
                  label: `${tfCode} H · ${formatPriceCompact(hi)}`,
                  labelStyle: 'pill',
                  pillBg: highColor,
                  pillPrice: hi,
                }
              : {}),
          });

          zones.push({
            x1,
            x2,
            extendToRightEdge: shouldExtend,
            pTop: lo,
            pBot: lo,
            pMid: lo,
            lineColor: lowColor,
            lineWidth,
            dashPattern,
            showTop: false,
            showBot: true,
            showMid: false,
            ...(showLabels && isLatest
              ? {
                  label: `${tfCode} L · ${formatPriceCompact(lo)}`,
                  labelStyle: 'pill',
                  pillBg: lowColor,
                  pillPrice: lo,
                }
              : {}),
          });

          for (const bInfo of item.bars) {
            legendMap.set(bInfo.bar.time, {
              value: hi,
              high: hi,
              low: lo,
              tfCode,
              modeLabel: 'All',
              highColor,
              lowColor,
            });
          }

          if (isLatest) {
            latestHigh = hi;
            latestLow = lo;
          }
        }
      } else {
        // Chart timeframe >= indicator timeframe (e.g. 30m or 1h chart showing 30m All Candles)
        const sliceBars = barInfos.slice(-lookbackCandles);
        const highLineData = [];
        const lowLineData = [];
        let wIdx = 0;

        for (let i = 0; i < sliceBars.length; i++) {
          const info = sliceBars[i];
          const barEnd = i + 1 < sliceBars.length ? sliceBars[i + 1].rt : info.rt + chartSec;
          while (wIdx < windows.length && windows[wIdx].endRt <= info.rt) {
            wIdx++;
          }
          let aggHi = -Infinity;
          let aggLo = Infinity;
          let k = wIdx;
          while (k < windows.length && windows[k].startRt < barEnd) {
            if (windows[k].endRt > info.rt) {
              if (windows[k].candle.high > aggHi) aggHi = windows[k].candle.high;
              if (windows[k].candle.low < aggLo) aggLo = windows[k].candle.low;
            }
            k++;
          }
          if (!Number.isFinite(aggHi) || !Number.isFinite(aggLo)) {
            aggHi = info.bar.high;
            aggLo = info.bar.low;
          }

          highLineData.push({ time: info.bar.time, value: aggHi });
          lowLineData.push({ time: info.bar.time, value: aggLo });
          legendMap.set(info.bar.time, {
            value: aggHi,
            high: aggHi,
            low: aggLo,
            tfCode,
            modeLabel: 'All',
            highColor,
            lowColor,
          });
          latestHigh = aggHi;
          latestLow = aggLo;
        }

        const lwStyle = getLwLineStyle(lineStyle);
        if (highLineData.length > 0) {
          lines.push({
            name: `${tfCode} High`,
            color: highColor,
            lineWidth,
            lineType: 1, // Stepped horizontal levels per candle
            lineStyle: lwStyle,
            disableAura: true,
            data: highLineData,
          });
          lines.push({
            name: `${tfCode} Low`,
            color: lowColor,
            lineWidth,
            lineType: 1,
            lineStyle: lwStyle,
            disableAura: true,
            data: lowLineData,
          });

          if (showLabels || extendRight) {
            const lastBar = sliceBars[sliceBars.length - 1].bar;
            if (Number.isFinite(latestHigh)) {
              zones.push({
                x1: lastBar.time,
                x2: lastBar.time,
                extendToRightEdge: extendRight,
                pTop: latestHigh,
                pBot: latestHigh,
                pMid: latestHigh,
                lineColor: extendRight ? highColor : 'transparent',
                lineWidth,
                dashPattern,
                showTop: extendRight,
                showBot: false,
                showMid: false,
                ...(showLabels
                  ? {
                      label: `${tfCode} H · ${formatPriceCompact(latestHigh)}`,
                      labelStyle: 'pill',
                      pillBg: highColor,
                      pillPrice: latestHigh,
                    }
                  : {}),
              });
            }
            if (Number.isFinite(latestLow)) {
              zones.push({
                x1: lastBar.time,
                x2: lastBar.time,
                extendToRightEdge: extendRight,
                pTop: latestLow,
                pBot: latestLow,
                pMid: latestLow,
                lineColor: extendRight ? lowColor : 'transparent',
                lineWidth,
                dashPattern,
                showTop: false,
                showBot: extendRight,
                showMid: false,
                ...(showLabels
                  ? {
                      label: `${tfCode} L · ${formatPriceCompact(latestLow)}`,
                      labelStyle: 'pill',
                      pillBg: lowColor,
                      pillPrice: latestLow,
                    }
                  : {}),
              });
            }
          }
        }
      }
    }

    const modeLabel = candleMode === 'first_candle' ? '1st' : 'All';
    const latestSummary =
      Number.isFinite(latestHigh) && Number.isFinite(latestLow)
        ? {
            value: latestHigh,
            high: latestHigh,
            low: latestLow,
            tfCode,
            modeLabel,
            highColor,
            lowColor,
          }
        : null;

    return {
      lines,
      markers: [],
      zones,
      dots,
      legendMap,
      latestSummary,
    };
  },
};
