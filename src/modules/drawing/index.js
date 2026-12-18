/**
 * TradingView-Style Auto-Hide Drawing Toolbar & Canvas Primitives
 *
 * Tools supported:
 *   - cursor          : Select, move & resize drawings
 *   - measure         : Price / % / Bars / Time ruler
 *   - long_position   : Long Risk/Reward entry, target & stop zone
 *   - short_position  : Short Risk/Reward entry, target & stop zone
 *   - rectangle       : Highlight zone box
 *   - horizontal_ray  : Anchor -> right-edge ray with price tag
 *   - horizontal_line : Full-width price level with price tag
 *   - fib_retracement : Classic 0..1 Fibonacci retracement bands & levels
 *   - parallel_channel: 3-point parallel trendline channel with median line
 */

import { ICONS } from '../../core/icons.js';

const STORAGE_DRAWINGS_KEY = 'devansh_drawings_v1';
const STORAGE_FIB_SETTINGS_KEY = 'devansh_fib_settings_v1';
const STORAGE_TEXT_SETTINGS_KEY = 'devansh_text_settings_v1';

const DEFAULT_TEXT_SETTINGS = {
  color: '',
  fontSize: 14,
  bold: false,
  italic: false,
  align: 'left',
  showBg: false,
  bgColor: '#1e293b',
  bgOpacity: 0.72,
  showBorder: false,
  borderColor: '#2962ff',
};

function cloneTextSettings(cfg) {
  const base = cfg && typeof cfg === 'object' ? cfg : DEFAULT_TEXT_SETTINGS;
  return {
    color: typeof base.color === 'string' ? base.color : '',
    fontSize: Number.isFinite(Number(base.fontSize))
      ? Math.max(10, Math.min(48, Number(base.fontSize)))
      : 14,
    bold: Boolean(base.bold),
    italic: Boolean(base.italic),
    align: base.align === 'center' || base.align === 'right' ? base.align : 'left',
    showBg: Boolean(base.showBg),
    bgColor: typeof base.bgColor === 'string' && base.bgColor ? base.bgColor : '#1e293b',
    bgOpacity: Number.isFinite(Number(base.bgOpacity))
      ? Math.max(0.05, Math.min(1, Number(base.bgOpacity)))
      : 0.72,
    showBorder: Boolean(base.showBorder),
    borderColor: typeof base.borderColor === 'string' && base.borderColor ? base.borderColor : '#2962ff',
  };
}

function loadSavedTextSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_TEXT_SETTINGS_KEY);
    if (!raw) return cloneTextSettings(DEFAULT_TEXT_SETTINGS);
    return cloneTextSettings({ ...DEFAULT_TEXT_SETTINGS, ...(JSON.parse(raw) || {}) });
  } catch {
    return cloneTextSettings(DEFAULT_TEXT_SETTINGS);
  }
}

function saveTextSettings(cfg) {
  try {
    localStorage.setItem(STORAGE_TEXT_SETTINGS_KEY, JSON.stringify(cloneTextSettings(cfg)));
  } catch {
    // Ignore quota errors
  }
}

const DEFAULT_FIB_SETTINGS = {
  levels: [
    { ratio: 0, color: '#787b86', enabled: false },
    { ratio: 0.236, color: '#f23645', enabled: false },
    { ratio: 0.382, color: '#ff9800', enabled: false },
    { ratio: 0.44, color: '#06b6d4', enabled: true },
    { ratio: 0.5, color: '#10b981', enabled: true },
    { ratio: 0.56, color: '#f59e0b', enabled: true },
    { ratio: 0.618, color: '#089981', enabled: false },
    { ratio: 0.786, color: '#00bcd4', enabled: false },
    { ratio: 1, color: '#2962ff', enabled: false },
    { ratio: 1.272, color: '#a855f7', enabled: false },
    { ratio: 1.618, color: '#ec4899', enabled: false },
  ],
  showTrendLine: true,
  showPrices: false,
  showLabels: false,
  extendLeft: false,
  extendRight: false,
  reverse: false,
  bgOpacity: 0.11,
  lineWidth: 1.5,
  lineStyle: 'solid',
  schemaVersion: 2,
};

function cloneFibSettings(cfg) {
  const base = cfg && typeof cfg === 'object' ? cfg : DEFAULT_FIB_SETTINGS;
  const levels = Array.isArray(base.levels) && base.levels.length > 0
    ? base.levels.map((l) => ({
        ratio: Number.isFinite(Number(l?.ratio)) ? Number(l.ratio) : 0,
        color: typeof l?.color === 'string' && l.color ? l.color : '#06b6d4',
        enabled: l?.enabled !== false,
      }))
    : DEFAULT_FIB_SETTINGS.levels.map((l) => ({ ...l }));
  return {
    levels,
    showTrendLine: base.showTrendLine !== false,
    showPrices: base.showPrices === true,
    showLabels: base.showLabels === true,
    extendLeft: Boolean(base.extendLeft),
    extendRight: Boolean(base.extendRight),
    reverse: Boolean(base.reverse),
    bgOpacity: Number.isFinite(Number(base.bgOpacity))
      ? Math.max(0, Math.min(0.45, Number(base.bgOpacity)))
      : 0.11,
    lineWidth: Number.isFinite(Number(base.lineWidth))
      ? Math.max(0.8, Math.min(4, Number(base.lineWidth)))
      : 1.5,
    lineStyle: base.lineStyle === 'dashed' || base.lineStyle === 'dotted' ? base.lineStyle : 'solid',
    schemaVersion: 2,
  };
}

function loadSavedFibSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_FIB_SETTINGS_KEY);
    if (!raw) return cloneFibSettings(DEFAULT_FIB_SETTINGS);
    const parsed = JSON.parse(raw);
    const needsMigration = !(Number(parsed?.schemaVersion) >= 2);
    const merged = { ...DEFAULT_FIB_SETTINGS, ...(parsed || {}) };
    if (needsMigration) {
      merged.showLabels = false;
      merged.showPrices = false;
      merged.schemaVersion = 2;
    }
    const normalized = cloneFibSettings(merged);
    if (needsMigration) {
      saveFibSettings(normalized);
    }
    return normalized;
  } catch {
    return cloneFibSettings(DEFAULT_FIB_SETTINGS);
  }
}

function saveFibSettings(cfg) {
  try {
    localStorage.setItem(STORAGE_FIB_SETTINGS_KEY, JSON.stringify(cloneFibSettings(cfg)));
  } catch {
    // Ignore quota errors
  }
}

const QUICK_DRAW_COLORS = [
  '#2962ff',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#a855f7',
];

const TOOL_LABELS = {
  cursor: 'Cursor',
  measure: 'Measure',
  long_position: 'Long Position',
  short_position: 'Short Position',
  rectangle: 'Rectangle',
  horizontal_ray: 'Horizontal Ray',
  horizontal_line: 'Horizontal Line',
  fib_retracement: 'Fib Retracement',
  parallel_channel: 'Parallel Channel',
  text_box: 'Text',
};

function uid() {
  return `drw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function parseColor(colorStr) {
  if (!colorStr || typeof colorStr !== 'string') return { r: 41, g: 98, b: 255 };
  const t = colorStr.trim();
  if (t.startsWith('#')) {
    const clean = t.slice(1);
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    if (Number.isFinite(num)) {
      return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
    }
  }
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(t);
  if (m) return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  return { r: 41, g: 98, b: 255 };
}

function withAlpha(colorStr, alpha) {
  const { r, g, b } = parseColor(colorStr);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function formatNum(v) {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  const dec = abs >= 100 ? 2 : abs >= 1 ? 2 : 4;
  return v.toLocaleString('en-US', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 24) return remM ? `${hrs}h ${remM}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  return remH ? `${days}d ${remH}h` : `${days}d`;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function drawHandle(ctx, x, y, isHovered = false) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, isHovered ? 6.5 : 5.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#2962ff';
  ctx.stroke();
  ctx.restore();
}

function drawPillLabel(ctx, text, x, y, bgColor, textColor = '#ffffff', align = 'left') {
  ctx.save();
  ctx.font = '600 11px "JetBrains Mono", monospace';
  const metrics = ctx.measureText(text);
  const padX = 7;
  const boxW = Math.ceil(metrics.width + padX * 2);
  const boxH = 19;
  let bx = x;
  if (align === 'center') bx = x - boxW / 2;
  else if (align === 'right') bx = x - boxW;
  const by = y - boxH / 2;

  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, boxW, boxH, 4);
  } else {
    ctx.rect(bx, by, boxW, boxH);
  }
  ctx.fillStyle = bgColor;
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, bx + padX, y + 0.5);
  ctx.restore();
}

let _sharedMeasureCtx = null;
function getMeasureCtx() {
  if (_sharedMeasureCtx) return _sharedMeasureCtx;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    _sharedMeasureCtx = c.getContext('2d');
  }
  return _sharedMeasureCtx;
}

