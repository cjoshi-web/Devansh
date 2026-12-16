/**
 * Asset-Aware Session Vertical Separators & Global World Session Zones
 * Supports ALL world trading sessions & ALL chart types (Candlesticks, Renko, Smoothed,
 * P&F, Line Break, Kagi, Volume Profile, TPO, OHLC, Area) and ALL asset classes.
 */

import { isIntradayTimeframe } from '../../core/timeframes.js';

export const DEFAULT_SESSION_SETTINGS = {
  showSessionBreaks: true,
  breakLineOpacity: 0.34,
  breakLineStyle: 'dashed', // 'dashed' | 'dotted' | 'solid'
  showPreMarket: false,
  showAfterMarket: false,
  showSydneySession: false,
  showAsiaSession: false,
  showHongKongSession: false,
  showIndiaSession: false,
  showEuropeSession: false,
  showLondonSession: false,
  showNewYorkSession: false,
  showOverlapSession: false,
  showSessionLabels: true,
  zoneOpacity: 0.12,
};

export const GLOBAL_SESSION_DEFS = [
  {
    id: 'sydney',
    settingKey: 'showSydneySession',
    label: 'SYDNEY',
    title: 'Sydney / Pacific Session',
    startMinUtc: 21 * 60, // 21:00 UTC (wraps midnight)
    endMinUtc: 6 * 60, // 06:00 UTC
    istHours: '02:30 – 11:30 IST',
    color: '#14b8a6',
    lightTextColor: '#0f766e',
  },
  {
    id: 'asia',
    settingKey: 'showAsiaSession',
    label: 'TOKYO / ASIA',
    title: 'Tokyo / Asia Session',
    startMinUtc: 0, // 00:00 UTC
    endMinUtc: 9 * 60, // 09:00 UTC
    istHours: '05:30 – 14:30 IST',
    color: '#38bdf8',
    lightTextColor: '#0369a1',
  },
  {
    id: 'hongkong',
    settingKey: 'showHongKongSession',
    label: 'HK / CHINA',
    title: 'Hong Kong / Shanghai Session',
    startMinUtc: 1 * 60 + 30, // 01:30 UTC
    endMinUtc: 8 * 60, // 08:00 UTC
    istHours: '07:00 – 13:30 IST',
    color: '#ec4899',
    lightTextColor: '#be185d',
  },
  {
    id: 'india',
    settingKey: 'showIndiaSession',
    label: 'INDIA (NSE)',
    title: 'Mumbai / India (NSE & BSE)',
    startMinUtc: 3 * 60 + 45, // 03:45 UTC
    endMinUtc: 10 * 60, // 10:00 UTC
    istHours: '09:15 – 15:30 IST',
    color: '#f97316',
    lightTextColor: '#c2410c',
  },
  {
    id: 'europe',
    settingKey: 'showEuropeSession',
    label: 'FRANKFURT / EU',
    title: 'Frankfurt / Europe Session',
    startMinUtc: 7 * 60, // 07:00 UTC
    endMinUtc: 15 * 60 + 30, // 15:30 UTC
    istHours: '12:30 – 21:00 IST',
    color: '#6366f1',
    lightTextColor: '#4338ca',
  },
  {
    id: 'london',
    settingKey: 'showLondonSession',
    label: 'LONDON',
    title: 'London Session (LSE)',
    startMinUtc: 8 * 60, // 08:00 UTC
    endMinUtc: 16 * 60 + 30, // 16:30 UTC
    istHours: '13:30 – 22:00 IST',
    color: '#f59e0b',
    lightTextColor: '#b45309',
  },
  {
    id: 'newyork',
    settingKey: 'showNewYorkSession',
    label: 'NEW YORK',
    title: 'New York Session (US)',
    startMinUtc: 13 * 60, // 13:00 UTC
    endMinUtc: 22 * 60, // 22:00 UTC
    istHours: '18:30 – 03:30 IST',
    color: '#a855f7',
    lightTextColor: '#7e22ce',
  },
  {
    id: 'overlap',
    settingKey: 'showOverlapSession',
    label: 'LDN–NY OVERLAP',
    title: 'London–New York Peak Overlap',
    startMinUtc: 13 * 60, // 13:00 UTC
    endMinUtc: 16 * 60 + 30, // 16:30 UTC
    istHours: '18:30 – 22:00 IST',
    color: '#22c55e',
    lightTextColor: '#15803d',
  },
];

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#94a3b8').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function formatOffsetLabel(offsetSeconds) {
  const totalMin = Math.round((Number(offsetSeconds) || 0) / 60);
  const sign = totalMin >= 0 ? '+' : '-';
  const absMin = Math.abs(totalMin);
  const hrs = Math.floor(absMin / 60);
  const mins = absMin % 60;
  return mins === 0 ? `UTC${sign}${hrs}` : `UTC${sign}${hrs}:${String(mins).padStart(2, '0')}`;
}

