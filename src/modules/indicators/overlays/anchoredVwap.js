/**
 * Anchored VWAP (AVWAP) Indicator
 *
 * Anchors Volume Weighted Average Price from a key market event:
 *   - Swing High (Highest High in lookback — default)
 *   - Swing Low (Lowest Low in lookback)
 *   - Highest Volume Bar
 *   - Current Session Open / Week Open / Month Open
 *   - Custom Date & Time (e.g. "2026-12-14 09:15")
 * Includes optional ±1σ / ±2σ Standard Deviation bands and anchor origin marker.
 */

function resolveSourcePrice(b, srcStr) {
  switch (srcStr) {
    case 'Close':
      return b.close;
    case 'HL2':
      return (b.high + b.low) / 2;
    case 'OHLC4':
      return (b.open + b.high + b.low + b.close) / 4;
    case 'HLC3':
    default:
      return (b.high + b.low + b.close) / 3;
  }
}

function hexToRgba(hex, alpha) {
  if (!hex || typeof hex !== 'string') return `rgba(245, 158, 11, ${alpha})`;
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    const num = parseInt(clean, 16);
    if (Number.isFinite(num)) {
      return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
    }
  }
  return `rgba(245, 158, 11, ${alpha})`;
}

function parseCustomDateTimeSeconds(str, gmtOffsetSeconds = 0) {
  const raw = String(str || '').trim();
  if (!raw) return null;
  const isoLike = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(isoLike);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const hh = Number(m[4] || 0);
    const mm = Number(m[5] || 0);
    const ss = Number(m[6] || 0);
    const utcMs = Date.UTC(year, month, day, hh, mm, ss);
    return Math.floor(utcMs / 1000) - gmtOffsetSeconds;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : null;
}