function computeTextBoxLayout(ctx, d, cx, cy) {
  const fontSize = Number.isFinite(Number(d.fontSize))
    ? Math.max(10, Math.min(48, Number(d.fontSize)))
    : 14;
  const fontStr = `${d.italic ? 'italic ' : ''}${d.bold ? '700' : '400'} ${fontSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
  const rawText = typeof d.text === 'string' && d.text.length > 0 ? d.text : 'Add text';
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const lineHeight = Math.round(fontSize * 1.38);
  const padX = d.showBg || d.showBorder ? 11 : 8;
  const padY = d.showBg || d.showBorder ? 7 : 5;

  const mCtx = ctx || getMeasureCtx();
  let maxLineW = 48;
  if (mCtx) {
    mCtx.save();
    mCtx.font = fontStr;
    for (const line of lines) {
      const w = mCtx.measureText(line || ' ').width;
      if (w > maxLineW) maxLineW = w;
    }
    mCtx.restore();
  }

  const boxW = Math.ceil(maxLineW + padX * 2);
  const boxH = Math.ceil(lines.length * lineHeight + padY * 2);
  const bx = cx - boxW / 2;
  const by = cy - boxH / 2;
  return {
    cx,
    cy,
    bx,
    by,
    boxW,
    boxH,
    padX,
    padY,
    fontSize,
    lineHeight,
    fontStr,
    lines,
    isPlaceholder: !d.text || !d.text.trim(),
  };
}

class DrawingToolsPrimitive {
  constructor(manager) {
    this._manager = manager;
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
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

  paneViews() {
    if (!this._chart || !this._series) return [];
    const manager = this._manager;
    const chart = this._chart;
    const series = this._series;

    return [
      {
        zOrder: () => 'top',
        renderer: () => ({
          draw: (target) => {
            const list = manager.drawingsVisible ? manager.getRenderList() : [];
            const reticle = manager.getPlacementReticle?.() || null;
            if (list.length === 0 && !reticle) return;

            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const timeScale = chart.timeScale();
              const W = mediaSize?.width || 1200;
              const H = mediaSize?.height || 700;

              for (const item of list) {
                if (!item || item.visible === false) continue;
                const isSelected = item.id === manager.selectedId;
                const isHovered = item.id === manager.hoveredId;
                this._renderDrawing(ctx, timeScale, series, W, H, item, isSelected, isHovered);
              }

              if (reticle) {
                this._renderPlacementReticle(ctx, timeScale, series, W, H, reticle);
              }
            });
          },
        }),
      },
    ];
  }

  _toPx(timeScale, series, pt) {
    if (!pt || !Number.isFinite(pt.logical) || !Number.isFinite(pt.price)) return null;
    const x = timeScale.logicalToCoordinate(pt.logical);
    const y = series.priceToCoordinate(pt.price);
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
  }

  _renderPlacementReticle(ctx, timeScale, series, W, H, reticle) {
    const snappedPx = reticle.anchor ? this._toPx(timeScale, series, reticle.anchor) : null;
    const hx = snappedPx ? snappedPx.x : reticle.x;
    const hy = snappedPx ? snappedPx.y : reticle.y;
    if (!Number.isFinite(hx) || !Number.isFinite(hy)) return;

    const { isDark, accentColor } = this._manager.getThemeColors();
    const guideCol = accentColor || '#2962ff';

    ctx.save();

    // 1. Vertical & Horizontal Dashed Guide Crosshair Lines
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = withAlpha(guideCol, isDark ? 0.72 : 0.68);
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx, H);
    ctx.moveTo(0, hy);
    ctx.lineTo(W, hy);
    ctx.stroke();

    // Extra subtle preview emphasis for full-width line or right-ray before first click
    if (reticle.showRayPreview) {
      ctx.setLineDash([]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = withAlpha(guideCol, 0.55);
      ctx.beginPath();
      ctx.moveTo(reticle.tool === 'horizontal_line' ? 0 : hx, hy);
      ctx.lineTo(W, hy);
      ctx.stroke();
    }
    ctx.restore();

    // 2. TradingView-style Center Target Dot + Halo Ring
    ctx.beginPath();
    ctx.arc(hx, hy, 9, 0, Math.PI * 2);
    ctx.fillStyle = withAlpha(guideCol, 0.18);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(hx, hy, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = guideCol;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hx, hy, 1.9, 0, Math.PI * 2);
    ctx.fillStyle = guideCol;
    ctx.fill();

    // 3. Live Price Pill on Right Edge
    if (reticle.anchor && Number.isFinite(reticle.anchor.price)) {
      drawPillLabel(ctx, formatNum(reticle.anchor.price), W - 6, hy, guideCol, '#ffffff', 'right');
    }

    ctx.restore();
  }

  _renderDrawing(ctx, timeScale, series, W, H, d, isSelected, isHovered) {
    const { upColor, downColor, isDark, accentColor } = this._manager.getThemeColors();
    const bars = this._manager.getBars();
    const realTimeMap = this._manager.getRealTimeMap();
    const strokeCol = d.color || accentColor || '#2962ff';

    ctx.save();

    if (d.type === 'horizontal_line') {
      const y = series.priceToCoordinate(d.p1.price);
      if (y == null) {
        ctx.restore();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.lineWidth = isSelected || isHovered ? 2 : 1.5;
      ctx.strokeStyle = strokeCol;
      ctx.stroke();

      drawPillLabel(ctx, formatNum(d.p1.price), W - 6, y, strokeCol, '#ffffff', 'right');
      if (isSelected || isHovered) {
        drawHandle(ctx, W * 0.5, y, isHovered);
      }
      ctx.restore();
      return;
    }

    if (d.type === 'horizontal_ray') {
      const p1 = this._toPx(timeScale, series, d.p1);
      if (!p1) {
        ctx.restore();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(W, p1.y);
      ctx.lineWidth = isSelected || isHovered ? 2 : 1.5;
      ctx.strokeStyle = strokeCol;
      ctx.stroke();

      drawPillLabel(ctx, formatNum(d.p1.price), W - 6, p1.y, strokeCol, '#ffffff', 'right');
      drawHandle(ctx, p1.x, p1.y, isSelected || isHovered);
      ctx.restore();
      return;
    }

    if (d.type === 'rectangle') {
      const p1 = this._toPx(timeScale, series, d.p1);
      const p2 = this._toPx(timeScale, series, d.p2);
      if (!p1 || !p2) {
        ctx.restore();
        return;
      }
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.max(2, Math.abs(p2.x - p1.x));
      const rh = Math.max(2, Math.abs(p2.y - p1.y));

      ctx.fillStyle = withAlpha(strokeCol, isSelected ? 0.2 : 0.14);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.lineWidth = isSelected || isHovered ? 2 : 1.5;
      ctx.strokeStyle = strokeCol;
      ctx.strokeRect(rx, ry, rw, rh);

      if (isSelected || isHovered || d._isPreview) {
        drawHandle(ctx, p1.x, p1.y);
        drawHandle(ctx, p2.x, p1.y);
        drawHandle(ctx, p2.x, p2.y);
        drawHandle(ctx, p1.x, p2.y);
      }
      ctx.restore();
      return;
    }

    if (d.type === 'measure') {
      const p1 = this._toPx(timeScale, series, d.p1);
      const p2 = this._toPx(timeScale, series, d.p2);
      if (!p1 || !p2) {
        ctx.restore();
        return;
      }
      const isUp = d.p2.price >= d.p1.price;
      const col = isUp ? upColor : downColor;
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.max(1, Math.abs(p2.x - p1.x));
      const rh = Math.max(1, Math.abs(p2.y - p1.y));

      ctx.fillStyle = withAlpha(col, 0.16);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = withAlpha(col, 0.85);
      ctx.strokeRect(rx, ry, rw, rh);

      // Center crosshair arrows inside measurement box
      const midX = rx + rw / 2;
      const midY = ry + rh / 2;
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(rx, midY);
      ctx.lineTo(rx + rw, midY);
      ctx.moveTo(midX, ry);
      ctx.lineTo(midX, ry + rh);
      ctx.stroke();
      ctx.restore();

      // Compute price delta, %, bars & duration
      const pDiff = d.p2.price - d.p1.price;
      const pct = d.p1.price !== 0 ? (pDiff / Math.abs(d.p1.price)) * 100 : 0;
      const sign = pDiff >= 0 ? '+' : '';
      const barCount = Math.abs(Math.round(d.p2.logical) - Math.round(d.p1.logical));

      let timeSpanStr = '';
      if (bars.length > 1) {
        const i1 = Math.max(0, Math.min(bars.length - 1, Math.round(d.p1.logical)));
        const i2 = Math.max(0, Math.min(bars.length - 1, Math.round(d.p2.logical)));
        const t1 = realTimeMap.get(bars[i1].time) ?? bars[i1].realTime ?? bars[i1].time;
        const t2 = realTimeMap.get(bars[i2].time) ?? bars[i2].realTime ?? bars[i2].time;
        if (Number.isFinite(t1) && Number.isFinite(t2)) {
          timeSpanStr = formatDuration(Math.abs(t2 - t1));
        }
      }

      const line1 = `${sign}${formatNum(pDiff)} (${sign}${pct.toFixed(2)}%)`;
      const line2 = timeSpanStr ? `${barCount} bars · ${timeSpanStr}` : `${barCount} bars`;

      ctx.font = '700 11.5px "JetBrains Mono", monospace';
      const w1 = ctx.measureText(line1).width;
      ctx.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
      const w2 = ctx.measureText(line2).width;
      const cardW = Math.max(w1, w2) + 20;
      const cardH = 42;

      let cx = midX - cardW / 2;
      let cy = isUp ? ry - cardH - 8 : ry + rh + 8;
      if (cy < 10) cy = ry + rh + 8;
      if (cy + cardH > H - 10) cy = Math.max(10, ry - cardH - 8);
      cx = Math.max(8, Math.min(W - cardW - 8, cx));

      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(cx, cy, cardW, cardH, 7);
      else ctx.rect(cx, cy, cardW, cardH);
      ctx.fillStyle = col;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 11.5px "JetBrains Mono", monospace';
      ctx.fillText(line1, cx + cardW / 2, cy + 14);
      ctx.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(line2, cx + cardW / 2, cy + 29);

      if (isSelected || isHovered || d._isPreview) {
        drawHandle(ctx, p1.x, p1.y, isSelected);
        drawHandle(ctx, p2.x, p1.y, isSelected);
        drawHandle(ctx, p2.x, p2.y, isSelected);
        drawHandle(ctx, p1.x, p2.y, isSelected);
      }

      ctx.restore();
      return;
    }

    if (d.type === 'long_position' || d.type === 'short_position') {
      const isLong = d.type === 'long_position';
      const x1 = timeScale.logicalToCoordinate(d.p1.logical);
      const x2Raw = timeScale.logicalToCoordinate(d.p2.logical);
      const yEntry = series.priceToCoordinate(d.p1.price);
      const yTp = series.priceToCoordinate(d.targetPrice);
      const ySl = series.priceToCoordinate(d.stopPrice);
      if (x1 == null || x2Raw == null || yEntry == null || yTp == null || ySl == null) {
        ctx.restore();
        return;
      }

      const leftX = Math.min(x1, x2Raw);
      const rightX = Math.max(leftX + 18, Math.max(x1, x2Raw));
      const boxW = rightX - leftX;
      const midX = leftX + boxW / 2;

      // Profit zone
      const tpTop = Math.min(yEntry, yTp);
      const tpH = Math.max(2, Math.abs(yEntry - yTp));
      ctx.fillStyle = withAlpha(upColor, 0.22);
      ctx.fillRect(leftX, tpTop, boxW, tpH);
      ctx.strokeStyle = withAlpha(upColor, 0.9);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(leftX, yTp);
      ctx.lineTo(rightX, yTp);
      ctx.stroke();

      // Stop loss zone
      const slTop = Math.min(yEntry, ySl);
      const slH = Math.max(2, Math.abs(ySl - yEntry));
      ctx.fillStyle = withAlpha(downColor, 0.22);
      ctx.fillRect(leftX, slTop, boxW, slH);
      ctx.strokeStyle = withAlpha(downColor, 0.9);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(leftX, ySl);
      ctx.lineTo(rightX, ySl);
      ctx.stroke();

      // Entry center line
      ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.85)' : 'rgba(15,23,42,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(leftX, yEntry);
      ctx.lineTo(rightX, yEntry);
      ctx.stroke();

      // Calculate R:R and percentages
      const entryP = d.p1.price;
      const reward = Math.abs(d.targetPrice - entryP);
      const risk = Math.max(0.00001, Math.abs(entryP - d.stopPrice));
      const rr = reward / risk;
      const tpPct = entryP !== 0 ? (reward / Math.abs(entryP)) * 100 : 0;
      const slPct = entryP !== 0 ? (risk / Math.abs(entryP)) * 100 : 0;

      const tpText = `Target: ${formatNum(reward)} (${tpPct.toFixed(2)}%)`;
      const slText = `Stop: ${formatNum(risk)} (${slPct.toFixed(2)}%)`;
      const rrText = `R:R ${rr.toFixed(2)}`;

      if (boxW >= 42) {
        drawPillLabel(ctx, tpText, midX, isLong ? yTp - 12 : yTp + 12, upColor, '#ffffff', 'center');
        drawPillLabel(ctx, slText, midX, isLong ? ySl + 12 : ySl - 12, downColor, '#ffffff', 'center');
        drawPillLabel(
          ctx,
          rrText,
          midX,
          yEntry,
          isDark ? 'rgba(15,23,42,0.92)' : 'rgba(15,23,42,0.88)',
          '#ffffff',
          'center'
        );
      }

      if (isSelected || isHovered || d._isPreview) {
        drawPillLabel(ctx, formatNum(d.targetPrice), rightX + 6, yTp, upColor, '#ffffff', 'left');
        drawPillLabel(ctx, formatNum(entryP), rightX + 6, yEntry, '#475569', '#ffffff', 'left');
        drawPillLabel(ctx, formatNum(d.stopPrice), rightX + 6, ySl, downColor, '#ffffff', 'left');
        drawHandle(ctx, midX, yTp, isSelected);
        drawHandle(ctx, midX, ySl, isSelected);
        drawHandle(ctx, leftX, yEntry, isSelected);
        drawHandle(ctx, rightX, yEntry, isSelected);
        drawHandle(ctx, rightX, yTp, isSelected);
        drawHandle(ctx, rightX, ySl, isSelected);
      }

      ctx.restore();
      return;
    }

    if (d.type === 'text_box') {
      const p1 = this._toPx(timeScale, series, d.p1);
      if (!p1) {
        ctx.restore();
        return;
      }

      const layout = computeTextBoxLayout(ctx, d, p1.x, p1.y);
      const { bx, by, boxW, boxH, padX, padY, lineHeight, fontStr, lines, isPlaceholder } = layout;
      const defaultInk = isDark ? '#e2e8f0' : '#131722';
      const textColor = d.color || defaultInk;

      // Optional TradingView Background Fill
      if (d.showBg) {
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, boxW, boxH, 5);
        else ctx.rect(bx, by, boxW, boxH);
        const bgCol = d.bgColor || (isDark ? '#1e293b' : '#f1f5f9');
        const bgAlpha = Number.isFinite(Number(d.bgOpacity)) ? Number(d.bgOpacity) : 0.72;
        ctx.fillStyle = withAlpha(bgCol, bgAlpha);
        ctx.fill();
      }

      // Optional TradingView Border
      if (d.showBorder) {
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, boxW, boxH, 5);
        else ctx.rect(bx, by, boxW, boxH);
        ctx.lineWidth = 1.35;
        ctx.strokeStyle = d.borderColor || d.color || '#2962ff';
        ctx.stroke();
      }

      // Selection / Hover Frame (TradingView-style subtle dashed frame + 4 corner dots)
      if (isSelected || isHovered || d._isPreview) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = isSelected ? '#2962ff' : withAlpha('#2962ff', 0.65);
        ctx.strokeRect(bx - 1, by - 1, boxW + 2, boxH + 2);
        ctx.restore();
      }

      // Multi-line Text Rendering
      ctx.font = fontStr;
      ctx.fillStyle = isPlaceholder ? withAlpha(textColor, 0.48) : textColor;
      ctx.textBaseline = 'middle';
      const align = d.align === 'center' || d.align === 'right' ? d.align : 'left';
      ctx.textAlign = align;
      const drawX =
        align === 'center'
          ? bx + boxW / 2
          : align === 'right'
            ? bx + boxW - padX
            : bx + padX;

      for (let i = 0; i < lines.length; i++) {
        const lineY = by + padY + lineHeight * (i + 0.5);
        ctx.fillText(lines[i], drawX, lineY);
      }

      if (isSelected || isHovered || d._isPreview) {
        drawHandle(ctx, bx, by, isSelected);
        drawHandle(ctx, bx + boxW, by, isSelected);
        drawHandle(ctx, bx + boxW, by + boxH, isSelected);
        drawHandle(ctx, bx, by + boxH, isSelected);
      }

      ctx.restore();
      return;
    }

    if (d.type === 'fib_retracement') {
      const p1 = this._toPx(timeScale, series, d.p1);
      const p2 = this._toPx(timeScale, series, d.p2);
      if (!p1 || !p2) {
        ctx.restore();
        return;
      }

      const fibCfg = d.fibSettings || this._manager.getFibDefaults?.() || DEFAULT_FIB_SETTINGS;
      const leftX = Math.min(p1.x, p2.x);
      const rightX = Math.max(leftX + 36, Math.max(p1.x, p2.x));
      const drawLeftX = fibCfg.extendLeft ? 0 : leftX;
      const drawRightX = fibCfg.extendRight ? W : rightX;
      const priceRange = d.p2.price - d.p1.price;

      // Dashed diagonal trendline between A and B
      if (fibCfg.showTrendLine !== false) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.45)' : 'rgba(15,23,42,0.45)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }

      const activeLevels = (fibCfg.levels || [])
        .filter((lvl) => lvl && lvl.enabled !== false && Number.isFinite(Number(lvl.ratio)))
        .map((lvl) => ({
          ratio: Number(lvl.ratio),
          color: lvl.color || '#06b6d4',
        }))
        .sort((a, b) => a.ratio - b.ratio);

      const levelCoords = activeLevels
        .map((lvl) => {
          const lvlPrice = fibCfg.reverse
            ? d.p1.price + priceRange * lvl.ratio
            : d.p2.price - priceRange * lvl.ratio;
          const y = series.priceToCoordinate(lvlPrice);
          return { ...lvl, price: lvlPrice, y };
        })
        .filter((l) => l.y != null && Number.isFinite(l.y));

      // Shaded bands between consecutive enabled levels
      const bgAlpha = Number.isFinite(Number(fibCfg.bgOpacity)) ? Number(fibCfg.bgOpacity) : 0.11;
      if (bgAlpha > 0) {
        for (let i = 0; i < levelCoords.length - 1; i++) {
          const a = levelCoords[i];
          const b = levelCoords[i + 1];
          ctx.fillStyle = withAlpha(b.color, bgAlpha);
          ctx.fillRect(drawLeftX, Math.min(a.y, b.y), drawRightX - drawLeftX, Math.abs(b.y - a.y));
        }
      }

      // Level lines & crisp non-overlapping labels
      const lineW = Number.isFinite(Number(fibCfg.lineWidth)) ? Number(fibCfg.lineWidth) : 1.5;
      const lineStyle = fibCfg.lineStyle || 'solid';
      const lineDash = lineStyle === 'dashed' ? [6, 4] : lineStyle === 'dotted' ? [2, 2.5] : [];
      const showLabels = fibCfg.showLabels === true;
      const showPrices = fibCfg.showPrices === true;
      const placedLeftY = [];
      const placedRightY = [];

      for (const lvl of levelCoords) {
        ctx.beginPath();
        ctx.setLineDash(lineDash);
        ctx.moveTo(drawLeftX, lvl.y);
        ctx.lineTo(drawRightX, lvl.y);
        ctx.strokeStyle = lvl.color;
        ctx.lineWidth = lineW;
        ctx.stroke();
        ctx.setLineDash([]);

        if (showLabels || showPrices) {
          const labelParts = [];
          if (showLabels) labelParts.push(String(lvl.ratio));
          if (showPrices) labelParts.push(`(${formatNum(lvl.price)})`);
          const labelTxt = labelParts.join(' ');

          ctx.font = '600 10.5px "JetBrains Mono", monospace';
          ctx.fillStyle = lvl.color;
          ctx.textBaseline = 'bottom';

          const leftOverlap = placedLeftY.some((py) => Math.abs(py - lvl.y) < 13);
          if (!leftOverlap || drawRightX - drawLeftX < 90) {
            ctx.textAlign = 'left';
            ctx.fillText(labelTxt, Math.max(4, drawLeftX + 5), lvl.y - 2);
            placedLeftY.push(lvl.y);
          } else if (!placedRightY.some((py) => Math.abs(py - lvl.y) < 13)) {
            ctx.textAlign = 'right';
            ctx.fillText(labelTxt, Math.min(W - 4, drawRightX - 5), lvl.y - 2);
            placedRightY.push(lvl.y);
          } else {
            ctx.textAlign = 'left';
            ctx.fillText(labelTxt, Math.max(4, drawLeftX + 5), lvl.y - 2);
          }
        }
      }

      if (isSelected || isHovered || d._isPreview) {
        drawHandle(ctx, p1.x, p1.y);
        drawHandle(ctx, p2.x, p2.y);
      }

      ctx.restore();
      return;
    }

    if (d.type === 'parallel_channel') {
      const p1 = this._toPx(timeScale, series, d.p1);
      const p2 = this._toPx(timeScale, series, d.p2);
      if (!p1 || !p2) {
        ctx.restore();
        return;
      }

      const dPrice = Number(d.offsetPrice) || 0;
      const p1b = this._toPx(timeScale, series, {
        logical: d.p1.logical,
        price: d.p1.price + dPrice,
      });
      const p2b = this._toPx(timeScale, series, {
        logical: d.p2.logical,
        price: d.p2.price + dPrice,
      });

      if (!p1b || !p2b) {
        ctx.restore();
        return;
      }

      // Fill polygon between parallel lines
      if (Math.abs(dPrice) > 1e-9) {
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p2b.x, p2b.y);
        ctx.lineTo(p1b.x, p1b.y);
        ctx.closePath();
        ctx.fillStyle = withAlpha(strokeCol, isSelected ? 0.19 : 0.13);
        ctx.fill();

        // Dashed 50% median line
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = withAlpha(strokeCol, 0.72);
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo((p1.x + p1b.x) / 2, (p1.y + p1b.y) / 2);
        ctx.lineTo((p2.x + p2b.x) / 2, (p2.y + p2b.y) / 2);
        ctx.stroke();
        ctx.restore();
      }

      // Primary Line & Parallel Line
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = isSelected || isHovered ? 2 : 1.6;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      if (Math.abs(dPrice) > 1e-9) {
        ctx.beginPath();
        ctx.moveTo(p1b.x, p1b.y);
        ctx.lineTo(p2b.x, p2b.y);
        ctx.stroke();
      }

      if (isSelected || isHovered || d._isPreview) {
        drawHandle(ctx, p1.x, p1.y);
        drawHandle(ctx, p2.x, p2.y);
        if (Math.abs(dPrice) > 1e-9) {
          drawHandle(ctx, (p1b.x + p2b.x) / 2, (p1b.y + p2b.y) / 2);
        }
      }

      ctx.restore();
    }
  }
}

export function createDrawingManager({
  container,
  toolbarShell,
  getChart,
  getSeries,
  getBars,
  getRealTimeMap,
  getBoxSize,
  getThemeMeta,
  getContextKey,
}) {
  let drawingsByCtx = loadAllDrawings();
  let activeTool = 'cursor';
  let magnetEnabled = false;
  let drawingsVisible = true;
  let isPinned = false;
  let isOpen = false;
  let hideTimer = null;

  let selectedId = null;
  let hoveredId = null;
  let transientMeasure = null;
  let draft = null; // In-progress multi-click drawing
  let dragState = null; // Active move/resize drag in cursor mode
  let placementReticle = null; // Pre-click crosshair + center dot while drawing tool is active
  let lastPointerLocal = null; // Last known cursor position over chart container
  let touchAimConfirmed = false; // Touch: true once user has moved/tapped to position target dot
  let touchDragCtx = null; // Active touch/pen gesture tracking for aim vs confirm tap
  let mouseMovedSinceTool = false; // Mouse: true once cursor moves on chart after selecting tool
  let scrollLocked = false;
  let globalFibSettings = loadSavedFibSettings();
  let globalTextSettings = loadSavedTextSettings();
  let activeTextEditorCleanup = null;

  const primitive = new DrawingToolsPrimitive({
    get drawingsVisible() {
      return drawingsVisible;
    },
    get selectedId() {
      return selectedId;
    },
    get hoveredId() {
      return hoveredId;
    },
    getFibDefaults() {
      return globalFibSettings;
    },
    getPlacementReticle() {
      if (activeTool === 'cursor' || dragState) return null;
      return placementReticle;
    },
    getRenderList() {
      const list = [...getCurrentDrawings()];
      if (transientMeasure) list.push(transientMeasure);
      if (draft) list.push({ ...draft, _isPreview: true });
      return list;
    },
    getBars: () => getBars() || [],
    getRealTimeMap: () => getRealTimeMap() || new Map(),
    getThemeColors: () => {
      const m = getThemeMeta?.() || {};
      return {
        upColor: m.upColor || '#06b6d4',
        downColor: m.downColor || '#ea580c',
        isDark: m.isDark !== false,
        accentColor: m.accent || '#2962ff',
      };
    },
  });

  function loadAllDrawings() {
    try {
      const raw = localStorage.getItem(STORAGE_DRAWINGS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== 'object') return {};
      let migrated = false;
      for (const list of Object.values(parsed)) {
        if (!Array.isArray(list)) continue;
        for (const d of list) {
          if (d?.type === 'fib_retracement' && d.fibSettings && !(Number(d.fibSettings.schemaVersion) >= 2)) {
            d.fibSettings = cloneFibSettings({
              ...d.fibSettings,
              showLabels: false,
              showPrices: false,
              schemaVersion: 2,
            });
            migrated = true;
          }
        }
      }
      if (migrated) {
        localStorage.setItem(STORAGE_DRAWINGS_KEY, JSON.stringify(parsed));
      }
      return parsed;
    } catch {
      return {};
    }
  }

  function persistDrawings() {
    try {
      localStorage.setItem(STORAGE_DRAWINGS_KEY, JSON.stringify(drawingsByCtx));
    } catch {
      // Ignore quota errors
    }
  }

  function ctxKey() {
    return getContextKey?.() || 'default';
  }

  function getCurrentDrawings() {
    const key = ctxKey();
    if (!Array.isArray(drawingsByCtx[key])) drawingsByCtx[key] = [];
    return drawingsByCtx[key];
  }

  function setChartScrollEnabled(enabled) {
    const chart = getChart?.();
    if (!chart) return;
    if (enabled && !scrollLocked) return;
    if (!enabled && scrollLocked) return;
    scrollLocked = !enabled;
    chart.applyOptions({
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: enabled,
        horzTouchDrag: enabled,
        vertTouchDrag: enabled,
      },
    });
  }

  function attachPrimitive() {
    const series = getSeries?.();
    if (series && typeof series.attachPrimitive === 'function') {
      try {
        series.attachPrimitive(primitive);
      } catch {
        // Already attached
      }
    }
    primitive.requestRedraw();
    updateSelectionBar();
  }

  function pixelToAnchor(x, y) {
    const chart = getChart?.();
    const series = getSeries?.();
    if (!chart || !series) return null;
    const logical = chart.timeScale().coordinateToLogical(x);
    let price = series.coordinateToPrice(y);
    if (logical == null || price == null || !Number.isFinite(logical) || !Number.isFinite(price)) {
      return null;
    }

    let snappedLogical = logical;
    if (magnetEnabled) {
      const bars = getBars?.() || [];
      const idx = Math.max(0, Math.min(bars.length - 1, Math.round(logical)));
      const bar = bars[idx];
      if (bar) {
        const candidates = [bar.open, bar.high, bar.low, bar.close].filter(Number.isFinite);
        let best = price;
        let bestDist = Infinity;
        for (const c of candidates) {
          const d = Math.abs(c - price);
          if (d < bestDist) {
            bestDist = d;
            best = c;
          }
        }
        price = best;
        snappedLogical = idx;
      }
    }

    return { logical: snappedLogical, price };
  }

  function getLocalCoords(clientX, clientY) {
    const rect = container.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  function getDefaultUnitPrice(anchorPrice) {
    const box = Number(getBoxSize?.());
    if (Number.isFinite(box) && box > 0) return box * 2.2;
    const series = getSeries?.();
    const rect = container.getBoundingClientRect();
    if (series && rect.height > 40) {
      const pTop = series.coordinateToPrice(20);
      const pBot = series.coordinateToPrice(rect.height - 20);
      if (Number.isFinite(pTop) && Number.isFinite(pBot) && Math.abs(pTop - pBot) > 0) {
        return Math.abs(pTop - pBot) * 0.08;
      }
    }
    return Math.max(1, Math.abs(anchorPrice) * 0.008);
  }

  // Hit-testing helper for handles of a single drawing
  function hitTestHandlesForDrawing(d, x, y, handleThresh, timeScale, series) {
    if (!d || d.visible === false) return null;

    if (d.type === 'horizontal_ray') {
      const ax = timeScale.logicalToCoordinate(d.p1.logical);
      const ay = series.priceToCoordinate(d.p1.price);
      if (ax != null && ay != null && Math.hypot(x - ax, y - ay) <= handleThresh) {
        return { drawing: d, handle: 'p1' };
      }
    } else if (d.type === 'rectangle' || d.type === 'measure') {
      const x1 = timeScale.logicalToCoordinate(d.p1.logical);
      const y1 = series.priceToCoordinate(d.p1.price);
      const x2 = timeScale.logicalToCoordinate(d.p2.logical);
      const y2 = series.priceToCoordinate(d.p2.price);
      if (x1 != null && y1 != null && x2 != null && y2 != null) {
        if (Math.hypot(x - x1, y - y1) <= handleThresh) return { drawing: d, handle: 'p1' };
        if (Math.hypot(x - x2, y - y2) <= handleThresh) return { drawing: d, handle: 'p2' };
        if (Math.hypot(x - x2, y - y1) <= handleThresh) return { drawing: d, handle: 'tr' };
        if (Math.hypot(x - x1, y - y2) <= handleThresh) return { drawing: d, handle: 'bl' };
      }
    } else if (d.type === 'long_position' || d.type === 'short_position') {
      const x1 = timeScale.logicalToCoordinate(d.p1.logical);
      const x2Raw = timeScale.logicalToCoordinate(d.p2.logical);
      const yEntry = series.priceToCoordinate(d.p1.price);
      const yTp = series.priceToCoordinate(d.targetPrice);
      const ySl = series.priceToCoordinate(d.stopPrice);
      if (x1 != null && x2Raw != null && yEntry != null && yTp != null && ySl != null) {
        const leftX = Math.min(x1, x2Raw);
        const rightX = Math.max(leftX + 18, Math.max(x1, x2Raw));
        const midX = (leftX + rightX) / 2;
        if (Math.hypot(x - rightX, y - yTp) <= handleThresh) return { drawing: d, handle: 'tp_width' };
        if (Math.hypot(x - rightX, y - ySl) <= handleThresh) return { drawing: d, handle: 'sl_width' };
        if (Math.hypot(x - midX, y - yTp) <= handleThresh) return { drawing: d, handle: 'tp' };
        if (Math.hypot(x - midX, y - ySl) <= handleThresh) return { drawing: d, handle: 'sl' };
        if (Math.hypot(x - leftX, y - yEntry) <= handleThresh) return { drawing: d, handle: 'entry' };
        if (Math.hypot(x - rightX, y - yEntry) <= handleThresh) return { drawing: d, handle: 'width' };
        // Also allow dragging anywhere along TP, SL, or Right border
        if (x >= leftX && x <= rightX && Math.abs(y - yTp) <= Math.min(handleThresh, 12)) {
          return { drawing: d, handle: 'tp' };
        }
        if (x >= leftX && x <= rightX && Math.abs(y - ySl) <= Math.min(handleThresh, 12)) {
          return { drawing: d, handle: 'sl' };
        }
        const topY = Math.min(yTp, ySl, yEntry);
        const botY = Math.max(yTp, ySl, yEntry);
        if (y >= topY && y <= botY && Math.abs(x - rightX) <= Math.min(handleThresh, 12)) {
          return { drawing: d, handle: 'width' };
        }
      }
    } else if (d.type === 'fib_retracement') {
      const x1 = timeScale.logicalToCoordinate(d.p1.logical);
      const y1 = series.priceToCoordinate(d.p1.price);
      const x2 = timeScale.logicalToCoordinate(d.p2.logical);
      const y2 = series.priceToCoordinate(d.p2.price);
      if (x1 != null && y1 != null && x2 != null && y2 != null) {
        if (Math.hypot(x - x1, y - y1) <= handleThresh) return { drawing: d, handle: 'p1' };
        if (Math.hypot(x - x2, y - y2) <= handleThresh) return { drawing: d, handle: 'p2' };
      }
    } else if (d.type === 'text_box') {
      const ax = timeScale.logicalToCoordinate(d.p1.logical);
      const ay = series.priceToCoordinate(d.p1.price);
      if (ax != null && ay != null) {
        const { bx, by, boxW, boxH } = computeTextBoxLayout(null, d, ax, ay);
        if (
          Math.hypot(x - bx, y - by) <= handleThresh ||
          Math.hypot(x - (bx + boxW), y - by) <= handleThresh ||
          Math.hypot(x - (bx + boxW), y - (by + boxH)) <= handleThresh ||
          Math.hypot(x - bx, y - (by + boxH)) <= handleThresh
        ) {
          return { drawing: d, handle: 'body' };
        }
      }
    }
    return null;
  }

  // Hit-testing for selection, hover cursor, and handle dragging
  function hitTest(x, y, threshold = 9, isTouch = false) {
    const chart = getChart?.();
    const series = getSeries?.();
    if (!chart || !series || !drawingsVisible) return null;
    const timeScale = chart.timeScale();
    const list = getCurrentDrawings();
    const handleThresh = isTouch ? Math.max(threshold, 26) : threshold + 4;

    // Prioritize handles of currently selected drawing so small boxes/positions can be resized effortlessly
    if (selectedId) {
      const sel = list.find((item) => item.id === selectedId);
      const selHandle = hitTestHandlesForDrawing(sel, x, y, handleThresh, timeScale, series);
      if (selHandle) return selHandle;
    }

    // Check from top-most (last drawn) to bottom
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      if (d.visible === false) continue;

      const handleHit = hitTestHandlesForDrawing(d, x, y, handleThresh, timeScale, series);
      if (handleHit) return handleHit;

      if (d.type === 'horizontal_line') {
        const ly = series.priceToCoordinate(d.p1.price);
        if (ly != null && Math.abs(y - ly) <= threshold) {
          return { drawing: d, handle: 'body' };
        }
      } else if (d.type === 'horizontal_ray') {
        const ax = timeScale.logicalToCoordinate(d.p1.logical);
        const ay = series.priceToCoordinate(d.p1.price);
        if (ax != null && ay != null && x >= ax - threshold && Math.abs(y - ay) <= threshold) {
          return { drawing: d, handle: 'body' };
        }
      } else if (d.type === 'rectangle' || d.type === 'measure') {
        const x1 = timeScale.logicalToCoordinate(d.p1.logical);
        const y1 = series.priceToCoordinate(d.p1.price);
        const x2 = timeScale.logicalToCoordinate(d.p2.logical);
        const y2 = series.priceToCoordinate(d.p2.price);
        if (x1 != null && y1 != null && x2 != null && y2 != null) {
          const rx = Math.min(x1, x2);
          const rw = Math.max(x1, x2);
          const ry = Math.min(y1, y2);
          const rh = Math.max(y1, y2);
          if (x >= rx - 6 && x <= rw + 6 && y >= ry - 6 && y <= rh + 6) {
            return { drawing: d, handle: 'body' };
          }
        }
      } else if (d.type === 'long_position' || d.type === 'short_position') {
        const x1 = timeScale.logicalToCoordinate(d.p1.logical);
        const x2Raw = timeScale.logicalToCoordinate(d.p2.logical);
        const yEntry = series.priceToCoordinate(d.p1.price);
        const yTp = series.priceToCoordinate(d.targetPrice);
        const ySl = series.priceToCoordinate(d.stopPrice);
        if (x1 != null && x2Raw != null && yEntry != null && yTp != null && ySl != null) {
          const leftX = Math.min(x1, x2Raw);
          const rightX = Math.max(leftX + 18, Math.max(x1, x2Raw));
          const topY = Math.min(yTp, ySl, yEntry);
          const botY = Math.max(yTp, ySl, yEntry);
          if (x >= leftX - 4 && x <= rightX + 4 && y >= topY - 4 && y <= botY + 4) {
            return { drawing: d, handle: 'body' };
          }
        }
      } else if (d.type === 'fib_retracement') {
        const x1 = timeScale.logicalToCoordinate(d.p1.logical);
        const y1 = series.priceToCoordinate(d.p1.price);
        const x2 = timeScale.logicalToCoordinate(d.p2.logical);
        const y2 = series.priceToCoordinate(d.p2.price);
        if (x1 != null && y1 != null && x2 != null && y2 != null) {
          const fibCfg = d.fibSettings || globalFibSettings;
          const leftX = Math.min(x1, x2);
          const rightX = Math.max(leftX + 36, Math.max(x1, x2));
          const drawLeftX = fibCfg.extendLeft ? 0 : leftX;
          const drawRightX = fibCfg.extendRight ? (container?.clientWidth || 2000) : rightX;
          const topY = Math.min(y1, y2);
          const botY = Math.max(y1, y2);
          if (x >= leftX && x <= rightX && y >= topY - 8 && y <= botY + 8) {
            return { drawing: d, handle: 'body' };
          }
          // Hit-test along individual active Fib lines (supports extended lines & out-of-range ratios)
          if (x >= drawLeftX && x <= drawRightX) {
            const priceRange = d.p2.price - d.p1.price;
            for (const lvl of fibCfg.levels || []) {
              if (!lvl || lvl.enabled === false) continue;
              const ratio = Number(lvl.ratio);
              if (!Number.isFinite(ratio)) continue;
              const lvlPrice = fibCfg.reverse
                ? d.p1.price + priceRange * ratio
                : d.p2.price - priceRange * ratio;
              const ly = series.priceToCoordinate(lvlPrice);
              if (ly != null && Math.abs(y - ly) <= threshold) {
                return { drawing: d, handle: 'body' };
              }
            }
          }
        }
      } else if (d.type === 'text_box') {
        const ax = timeScale.logicalToCoordinate(d.p1.logical);
        const ay = series.priceToCoordinate(d.p1.price);
        if (ax != null && ay != null) {
          const { bx, by, boxW, boxH } = computeTextBoxLayout(null, d, ax, ay);
          const pad = isTouch ? 12 : 6;
          if (x >= bx - pad && x <= bx + boxW + pad && y >= by - pad && y <= by + boxH + pad) {
            return { drawing: d, handle: 'body' };
          }
        }
      } else if (d.type === 'parallel_channel') {
        const x1 = timeScale.logicalToCoordinate(d.p1.logical);
        const y1 = series.priceToCoordinate(d.p1.price);
        const x2 = timeScale.logicalToCoordinate(d.p2.logical);
        const y2 = series.priceToCoordinate(d.p2.price);
        const dPrice = Number(d.offsetPrice) || 0;
        const y1b = series.priceToCoordinate(d.p1.price + dPrice);
        const y2b = series.priceToCoordinate(d.p2.price + dPrice);
        if (x1 != null && y1 != null && x2 != null && y2 != null && y1b != null && y2b != null) {
          if (
            distToSegment(x, y, x1, y1, x2, y2) <= threshold ||
            distToSegment(x, y, x1, y1b, x2, y2b) <= threshold
          ) {
            return { drawing: d, handle: 'body' };
          }
          const minX = Math.min(x1, x2);
          const maxX = Math.max(x1, x2);
          if (x >= minX && x <= maxX && Math.abs(maxX - minX) > 1) {
            const t = (x - x1) / (x2 - x1);
            const ly1 = y1 + t * (y2 - y1);
            const ly2 = y1b + t * (y2b - y1b);
            if (y >= Math.min(ly1, ly2) && y <= Math.max(ly1, ly2)) {
              return { drawing: d, handle: 'body' };
            }
          }
        }
      }
    }
    return null;
  }

  // =========================================================================
  // Toolbar DOM & Auto-Hide Controller
  // =========================================================================
  const toolbarEl = toolbarShell?.querySelector('#drawing-toolbar');
  const edgeHandleEl = toolbarShell?.querySelector('#drawing-edge-handle');
  const hoverZoneEl = toolbarShell?.querySelector('#drawing-hover-zone');
  const statusPillEl = toolbarShell?.querySelector('#drawing-status-pill');
  const selectionBarEl = toolbarShell?.querySelector('#drawing-selection-bar');

  function setDrawerOpen(open) {
    isOpen = Boolean(open);
    if (!toolbarShell) return;
    toolbarShell.classList.toggle('is-open', isOpen || isPinned);
    toolbarShell.classList.toggle('is-pinned', isPinned);
  }

  function scheduleAutoHide(delay = 320) {
    clearTimeout(hideTimer);
    if (isPinned) return;
    hideTimer = setTimeout(() => {
      setDrawerOpen(false);
    }, delay);
  }

  function cancelAutoHide() {
    clearTimeout(hideTimer);
  }

  function updateStatusPill() {
    if (!statusPillEl) return;
    if (activeTool === 'cursor') {
      statusPillEl.classList.add('hidden');
      statusPillEl.innerHTML = '';
      return;
    }

    const label = TOOL_LABELS[activeTool] || activeTool;
    let hint = 'Slide to move dot · Tap/Click to plot';
    if (activeTool === 'measure' || activeTool === 'rectangle' || activeTool === 'fib_retracement') {
      hint = draft
        ? 'Slide to size Point 2 · Tap or Finish Plot'
        : 'Slide anywhere to aim dot · Tap or Plot Here';
    } else if (activeTool === 'parallel_channel') {
      if (!draft) {
        hint = 'Step 1/3 · Slide to aim dot · Tap or Plot Here';
      } else if (draft._step === 2) {
        hint = 'Step 2/3 · Slide to aim end · Tap or Set Point 2';
      } else if (draft._step === 3) {
        hint = 'Step 3/3 · Slide channel width · Tap or Finish Plot';
      }
    } else if (activeTool === 'long_position' || activeTool === 'short_position') {
      hint = draft
        ? 'Drag to resize, release to place'
        : 'Slide anywhere to aim dot · Tap or Plot Here';
    } else if (activeTool === 'horizontal_ray' || activeTool === 'horizontal_line') {
      hint = 'Slide anywhere to aim level · Tap or Plot Here';
    } else if (activeTool === 'text_box') {
      hint = 'Click or tap on chart to add TradingView Text';
    }

    statusPillEl.innerHTML = '';
    const dot = document.createElement('span');
    dot.className = 'draw-status-dot';
    const txt = document.createElement('span');
    txt.textContent = `${label} · ${hint}`;
    statusPillEl.appendChild(dot);
    statusPillEl.appendChild(txt);

    if (placementReticle?.anchor) {
      const plotBtn = document.createElement('button');
      plotBtn.type = 'button';
      plotBtn.className = 'draw-status-confirm';
      plotBtn.textContent = !draft
        ? 'Plot Here'
        : draft.type === 'parallel_channel' && draft._step === 2
          ? 'Set Point 2'
          : 'Finish Plot';
      plotBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!placementReticle?.anchor) return;
        placeOrAdvanceAtAnchor(placementReticle.anchor, {
          fromConfirmButton: true,
          x: placementReticle.x,
          y: placementReticle.y,
        });
      });
      statusPillEl.appendChild(plotBtn);
    }

    if (activeTool === 'fib_retracement') {
      const fibSetBtn = document.createElement('button');
      fibSetBtn.type = 'button';
      fibSetBtn.className = 'draw-status-settings';
      fibSetBtn.innerHTML = `${ICONS.settings}<span>Fib Settings</span>`;
      fibSetBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openFibSettingsModal(null);
      });
      statusPillEl.appendChild(fibSetBtn);
    }

    const escBtn = document.createElement('button');
    escBtn.type = 'button';
    escBtn.className = 'draw-status-cancel';
    escBtn.textContent = 'Esc';
    escBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setActiveTool('cursor');
    });

    statusPillEl.appendChild(escBtn);
    statusPillEl.classList.remove('hidden');
  }

  // =========================================================================
  // Fib Retracement Settings Modal
  // =========================================================================
  function closeFibSettingsModal() {
    const backdrop = document.getElementById('modal-backdrop');
    const modal = document.getElementById('modal-fib-settings');
    modal?.classList.add('hidden');
    if (backdrop) {
      const anyOtherOpen = [...backdrop.querySelectorAll('.modal-sheet')].some(
        (m) => m !== modal && !m.classList.contains('hidden')
      );
      if (!anyOtherOpen) {
        backdrop.classList.add('hidden');
        backdrop.classList.remove('is-live-preview');
        backdrop.setAttribute('aria-hidden', 'true');
      }
    }
  }

  function openFibSettingsModal(targetDrawing = null) {
    const backdrop = document.getElementById('modal-backdrop');
    const modal = document.getElementById('modal-fib-settings');
    const bodyEl = document.getElementById('fib-settings-body');
    const footerEl = document.getElementById('fib-settings-footer');
    if (!backdrop || !modal || !bodyEl || !footerEl) return;

    // Ensure other modals are hidden
    backdrop.querySelectorAll('.modal-sheet').forEach((m) => m.classList.add('hidden'));
    backdrop.classList.remove('hidden');
    backdrop.classList.add('is-live-preview');
    backdrop.setAttribute('aria-hidden', 'false');
    modal.classList.remove('hidden');

    if (targetDrawing && !targetDrawing.fibSettings) {
      targetDrawing.fibSettings = cloneFibSettings(globalFibSettings);
    }

    let saveAsDefault = true;

    const getWorkingConfig = () => {
      if (targetDrawing) return targetDrawing.fibSettings;
      return globalFibSettings;
    };

    const applyWorkingChanges = () => {
      const working = getWorkingConfig();
      if (!targetDrawing || saveAsDefault) {
        globalFibSettings = cloneFibSettings(working);
        saveFibSettings(globalFibSettings);
      }
      if (targetDrawing) {
        persistDrawings();
      }
      primitive.requestRedraw();
    };

    const renderFibModal = () => {
      const cfg = getWorkingConfig();
      bodyEl.innerHTML = '';
      footerEl.innerHTML = '';

      // 1. Levels Section Header + Quick Add
      const secTitle = document.createElement('div');
      secTitle.className = 'fib-section-head';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'fib-section-title';
      titleSpan.textContent = 'Fibonacci Levels';

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'fib-add-btn';
      addBtn.textContent = '+ Add Level';
      addBtn.addEventListener('click', () => {
        cfg.levels.push({ ratio: 0.705, color: '#38bdf8', enabled: true });
        applyWorkingChanges();
        renderFibModal();
      });

      secTitle.appendChild(titleSpan);
      secTitle.appendChild(addBtn);
      bodyEl.appendChild(secTitle);

      // 2. Levels List
      const listEl = document.createElement('div');
      listEl.className = 'fib-levels-list';

      cfg.levels.forEach((lvl, idx) => {
        const row = document.createElement('div');
        row.className = `fib-level-row ${lvl.enabled !== false ? 'is-enabled' : ''}`;

        const chkWrap = document.createElement('label');
        chkWrap.className = 'fib-check-wrap';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.className = 'fib-level-check';
        chk.checked = lvl.enabled !== false;
        chk.setAttribute('aria-label', `Enable level ${lvl.ratio}`);
        chk.addEventListener('change', () => {
          lvl.enabled = chk.checked;
          row.classList.toggle('is-enabled', chk.checked);
          applyWorkingChanges();
        });
        chkWrap.appendChild(chk);

        const ratioInput = document.createElement('input');
        ratioInput.type = 'number';
        ratioInput.step = '0.001';
        ratioInput.className = 'fib-ratio-input';
        ratioInput.value = String(lvl.ratio);
        ratioInput.setAttribute('aria-label', 'Fibonacci ratio');
        ratioInput.addEventListener('input', () => {
          const val = parseFloat(ratioInput.value);
          if (Number.isFinite(val)) {
            lvl.ratio = val;
            applyWorkingChanges();
          }
        });

        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.className = 'fib-color-input';
        colorInput.value = lvl.color || '#06b6d4';
        colorInput.setAttribute('aria-label', `Color for level ${lvl.ratio}`);
        colorInput.addEventListener('input', () => {
          lvl.color = colorInput.value;
          applyWorkingChanges();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'fib-del-btn';
        delBtn.title = 'Remove level';
        delBtn.setAttribute('aria-label', `Remove level ${lvl.ratio}`);
        delBtn.innerHTML = ICONS.close;
        delBtn.addEventListener('click', () => {
          cfg.levels.splice(idx, 1);
          applyWorkingChanges();
          renderFibModal();
        });

        row.appendChild(chkWrap);
        row.appendChild(ratioInput);
        row.appendChild(colorInput);
        row.appendChild(delBtn);
        listEl.appendChild(row);
      });

      bodyEl.appendChild(listEl);

      // 3. Display & Style Controls
      const optsTitle = document.createElement('div');
      optsTitle.className = 'fib-section-head fib-opts-head';
      const optsSpan = document.createElement('span');
      optsSpan.className = 'fib-section-title';
      optsSpan.textContent = 'Display & Style';
      optsTitle.appendChild(optsSpan);
      bodyEl.appendChild(optsTitle);

      const optsGrid = document.createElement('div');
      optsGrid.className = 'fib-options-grid';

      const makeToggle = (labelText, checked, onToggle) => {
        const row = document.createElement('div');
        row.className = 'fib-option-row';
        const lbl = document.createElement('span');
        lbl.className = 'fib-option-label';
        lbl.textContent = labelText;
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = `toggle-switch ${checked ? 'on' : ''}`;
        sw.setAttribute('role', 'switch');
        sw.setAttribute('aria-checked', String(Boolean(checked)));
        const knob = document.createElement('span');
        knob.className = 'toggle-knob';
        sw.appendChild(knob);
        sw.addEventListener('click', () => {
          const nextVal = !sw.classList.contains('on');
          sw.classList.toggle('on', nextVal);
          sw.setAttribute('aria-checked', String(nextVal));
          onToggle(nextVal);
        });
        row.appendChild(lbl);
        row.appendChild(sw);
        return row;
      };

      optsGrid.appendChild(
        makeToggle('Show Labels (0.5)', cfg.showLabels === true, (v) => {
          cfg.showLabels = v;
          applyWorkingChanges();
        })
      );
      optsGrid.appendChild(
        makeToggle('Show Prices', cfg.showPrices === true, (v) => {
          cfg.showPrices = v;
          applyWorkingChanges();
        })
      );
      optsGrid.appendChild(
        makeToggle('Trend Line (A-B)', cfg.showTrendLine !== false, (v) => {
          cfg.showTrendLine = v;
          applyWorkingChanges();
        })
      );
      optsGrid.appendChild(
        makeToggle('Reverse Levels', Boolean(cfg.reverse), (v) => {
          cfg.reverse = v;
          applyWorkingChanges();
        })
      );
      optsGrid.appendChild(
        makeToggle('Extend Left', Boolean(cfg.extendLeft), (v) => {
          cfg.extendLeft = v;
          applyWorkingChanges();
        })
      );
      optsGrid.appendChild(
        makeToggle('Extend Right', Boolean(cfg.extendRight), (v) => {
          cfg.extendRight = v;
          applyWorkingChanges();
        })
      );

      // Background Opacity Slider
      const opRow = document.createElement('div');
      opRow.className = 'fib-option-row fib-option-full';
      const opLbl = document.createElement('span');
      opLbl.className = 'fib-option-label';
      const curPct = Math.round((cfg.bgOpacity ?? 0.11) * 100);
      opLbl.textContent = `Band Fill Opacity (${curPct}%)`;
      const opSlider = document.createElement('input');
      opSlider.type = 'range';
      opSlider.min = '0';
      opSlider.max = '35';
      opSlider.step = '1';
      opSlider.value = String(curPct);
      opSlider.className = 'fib-range-input';
      opSlider.addEventListener('input', () => {
        const pct = Number(opSlider.value);
        opLbl.textContent = `Band Fill Opacity (${pct}%)`;
        cfg.bgOpacity = pct / 100;
        applyWorkingChanges();
      });
      opRow.appendChild(opLbl);
      opRow.appendChild(opSlider);
      optsGrid.appendChild(opRow);

      // Line Thickness Segmented Control
      const lwRow = document.createElement('div');
      lwRow.className = 'fib-option-row fib-option-full';
      const lwLbl = document.createElement('span');
      lwLbl.className = 'fib-option-label';
      lwLbl.textContent = 'Line Width';
      const lwGroup = document.createElement('div');
      lwGroup.className = 'segmented-control';
      for (const wOpt of [
        { label: 'Thin', val: 1 },
        { label: 'Med', val: 1.5 },
        { label: 'Bold', val: 2.3 },
      ]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `segmented-btn ${Math.abs((cfg.lineWidth || 1.5) - wOpt.val) < 0.25 ? 'active' : ''}`;
        b.textContent = wOpt.label;
        b.addEventListener('click', () => {
          cfg.lineWidth = wOpt.val;
          lwGroup.querySelectorAll('.segmented-btn').forEach((btn) => btn.classList.remove('active'));
          b.classList.add('active');
          applyWorkingChanges();
        });
        lwGroup.appendChild(b);
      }
      lwRow.appendChild(lwLbl);
      lwRow.appendChild(lwGroup);
      optsGrid.appendChild(lwRow);

      // Line Style Segmented Control
      const lsRow = document.createElement('div');
      lsRow.className = 'fib-option-row fib-option-full';
      const lsLbl = document.createElement('span');
      lsLbl.className = 'fib-option-label';
      lsLbl.textContent = 'Line Style';
      const lsGroup = document.createElement('div');
      lsGroup.className = 'segmented-control';
      const activeLineStyle = cfg.lineStyle === 'dashed' || cfg.lineStyle === 'dotted' ? cfg.lineStyle : 'solid';
      for (const sOpt of [
        { label: 'Solid', val: 'solid' },
        { label: 'Dashed', val: 'dashed' },
        { label: 'Dotted', val: 'dotted' },
      ]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `segmented-btn ${activeLineStyle === sOpt.val ? 'active' : ''}`;
        b.textContent = sOpt.label;
        b.addEventListener('click', () => {
          cfg.lineStyle = sOpt.val;
          lsGroup.querySelectorAll('.segmented-btn').forEach((btn) => btn.classList.remove('active'));
          b.classList.add('active');
          applyWorkingChanges();
        });
        lsGroup.appendChild(b);
      }
      lsRow.appendChild(lsLbl);
      lsRow.appendChild(lsGroup);
      optsGrid.appendChild(lsRow);

      if (targetDrawing) {
        const defRow = makeToggle('Use as Default for New Fibs', saveAsDefault, (v) => {
          saveAsDefault = v;
          if (v) applyWorkingChanges();
        });
        defRow.classList.add('fib-option-full');
        optsGrid.appendChild(defRow);
      }

      bodyEl.appendChild(optsGrid);

      // Footer Buttons
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'secondary-btn';
      resetBtn.textContent = 'Reset (0.44 / 0.5 / 0.56)';
      resetBtn.addEventListener('click', () => {
        const fresh = cloneFibSettings(DEFAULT_FIB_SETTINGS);
        if (targetDrawing) {
          targetDrawing.fibSettings = fresh;
        } else {
          globalFibSettings = fresh;
        }
        saveFibSettings(fresh);
        applyWorkingChanges();
        renderFibModal();
      });

      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'primary-btn';
      doneBtn.textContent = 'Done';
      doneBtn.addEventListener('click', closeFibSettingsModal);

      footerEl.appendChild(resetBtn);
      footerEl.appendChild(doneBtn);
    };

    renderFibModal();
  }

  // =========================================================================
  // TradingView-Style Text Note Editor Modal
  // =========================================================================
  function closeTextEditorModal(commit = false) {
    const backdrop = document.getElementById('modal-backdrop');
    const modal = document.getElementById('modal-text-settings');
    modal?.classList.add('hidden');
    if (backdrop) {
      const anyOtherOpen = [...backdrop.querySelectorAll('.modal-sheet')].some(
        (m) => m !== modal && !m.classList.contains('hidden')
      );
      if (!anyOtherOpen) {
        backdrop.classList.add('hidden');
        backdrop.setAttribute('aria-hidden', 'true');
      }
    }
    if (typeof activeTextEditorCleanup === 'function') {
      const fn = activeTextEditorCleanup;
      activeTextEditorCleanup = null;
      fn(commit);
    }
  }

  function openTextEditorModal(targetDrawing, isNew = false) {
    const backdrop = document.getElementById('modal-backdrop');
    const modal = document.getElementById('modal-text-settings');
    const bodyEl = document.getElementById('text-settings-body');
    const footerEl = document.getElementById('text-settings-footer');
    if (!backdrop || !modal || !bodyEl || !footerEl || !targetDrawing) return;

    const snapshot = isNew ? null : JSON.parse(JSON.stringify(targetDrawing));
    const { isDark } = primitive._manager.getThemeColors();
    const defaultTextInk = isDark ? '#e2e8f0' : '#131722';

    backdrop.querySelectorAll('.modal-sheet').forEach((m) => m.classList.add('hidden'));
    backdrop.classList.remove('hidden');
    backdrop.setAttribute('aria-hidden', 'false');
    modal.classList.remove('hidden');

    let finished = false;
    activeTextEditorCleanup = (shouldCommit) => {
      if (finished) return;
      finished = true;
      if (isNew) {
        draft = null;
        if (shouldCommit && targetDrawing.text && targetDrawing.text.trim().length > 0) {
          const clean = cleanFinishedDraft(targetDrawing);
          saveTextSettings(clean);
          globalTextSettings = cloneTextSettings(clean);
          commitDrawing(clean);
        } else {
          setActiveTool('cursor');
          primitive.requestRedraw();
        }
      } else {
        if (shouldCommit) {
          if (!targetDrawing.text || !targetDrawing.text.trim()) {
            const arr = getCurrentDrawings();
            const idx = arr.findIndex((x) => x.id === targetDrawing.id);
            if (idx >= 0) arr.splice(idx, 1);
            selectedId = null;
          } else {
            saveTextSettings(targetDrawing);
            globalTextSettings = cloneTextSettings(targetDrawing);
          }
          persistDrawings();
        } else if (snapshot) {
          Object.assign(targetDrawing, snapshot);
        }
        updateSelectionBar();
        primitive.requestRedraw();
      }
    };

    const syncLive = () => {
      primitive.requestRedraw();
    };

    bodyEl.innerHTML = '';
    footerEl.innerHTML = '';

    // 1. TradingView Formatting Toolbar Row (Color, Font Size, B, I, Align)
    const fmtRow = document.createElement('div');
    fmtRow.className = 'tv-text-editor-toolbar';

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'fib-color-input tv-text-color-picker';
    colorInput.value = targetDrawing.color || defaultTextInk;
    colorInput.title = 'Text Color';
    colorInput.setAttribute('aria-label', 'Text Color');
    colorInput.addEventListener('input', () => {
      targetDrawing.color = colorInput.value;
      syncLive();
    });
    fmtRow.appendChild(colorInput);

    const sizeSel = document.createElement('select');
    sizeSel.className = 'tv-text-size-select';
    sizeSel.setAttribute('aria-label', 'Font Size');
    for (const sz of [10, 12, 14, 16, 20, 24, 28, 32, 40]) {
      const opt = document.createElement('option');
      opt.value = String(sz);
      opt.textContent = `${sz}px`;
      if ((targetDrawing.fontSize || 14) === sz) opt.selected = true;
      sizeSel.appendChild(opt);
    }
    sizeSel.addEventListener('change', () => {
      targetDrawing.fontSize = Number(sizeSel.value) || 14;
      syncLive();
    });
    fmtRow.appendChild(sizeSel);

    const boldBtn = document.createElement('button');
    boldBtn.type = 'button';
    boldBtn.className = `tv-text-fmt-btn ${targetDrawing.bold ? 'active' : ''}`;
    boldBtn.textContent = 'B';
    boldBtn.style.fontWeight = '800';
    boldBtn.title = 'Bold';
    boldBtn.addEventListener('click', () => {
      targetDrawing.bold = !targetDrawing.bold;
      boldBtn.classList.toggle('active', targetDrawing.bold);
      syncLive();
    });
    fmtRow.appendChild(boldBtn);

    const italicBtn = document.createElement('button');
    italicBtn.type = 'button';
    italicBtn.className = `tv-text-fmt-btn ${targetDrawing.italic ? 'active' : ''}`;
    italicBtn.textContent = 'I';
    italicBtn.style.fontStyle = 'italic';
    italicBtn.title = 'Italic';
    italicBtn.addEventListener('click', () => {
      targetDrawing.italic = !targetDrawing.italic;
      italicBtn.classList.toggle('active', targetDrawing.italic);
      syncLive();
    });
    fmtRow.appendChild(italicBtn);

    const alignGroup = document.createElement('div');
    alignGroup.className = 'segmented-control tv-text-align-group';
    for (const aOpt of [
      { id: 'left', label: 'Left' },
      { id: 'center', label: 'Center' },
      { id: 'right', label: 'Right' },
    ]) {
      const ab = document.createElement('button');
      ab.type = 'button';
      ab.className = `segmented-btn ${(targetDrawing.align || 'left') === aOpt.id ? 'active' : ''}`;
      ab.textContent = aOpt.label;
      ab.addEventListener('click', () => {
        targetDrawing.align = aOpt.id;
        alignGroup.querySelectorAll('.segmented-btn').forEach((x) => x.classList.remove('active'));
        ab.classList.add('active');
        syncLive();
      });
      alignGroup.appendChild(ab);
    }
    fmtRow.appendChild(alignGroup);
    bodyEl.appendChild(fmtRow);

    // Quick Swatches Strip
    const swatchStrip = document.createElement('div');
    swatchStrip.className = 'tv-text-swatches';
    for (const col of [defaultTextInk, ...QUICK_DRAW_COLORS]) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = `draw-sel-color ${(targetDrawing.color || defaultTextInk).toLowerCase() === col.toLowerCase() ? 'active' : ''}`;
      sw.style.backgroundColor = col;
      sw.title = `Set text color ${col}`;
      sw.addEventListener('click', () => {
        targetDrawing.color = col;
        colorInput.value = col;
        swatchStrip.querySelectorAll('.draw-sel-color').forEach((el) => el.classList.remove('active'));
        sw.classList.add('active');
        syncLive();
      });
      swatchStrip.appendChild(sw);
    }
    bodyEl.appendChild(swatchStrip);

    // 2. Multi-line Textarea (TradingView style)
    const textarea = document.createElement('textarea');
    textarea.className = 'tv-text-textarea';
    textarea.rows = 4;
    textarea.placeholder = 'Add text';
    textarea.value = targetDrawing.text || '';
    textarea.addEventListener('input', () => {
      targetDrawing.text = textarea.value;
      syncLive();
    });
    textarea.addEventListener('keydown', (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
        ev.preventDefault();
        closeTextEditorModal(true);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closeTextEditorModal(false);
      }
    });
    bodyEl.appendChild(textarea);

    // 3. Background & Border Checkboxes + Pickers (TradingView style)
    const styleGrid = document.createElement('div');
    styleGrid.className = 'tv-text-style-grid';

    // Background row
    const bgRow = document.createElement('div');
    bgRow.className = 'tv-text-style-row';
    const bgLabel = document.createElement('label');
    bgLabel.className = 'tv-text-check-label';
    const bgChk = document.createElement('input');
    bgChk.type = 'checkbox';
    bgChk.checked = Boolean(targetDrawing.showBg);
    bgChk.addEventListener('change', () => {
      targetDrawing.showBg = bgChk.checked;
      syncLive();
    });
    const bgTxt = document.createElement('span');
    bgTxt.textContent = 'Background';
    bgLabel.appendChild(bgChk);
    bgLabel.appendChild(bgTxt);

    const bgColorIn = document.createElement('input');
    bgColorIn.type = 'color';
    bgColorIn.className = 'fib-color-input';
    bgColorIn.value = targetDrawing.bgColor || '#1e293b';
    bgColorIn.title = 'Background Fill Color';
    bgColorIn.addEventListener('input', () => {
      targetDrawing.bgColor = bgColorIn.value;
      if (!bgChk.checked) {
        bgChk.checked = true;
        targetDrawing.showBg = true;
      }
      syncLive();
    });
    bgRow.appendChild(bgLabel);
    bgRow.appendChild(bgColorIn);
    styleGrid.appendChild(bgRow);

    // Border row
    const bdRow = document.createElement('div');
    bdRow.className = 'tv-text-style-row';
    const bdLabel = document.createElement('label');
    bdLabel.className = 'tv-text-check-label';
    const bdChk = document.createElement('input');
    bdChk.type = 'checkbox';
    bdChk.checked = Boolean(targetDrawing.showBorder);
    bdChk.addEventListener('change', () => {
      targetDrawing.showBorder = bdChk.checked;
      syncLive();
    });
    const bdTxt = document.createElement('span');
    bdTxt.textContent = 'Border';
    bdLabel.appendChild(bdChk);
    bdLabel.appendChild(bdTxt);

    const bdColorIn = document.createElement('input');
    bdColorIn.type = 'color';
    bdColorIn.className = 'fib-color-input';
    bdColorIn.value = targetDrawing.borderColor || '#2962ff';
    bdColorIn.title = 'Border Color';
    bdColorIn.addEventListener('input', () => {
      targetDrawing.borderColor = bdColorIn.value;
      if (!bdChk.checked) {
        bdChk.checked = true;
        targetDrawing.showBorder = true;
      }
      syncLive();
    });
    bdRow.appendChild(bdLabel);
    bdRow.appendChild(bdColorIn);
    styleGrid.appendChild(bdRow);

    bodyEl.appendChild(styleGrid);

    // 4. Footer: Cancel & Ok (matching TradingView)
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'secondary-btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => closeTextEditorModal(false));

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'primary-btn';
    okBtn.textContent = 'Ok';
    okBtn.addEventListener('click', () => closeTextEditorModal(true));

    footerEl.appendChild(cancelBtn);
    footerEl.appendChild(okBtn);

    setTimeout(() => {
      textarea.focus();
      if (!isNew && textarea.value) {
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 30);
  }

  function updateSelectionBar() {
    if (!selectionBarEl) return;
    const selected = getCurrentDrawings().find((d) => d.id === selectedId);
    if (!selected) {
      selectionBarEl.classList.add('hidden');
      selectionBarEl.innerHTML = '';
      return;
    }

    selectionBarEl.innerHTML = '';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'draw-sel-title';
    if (selected.type === 'long_position' || selected.type === 'short_position') {
      const reward = Math.abs(selected.targetPrice - selected.p1.price);
      const risk = Math.max(0.00001, Math.abs(selected.p1.price - selected.stopPrice));
      titleSpan.textContent = `${TOOL_LABELS[selected.type]} · R:R ${(reward / risk).toFixed(2)}`;
    } else {
      titleSpan.textContent = TOOL_LABELS[selected.type] || 'Drawing';
    }
    selectionBarEl.appendChild(titleSpan);

    if (selected.type === 'long_position' || selected.type === 'short_position') {
      const rrWrap = document.createElement('div');
      rrWrap.className = 'draw-sel-rr-group';
      for (const ratio of [1, 2, 3]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'draw-sel-chip';
        btn.textContent = `1:${ratio}`;
        btn.title = `Quick R:R 1:${ratio} (or drag handles freely)`;
        btn.addEventListener('click', () => {
          const risk = Math.max(1e-6, Math.abs(selected.p1.price - selected.stopPrice));
          if (selected.type === 'long_position') {
            selected.targetPrice = selected.p1.price + risk * ratio;
          } else {
            selected.targetPrice = selected.p1.price - risk * ratio;
          }
          persistDrawings();
          primitive.requestRedraw();
          updateSelectionBar();
        });
        rrWrap.appendChild(btn);
      }
      selectionBarEl.appendChild(rrWrap);
    } else if (selected.type === 'fib_retracement') {
      const fibSettingsBtn = document.createElement('button');
      fibSettingsBtn.type = 'button';
      fibSettingsBtn.className = 'draw-sel-chip draw-sel-settings-btn';
      fibSettingsBtn.title = 'Fib Retracement Levels & Settings';
      fibSettingsBtn.innerHTML = `${ICONS.settings}<span>Settings</span>`;
      fibSettingsBtn.addEventListener('click', () => openFibSettingsModal(selected));
      selectionBarEl.appendChild(fibSettingsBtn);
    } else if (selected.type === 'text_box') {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'draw-sel-chip draw-sel-settings-btn';
      editBtn.title = 'Edit Text & Box Style (Double-click)';
      editBtn.innerHTML = `${ICONS.drawPenTab}<span>Edit</span>`;
      editBtn.addEventListener('click', () => openTextEditorModal(selected, false));
      selectionBarEl.appendChild(editBtn);

      const szSel = document.createElement('select');
      szSel.className = 'draw-sel-size-select';
      szSel.title = 'Font Size';
      for (const sz of [10, 12, 14, 16, 20, 24, 28, 32]) {
        const opt = document.createElement('option');
        opt.value = String(sz);
        opt.textContent = `${sz}`;
        if ((selected.fontSize || 14) === sz) opt.selected = true;
        szSel.appendChild(opt);
      }
      szSel.addEventListener('change', () => {
        selected.fontSize = Number(szSel.value) || 14;
        persistDrawings();
        primitive.requestRedraw();
      });
      selectionBarEl.appendChild(szSel);

      const bBtn = document.createElement('button');
      bBtn.type = 'button';
      bBtn.className = `draw-sel-chip ${selected.bold ? 'is-active' : ''}`;
      bBtn.textContent = 'B';
      bBtn.style.fontWeight = '800';
      bBtn.title = 'Bold';
      bBtn.addEventListener('click', () => {
        selected.bold = !selected.bold;
        persistDrawings();
        primitive.requestRedraw();
        updateSelectionBar();
      });
      selectionBarEl.appendChild(bBtn);

      const iBtn = document.createElement('button');
      iBtn.type = 'button';
      iBtn.className = `draw-sel-chip ${selected.italic ? 'is-active' : ''}`;
      iBtn.textContent = 'I';
      iBtn.style.fontStyle = 'italic';
      iBtn.title = 'Italic';
      iBtn.addEventListener('click', () => {
        selected.italic = !selected.italic;
        persistDrawings();
        primitive.requestRedraw();
        updateSelectionBar();
      });
      selectionBarEl.appendChild(iBtn);

      const bgBtn = document.createElement('button');
      bgBtn.type = 'button';
      bgBtn.className = `draw-sel-chip ${selected.showBg ? 'is-active' : ''}`;
      bgBtn.textContent = 'Bg';
      bgBtn.title = 'Toggle Background Box';
      bgBtn.addEventListener('click', () => {
        selected.showBg = !selected.showBg;
        persistDrawings();
        primitive.requestRedraw();
        updateSelectionBar();
      });
      selectionBarEl.appendChild(bgBtn);

      const swatchWrap = document.createElement('div');
      swatchWrap.className = 'draw-sel-colors';
      for (const col of QUICK_DRAW_COLORS) {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = `draw-sel-color ${selected.color === col ? 'active' : ''}`;
        sw.style.backgroundColor = col;
        sw.setAttribute('aria-label', `Color ${col}`);
        sw.addEventListener('click', () => {
          selected.color = col;
          persistDrawings();
          primitive.requestRedraw();
          updateSelectionBar();
        });
        swatchWrap.appendChild(sw);
      }
      selectionBarEl.appendChild(swatchWrap);
    } else if (selected.type !== 'measure') {
      const swatchWrap = document.createElement('div');
      swatchWrap.className = 'draw-sel-colors';
      for (const col of QUICK_DRAW_COLORS) {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = `draw-sel-color ${selected.color === col ? 'active' : ''}`;
        sw.style.backgroundColor = col;
        sw.setAttribute('aria-label', `Color ${col}`);
        sw.addEventListener('click', () => {
          selected.color = col;
          persistDrawings();
          primitive.requestRedraw();
          updateSelectionBar();
        });
        swatchWrap.appendChild(sw);
      }
      selectionBarEl.appendChild(swatchWrap);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'draw-sel-del';
    delBtn.title = 'Delete Drawing (Del)';
    delBtn.innerHTML = ICONS.drawTrash;
    delBtn.addEventListener('click', () => deleteSelected());
    selectionBarEl.appendChild(delBtn);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'draw-sel-close';
    closeBtn.title = 'Deselect';
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', () => {
      selectedId = null;
      primitive.requestRedraw();
      updateSelectionBar();
    });
    selectionBarEl.appendChild(closeBtn);

    selectionBarEl.classList.remove('hidden');
  }

  function getDefaultCenterCoords() {
    const rect = container?.getBoundingClientRect?.();
    if (!rect || rect.width < 24 || rect.height < 24) return null;
    return {
      x: Math.round(rect.width * 0.46),
      y: Math.round(rect.height * 0.46),
    };
  }

  function setReticleAtLocal(x, y) {
    const anchor = pixelToAnchor(x, y);
    if (!anchor) return false;
    const hadReticle = Boolean(placementReticle);
    placementReticle = {
      x,
      y,
      anchor,
      tool: activeTool,
      showRayPreview: !draft && (activeTool === 'horizontal_line' || activeTool === 'horizontal_ray'),
    };
    if (!hadReticle) updateStatusPill();
    return true;
  }

  function spawnInitialReticle() {
    if (activeTool === 'cursor') {
      placementReticle = null;
      return;
    }
    const target = lastPointerLocal || getDefaultCenterCoords();
    if (!target || !setReticleAtLocal(target.x, target.y)) {
      requestAnimationFrame(() => {
        if (activeTool === 'cursor' || placementReticle) return;
        const fallback = getDefaultCenterCoords();
        if (fallback && setReticleAtLocal(fallback.x, fallback.y)) {
          updateStatusPill();
          primitive.requestRedraw();
        }
      });
    }
  }

  function setActiveTool(tool) {
    activeTool = tool || 'cursor';
    draft = null;
    touchAimConfirmed = false;
    touchDragCtx = null;
    mouseMovedSinceTool = false;
    if (activeTool === 'cursor') {
      placementReticle = null;
    } else {
      selectedId = null;
      updateSelectionBar();
      spawnInitialReticle();
    }
    if (container) {
      container.style.cursor = activeTool === 'cursor' ? '' : 'crosshair';
      container.style.touchAction = activeTool === 'cursor' ? '' : 'none';
    }
    toolbarEl?.querySelectorAll('[data-draw-tool]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-draw-tool') === activeTool);
    });
    updateStatusPill();
    primitive.requestRedraw();

    if (activeTool !== 'cursor' && !isPinned) {
      scheduleAutoHide(180);
    }
  }

  function deleteSelected() {
    if (!selectedId) return;
    const key = ctxKey();
    const arr = getCurrentDrawings();
    const idx = arr.findIndex((d) => d.id === selectedId);
    if (idx >= 0) {
      arr.splice(idx, 1);
      drawingsByCtx[key] = arr;
      persistDrawings();
    }
    selectedId = null;
    updateSelectionBar();
    primitive.requestRedraw();
  }

  function clearAllForCurrent() {
    const key = ctxKey();
    drawingsByCtx[key] = [];
    transientMeasure = null;
    draft = null;
    placementReticle = null;
    selectedId = null;
    persistDrawings();
    updateSelectionBar();
    primitive.requestRedraw();
  }

  function buildToolbarDOM() {
    if (!toolbarShell) return;

    const tools = [
      { id: 'cursor', icon: ICONS.drawCursor, title: 'Crosshair / Select (Esc)' },
      { divider: true },
      { id: 'measure', icon: ICONS.drawMeasure, title: 'Measure (Price, %, Bars)' },
      { id: 'long_position', icon: ICONS.drawLongPos, title: 'Long Position (R:R)' },
      { id: 'short_position', icon: ICONS.drawShortPos, title: 'Short Position (R:R)' },
      { divider: true },
      { id: 'rectangle', icon: ICONS.drawRect, title: 'Rectangle Zone' },
      { id: 'horizontal_ray', icon: ICONS.drawHorzRay, title: 'Horizontal Ray (Alt+J)' },
      { id: 'horizontal_line', icon: ICONS.drawHorzLine, title: 'Horizontal Line (Alt+H)' },
      { id: 'fib_retracement', icon: ICONS.drawFib, title: 'Fib Retracement (Alt+F)' },
      { id: 'parallel_channel', icon: ICONS.drawChannel, title: 'Parallel Channel' },
      { id: 'text_box', icon: ICONS.drawText, title: 'Text Note (Alt+T)' },
    ];

    if (edgeHandleEl) {
      edgeHandleEl.innerHTML = ICONS.drawPenTab;
      edgeHandleEl.addEventListener('click', (e) => {
        e.stopPropagation();
        cancelAutoHide();
        setDrawerOpen(!isOpen);
      });
    }

    hoverZoneEl?.addEventListener('mouseenter', () => {
      cancelAutoHide();
      setDrawerOpen(true);
    });
    edgeHandleEl?.addEventListener('mouseenter', () => {
      cancelAutoHide();
      setDrawerOpen(true);
    });
    toolbarEl?.addEventListener('mouseenter', () => {
      cancelAutoHide();
      setDrawerOpen(true);
    });
    toolbarEl?.addEventListener('mouseleave', () => {
      scheduleAutoHide(320);
    });
    hoverZoneEl?.addEventListener('mouseleave', () => {
      scheduleAutoHide(320);
    });

    if (!toolbarEl) return;
    toolbarEl.innerHTML = '';

    // Pin button at top
    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'draw-btn draw-pin-btn';
    pinBtn.title = 'Pin / Auto-Hide Toolbar';
    pinBtn.setAttribute('aria-label', 'Pin or Auto-Hide Drawing Toolbar');
    pinBtn.innerHTML = ICONS.drawPin;
    pinBtn.addEventListener('click', () => {
      isPinned = !isPinned;
      pinBtn.classList.toggle('active', isPinned);
      setDrawerOpen(true);
    });
    toolbarEl.appendChild(pinBtn);

    const topDiv = document.createElement('div');
    topDiv.className = 'draw-divider';
    toolbarEl.appendChild(topDiv);

    for (const item of tools) {
      if (item.divider) {
        const div = document.createElement('div');
        div.className = 'draw-divider';
        toolbarEl.appendChild(div);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `draw-btn ${item.id === activeTool ? 'active' : ''}`;
      btn.setAttribute('data-draw-tool', item.id);
      btn.setAttribute('data-tooltip', item.title);
      btn.setAttribute('aria-label', item.title);
      btn.title = item.title;
      btn.innerHTML = item.icon;
      btn.addEventListener('click', () => {
        setActiveTool(item.id);
      });
      toolbarEl.appendChild(btn);
    }

    const utilDiv = document.createElement('div');
    utilDiv.className = 'draw-divider';
    toolbarEl.appendChild(utilDiv);

    // Magnet toggle
    const magBtn = document.createElement('button');
    magBtn.type = 'button';
    magBtn.className = 'draw-btn';
    magBtn.title = 'Magnet Mode (Snap to OHLC)';
    magBtn.setAttribute('aria-label', 'Magnet Mode');
    magBtn.innerHTML = ICONS.drawMagnet;
    magBtn.addEventListener('click', () => {
      magnetEnabled = !magnetEnabled;
      magBtn.classList.toggle('active', magnetEnabled);
    });
    toolbarEl.appendChild(magBtn);

    // Show/Hide all drawings
    const visBtn = document.createElement('button');
    visBtn.type = 'button';
    visBtn.className = 'draw-btn';
    visBtn.title = 'Hide / Show Drawings';
    visBtn.setAttribute('aria-label', 'Hide or Show Drawings');
    visBtn.innerHTML = ICONS.eye;
    visBtn.addEventListener('click', () => {
      drawingsVisible = !drawingsVisible;
      visBtn.innerHTML = drawingsVisible ? ICONS.eye : ICONS.eyeOff;
      visBtn.classList.toggle('active', !drawingsVisible);
      primitive.requestRedraw();
    });
    toolbarEl.appendChild(visBtn);

    // Delete selected / Clear all
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'draw-btn draw-btn-danger';
    delBtn.title = 'Delete Selected (or Clear All if none selected)';
    delBtn.setAttribute('aria-label', 'Delete Selected or Clear All Drawings');
    delBtn.innerHTML = ICONS.drawTrash;
    delBtn.addEventListener('click', () => {
      if (selectedId) {
        deleteSelected();
      } else {
        clearAllForCurrent();
      }
    });
    toolbarEl.appendChild(delBtn);
  }

  // =========================================================================
  // Pointer & Touch Interaction on Chart Container (Capture Phase)
  // =========================================================================
  function commitDrawing(item) {
    const list = getCurrentDrawings();
    list.push(item);
    persistDrawings();
    selectedId = item.id;
    setActiveTool('cursor');
    updateSelectionBar();
    primitive.requestRedraw();
  }

  function tryCapturePointer(pointerId) {
    if (pointerId == null || !container?.setPointerCapture) return;
    try {
      container.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic or non-capturable pointers
    }
  }

  function tryReleasePointer(pointerId) {
    if (pointerId == null || !container?.releasePointerCapture) return;
    try {
      if (container.hasPointerCapture?.(pointerId)) {
        container.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore
    }
  }

  function updateDraftPreviewAtAnchor(anchor, x = null, y = null) {
    if (!draft || !anchor) return;
    if (draft.type === 'horizontal_ray') {
      draft.p1 = anchor;
    } else if (draft.type === 'long_position' || draft.type === 'short_position') {
      const dragDist =
        x != null && y != null
          ? Math.hypot(x - (draft._downX ?? x), y - (draft._downY ?? y))
          : 0;
      if (dragDist > 8) {
        draft._hasDragged = true;
        const isLong = draft.type === 'long_position';
        const minTick = Math.max(1e-6, Math.abs(draft.p1.price) * 1e-6);
        draft.p2 = {
          logical: Math.abs(anchor.logical - draft.p1.logical) >= 0.5 ? anchor.logical : draft.p1.logical + 6,
          price: draft.p1.price,
        };
        if (isLong) {
          if (anchor.price >= draft.p1.price) {
            draft.targetPrice = Math.max(draft.p1.price + minTick, anchor.price);
          } else {
            draft.stopPrice = Math.min(draft.p1.price - minTick, anchor.price);
          }
        } else {
          if (anchor.price <= draft.p1.price) {
            draft.targetPrice = Math.min(draft.p1.price - minTick, anchor.price);
          } else {
            draft.stopPrice = Math.max(draft.p1.price + minTick, anchor.price);
          }
        }
      }
    } else if (draft.type === 'parallel_channel') {
      if (draft._step === 2) {
        draft.p2 = anchor;
      } else if (draft._step === 3) {
        const dl = draft.p2.logical - draft.p1.logical;
        const t = Math.abs(dl) > 1e-4 ? (anchor.logical - draft.p1.logical) / dl : 0;
        const linePrice = draft.p1.price + t * (draft.p2.price - draft.p1.price);
        draft.offsetPrice = anchor.price - linePrice;
      }
    } else {
      draft.p2 = anchor;
    }
  }

  function cleanFinishedDraft(d) {
    const finished = { ...d };
    delete finished._step;
    delete finished._downX;
    delete finished._downY;
    delete finished._hasDragged;
    delete finished._isPreview;
    delete finished._touchStepReady;
    return finished;
  }

  function placeOrAdvanceAtAnchor(anchor, opts = {}) {
    if (!anchor || activeTool === 'cursor') return false;
    const x = opts.x ?? placementReticle?.x ?? null;
    const y = opts.y ?? placementReticle?.y ?? null;
    const immediateOneTap = Boolean(opts.fromTouchConfirm || opts.fromConfirmButton);

    if (activeTool === 'horizontal_line') {
      commitDrawing({
        id: uid(),
        type: 'horizontal_line',
        p1: anchor,
        color: '#2962ff',
      });
      return true;
    }

    if (activeTool === 'text_box') {
      const defaults = cloneTextSettings(globalTextSettings);
      const draftText = {
        id: uid(),
        type: 'text_box',
        p1: anchor,
        text: '',
        ...defaults,
      };
      draft = draftText;
      primitive.requestRedraw();
      openTextEditorModal(draftText, true);
      return true;
    }

    if (activeTool === 'horizontal_ray') {
      if (immediateOneTap) {
        commitDrawing({
          id: uid(),
          type: 'horizontal_ray',
          p1: anchor,
          color: '#06b6d4',
        });
      } else {
        draft = {
          id: uid(),
          type: 'horizontal_ray',
          p1: anchor,
          color: '#06b6d4',
          _downX: x,
          _downY: y,
        };
        primitive.requestRedraw();
      }
      return true;
    }

    if (activeTool === 'long_position' || activeTool === 'short_position') {
      const isLong = activeTool === 'long_position';
      const unit = getDefaultUnitPrice(anchor.price);
      const posObj = {
        id: uid(),
        type: activeTool,
        p1: anchor,
        p2: { logical: anchor.logical + 14, price: anchor.price },
        targetPrice: isLong ? anchor.price + unit * 2 : anchor.price - unit * 2,
        stopPrice: isLong ? anchor.price - unit : anchor.price + unit,
      };
      if (immediateOneTap) {
        commitDrawing(posObj);
      } else {
        draft = {
          ...posObj,
          _downX: x,
          _downY: y,
          _hasDragged: false,
        };
        updateStatusPill();
        primitive.requestRedraw();
      }
      return true;
    }

    if (
      activeTool === 'measure' ||
      activeTool === 'rectangle' ||
      activeTool === 'fib_retracement'
    ) {
      if (!draft) {
        transientMeasure = null;
        draft = {
          id: uid(),
          type: activeTool,
          p1: anchor,
          p2: anchor,
          color: activeTool === 'rectangle' ? '#2962ff' : '#06b6d4',
          ...(activeTool === 'fib_retracement'
            ? { fibSettings: cloneFibSettings(globalFibSettings) }
            : {}),
          _downX: x,
          _downY: y,
          _touchStepReady: false,
        };
        if (placementReticle) placementReticle.showRayPreview = false;
        updateStatusPill();
        primitive.requestRedraw();
      } else {
        draft.p2 = anchor;
        const finished = cleanFinishedDraft(draft);
        draft = null;
        commitDrawing(finished);
      }
      return true;
    }

    if (activeTool === 'parallel_channel') {
      if (!draft) {
        draft = {
          id: uid(),
          type: 'parallel_channel',
          p1: anchor,
          p2: anchor,
          offsetPrice: 0,
          color: '#2962ff',
          _step: 2,
          _downX: x,
          _downY: y,
          _touchStepReady: false,
        };
        updateStatusPill();
        primitive.requestRedraw();
      } else if (draft._step === 2) {
        draft.p2 = anchor;
        draft._step = 3;
        draft._touchStepReady = false;
        updateStatusPill();
        primitive.requestRedraw();
      } else if (draft._step === 3) {
        const dl = draft.p2.logical - draft.p1.logical;
        const t = Math.abs(dl) > 1e-4 ? (anchor.logical - draft.p1.logical) / dl : 0;
        const linePrice = draft.p1.price + t * (draft.p2.price - draft.p1.price);
        draft.offsetPrice = anchor.price - linePrice;
        const finished = cleanFinishedDraft(draft);
        draft = null;
        commitDrawing(finished);
      }
      return true;
    }

    return false;
  }

  function handlePointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!getChart?.() || !getSeries?.()) return;

    if (e.pointerType !== 'mouse' && isOpen && !isPinned) {
      setDrawerOpen(false);
    }

    const { x, y } = getLocalCoords(e.clientX, e.clientY);
    const anchor = pixelToAnchor(x, y);
    if (!anchor) return;

    // 1. Active Drawing Tool Mode
    if (activeTool !== 'cursor') {
      e.stopPropagation();
      setChartScrollEnabled(false);
      if (container) container.style.touchAction = 'none';
      tryCapturePointer(e.pointerId);

      // Touch / Pen: Relative trackpad movement from wherever the target dot currently sits (never jumps under finger!)
      if (e.pointerType !== 'mouse') {
        if (!placementReticle) {
          spawnInitialReticle();
        }
        touchDragCtx = {
          pointerId: e.pointerId,
          downX: x,
          downY: y,
          baseReticleX: placementReticle?.x ?? x,
          baseReticleY: placementReticle?.y ?? y,
          maxDist: 0,
          hadDraftAtDown: Boolean(draft),
        };
        return;
      }

      // Desktop Mouse: Plot immediately right at the clicked chart coordinates!
      setReticleAtLocal(x, y);
      mouseMovedSinceTool = true;
      placeOrAdvanceAtAnchor(anchor, { x, y });
      return;
    }

    // 2. Cursor Mode: Check if user clicked/tapped on an existing drawing or handle
    const isTouch = e.pointerType !== 'mouse';
    const hitRadius = isTouch ? 20 : 10;
    const hit = hitTest(x, y, hitRadius, isTouch);
    if (hit) {
      e.stopPropagation();
      setChartScrollEnabled(false);
      if (container) container.style.touchAction = 'none';
      tryCapturePointer(e.pointerId);
      selectedId = hit.drawing.id;
      updateSelectionBar();
      dragState = {
        drawing: hit.drawing,
        handle: hit.handle,
        startAnchor: anchor,
        orig: JSON.parse(JSON.stringify(hit.drawing)),
      };
      primitive.requestRedraw();
    } else {
      let changed = false;
      if (selectedId) {
        selectedId = null;
        updateSelectionBar();
        changed = true;
      }
      if (transientMeasure) {
        transientMeasure = null;
        changed = true;
      }
      if (changed) primitive.requestRedraw();
    }
  }

  function handlePointerMove(e) {
    if (!getChart?.() || !getSeries?.()) return;
    const { x, y } = getLocalCoords(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') {
      const prev = lastPointerLocal;
      lastPointerLocal = { x, y };
      if (activeTool !== 'cursor' && (!prev || Math.hypot(x - prev.x, y - prev.y) >= 1.5)) {
        mouseMovedSinceTool = true;
      }
    }
    const anchor = pixelToAnchor(x, y);

    if (dragState && anchor) {
      const d = dragState.drawing;
      const o = dragState.orig;
      const dL = anchor.logical - dragState.startAnchor.logical;
      const dP = anchor.price - dragState.startAnchor.price;
      const minTick = Math.max(1e-6, Math.abs(d.p1?.price || 1) * 1e-6);

      if (d.type === 'horizontal_line') {
        d.p1.price = o.p1.price + dP;
      } else if (d.type === 'horizontal_ray') {
        if (dragState.handle === 'p1') {
          d.p1.logical = o.p1.logical + dL;
          d.p1.price = o.p1.price + dP;
        } else {
          d.p1.price = o.p1.price + dP;
        }
      } else if (d.type === 'rectangle' || d.type === 'measure' || d.type === 'fib_retracement') {
        if (dragState.handle === 'p1') {
          d.p1 = anchor;
        } else if (dragState.handle === 'p2') {
          d.p2 = anchor;
        } else if (dragState.handle === 'tr') {
          d.p2.logical = anchor.logical;
          d.p1.price = anchor.price;
        } else if (dragState.handle === 'bl') {
          d.p1.logical = anchor.logical;
          d.p2.price = anchor.price;
        } else {
          d.p1 = { logical: o.p1.logical + dL, price: o.p1.price + dP };
          d.p2 = { logical: o.p2.logical + dL, price: o.p2.price + dP };
        }
      } else if (d.type === 'long_position' || d.type === 'short_position') {
        const isLong = d.type === 'long_position';
        if (dragState.handle === 'tp') {
          d.targetPrice = isLong
            ? Math.max(d.p1.price + minTick, anchor.price)
            : Math.min(d.p1.price - minTick, anchor.price);
        } else if (dragState.handle === 'sl') {
          d.stopPrice = isLong
            ? Math.min(d.p1.price - minTick, anchor.price)
            : Math.max(d.p1.price + minTick, anchor.price);
        } else if (dragState.handle === 'tp_width') {
          d.targetPrice = isLong
            ? Math.max(d.p1.price + minTick, anchor.price)
            : Math.min(d.p1.price - minTick, anchor.price);
          d.p2.logical = Math.max(d.p1.logical + 0.5, anchor.logical);
        } else if (dragState.handle === 'sl_width') {
          d.stopPrice = isLong
            ? Math.min(d.p1.price - minTick, anchor.price)
            : Math.max(d.p1.price + minTick, anchor.price);
          d.p2.logical = Math.max(d.p1.logical + 0.5, anchor.logical);
        } else if (dragState.handle === 'width') {
          d.p2.logical = Math.max(d.p1.logical + 0.5, anchor.logical);
        } else if (dragState.handle === 'entry') {
          const minEntry = isLong ? d.stopPrice + minTick : d.targetPrice + minTick;
          const maxEntry = isLong ? d.targetPrice - minTick : d.stopPrice - minTick;
          d.p1 = {
            logical: Math.min(d.p2.logical - 0.5, anchor.logical),
            price: Math.max(minEntry, Math.min(maxEntry, anchor.price)),
          };
        } else {
          d.p1 = { logical: o.p1.logical + dL, price: o.p1.price + dP };
          d.p2 = { logical: o.p2.logical + dL, price: o.p2.price + dP };
          d.targetPrice = o.targetPrice + dP;
          d.stopPrice = o.stopPrice + dP;
        }
        updateSelectionBar();
      } else if (d.type === 'text_box') {
        d.p1 = { logical: o.p1.logical + dL, price: o.p1.price + dP };
      } else if (d.type === 'parallel_channel') {
        if (dragState.handle === 'p1') {
          d.p1 = anchor;
        } else if (dragState.handle === 'p2') {
          d.p2 = anchor;
        } else if (dragState.handle === 'offset') {
          const dl = d.p2.logical - d.p1.logical;
          const t = Math.abs(dl) > 1e-4 ? (anchor.logical - d.p1.logical) / dl : 0.5;
          const linePrice = d.p1.price + t * (d.p2.price - d.p1.price);
          d.offsetPrice = anchor.price - linePrice;
        } else {
          d.p1 = { logical: o.p1.logical + dL, price: o.p1.price + dP };
          d.p2 = { logical: o.p2.logical + dL, price: o.p2.price + dP };
        }
      }

      primitive.requestRedraw();
      return;
    }

    // Touch / Pen relative trackpad move: slide anywhere on screen to move the target dot by delta
    if (e.pointerType !== 'mouse' && touchDragCtx && e.pointerId === touchDragCtx.pointerId) {
      const dx = x - touchDragCtx.downX;
      const dy = y - touchDragCtx.downY;
      const dist = Math.hypot(dx, dy);
      touchDragCtx.maxDist = Math.max(touchDragCtx.maxDist, dist);
      if (touchDragCtx.maxDist <= 4) return;

      const rect = container?.getBoundingClientRect?.();
      const maxW = Math.max(40, (rect?.width || 800) - 6);
      const maxH = Math.max(40, (rect?.height || 500) - 6);
      const nextX = Math.max(6, Math.min(maxW, touchDragCtx.baseReticleX + dx));
      const nextY = Math.max(6, Math.min(maxH, touchDragCtx.baseReticleY + dy));
      if (setReticleAtLocal(nextX, nextY) && draft && placementReticle?.anchor) {
        updateDraftPreviewAtAnchor(placementReticle.anchor, nextX, nextY);
      }
      primitive.requestRedraw();
      return;
    }

    if (activeTool !== 'cursor') {
      if (e.pointerType !== 'mouse') return;
      if (anchor) {
        setReticleAtLocal(x, y);
      }
      if (draft && anchor) {
        updateDraftPreviewAtAnchor(anchor, x, y);
      }
      primitive.requestRedraw();
      return;
    }

    if (placementReticle) {
      placementReticle = null;
    }

    if (activeTool === 'cursor' && e.pointerType === 'mouse') {
      const hit = hitTest(x, y, 10, false);
      const nextHovered = hit ? hit.drawing.id : null;
      if (nextHovered !== hoveredId) {
        hoveredId = nextHovered;
        primitive.requestRedraw();
      }
      if (hit) {
        container.style.cursor =
          hit.handle === 'tp' || hit.handle === 'sl' || hit.drawing.type === 'horizontal_line'
            ? 'ns-resize'
            : hit.handle === 'width'
              ? 'ew-resize'
              : hit.handle === 'tp_width' || hit.handle === 'sl_width' || hit.handle === 'p1' || hit.handle === 'p2' || hit.handle === 'tr' || hit.handle === 'bl'
                ? 'nwse-resize'
                : 'move';
      } else {
        container.style.cursor = '';
      }
    }
  }

  function handlePointerUp(e) {
    tryReleasePointer(e?.pointerId);

    if (dragState) {
      dragState = null;
      persistDrawings();
      if (container) container.style.touchAction = activeTool === 'cursor' ? '' : 'none';
      setChartScrollEnabled(true);
      return;
    }

    // Touch / Pen Relative Aim & Tap-Confirm Completion
    if (e && e.pointerType !== 'mouse' && touchDragCtx && activeTool !== 'cursor') {
      const ctx = touchDragCtx;
      touchDragCtx = null;

      if (ctx.maxDist > 7) {
        // User slid finger anywhere on screen to aim the dot: keep dot locked there without plotting
        if (draft) {
          draft._touchStepReady = true;
        } else {
          touchAimConfirmed = true;
        }
        updateStatusPill();
        primitive.requestRedraw();
        setChartScrollEnabled(true);
        return;
      }

      // Clean tap: plot right at the currently aimed target dot (never jumps to finger tap coordinates)
      const plotAnchor = placementReticle?.anchor;
      if (plotAnchor) {
        touchAimConfirmed = false;
        placeOrAdvanceAtAnchor(plotAnchor, {
          fromTouchConfirm: true,
          x: placementReticle.x,
          y: placementReticle.y,
        });
      }
      setChartScrollEnabled(true);
      return;
    }

    if (draft && draft.type === 'horizontal_ray') {
      const finished = cleanFinishedDraft(draft);
      draft = null;
      commitDrawing(finished);
      setChartScrollEnabled(true);
      return;
    }

    if (draft && (draft.type === 'long_position' || draft.type === 'short_position')) {
      const finished = cleanFinishedDraft(draft);
      // Normalize left->right logical points so p1 is always left anchor & p2 is right edge
      if (finished.p2.logical < finished.p1.logical) {
        const minL = finished.p2.logical;
        const maxL = finished.p1.logical;
        finished.p1 = { ...finished.p1, logical: minL };
        finished.p2 = { ...finished.p2, logical: Math.max(minL + 2, maxL) };
      }
      draft = null;
      commitDrawing(finished);
      setChartScrollEnabled(true);
      return;
    }

    // Desktop Mouse: Support drag-to-draw in addition to 2-click placement
    if (
      draft &&
      (draft.type === 'measure' || draft.type === 'rectangle' || draft.type === 'fib_retracement') &&
      draft._downX != null &&
      e?.clientX != null
    ) {
      const { x, y } = getLocalCoords(e.clientX, e.clientY);
      const dragDist = Math.hypot(x - draft._downX, y - draft._downY);
      if (dragDist > 10) {
        const anchor = pixelToAnchor(x, y);
        if (anchor) draft.p2 = anchor;
        const finished = cleanFinishedDraft(draft);
        draft = null;
        commitDrawing(finished);
        setChartScrollEnabled(true);
        return;
      }
    }

    if (container && activeTool === 'cursor') {
      container.style.touchAction = '';
    }
    setChartScrollEnabled(true);
  }

  // Prevent LightweightCharts' native touchstart/touchmove listeners from hijacking mobile drags
  function handleTouchStartCapture(e) {
    if (!getChart?.() || !getSeries?.()) return;
    if (activeTool !== 'cursor') {
      e.stopPropagation();
      setChartScrollEnabled(false);
      return;
    }
    const touch = e.touches?.[0];
    if (!touch) return;
    const { x, y } = getLocalCoords(touch.clientX, touch.clientY);
    if (hitTest(x, y, 20, true)) {
      e.stopPropagation();
      setChartScrollEnabled(false);
    }
  }

  function handleTouchMoveCapture(e) {
    if (activeTool !== 'cursor' || dragState || draft) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }
  }

  function handleTouchEndCapture(e) {
    if (activeTool !== 'cursor' || dragState || draft) {
      e.stopPropagation();
    }
  }

  function handleKeyDown(e) {
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if (e.key === 'Escape') {
      if (draft) {
        draft = null;
        touchAimConfirmed = false;
        updateStatusPill();
        primitive.requestRedraw();
        return;
      }
      if (activeTool !== 'cursor') {
        setActiveTool('cursor');
        return;
      }
      if (transientMeasure) {
        transientMeasure = null;
        primitive.requestRedraw();
      }
      if (selectedId) {
        selectedId = null;
        updateSelectionBar();
        primitive.requestRedraw();
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedId) {
        e.preventDefault();
        deleteSelected();
      }
    } else if (e.altKey && (e.key === 'h' || e.key === 'H')) {
      e.preventDefault();
      setActiveTool('horizontal_line');
    } else if (e.altKey && (e.key === 'j' || e.key === 'J')) {
      e.preventDefault();
      setActiveTool('horizontal_ray');
    } else if (e.altKey && (e.key === 'f' || e.key === 'F')) {
      e.preventDefault();
      setActiveTool('fib_retracement');
    } else if (e.altKey && (e.key === 't' || e.key === 'T')) {
      e.preventDefault();
      setActiveTool('text_box');
    }
  }

  function handleDblClick(e) {
    if (activeTool !== 'cursor') return;
    if (!getChart?.() || !getSeries?.()) return;
    const { x, y } = getLocalCoords(e.clientX, e.clientY);
    const hit = hitTest(x, y, 12, false);
    if (hit && (hit.drawing?.type === 'fib_retracement' || hit.drawing?.type === 'text_box')) {
      e.stopPropagation();
      selectedId = hit.drawing.id;
      updateSelectionBar();
      if (hit.drawing.type === 'fib_retracement') {
        openFibSettingsModal(hit.drawing);
      } else if (hit.drawing.type === 'text_box') {
        openTextEditorModal(hit.drawing, false);
      }
    }
  }

  function handlePointerLeave() {
    lastPointerLocal = null;
    if (activeTool === 'cursor' && placementReticle) {
      placementReticle = null;
      primitive.requestRedraw();
    }
  }

  buildToolbarDOM();
  container?.addEventListener('touchstart', handleTouchStartCapture, { capture: true, passive: true });
  container?.addEventListener('touchmove', handleTouchMoveCapture, { capture: true, passive: false });
  container?.addEventListener('touchend', handleTouchEndCapture, { capture: true, passive: true });
  container?.addEventListener('touchcancel', handleTouchEndCapture, { capture: true, passive: true });
  container?.addEventListener('pointerdown', handlePointerDown, { capture: true });
  container?.addEventListener('pointermove', handlePointerMove, { capture: true });
  container?.addEventListener('pointerleave', handlePointerLeave);
  container?.addEventListener('dblclick', handleDblClick, { capture: true });
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerUp);
  window.addEventListener('tv:modals-closed', () => {
    if (activeTextEditorCleanup) {
      const fn = activeTextEditorCleanup;
      activeTextEditorCleanup = null;
      fn(false);
    }
  });
  document.addEventListener('keydown', handleKeyDown);

  return {
    attachPrimitive,
    syncContext() {
      selectedId = null;
      transientMeasure = null;
      draft = null;
      touchAimConfirmed = false;
      touchDragCtx = null;
      mouseMovedSinceTool = false;
      if (activeTool !== 'cursor') {
        spawnInitialReticle();
      } else {
        placementReticle = null;
      }
      updateSelectionBar();
      updateStatusPill();
      primitive.requestRedraw();
    },
    refresh() {
      primitive.requestRedraw();
    },
    setActiveTool,
    getActiveTool: () => activeTool,
  };
}