export function classifyAssetMarket(meta = {}) {
  const symbol = String(meta.symbol || '').toUpperCase();
  const exchange = String(meta.exchange || '').toUpperCase();
  const rawOffset = Number(meta.gmtOffsetSeconds);
  const hasMetaOffset =
    Number.isFinite(rawOffset) && (rawOffset !== 0 || exchange === 'LSE' || symbol.endsWith('.L'));

  // 1. Crypto (24/7 UTC)
  if (
    exchange === 'CCC' ||
    exchange.includes('CRYPTO') ||
    /-(USD|USDT|USDC|EUR|BTC|ETH|INR)$/i.test(symbol)
  ) {
    return {
      marketType: 'crypto',
      sessionOffsetSeconds: 0,
      label: 'Crypto · 24/7 Daily Break (00:00 UTC)',
    };
  }

  // 2. Forex (22:00 UTC / 17:00 ET rollover)
  if (symbol.endsWith('=X') || exchange === 'CCY' || exchange === 'FX') {
    return {
      marketType: 'forex',
      sessionOffsetSeconds: 2 * 3600,
      label: 'Forex · Daily Rollover (22:00 UTC)',
    };
  }

  // 3. Commodities & Futures
  if (
    symbol.endsWith('=F') ||
    exchange.includes('CME') ||
    exchange.includes('COMEX') ||
    exchange.includes('NYMEX') ||
    exchange.includes('CBOT') ||
    exchange.includes('MCX')
  ) {
    if (exchange.includes('MCX') || rawOffset === 19800) {
      return {
        marketType: 'futures',
        sessionOffsetSeconds: 19800,
        label: 'MCX Commodity · Local Session (IST)',
      };
    }
    return {
      marketType: 'futures',
      sessionOffsetSeconds: 2 * 3600,
      label: 'Futures / Commodity · Rollover (22:00 UTC)',
    };
  }

  // 4. Equities & Indices (Exchange-local trading day)
  let inferredOffset = hasMetaOffset ? rawOffset : 0;
  if (!hasMetaOffset) {
    if (
      symbol.endsWith('.NS') ||
      symbol.endsWith('.BO') ||
      symbol.startsWith('^NSE') ||
      symbol.startsWith('^BSE') ||
      exchange.includes('NSE') ||
      exchange.includes('BSE') ||
      exchange.includes('INDIA')
    ) {
      inferredOffset = 19800;
    } else if (symbol.endsWith('.T') || exchange.includes('TOKYO')) {
      inferredOffset = 32400;
    } else if (symbol.endsWith('.HK') || exchange.includes('HK')) {
      inferredOffset = 28800;
    } else if (!symbol.includes('.')) {
      inferredOffset = -18000;
    }
  }

  const exLabel = meta.exchange || 'Exchange';
  return {
    marketType: 'equity',
    sessionOffsetSeconds: inferredOffset,
    label: `${exLabel} · Local Session (${formatOffsetLabel(inferredOffset)})`,
  };
}

