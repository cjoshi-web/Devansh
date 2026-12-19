/**
 * Indicator Registry, Glossy/Gradient Chart Overlays & Candlestick/Renko Style Renderer
 *
 * To add a new indicator:
 *   1. Create a new file in src/modules/indicators/<category>/ (renko, strategies, overlays, oscillators)
 *   2. Import it below and add it to AVAILABLE_INDICATORS
 */

import { renkoReversalLineIndicator } from './renko/renkoReversalLine.js';
import { renkoReversalIndicator } from './renko/renkoReversal.js';
import { renkoBreakoutIndicator } from './renko/renkoBreakout.js';
import { renkoSmcIndicator } from './renko/renkoSmc.js';
import { renkoShadowBrickIndicator } from './renko/renkoShadowBrick.js';
import { renkoZonesIndicator } from './renko/renkoZones.js';
import { renkoMtfPlannerIndicator } from './renko/renkoMtfPlanner.js';
import { keepItSimpleIndicator } from './strategies/keepItSimple.js';
import { supertrendIndicator } from './overlays/supertrend.js';
import { renkoSupertrendIndicator } from './renko/renkoSupertrend.js';
import { ema200ChannelIndicator } from './overlays/ema200Channel.js';
import { smartEmaIndicator } from './overlays/smartEma.js';
import { renkoEmaIndicator } from './renko/renkoEma.js';
import { redBarIndicator } from './strategies/redBar.js';
import { redBarBiasIndicator } from './strategies/redBarBias.js';
import { ema10SmartCloudIndicator } from './overlays/ema10SmartCloud.js';
import { ema9_15CloudIndicator } from './overlays/ema9_15Cloud.js';
import { eliteShikharIndicator } from './strategies/eliteShikhar.js';
import { keepItSimpleOldIndicator } from './strategies/keepItSimpleOld.js';
import { rsi50StepLineIndicator } from './overlays/rsi50StepLine.js';
import { smoothingSupertrendIndicator } from './overlays/smoothingSupertrend.js';
import { swingHighwayIndicator } from './strategies/swingHighway.js';
import { levelsIndicator } from './overlays/levels.js';
import { highLowIndicator } from './overlays/highLow.js';
import { cprIndicator } from './overlays/cpr.js';
import { vwapIndicator } from './overlays/vwap.js';
import { emaIndicator } from './overlays/ema.js';
import { anchoredVwapIndicator } from './overlays/anchoredVwap.js';
import { rsiIndicator } from './oscillators/rsi.js';
import { adxIndicator } from './oscillators/adx.js';
import { atrIndicator } from './oscillators/atr.js';
import { obvIndicator } from './oscillators/obv.js';
import { resolveRenderProfile } from '../appearance/index.js';
import { applyUniversalStyle, lineStyleToDash } from './shared/styleEngine.js';
import { renkoBrickTrailIndicator } from './renko/renkoBrickTrail.js';
import { renkoDonchianIndicator } from './renko/renkoDonchian.js';
import { renkoBoxBreakoutIndicator } from './renko/renkoBoxBreakout.js';

export const AVAILABLE_INDICATORS = [
  cprIndicator,
  vwapIndicator,
  emaIndicator,
  anchoredVwapIndicator,
  rsiIndicator,
  adxIndicator,
  atrIndicator,
  obvIndicator,
  highLowIndicator,
  levelsIndicator,
  eliteShikharIndicator,
  swingHighwayIndicator,
  rsi50StepLineIndicator,
  ema9_15CloudIndicator,
  ema10SmartCloudIndicator,
  redBarIndicator,
  redBarBiasIndicator,
  smartEmaIndicator,
  renkoEmaIndicator,
  ema200ChannelIndicator,
  renkoSupertrendIndicator,
  smoothingSupertrendIndicator,
  supertrendIndicator,
  renkoSmcIndicator,
  renkoBreakoutIndicator,
  renkoBrickTrailIndicator,
  renkoDonchianIndicator,
  renkoBoxBreakoutIndicator,
  renkoReversalIndicator,
  renkoReversalLineIndicator,
  renkoShadowBrickIndicator,
  renkoZonesIndicator,
  renkoMtfPlannerIndicator,
  keepItSimpleIndicator,
  keepItSimpleOldIndicator,
];

export function getIndicatorDefinition(id) {
  return AVAILABLE_INDICATORS.find((ind) => ind.id === id) || null;
}

function parseColorRgb(colorStr) {
  if (!colorStr || typeof colorStr !== 'string') return { r: 41, g: 98, b: 255, a: 1 };
  const trimmed = colorStr.trim();
  if (trimmed.startsWith('#')) {
    const clean = trimmed.slice(1);
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    if (Number.isFinite(num)) {
      return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255, a: 1 };
    }
  }
  const rgbMatch = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(trimmed);
  if (rgbMatch) {
    return {
      r: Number(rgbMatch[1]),
      g: Number(rgbMatch[2]),
      b: Number(rgbMatch[3]),
      a: rgbMatch[4] != null ? Number(rgbMatch[4]) : 1,
    };
  }
  return { r: 41, g: 98, b: 255, a: 1 };
}