function findAnchorIndex(bars, mode, lookback, customTimeStr, gmtOffsetSeconds = 0) {
  const n = bars.length;
  if (n === 0) return 0;
  const startScan = Math.max(0, n - Math.max(5, lookback));

  if (mode === 'swing_high') {
    let bestIdx = startScan;
    let maxH = -Infinity;
    for (let i = startScan; i < n; i++) {
      if (bars[i].high >= maxH) {
        maxH = bars[i].high;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  if (mode === 'swing_low') {
    let bestIdx = startScan;
    let minL = Infinity;
    for (let i = startScan; i < n; i++) {
      if (bars[i].low <= minL) {
        minL = bars[i].low;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  if (mode === 'highest_volume') {
    let bestIdx = startScan;
    let maxV = -1;
    for (let i = startScan; i < n; i++) {
      const v = Number(bars[i].volume) || 0;
      if (v >= maxV) {
        maxV = v;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  if (mode === 'session_open') {
    const lastRt = (bars[n - 1].realTime ?? bars[n - 1].time) + gmtOffsetSeconds;
    const targetDay = Math.floor(lastRt / 86400);
    for (let i = 0; i < n; i++) {
      const rt = (bars[i].realTime ?? bars[i].time) + gmtOffsetSeconds;
      if (Math.floor(rt / 86400) === targetDay) return i;
    }
    return Math.max(0, n - 1);
  }

  if (mode === 'week_open') {
    const lastRt = (bars[n - 1].realTime ?? bars[n - 1].time) + gmtOffsetSeconds;
    const targetWeek = Math.floor((Math.floor(lastRt / 86400) + 3) / 7);
    for (let i = 0; i < n; i++) {
      const rt = (bars[i].realTime ?? bars[i].time) + gmtOffsetSeconds;
      const w = Math.floor((Math.floor(rt / 86400) + 3) / 7);
      if (w === targetWeek) return i;
    }
    return 0;
  }

  if (mode === 'month_open') {
    const dLast = new Date(((bars[n - 1].realTime ?? bars[n - 1].time) + gmtOffsetSeconds) * 1000);
    const targetYm = `${dLast.getUTCFullYear()}-${dLast.getUTCMonth()}`;
    for (let i = 0; i < n; i++) {
      const d = new Date(((bars[i].realTime ?? bars[i].time) + gmtOffsetSeconds) * 1000);
      if (`${d.getUTCFullYear()}-${d.getUTCMonth()}` === targetYm) return i;
    }
    return 0;
  }

  if (mode === 'custom_time') {
    const targetUnix = parseCustomDateTimeSeconds(customTimeStr, gmtOffsetSeconds);
    if (Number.isFinite(targetUnix)) {
      for (let i = 0; i < n; i++) {
        if ((bars[i].realTime ?? bars[i].time) >= targetUnix) return i;
      }
      return n - 1;
    }
  }

  return startScan;
}

const ANCHOR_LABELS = {
  swing_high: 'High',
  swing_low: 'Low',
  highest_volume: 'MaxVol',
  session_open: 'DayOpen',
  week_open: 'WkOpen',
  month_open: 'MoOpen',
  custom_time: 'Custom',
};

export const anchoredVwapIndicator = {
  id: 'anchored_vwap',
  name: 'Anchored VWAP (AVWAP)',
  shortName: 'AVWAP',
  category: 'Volume & Orderflow',
  description:
    'Anchored VWAP from Swing High, Swing Low, Highest Volume, Session/Week/Month Open, or Custom Date & Time with SD bands',
  defaultParams: {
    anchorMode: 'swing_high',
    lookbackBars: 120,
    customDateTime: '',
    source: 'HLC3',
    showBands: false,
    bandMult: 1.0,
    showAnchorMarker: true,
    color: '#f59e0b',
    bandColor: '#fbbf24',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'anchorMode',
      label: 'Anchor Point',
      hint: 'Choose where the AVWAP calculation starts',
      type: 'select',
      options: [
        { value: 'swing_high', label: 'Swing High (Default)' },
        { value: 'swing_low', label: 'Swing Low' },
        { value: 'highest_volume', label: 'Highest Volume Bar' },
        { value: 'session_open', label: 'Current Session / Day Open' },
        { value: 'week_open', label: 'Week Open' },
        { value: 'month_open', label: 'Month Open' },
        { value: 'custom_time', label: 'Custom Date & Time' },
      ],
      section: 'Anchor Configuration',
      tab: 'Inputs',
    },
    {
      key: 'lookbackBars',
      label: 'Swing / Volume Lookback Bars',
      type: 'number',
      min: 10,
      max: 1000,
      step: 5,
      section: 'Anchor Configuration',
      tab: 'Inputs',
    },
    {
      key: 'customDateTime',
      label: 'Anchor Date / Time (YYYY-MM-DD HH:MM)',
      hint: 'Chart exchange local time',
      type: 'text',
      placeholder: '2026-12-14 09:15',
      section: 'Anchor Configuration',
      tab: 'Inputs',
      showWhen: { key: 'anchorMode', equals: 'custom_time' },
    },
    {
      key: 'source',
      label: 'Price Source',
      type: 'select',
      options: [
        { value: 'HLC3', label: 'HLC3 (Typical Price)' },
        { value: 'HL2', label: 'HL2' },
        { value: 'OHLC4', label: 'OHLC4' },
        { value: 'Close', label: 'Close' },
      ],
      section: 'Anchor Configuration',
      tab: 'Inputs',
    },
    {
      key: 'showBands',
      label: 'Show Standard Deviation Bands',
      type: 'boolean',
      section: 'Bands & Marker',
      tab: 'Style',
    },
    {
      key: 'bandMult',
      label: 'Band Multiplier (σ)',
      type: 'number',
      min: 0.25,
      max: 5,
      step: 0.25,
      section: 'Bands & Marker',
      tab: 'Style',
      showWhen: { key: 'showBands', equals: true },
    },
    {
      key: 'showAnchorMarker',
      label: 'Show Anchor Origin Dot',
      type: 'boolean',
      section: 'Bands & Marker',
      tab: 'Style',
    },
    {
      key: 'color',
      label: 'AVWAP Line Color',
      type: 'color',
      section: 'Bands & Marker',
      tab: 'Style',
    },
    {
      key: 'bandColor',
      label: 'Band Color',
      type: 'color',
      section: 'Bands & Marker',
      tab: 'Style',
      showWhen: { key: 'showBands', equals: true },
    },
    {
      key: 'lineWidth',
      label: 'Line Width',
      type: 'number',
      min: 1,
      max: 4,
      step: 1,
      section: 'Bands & Marker',
      tab: 'Style',
    },
  ],

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    const empty = { lines: [], fills: [], dots: [], markers: [], legendMap: new Map(), latestSummary: null };
    if (n === 0) return empty;

    const mode = p.anchorMode || 'swing_high';
    const lookback = Math.max(5, Math.round(Number(p.lookbackBars ?? 120)));
    const gmtOffset = Number(context.gmtOffsetSeconds || 0);
    const srcName = p.source || 'HLC3';
    const showBands = Boolean(p.showBands);
    const bandMult = Math.max(0.1, Number(p.bandMult ?? 1.0));
    const showDot = p.showAnchorMarker !== false;
    const color = p.color || '#f59e0b';
    const bandColor = p.bandColor || '#fbbf24';
    const lineWidth = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth ?? 2))));

    const anchorIdx = findAnchorIndex(bars, mode, lookback, p.customDateTime, gmtOffset);

    let cumPV = 0;
    let cumV = 0;
    let cumPV2 = 0;

    const avwapData = [];
    const upperData = [];
    const lowerData = [];
    const fillPts = [];
    const legendMap = new Map();
    const fillCol = hexToRgba(bandColor, 0.09);

    for (let i = anchorIdx; i < n; i++) {
      const b = bars[i];
      const price = resolveSourcePrice(b, srcName);
      const rawVol = Number(b.volume);
      const effVol = Number.isFinite(rawVol) && rawVol > 0 ? rawVol : 1;

      cumPV += price * effVol;
      cumV += effVol;
      cumPV2 += price * price * effVol;

      const val = cumPV / cumV;
      const variance = Math.max(0, cumPV2 / cumV - val * val);
      const stdev = Math.sqrt(variance);
      const hi = val + stdev * bandMult;
      const lo = val - stdev * bandMult;

      avwapData.push({ time: b.time, value: val });
      if (showBands) {
        upperData.push({ time: b.time, value: hi });
        lowerData.push({ time: b.time, value: lo });
        fillPts.push({ time: b.time, y1: hi, y2: lo, color: fillCol });
      }

      legendMap.set(b.time, {
        value: val,
        direction: b.close >= val ? 1 : -1,
        anchorTag: ANCHOR_LABELS[mode] || 'Anchor',
        color,
      });
    }

    const lines = [];
    const fills = [];
    const dots = [];

    if (avwapData.length > 0) {
      lines.push({ color, lineWidth, lineType: 0, data: avwapData });
      if (showBands) {
        lines.push({
          color: hexToRgba(bandColor, 0.72),
          lineWidth: 1,
          lineStyle: 2,
          disableAura: true,
          data: upperData,
        });
        lines.push({
          color: hexToRgba(bandColor, 0.72),
          lineWidth: 1,
          lineStyle: 2,
          disableAura: true,
          data: lowerData,
        });
        if (fillPts.length >= 2) fills.push({ points: fillPts });
      }
      if (showDot) {
        const anchorBar = bars[anchorIdx];
        const anchorPrice =
          mode === 'swing_high'
            ? anchorBar.high
            : mode === 'swing_low'
              ? anchorBar.low
              : avwapData[0].value;
        dots.push({
          time: anchorBar.time,
          price: anchorPrice,
          radius: 4.5,
          color,
        });
      }
    }

    const latestSummary = legendMap.get(bars[n - 1].time) || null;
    return {
      lines,
      fills,
      dots,
      markers: [],
      legendMap,
      latestSummary,
    };
  },
};
