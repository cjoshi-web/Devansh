/**
 * CPR (Central Pivot Range) Indicator
 *
 * Plots Central Pivot Range (TC, Pivot, BC) + shaded zone + optional S1-S3 / R1-R3 & PDH/PDL
 * from Daily (default), Weekly, or Monthly prior completed candles.
 */

import { getStepSeconds, isIntradayTimeframe } from '../../../core/timeframes.js';

function hexToRgba(hex, alpha) {
  if (!hex || typeof hex !== 'string') return `rgba(168, 85, 247, ${alpha})`;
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
  return `rgba(168, 85, 247, ${alpha})`;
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

function getPeriodKey(unixSec, tf, gmtOffsetSeconds = 0) {
  const localSec = unixSec + gmtOffsetSeconds;
  const d = new Date(localSec * 1000);
  const lower = String(tf || '1d').toLowerCase();
  if (lower === '1mo') {
    return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
  }
  if (lower === '1wk') {
    // ISO-aligned week bucket (Monday 00:00)
    const dayIdx = Math.floor(localSec / 86400);
    return `W-${Math.floor((dayIdx + 3) / 7)}`;
  }
  return `D-${Math.floor(localSec / 86400)}`;
}

function synthesizeHtfPeriods(candles, tf, gmtOffsetSeconds = 0) {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  const out = [];
  let curKey = null;
  let cur = null;

  for (const c of candles) {
    const rt = c.realTime ?? c.time;
    if (!Number.isFinite(rt)) continue;
    const key = getPeriodKey(rt, tf, gmtOffsetSeconds);
    if (key !== curKey) {
      if (cur) out.push(cur);
      curKey = key;
      cur = {
        key,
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

export const cprIndicator = {
  id: 'cpr',
  name: 'CPR (Central Pivot Range)',
  shortName: 'CPR',
  category: 'Institutional & Zones',
  description:
    'Central Pivot Range (TC, Pivot, BC) with shaded zone, Narrow CPR detection, R1–R3 / S1–S3, and Previous High/Low',
  defaultParams: {
    timeframe: '1d',
    maxPeriods: 8,
    showZoneFill: true,
    showSR: true,
    showR3S3: false,
    showPrevHighLow: false,
    showLabels: true,
    pivotColor: '#f59e0b',
    tcColor: '#38bdf8',
    bcColor: '#a855f7',
    resColor: '#ef4444',
    supColor: '#10b981',
    pdhlColor: '#94a3b8',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Pivot Timeframe',
      hint: 'Period used to calculate Central Pivot Range',
      type: 'select',
      options: [
        { value: '1d', label: 'Daily (Default)' },
        { value: '1wk', label: 'Weekly' },
        { value: '1mo', label: 'Monthly' },
      ],
      section: 'Pivot Calculation',
      tab: 'Inputs',
    },
    {
      key: 'maxPeriods',
      label: 'Recent Periods to Show',
      type: 'number',
      min: 1,
      max: 40,
      step: 1,
      section: 'Pivot Calculation',
      tab: 'Inputs',
    },
    {
      key: 'showSR',
      label: 'Show R1 / R2 & S1 / S2 Levels',
      type: 'boolean',
      section: 'Support & Resistance',
      tab: 'Inputs',
    },
    {
      key: 'showR3S3',
      label: 'Show Extended R3 & S3 Levels',
      type: 'boolean',
      section: 'Support & Resistance',
      tab: 'Inputs',
      showWhen: { key: 'showSR', equals: true },
    },
    {
      key: 'showPrevHighLow',
      label: 'Show Previous High / Low (PDH / PDL)',
      type: 'boolean',
      section: 'Support & Resistance',
      tab: 'Inputs',
    },
    {
      key: 'pivotColor',
      label: 'Central Pivot (P) Color',
      type: 'color',
      section: 'Colors & Display',
      tab: 'Style',
    },
    {
      key: 'tcColor',
      label: 'Top Central (TC) Color',
      type: 'color',
      section: 'Colors & Display',
      tab: 'Style',
    },
    {
      key: 'bcColor',
      label: 'Bottom Central (BC) Color',
      type: 'color',
      section: 'Colors & Display',
      tab: 'Style',
    },
    {
      key: 'resColor',
      label: 'Resistance (R1–R3) Color',
      type: 'color',
      section: 'Colors & Display',
      tab: 'Style',
    },
    {
      key: 'supColor',
      label: 'Support (S1–S3) Color',
      type: 'color',
      section: 'Colors & Display',
      tab: 'Style',
    },
    {
      key: 'lineWidth',
      label: 'Line Width',
      type: 'number',
      min: 1,
      max: 4,
      step: 1,
      section: 'Colors & Display',
      tab: 'Style',
    },
    {
      key: 'showZoneFill',
      label: 'Shade CPR Band (TC – BC)',
      type: 'boolean',
      section: 'Colors & Display',
      tab: 'Style',
    },
    {
      key: 'showLabels',
      label: 'Show Level Pill Labels',
      type: 'boolean',
      section: 'Colors & Display',
      tab: 'Style',
    },
  ],

  getRequiredTimeframes(params = {}, chartInterval = '1d') {
    const tf = params.timeframe || '1d';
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

    const tf = p.timeframe || '1d';
    const tfTag = tf === '1wk' ? 'W' : tf === '1mo' ? 'M' : 'D';
    const gmtOffset = Number(context.gmtOffsetSeconds || 0);
    const rawCandles =
      Array.isArray(context.rawCandles) && context.rawCandles.length > 0 ? context.rawCandles : bars;
    const chartInterval = context.interval || '1d';
    const chartSec = getStepSeconds(chartInterval);
    const tfSec = getStepSeconds(tf);

    let htfCandles = [];
    if (tf === chartInterval) {
      htfCandles = rawCandles;
    } else {
      const fetched = context.getCandlesForTimeframe?.(tf);
      if (Array.isArray(fetched) && fetched.length >= 2) {
        htfCandles = fetched;
      } else if (chartSec < tfSec) {
        htfCandles = synthesizeHtfPeriods(rawCandles, tf, gmtOffset);
      } else {
        htfCandles = rawCandles;
      }
    }

    if (!Array.isArray(htfCandles) || htfCandles.length < 2) {
      return empty;
    }

    // Group displayBars by period key
    const barsByPeriod = new Map();
    for (const b of bars) {
      const rt = b.realTime ?? b.time;
      const key = getPeriodKey(rt, tf, gmtOffset);
      if (!barsByPeriod.has(key)) barsByPeriod.set(key, []);
      barsByPeriod.get(key).push(b);
    }

    // Ensure unique ordered period candles
    const periodCandles = [];
    const seenKeys = new Map();
    for (const c of htfCandles) {
      const rt = c.realTime ?? c.time;
      if (!Number.isFinite(rt) || !Number.isFinite(c.high) || !Number.isFinite(c.low) || !Number.isFinite(c.close)) {
        continue;
      }
      const key = c.key || getPeriodKey(rt, tf, gmtOffset);
      if (!seenKeys.has(key)) {
        const obj = { key, high: c.high, low: c.low, close: c.close };
        seenKeys.set(key, obj);
        periodCandles.push(obj);
      } else {
        const existing = seenKeys.get(key);
        existing.high = Math.max(existing.high, c.high);
        existing.low = Math.min(existing.low, c.low);
        existing.close = c.close;
      }
    }

    const activePeriods = [];
    for (let i = 1; i < periodCandles.length; i++) {
      const prev = periodCandles[i - 1];
      const curr = periodCandles[i];
      const pBars = barsByPeriod.get(curr.key);
      if (!pBars || pBars.length === 0) continue;

      const P = (prev.high + prev.low + prev.close) / 3;
      const BC = (prev.high + prev.low) / 2;
      const TC = 2 * P - BC;
      const range = prev.high - prev.low;
      const R1 = 2 * P - prev.low;
      const S1 = 2 * P - prev.high;
      const R2 = P + range;
      const S2 = P - range;
      const R3 = prev.high + 2 * (P - prev.low);
      const S3 = prev.low - 2 * (prev.high - P);
      const isNarrow = P > 0 && Math.abs(TC - BC) / P < 0.0018;

      activePeriods.push({
        key: curr.key,
        bars: pBars,
        P,
        TC,
        BC,
        cprTop: Math.max(TC, BC),
        cprBot: Math.min(TC, BC),
        R1,
        S1,
        R2,
        S2,
        R3,
        S3,
        PDH: prev.high,
        PDL: prev.low,
        isNarrow,
      });
    }

    const maxPeriods = Math.max(1, Math.min(40, Math.round(Number(p.maxPeriods ?? 8))));
    const visiblePeriods = activePeriods.slice(-maxPeriods);
    if (visiblePeriods.length === 0) return empty;

    const pivotCol = p.pivotColor || '#f59e0b';
    const tcCol = p.tcColor || '#38bdf8';
    const bcCol = p.bcColor || '#a855f7';
    const resCol = p.resColor || '#ef4444';
    const supCol = p.supColor || '#10b981';
    const pdhlCol = p.pdhlColor || '#94a3b8';
    const lw = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth ?? 2))));
    const showFill = p.showZoneFill !== false;
    const showSR = p.showSR !== false;
    const showR3S3 = Boolean(p.showR3S3);
    const showPDHL = Boolean(p.showPrevHighLow);
    const showLabels = p.showLabels !== false;

    const zones = [];
    const legendMap = new Map();
    const lastIdx = visiblePeriods.length - 1;

    const pushLevelLine = (x1, x2, ext, price, color, width, dashPattern, pillLabel) => {
      zones.push({
        x1,
        x2,
        extendToRightEdge: ext,
        pTop: price,
        pBot: price,
        pMid: price,
        lineColor: color,
        lineWidth: width,
        dashPattern,
        showTop: true,
        showBot: false,
        showMid: false,
        ...(pillLabel
          ? {
              label: pillLabel,
              labelStyle: 'pill',
              pillBg: color,
              pillPrice: price,
            }
          : {}),
      });
    };

    for (let i = 0; i < visiblePeriods.length; i++) {
      const item = visiblePeriods[i];
      const isLatest = i === lastIdx;
      const x1 = item.bars[0].time;
      const x2 = item.bars[item.bars.length - 1].time;

      if (showFill) {
        zones.push({
          x1,
          x2,
          extendToRightEdge: isLatest,
          pTop: item.cprTop,
          pBot: item.cprBot,
          pMid: item.P,
          fillColor: hexToRgba(bcCol, item.isNarrow ? 0.2 : 0.12),
          lineColor: 'transparent',
          showTop: false,
          showBot: false,
          showMid: false,
        });
      }

      pushLevelLine(
        x1,
        x2,
        isLatest,
        item.TC,
        tcCol,
        Math.max(1, lw - 0.5),
        undefined,
        showLabels && isLatest ? `${tfTag} TC · ${formatPriceCompact(item.TC)}` : null
      );
      pushLevelLine(
        x1,
        x2,
        isLatest,
        item.P,
        pivotCol,
        lw,
        undefined,
        showLabels && isLatest
          ? `${tfTag} P${item.isNarrow ? ' (Narrow)' : ''} · ${formatPriceCompact(item.P)}`
          : null
      );
      pushLevelLine(
        x1,
        x2,
        isLatest,
        item.BC,
        bcCol,
        Math.max(1, lw - 0.5),
        undefined,
        showLabels && isLatest ? `${tfTag} BC · ${formatPriceCompact(item.BC)}` : null
      );

      if (showSR) {
        pushLevelLine(
          x1,
          x2,
          isLatest,
          item.R1,
          resCol,
          1.25,
          [5, 4],
          showLabels && isLatest ? `R1 · ${formatPriceCompact(item.R1)}` : null
        );
        pushLevelLine(
          x1,
          x2,
          isLatest,
          item.S1,
          supCol,
          1.25,
          [5, 4],
          showLabels && isLatest ? `S1 · ${formatPriceCompact(item.S1)}` : null
        );
        pushLevelLine(
          x1,
          x2,
          isLatest,
          item.R2,
          resCol,
          1.15,
          [2, 3],
          showLabels && isLatest ? `R2 · ${formatPriceCompact(item.R2)}` : null
        );
        pushLevelLine(
          x1,
          x2,
          isLatest,
          item.S2,
          supCol,
          1.15,
          [2, 3],
          showLabels && isLatest ? `S2 · ${formatPriceCompact(item.S2)}` : null
        );
        if (showR3S3) {
          pushLevelLine(
            x1,
            x2,
            isLatest,
            item.R3,
            resCol,
            1,
            [2, 4],
            showLabels && isLatest ? `R3 · ${formatPriceCompact(item.R3)}` : null
          );
          pushLevelLine(
            x1,
            x2,
            isLatest,
            item.S3,
            supCol,
            1,
            [2, 4],
            showLabels && isLatest ? `S3 · ${formatPriceCompact(item.S3)}` : null
          );
        }
      }

      if (showPDHL) {
        pushLevelLine(
          x1,
          x2,
          isLatest,
          item.PDH,
          pdhlCol,
          1.2,
          [6, 3],
          showLabels && isLatest ? `PDH · ${formatPriceCompact(item.PDH)}` : null
        );
        pushLevelLine(
          x1,
          x2,
          isLatest,
          item.PDL,
          pdhlCol,
          1.2,
          [6, 3],
          showLabels && isLatest ? `PDL · ${formatPriceCompact(item.PDL)}` : null
        );
      }

      for (const b of item.bars) {
        legendMap.set(b.time, {
          value: item.P,
          pivot: item.P,
          tc: item.TC,
          bc: item.BC,
          isNarrow: item.isNarrow,
          pivotColor: pivotCol,
          tcColor: tcCol,
          bcColor: bcCol,
        });
      }
    }

    const latestItem = visiblePeriods[lastIdx];
    const latestSummary = {
      value: latestItem.P,
      pivot: latestItem.P,
      tc: latestItem.TC,
      bc: latestItem.BC,
      isNarrow: latestItem.isNarrow,
      pivotColor: pivotCol,
      tcColor: tcCol,
      bcColor: bcCol,
    };

    return {
      lines: [],
      markers: [],
      zones,
      dots: [],
      legendMap,
      latestSummary,
    };
  },
};