function colorWithAlpha(colorStr, alpha) {
  const { r, g, b } = parseColorRgb(colorStr);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function shiftColorRgb(colorStr, delta, alpha = 1) {
  const { r, g, b } = parseColorRgb(colorStr);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgba(${clamp(r + delta)}, ${clamp(g + delta)}, ${clamp(b + delta)}, ${alpha})`;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (radius <= 0.5 || typeof ctx.roundRect !== 'function') {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.roundRect(x, y, w, h, radius);
}

function compactVolLabel(v) {
  const abs = Math.abs(v || 0);
  if (abs >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Math.round(v || 0));
}

function drawAutoChartHudPill(ctx, maxW, isDark, label, compactLabel, accentHex = '#38bdf8') {
  if (!Number.isFinite(maxW) || maxW < 180) return;
  const isCompact = maxW < 460;
  const text = isCompact && compactLabel ? compactLabel : label;
  ctx.save();
  ctx.font = `700 ${isCompact ? 9.5 : 10.5}px "Plus Jakarta Sans", sans-serif`;
  const textW = ctx.measureText(text).width;
  const dotPad = 14;
  const pillW = Math.ceil(textW + dotPad + 16);
  const pillH = isCompact ? 20 : 22;
  const px = Math.max(8, maxW - pillW - 10);
  const py = 10;

  // Frosted glass pill container
  drawRoundedRectPath(ctx, px, py, pillW, pillH, 999);
  const bgGrad = ctx.createLinearGradient(px, py, px + pillW, py + pillH);
  if (isDark) {
    bgGrad.addColorStop(0, 'rgba(13, 20, 38, 0.88)');
    bgGrad.addColorStop(1, 'rgba(8, 13, 26, 0.92)');
  } else {
    bgGrad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
    bgGrad.addColorStop(1, 'rgba(241, 245, 249, 0.92)');
  }
  ctx.fillStyle = bgGrad;
  ctx.fill();

  ctx.strokeStyle = colorWithAlpha(accentHex, isDark ? 0.52 : 0.45);
  ctx.lineWidth = 1;
  ctx.stroke();

  // Glowing live status dot
  const dotX = px + 10;
  const dotY = py + pillH / 2;
  ctx.save();
  if (isDark) {
    ctx.shadowColor = accentHex;
    ctx.shadowBlur = 7;
  }
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(dotX, dotY, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp pill label
  ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, dotX + 7, dotY + 0.5);
  ctx.restore();
}

const TPO_PALETTE = [
  '#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#fb7185',
  '#22d3ee', '#4ade80', '#c084fc', '#f59e0b', '#f472b6',
  '#60a5fa', '#2dd4bf', '#818cf8', '#facc15', '#f87171',
];

const HEATMAP_STOPS = {
  thermal: [
    [15, 23, 66],
    [29, 78, 216],
    [6, 182, 212],
    [245, 158, 11],
    [254, 240, 138],
  ],
  inferno: [
    [45, 12, 84],
    [153, 27, 84],
    [239, 68, 68],
    [249, 115, 22],
    [253, 224, 71],
  ],
  oceanic: [
    [15, 36, 68],
    [13, 148, 136],
    [6, 182, 212],
    [56, 189, 248],
    [224, 242, 254],
  ],
};

function interpolateStopsColor(stops, t, alpha) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const c0 = stops[idx];
  const c1 = stops[idx + 1];
  const r = Math.round(c0[0] + (c1[0] - c0[0]) * frac);
  const g = Math.round(c0[1] + (c1[1] - c0[1]) * frac);
  const b = Math.round(c0[2] + (c1[2] - c0[2]) * frac);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function resolveHeatmapCellFill(heat, bias, palette, isDark, cutoff) {
  const norm = Math.max(0, Math.min(1, (heat - cutoff * 0.6) / Math.max(0.18, 1 - cutoff * 0.6)));
  if (norm <= 0.02) return null;
  const alpha = isDark ? 0.14 + Math.pow(norm, 0.9) * 0.72 : 0.12 + Math.pow(norm, 0.9) * 0.56;
  if (palette === 'delta_flow') {
    const isBuy = bias >= 0;
    const stops = isBuy
      ? [[6, 78, 59], [16, 185, 129], [110, 231, 183]]
      : [[127, 29, 29], [239, 68, 68], [253, 164, 175]];
    return interpolateStopsColor(stops, norm, alpha);
  }
  const stops = HEATMAP_STOPS[palette] || HEATMAP_STOPS.thermal;
  return interpolateStopsColor(stops, norm, alpha);
}

function resolveDomHeatmapFill(heat, bias, palette, isDark, cutoff) {
  const norm = Math.max(0, Math.min(1, (heat - cutoff * 0.52) / Math.max(0.18, 1 - cutoff * 0.52)));
  if (norm <= 0.02) return null;
  const alpha = isDark ? 0.14 + Math.pow(norm, 0.88) * 0.72 : 0.12 + Math.pow(norm, 0.88) * 0.54;
  if (palette === 'thermal') {
    return interpolateStopsColor(HEATMAP_STOPS.thermal, norm, alpha);
  }
  const isBid = bias >= 0;
  if (palette === 'cyber_depth') {
    const stops = isBid
      ? [[8, 51, 68], [6, 182, 212], [165, 243, 252]]
      : [[74, 4, 78], [217, 70, 239], [245, 208, 254]];
    return interpolateStopsColor(stops, norm, alpha);
  }
  // Default 'bookmap_pro': Bid emerald-teal / Ask crimson-amber
  const stops = isBid
    ? [[6, 78, 59], [16, 185, 129], [110, 231, 183]]
    : [[127, 29, 29], [239, 68, 68], [251, 191, 36]];
  return interpolateStopsColor(stops, norm, alpha);
}

function drawDomForegroundOverlays(ctx, { visible, series, maxW, maxH, estSpacing, isDark, domMeta }) {
  const showBubbles = domMeta.showTradeBubbles !== false;
  const showLadder = domMeta.showDomLadder !== false;
  const rawDomW = Number(domMeta.domWidthPx) || 148;
  const domW = showLadder ? Math.min(rawDomW, Math.max(92, Math.round(maxW * 0.25))) : 0;
  const plotRight = showLadder ? Math.max(60, maxW - domW - 8) : maxW;

  // 1. Aggressive Trade Volume Bubbles
  if (showBubbles && estSpacing >= 3.5) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotRight, maxH);
    ctx.clip();

    const maxR = Math.max(4, Math.min(18, estSpacing * 0.72));
    for (let i = 0; i < visible.length; i++) {
      const { bar, x } = visible[i];
      const bub = bar.domBubble;
      if (!bub || bub.normSize < 0.28) continue;
      const yP = series.priceToCoordinate(bub.price);
      if (yP == null || yP < 8 || yP > maxH - 8) continue;

      const rad = Math.max(3, Math.min(maxR, 3 + bub.normSize * (maxR - 3)));
      const fillCol = bub.isBuy ? '#10b981' : '#ef4444';
      const rimCol = bub.isBuy ? '#6ee7b7' : '#fda4af';

      const bGrad = ctx.createRadialGradient(x - rad * 0.25, yP - rad * 0.25, rad * 0.1, x, yP, rad);
      bGrad.addColorStop(0, colorWithAlpha(rimCol, 0.78));
      bGrad.addColorStop(0.55, colorWithAlpha(fillCol, 0.56));
      bGrad.addColorStop(1, colorWithAlpha(fillCol, 0.22));

      ctx.beginPath();
      ctx.arc(x, yP, rad, 0, Math.PI * 2);
      ctx.fillStyle = bGrad;
      ctx.fill();
      ctx.strokeStyle = colorWithAlpha(rimCol, 0.9);
      ctx.lineWidth = rad >= 8 ? 1.3 : 1;
      ctx.stroke();

      if (rad >= 10 && estSpacing >= 14) {
        ctx.font = '700 8.5px "JetBrains Mono", monospace';
        ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(compactVolLabel(bub.vol), x, yP + 0.5);
      }
    }
    ctx.restore();
  }

  // 2. Live Right-Edge DOM Depth Ladder HUD
  const ladder = domMeta.domLadder;
  if (showLadder && ladder && Array.isArray(ladder.levels) && ladder.levels.length > 0 && maxW >= 240 && maxH >= 150) {
    const isNarrow = maxW < 540;
    const ladX = maxW - domW - 4;
    const ladY = isNarrow ? 50 : 8;
    const ladH = Math.max(80, maxH - ladY - 8);
    const headerH = 34;

    ctx.save();
    drawRoundedRectPath(ctx, ladX, ladY, domW, ladH, 8);
    ctx.fillStyle = isDark ? 'rgba(10, 15, 29, 0.88)' : 'rgba(248, 250, 252, 0.92)';
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    drawRoundedRectPath(ctx, ladX, ladY, domW, ladH, 8);
    ctx.clip();

    // Header + Bid/Ask Imbalance Bar
    ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(226, 232, 240, 0.85)';
    ctx.fillRect(ladX, ladY, domW, headerH);

    ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('DOM', ladX + 8, ladY + 11);

    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = isDark ? '#34d399' : '#059669';
    ctx.fillText(`${ladder.bidPct}%`, ladX + domW - 36, ladY + 11);
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.fillText('/', ladX + domW - 28, ladY + 11);
    ctx.fillStyle = isDark ? '#fb7185' : '#e11d48';
    ctx.fillText(`${ladder.askPct}%`, ladX + domW - 7, ladY + 11);

    // Imbalance progress bar
    const barX = ladX + 8;
    const barY = ladY + 22;
    const barW = domW - 16;
    const bidW = Math.max(2, Math.round((ladder.bidPct / 100) * barW));
    drawRoundedRectPath(ctx, barX, barY, barW, 5, 2.5);
    ctx.fillStyle = isDark ? 'rgba(239, 68, 68, 0.78)' : 'rgba(225, 29, 72, 0.72)';
    ctx.fill();
    drawRoundedRectPath(ctx, barX, barY, bidW, 5, 2.5);
    ctx.fillStyle = isDark ? 'rgba(16, 185, 129, 0.88)' : 'rgba(5, 150, 105, 0.84)';
    ctx.fill();

    // Level depth bars aligned vertically to exact price coordinates
    const barAreaTop = ladY + headerH + 2;
    const barAreaBot = ladY + ladH - 4;
    const innerW = domW - 10;
    const isCyber = domMeta.palette === 'cyber_depth';
    const bidCol = isCyber ? '#06b6d4' : '#10b981';
    const askCol = isCyber ? '#d946ef' : '#ef4444';

    let lastLabelY = -999;
    for (let i = 0; i < ladder.levels.length; i++) {
      const lv = ladder.levels[i];
      const yT = series.priceToCoordinate(lv.pHigh);
      const yB = series.priceToCoordinate(lv.pLow);
      if (yT == null || yB == null) continue;
      const top = Math.min(yT, yB);
      const h = Math.max(2, Math.abs(yB - yT) - 1);
      if (top + h < barAreaTop || top > barAreaBot) continue;

      const clampedTop = Math.max(barAreaTop, top);
      const clampedBot = Math.min(barAreaBot, top + h);
      const rowH = Math.max(1.5, clampedBot - clampedTop);
      const midY = (clampedTop + clampedBot) / 2;

      const isAsk = lv.side === 'ask';
      const norm = isAsk ? lv.askNorm : lv.bidNorm;
      const volVal = isAsk ? lv.askVol : lv.bidVol;
      if (norm <= 0.02 || volVal <= 0) continue;

      const depthW = Math.max(4, norm * innerW);
      const depthX = ladX + domW - 5 - depthW;
      const baseHex = isAsk ? askCol : bidCol;

      drawRoundedRectPath(ctx, depthX, clampedTop, depthW, rowH, Math.min(3, rowH / 2));
      ctx.fillStyle = colorWithAlpha(baseHex, 0.24 + norm * 0.56);
      ctx.fill();
      if (norm >= 0.72) {
        ctx.strokeStyle = colorWithAlpha(baseHex, 0.88);
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }

      if (rowH >= 1.5 && midY >= barAreaTop + 6 && midY <= barAreaBot - 6 && Math.abs(midY - lastLabelY) >= 15) {
        ctx.font = `${norm >= 0.68 ? '700' : '600'} ${isNarrow ? 8 : 8.5}px "JetBrains Mono", monospace`;
        ctx.fillStyle = isDark ? 'rgba(241, 245, 249, 0.94)' : 'rgba(15, 23, 42, 0.92)';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(compactVolLabel(volVal), ladX + domW - 7, midY + 0.5);
        lastLabelY = midY;
      }
    }

    // LTP / Best Spread hairline across DOM panel
    const yLtp = series.priceToCoordinate(ladder.lastClose);
    if (yLtp != null && yLtp >= barAreaTop && yLtp <= barAreaBot) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(ladX + 4, yLtp);
      ctx.lineTo(ladX + domW - 4, yLtp);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
    ctx.restore();
  }
}

/**
 * Lightweight Charts v4 Series Primitive for rendering 14+ stylized Candle/Brick
 * finishes + Point & Figure, Kagi, Volume Candle, Volume Footprint, Session VP, and TPO.
 */
export class CandleStylePrimitive {
  constructor() {
    this._chart = null;
    this._series = null;
    this._bars = [];
    this._barColors = null;
    this._options = {
      candleStyle: 'neon',
      isRenko: true,
      isPointAndFigure: false,
      isHollowCandles: false,
      isVolumeCandle: false,
      isVolumeFootprint: false,
      isExochart: false,
      isSessionVolProfile: false,
      isTPO: false,
      isHeatmap: false,
      isDomHeatmap: false,
      isKagi: false,
      isAutoChart: false,
      chartMeta: null,
      upColor: '#06b6d4',
      downColor: '#ea580c',
      hollowUp: false,
      showWicks: true,
      showBorders: true,
    };
  }

  attached({ chart, series }) {
    this._chart = chart;
    this._series = series;
  }

  detached() {
    this._chart = null;
    this._series = null;
  }

  setData(bars = [], options = {}, barColors = null) {
    this._bars = Array.isArray(bars) ? bars : [];
    this._options = { ...this._options, ...(options || {}) };
    this._barColors = barColors instanceof Map ? barColors : null;
  }

  paneViews() {
    if (!this._chart || !this._series || this._bars.length === 0) return [];
    const {
      candleStyle,
      isPointAndFigure,
      isVolumeCandle,
      isVolumeFootprint,
      isExochart,
      isSessionVolProfile,
      isTPO,
      isHeatmap,
      isDomHeatmap,
      isKagi,
      autoZoom,
    } = this._options;
    const isSpecial =
      isPointAndFigure ||
      isVolumeCandle ||
      isVolumeFootprint ||
      isExochart ||
      isSessionVolProfile ||
      isTPO ||
      isHeatmap ||
      isDomHeatmap ||
      isKagi ||
      Boolean(autoZoom?.enabled);
    if (!isSpecial && (!candleStyle || candleStyle === 'classic')) {
      return [];
    }

    const chart = this._chart;
    const series = this._series;
    const bars = this._bars;
    const opts = this._options;
    const barColors = this._barColors;

    return [
      {
        zOrder: () => 'normal',
        renderer: () => ({
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const timeScale = chart.timeScale();
              const maxW = mediaSize?.width || 4000;
              const maxH = mediaSize?.height || 800;
              const visible = [];

              for (let i = 0; i < bars.length; i++) {
                const b = bars[i];
                const x = timeScale.timeToCoordinate(b.time);
                if (x == null || x < -240 || x > maxW + 240) continue;
                visible.push({ bar: b, x, idx: i });
              }

              if (visible.length === 0) return;

              let estSpacing = 8;
              const optSpacing = timeScale.options?.()?.barSpacing;
              if (visible.length >= 2) {
                let sum = 0;
                let cnt = 0;
                for (let i = 1; i < Math.min(visible.length, 60); i++) {
                  if (visible[i].idx !== visible[i - 1].idx + 1) continue;
                  const d = Math.abs(visible[i].x - visible[i - 1].x);
                  if (d > 0.2 && d < 1200) {
                    sum += d;
                    cnt++;
                  }
                }
                if (cnt === 0) {
                  for (let i = 1; i < Math.min(visible.length, 60); i++) {
                    const d = Math.abs(visible[i].x - visible[i - 1].x);
                    if (d > 0.2 && d < 1200) {
                      sum += d;
                      cnt++;
                    }
                  }
                }
                if (cnt > 0) estSpacing = sum / cnt;
                else if (Number.isFinite(optSpacing) && optSpacing > 0.5) estSpacing = optSpacing;
              } else if (Number.isFinite(optSpacing) && optSpacing > 0.5) {
                estSpacing = optSpacing;
              }

              const style = opts.candleStyle;
              const widthRatio = opts.isRenko ? 0.86 : 0.78;
              const barW = Math.max(1.5, Math.min(260, estSpacing * widthRatio));
              const halfW = barW / 2;

              const isHdCrisp = style === 'hd_crisp';
              const isGlossy = style === 'glossy';
              const isGradient = style === 'gradient';
              const isNeon = style === 'neon';
              const isHolo = style === 'holographic';
              const isBevel = style === 'bevel_3d';
              const isPill = style === 'glass_pill';
              const isMetal = style === 'brushed_metal';
              const isBrutal = style === 'sketch_brutal';
              const isOutlineGlow = style === 'outline_glow';
              const isAuroraPrism = style === 'aurora_prism';
              const isCrystal = style === 'obsidian_crystal';
              const isCyberScan = style === 'cyber_scan';
              const isVelvet = style === 'velvet_matte';
              const isDualCore = style === 'dual_core';

              let radius = Math.min(4, barW * 0.22);
              if (isHdCrisp) radius = Math.min(1.6, barW * 0.14);
              else if (isGradient || isMetal || isCyberScan) radius = Math.min(2.5, barW * 0.16);
              else if (isBevel || isBrutal || isCrystal) radius = 1.4;
              else if (isPill || isVelvet) radius = Math.min(halfW, 7);

              const showWicks = Boolean(opts.showWicks) && !opts.isRenko;
              const showBorders =
                isHdCrisp ||
                isGlossy ||
                isNeon ||
                isHolo ||
                isPill ||
                isMetal ||
                isBrutal ||
                isOutlineGlow ||
                isAuroraPrism ||
                isCrystal ||
                isCyberScan ||
                isVelvet ||
                isDualCore ||
                (opts.isRenko ? Boolean(opts.hollowUp) : Boolean(opts.showBorders));

              ctx.save();

              // 0. Point & Figure (X / O stacked columns)
              if (opts.isPointAndFigure) {
                const glyphW = Math.max(4, Math.min(120, estSpacing * 0.76));
                const halfG = glyphW / 2;
                const isGlowPnF = isNeon || isOutlineGlow || isAuroraPrism || isHolo || isDualCore;

                for (let i = 0; i < visible.length; i++) {
                  const { bar, x } = visible[i];
                  const isX = (bar.pfDir ?? (bar.close >= bar.open ? 1 : -1)) >= 0;
                  const overrideCol = barColors ? barColors.get(bar.time) : null;
                  const baseCol = overrideCol || (isX ? opts.upColor : opts.downColor);
                  const stepP = Math.max(0.0001, Number(bar.pfBoxSize) || Math.abs(bar.high - bar.low) || 1);
                  const pLow = Math.min(bar.low, bar.high);
                  const pHigh = Math.max(bar.low, bar.high);
                  const boxCount = Math.max(1, Math.min(120, Math.round((pHigh - pLow) / stepP)));

                  const yLowPx = series.priceToCoordinate(pLow);
                  const yHighPx = series.priceToCoordinate(pHigh);
                  if (yLowPx == null || yHighPx == null) continue;

                  const totalPx = Math.abs(yLowPx - yHighPx);
                  const boxPxH = Math.max(4, totalPx / boxCount);
                  const size = Math.max(3.5, Math.min(glyphW, boxPxH * 0.82));
                  const r = size * 0.42;

                  ctx.save();
                  ctx.strokeStyle = isGlowPnF ? shiftColorRgb(baseCol, 45, 0.98) : baseCol;
                  ctx.lineWidth = Math.max(1.3, Math.min(2.6, size * 0.19));
                  ctx.lineCap = 'round';
                  if (isGlowPnF) {
                    ctx.shadowColor = colorWithAlpha(baseCol, 0.72);
                    ctx.shadowBlur = 8;
                  }

                  for (let bIdx = 0; bIdx < boxCount; bIdx++) {
                    const midPrice = pLow + (bIdx + 0.5) * stepP;
                    const cy = series.priceToCoordinate(midPrice);
                    if (cy == null) continue;

                    if (isX) {
                      ctx.beginPath();
                      ctx.moveTo(x - r, cy - r);
                      ctx.lineTo(x + r, cy + r);
                      ctx.moveTo(x + r, cy - r);
                      ctx.lineTo(x - r, cy + r);
                      ctx.stroke();
                    } else {
                      ctx.beginPath();
                      ctx.arc(x, cy, r, 0, Math.PI * 2);
                      if (isGlossy || isPill) {
                        ctx.fillStyle = colorWithAlpha(baseCol, 0.16);
                        ctx.fill();
                      }
                      ctx.stroke();
                    }
                  }
                  ctx.restore();
                }

                ctx.restore();
                return;
              }

              // 0B. Kagi Chart (Thick Yang bullish & Thin Yin bearish step lines)
              if (opts.isKagi) {
                const isGlowKagi = isNeon || isOutlineGlow || isAuroraPrism || isHolo || isDualCore;
                ctx.save();
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';

                for (let i = 0; i < visible.length; i++) {
                  const { bar, x, idx } = visible[i];
                  const yOpen = series.priceToCoordinate(bar.open);
                  const yClose = series.priceToCoordinate(bar.close);
                  if (yOpen == null || yClose == null) continue;

                  const overrideCol = barColors ? barColors.get(bar.time) : null;
                  const col = overrideCol || (bar.isYang ? opts.upColor : opts.downColor);

                  ctx.save();
                  ctx.strokeStyle = isGlowKagi ? shiftColorRgb(col, 40, 0.98) : col;
                  ctx.lineWidth = bar.isYang ? 3.2 : 1.5;
                  if (isGlowKagi) {
                    ctx.shadowColor = colorWithAlpha(col, 0.65);
                    ctx.shadowBlur = bar.isYang ? 9 : 4;
                  }

                  // Horizontal inflection connector from previous column's X to current X at bar.open
                  if (idx > 0) {
                    const prevBar = bars[idx - 1];
                    const prevX = timeScale.timeToCoordinate(prevBar.time);
                    if (prevX != null) {
                      ctx.beginPath();
                      ctx.moveTo(prevX, yOpen);
                      ctx.lineTo(x, yOpen);
                      ctx.stroke();
                    }
                  }

                  // Vertical swing stroke from bar.open to bar.close
                  ctx.beginPath();
                  ctx.moveTo(x, yOpen);
                  ctx.lineTo(x, yClose);
                  ctx.stroke();
                  ctx.restore();
                }

                ctx.restore();
                ctx.restore();
                return;
              }

              const isDark = opts.isDarkTheme !== false;
              const autoZoom = opts.autoZoom || null;
              const exoTrigger = Math.max(8, Number(autoZoom?.exochartBarSpacing ?? autoZoom?.footprintBarSpacing) || 16);
              const fpTrigger = Math.max(8, Number(autoZoom?.footprintBarSpacing) || 16);
              const svpTrigger = Math.max(4, Number(autoZoom?.svpBarSpacing) || 16);
              const hmTrigger = Math.max(4, Number(autoZoom?.heatmapBarSpacing) || 20);
              const renkoTrigger = Math.max(0.4, Number(autoZoom?.renkoBarSpacing) || 2);

              const autoShowExochart = Boolean(
                autoZoom?.enabled &&
                  (autoZoom.enableExochartZoomIn !== false || autoZoom.enableFootprintZoomIn !== false) &&
                  estSpacing >= exoTrigger &&
                  visible.some((v) => Array.isArray(v.bar?.exoRows) && v.bar.exoRows.length > 0)
              );
              const autoShowFootprint = Boolean(
                !autoShowExochart &&
                  autoZoom?.enabled &&
                  autoZoom.enableFootprintZoomIn !== false &&
                  estSpacing >= fpTrigger &&
                  visible.some((v) => Array.isArray(v.bar?.fpRows) && v.bar.fpRows.length > 0)
              );
              const autoShowRenko = Boolean(
                autoZoom?.enabled &&
                  !autoShowExochart &&
                  !autoShowFootprint &&
                  autoZoom.enableRenkoZoomOut !== false &&
                  estSpacing <= renkoTrigger &&
                  Array.isArray(opts.chartMeta?.renkoBars) &&
                  opts.chartMeta.renkoBars.length > 0
              );
              const autoShowSvp = Boolean(
                autoZoom?.enabled &&
                  !autoShowExochart &&
                  !autoShowFootprint &&
                  !autoShowRenko &&
                  autoZoom.enableSvpZoomOut !== false &&
                  estSpacing <= svpTrigger &&
                  Array.isArray(opts.chartMeta?.svpSessions) &&
                  opts.chartMeta.svpSessions.length > 0
              );
              const autoShowHeatmap = Boolean(
                autoZoom?.enabled &&
                  !autoShowExochart &&
                  !autoShowFootprint &&
                  !autoShowRenko &&
                  autoZoom.enableHeatmapZoomOut !== false &&
                  estSpacing <= hmTrigger &&
                  visible.some((v) => Array.isArray(v.bar?.hmCells) && v.bar.hmCells.length > 0)
              );

              // 0B-LOD. Deep Zoom-Out Macro Renko Chart
              if (autoShowRenko) {
                const allBricks = opts.chartMeta.renkoBars;
                const firstVisible = visible[0];
                const lastVisible = visible[visible.length - 1];
                const minT = firstVisible.bar.realTime ?? firstVisible.bar.time;
                const maxT = lastVisible.bar.realTime ?? lastVisible.bar.time;

                const visBricks = [];
                for (let bIdx = 0; bIdx < allBricks.length; bIdx++) {
                  const br = allBricks[bIdx];
                  const bt = br.realTime ?? br.time;
                  if (bt >= minT && bt <= maxT) visBricks.push(br);
                }
                const drawBricks =
                  visBricks.length >= 2 ? visBricks : allBricks.slice(-Math.min(allBricks.length, 160));

                if (drawBricks.length > 0) {
                  const xLeft = Math.max(6, firstVisible.x);
                  const xRight = Math.min(maxW - 6, lastVisible.x);
                  const spanPx = Math.max(60, xRight - xLeft);
                  const slotW = spanPx / drawBricks.length;
                  const brickW = Math.max(2, Math.min(24, slotW * 0.88));
                  const brickRad = Math.min(2.5, brickW * 0.22);

                  ctx.save();
                  for (let bIdx = 0; bIdx < drawBricks.length; bIdx++) {
                    const br = drawBricks[bIdx];
                    const bx = xLeft + (bIdx + 0.5) * slotW;
                    const yO = series.priceToCoordinate(br.open);
                    const yC = series.priceToCoordinate(br.close);
                    if (yO == null || yC == null) continue;

                    const top = Math.min(yO, yC);
                    const bh = Math.max(3.5, Math.abs(yC - yO));
                    const isBrickUp = br.isUp !== undefined ? Boolean(br.isUp) : br.close >= br.open;
                    const rx = bx - brickW / 2;

                    const bGrad = ctx.createLinearGradient(rx, top, rx, top + bh);
                    if (isBrickUp) {
                      bGrad.addColorStop(0, isDark ? '#00f5b8' : '#10b981');
                      bGrad.addColorStop(1, isDark ? '#059669' : '#047857');
                    } else {
                      bGrad.addColorStop(0, isDark ? '#ff3366' : '#f43f5e');
                      bGrad.addColorStop(1, isDark ? '#be123c' : '#e11d48');
                    }

                    drawRoundedRectPath(ctx, rx, top, brickW, bh, brickRad);
                    ctx.fillStyle = bGrad;
                    ctx.fill();
                    if (bh >= 5 && brickW >= 3) {
                      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
                      ctx.fillRect(rx + 0.5, top + 0.5, Math.max(1, brickW - 1), Math.max(1.5, bh * 0.28));
                    }
                    if (brickW >= 2.5) {
                      ctx.strokeStyle = isBrickUp
                        ? (isDark ? 'rgba(52, 211, 153, 0.55)' : 'rgba(5, 150, 105, 0.45)')
                        : (isDark ? 'rgba(251, 113, 133, 0.55)' : 'rgba(225, 29, 72, 0.45)');
                      ctx.lineWidth = 0.8;
                      ctx.stroke();
                    }
                  }

                  const boxSz = Number(opts.chartMeta.renkoBoxSize);
                  const renkoTag = Number.isFinite(boxSz) && boxSz > 0
                    ? `AUTO · RENKO · ${boxSz >= 100 ? Math.round(boxSz) : boxSz.toFixed(2)}`
                    : 'AUTO · RENKO';
                  drawAutoChartHudPill(ctx, maxW, isDark, renkoTag, 'RENKO', '#00f5b8');
                  ctx.restore();
                  ctx.restore();
                  return;
                }
              }

              // 0B-EXO. Exochart (Institutional Cluster Footprint, VAH/VAL 70%, Golden VPOC, Imbalances & CVD Stats Table)
              const renderExochart = Boolean(opts.isExochart || autoShowExochart);
              if (renderExochart) {
                const exoMeta = opts.chartMeta || {};
                const showPoc = exoMeta.showPoc !== false;
                const showValueArea = exoMeta.showValueArea !== false;
                const showStatsTable = exoMeta.showStatsTable !== false;
                const colorTheme = exoMeta.colorTheme || 'exochart_pro';
                const displayMode = exoMeta.displayMode || 'bid_ask';

                let exoAskCol = isDark ? '#00f5d4' : '#0d9488';
                let exoBidCol = isDark ? '#ff2a6d' : '#e11d48';
                let pocCol = isDark ? '#fbbf24' : '#d97706';
                let vaLineCol = isDark ? 'rgba(56, 189, 248, 0.88)' : 'rgba(2, 132, 199, 0.82)';
                let vaBgCol = isDark ? 'rgba(56, 189, 248, 0.09)' : 'rgba(2, 132, 199, 0.07)';

                if (colorTheme === 'matrix') {
                  exoAskCol = isDark ? '#10b981' : '#059669';
                  exoBidCol = isDark ? '#ef4444' : '#dc2626';
                  pocCol = isDark ? '#f59e0b' : '#d97706';
                  vaLineCol = isDark ? 'rgba(16, 185, 129, 0.85)' : 'rgba(5, 150, 105, 0.80)';
                  vaBgCol = isDark ? 'rgba(16, 185, 129, 0.08)' : 'rgba(5, 150, 105, 0.06)';
                } else if (colorTheme === 'icefire') {
                  exoAskCol = isDark ? '#38bdf8' : '#0284c7';
                  exoBidCol = isDark ? '#f97316' : '#ea580c';
                  pocCol = isDark ? '#facc15' : '#ca8a04';
                  vaLineCol = isDark ? 'rgba(249, 115, 22, 0.85)' : 'rgba(234, 88, 12, 0.80)';
                  vaBgCol = isDark ? 'rgba(249, 115, 22, 0.08)' : 'rgba(234, 88, 12, 0.06)';
                }

                const exoW = Math.max(4, Math.min(300, estSpacing * 0.92));
                const spineW = Math.max(2.5, Math.min(8, exoW * 0.10));
                const sideMaxW = Math.max(2, (exoW - spineW) / 2 - 2);

                ctx.save();
                for (let i = 0; i < visible.length; i++) {
                  const { bar, x } = visible[i];
                  const rows = bar.exoRows;
                  const yOpen = series.priceToCoordinate(bar.open);
                  const yClose = series.priceToCoordinate(bar.close);
                  const yHigh = series.priceToCoordinate(bar.high);
                  const yLow = series.priceToCoordinate(bar.low);
                  if (yOpen == null || yClose == null || yHigh == null || yLow == null) continue;

                  const isCandleUp = bar.close >= bar.open;
                  const candleCol = isCandleUp ? exoAskCol : exoBidCol;
                  const topBarY = Math.min(yHigh, yLow);
                  const botBarY = Math.max(yHigh, yLow);
                  const cardH = Math.max(4, botBarY - topBarY);

                  // Modern frosted obsidian glass card background for each cluster bar
                  if (exoW >= 11) {
                    const cardR = Math.min(4.5, exoW * 0.14);
                    drawRoundedRectPath(ctx, x - exoW / 2, topBarY, exoW, cardH, cardR);
                    if (isDark) {
                      const cGrad = ctx.createLinearGradient(x, topBarY, x, topBarY + cardH);
                      cGrad.addColorStop(0, 'rgba(16, 24, 43, 0.88)');
                      cGrad.addColorStop(1, 'rgba(9, 13, 24, 0.84)');
                      ctx.fillStyle = cGrad;
                    } else {
                      ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
                    }
                    ctx.fill();
                    ctx.strokeStyle = colorWithAlpha(candleCol, isDark ? 0.34 : 0.36);
                    ctx.lineWidth = 0.9;
                    ctx.stroke();
                  }

                  // Value Area bracket background (VAH to VAL 70%)
                  if (showValueArea && bar.exoVahPrice != null && bar.exoValPrice != null) {
                    const yVah = series.priceToCoordinate(bar.exoVahPrice);
                    const yVal = series.priceToCoordinate(bar.exoValPrice);
                    if (yVah != null && yVal != null) {
                      const vaTop = Math.min(yVah, yVal);
                      const vaBot = Math.max(yVah, yVal);
                      const vaH = Math.max(2, vaBot - vaTop);

                      ctx.fillStyle = vaBgCol;
                      ctx.fillRect(x - exoW / 2, vaTop, exoW, vaH);

                      // VAH & VAL boundary lines
                      ctx.strokeStyle = vaLineCol;
                      ctx.lineWidth = 1.2;
                      ctx.setLineDash([3, 2]);
                      ctx.beginPath();
                      ctx.moveTo(x - exoW / 2, vaTop);
                      ctx.lineTo(x + exoW / 2, vaTop);
                      ctx.moveTo(x - exoW / 2, vaBot);
                      ctx.lineTo(x + exoW / 2, vaBot);
                      ctx.stroke();
                      ctx.setLineDash([]);

                      if (exoW >= 85) {
                        ctx.font = '700 8px "JetBrains Mono", monospace';
                        ctx.fillStyle = vaLineCol;
                        ctx.textAlign = 'left';
                        ctx.textBaseline = 'bottom';
                        ctx.fillText('VAH', x - exoW / 2 + 3, vaTop - 1);
                        ctx.textBaseline = 'top';
                        ctx.fillText('VAL', x - exoW / 2 + 3, vaBot + 1);
                      }
                    }
                  }

                  // Center hairline wick + candle direction spine
                  ctx.fillStyle = colorWithAlpha(candleCol, 0.70);
                  ctx.fillRect(x - 0.75, yHigh, 1.5, Math.max(1, yLow - yHigh));
                  const sTop = Math.min(yOpen, yClose);
                  const sBot = Math.max(yOpen, yClose);
                  ctx.fillStyle = colorWithAlpha(candleCol, 0.95);
                  ctx.fillRect(x - spineW / 2, sTop, spineW, Math.max(2, sBot - sTop));

                  // Cluster Rows (Bid / Ask profile bars, POC golden box, and numeric labels)
                  if (Array.isArray(rows) && rows.length > 0) {
                    const maxRowVol = Math.max(1, bar.exoMaxVol || 1);
                    const totalPxH = Math.max(8, Math.abs(yLow - yHigh));
                    const rowPxH = totalPxH / rows.length;
                    const showText = estSpacing >= 30 && rowPxH >= 11;
                    const exoFontPx = Math.max(
                      9.5,
                      Math.min(13, Math.floor(Math.min(rowPxH * 0.72, exoW * 0.16)))
                    );

                    for (let r = 0; r < rows.length; r++) {
                      const row = rows[r];
                      const yRowTop = series.priceToCoordinate(row.priceHigh);
                      const yRowBot = series.priceToCoordinate(row.priceLow);
                      if (yRowTop == null || yRowBot == null) continue;

                      const ry = Math.min(yRowTop, yRowBot) + 0.5;
                      const rh = Math.max(1.5, Math.abs(yRowBot - yRowTop) - 1);
                      const isPoc = showPoc && (r === bar.exoPocIdx || Math.abs(row.priceMid - bar.exoPocPrice) < 1e-6);

                      if (displayMode === 'delta') {
                        const dRatio = Math.min(1, Math.abs(row.delta) / maxRowVol);
                        const w = Math.max(2, dRatio * (exoW * 0.88));
                        const dCol = row.delta >= 0 ? exoAskCol : exoBidCol;
                        const dAlpha =
                          row.isImbalanceBuy || row.isImbalanceSell
                            ? isDark ? 0.82 : 0.40
                            : isDark ? 0.45 : 0.22;
                        ctx.fillStyle = colorWithAlpha(dCol, dAlpha);
                        ctx.fillRect(x - w / 2, ry, w, rh);
                      } else {
                        const bidFrac = Math.min(1, row.bidVol / maxRowVol);
                        const askFrac = Math.min(1, row.askVol / maxRowVol);
                        const bidW = Math.max(1.5, bidFrac * sideMaxW);
                        const askW = Math.max(1.5, askFrac * sideMaxW);

                        // Sellers / Bid volume bar on left
                        ctx.fillStyle = colorWithAlpha(
                          exoBidCol,
                          row.isImbalanceSell
                            ? isDark ? 0.85 : 0.45
                            : isDark ? 0.28 + bidFrac * 0.32 : 0.16 + bidFrac * 0.22
                        );
                        ctx.fillRect(x - spineW / 2 - bidW - 1, ry, bidW, rh);

                        // Buyers / Ask volume bar on right
                        ctx.fillStyle = colorWithAlpha(
                          exoAskCol,
                          row.isImbalanceBuy
                            ? isDark ? 0.85 : 0.45
                            : isDark ? 0.28 + askFrac * 0.32 : 0.16 + askFrac * 0.22
                        );
                        ctx.fillRect(x + spineW / 2 + 1, ry, askW, rh);
                      }

                      // VPOC (Volume Point of Control) Highlight
                      if (isPoc && exoW >= 8) {
                        ctx.fillStyle = colorWithAlpha(pocCol, 0.20);
                        ctx.fillRect(x - exoW / 2 + 0.5, ry - 0.5, exoW - 1, rh + 1);
                        ctx.strokeStyle = pocCol;
                        ctx.lineWidth = 1.35;
                        ctx.strokeRect(x - exoW / 2 + 0.5, ry - 0.5, exoW - 1, rh + 1);

                        // Horizontal golden ray through center of POC
                        ctx.strokeStyle = colorWithAlpha(pocCol, 0.85);
                        ctx.lineWidth = 1;
                        ctx.beginPath();
                        ctx.moveTo(x - exoW / 2, ry + rh / 2);
                        ctx.lineTo(x + exoW / 2, ry + rh / 2);
                        ctx.stroke();
                      }

                      // Exact Monospaced Numbers
                      if (showText) {
                        ctx.font = `${row.isImbalanceBuy || row.isImbalanceSell ? 700 : 600} ${exoFontPx}px "JetBrains Mono", monospace`;
                        ctx.textBaseline = 'middle';
                        const normTxtCol = isDark
                          ? 'rgba(241, 245, 249, 0.94)'
                          : 'rgba(15, 23, 42, 0.92)';
                        const sellImbCol = isDark ? '#fda4af' : '#b91c1c';
                        const buyImbCol = isDark ? '#6ee7b7' : '#047857';

                        if (displayMode === 'delta') {
                          ctx.textAlign = 'center';
                          ctx.fillStyle = normTxtCol;
                          ctx.fillText(compactVolLabel(row.delta), x, ry + rh / 2);
                        } else {
                          ctx.textAlign = 'right';
                          ctx.fillStyle = row.isImbalanceSell ? sellImbCol : normTxtCol;
                          ctx.fillText(compactVolLabel(row.bidVol), x - spineW / 2 - 3, ry + rh / 2);

                          ctx.textAlign = 'left';
                          ctx.fillStyle = row.isImbalanceBuy ? buyImbCol : normTxtCol;
                          ctx.fillText(compactVolLabel(row.askVol), x + spineW / 2 + 3, ry + rh / 2);
                        }
                      }
                    }
                  }

                  // Multi-Row Institutional Exocharts Statistics Footer
                  if (showStatsTable && estSpacing >= 34 && Number.isFinite(bar.exoDelta)) {
                    const dy = Math.min(maxH - 65, botBarY + 8);
                    const isDeltaPos = bar.exoDelta >= 0;
                    const deltaCol = isDeltaPos
                      ? isDark ? '#4ade80' : '#15803d'
                      : isDark ? '#f87171' : '#dc2626';
                    const deltaBg = isDeltaPos
                      ? isDark ? 'rgba(34, 197, 94, 0.16)' : 'rgba(22, 163, 74, 0.12)'
                      : isDark ? 'rgba(239, 68, 68, 0.16)' : 'rgba(220, 38, 38, 0.12)';

                    const isCvdPos = (bar.exoCvd || 0) >= 0;
                    const cvdCol = isCvdPos
                      ? isDark ? '#38bdf8' : '#0284c7'
                      : isDark ? '#fb923c' : '#c2410c';

                    const maxAllowedW = Math.max(50, estSpacing - 4);
                    const boxW = Math.min(180, Math.max(60, Math.min(exoW + 18, maxAllowedW)));
                    const boxH = 58;
                    const boxX = x - boxW / 2;
                    const boxY = dy;

                    const fontSize = boxW >= 120 ? 10.5 : boxW >= 80 ? 9.5 : 8.5;

                    const totalV = bar.volume || (bar.exoTotalAsk || 0) + (bar.exoTotalBid || 0);
                    const vStr = compactVolLabel(totalV);
                    const dSign = bar.exoDelta > 0 ? '+' : '';
                    const dStr = `${dSign}${compactVolLabel(bar.exoDelta)}`;
                    const cvdSign = (bar.exoCvd || 0) > 0 ? '+' : '';
                    const cvdStr = `${cvdSign}${compactVolLabel(bar.exoCvd || 0)}`;
                    const minStr = compactVolLabel(bar.exoMinDelta || 0);
                    const maxStr = `+${compactVolLabel(bar.exoMaxDelta || 0)}`;

                    const volLabel = boxW >= 120 ? `Vol: ${vStr}` : boxW >= 75 ? `V ${vStr}` : vStr;
                    const deltaLabel = boxW >= 120 ? `Delta: ${dStr}` : boxW >= 75 ? `Δ ${dStr}` : dStr;
                    const cvdLabel = boxW >= 120 ? `CVD: ${cvdStr}` : boxW >= 75 ? `CVD ${cvdStr}` : cvdStr;
                    const minMaxLabel = boxW >= 120 ? `M/M: ${minStr} / ${maxStr}` : `${minStr}/${maxStr}`;

                    if (boxY + boxH <= maxH + 10) {
                      // Main card container
                      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 5);
                      ctx.fillStyle = isDark
                        ? 'rgba(10, 15, 29, 0.96)'
                        : 'rgba(255, 255, 255, 0.98)';
                      ctx.fill();
                      ctx.strokeStyle = isDark
                        ? 'rgba(56, 189, 248, 0.32)'
                        : 'rgba(100, 116, 139, 0.38)';
                      ctx.lineWidth = 1;
                      ctx.stroke();

                      // Horizontal dividing lines for 4 rows
                      const rowH = (boxH - 4) / 4;
                      ctx.strokeStyle = isDark
                        ? 'rgba(148, 163, 184, 0.16)'
                        : 'rgba(100, 116, 139, 0.18)';
                      for (let rIdx = 1; rIdx < 4; rIdx++) {
                        ctx.beginPath();
                        ctx.moveTo(boxX + 3, boxY + 2 + rIdx * rowH);
                        ctx.lineTo(boxX + boxW - 3, boxY + 2 + rIdx * rowH);
                        ctx.stroke();
                      }

                      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
                      ctx.textBaseline = 'middle';
                      ctx.textAlign = 'center';

                      // Row 1: Volume
                      ctx.fillStyle = isDark ? '#e2e8f0' : '#334155';
                      ctx.fillText(volLabel, boxX + boxW / 2, boxY + 2 + rowH * 0.5);

                      // Row 2: Delta pill background + text
                      drawRoundedRectPath(ctx, boxX + 3, boxY + 2 + rowH + 1, boxW - 6, rowH - 2, 2.5);
                      ctx.fillStyle = deltaBg;
                      ctx.fill();

                      ctx.font = `800 ${fontSize}px "JetBrains Mono", monospace`;
                      ctx.fillStyle = deltaCol;
                      ctx.fillText(deltaLabel, boxX + boxW / 2, boxY + 2 + rowH * 1.5);

                      // Row 3: CVD
                      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
                      ctx.fillStyle = cvdCol;
                      ctx.fillText(cvdLabel, boxX + boxW / 2, boxY + 2 + rowH * 2.5);

                      // Row 4: Min / Max
                      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
                      ctx.fillText(minMaxLabel, boxX + boxW / 2, boxY + 2 + rowH * 3.5);
                    }
                  }
                }

                if (opts.isAutoChart && autoZoom?.enabled) {
                  drawAutoChartHudPill(ctx, maxW, isDark, 'AUTO · EXOCHART', 'EXOCHART', exoAskCol);
                }
                ctx.restore();
                ctx.restore();
                return;
              }

              const renderFootprint = Boolean(opts.isVolumeFootprint || autoShowFootprint);
              const renderSvp = Boolean(opts.isSessionVolProfile || autoShowSvp);
              const renderHeatmap = Boolean(opts.isHeatmap || autoShowHeatmap);

              // 0C. Institutional Volume Footprint (Bid / Ask cluster bars + Imbalance + POC + Delta pill)
              if (renderFootprint) {
                const fpMeta = opts.chartMeta || {};
                const showPoc = fpMeta.showPoc !== false;
                const showDelta = fpMeta.showDelta !== false;
                const displayMode = fpMeta.displayMode || 'bid_ask';
                const colorTheme = fpMeta.colorTheme || 'bid_ask_classic';
                const fpBidCol =
                  colorTheme === 'chart_theme'
                    ? opts.downColor
                    : isDark
                      ? '#ef4444'
                      : '#dc2626';
                const fpAskCol =
                  colorTheme === 'chart_theme'
                    ? opts.upColor
                    : isDark
                      ? '#10b981'
                      : '#059669';

                const fpW = Math.max(4, Math.min(280, estSpacing * 0.90));
                const spineW = Math.max(2.5, Math.min(7, fpW * 0.10));
                const sideMaxW = Math.max(2, (fpW - spineW) / 2 - 2);

                ctx.save();
                for (let i = 0; i < visible.length; i++) {
                  const { bar, x } = visible[i];
                  const rows = bar.fpRows;
                  const yOpen = series.priceToCoordinate(bar.open);
                  const yClose = series.priceToCoordinate(bar.close);
                  const yHigh = series.priceToCoordinate(bar.high);
                  const yLow = series.priceToCoordinate(bar.low);
                  if (yOpen == null || yClose == null || yHigh == null || yLow == null) continue;

                  const isCandleUp = bar.close >= bar.open;
                  const candleCol = isCandleUp ? fpAskCol : fpBidCol;
                  const topBarY = Math.min(yHigh, yLow);
                  const botBarY = Math.max(yHigh, yLow);

                  if (fpW >= 22) {
                    ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.78)' : 'rgba(248, 250, 252, 0.94)';
                    ctx.fillRect(x - fpW / 2, topBarY, fpW, Math.max(4, botBarY - topBarY));
                    ctx.strokeStyle = isDark
                      ? 'rgba(148, 163, 184, 0.28)'
                      : 'rgba(100, 116, 139, 0.36)';
                    ctx.lineWidth = 0.85;
                    ctx.strokeRect(x - fpW / 2, topBarY, fpW, Math.max(4, botBarY - topBarY));
                  }

                  // Wick hairline + Center candle direction spine
                  ctx.fillStyle = colorWithAlpha(candleCol, 0.68);
                  ctx.fillRect(x - 0.7, yHigh, 1.4, Math.max(1, yLow - yHigh));
                  const sTop = Math.min(yOpen, yClose);
                  const sBot = Math.max(yOpen, yClose);
                  ctx.fillStyle = colorWithAlpha(candleCol, 0.92);
                  ctx.fillRect(x - spineW / 2, sTop, spineW, Math.max(2, sBot - sTop));

                  if (Array.isArray(rows) && rows.length > 0) {
                    const maxRowVol = Math.max(1, bar.fpMaxVol || 1);
                    const totalPxH = Math.max(8, Math.abs(yLow - yHigh));
                    const rowPxH = totalPxH / rows.length;
                    const showText = estSpacing >= 30 && rowPxH >= 11;
                    const fpFontPx = Math.max(
                      9.5,
                      Math.min(13, Math.floor(Math.min(rowPxH * 0.72, fpW * 0.16)))
                    );

                    for (let r = 0; r < rows.length; r++) {
                      const row = rows[r];
                      const yRowTop = series.priceToCoordinate(row.priceHigh);
                      const yRowBot = series.priceToCoordinate(row.priceLow);
                      if (yRowTop == null || yRowBot == null) continue;

                      const ry = Math.min(yRowTop, yRowBot) + 0.5;
                      const rh = Math.max(1.5, Math.abs(yRowBot - yRowTop) - 1);
                      const isPoc = showPoc && Math.abs(row.priceMid - bar.fpPocPrice) < 1e-6;

                      if (displayMode === 'delta') {
                        const dRatio = Math.min(1, Math.abs(row.delta) / maxRowVol);
                        const w = Math.max(2, dRatio * (fpW * 0.88));
                        const dCol = row.delta >= 0 ? fpAskCol : fpBidCol;
                        const dAlpha =
                          row.isImbalanceBuy || row.isImbalanceSell
                            ? isDark
                              ? 0.78
                              : 0.36
                            : isDark
                              ? 0.42
                              : 0.20;
                        ctx.fillStyle = colorWithAlpha(dCol, dAlpha);
                        ctx.fillRect(x - w / 2, ry, w, rh);
                      } else if (displayMode === 'total') {
                        const tRatio = Math.min(1, row.totalVol / maxRowVol);
                        const w = Math.max(2, tRatio * (fpW * 0.88));
                        ctx.fillStyle = colorWithAlpha(candleCol, isDark ? 0.48 : 0.24);
                        ctx.fillRect(x - w / 2, ry, w, rh);
                      } else {
                        const bidFrac = Math.min(1, row.bidVol / maxRowVol);
                        const askFrac = Math.min(1, row.askVol / maxRowVol);
                        const bidW = Math.max(1.5, bidFrac * sideMaxW);
                        const askW = Math.max(1.5, askFrac * sideMaxW);

                        ctx.fillStyle = colorWithAlpha(
                          fpBidCol,
                          row.isImbalanceSell
                            ? isDark
                              ? 0.76
                              : 0.34
                            : isDark
                              ? 0.24 + bidFrac * 0.30
                              : 0.14 + bidFrac * 0.20
                        );
                        ctx.fillRect(x - spineW / 2 - bidW - 1, ry, bidW, rh);

                        ctx.fillStyle = colorWithAlpha(
                          fpAskCol,
                          row.isImbalanceBuy
                            ? isDark
                              ? 0.76
                              : 0.34
                            : isDark
                              ? 0.24 + askFrac * 0.30
                              : 0.14 + askFrac * 0.20
                        );
                        ctx.fillRect(x + spineW / 2 + 1, ry, askW, rh);
                      }

                      if (isPoc && fpW >= 8) {
                        ctx.fillStyle = colorWithAlpha(isDark ? '#f59e0b' : '#d97706', 0.15);
                        ctx.fillRect(x - fpW / 2 + 0.5, ry - 0.5, fpW - 1, rh + 1);
                        ctx.strokeStyle = isDark ? '#f59e0b' : '#d97706';
                        ctx.lineWidth = 1.25;
                        ctx.strokeRect(x - fpW / 2 + 0.5, ry - 0.5, fpW - 1, rh + 1);
                      }

                      if (showText) {
                        ctx.font = `${row.isImbalanceBuy || row.isImbalanceSell ? 700 : 600} ${fpFontPx}px "JetBrains Mono", monospace`;
                        ctx.textBaseline = 'middle';
                        const normTxtCol = isDark
                          ? 'rgba(241, 245, 249, 0.94)'
                          : 'rgba(15, 23, 42, 0.92)';
                        const sellImbCol = isDark ? '#fda4af' : '#b91c1c';
                        const buyImbCol = isDark ? '#6ee7b7' : '#047857';

                        if (displayMode === 'delta' || displayMode === 'total') {
                          ctx.textAlign = 'center';
                          ctx.fillStyle = normTxtCol;
                          const lblVal = displayMode === 'delta' ? row.delta : row.totalVol;
                          ctx.fillText(compactVolLabel(lblVal), x, ry + rh / 2);
                        } else {
                          ctx.textAlign = 'right';
                          ctx.fillStyle = row.isImbalanceSell ? sellImbCol : normTxtCol;
                          ctx.fillText(compactVolLabel(row.bidVol), x - spineW / 2 - 3, ry + rh / 2);

                          ctx.textAlign = 'left';
                          ctx.fillStyle = row.isImbalanceBuy ? buyImbCol : normTxtCol;
                          ctx.fillText(compactVolLabel(row.askVol), x + spineW / 2 + 3, ry + rh / 2);
                        }
                      }
                    }
                  }

                  if (showDelta && estSpacing >= 34 && Number.isFinite(bar.fpDelta)) {
                    const dy = Math.min(maxH - 45, botBarY + 8);
                    const isDeltaPos = bar.fpDelta >= 0;
                    const deltaCol = isDeltaPos
                      ? isDark ? '#4ade80' : '#15803d'
                      : isDark ? '#f87171' : '#dc2626';
                    const deltaBg = isDeltaPos
                      ? isDark ? 'rgba(34, 197, 94, 0.16)' : 'rgba(22, 163, 74, 0.12)'
                      : isDark ? 'rgba(239, 68, 68, 0.16)' : 'rgba(220, 38, 38, 0.12)';

                    const sign = bar.fpDelta > 0 ? '+' : '';
                    const dTxt = `${sign}${compactVolLabel(bar.fpDelta)}`;
                    const totBidStr = compactVolLabel(bar.fpTotalBid || 0);
                    const totAskStr = compactVolLabel(bar.fpTotalAsk || 0);

                    // Clamp box width so adjacent candle boxes NEVER collide or overlap on zoom
                    const maxAllowedW = Math.max(50, estSpacing - 4);
                    const boxW = Math.min(170, Math.max(58, Math.min(fpW + 16, maxAllowedW)));
                    const boxH = 40;
                    const boxX = x - boxW / 2;
                    const boxY = dy;

                    const fontSize = boxW >= 120 ? 11.5 : boxW >= 80 ? 10.5 : 9.5;

                    const sellTxt = boxW >= 125 ? `Sellers: ${totBidStr}` : boxW >= 80 ? `Sell ${totBidStr}` : totBidStr;
                    const buyTxt = boxW >= 125 ? `Buyers: ${totAskStr}` : boxW >= 80 ? `Buy ${totAskStr}` : totAskStr;
                    const deltaTxt = boxW >= 125 ? `Net Delta: ${dTxt}` : boxW >= 80 ? `Delta ${dTxt}` : dTxt;

                    if (boxY + boxH <= maxH + 10) {
                      // Main card container
                      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 5);
                      ctx.fillStyle = isDark
                        ? 'rgba(11, 16, 27, 0.94)'
                        : 'rgba(255, 255, 255, 0.97)';
                      ctx.fill();
                      ctx.strokeStyle = isDark
                        ? 'rgba(148, 163, 184, 0.32)'
                        : 'rgba(100, 116, 139, 0.36)';
                      ctx.lineWidth = 1;
                      ctx.stroke();

                      // Vertical divider between Sellers (Bid) and Buyers (Ask) in Row 1
                      ctx.strokeStyle = isDark
                        ? 'rgba(148, 163, 184, 0.20)'
                        : 'rgba(100, 116, 139, 0.22)';
                      ctx.beginPath();
                      ctx.moveTo(boxX + boxW / 2, boxY + 3);
                      ctx.lineTo(boxX + boxW / 2, boxY + 21);
                      ctx.stroke();

                      // Horizontal divider above Net Delta
                      ctx.beginPath();
                      ctx.moveTo(boxX + 4, boxY + 22);
                      ctx.lineTo(boxX + boxW - 4, boxY + 22);
                      ctx.stroke();

                      // Row 1: Left = Sellers (under Bid), Right = Buyers (under Ask)
                      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
                      ctx.textBaseline = 'middle';
                      ctx.textAlign = 'center';

                      ctx.fillStyle = isDark ? '#f87171' : '#dc2626';
                      ctx.fillText(sellTxt, boxX + boxW * 0.25, boxY + 11.5);

                      ctx.fillStyle = isDark ? '#4ade80' : '#15803d';
                      ctx.fillText(buyTxt, boxX + boxW * 0.75, boxY + 11.5);

                      // Row 2: Net Delta colored green/red based on positive or negative value
                      drawRoundedRectPath(ctx, boxX + 4, boxY + 24, boxW - 8, 13, 3);
                      ctx.fillStyle = deltaBg;
                      ctx.fill();

                      ctx.font = `800 ${fontSize}px "JetBrains Mono", monospace`;
                      ctx.fillStyle = deltaCol;
                      ctx.textAlign = 'center';
                      ctx.textBaseline = 'middle';
                      ctx.fillText(deltaTxt, boxX + boxW / 2, boxY + 30.5);
                    }
                  }
                }

                ctx.restore();
                ctx.restore();
                return;
              }

              // 0C-2. Liquidity & Orderflow Heatmap (Standalone OR Auto Zoom-Out Backdrop)
              if (renderHeatmap) {
                const hmMeta = opts.chartMeta || {};
                const palette = hmMeta.heatmapPalette ?? hmMeta.palette ?? 'thermal';
                const cutoff = Number.isFinite(hmMeta.heatmapThreshold)
                  ? hmMeta.heatmapThreshold
                  : Number.isFinite(hmMeta.threshold)
                    ? hmMeta.threshold
                    : 0.14;
                const hmShowCandles = opts.isHeatmap ? hmMeta.showCandles !== false : true;
                const hmShowWalls = hmMeta.heatmapShowWalls ?? (hmMeta.showWalls !== false);
                const hmShowColorScale = hmMeta.heatmapShowColorScale ?? (hmMeta.showColorScale !== false);
                const cellW = Math.max(2, estSpacing * 1.04);
                const cellHalfW = cellW / 2;

                ctx.save();
                if (renderSvp && !opts.isHeatmap) {
                  ctx.globalAlpha = 0.78;
                }
                for (let i = 0; i < visible.length; i++) {
                  const { bar, x } = visible[i];
                  const cells = bar.hmCells;
                  if (!Array.isArray(cells) || cells.length === 0) continue;
                  const cellX = x - cellHalfW;
                  for (let cIdx = 0; cIdx < cells.length; cIdx++) {
                    const cell = cells[cIdx];
                    const fill = resolveHeatmapCellFill(cell.heat, cell.bias, palette, isDark, cutoff);
                    if (!fill) continue;
                    const yT = series.priceToCoordinate(cell.pHigh);
                    const yB = series.priceToCoordinate(cell.pLow);
                    if (yT == null || yB == null) continue;
                    const top = Math.min(yT, yB);
                    const ch = Math.max(1.5, Math.abs(yB - yT) + 0.6);
                    if (top > maxH || top + ch < 0) continue;
                    ctx.fillStyle = fill;
                    ctx.fillRect(cellX, top, cellW, ch);
                  }
                }

                // Resting Liquidity Walls (horizontal levels with highest density)
                if (hmShowWalls && Array.isArray(hmMeta.heatmapWalls)) {
                  const walls = hmMeta.heatmapWalls;
                  const wallCol =
                    palette === 'inferno'
                      ? isDark ? '#fde047' : '#d97706'
                      : palette === 'oceanic'
                        ? isDark ? '#7dd3fc' : '#0284c7'
                        : isDark ? '#fcd34d' : '#b45309';
                  for (let w = 0; w < walls.length; w++) {
                    const wall = walls[w];
                    const yW = series.priceToCoordinate(wall.price);
                    if (yW == null || yW < 10 || yW > maxH - 10) continue;
                    ctx.save();
                    ctx.strokeStyle = colorWithAlpha(wallCol, 0.36 + wall.strength * 0.34);
                    ctx.lineWidth = wall.strength >= 0.8 ? 1.4 : 1;
                    ctx.setLineDash([5, 4]);
                    ctx.beginPath();
                    ctx.moveTo(0, yW);
                    ctx.lineTo(maxW, yW);
                    ctx.stroke();
                    ctx.restore();
                  }
                }

                // Compact Color Intensity Legend Bar (Bottom-Left, non-intrusive)
                if (hmShowColorScale && maxW >= 240 && maxH >= 140) {
                  const barX = 12;
                  const barW = 8;
                  const barH = 72;
                  const barY = maxH - barH - 14;
                  const stops =
                    palette === 'delta_flow'
                      ? [[16, 185, 129], [245, 158, 11], [239, 68, 68]]
                      : HEATMAP_STOPS[palette] || HEATMAP_STOPS.thermal;
                  const scaleGrad = ctx.createLinearGradient(0, barY + barH, 0, barY);
                  for (let sIdx = 0; sIdx < stops.length; sIdx++) {
                    const st = stops[sIdx];
                    scaleGrad.addColorStop(sIdx / (stops.length - 1), `rgb(${st[0]}, ${st[1]}, ${st[2]})`);
                  }
                  ctx.save();
                  drawRoundedRectPath(ctx, barX - 4, barY - 14, 38, barH + 26, 6);
                  ctx.fillStyle = isDark ? 'rgba(11, 16, 27, 0.78)' : 'rgba(255, 255, 255, 0.86)';
                  ctx.fill();
                  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(15, 23, 42, 0.16)';
                  ctx.lineWidth = 1;
                  ctx.stroke();

                  drawRoundedRectPath(ctx, barX, barY, barW, barH, 3);
                  ctx.fillStyle = scaleGrad;
                  ctx.fill();

                  ctx.font = '700 8px "JetBrains Mono", monospace';
                  ctx.fillStyle = isDark ? 'rgba(226, 232, 240, 0.9)' : 'rgba(15, 23, 42, 0.85)';
                  ctx.textAlign = 'left';
                  ctx.textBaseline = 'middle';
                  ctx.fillText('HI', barX + barW + 4, barY + 4);
                  ctx.fillText('LO', barX + barW + 4, barY + barH - 3);
                  ctx.restore();
                }

                // Pure Heatmap close trajectory line when candlesticks are disabled (standalone Heatmap only)
                if (!hmShowCandles) {
                  ctx.save();
                  ctx.lineJoin = 'round';
                  ctx.lineCap = 'round';
                  ctx.strokeStyle = isDark ? 'rgba(15, 23, 42, 0.7)' : 'rgba(255, 255, 255, 0.85)';
                  ctx.lineWidth = 4;
                  ctx.beginPath();
                  let started = false;
                  for (let i = 0; i < visible.length; i++) {
                    const yC = series.priceToCoordinate(visible[i].bar.close);
                    if (yC == null) continue;
                    if (!started) {
                      ctx.moveTo(visible[i].x, yC);
                      started = true;
                    } else {
                      ctx.lineTo(visible[i].x, yC);
                    }
                  }
                  ctx.stroke();

                  ctx.strokeStyle = isDark ? '#f8fafc' : '#0f172a';
                  ctx.lineWidth = 1.85;
                  ctx.stroke();
                  ctx.restore();
                  ctx.restore();
                  ctx.restore();
                  return;
                }

                ctx.restore();
                ctx.globalAlpha = 0.94;
              }

              // 0C-3. DOM Heatmap Chart (Resting Bid/Ask Liquidity Heatmap + Walls; Foreground Bubbles & DOM Ladder drawn after candles)
              if (opts.isDomHeatmap) {
                const domMeta = opts.chartMeta || {};
                const palette = domMeta.palette || 'bookmap_pro';
                const cutoff = Number.isFinite(domMeta.threshold) ? domMeta.threshold : 0.1;
                const domShowCandles = domMeta.showCandles !== false;
                const domShowWalls = domMeta.showWalls !== false;
                const showLadder = domMeta.showDomLadder !== false;
                const rawDomW = Number(domMeta.domWidthPx) || 148;
                const domW = showLadder ? Math.min(rawDomW, Math.max(92, Math.round(maxW * 0.25))) : 0;
                const plotRight = showLadder ? Math.max(60, maxW - domW - 8) : maxW;
                const cellW = Math.max(2, estSpacing * 1.04);
                const cellHalfW = cellW / 2;

                ctx.save();
                ctx.beginPath();
                ctx.rect(0, 0, plotRight, maxH);
                ctx.clip();

                for (let i = 0; i < visible.length; i++) {
                  const { bar, x } = visible[i];
                  const cells = bar.domCells;
                  if (!Array.isArray(cells) || cells.length === 0) continue;
                  const cellX = x - cellHalfW;
                  for (let cIdx = 0; cIdx < cells.length; cIdx++) {
                    const cell = cells[cIdx];
                    const fill = resolveDomHeatmapFill(cell.heat, cell.bias, palette, isDark, cutoff);
                    if (!fill) continue;
                    const yT = series.priceToCoordinate(cell.pHigh);
                    const yB = series.priceToCoordinate(cell.pLow);
                    if (yT == null || yB == null) continue;
                    const top = Math.min(yT, yB);
                    const ch = Math.max(1.5, Math.abs(yB - yT) + 0.6);
                    if (top > maxH || top + ch < 0) continue;
                    ctx.fillStyle = fill;
                    ctx.fillRect(cellX, top, cellW, ch);
                  }
                }

                // Horizontal Resting Bid / Ask Walls extending up to the DOM Ladder
                if (domShowWalls && Array.isArray(domMeta.domWalls)) {
                  for (let w = 0; w < domMeta.domWalls.length; w++) {
                    const wall = domMeta.domWalls[w];
                    const yW = series.priceToCoordinate(wall.price);
                    if (yW == null || yW < 12 || yW > maxH - 12) continue;
                    const wCol = wall.side === 'bid'
                      ? (palette === 'cyber_depth' ? '#22d3ee' : '#34d399')
                      : (palette === 'cyber_depth' ? '#e879f9' : '#fb7185');
                    ctx.save();
                    ctx.strokeStyle = colorWithAlpha(wCol, 0.42 + wall.strength * 0.36);
                    ctx.lineWidth = wall.strength >= 0.8 ? 1.4 : 1;
                    ctx.setLineDash([6, 4]);
                    ctx.beginPath();
                    ctx.moveTo(0, yW);
                    ctx.lineTo(plotRight, yW);
                    ctx.stroke();
                    ctx.setLineDash([]);

                    // Compact Bid/Ask Wall Volume Tag near DOM boundary
                    const tagTxt = `${wall.side === 'bid' ? 'B' : 'A'} ${compactVolLabel(wall.vol)}`;
                    ctx.font = '700 8.5px "JetBrains Mono", monospace';
                    const tw = Math.ceil(ctx.measureText(tagTxt).width) + 10;
                    const tx = Math.max(6, plotRight - tw - 4);
                    drawRoundedRectPath(ctx, tx, yW - 8, tw, 15, 4);
                    ctx.fillStyle = isDark ? 'rgba(11, 16, 27, 0.86)' : 'rgba(255, 255, 255, 0.9)';
                    ctx.fill();
                    ctx.strokeStyle = colorWithAlpha(wCol, 0.65);
                    ctx.lineWidth = 0.85;
                    ctx.stroke();
                    ctx.fillStyle = wCol;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(tagTxt, tx + tw / 2, yW);
                    ctx.restore();
                  }
                }

                // Pure Close Trace Line if candlesticks are toggled off
                if (!domShowCandles) {
                  ctx.save();
                  ctx.lineJoin = 'round';
                  ctx.lineCap = 'round';
                  ctx.strokeStyle = isDark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.88)';
                  ctx.lineWidth = 4;
                  ctx.beginPath();
                  let started = false;
                  for (let i = 0; i < visible.length; i++) {
                    const yC = series.priceToCoordinate(visible[i].bar.close);
                    if (yC == null) continue;
                    if (!started) {
                      ctx.moveTo(visible[i].x, yC);
                      started = true;
                    } else {
                      ctx.lineTo(visible[i].x, yC);
                    }
                  }
                  ctx.stroke();
                  ctx.strokeStyle = isDark ? '#f8fafc' : '#0f172a';
                  ctx.lineWidth = 1.85;
                  ctx.stroke();
                  ctx.restore();

                  ctx.restore();
                  drawDomForegroundOverlays(ctx, { visible, series, maxW, maxH, estSpacing, isDark, domMeta });
                  ctx.restore();
                  return;
                }

                ctx.restore();
                ctx.globalAlpha = 0.94;
              }

              // 0D. Clean High-Contrast Session Volume Profile
              if (renderSvp && Array.isArray(opts.chartMeta?.svpSessions)) {
                const svpMeta = opts.chartMeta;
                const sessions = svpMeta.svpSessions;
                const widthFrac = Math.max(
                  0.22,
                  Math.min(0.75, (Number(svpMeta.profileWidthPct) || 44) / 100)
                );
                const showPoc = svpMeta.svpShowPoc ?? svpMeta.showPoc !== false;
                const showVA = svpMeta.showValueArea !== false;
                const splitUD = svpMeta.splitUpDown !== false;

                // Soft, translucent Volume Profile palette so candlesticks on top stay sharp & clear
                const vpUpCol = isDark ? '#2dd4bf' : '#0d9488';
                const vpDnCol = isDark ? '#fb7185' : '#e11d48';
                const vpSingleCol = isDark ? '#38bdf8' : '#2563eb';
                const vpVaFill = isDark ? 'rgba(56, 189, 248, 0.035)' : 'rgba(2, 132, 199, 0.035)';
                const vpVaLine = isDark ? 'rgba(56, 189, 248, 0.42)' : 'rgba(2, 132, 199, 0.48)';
                const vpPocCol = isDark ? '#fbbf24' : '#d97706';
                const vpDivCol = isDark ? 'rgba(148, 163, 184, 0.20)' : 'rgba(100, 116, 139, 0.24)';

                ctx.save();
                for (let s = 0; s < sessions.length; s++) {
                  const sess = sessions[s];
                  const x1 = timeScale.timeToCoordinate(sess.startTime);
                  const x2 = timeScale.timeToCoordinate(sess.endTime);
                  if (x1 == null && x2 == null) continue;
                  const sx = x1 != null ? x1 - estSpacing * 0.45 : -20;
                  const ex = x2 != null ? x2 + estSpacing * 0.45 : maxW + 20;
                  if (ex < -30 || sx > maxW + 30) continue;

                  const sessW = Math.max(24, ex - sx);
                  const profMaxW = Math.min(sessW * 0.78, Math.max(24, sessW * widthFrac));

                  // Subtle session backdrop & boundary divider
                  if (sessW >= 24) {
                    ctx.fillStyle = isDark
                      ? 'rgba(15, 23, 42, 0.08)'
                      : 'rgba(15, 23, 42, 0.015)';
                    ctx.fillRect(sx, 0, sessW, maxH);
                  }
                  if (sx > 2 && sx < maxW - 2) {
                    ctx.save();
                    ctx.strokeStyle = vpDivCol;
                    ctx.lineWidth = 1;
                    ctx.setLineDash([3, 3]);
                    ctx.beginPath();
                    ctx.moveTo(sx, 0);
                    ctx.lineTo(sx, maxH);
                    ctx.stroke();
                    ctx.restore();
                  }

                  // Value Area (VAH / VAL) shading & crisp dashed boundaries
                  if (showVA) {
                    const yVah = series.priceToCoordinate(sess.vahPrice);
                    const yVal = series.priceToCoordinate(sess.valPrice);
                    if (yVah != null && yVal != null) {
                      const vaTop = Math.min(yVah, yVal);
                      const vaH = Math.max(2, Math.abs(yVal - yVah));
                      ctx.fillStyle = vpVaFill;
                      ctx.fillRect(sx, vaTop, sessW, vaH);
                      ctx.save();
                      ctx.setLineDash([4, 3]);
                      ctx.strokeStyle = vpVaLine;
                      ctx.lineWidth = 1;
                      ctx.beginPath();
                      ctx.moveTo(sx, yVah);
                      ctx.lineTo(ex, yVah);
                      ctx.moveTo(sx, yVal);
                      ctx.lineTo(ex, yVal);
                      ctx.stroke();
                      ctx.restore();

                      if (sessW >= 95 && ex > 40 && sx < maxW - 40) {
                        const lblX = Math.min(maxW - 34, Math.max(6, ex - 28));
                        ctx.font = '700 8.5px "JetBrains Mono", monospace';
                        ctx.fillStyle = isDark ? 'rgba(125, 211, 252, 0.85)' : 'rgba(3, 105, 161, 0.85)';
                        ctx.textAlign = 'left';
                        ctx.textBaseline = 'bottom';
                        ctx.fillText('VAH', lblX, yVah - 2);
                        ctx.textBaseline = 'top';
                        ctx.fillText('VAL', lblX, yVal + 2);
                      }
                    }
                  }

                  // Soft Translucent Horizontal Volume Profile Histogram Rows
                  for (let r = 0; r < sess.rows.length; r++) {
                    const row = sess.rows[r];
                    if (row.totalVol <= 0) continue;
                    const yT = series.priceToCoordinate(row.priceHigh);
                    const yB = series.priceToCoordinate(row.priceLow);
                    if (yT == null || yB == null) continue;

                    const rawH = Math.abs(yB - yT);
                    const gap = rawH >= 3.5 ? 1 : 0.5;
                    const ry = Math.min(yT, yB) + gap / 2;
                    const rh = Math.max(1.5, rawH - gap);
                    const ratio = row.totalVol / Math.max(1, sess.maxRowVol);
                    const barLen = Math.max(3, ratio * profMaxW);
                    const inVA = sess.vaIndices?.has(r);
                    const isPocRow = r === sess.pocIdx;
                    const alpha = isPocRow
                      ? isDark
                        ? 0.34
                        : 0.28
                      : inVA
                        ? isDark
                          ? 0.21
                          : 0.16
                        : isDark
                          ? 0.09
                          : 0.07;

                    if (splitUD) {
                      const upRatio = row.upVol / Math.max(0.0001, row.totalVol);
                      const upLen = barLen * upRatio;
                      const dnLen = barLen - upLen;
                      ctx.fillStyle = colorWithAlpha(vpUpCol, alpha);
                      ctx.fillRect(sx, ry, upLen, rh);
                      ctx.fillStyle = colorWithAlpha(vpDnCol, alpha);
                      ctx.fillRect(sx + upLen, ry, dnLen, rh);
                    } else {
                      ctx.fillStyle = colorWithAlpha(vpSingleCol, alpha);
                      ctx.fillRect(sx, ry, barLen, rh);
                    }
                  }

                  // High-Contrast Point of Control (POC) horizontal ray + crisp POC pill
                  if (showPoc) {
                    const yPoc = series.priceToCoordinate(sess.pocPrice);
                    if (yPoc != null) {
                      ctx.save();
                      ctx.strokeStyle = colorWithAlpha(vpPocCol, 0.88);
                      ctx.lineWidth = 1.6;
                      ctx.beginPath();
                      ctx.moveTo(sx, yPoc);
                      ctx.lineTo(ex, yPoc);
                      ctx.stroke();

                      if (sessW >= 62 && sx < maxW - 30 && ex > 30) {
                        const tagX = Math.min(maxW - 34, Math.max(8, sx + 4));
                        drawRoundedRectPath(ctx, tagX, yPoc - 7.5, 28, 15, 3);
                        ctx.fillStyle = isDark
                          ? 'rgba(15, 23, 42, 0.88)'
                          : 'rgba(255, 255, 255, 0.92)';
                        ctx.fill();
                        ctx.strokeStyle = vpPocCol;
                        ctx.lineWidth = 1;
                        ctx.stroke();
                        ctx.font = '700 8.5px "JetBrains Mono", monospace';
                        ctx.fillStyle = vpPocCol;
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText('POC', tagX + 14, yPoc + 0.5);
                      }
                      ctx.restore();
                    }
                  }
                }
                ctx.restore();
                // Keep price candles at 100% crispness over the soft Volume Profile!
                ctx.globalAlpha = 1;
              }

              // 0E. Time Price Opportunity (TPO / Market Profile)
              if (opts.isTPO && Array.isArray(opts.chartMeta?.tpoSessions)) {
                const tpoMeta = opts.chartMeta;
                const sessions = tpoMeta.tpoSessions;
                const showPoc = tpoMeta.showPoc !== false;
                const showLetters = tpoMeta.showLetters !== false;

                ctx.save();
                for (let s = 0; s < sessions.length; s++) {
                  const sess = sessions[s];
                  const x1 = timeScale.timeToCoordinate(sess.startTime);
                  const x2 = timeScale.timeToCoordinate(sess.endTime);
                  if (x1 == null && x2 == null) continue;
                  const sx = x1 != null ? x1 - estSpacing * 0.45 : -20;
                  const ex = x2 != null ? x2 + estSpacing * 0.45 : maxW + 20;
                  if (ex < -30 || sx > maxW + 30) continue;

                  const sessW = Math.max(24, ex - sx);
                  const blockW = Math.max(4, Math.min(11, (sessW * 0.72) / Math.max(4, sess.maxCount)));

                  // Value Area Background
                  const yVah = series.priceToCoordinate(sess.vahPrice);
                  const yVal = series.priceToCoordinate(sess.valPrice);
                  if (yVah != null && yVal != null) {
                    ctx.fillStyle = 'rgba(168, 85, 247, 0.06)';
                    ctx.fillRect(sx, Math.min(yVah, yVal), sessW, Math.max(2, Math.abs(yVal - yVah)));
                  }

                  // Initial Balance (IB) vertical bar on left
                  const yIbH = series.priceToCoordinate(sess.ibHigh);
                  const yIbL = series.priceToCoordinate(sess.ibLow);
                  if (yIbH != null && yIbL != null) {
                    ctx.strokeStyle = '#38bdf8';
                    ctx.lineWidth = 2.2;
                    ctx.beginPath();
                    ctx.moveTo(sx + 1, yIbH);
                    ctx.lineTo(sx + 1, yIbL);
                    ctx.stroke();
                  }

                  // TPO Stacked Period Blocks & Letters
                  for (let r = 0; r < sess.rows.length; r++) {
                    const row = sess.rows[r];
                    if (!row.letters.length) continue;
                    const yT = series.priceToCoordinate(row.priceHigh);
                    const yB = series.priceToCoordinate(row.priceLow);
                    if (yT == null || yB == null) continue;

                    const ry = Math.min(yT, yB) + 0.5;
                    const rh = Math.max(2, Math.abs(yB - yT) - 1);
                    const inVA = sess.vaIndices?.has(r);
                    const drawText = showLetters && blockW >= 7.5 && rh >= 8;

                    for (let l = 0; l < row.letters.length; l++) {
                      const ch = row.letters[l];
                      const pCode = Math.max(0, ch.charCodeAt(0) - 65);
                      const cellCol = TPO_PALETTE[pCode % TPO_PALETTE.length];
                      const cx = sx + 5 + l * (blockW + 1);
                      if (cx > ex + 4) break;

                      ctx.fillStyle = colorWithAlpha(cellCol, inVA ? 0.62 : 0.34);
                      drawRoundedRectPath(ctx, cx, ry, blockW, rh, 1.5);
                      ctx.fill();

                      if (drawText) {
                        ctx.font = '700 8.5px "JetBrains Mono", monospace';
                        ctx.fillStyle = '#ffffff';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(ch, cx + blockW / 2, ry + rh / 2 + 0.5);
                      }
                    }
                  }

                  // TPO POC Line
                  if (showPoc) {
                    const yPoc = series.priceToCoordinate(sess.pocPrice);
                    if (yPoc != null) {
                      ctx.strokeStyle = '#eab308';
                      ctx.lineWidth = 1.8;
                      ctx.beginPath();
                      ctx.moveTo(sx, yPoc);
                      ctx.lineTo(ex, yPoc);
                      ctx.stroke();
                    }
                  }
                }
                ctx.restore();

                if (tpoMeta.showCandles === false) {
                  ctx.restore();
                  return;
                }
                ctx.globalAlpha = 0.55;
              }

              for (let i = 0; i < visible.length; i++) {
                const { bar, x, idx } = visible[i];
                const barWidth = opts.isVolumeCandle
                  ? Math.max(2, Math.min(320, barW * (bar.volRatio ?? 1)))
                  : barW;
                const barHalfW = barWidth / 2;
                const yOpen = series.priceToCoordinate(bar.open);
                const yClose = series.priceToCoordinate(bar.close);
                const yHigh = series.priceToCoordinate(bar.high);
                const yLow = series.priceToCoordinate(bar.low);
                if (yOpen == null || yClose == null) continue;

                const isCandleUp = bar.close >= bar.open;
                const isTrendUp = opts.isHollowCandles
                  ? bar.isTrendUp !== undefined
                    ? bar.isTrendUp
                    : idx === 0
                      ? isCandleUp
                      : bar.close >= bars[idx - 1].close
                  : isCandleUp;

                const overrideCol = barColors ? barColors.get(bar.time) : null;
                const autoUpCol = isDark ? '#00e5a8' : '#059669';
                const autoDnCol = isDark ? '#ff3366' : '#e11d48';
                const baseCol = overrideCol || (opts.isAutoChart && autoZoom?.enabled
                  ? (isTrendUp ? autoUpCol : autoDnCol)
                  : (isTrendUp ? opts.upColor : opts.downColor));

                const bodyTop = Math.min(yOpen, yClose);
                const bodyBot = Math.max(yOpen, yClose);
                const bodyH = Math.max(2, bodyBot - bodyTop);
                const left = x - barHalfW;

                // 1. Wicks (Candlesticks / Heikin Ashi / Hollow Candles / Volume Candle)
                if (showWicks && yHigh != null && yLow != null) {
                  ctx.save();
                  ctx.strokeStyle = isBrutal
                    ? '#0f172a'
                    : isNeon || isOutlineGlow
                      ? shiftColorRgb(baseCol, 55, 0.96)
                      : shiftColorRgb(baseCol, 18, 0.9);
                  ctx.lineWidth = Math.max(1, Math.min(2.2, barWidth * 0.16));
                  if ((isNeon || isOutlineGlow) && barWidth >= 4) {
                    ctx.shadowColor = colorWithAlpha(baseCol, 0.65);
                    ctx.shadowBlur = 6;
                  }
                  if (yHigh < bodyTop - 0.5) {
                    ctx.beginPath();
                    ctx.moveTo(x, yHigh);
                    ctx.lineTo(x, bodyTop);
                    ctx.stroke();
                  }
                  if (yLow > bodyBot + 0.5) {
                    ctx.beginPath();
                    ctx.moveTo(x, bodyBot);
                    ctx.lineTo(x, yLow);
                    ctx.stroke();
                  }
                  ctx.restore();
                }

                // Neobrutal hard offset ink shadow
                if (isBrutal && barWidth >= 3) {
                  ctx.save();
                  ctx.fillStyle = 'rgba(10, 14, 23, 0.85)';
                  ctx.fillRect(left + 2, bodyTop + 2, barWidth, bodyH);
                  ctx.restore();
                }

                // Determine hollowness
                const isHollow = opts.isHollowCandles
                  ? isCandleUp && !overrideCol
                  : Boolean(opts.hollowUp && isCandleUp && !overrideCol);

                // 2. Body Gradient / Finish
                const grad =
                  isAuroraPrism || isCrystal
                    ? ctx.createLinearGradient(left, bodyTop, left + barWidth, bodyBot)
                    : ctx.createLinearGradient(left, bodyTop, left, bodyBot);

                if (isHolo) {
                  if (isTrendUp) {
                    grad.addColorStop(0, '#38bdf8');
                    grad.addColorStop(0.35, shiftColorRgb(baseCol, 45, 0.96));
                    grad.addColorStop(0.7, '#a855f7');
                    grad.addColorStop(1, '#2dd4bf');
                  } else {
                    grad.addColorStop(0, '#fb7185');
                    grad.addColorStop(0.35, shiftColorRgb(baseCol, 35, 0.96));
                    grad.addColorStop(0.7, '#f59e0b');
                    grad.addColorStop(1, '#ec4899');
                  }
                } else if (isAuroraPrism) {
                  if (isTrendUp) {
                    grad.addColorStop(0, '#34d399');
                    grad.addColorStop(0.45, '#06b6d4');
                    grad.addColorStop(1, '#6366f1');
                  } else {
                    grad.addColorStop(0, '#fb7185');
                    grad.addColorStop(0.45, '#f43f5e');
                    grad.addColorStop(1, '#9333ea');
                  }
                } else if (isCrystal) {
                  grad.addColorStop(0, shiftColorRgb(baseCol, 78, 0.96));
                  grad.addColorStop(0.45, shiftColorRgb(baseCol, 8, 0.92));
                  grad.addColorStop(1, shiftColorRgb(baseCol, -62, 0.98));
                } else if (isCyberScan) {
                  grad.addColorStop(0, shiftColorRgb(baseCol, 30, 0.72));
                  grad.addColorStop(1, shiftColorRgb(baseCol, -35, 0.78));
                } else if (isVelvet) {
                  grad.addColorStop(0, shiftColorRgb(baseCol, 18, 0.96));
                  grad.addColorStop(0.55, shiftColorRgb(baseCol, -8, 0.96));
                  grad.addColorStop(1, shiftColorRgb(baseCol, -26, 0.98));
                } else if (isDualCore) {
                  grad.addColorStop(0, shiftColorRgb(baseCol, -52, 0.92));
                  grad.addColorStop(1, shiftColorRgb(baseCol, -72, 0.96));
                } else if (isNeon) {
                  grad.addColorStop(0, shiftColorRgb(baseCol, 70, 0.98));
                  grad.addColorStop(0.5, shiftColorRgb(baseCol, 8, 0.92));
                  grad.addColorStop(1, shiftColorRgb(baseCol, -45, 0.96));
                } else if (isMetal) {
                  grad.addColorStop(0, shiftColorRgb(baseCol, 55, 0.98));
                  grad.addColorStop(0.28, shiftColorRgb(baseCol, -12, 0.98));
                  grad.addColorStop(0.52, shiftColorRgb(baseCol, 42, 0.98));
                  grad.addColorStop(0.78, shiftColorRgb(baseCol, -28, 0.98));
                  grad.addColorStop(1, shiftColorRgb(baseCol, 18, 0.98));
                } else if (isPill) {
                  grad.addColorStop(0, colorWithAlpha(baseCol, 0.56));
                  grad.addColorStop(0.5, colorWithAlpha(baseCol, 0.34));
                  grad.addColorStop(1, shiftColorRgb(baseCol, 28, 0.72));
                } else if (isGlossy || isBevel) {
                  grad.addColorStop(0, shiftColorRgb(baseCol, 46, 0.98));
                  grad.addColorStop(0.48, shiftColorRgb(baseCol, 0, 0.96));
                  grad.addColorStop(1, shiftColorRgb(baseCol, -42, 0.98));
                } else {
                  grad.addColorStop(0, shiftColorRgb(baseCol, 34, 0.96));
                  grad.addColorStop(1, shiftColorRgb(baseCol, -36, 0.98));
                }

                ctx.save();
                if ((isNeon || isOutlineGlow || isAuroraPrism) && !opts.disableGlow && !isHdCrisp && barWidth >= 3.5) {
                  ctx.shadowColor = colorWithAlpha(baseCol, isOutlineGlow ? 0.78 : 0.62);
                  ctx.shadowBlur = Math.min(13, barWidth * 1.05);
                }

                drawRoundedRectPath(ctx, left, bodyTop, barWidth, bodyH, radius);
                if (isOutlineGlow) {
                  ctx.fillStyle = colorWithAlpha(baseCol, isHollow ? 0.06 : 0.18);
                  ctx.fill();
                } else if (isHollow) {
                  ctx.fillStyle = colorWithAlpha(baseCol, 0.12);
                  ctx.fill();
                } else if (isBrutal) {
                  ctx.fillStyle = shiftColorRgb(baseCol, 14, 1);
                  ctx.fill();
                } else if (style === 'classic' || isHdCrisp) {
                  ctx.fillStyle = baseCol;
                  ctx.fill();
                } else {
                  ctx.fillStyle = grad;
                  ctx.fill();
                }
                ctx.restore();

                // 3. Glossy / Liquid Pill / Holographic / Aurora Top Specular Sheen
                if ((isGlossy || isPill || isHolo || isAuroraPrism) && !isHollow && !isOutlineGlow && barWidth >= 4 && bodyH >= 5) {
                  ctx.save();
                  drawRoundedRectPath(ctx, left + 0.6, bodyTop + 0.6, barWidth - 1.2, bodyH - 1.2, Math.max(0, radius - 0.5));
                  ctx.clip();

                  const sheenH = Math.max(2, bodyH * 0.48);
                  const sheenGrad = ctx.createLinearGradient(0, bodyTop, 0, bodyTop + sheenH);
                  sheenGrad.addColorStop(0, isPill ? 'rgba(255, 255, 255, 0.62)' : 'rgba(255, 255, 255, 0.44)');
                  sheenGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.14)');
                  sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
                  ctx.fillStyle = sheenGrad;
                  ctx.fillRect(left, bodyTop, barWidth, sheenH);

                  if (barWidth >= 8) {
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
                    ctx.beginPath();
                    ctx.moveTo(left + 1, bodyTop + 1);
                    ctx.lineTo(left + barWidth * 0.55, bodyTop + 1);
                    ctx.lineTo(left + 1, bodyTop + Math.min(bodyH * 0.65, 14));
                    ctx.closePath();
                    ctx.fill();
                  }
                  ctx.restore();
                }

                // 3B. 3D Bevel Isometric Right Side & Top Facet
                if (isBevel && !isHollow && barWidth >= 5 && bodyH >= 4) {
                  ctx.save();
                  const extrudeW = Math.max(1.5, Math.min(4, barWidth * 0.24));
                  const topFacetH = Math.max(1.5, Math.min(3.5, bodyH * 0.22));
                  ctx.fillStyle = shiftColorRgb(baseCol, 72, 0.85);
                  ctx.fillRect(left, bodyTop, barWidth, topFacetH);
                  ctx.fillStyle = shiftColorRgb(baseCol, -68, 0.92);
                  ctx.fillRect(left + barWidth - extrudeW, bodyTop, extrudeW, bodyH);
                  ctx.restore();
                }

                // 3C. Crystal Facet Cut-Gem Diagonal Reflection
                if (isCrystal && !isHollow && barWidth >= 5 && bodyH >= 6) {
                  ctx.save();
                  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
                  ctx.beginPath();
                  ctx.moveTo(left + 1, bodyTop + 1);
                  ctx.lineTo(left + barWidth - 1, bodyTop + 1);
                  ctx.lineTo(left + barWidth * 0.55, bodyTop + bodyH * 0.48);
                  ctx.lineTo(left + 1, bodyTop + bodyH * 0.28);
                  ctx.closePath();
                  ctx.fill();
                  ctx.restore();
                }

                // 3D. Cyber Grid Scanlines + Top/Bottom Laser Caps
                if (isCyberScan && !isHollow && barWidth >= 4) {
                  ctx.save();
                  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
                  for (let sy = bodyTop + 2; sy < bodyBot - 2; sy += 3.5) {
                    ctx.fillRect(left + 1, sy, barWidth - 2, 1);
                  }
                  ctx.fillStyle = shiftColorRgb(baseCol, 85, 0.98);
                  ctx.fillRect(left, bodyTop, barWidth, 2);
                  ctx.fillRect(left, bodyBot - 2, barWidth, 2);
                  ctx.restore();
                }

                // 3E. Dual Plasma Glowing Inner Core
                if (isDualCore && !isHollow && barWidth >= 5 && bodyH >= 6) {
                  ctx.save();
                  const padX = Math.max(1.5, barWidth * 0.24);
                  const padY = Math.max(1.5, Math.min(4, bodyH * 0.16));
                  const coreW = Math.max(1.5, barWidth - padX * 2);
                  const coreH = Math.max(2, bodyH - padY * 2);
                  ctx.shadowColor = shiftColorRgb(baseCol, 70, 0.9);
                  ctx.shadowBlur = 6;
                  ctx.fillStyle = shiftColorRgb(baseCol, 85, 0.95);
                  drawRoundedRectPath(ctx, left + padX, bodyTop + padY, coreW, coreH, Math.max(1, radius * 0.5));
                  ctx.fill();
                  ctx.restore();
                }

                // 4. Crisp Rim / Specular Border
                if (showBorders || isHollow) {
                  ctx.save();
                  drawRoundedRectPath(ctx, left, bodyTop, barWidth, bodyH, radius);
                  ctx.lineWidth = isBrutal || isOutlineGlow || isHollow ? 1.5 : 1;
                  ctx.strokeStyle = isBrutal
                    ? '#0b0f18'
                    : isOutlineGlow || isNeon || isCyberScan || isDualCore
                      ? shiftColorRgb(baseCol, 85, 0.98)
                      : isPill || isCrystal
                        ? 'rgba(255, 255, 255, 0.58)'
                        : isVelvet
                          ? 'rgba(255, 255, 255, 0.24)'
                          : isGlossy || isHolo || isAuroraPrism
                            ? shiftColorRgb(baseCol, 55, 0.72)
                            : shiftColorRgb(baseCol, -18, 0.82);
                  ctx.stroke();
                  ctx.restore();
                }
              }

              if (opts.isDomHeatmap) {
                drawDomForegroundOverlays(ctx, {
                  visible,
                  series,
                  maxW,
                  maxH,
                  estSpacing,
                  isDark,
                  domMeta: opts.chartMeta || {},
                });
              }

              if (opts.isAutoChart && autoZoom?.enabled) {
                if (renderHeatmap && renderSvp) {
                  drawAutoChartHudPill(ctx, maxW, isDark, 'AUTO · HEATMAP + VP', 'HEAT+VP', '#818cf8');
                } else if (renderSvp) {
                  drawAutoChartHudPill(ctx, maxW, isDark, 'AUTO · SESSION VP', 'SVP', '#38bdf8');
                } else if (renderHeatmap) {
                  drawAutoChartHudPill(ctx, maxW, isDark, 'AUTO · HEATMAP', 'HEATMAP', '#f59e0b');
                } else {
                  drawAutoChartHudPill(ctx, maxW, isDark, 'AUTO · CANDLES', 'CANDLES', '#00e5a8');
                }
              }

              ctx.restore();
            });
          },
        }),
      },
    ];
  }
}

/**
 * Lightweight Charts v4 Series Primitive for rendering Glossy/Gradient Zones,
 * Band Fills, Line Glow Ribbons, Synthetic Wicks, and Velocity Histograms.
 */
class OverlayZonePrimitive {
  constructor() {
    this._chart = null;
    this._series = null;
    this._zones = [];
    this._fills = [];
    this._wicks = [];
    this._velocityBars = [];
    this._lines = [];
    this._signals = [];
    this._dots = [];
    this._floatingLabels = [];
    this._styleMode = 'glossy_gradient';
  }

  attached({ chart, series }) {
    this._chart = chart;
    this._series = series;
  }

  detached() {
    this._chart = null;
    this._series = null;
  }

  setOverlays(zones = [], fills = [], wicks = [], velocityBars = [], lines = [], styleMode = 'glossy_gradient', signals = [], dots = [], floatingLabels = []) {
    this._zones = Array.isArray(zones) ? zones : [];
    this._fills = Array.isArray(fills) ? fills : [];
    this._wicks = Array.isArray(wicks) ? wicks : [];
    this._velocityBars = Array.isArray(velocityBars) ? velocityBars : [];
    this._lines = Array.isArray(lines) ? lines : [];
    this._signals = Array.isArray(signals) ? signals : [];
    this._dots = Array.isArray(dots) ? dots : [];
    this._floatingLabels = Array.isArray(floatingLabels) ? floatingLabels : [];
    this._styleMode = styleMode || 'glossy_gradient';
  }

  paneViews() {
    if (!this._chart || !this._series) return [];
    const mode = this._styleMode || 'aurora_mist';
    const isClassic = mode === 'classic';
    const isHairline = mode === 'minimal_hairline';
    const isNeonLaser = mode === 'neon_laser';
    const isAuroraMist = mode === 'aurora_mist';
    const isFrosted = mode === 'frosted_hud';
    const isPrismHolo = mode === 'prism_hologram';
    const isCyberPulse = mode === 'cyber_pulse';
    const isVelvetRibbon = mode === 'velvet_ribbon';
    const isLiquidMetal = mode === 'liquid_metal';
    const isBlueprintDash = mode === 'blueprint_dash';
    const isPlasmaCore = mode === 'plasma_core';
    const isPastelCloud = mode === 'pastel_cloud';
    const isThermalHeat = mode === 'thermal_heat';
    const isObsidianShadow = mode === 'obsidian_shadow';
    const isGlossy = !isClassic && !isHairline;

    const hasBottom =
      this._zones.length > 0 ||
      this._fills.length > 0 ||
      this._wicks.length > 0 ||
      this._velocityBars.length > 0 ||
      (isGlossy && this._lines.length > 0);
    const hasTop =
      this._signals.length > 0 ||
      this._dots.length > 0 ||
      this._floatingLabels.length > 0;

    if (!hasBottom && !hasTop) {
      return [];
    }

    const chart = this._chart;
    const series = this._series;
    const zones = this._zones;
    const fills = this._fills;
    const wicks = this._wicks;
    const velocityBars = this._velocityBars;
    const lines = this._lines;
    const signals = this._signals;
    const dots = this._dots;
    const floatingLabels = this._floatingLabels;

    const views = [];
    if (hasBottom) {
      views.push({
        zOrder: () => 'bottom',
        renderer: () => ({
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const timeScale = chart.timeScale();
              const maxW = mediaSize?.width || 4000;
              const maxH = mediaSize?.height || 600;

              // 1. Draw Band Fills (Step ST / ST1 / ST2 / EMA Cloud) with Multi-Stop Gradient
              for (const fill of fills) {
                const pts = fill.points;
                if (!Array.isArray(pts) || pts.length < 2) continue;

                let run = [];
                let runColor = null;

                const flushRun = () => {
                  if (run.length < 2 || !runColor) {
                    run = [];
                    return;
                  }
                  ctx.save();
                  ctx.beginPath();
                  let minY = Infinity;
                  let maxY = -Infinity;
                  ctx.moveTo(run[0].x, run[0].y1);
                  for (let k = 0; k < run.length; k++) {
                    const pt = run[k];
                    if (pt.y1 < minY) minY = pt.y1;
                    if (pt.y2 < minY) minY = pt.y2;
                    if (pt.y1 > maxY) maxY = pt.y1;
                    if (pt.y2 > maxY) maxY = pt.y2;
                    if (k > 0) ctx.lineTo(pt.x, pt.y1);
                  }
                  for (let k = run.length - 1; k >= 0; k--) {
                    ctx.lineTo(run[k].x, run[k].y2);
                  }
                  ctx.closePath();

                  if (isGlossy && Number.isFinite(minY) && Number.isFinite(maxY) && maxY - minY > 2) {
                    const baseAlpha = parseColorRgb(runColor).a || 0.18;
                    const grad = ctx.createLinearGradient(0, minY, 0, maxY);
                    if (isPrismHolo) {
                      grad.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
                      grad.addColorStop(0.5, colorWithAlpha(runColor, Math.max(0.08, baseAlpha * 0.85)));
                      grad.addColorStop(1, 'rgba(168, 85, 247, 0.24)');
                    } else if (isAuroraMist) {
                      grad.addColorStop(0, shiftColorRgb(runColor, 48, Math.min(0.46, baseAlpha * 1.9)));
                      grad.addColorStop(0.5, colorWithAlpha(runColor, Math.max(0.07, baseAlpha * 0.75)));
                      grad.addColorStop(1, shiftColorRgb(runColor, -15, Math.min(0.36, baseAlpha * 1.55)));
                    } else if (isFrosted) {
                      grad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
                      grad.addColorStop(0.45, colorWithAlpha(runColor, baseAlpha * 0.9));
                      grad.addColorStop(1, colorWithAlpha(runColor, Math.max(0.06, baseAlpha * 0.45)));
                    } else if (isThermalHeat) {
                      grad.addColorStop(0, 'rgba(244, 63, 94, 0.24)');
                      grad.addColorStop(0.5, 'rgba(245, 158, 11, 0.18)');
                      grad.addColorStop(1, 'rgba(6, 182, 212, 0.18)');
                    } else if (isLiquidMetal) {
                      grad.addColorStop(0, 'rgba(241, 245, 249, 0.26)');
                      grad.addColorStop(0.5, 'rgba(148, 163, 184, 0.18)');
                      grad.addColorStop(1, 'rgba(51, 65, 85, 0.24)');
                    } else if (isPlasmaCore) {
                      grad.addColorStop(0, shiftColorRgb(runColor, 75, Math.min(0.48, baseAlpha * 2)));
                      grad.addColorStop(0.5, colorWithAlpha(runColor, baseAlpha * 1.1));
                      grad.addColorStop(1, 'rgba(168, 85, 247, 0.14)');
                    } else if (isPastelCloud) {
                      grad.addColorStop(0, shiftColorRgb(runColor, 90, 0.16));
                      grad.addColorStop(1, shiftColorRgb(runColor, 60, 0.05));
                    } else if (isObsidianShadow) {
                      grad.addColorStop(0, 'rgba(0, 0, 0, 0.36)');
                      grad.addColorStop(1, colorWithAlpha(runColor, baseAlpha * 0.6));
                    } else if (isVelvetRibbon) {
                      grad.addColorStop(0, colorWithAlpha(runColor, Math.min(0.42, baseAlpha * 1.8)));
                      grad.addColorStop(1, shiftColorRgb(runColor, -30, Math.min(0.42, baseAlpha * 1.8)));
                    } else {
                      grad.addColorStop(0, shiftColorRgb(runColor, 35, Math.min(0.38, baseAlpha * 1.65)));
                      grad.addColorStop(0.5, colorWithAlpha(runColor, Math.max(0.05, baseAlpha * 0.55)));
                      grad.addColorStop(1, shiftColorRgb(runColor, -20, Math.min(0.34, baseAlpha * 1.45)));
                    }
                    ctx.fillStyle = grad;
                  } else if (isHairline) {
                    ctx.fillStyle = colorWithAlpha(runColor, 0.08);
                  } else {
                    ctx.fillStyle = runColor;
                  }
                  ctx.fill();
                  ctx.restore();
                  run = [];
                };

                for (let i = 0; i < pts.length; i++) {
                  const pt = pts[i];
                  if (!pt.color || !Number.isFinite(pt.y1) || !Number.isFinite(pt.y2)) {
                    flushRun();
                    runColor = null;
                    continue;
                  }
                  const x = timeScale.timeToCoordinate(pt.time);
                  const y1 = series.priceToCoordinate(pt.y1);
                  const y2 = series.priceToCoordinate(pt.y2);
                  if (x == null || y1 == null || y2 == null) {
                    flushRun();
                    runColor = null;
                    continue;
                  }

                  if (pt.color !== runColor) {
                    if (run.length > 0 && runColor) {
                      run.push({ x, y1, y2 });
                      flushRun();
                    }
                    runColor = pt.color;
                  }
                  run.push({ x, y1, y2 });
                }
                flushRun();
              }

              // 1B. Stylized Line Aura & Mist Ribbon for Indicator Lines
              if (isGlossy && lines.length > 0) {
                for (const line of lines) {
                  const pts = line.data;
                  if (!Array.isArray(pts) || pts.length < 2) continue;

                  const coords = [];
                  let minY = Infinity;
                  let maxY = -Infinity;
                  for (let i = 0; i < pts.length; i++) {
                    const pt = pts[i];
                    if (!Number.isFinite(pt.value)) continue;
                    const x = timeScale.timeToCoordinate(pt.time);
                    const y = series.priceToCoordinate(pt.value);
                    if (x == null || y == null) continue;
                    if (x < -80 || x > maxW + 80) continue;
                    coords.push({ x, y });
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                  }
                  if (coords.length < 2) continue;

                  const lineCol = line.color || '#2962ff';

                  // Subtle gradient mist under the line
                  ctx.save();
                  const depthMult = isAuroraMist || isVelvetRibbon
                    ? 1.9
                    : isPastelCloud || isThermalHeat
                      ? 1.65
                      : isFrosted || isPlasmaCore
                        ? 1.35
                        : 1;
                  const ribbonDepth = Math.min(76, Math.max(18, ((maxY - minY) * 0.25 + 22) * depthMult));
                  const grad = ctx.createLinearGradient(0, minY, 0, Math.min(maxH, maxY + ribbonDepth));
                  if (isPrismHolo) {
                    grad.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
                    grad.addColorStop(0.5, 'rgba(168, 85, 247, 0.08)');
                    grad.addColorStop(1, 'rgba(236, 72, 153, 0)');
                  } else if (isThermalHeat) {
                    grad.addColorStop(0, 'rgba(244, 63, 94, 0.22)');
                    grad.addColorStop(0.5, 'rgba(245, 158, 11, 0.11)');
                    grad.addColorStop(1, 'rgba(6, 182, 212, 0)');
                  } else if (isLiquidMetal) {
                    grad.addColorStop(0, 'rgba(226, 232, 240, 0.22)');
                    grad.addColorStop(0.5, 'rgba(148, 163, 184, 0.1)');
                    grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
                  } else if (isObsidianShadow) {
                    grad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
                    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
                  } else {
                    grad.addColorStop(0, colorWithAlpha(lineCol, isAuroraMist || isVelvetRibbon ? 0.24 : 0.14));
                    grad.addColorStop(0.55, colorWithAlpha(lineCol, isAuroraMist ? 0.09 : 0.04));
                    grad.addColorStop(1, colorWithAlpha(lineCol, 0));
                  }

                  ctx.beginPath();
                  ctx.moveTo(coords[0].x, coords[0].y);
                  for (let k = 1; k < coords.length; k++) {
                    ctx.lineTo(coords[k].x, coords[k].y);
                  }
                  ctx.lineTo(coords[coords.length - 1].x, Math.min(maxH, coords[coords.length - 1].y + ribbonDepth));
                  for (let k = coords.length - 1; k >= 0; k--) {
                    ctx.lineTo(coords[k].x, Math.min(maxH, coords[k].y + ribbonDepth));
                  }
                  ctx.closePath();
                  ctx.fillStyle = grad;
                  ctx.fill();
                  ctx.restore();

                  // Luminous Halo along the line stroke
                  ctx.save();
                  ctx.beginPath();
                  ctx.moveTo(coords[0].x, coords[0].y);
                  for (let k = 1; k < coords.length; k++) {
                    ctx.lineTo(coords[k].x, coords[k].y);
                  }
                  if (isBlueprintDash) {
                    ctx.setLineDash([6, 4]);
                    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
                  } else if (isPrismHolo) {
                    const strokeGrad = ctx.createLinearGradient(0, 0, maxW, 0);
                    strokeGrad.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
                    strokeGrad.addColorStop(0.5, 'rgba(168, 85, 247, 0.52)');
                    strokeGrad.addColorStop(1, 'rgba(45, 212, 191, 0.52)');
                    ctx.strokeStyle = strokeGrad;
                  } else if (isLiquidMetal) {
                    const strokeGrad = ctx.createLinearGradient(0, minY, 0, maxY + 1);
                    strokeGrad.addColorStop(0, 'rgba(248, 250, 252, 0.72)');
                    strokeGrad.addColorStop(0.5, 'rgba(148, 163, 184, 0.45)');
                    strokeGrad.addColorStop(1, 'rgba(226, 232, 240, 0.72)');
                    ctx.strokeStyle = strokeGrad;
                  } else if (isPlasmaCore) {
                    ctx.strokeStyle = shiftColorRgb(lineCol, 95, 0.62);
                  } else if (isObsidianShadow) {
                    ctx.strokeStyle = 'rgba(0, 0, 0, 0.58)';
                  } else {
                    ctx.strokeStyle = shiftColorRgb(
                      lineCol,
                      isNeonLaser || isCyberPulse ? 85 : 55,
                      isNeonLaser || isCyberPulse ? 0.54 : isVelvetRibbon ? 0.42 : 0.32
                    );
                  }
                  if (!isBlueprintDash) {
                    const lineDash = lineStyleToDash(line.lineStyle);
                    if (lineDash.length > 0) ctx.setLineDash(lineDash);
                  }
                  ctx.lineWidth = (line.lineWidth || 2) + (isNeonLaser || isCyberPulse || isPlasmaCore ? 6 : isVelvetRibbon ? 7 : 3.5);
                  ctx.lineCap = 'round';
                  ctx.lineJoin = 'round';
                  ctx.shadowColor = isObsidianShadow
                    ? 'rgba(0, 0, 0, 0.85)'
                    : colorWithAlpha(lineCol, isNeonLaser || isCyberPulse || isPlasmaCore ? 0.9 : 0.55);
                  ctx.shadowBlur = isNeonLaser || isCyberPulse || isPlasmaCore ? 15 : isObsidianShadow ? 12 : 8;
                  ctx.stroke();

                  // Crisp inner glowing core filament for Cyber Pulse & Plasma Core
                  if (isCyberPulse || isPlasmaCore) {
                    ctx.beginPath();
                    ctx.moveTo(coords[0].x, coords[0].y);
                    for (let k = 1; k < coords.length; k++) {
                      ctx.lineTo(coords[k].x, coords[k].y);
                    }
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
                    ctx.lineWidth = 1;
                    ctx.shadowBlur = 0;
                    ctx.stroke();
                  }
                  ctx.restore();
                }
              }

              // 2. Draw Bottom-Pane Brick Velocity Histogram Strip (Glossy Gradient Caps)
              if (velocityBars.length > 0) {
                const stripMaxH = Math.min(54, Math.max(26, maxH * 0.11));
                const baseY = maxH - 2;
                const coords = [];
                for (let i = 0; i < velocityBars.length; i++) {
                  const vb = velocityBars[i];
                  const x = timeScale.timeToCoordinate(vb.time);
                  if (x == null || x < -20 || x > maxW + 20) continue;
                  coords.push({ x, vb });
                }
                if (coords.length > 0) {
                  let estSpacing = 6;
                  if (coords.length >= 2) {
                    let sumDiff = 0;
                    let cnt = 0;
                    for (let i = 1; i < Math.min(coords.length, 30); i++) {
                      const d = Math.abs(coords[i].x - coords[i - 1].x);
                      if (d > 0.5 && d < 60) {
                        sumDiff += d;
                        cnt++;
                      }
                    }
                    if (cnt > 0) estSpacing = sumDiff / cnt;
                  }
                  const barW = Math.max(2, Math.min(10, estSpacing * 0.65));

                  ctx.save();
                  for (const { x, vb } of coords) {
                    const h = Math.max(3, Math.min(stripMaxH, (vb.ratio ?? 0.25) * stripMaxH));
                    const topY = baseY - h;
                    if (isGlossy) {
                      const grad = ctx.createLinearGradient(0, topY, 0, baseY);
                      grad.addColorStop(0, shiftColorRgb(vb.color, 40, 0.92));
                      grad.addColorStop(1, colorWithAlpha(vb.color, 0.28));
                      ctx.fillStyle = grad;
                      drawRoundedRectPath(ctx, x - barW / 2, topY, barW, h, Math.min(2.5, barW / 2));
                      ctx.fill();
                    } else {
                      ctx.fillStyle = vb.color;
                      ctx.fillRect(x - barW / 2, topY, barW, h);
                    }
                  }
                  ctx.restore();
                }
              }

              // 3. Draw Synthetic Intra-Brick Wicks
              if (wicks.length > 0) {
                ctx.save();
                for (const w of wicks) {
                  const x = timeScale.timeToCoordinate(w.time);
                  if (x == null || x < -20 || x > maxW + 20) continue;
                  const yTop = series.priceToCoordinate(w.brickTop);
                  const yBot = series.priceToCoordinate(w.brickBot);
                  const yHigh = series.priceToCoordinate(w.wickHigh);
                  const yLow = series.priceToCoordinate(w.wickLow);
                  if (yTop == null || yBot == null) continue;

                  const lw = w.lineWidth || (w.isHighlight ? 2 : 1.5);
                  ctx.lineWidth = lw;

                  if (yHigh != null && yHigh < yTop - 0.5) {
                    ctx.strokeStyle = w.highColor || w.color || '#f23645';
                    ctx.beginPath();
                    ctx.moveTo(x, yTop);
                    ctx.lineTo(x, yHigh);
                    if (w.isHighPin) {
                      ctx.moveTo(x - 3, yHigh);
                      ctx.lineTo(x + 3, yHigh);
                    }
                    ctx.stroke();
                  }

                  if (yLow != null && yLow > yBot + 0.5) {
                    ctx.strokeStyle = w.lowColor || w.color || '#089981';
                    ctx.beginPath();
                    ctx.moveTo(x, yBot);
                    ctx.lineTo(x, yLow);
                    if (w.isLowPin) {
                      ctx.moveTo(x - 3, yLow);
                      ctx.lineTo(x + 3, yLow);
                    }
                    ctx.stroke();
                  }
                }
                ctx.restore();
              }

              // 4. Draw Zones, Shadow Bricks, Red Bar Zones, MSNR Levels & CPR Boxes
              const placedPillBoxes = [];
              for (const z of zones) {
                let x1 = z.x1 != null ? timeScale.timeToCoordinate(z.x1) : null;
                if (x1 == null) {
                  if (z.fullWidthFallback && z.extendToRightEdge) {
                    x1 = 0;
                  } else {
                    continue;
                  }
                }

                let left;
                let right;
                if (z.isShadowBox) {
                  const boxW = Math.max(24, Number(z.widthPx) || 54);
                  const gap = Number(z.gapPx ?? 10);
                  const desiredLeft = x1 + gap;
                  left = Math.min(desiredLeft, Math.max(4, maxW - boxW - 6));
                  right = Math.min(maxW - 4, left + boxW);
                } else {
                  const x2Raw = z.x2 != null ? timeScale.timeToCoordinate(z.x2) : null;
                  if (x2Raw == null && !z.extendToRightEdge) continue;

                  const targetRight = z.extendToRightEdge
                    ? Math.max(x2Raw ?? x1, maxW)
                    : Math.max(x1, x2Raw, x1 + 2);
                  left = Math.min(x1, targetRight);
                  right = Math.max(x1, targetRight, left + 2);
                }

                if (right < -40 || left > maxW + 40) continue;

                const yTop = series.priceToCoordinate(z.pTop);
                const yBot = series.priceToCoordinate(z.pBot);
                const yMid = series.priceToCoordinate(z.pMid);
                if (yTop == null || yBot == null) continue;

                const topPx = Math.min(yTop, yBot);
                const heightPx = Math.max(1, Math.abs(yBot - yTop));
                const zoneW = right - left;

                if (z.fillColor) {
                  ctx.save();
                  if (isGlossy) {
                    const baseAlpha = Math.max(0.12, parseColorRgb(z.fillColor).a || 0.22);
                    const grad = ctx.createLinearGradient(left, topPx, right, topPx + heightPx);
                    grad.addColorStop(0, shiftColorRgb(z.fillColor, 45, Math.min(0.45, baseAlpha * 1.45)));
                    grad.addColorStop(0.5, colorWithAlpha(z.fillColor, baseAlpha * 0.92));
                    grad.addColorStop(1, shiftColorRgb(z.fillColor, -20, Math.max(0.06, baseAlpha * 0.45)));
                    ctx.fillStyle = grad;
                    drawRoundedRectPath(ctx, left, topPx, zoneW, heightPx, z.isShadowBox ? 5 : 3);
                    ctx.fill();

                    // Top Glossy Specular Highlight Edge
                    if (heightPx >= 6 && zoneW >= 12) {
                      const sheenGrad = ctx.createLinearGradient(left, topPx, left, topPx + Math.min(heightPx * 0.45, 16));
                      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
                      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                      ctx.fillStyle = sheenGrad;
                      ctx.fillRect(left + 1, topPx + 1, Math.max(0, zoneW - 2), Math.min(heightPx * 0.45, 16));
                    }
                  } else {
                    ctx.fillStyle = z.fillColor;
                    ctx.fillRect(left, topPx, zoneW, heightPx);
                  }
                  ctx.restore();
                }

                if (z.lineColor && z.lineColor !== 'transparent') {
                  ctx.save();
                  ctx.strokeStyle = isGlossy ? shiftColorRgb(z.lineColor, 28, 0.92) : z.lineColor;
                  ctx.lineWidth = z.lineWidth || 2;
                  if (isGlossy) {
                    ctx.shadowColor = colorWithAlpha(z.lineColor, 0.42);
                    ctx.shadowBlur = 6;
                  }
                  if (Array.isArray(z.dashPattern)) {
                    ctx.setLineDash(z.dashPattern);
                  } else if (z.dashed) {
                    ctx.setLineDash(z.isShadowBox ? [4, 3] : [5, 4]);
                  }
                  if (z.showBorder) {
                    if (isGlossy) {
                      drawRoundedRectPath(ctx, left, topPx, zoneW, heightPx, z.isShadowBox ? 5 : 3);
                      ctx.stroke();
                    } else {
                      ctx.strokeRect(left, topPx, zoneW, heightPx);
                    }
                  } else {
                    if (z.showTop) {
                      ctx.beginPath();
                      ctx.moveTo(left, yTop);
                      ctx.lineTo(right, yTop);
                      ctx.stroke();
                    }
                    if (z.showBot) {
                      ctx.beginPath();
                      ctx.moveTo(left, yBot);
                      ctx.lineTo(right, yBot);
                      ctx.stroke();
                    }
                  }
                  if (z.showMid && yMid != null) {
                    ctx.beginPath();
                    ctx.moveTo(left, yMid);
                    ctx.lineTo(right, yMid);
                    ctx.stroke();
                  }
                  ctx.restore();
                }

                if (z.label && z.labelPos !== 'none' && z.labelStyle === 'pill') {
                  const rawPillY = Number.isFinite(z.pillPrice)
                    ? series.priceToCoordinate(z.pillPrice)
                    : (z.showTop ? yTop : z.showBot ? yBot : topPx + heightPx / 2);
                  if (rawPillY != null && rawPillY >= -20 && rawPillY <= maxH + 20) {
                    ctx.save();
                    ctx.font = '700 9.5px "JetBrains Mono", "Plus Jakarta Sans", monospace';
                    const txt = String(z.label);
                    const padX = 6;
                    const pillW = Math.ceil(ctx.measureText(txt).width + padX * 2);
                    const pillH = 17;
                    let px = Math.max(6, Math.min(right - pillW - 6, maxW - pillW - 8));
                    let pillY = Math.max(pillH / 2 + 4, Math.min(maxH - pillH / 2 - 4, rawPillY));

                    // Smart vertical slot anti-overlap first so badges stack neatly at right edge without covering candles
                    const overlaps = (cx, cy) =>
                      placedPillBoxes.some(
                        (prev) =>
                          Math.abs(prev.y - cy) < pillH + 2 &&
                          cx < prev.x + prev.w + 4 &&
                          cx + pillW + 4 > prev.x
                      );

                    if (overlaps(px, pillY)) {
                      const step = pillH + 3;
                      let resolved = false;
                      for (let offset = 1; offset <= 5; offset++) {
                        const upY = pillY - offset * step;
                        if (upY >= pillH / 2 + 4 && !overlaps(px, upY)) {
                          pillY = upY;
                          resolved = true;
                          break;
                        }
                        const downY = pillY + offset * step;
                        if (downY <= maxH - pillH / 2 - 4 && !overlaps(px, downY)) {
                          pillY = downY;
                          resolved = true;
                          break;
                        }
                      }
                      if (!resolved) {
                        for (const prev of placedPillBoxes) {
                          if (
                            Math.abs(prev.y - pillY) < pillH + 2 &&
                            px < prev.x + prev.w + 4 &&
                            px + pillW + 4 > prev.x
                          ) {
                            px = Math.max(6, prev.x - pillW - 5);
                          }
                        }
                      }
                    }

                    const py = Math.round(pillY - pillH / 2);
                    placedPillBoxes.push({ x: px, y: pillY, w: pillW });

                    const accentColor = z.pillBg || z.labelColor || z.lineColor || '#2962ff';
                    const isOutlinePill = z.pillVariant === 'outline';

                    // Subtle connector tick if pill was nudged vertically off its exact price line
                    if (Math.abs(pillY - rawPillY) > 3) {
                      ctx.save();
                      ctx.strokeStyle = colorWithAlpha(accentColor, 0.55);
                      ctx.lineWidth = 1;
                      ctx.setLineDash([2, 2]);
                      ctx.beginPath();
                      ctx.moveTo(px + pillW, rawPillY);
                      ctx.lineTo(Math.min(maxW - 2, px + pillW + 5), rawPillY);
                      ctx.lineTo(Math.min(maxW - 2, px + pillW + 5), pillY);
                      ctx.lineTo(px + pillW, pillY);
                      ctx.stroke();
                      ctx.restore();
                    }

                    const isDottedPill = z.pillVariant === 'dotted';
                    drawRoundedRectPath(ctx, px, py, pillW, pillH, 4);
                    if (isOutlinePill) {
                      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
                      ctx.fill();
                      ctx.strokeStyle = accentColor;
                      ctx.lineWidth = 1.25;
                      ctx.stroke();
                      ctx.fillStyle = shiftColorRgb(accentColor, 72, 1);
                    } else {
                      ctx.fillStyle = accentColor;
                      ctx.fill();
                      ctx.save();
                      if (isDottedPill) {
                        ctx.setLineDash([2, 2]);
                        ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
                        ctx.lineWidth = 1;
                      } else {
                        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
                        ctx.lineWidth = 0.8;
                      }
                      ctx.stroke();
                      ctx.restore();
                      ctx.fillStyle = '#ffffff';
                    }

                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(txt, px + pillW / 2, py + pillH / 2 + 0.5);
                    ctx.restore();
                  }
                } else {
                  const isEdgeLabel = z.labelPos === 'above' || z.labelPos === 'below';
                  const isCenterLabel = z.labelPos === 'center';
                  if (z.label && z.labelPos !== 'none' && zoneW >= 24 && (isEdgeLabel || heightPx >= 13)) {
                    ctx.save();
                    ctx.font = '600 10.5px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    ctx.fillStyle = z.labelColor || z.lineColor || '#131722';
                    if (isGlossy) {
                      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
                      ctx.shadowBlur = 4;
                    }

                    if (isCenterLabel) {
                      ctx.textAlign = 'center';
                      ctx.textBaseline = 'middle';
                      ctx.fillText(z.label, (left + right) / 2, topPx + heightPx / 2);
                    } else {
                      const textX = Math.min(right - 6, maxW - 6);
                      ctx.textAlign = 'right';
                      if (z.labelPos === 'above') {
                        ctx.textBaseline = 'bottom';
                        ctx.fillText(z.label, textX, topPx - 3);
                      } else if (z.labelPos === 'below') {
                        ctx.textBaseline = 'top';
                        ctx.fillText(z.label, textX, topPx + heightPx + 3);
                      } else if (textX > left + 12) {
                        ctx.textBaseline = 'middle';
                        ctx.fillText(z.label, textX, topPx + heightPx / 2);
                      }
                    }
                    ctx.restore();
                  }
                }
              }
            });
          },
        }),
      });
    }

    if (hasTop) {
      views.push({
        zOrder: () => 'top',
        renderer: () => ({
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const timeScale = chart.timeScale();
              const maxW = mediaSize?.width || 4000;
              const maxH = mediaSize?.height || 600;
              const stackCounter = new Map();

              // 1. Absolute-Price Start / Crossover Dots
              if (dots.length > 0) {
                ctx.save();
                for (const d of dots) {
                  const x = timeScale.timeToCoordinate(d.time);
                  const y = series.priceToCoordinate(d.price);
                  if (x == null || y == null || x < -30 || x > maxW + 30 || y < -30 || y > maxH + 30) {
                    continue;
                  }
                  const r = d.radius || 3.8;
                  const col = d.color || '#00bcd4';
                  ctx.save();
                  ctx.beginPath();
                  ctx.arc(x, y, r, 0, Math.PI * 2);
                  ctx.fillStyle = col;
                  if (isGlossy) {
                    ctx.shadowColor = colorWithAlpha(col, 0.72);
                    ctx.shadowBlur = 7;
                  }
                  ctx.fill();
                  ctx.shadowBlur = 0;
                  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
                  ctx.lineWidth = 1;
                  ctx.stroke();
                  ctx.restore();
                }
                ctx.restore();
              }

              // 2. Floating Labels (Angle / Status Callouts & Screen-Anchored Storyline / Legend Cards)
              if (floatingLabels.length > 0) {
                ctx.save();
                const bottomRowCursorX = new Map();
                const rowHeightMap = new Map();
                const bottomAnchored = [];
                const priceAnchored = [];

                for (const fl of floatingLabels) {
                  if (fl.screenAnchor === 'bottom-left') bottomAnchored.push(fl);
                  else priceAnchored.push(fl);
                }

                // Draw price-anchored labels first
                ctx.font = '700 10.5px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                ctx.textBaseline = 'middle';
                for (const fl of priceAnchored) {
                  const txt = String(fl.text || '');
                  const padX = 9;
                  const boxW = ctx.measureText(txt).width + padX * 2;
                  const boxH = 22;
                  const x = fl.time != null ? timeScale.timeToCoordinate(fl.time) : null;
                  const y = fl.price != null ? series.priceToCoordinate(fl.price) : null;
                  if (x == null || y == null || y < -30 || y > maxH + 30) continue;
                  const bx = Math.min(maxW - boxW - 10, x + 12);
                  const by = Math.max(6, Math.min(maxH - boxH - 6, y - boxH / 2));
                  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
                  drawRoundedRectPath(ctx, bx, by, boxW, boxH, 6);
                  ctx.fill();
                  ctx.strokeStyle = colorWithAlpha(fl.color || '#00bcd4', 0.65);
                  ctx.lineWidth = 1;
                  ctx.stroke();
                  ctx.fillStyle = fl.color || '#f8fafc';
                  ctx.textAlign = 'left';
                  ctx.fillText(txt, bx + padX, by + boxH / 2 + 0.5);
                }

                // Draw bottom-left anchored Storyline cards & Legend strips
                const baseGap = 8;
                const rowOffsetsY = new Map();
                // Measure heights per row (row 0 = bottom-most, row 1 = above row 0, etc.)
                for (const fl of bottomAnchored) {
                  const r = Number(fl.row || 0);
                  const h = fl.header ? 36 : 22;
                  rowHeightMap.set(r, Math.max(rowHeightMap.get(r) || 0, h));
                }
                const sortedRows = [...rowHeightMap.keys()].sort((a, b) => a - b);
                let accBottom = 10;
                for (const r of sortedRows) {
                  const h = rowHeightMap.get(r);
                  rowOffsetsY.set(r, Math.max(8, maxH - accBottom - h));
                  accBottom += h + 6;
                }

                for (const fl of bottomAnchored) {
                  const r = Number(fl.row || 0);
                  const boxH = fl.header ? 36 : 22;
                  const padX = fl.header ? 10 : 9;
                  let boxW = 0;

                  if (Array.isArray(fl.legendItems) && fl.legendItems.length > 0) {
                    ctx.font = '600 10px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    let contentW = 0;
                    for (let i = 0; i < fl.legendItems.length; i++) {
                      const it = fl.legendItems[i];
                      if (i > 0) contentW += 12;
                      if (it.swatch) contentW += 12;
                      contentW += ctx.measureText(it.label).width;
                    }
                    boxW = Math.ceil(contentW + padX * 2);
                  } else if (fl.header) {
                    ctx.font = '700 8.5px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    const headW = ctx.measureText(String(fl.header)).width;
                    ctx.font = '800 11px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    const valW = ctx.measureText(String(fl.text || '')).width;
                    boxW = Math.ceil(Math.max(headW, valW) + padX * 2);
                  } else {
                    ctx.font = '700 10.5px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    boxW = Math.ceil(ctx.measureText(String(fl.text || '')).width + padX * 2);
                  }

                  const curX = bottomRowCursorX.get(r) ?? 12;
                  const wrapped = curX > 12 && curX + boxW > maxW - 12;
                  const bx = wrapped ? 12 : curX;
                  const baseY = rowOffsetsY.get(r) ?? Math.max(8, maxH - boxH - 12);
                  const by = wrapped ? Math.max(8, baseY - boxH - 5) : baseY;
                  if (wrapped) rowOffsetsY.set(r, by);
                  bottomRowCursorX.set(r, bx + boxW + baseGap);

                  ctx.fillStyle = fl.bgColor || 'rgba(15, 23, 42, 0.90)';
                  drawRoundedRectPath(ctx, bx, by, boxW, boxH, 7);
                  ctx.fill();
                  ctx.strokeStyle = fl.borderColor || colorWithAlpha(fl.color || '#00bcd4', 0.65);
                  ctx.lineWidth = 1;
                  ctx.stroke();

                  if (Array.isArray(fl.legendItems) && fl.legendItems.length > 0) {
                    ctx.font = '600 10px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    ctx.textBaseline = 'middle';
                    ctx.textAlign = 'left';
                    let drawX = bx + padX;
                    const cy = by + boxH / 2;
                    for (let i = 0; i < fl.legendItems.length; i++) {
                      const it = fl.legendItems[i];
                      if (i > 0) drawX += 12;
                      if (it.swatch) {
                        ctx.fillStyle = it.swatch;
                        ctx.beginPath();
                        ctx.arc(drawX + 4, cy, 4, 0, Math.PI * 2);
                        ctx.fill();
                        drawX += 12;
                      }
                      ctx.fillStyle = it.textColor || '#cbd5e1';
                      ctx.fillText(it.label, drawX, cy + 0.5);
                      drawX += ctx.measureText(it.label).width;
                    }
                  } else if (fl.header) {
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.font = '700 8.5px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
                    ctx.fillText(String(fl.header), bx + padX, by + 11);
                    ctx.font = '800 11px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    ctx.fillStyle = fl.color || '#f8fafc';
                    ctx.fillText(String(fl.text || ''), bx + padX, by + 25);
                  } else {
                    ctx.font = '700 10.5px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillStyle = fl.color || '#f8fafc';
                    ctx.fillText(String(fl.text || ''), bx + padX, by + boxH / 2 + 0.5);
                  }
                }
                ctx.restore();
              }

              ctx.save();
              ctx.font = '700 10px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';

              for (const sig of signals) {
                const x = timeScale.timeToCoordinate(sig.time);
                const y = series.priceToCoordinate(sig.price);
                if (x == null || y == null || x < -60 || x > maxW + 60 || y < -40 || y > maxH + 40) {
                  continue;
                }

                const isBelow = sig.isBelow !== undefined ? sig.isBelow : sig.isBuy;
                const stackKey = `${sig.time}:${isBelow ? 'B' : 'A'}`;
                const stackIdx = stackCounter.get(stackKey) || 0;
                stackCounter.set(stackKey, stackIdx + 1);

                const labelText = sig.text || (sig.isBuy ? 'BUY' : 'SELL');
                const textW = ctx.measureText(labelText).width;
                const badgeW = Math.round(textW + 14);
                const badgeH = 19;
                const ptrH = 5;
                const ptrHalfW = 4.5;
                const gap = 5 + stackIdx * (badgeH + ptrH + 4);

                const rawCol = sig.color || (sig.isBuy ? '#059669' : '#e11d48');
                const rgb = parseColorRgb(rawCol);
                const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
                const topCol = lum > 0.72 ? shiftColorRgb(rawCol, -30, 0.98) : shiftColorRgb(rawCol, 28, 0.98);
                const botCol = lum > 0.72 ? shiftColorRgb(rawCol, -65, 0.99) : shiftColorRgb(rawCol, -26, 0.99);
                const textCol = lum > 0.68 ? '#0f172a' : '#ffffff';

                const left = Math.round(x - badgeW / 2);
                const badgeTop = isBelow
                  ? Math.round(y + gap + ptrH)
                  : Math.round(y - gap - ptrH - badgeH);
                const badgeBot = badgeTop + badgeH;

                ctx.save();
                ctx.shadowColor = colorWithAlpha(rawCol, 0.45);
                ctx.shadowBlur = 8;
                ctx.shadowOffsetY = isBelow ? 2 : -2;

                const grad = ctx.createLinearGradient(0, badgeTop, 0, badgeBot);
                grad.addColorStop(0, topCol);
                grad.addColorStop(1, botCol);
                ctx.fillStyle = grad;

                // Draw rounded badge + directional pointer triangle
                const r = 5;
                ctx.beginPath();
                if (isBelow) {
                  const tipY = badgeTop - ptrH;
                  ctx.moveTo(left + r, badgeTop);
                  ctx.lineTo(x - ptrHalfW, badgeTop);
                  ctx.lineTo(x, tipY);
                  ctx.lineTo(x + ptrHalfW, badgeTop);
                  ctx.lineTo(left + badgeW - r, badgeTop);
                  ctx.quadraticCurveTo(left + badgeW, badgeTop, left + badgeW, badgeTop + r);
                  ctx.lineTo(left + badgeW, badgeBot - r);
                  ctx.quadraticCurveTo(left + badgeW, badgeBot, left + badgeW - r, badgeBot);
                  ctx.lineTo(left + r, badgeBot);
                  ctx.quadraticCurveTo(left, badgeBot, left, badgeBot - r);
                  ctx.lineTo(left, badgeTop + r);
                  ctx.quadraticCurveTo(left, badgeTop, left + r, badgeTop);
                } else {
                  const tipY = badgeBot + ptrH;
                  ctx.moveTo(left + r, badgeTop);
                  ctx.lineTo(left + badgeW - r, badgeTop);
                  ctx.quadraticCurveTo(left + badgeW, badgeTop, left + badgeW, badgeTop + r);
                  ctx.lineTo(left + badgeW, badgeBot - r);
                  ctx.quadraticCurveTo(left + badgeW, badgeBot, left + badgeW - r, badgeBot);
                  ctx.lineTo(x + ptrHalfW, badgeBot);
                  ctx.lineTo(x, tipY);
                  ctx.lineTo(x - ptrHalfW, badgeBot);
                  ctx.lineTo(left + r, badgeBot);
                  ctx.quadraticCurveTo(left, badgeBot, left, badgeBot - r);
                  ctx.lineTo(left, badgeTop + r);
                  ctx.quadraticCurveTo(left, badgeTop, left + r, badgeTop);
                }
                ctx.closePath();
                ctx.fill();

                ctx.shadowBlur = 0;
                ctx.shadowOffsetY = 0;
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.fillStyle = textCol;
                ctx.fillText(labelText, Math.round(x), Math.round(badgeTop + badgeH / 2 + 0.5));
                ctx.restore();
              }

              ctx.restore();
            });
          },
        }),
      });
    }

    return views;
  }
}

export class IndicatorManager {
  constructor() {
    this.seriesRefs = [];
    this.priceLines = [];
    this.subPaneOutputs = [];
    this.computedResults = new Map();
    this.primitive = null;
    this.primitiveSeries = null;
  }

  clearSeries(chart) {
    if (this.primitive && this.primitiveSeries) {
      try {
        this.primitiveSeries.detachPrimitive(this.primitive);
      } catch {
        // Ignore if series was already removed
      }
      this.primitive = null;
      this.primitiveSeries = null;
    }

    for (const entry of this.priceLines) {
      try {
        entry.series.removePriceLine(entry.line);
      } catch {
        // Ignore if series was already removed
      }
    }
    this.priceLines = [];

    if (!chart) return;
    for (const series of this.seriesRefs) {
      try {
        chart.removeSeries(series);
      } catch {
        // Ignore if chart already destroyed
      }
    }
    this.seriesRefs = [];
    this.subPaneOutputs = [];
    this.computedResults.clear();
  }

  applyIndicators({
    chart,
    mainSeries,
    chartType,
    interval,
    gmtOffsetSeconds,
    rawCandles,
    bars,
    renkoBars,
    renkoConfig,
    chartSettings,
    buildRenkoForIndicator,
    getCandlesForTimeframe,
    activeIndicators,
    indicatorStyle = 'classic',
    renderMode = 'lightweight',
  }) {
    this.clearSeries(chart);
    if (!chart || !mainSeries || !Array.isArray(bars) || bars.length === 0) {
      if (mainSeries) mainSeries.setMarkers([]);
      return { barColors: null, dashboardData: null, matrixData: null, swingHighwayData: null, redBarBiasData: null };
    }

    const renderProfile = resolveRenderProfile({ renderMode, indicatorStyle });
    const isCanvasMode = renderProfile.useCanvasIndicators;
    const effectiveStyle = renderProfile.indicatorStyle;

    const allMarkers = [];
    const allSignals = [];
    const allDots = [];
    const allFloatingLabels = [];
    const allZones = [];
    const allFills = [];
    const allWicks = [];
    const allVelocityBars = [];
    const allLines = [];
    let mergedBarColors = null;
    let dashboardData = null;
    let matrixData = null;
    let swingHighwayData = null;
    let redBarBiasData = null;

    const barByTime = new Map();
    for (const b of bars) {
      barByTime.set(b.time, b);
    }

    for (const instance of activeIndicators) {
      if (!instance.visible) continue;
      const def = getIndicatorDefinition(instance.id);
      if (!def) continue;

      const instanceKey = instance.instanceId || instance.id;
      const rawOutput = def.calculate(bars, instance.params, {
        chartType,
        interval,
        gmtOffsetSeconds,
        rawCandles,
        renkoBars,
        renkoConfig,
        chartSettings,
        buildRenkoForIndicator,
        getCandlesForTimeframe,
      });
      const output = applyUniversalStyle(rawOutput, instance.params, def);
      this.computedResults.set(instanceKey, output);

      if (def.pane === 'separate') {
        this.subPaneOutputs.push({ instance, instanceKey, def, output });
        continue;
      }

      for (const line of output.lines || []) {
        const cleanData = [];
        for (const pt of line.data || []) {
          if (!pt || pt.time == null || !Number.isFinite(pt.value)) continue;
          const prev = cleanData[cleanData.length - 1];
          if (prev && prev.time === pt.time) {
            prev.value = pt.value;
          } else if (!prev || pt.time > prev.time) {
            cleanData.push({ time: pt.time, value: pt.value });
          }
        }
        if (cleanData.length === 0) continue;
        const lineSeries = chart.addLineSeries({
          priceScaleId: 'right',
          color: line.color,
          lineWidth:
            effectiveStyle === 'minimal_hairline' && !output._hasExplicitLineWidth
              ? 1
              : line.lineWidth || 2,
          lineType: line.lineType ?? 0,
          lineStyle: line.lineStyle ?? 0,
          priceLineVisible: false,
          lastValueVisible: Boolean(line.lastValueVisible),
          crosshairMarkerVisible: false,
          autoscaleInfoProvider: (original) => {
            if (chart.__devanshYZoomFactor && chart.__devanshYZoomFactor > 1.002) {
              return null;
            }
            return original();
          },
        });
        lineSeries.setData(cleanData);
        this.seriesRefs.push(lineSeries);
        if (isCanvasMode && !line.disableAura) {
          allLines.push({ ...line, data: cleanData });
        }
      }

      for (const pl of output.priceLines || []) {
        if (typeof mainSeries.createPriceLine === 'function' && Number.isFinite(pl.price)) {
          const created = mainSeries.createPriceLine({
            ...pl,
            axisLabelVisible: Boolean(pl.axisLabelVisible),
          });
          this.priceLines.push({ series: mainSeries, line: created });
        }
      }

      if (Array.isArray(output.markers)) {
        for (const m of output.markers) {
          const rawTxt = String(m.text || '').trim().toLowerCase();
          if (isCanvasMode && (rawTxt.includes('buy') || rawTxt.includes('sell') || rawTxt.includes('exit'))) {
            const isBuy = rawTxt.includes('buy');
            const isExit = rawTxt.includes('exit');
            const isBelow = isExit ? m.position === 'belowBar' : isBuy;
            const bar = barByTime.get(m.time);
            const fallbackPrice = bar ? (isBelow ? bar.low : bar.high) : null;
            if (Number.isFinite(fallbackPrice)) {
              allSignals.push({
                time: m.time,
                isBuy,
                isBelow,
                text: isExit ? 'EXIT' : isBuy ? 'BUY' : 'SELL',
                color: m.color || (isExit ? '#64748b' : isBuy ? '#059669' : '#e11d48'),
                price: fallbackPrice,
              });
            }
          } else {
            allMarkers.push(m);
          }
        }
      }
      if (Array.isArray(output.zones)) {
        allZones.push(...output.zones);
      }
      if (Array.isArray(output.dots)) {
        allDots.push(...output.dots);
      }
      if (Array.isArray(output.floatingLabels)) {
        allFloatingLabels.push(...output.floatingLabels);
      }
      if (Array.isArray(output.fills)) {
        allFills.push(...output.fills);
      }
      if (Array.isArray(output.wicks)) {
        allWicks.push(...output.wicks);
      }
      if (Array.isArray(output.velocityBars)) {
        allVelocityBars.push(...output.velocityBars);
      }
      if (output.barColors instanceof Map && output.barColors.size > 0) {
        if (!mergedBarColors) mergedBarColors = new Map();
        for (const [t, c] of output.barColors.entries()) {
          mergedBarColors.set(t, c);
        }
      }
      if (output.dashboardData) {
        dashboardData = output.dashboardData;
      }
      if (output.matrixData) {
        matrixData = output.matrixData;
      }
      if (output.swingHighwayData) {
        swingHighwayData = output.swingHighwayData;
      }
      if (output.redBarBiasData) {
        redBarBiasData = output.redBarBiasData;
      }
    }

    const isStyledLines = isCanvasMode && effectiveStyle !== 'classic' && effectiveStyle !== 'minimal_hairline';
    if (
      allZones.length > 0 ||
      allFills.length > 0 ||
      allWicks.length > 0 ||
      allVelocityBars.length > 0 ||
      allSignals.length > 0 ||
      allDots.length > 0 ||
      allFloatingLabels.length > 0 ||
      (isStyledLines && allLines.length > 0)
    ) {
      this.primitive = new OverlayZonePrimitive();
      this.primitive.setOverlays(allZones, allFills, allWicks, allVelocityBars, allLines, effectiveStyle, allSignals, allDots, allFloatingLabels);
      this.primitiveSeries = mainSeries;
      if (typeof mainSeries.attachPrimitive === 'function') {
        mainSeries.attachPrimitive(this.primitive);
      }
    }

    // Lightweight Charts requires markers sorted ascending by time
    allMarkers.sort((a, b) => a.time - b.time);
    mainSeries.setMarkers(allMarkers);

    return { barColors: mergedBarColors, dashboardData, matrixData, swingHighwayData, redBarBiasData };
  }

  getLegendValue(instanceKey, time) {
    const result = this.getIndicatorResult(instanceKey);
    if (!result) return null;
    if (time != null && result.legendMap?.has(time)) {
      return result.legendMap.get(time);
    }
    return result.latestSummary || null;
  }

  getIndicatorResult(instanceKey) {
    if (!instanceKey) return null;
    if (this.computedResults.has(instanceKey)) {
      return this.computedResults.get(instanceKey);
    }
    for (const [k, val] of this.computedResults.entries()) {
      if (k === instanceKey || k.startsWith(`${instanceKey}__`)) {
        return val;
      }
    }
    return null;
  }
}