function getSessionBreakKey(unixSec, interval, marketInfo) {
  const offset = marketInfo.sessionOffsetSeconds || 0;
  const localSec = unixSec + offset;

  if (isIntradayTimeframe(interval)) {
    return Math.floor(localSec / 86400);
  }

  const d = new Date(localSec * 1000);
  const tf = String(interval || '').toLowerCase();
  if (tf.endsWith('d')) {
    return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
  }
  return `${d.getUTCFullYear()}`;
}

function isInUtcSessionWindow(utcMin, startMinUtc, endMinUtc) {
  if (startMinUtc < endMinUtc) {
    return utcMin >= startMinUtc && utcMin < endMinUtc;
  }
  // Midnight-wrapping sessions such as Sydney (21:00 -> 06:00 UTC)
  return utcMin >= startMinUtc || utcMin < endMinUtc;
}

export function computeSessionOverlays({ bars, rawCandles, realTimeMap, interval, meta, settings }) {
  const cfg = { ...DEFAULT_SESSION_SETTINGS, ...(settings || {}) };
  if (!Array.isArray(bars) || bars.length === 0) {
    return { breaks: [], zones: [], totalBars: 0 };
  }

  const marketInfo = classifyAssetMarket(meta);
  const isIntraday = isIntradayTimeframe(interval);

  // 1. Compute Session-Wise Vertical Separators
  const breaks = [];
  if (cfg.showSessionBreaks !== false) {
    let prevKey = null;
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      const rt = realTimeMap?.get(bar.time) ?? bar.realTime ?? bar.time;
      const key = getSessionBreakKey(rt, interval, marketInfo);
      if (i > 0 && key !== prevKey) {
        breaks.push({
          idx: i,
          realTime: rt,
        });
      }
      prevKey = key;
    }
  }

  // 2. Compute Active World Session Zones (Intraday timeframes)
  const zones = [];
  const enabledDefs = GLOBAL_SESSION_DEFS.filter((def) => Boolean(cfg[def.settingKey]));

  if (isIntraday && enabledDefs.length > 0) {
    for (const def of enabledDefs) {
      let currentZone = null;

      for (let i = 0; i < bars.length; i++) {
        const bar = bars[i];
        const rt = realTimeMap?.get(bar.time) ?? bar.realTime ?? bar.time;
        const d = new Date(rt * 1000);
        const utcMin = d.getUTCHours() * 60 + d.getUTCMinutes();
        // Shift by startMinUtc so midnight-wrapping sessions (like Sydney 21:00-06:00) stay in one group
        const sessionDay = Math.floor((rt - def.startMinUtc * 60) / 86400);
        const inWindow = isInUtcSessionWindow(utcMin, def.startMinUtc, def.endMinUtc);

        const barHigh = Number.isFinite(bar.high) ? bar.high : bar.close;
        const barLow = Number.isFinite(bar.low) ? bar.low : bar.close;

        if (inWindow) {
          if (currentZone && currentZone.sessionDay === sessionDay && currentZone.endIdx === i - 1) {
            currentZone.endIdx = i;
            currentZone.high = Math.max(currentZone.high, barHigh);
            currentZone.low = Math.min(currentZone.low, barLow);
          } else {
            if (currentZone) zones.push(currentZone);
            currentZone = {
              id: def.id,
              label: def.label,
              color: def.color,
              lightTextColor: def.lightTextColor || def.color,
              sessionDay,
              startIdx: i,
              endIdx: i,
              high: barHigh,
              low: barLow,
              tier: 0,
            };
          }
        } else if (currentZone) {
          zones.push(currentZone);
          currentZone = null;
        }
      }

      if (currentZone) {
        zones.push(currentZone);
      }
    }
  }

  // 3. Highlight Extended Hours (Pre-Market / After-Market) when enabled
  if (isIntraday && (cfg.showPreMarket || cfg.showAfterMarket)) {
    const phaseByTime = new Map();
    if (Array.isArray(rawCandles)) {
      for (const c of rawCandles) {
        if (c && c.sessionPhase && c.sessionPhase !== 'regular') {
          phaseByTime.set(c.time, c.sessionPhase);
        }
      }
    }

    const extDefs = [];
    if (cfg.showPreMarket) {
      extDefs.push({
        phase: 'pre',
        id: 'pre_market',
        label: 'PRE-MARKET',
        color: '#fb923c',
        lightTextColor: '#c2410c',
      });
    }
    if (cfg.showAfterMarket) {
      extDefs.push({
        phase: 'post',
        id: 'after_market',
        label: 'AFTER-MARKET',
        color: '#60a5fa',
        lightTextColor: '#1d4ed8',
      });
    }

    for (const ext of extDefs) {
      let currentZone = null;
      for (let i = 0; i < bars.length; i++) {
        const bar = bars[i];
        const rt = realTimeMap?.get(bar.time) ?? bar.realTime ?? bar.time;
        const barPhase = bar.sessionPhase || phaseByTime.get(rt) || 'regular';
        const barHigh = Number.isFinite(bar.high) ? bar.high : bar.close;
        const barLow = Number.isFinite(bar.low) ? bar.low : bar.close;
        const sessionDay = getSessionBreakKey(rt, interval, marketInfo);

        if (barPhase === ext.phase) {
          if (currentZone && currentZone.sessionDay === sessionDay && currentZone.endIdx === i - 1) {
            currentZone.endIdx = i;
            currentZone.high = Math.max(currentZone.high, barHigh);
            currentZone.low = Math.min(currentZone.low, barLow);
          } else {
            if (currentZone) zones.push(currentZone);
            currentZone = {
              id: ext.id,
              label: ext.label,
              color: ext.color,
              lightTextColor: ext.lightTextColor,
              sessionDay,
              startIdx: i,
              endIdx: i,
              high: barHigh,
              low: barLow,
              tier: 0,
            };
          }
        } else if (currentZone) {
          zones.push(currentZone);
          currentZone = null;
        }
      }
      if (currentZone) {
        zones.push(currentZone);
      }
    }
  }

  // Assign non-overlapping vertical label tiers when two active zones overlap on bar indices
  if (zones.length > 0) {
    zones.sort((a, b) => a.startIdx - b.startIdx);
    const placed = [];
    for (const z of zones) {
      let tier = 0;
      while (
        placed.some(
          (p) => p.tier === tier && !(z.endIdx < p.startIdx || z.startIdx > p.endIdx)
        )
      ) {
        tier++;
      }
      z.tier = tier;
      placed.push(z);
    }
  }

  return { breaks, zones, totalBars: bars.length };
}

