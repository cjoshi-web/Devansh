/**
 * Levels Indicator (MSNR — Malaysian Support & Resistance)
 *
 * Modeled closely after MSNR by TTQ & Milana:
 *   - Timeframes: Daily (1D), 4H, and 1H (plus Weekly & Daily Storyline bias)
 *   - Colors (Default Timeframe Mode — matching the video):
 *       • Daily = Gold (#B08D4F) · 4H = Blue (#2962FF) · 1H = Grey (#96969B)
 *       • Optional "Level Type" Color Mode: Resistance = Red, Support = Green, Open-Close = Amber
 *   - Line Styles:
 *       • Support & Resistance (A-shape / V-shape): Dashed line + soft body-to-wick shaded zone
 *       • Open-Close (recent completed HTF candle Open/Close): Dotted line + dotted pill border
 *   - Storyline & Chart Key:
 *       • Side-by-side Weekly Storyline & Daily Storyline bias cards (BULLISH ▲ / BEARISH ▼)
 *       • Compact Chart Color Key so every color & line style is understood at a glance
 */

function hexToRgba(hex, alpha) {
  if (!hex || typeof hex !== 'string') return `rgba(41, 98, 255, ${alpha})`;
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
  return `rgba(41, 98, 255, ${alpha})`;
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

function formatOriginStamp(unixSec, gmtOffsetSeconds = 0, isIntradayTf = false) {
  if (!Number.isFinite(unixSec)) return '';
  const d = new Date((unixSec + gmtOffsetSeconds) * 1000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = d.getUTCDate();
  const mon = months[d.getUTCMonth()];
  if (!isIntradayTf) return `${day} ${mon}`;
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day} ${mon} ${hh}:${mm}`;
}

function findBarIndexAtOrBefore(displayBars, realTime) {
  if (!Array.isArray(displayBars) || displayBars.length === 0) return -1;
  let lo = 0;
  let hi = displayBars.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = displayBars[mid].realTime ?? displayBars[mid].time;
    if (t <= realTime) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

const INTERVAL_SECONDS = {
  '1m': 60,
  '2m': 120,
  '3m': 180,
  '5m': 300,
  '10m': 600,
  '15m': 900,
  '30m': 1800,
  '60m': 3600,
  '1h': 3600,
  '2h': 7200,
  '4h': 14400,
  '6h': 21600,
  '1d': 86400,
  '1wk': 604800,
};

function synthesizeHigherTimeframe(candles, bucketSeconds, gmtOffsetSeconds = 0) {
  if (!Array.isArray(candles) || candles.length === 0 || !bucketSeconds) return [];
  const out = [];
  let curBucket = null;
  let cur = null;

  for (const c of candles) {
    const rt = c.realTime ?? c.time;
    if (!Number.isFinite(rt)) continue;
    const bucket = Math.floor((rt + gmtOffsetSeconds) / bucketSeconds);
    if (bucket !== curBucket) {
      if (cur) out.push(cur);
      curBucket = bucket;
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

function detectMsnrLevels(candles, currentPrice, resCount, supCount, ocCount, includeRes, includeSup, includeOC) {
  if (!Array.isArray(candles) || candles.length < 3) {
    return { resistances: [], supports: [], openCloses: [], storyline: 'NEUTRAL' };
  }

  const n = candles.length;
  const closedEnd = n - 1; // index n-1 may still be forming live; closed candles are 0..closedEnd-1
  const minGapPct = 0.0016;

  const resistances = [];
  const supports = [];
  const allResPivots = [];
  const allSupPivots = [];

  for (let i = closedEnd - 1; i >= 1; i--) {
    const prev = candles[i - 1];
    const curr = candles[i];

    // A-Shape Resistance: Bullish candle followed by Bearish candle
    if (prev.close >= prev.open && curr.close < curr.open) {
      const bodyPrice = Math.max(prev.close, curr.open);
      const wickHigh = Math.max(prev.high, curr.high);
      let broken = false;
      for (let k = i + 1; k < n; k++) {
        if (candles[k].close > wickHigh) {
          broken = true;
          break;
        }
      }
      allResPivots.push({
        idx: i,
        price: bodyPrice,
        zoneTop: wickHigh,
        zoneBot: bodyPrice,
        originRealTime: curr.realTime ?? curr.time,
        dist: Math.abs(bodyPrice - currentPrice),
        broken,
      });
    }

    // V-Shape Support: Bearish candle followed by Bullish candle
    if (prev.close <= prev.open && curr.close > curr.open) {
      const bodyPrice = Math.min(prev.close, curr.open);
      const wickLow = Math.min(prev.low, curr.low);
      let broken = false;
      for (let k = i + 1; k < n; k++) {
        if (candles[k].close < wickLow) {
          broken = true;
          break;
        }
      }
      allSupPivots.push({
        idx: i,
        price: bodyPrice,
        zoneTop: bodyPrice,
        zoneBot: wickLow,
        originRealTime: curr.realTime ?? curr.time,
        dist: Math.abs(currentPrice - bodyPrice),
        broken,
      });
    }
  }

  if (includeRes && resCount > 0) {
    const freshRes = allResPivots.filter((r) => !r.broken && r.zoneTop >= currentPrice * 0.996);

    // Fallback to clean unmitigated swing highs if A-shape count is lower than requested
    if (freshRes.length < resCount) {
      for (let i = closedEnd - 1; i >= 1; i--) {
        const c = candles[i];
        if (c.high >= candles[i - 1].high && c.high >= candles[i + 1].high && c.high >= currentPrice * 0.996) {
          const bodyTop = Math.max(c.open, c.close);
          let broken = false;
          for (let k = i + 1; k < n; k++) {
            if (candles[k].close > c.high) {
              broken = true;
              break;
            }
          }
          if (!broken) {
            freshRes.push({
              price: bodyTop,
              zoneTop: c.high,
              zoneBot: bodyTop,
              originRealTime: c.realTime ?? c.time,
              dist: Math.abs(bodyTop - currentPrice),
            });
          }
        }
      }
    }

    freshRes.sort((a, b) => a.dist - b.dist);
    for (const lvl of freshRes) {
      if (resistances.length >= resCount) break;
      const tooClose = resistances.some(
        (existing) => Math.abs(existing.price - lvl.price) / Math.max(1e-6, lvl.price) < minGapPct
      );
      if (!tooClose) resistances.push(lvl);
    }
  }

  if (includeSup && supCount > 0) {
    const freshSup = allSupPivots.filter((s) => !s.broken && s.zoneBot <= currentPrice * 1.004);

    if (freshSup.length < supCount) {
      for (let i = closedEnd - 1; i >= 1; i--) {
        const c = candles[i];
        if (c.low <= candles[i - 1].low && c.low <= candles[i + 1].low && c.low <= currentPrice * 1.004) {
          const bodyBot = Math.min(c.open, c.close);
          let broken = false;
          for (let k = i + 1; k < n; k++) {
            if (candles[k].close < c.low) {
              broken = true;
              break;
            }
          }
          if (!broken) {
            freshSup.push({
              price: bodyBot,
              zoneTop: bodyBot,
              zoneBot: c.low,
              originRealTime: c.realTime ?? c.time,
              dist: Math.abs(currentPrice - bodyBot),
            });
          }
        }
      }
    }

    freshSup.sort((a, b) => a.dist - b.dist);
    for (const lvl of freshSup) {
      if (supports.length >= supCount) break;
      const tooClose = supports.some(
        (existing) => Math.abs(existing.price - lvl.price) / Math.max(1e-6, lvl.price) < minGapPct
      );
      if (!tooClose) supports.push(lvl);
    }
  }

  // Open-Close (OC) Levels: scan last `ocCount` completed HTF candles for key unmitigated Open/Close levels
  const openCloses = [];
  if (includeOC && ocCount > 0 && closedEnd >= 1) {
    const seen = [...resistances.map((x) => x.price), ...supports.map((x) => x.price)];
    const minIdx = Math.max(0, closedEnd - ocCount);
    const candidates = [];

    for (let i = closedEnd - 1; i >= minIdx; i--) {
      const c = candles[i];
      const originRealTime = c.realTime ?? c.time;
      // Primary Open-Close level: candle close (most reactive MSNR body close)
      if (Number.isFinite(c.close)) {
        candidates.push({
          price: c.close,
          originRealTime,
          dist: Math.abs(c.close - currentPrice),
          priority: 0,
        });
      }
      // Secondary: candle open if notably different from close
      if (Number.isFinite(c.open) && Math.abs(c.open - c.close) / Math.max(1e-6, c.close) >= minGapPct * 0.6) {
        candidates.push({
          price: c.open,
          originRealTime,
          dist: Math.abs(c.open - currentPrice),
          priority: 1,
        });
      }
    }

    // Take up to `ocCount` cleanest non-overlapping OC levels per timeframe
    candidates.sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.dist - b.dist));
    for (const cand of candidates) {
      if (openCloses.length >= ocCount) break;
      const dup = seen.some((p) => Math.abs(p - cand.price) / Math.max(1e-6, cand.price) < minGapPct * 0.75);
      if (!dup) {
        openCloses.push({ price: cand.price, originRealTime: cand.originRealTime });
        seen.push(cand.price);
      }
    }
  }

  // MSNR HTF Storyline Bias (BULLISH / BEARISH):
  // Combines whether recent HTF structure broke an A-shape Resistance (Bullish) or V-shape Support (Bearish),
  // weighted with recent candle direction & close vs previous candle midpoint.
  const latestClosed = candles[Math.max(0, closedEnd - 1)] || candles[n - 1];
  const prevClosed = candles[Math.max(0, closedEnd - 2)] || latestClosed;
  const liveBar = candles[n - 1];
  let bullScore = 0;
  let bearScore = 0;

  if (liveBar && latestClosed) {
    if (liveBar.close > latestClosed.high) bullScore += 2;
    else if (liveBar.close < latestClosed.low) bearScore += 2;

    if (liveBar.close >= liveBar.open) bullScore += 1;
    else bearScore += 1;

    if (latestClosed.close >= latestClosed.open) bullScore += 1.5;
    else bearScore += 1.5;

    if (prevClosed && latestClosed.close > prevClosed.close) bullScore += 1;
    else if (prevClosed && latestClosed.close < prevClosed.close) bearScore += 1;
  }

  // Check most recent broken A/V pivot
  const recentBrokenRes = allResPivots.find((r) => r.broken);
  const recentBrokenSup = allSupPivots.find((s) => s.broken);
  if (recentBrokenRes && (!recentBrokenSup || recentBrokenRes.idx > recentBrokenSup.idx)) {
    bullScore += 2;
  } else if (recentBrokenSup && (!recentBrokenRes || recentBrokenSup.idx > recentBrokenRes.idx)) {
    bearScore += 2;
  }

  const storyline = bullScore > bearScore ? 'BULLISH' : bearScore > bullScore ? 'BEARISH' : 'NEUTRAL';

  return { resistances, supports, openCloses, storyline };
}

export const levelsIndicator = {
  id: 'levels',
  name: 'Levels',
  shortName: 'Levels',
  description:
    'Malaysian Support & Resistance (MSNR): Daily, 4H & 1H Resistance, Support & Open-Close Levels with Weekly & Daily Storyline',
  category: 'Institutional & Zones',
  defaultParams: {
    showDaily: true,
    show4h: true,
    show1h: false,
    showDailyOC: true,
    show4hOC: true,
    show1hOC: false,
    resistanceCount: 3,
    supportCount: 3,
    ocLookback: 2,
    showResistance: true,
    showSupport: true,
    showOpenClose: true,
    colorMode: 'timeframe',
    dailyColor: '#B08D4F',
    h4Color: '#2962FF',
    h1Color: '#96969B',
    resColor: '#EF4444',
    supColor: '#10B981',
    ocColor: '#F59E0B',
    labelFormat: 'classic_price',
    showOriginDate: false,
    showZones: true,
    showOriginDots: true,
    showStoryline: true,
    showLegendKey: true,
  },
  paramSchema: [
    // --- Inputs Tab: Clean Video-Matched Sections ---
    {
      key: 'showDaily',
      label: 'Daily levels',
      hint: 'Higher-timeframe Daily S/R zones',
      type: 'boolean',
      section: 'Timeframe Levels',
      tab: 'Inputs',
    },
    {
      key: 'show4h',
      label: '4H levels',
      hint: '4-Hour swing Resistance & Support',
      type: 'boolean',
      section: 'Timeframe Levels',
      tab: 'Inputs',
    },
    {
      key: 'show1h',
      label: '1H levels',
      hint: '1-Hour intraday S/R levels',
      type: 'boolean',
      section: 'Timeframe Levels',
      tab: 'Inputs',
    },
    {
      key: 'showDailyOC',
      label: 'Daily open-close',
      hint: 'Dotted Daily candle close/open pivots',
      type: 'boolean',
      section: 'Open-Close Levels',
      tab: 'Inputs',
    },
    {
      key: 'show4hOC',
      label: '4H open-close',
      hint: 'Dotted 4H candle close/open pivots',
      type: 'boolean',
      section: 'Open-Close Levels',
      tab: 'Inputs',
    },
    {
      key: 'show1hOC',
      label: '1H open-close',
      hint: 'Dotted 1H candle close/open pivots',
      type: 'boolean',
      section: 'Open-Close Levels',
      tab: 'Inputs',
    },
    {
      key: 'resistanceCount',
      label: 'Resistance levels',
      hint: 'Max resistance zones per timeframe',
      type: 'number',
      min: 0,
      max: 10,
      step: 1,
      section: 'Number of Levels & Lookback',
      tab: 'Inputs',
    },
    {
      key: 'supportCount',
      label: 'Support levels',
      hint: 'Max support zones per timeframe',
      type: 'number',
      min: 0,
      max: 10,
      step: 1,
      section: 'Number of Levels & Lookback',
      tab: 'Inputs',
    },
    {
      key: 'ocLookback',
      label: 'Open-close lookback',
      hint: 'Recent HTF candles checked for O-C',
      type: 'number',
      min: 1,
      max: 10,
      step: 1,
      section: 'Number of Levels & Lookback',
      tab: 'Inputs',
    },
    {
      key: 'showResistance',
      label: 'Show Resistance (R)',
      type: 'boolean',
      section: 'Level Type Filters',
      tab: 'Inputs',
    },
    {
      key: 'showSupport',
      label: 'Show Support (S)',
      type: 'boolean',
      section: 'Level Type Filters',
      tab: 'Inputs',
    },
    {
      key: 'showOpenClose',
      label: 'Show Open-Close (OC)',
      type: 'boolean',
      section: 'Level Type Filters',
      tab: 'Inputs',
    },

    // --- Style Tab: Colors, Labels & Display Options ---
    {
      key: 'colorMode',
      label: 'Color Scheme',
      hint: 'Match video timeframe colors or Res/Sup colors',
      type: 'select',
      options: [
        { value: 'timeframe', label: 'By Timeframe (Gold · Blue · Grey)' },
        { value: 'type', label: 'By Level Type (Red Res · Green Sup)' },
      ],
      section: 'Colour Per Timeframe',
      tab: 'Style',
    },
    {
      key: 'dailyColor',
      label: 'Daily',
      type: 'color',
      section: 'Colour Per Timeframe',
      tab: 'Style',
      showWhen: { key: 'colorMode', equals: 'timeframe' },
    },
    {
      key: 'h4Color',
      label: '4H',
      type: 'color',
      section: 'Colour Per Timeframe',
      tab: 'Style',
      showWhen: { key: 'colorMode', equals: 'timeframe' },
    },
    {
      key: 'h1Color',
      label: '1H',
      type: 'color',
      section: 'Colour Per Timeframe',
      tab: 'Style',
      showWhen: { key: 'colorMode', equals: 'timeframe' },
    },
    {
      key: 'resColor',
      label: 'Resistance Color',
      type: 'color',
      section: 'Colour Per Timeframe',
      tab: 'Style',
      showWhen: { key: 'colorMode', equals: 'type' },
    },
    {
      key: 'supColor',
      label: 'Support Color',
      type: 'color',
      section: 'Colour Per Timeframe',
      tab: 'Style',
      showWhen: { key: 'colorMode', equals: 'type' },
    },
    {
      key: 'ocColor',
      label: 'Open-Close Color',
      type: 'color',
      section: 'Colour Per Timeframe',
      tab: 'Style',
      showWhen: { key: 'colorMode', equals: 'type' },
    },
    {
      key: 'labelFormat',
      label: 'Badge Label Format',
      type: 'select',
      options: [
        { value: 'classic_price', label: 'Classic + Price (D-R · 24,520)' },
        { value: 'classic', label: 'Video Classic (D-R, 4H-S, D-OC)' },
        { value: 'detailed', label: 'Full Words (Daily Res · 24,520)' },
      ],
      section: 'Labels & Chart Display',
      tab: 'Style',
    },
    {
      key: 'showOriginDate',
      label: 'Show Origin Date / Time on Badge',
      type: 'boolean',
      section: 'Labels & Chart Display',
      tab: 'Style',
    },
    {
      key: 'showZones',
      label: 'Show S/R Shaded Zones',
      hint: 'Soft body-to-wick rejection & bounce box',
      type: 'boolean',
      section: 'Labels & Chart Display',
      tab: 'Style',
    },
    {
      key: 'showOriginDots',
      label: 'Show Origin Dots',
      hint: 'Marks candle where each level formed',
      type: 'boolean',
      section: 'Labels & Chart Display',
      tab: 'Style',
    },
    {
      key: 'showStoryline',
      label: 'Show Weekly & Daily Storyline',
      hint: 'Bottom-left Weekly & Daily trend bias cards',
      type: 'boolean',
      section: 'Labels & Chart Display',
      tab: 'Style',
    },
    {
      key: 'showLegendKey',
      label: 'Show Chart Color Key',
      hint: 'Shows Gold/Blue/Grey & Dashed/Dotted guide',
      type: 'boolean',
      section: 'Labels & Chart Display',
      tab: 'Style',
    },
  ],

  getRequiredTimeframes(params = {}, chartInterval = '1d') {
    const p = { ...this.defaultParams, ...params };
    const needed = new Set();
    if (p.showDaily || p.showDailyOC || p.showStoryline) needed.add('1d');
    if (p.show4h || p.show4hOC) needed.add('4h');
    if (p.show1h || p.show1hOC) needed.add('1h');
    if (p.showStoryline) needed.add('1wk');
    return [...needed].filter((tf) => tf !== chartInterval);
  },

  calculate(displayBars, rawParams = {}, context = {}) {
    const p = { ...this.defaultParams, ...rawParams };
    const bars = Array.isArray(displayBars) ? displayBars : [];
    const n = bars.length;

    if (n === 0) {
      return {
        lines: [],
        markers: [],
        zones: [],
        dots: [],
        floatingLabels: [],
        legendMap: new Map(),
        latestSummary: null,
      };
    }

    const chartInterval = context.interval || '1d';
    const chartSec = INTERVAL_SECONDS[chartInterval] || 86400;
    const gmtOffset = Number(context.gmtOffsetSeconds || 0);
    const rawCandles =
      Array.isArray(context.rawCandles) && context.rawCandles.length > 0 ? context.rawCandles : bars;

    const getTfCandles = (tf) => {
      if (tf === chartInterval) return rawCandles;
      const list = context.getCandlesForTimeframe?.(tf);
      if (Array.isArray(list) && list.length >= 3) return list;

      const targetSec = INTERVAL_SECONDS[tf];
      if (!targetSec) return [];
      if (tf === '4h') {
        const h1 = context.getCandlesForTimeframe?.('1h');
        if (Array.isArray(h1) && h1.length >= 4) {
          return synthesizeHigherTimeframe(h1, 4 * 3600, gmtOffset);
        }
      }
      // Only synthesize higher timeframes from strictly smaller chart bars
      if (chartSec < targetSec) {
        return synthesizeHigherTimeframe(rawCandles, targetSec, gmtOffset);
      }
      return [];
    };

    const currentPrice = bars[n - 1].close;
    const resCount = Math.max(0, Math.min(10, Math.round(Number(p.resistanceCount ?? 3))));
    const supCount = Math.max(0, Math.min(10, Math.round(Number(p.supportCount ?? 3))));
    const ocCount = Math.max(1, Math.min(10, Math.round(Number(p.ocLookback ?? 2))));
    const allowRes = p.showResistance !== false;
    const allowSup = p.showSupport !== false;
    const allowOC = p.showOpenClose !== false;
    const showZones = p.showZones !== false;
    const showOriginDots = p.showOriginDots !== false;
    const showOriginDate = Boolean(p.showOriginDate);
    const useTypeColors = p.colorMode === 'type';
    const labelFormat = p.labelFormat || 'classic_price';

    const dailyCol = p.dailyColor || '#B08D4F';
    const h4Col = p.h4Color || '#2962FF';
    const h1Col = p.h1Color || '#96969B';
    const resColOverride = p.resColor || '#EF4444';
    const supColOverride = p.supColor || '#10B981';
    const ocColOverride = p.ocColor || '#F59E0B';

    const timeframes = [
      {
        code: 'D',
        fullName: 'Daily',
        isIntraday: false,
        tf: '1d',
        color: dailyCol,
        showSR: Boolean(p.showDaily),
        showOC: Boolean(p.showDailyOC),
      },
      {
        code: '4H',
        fullName: '4H',
        isIntraday: true,
        tf: '4h',
        color: h4Col,
        showSR: Boolean(p.show4h),
        showOC: Boolean(p.show4hOC),
      },
      {
        code: '1H',
        fullName: '1H',
        isIntraday: true,
        tf: '1h',
        color: h1Col,
        showSR: Boolean(p.show1h),
        showOC: Boolean(p.show1hOC),
      },
    ];

    const zones = [];
    const dots = [];
    const firstBarRealTime = bars[0].realTime ?? bars[0].time;
    const lastBarTime = bars[n - 1].time;
    let dailyStoryline = 'NEUTRAL';
    let weeklyStoryline = 'NEUTRAL';
    let nearestR = null;
    let nearestS = null;

    const buildBadgeText = (cfg, kindShort, kindDetailed, price, originRealTime) => {
      let base;
      if (labelFormat === 'classic') {
        base = `${cfg.code}-${kindShort}`;
      } else if (labelFormat === 'detailed') {
        base = `${cfg.fullName} ${kindDetailed} · ${formatPriceCompact(price)}`;
      } else {
        base = `${cfg.code}-${kindShort} · ${formatPriceCompact(price)}`;
      }
      if (showOriginDate && Number.isFinite(originRealTime)) {
        const stamp = formatOriginStamp(originRealTime, gmtOffset, cfg.isIntraday);
        if (stamp) return `${base} (${stamp})`;
      }
      return base;
    };

    for (const cfg of timeframes) {
      const wantRes = cfg.showSR && allowRes;
      const wantSup = cfg.showSR && allowSup;
      const wantOC = cfg.showOC && allowOC;
      if (!wantRes && !wantSup && !wantOC && cfg.tf !== '1d') continue;

      const candles = getTfCandles(cfg.tf);
      if (!candles || candles.length < 3) continue;

      const res = detectMsnrLevels(
        candles,
        currentPrice,
        resCount,
        supCount,
        ocCount,
        wantRes,
        wantSup,
        wantOC
      );
      if (cfg.tf === '1d') dailyStoryline = res.storyline;

      if (wantRes) {
        const color = useTypeColors ? resColOverride : cfg.color;
        for (const r of res.resistances) {
          if (!nearestR || Math.abs(r.price - currentPrice) < Math.abs(nearestR.price - currentPrice)) {
            nearestR = r;
          }
          const idx = Math.max(0, findBarIndexAtOrBefore(bars, r.originRealTime));
          const x1 = bars[idx].time;
          zones.push({
            x1,
            x2: lastBarTime,
            extendToRightEdge: true,
            fullWidthFallback: true,
            pTop: r.zoneTop,
            pBot: r.zoneBot,
            pMid: (r.zoneTop + r.zoneBot) / 2,
            fillColor: showZones ? hexToRgba(color, 0.14) : '',
            lineColor: color,
            lineWidth: 1.5,
            dashPattern: [6, 4],
            showTop: false,
            showBot: true,
            showMid: false,
            label: buildBadgeText(cfg, 'R', 'Res', r.price, r.originRealTime),
            labelStyle: 'pill',
            labelColor: color,
            pillBg: color,
            pillPrice: r.price,
          });
          if (showOriginDots && r.originRealTime >= firstBarRealTime) {
            dots.push({
              time: x1,
              price: r.price,
              radius: 3.8,
              color,
            });
          }
        }
      }

      if (wantSup) {
        const color = useTypeColors ? supColOverride : cfg.color;
        for (const s of res.supports) {
          if (!nearestS || Math.abs(s.price - currentPrice) < Math.abs(nearestS.price - currentPrice)) {
            nearestS = s;
          }
          const idx = Math.max(0, findBarIndexAtOrBefore(bars, s.originRealTime));
          const x1 = bars[idx].time;
          zones.push({
            x1,
            x2: lastBarTime,
            extendToRightEdge: true,
            fullWidthFallback: true,
            pTop: s.zoneTop,
            pBot: s.zoneBot,
            pMid: (s.zoneTop + s.zoneBot) / 2,
            fillColor: showZones ? hexToRgba(color, 0.14) : '',
            lineColor: color,
            lineWidth: 1.5,
            dashPattern: [6, 4],
            showTop: true,
            showBot: false,
            showMid: false,
            label: buildBadgeText(cfg, 'S', 'Sup', s.price, s.originRealTime),
            labelStyle: 'pill',
            labelColor: color,
            pillBg: color,
            pillPrice: s.price,
          });
          if (showOriginDots && s.originRealTime >= firstBarRealTime) {
            dots.push({
              time: x1,
              price: s.price,
              radius: 3.8,
              color,
            });
          }
        }
      }

      if (wantOC) {
        const color = useTypeColors ? ocColOverride : cfg.color;
        for (const oc of res.openCloses) {
          const idx = Math.max(0, findBarIndexAtOrBefore(bars, oc.originRealTime));
          const x1 = bars[idx].time;
          zones.push({
            x1,
            x2: lastBarTime,
            extendToRightEdge: true,
            fullWidthFallback: true,
            pTop: oc.price,
            pBot: oc.price,
            pMid: oc.price,
            fillColor: '',
            lineColor: color,
            lineWidth: 1.5,
            dashPattern: [2, 3],
            showTop: true,
            showBot: false,
            showMid: false,
            label: buildBadgeText(cfg, 'OC', 'O-C', oc.price, oc.originRealTime),
            labelStyle: 'pill',
            pillVariant: 'dotted',
            labelColor: color,
            pillBg: color,
            pillPrice: oc.price,
          });
          if (showOriginDots && oc.originRealTime >= firstBarRealTime) {
            dots.push({
              time: x1,
              price: oc.price,
              radius: 3.2,
              color,
            });
          }
        }
      }
    }

    if (p.showStoryline) {
      const wkCandles = getTfCandles('1wk');
      if (wkCandles && wkCandles.length >= 2) {
        weeklyStoryline = detectMsnrLevels(wkCandles, currentPrice, 0, 0, 0, false, false, false).storyline;
      }
      if (dailyStoryline === 'NEUTRAL') {
        const dCandles = getTfCandles('1d');
        if (dCandles && dCandles.length >= 2) {
          dailyStoryline = detectMsnrLevels(dCandles, currentPrice, 0, 0, 0, false, false, false).storyline;
        }
      }
    }

    const floatingLabels = [];
    if (p.showStoryline) {
      const makeCard = (header, bias) => {
        const isBull = bias === 'BULLISH';
        const isBear = bias === 'BEARISH';
        const arrow = isBull ? '▲' : isBear ? '▼' : '•';
        const col = isBull ? '#10b981' : isBear ? '#ef4444' : '#94a3b8';
        return {
          screenAnchor: 'bottom-left',
          row: 0,
          header,
          text: `${bias}  ${arrow}`,
          color: col,
          bgColor: isBull
            ? 'rgba(6, 78, 59, 0.72)'
            : isBear
              ? 'rgba(127, 29, 29, 0.72)'
              : 'rgba(15, 23, 42, 0.88)',
          borderColor: hexToRgba(col, 0.65),
        };
      };
      floatingLabels.push(makeCard('WEEKLY STORYLINE', weeklyStoryline));
      floatingLabels.push(makeCard('DAILY STORYLINE', dailyStoryline));
    }

    if (p.showLegendKey !== false) {
      const legendItems = useTypeColors
        ? [
            { swatch: resColOverride, label: 'Resistance (R)' },
            { swatch: supColOverride, label: 'Support (S)' },
            { swatch: ocColOverride, label: 'Open-Close (OC)' },
            { label: 'Dashed = S/R · Dotted = O-C', textColor: '#94a3b8' },
          ]
        : [
            ...(p.showDaily || p.showDailyOC ? [{ swatch: dailyCol, label: 'Daily' }] : []),
            ...(p.show4h || p.show4hOC ? [{ swatch: h4Col, label: '4H' }] : []),
            ...(p.show1h || p.show1hOC ? [{ swatch: h1Col, label: '1H' }] : []),
            { label: 'Dashed = S/R · Dotted = Open-Close', textColor: '#94a3b8' },
          ];
      if (legendItems.length > 0) {
        floatingLabels.push({
          screenAnchor: 'bottom-left',
          row: p.showStoryline ? 1 : 0,
          legendItems,
          bgColor: 'rgba(15, 23, 42, 0.86)',
          borderColor: 'rgba(148, 163, 184, 0.35)',
        });
      }
    }

    const latestSummary = {
      value: nearestR?.price ?? nearestS?.price ?? currentPrice,
      text: `Levels · R: ${nearestR ? formatPriceCompact(nearestR.price) : '—'} | S: ${nearestS ? formatPriceCompact(nearestS.price) : '—'} · W:${weeklyStoryline} D:${dailyStoryline}`,
      color: useTypeColors ? resColOverride : dailyCol,
    };

    const legendMap = new Map();
    legendMap.set(lastBarTime, latestSummary);

    return {
      lines: [],
      markers: [],
      zones,
      dots,
      floatingLabels,
      legendMap,
      latestSummary,
    };
  },
};
