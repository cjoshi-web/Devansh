/**
 * VWAP (Volume Weighted Average Price) Indicator
 *
 * - Supports Session (Daily), Weekly, and Monthly resets
 * - Includes optional ±1σ and ±2σ Standard Deviation bands with translucent shading
 * - Gracefully falls back to equal-weight TWAP when an index feed reports 0 volume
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

function getResetKey(unixSec, period, gmtOffsetSeconds = 0) {
  const localSec = unixSec + gmtOffsetSeconds;
  const d = new Date(localSec * 1000);
  if (period === 'month') {
    return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
  }
  if (period === 'week') {
    const dayIdx = Math.floor(localSec / 86400);
    return `W-${Math.floor((dayIdx + 3) / 7)}`;
  }
  return `D-${Math.floor(localSec / 86400)}`;
}

function hexToRgba(hex, alpha) {
  if (!hex || typeof hex !== 'string') return `rgba(56, 189, 248, ${alpha})`;
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    const num = parseInt(clean, 16);
    if (Number.isFinite(num)) {
      return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
    }
  }
  return `rgba(56, 189, 248, ${alpha})`;
}

export const vwapIndicator = {
  id: 'vwap',
  name: 'VWAP',
  shortName: 'VWAP',
  category: 'Volume & Orderflow',
  description:
    'Volume Weighted Average Price with Session/Week/Month anchor resets and optional ±1σ / ±2σ Standard Deviation bands',
  defaultParams: {
    anchorPeriod: 'session',
    source: 'HLC3',
    showBands: true,
    bandMult1: 1.0,
    bandMult2: 2.0,
    showBand2: false,
    vwapColor: '#38bdf8',
    bandColor: '#0ea5e9',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'anchorPeriod',
      label: 'Anchor Reset Period',
      type: 'select',
      options: [
        { value: 'session', label: 'Session / Daily (Default)' },
        { value: 'week', label: 'Weekly' },
        { value: 'month', label: 'Monthly' },
      ],
      section: 'VWAP Calculation',
      tab: 'Inputs',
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
      section: 'VWAP Calculation',
      tab: 'Inputs',
    },
    {
      key: 'showBands',
      label: 'Show Standard Deviation Bands',
      type: 'boolean',
      section: 'Standard Deviation Bands',
      tab: 'Inputs',
    },
    {
      key: 'bandMult1',
      label: 'Inner Band Multiplier (σ)',
      type: 'number',
      min: 0.25,
      max: 5,
      step: 0.25,
      section: 'Standard Deviation Bands',
      tab: 'Inputs',
      showWhen: { key: 'showBands', equals: true },
    },
    {
      key: 'showBand2',
      label: 'Show Outer Band (±2σ)',
      type: 'boolean',
      section: 'Standard Deviation Bands',
      tab: 'Inputs',
      showWhen: { key: 'showBands', equals: true },
    },
    {
      key: 'bandMult2',
      label: 'Outer Band Multiplier (σ)',
      type: 'number',
      min: 0.5,
      max: 6,
      step: 0.25,
      section: 'Standard Deviation Bands',
      tab: 'Inputs',
      showWhen: { key: 'showBand2', equals: true },
    },
    {
      key: 'vwapColor',
      label: 'VWAP Line Color',
      type: 'color',
      section: 'Colors & Style',
      tab: 'Style',
    },
    {
      key: 'bandColor',
      label: 'Band Color',
      type: 'color',
      section: 'Colors & Style',
      tab: 'Style',
    },
    {
      key: 'lineWidth',
      label: 'Line Width',
      type: 'number',
      min: 1,
      max: 4,
      step: 1,
      section: 'Colors & Style',
      tab: 'Style',
    },
  ],

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    const empty = { lines: [], fills: [], markers: [], legendMap: new Map(), latestSummary: null };
    if (n === 0) return empty;

    const anchorPeriod = p.anchorPeriod || 'session';
    const srcName = p.source || 'HLC3';
    const gmtOffset = Number(context.gmtOffsetSeconds || 0);
    const showBands = p.showBands !== false;
    const showBand2 = showBands && Boolean(p.showBand2);
    const mult1 = Math.max(0.1, Number(p.bandMult1 ?? 1.0));
    const mult2 = Math.max(0.1, Number(p.bandMult2 ?? 2.0));
    const vwapColor = p.vwapColor || '#38bdf8';
    const bandColor = p.bandColor || '#0ea5e9';
    const lineWidth = Math.max(1, Math.min(4, Math.round(Number(p.lineWidth ?? 2))));

    // Split into clean per-period segments so VWAP resets cleanly without diagonal cross-session lines
    const lines = [];
    const fills = [];
    const legendMap = new Map();

    let curKey = null;
    let cumPV = 0;
    let cumV = 0;
    let cumPV2 = 0;
    let segVwap = [];
    let segUpper1 = [];
    let segLower1 = [];
    let segUpper2 = [];
    let segLower2 = [];
    let segFill1 = [];

    const flushSegment = () => {
      if (segVwap.length === 0) return;
      lines.push({
        color: vwapColor,
        lineWidth,
        lineType: 0,
        data: segVwap,
      });
      if (showBands) {
        lines.push({
          color: hexToRgba(bandColor, 0.72),
          lineWidth: 1,
          lineStyle: 2,
          disableAura: true,
          data: segUpper1,
        });
        lines.push({
          color: hexToRgba(bandColor, 0.72),
          lineWidth: 1,
          lineStyle: 2,
          disableAura: true,
          data: segLower1,
        });
        if (segFill1.length >= 2) {
          fills.push({ points: segFill1 });
        }
        if (showBand2) {
          lines.push({
            color: hexToRgba(bandColor, 0.48),
            lineWidth: 1,
            lineStyle: 1,
            disableAura: true,
            data: segUpper2,
          });
          lines.push({
            color: hexToRgba(bandColor, 0.48),
            lineWidth: 1,
            lineStyle: 1,
            disableAura: true,
            data: segLower2,
          });
        }
      }
      segVwap = [];
      segUpper1 = [];
      segLower1 = [];
      segUpper2 = [];
      segLower2 = [];
      segFill1 = [];
    };

    const bandFillCol = hexToRgba(bandColor, 0.09);

    for (let i = 0; i < n; i++) {
      const b = bars[i];
      const rt = b.realTime ?? b.time;
      const key = getResetKey(rt, anchorPeriod, gmtOffset);
      if (key !== curKey) {
        flushSegment();
        curKey = key;
        cumPV = 0;
        cumV = 0;
        cumPV2 = 0;
      }

      const price = resolveSourcePrice(b, srcName);
      const rawVol = Number(b.volume);
      const effVol = Number.isFinite(rawVol) && rawVol > 0 ? rawVol : 1;

      cumPV += price * effVol;
      cumV += effVol;
      cumPV2 += price * price * effVol;

      const vwapVal = cumPV / cumV;
      const variance = Math.max(0, cumPV2 / cumV - vwapVal * vwapVal);
      const stdev = Math.sqrt(variance);

      const u1 = vwapVal + stdev * mult1;
      const l1 = vwapVal - stdev * mult1;
      const u2 = vwapVal + stdev * mult2;
      const l2 = vwapVal - stdev * mult2;

      segVwap.push({ time: b.time, value: vwapVal });
      if (showBands) {
        segUpper1.push({ time: b.time, value: u1 });
        segLower1.push({ time: b.time, value: l1 });
        segFill1.push({ time: b.time, y1: u1, y2: l1, color: bandFillCol });
        if (showBand2) {
          segUpper2.push({ time: b.time, value: u2 });
          segLower2.push({ time: b.time, value: l2 });
        }
      }

      legendMap.set(b.time, {
        value: vwapVal,
        direction: b.close >= vwapVal ? 1 : -1,
        upper: u1,
        lower: l1,
      });
    }
    flushSegment();

    const latestSummary = legendMap.get(bars[n - 1].time) || null;
    return {
      lines,
      fills,
      markers: [],
      legendMap,
      latestSummary,
    };
  },
};