/**
 * IMPORTANT: LightweightCharts v4 `timeScale.logicalToCoordinate(t)` rejects non-integers (`t % 1 === 0`).
 * Always query integer logical indices and interpolate the half-bar boundary cleanly.
 */
function getBoundaryCoordinateX(timeScale, boundaryIdx, totalBars) {
  const spacing = Math.max(2, Number(timeScale.options?.()?.barSpacing) || 8);
  const xRight =
    boundaryIdx >= 0 && boundaryIdx <= totalBars
      ? timeScale.logicalToCoordinate(boundaryIdx)
      : null;
  const xLeft =
    boundaryIdx - 1 >= -1 && boundaryIdx - 1 < totalBars
      ? timeScale.logicalToCoordinate(boundaryIdx - 1)
      : null;

  if (xLeft !== null && xRight !== null && Number.isFinite(xLeft) && Number.isFinite(xRight)) {
    return (xLeft + xRight) / 2;
  }
  if (xRight !== null && Number.isFinite(xRight)) {
    return xRight - spacing / 2;
  }
  if (xLeft !== null && Number.isFinite(xLeft)) {
    return xLeft + spacing / 2;
  }
  return null;
}

export class SessionOverlayPrimitive {
  constructor() {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
    this._breaks = [];
    this._zones = [];
    this._totalBars = 0;
    this._settings = { ...DEFAULT_SESSION_SETTINGS };
    this._isDark = true;
  }

  attached({ chart, series, requestUpdate }) {
    this._chart = chart;
    this._series = series;
    this._requestUpdate = requestUpdate;
  }

  detached() {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
  }

  requestRedraw() {
    if (typeof this._requestUpdate === 'function') {
      this._requestUpdate();
    }
  }

  setData({
    breaks = [],
    zones = [],
    totalBars = 0,
    settings = DEFAULT_SESSION_SETTINGS,
    isDark = true,
  }) {
    this._breaks = Array.isArray(breaks) ? breaks : [];
    this._zones = Array.isArray(zones) ? zones : [];
    this._totalBars = Number(totalBars) || 0;
    this._settings = { ...DEFAULT_SESSION_SETTINGS, ...(settings || {}) };
    this._isDark = Boolean(isDark);
    this.requestRedraw();
  }

  updateAllViews() {
    // Re-evaluated cleanly in paneViews on each LightweightCharts draw frame
  }

  paneViews() {
    if (!this._chart || !this._series) return [];
    if (this._breaks.length === 0 && this._zones.length === 0) return [];

    const chart = this._chart;
    const series = this._series;
    const breaks = this._breaks;
    const zones = this._zones;
    const totalBars = this._totalBars;
    const cfg = this._settings;
    const isDark = this._isDark;

    return [
      {
        zOrder: () => 'bottom',
        renderer: () => ({
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const timeScale = chart.timeScale();
              const maxW = mediaSize?.width || 4000;
              const maxH = mediaSize?.height || 600;

              // 1. Draw Active World Session Zones
              const zoneAlpha = Math.max(0.04, Math.min(0.45, Number(cfg.zoneOpacity ?? 0.12)));
              const borderAlpha = Math.min(0.8, zoneAlpha * 2.5);
              const showLabels = cfg.showSessionLabels !== false;

              for (const z of zones) {
                const xLeft = getBoundaryCoordinateX(timeScale, z.startIdx, totalBars);
                const xRight = getBoundaryCoordinateX(timeScale, z.endIdx + 1, totalBars);
                if (xLeft === null && xRight === null) continue;

                const resolvedLeft = xLeft !== null ? xLeft : -10;
                const resolvedRight = xRight !== null ? xRight : maxW + 10;
                if (resolvedRight < -20 || resolvedLeft > maxW + 20) continue;

                const clampedLeft = Math.max(-2, resolvedLeft);
                const clampedRight = Math.min(maxW + 2, resolvedRight);
                const drawW = Math.max(2, clampedRight - clampedLeft);

                ctx.save();

                // Full-height subtle zone tint (works across Candlesticks, Renko, Area, P&F, etc.)
                const grad = ctx.createLinearGradient(0, 0, 0, maxH);
                grad.addColorStop(0, hexToRgba(z.color, zoneAlpha * 1.25));
                grad.addColorStop(0.55, hexToRgba(z.color, zoneAlpha * 0.85));
                grad.addColorStop(1, hexToRgba(z.color, zoneAlpha * 0.5));
                ctx.fillStyle = grad;
                ctx.fillRect(clampedLeft, 0, drawW, maxH);

                // Crisp left & right boundary hairlines
                ctx.strokeStyle = hexToRgba(z.color, borderAlpha);
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                if (resolvedLeft >= -2 && resolvedLeft <= maxW + 2) {
                  const sx = Math.round(resolvedLeft) + 0.5;
                  ctx.beginPath();
                  ctx.moveTo(sx, 0);
                  ctx.lineTo(sx, maxH);
                  ctx.stroke();
                }
                if (resolvedRight >= -2 && resolvedRight <= maxW + 2) {
                  const ex = Math.round(resolvedRight) + 0.5;
                  ctx.beginPath();
                  ctx.moveTo(ex, 0);
                  ctx.lineTo(ex, maxH);
                  ctx.stroke();
                }

                // Subtle High/Low price bounds of the session
                const yHigh = series.priceToCoordinate(z.high);
                const yLow = series.priceToCoordinate(z.low);
                if (yHigh !== null && yLow !== null && Math.abs(yLow - yHigh) > 4) {
                  ctx.strokeStyle = hexToRgba(z.color, Math.min(0.65, borderAlpha * 1.15));
                  ctx.lineWidth = 1;
                  ctx.setLineDash([4, 4]);
                  ctx.beginPath();
                  ctx.moveTo(clampedLeft, Math.round(yHigh) + 0.5);
                  ctx.lineTo(clampedRight, Math.round(yHigh) + 0.5);
                  ctx.moveTo(clampedLeft, Math.round(yLow) + 0.5);
                  ctx.lineTo(clampedRight, Math.round(yLow) + 0.5);
                  ctx.stroke();
                }

                // Clean top badge when wide enough
                if (showLabels && drawW >= 26) {
                  ctx.setLineDash([]);
                  ctx.font = '600 9.5px "Plus Jakarta Sans", system-ui, sans-serif';
                  const textW = ctx.measureText(z.label).width;
                  const pillW = textW + 10;
                  const pillH = 15;
                  const pillX = Math.max(4, Math.min(maxW - pillW - 4, clampedLeft + 4));
                  const pillY = 8 + (z.tier || 0) * 18;

                  if (pillX + pillW <= clampedRight + 10 && pillY + pillH < maxH - 20) {
                    ctx.fillStyle = isDark
                      ? 'rgba(15, 23, 42, 0.78)'
                      : 'rgba(255, 255, 255, 0.9)';
                    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 4);
                    ctx.fill();

                    ctx.strokeStyle = hexToRgba(z.color, 0.6);
                    ctx.lineWidth = 1;
                    ctx.stroke();

                    ctx.fillStyle = isDark ? z.color : (z.lightTextColor || z.color);
                    ctx.textBaseline = 'middle';
                    ctx.fillText(z.label, pillX + 5, pillY + pillH / 2 + 0.5);
                  }
                }

                ctx.restore();
              }

              // 2. Draw Subtle Session-Wise Vertical Separator Lines
              if (cfg.showSessionBreaks !== false && breaks.length > 0) {
                const lineOpacity = Math.max(0.06, Math.min(0.85, Number(cfg.breakLineOpacity ?? 0.34)));
                const lineRgb = isDark ? '203, 213, 225' : '51, 65, 85';
                const lineStyle = cfg.breakLineStyle || 'dashed';

                ctx.save();
                ctx.strokeStyle = `rgba(${lineRgb}, ${lineOpacity})`;
                ctx.lineWidth = 1;
                if (lineStyle === 'dotted') {
                  ctx.setLineDash([2, 3]);
                } else if (lineStyle === 'solid') {
                  ctx.setLineDash([]);
                } else {
                  ctx.setLineDash([4, 4]);
                }

                ctx.beginPath();
                let lastDrawnX = -999;
                for (const brk of breaks) {
                  const x = getBoundaryCoordinateX(timeScale, brk.idx, totalBars);
                  if (x === null || x < -4 || x > maxW + 4) continue;
                  if (x - lastDrawnX < 6) continue;
                  lastDrawnX = x;
                  const snappedX = Math.round(x) + 0.5;
                  ctx.moveTo(snappedX, 0);
                  ctx.lineTo(snappedX, maxH);
                }
                ctx.stroke();
                ctx.restore();
              }
            });
          },
        }),
      },
    ];
  }
}
