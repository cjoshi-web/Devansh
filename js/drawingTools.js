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

import { ICONS } from './icons.js';

const STORAGE_DRAWINGS_KEY = 'devansh_drawings_v1';

const FIB_LEVELS = [
  { ratio: 0, color: '#787b86' },
  { ratio: 0.236, color: '#f23645' },
  { ratio: 0.382, color: '#ff9800' },
  { ratio: 0.5, color: '#4caf50' },
  { ratio: 0.618, color: '#089981' },
  { ratio: 0.786, color: '#00bcd4' },
  { ratio: 1, color: '#2962ff' },
];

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
  ctx.arc(x, y, isHovered ? 6 : 4.6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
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
            if (!manager.drawingsVisible) return;
            const list = manager.getRenderList();
            if (list.length === 0) return;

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
      const rightX = Math.max(leftX + 54, Math.max(x1, x2Raw));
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

      if (isSelected || isHovered) {
        drawPillLabel(ctx, formatNum(d.targetPrice), rightX + 6, yTp, upColor, '#ffffff', 'left');
        drawPillLabel(ctx, formatNum(entryP), rightX + 6, yEntry, '#475569', '#ffffff', 'left');
        drawPillLabel(ctx, formatNum(d.stopPrice), rightX + 6, ySl, downColor, '#ffffff', 'left');
        drawHandle(ctx, midX, yTp);
        drawHandle(ctx, midX, ySl);
        drawHandle(ctx, leftX, yEntry);
        drawHandle(ctx, rightX, yEntry);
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

      const leftX = Math.min(p1.x, p2.x);
      const rightX = Math.max(leftX + 110, Math.max(p1.x, p2.x));
      const priceRange = d.p2.price - d.p1.price;

      // Dashed diagonal trendline between A and B
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.45)' : 'rgba(15,23,42,0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();

      const levelCoords = FIB_LEVELS.map((lvl) => {
        const lvlPrice = d.p2.price - priceRange * lvl.ratio;
        const y = series.priceToCoordinate(lvlPrice);
        return { ...lvl, price: lvlPrice, y };
      }).filter((l) => l.y != null && Number.isFinite(l.y));

      // Shaded bands between consecutive levels
      for (let i = 0; i < levelCoords.length - 1; i++) {
        const a = levelCoords[i];
        const b = levelCoords[i + 1];
        ctx.fillStyle = withAlpha(b.color, 0.09);
        ctx.fillRect(leftX, Math.min(a.y, b.y), rightX - leftX, Math.abs(b.y - a.y));
      }

      // Level lines & crisp labels
      for (const lvl of levelCoords) {
        ctx.beginPath();
        ctx.moveTo(leftX, lvl.y);
        ctx.lineTo(rightX, lvl.y);
        ctx.strokeStyle = lvl.color;
        ctx.lineWidth = lvl.ratio === 0.5 || lvl.ratio === 0.618 ? 1.6 : 1.15;
        ctx.stroke();

        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        ctx.fillStyle = lvl.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${lvl.ratio} (${formatNum(lvl.price)})`, leftX + 4, lvl.y - 2);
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
  let scrollLocked = false;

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
      return parsed && typeof parsed === 'object' ? parsed : {};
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

  // Hit-testing for selection, hover cursor, and handle dragging
  function hitTest(x, y, threshold = 9) {
    const chart = getChart?.();
    const series = getSeries?.();
    if (!chart || !series || !drawingsVisible) return null;
    const timeScale = chart.timeScale();
    const list = getCurrentDrawings();

    // Check from top-most (last drawn) to bottom
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      if (d.visible === false) continue;

      if (d.type === 'horizontal_line') {
        const ly = series.priceToCoordinate(d.p1.price);
        if (ly != null && Math.abs(y - ly) <= threshold) {
          return { drawing: d, handle: 'body' };
        }
      } else if (d.type === 'horizontal_ray') {
        const ax = timeScale.logicalToCoordinate(d.p1.logical);
        const ay = series.priceToCoordinate(d.p1.price);
        if (ax != null && ay != null) {
          if (Math.hypot(x - ax, y - ay) <= threshold + 2) return { drawing: d, handle: 'p1' };
          if (x >= ax - threshold && Math.abs(y - ay) <= threshold) {
            return { drawing: d, handle: 'body' };
          }
        }
      } else if (d.type === 'rectangle') {
        const x1 = timeScale.logicalToCoordinate(d.p1.logical);
        const y1 = series.priceToCoordinate(d.p1.price);
        const x2 = timeScale.logicalToCoordinate(d.p2.logical);
        const y2 = series.priceToCoordinate(d.p2.price);
        if (x1 != null && y1 != null && x2 != null && y2 != null) {
          if (Math.hypot(x - x1, y - y1) <= threshold + 2) return { drawing: d, handle: 'p1' };
          if (Math.hypot(x - x2, y - y2) <= threshold + 2) return { drawing: d, handle: 'p2' };
          if (Math.hypot(x - x2, y - y1) <= threshold + 2) return { drawing: d, handle: 'tr' };
          if (Math.hypot(x - x1, y - y2) <= threshold + 2) return { drawing: d, handle: 'bl' };
          const rx = Math.min(x1, x2);
          const rw = Math.max(x1, x2);
          const ry = Math.min(y1, y2);
          const rh = Math.max(y1, y2);
          if (x >= rx - 4 && x <= rw + 4 && y >= ry - 4 && y <= rh + 4) {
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
          const rightX = Math.max(leftX + 54, Math.max(x1, x2Raw));
          const midX = (leftX + rightX) / 2;
          if (Math.hypot(x - midX, y - yTp) <= threshold + 3) return { drawing: d, handle: 'tp' };
          if (Math.hypot(x - midX, y - ySl) <= threshold + 3) return { drawing: d, handle: 'sl' };
          if (Math.hypot(x - leftX, y - yEntry) <= threshold + 3) return { drawing: d, handle: 'entry' };
          if (Math.hypot(x - rightX, y - yEntry) <= threshold + 3) return { drawing: d, handle: 'width' };
          const topY = Math.min(yTp, ySl, yEntry);
          const botY = Math.max(yTp, ySl, yEntry);
          if (x >= leftX && x <= rightX && y >= topY - 4 && y <= botY + 4) {
            return { drawing: d, handle: 'body' };
          }
        }
      } else if (d.type === 'fib_retracement') {
        const x1 = timeScale.logicalToCoordinate(d.p1.logical);
        const y1 = series.priceToCoordinate(d.p1.price);
        const x2 = timeScale.logicalToCoordinate(d.p2.logical);
        const y2 = series.priceToCoordinate(d.p2.price);
        if (x1 != null && y1 != null && x2 != null && y2 != null) {
          if (Math.hypot(x - x1, y - y1) <= threshold + 3) return { drawing: d, handle: 'p1' };
          if (Math.hypot(x - x2, y - y2) <= threshold + 3) return { drawing: d, handle: 'p2' };
          const leftX = Math.min(x1, x2);
          const rightX = Math.max(leftX + 110, Math.max(x1, x2));
          const topY = Math.min(y1, y2);
          const botY = Math.max(y1, y2);
          if (x >= leftX && x <= rightX && y >= topY - 8 && y <= botY + 8) {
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
          if (Math.hypot(x - x1, y - y1) <= threshold + 3) return { drawing: d, handle: 'p1' };
          if (Math.hypot(x - x2, y - y2) <= threshold + 3) return { drawing: d, handle: 'p2' };
          const midBx = (x1 + x2) / 2;
          const midBy = (y1b + y2b) / 2;
          if (Math.hypot(x - midBx, y - midBy) <= threshold + 3) return { drawing: d, handle: 'offset' };
          if (
            distToSegment(x, y, x1, y1, x2, y2) <= threshold ||
            distToSegment(x, y, x1, y1b, x2, y2b) <= threshold
          ) {
            return { drawing: d, handle: 'body' };
          }
          // Inside channel body check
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
    let hint = 'Click on chart to place';
    if (activeTool === 'measure' || activeTool === 'rectangle' || activeTool === 'fib_retracement') {
      hint = draft ? 'Click second point to finish' : 'Click & drag or click 2 points';
    } else if (activeTool === 'parallel_channel') {
      if (!draft) hint = 'Step 1/3: Click start of trendline';
      else if (draft._step === 2) hint = 'Step 2/3: Click end of trendline';
      else if (draft._step === 3) hint = 'Step 3/3: Click channel width';
    } else if (activeTool === 'long_position' || activeTool === 'short_position') {
      hint = 'Click entry price on chart';
    } else if (activeTool === 'horizontal_ray' || activeTool === 'horizontal_line') {
      hint = 'Click price level on chart';
    }

    statusPillEl.innerHTML = '';
    const dot = document.createElement('span');
    dot.className = 'draw-status-dot';
    const txt = document.createElement('span');
    txt.textContent = `${label} · ${hint}`;
    const escBtn = document.createElement('button');
    escBtn.type = 'button';
    escBtn.className = 'draw-status-cancel';
    escBtn.textContent = 'Esc';
    escBtn.addEventListener('click', () => setActiveTool('cursor'));

    statusPillEl.appendChild(dot);
    statusPillEl.appendChild(txt);
    statusPillEl.appendChild(escBtn);
    statusPillEl.classList.remove('hidden');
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
        btn.title = `Set Risk:Reward to 1:${ratio}`;
        btn.addEventListener('click', () => {
          const risk = Math.max(0.01, Math.abs(selected.p1.price - selected.stopPrice));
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
    } else {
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

  function setActiveTool(tool) {
    activeTool = tool || 'cursor';
    draft = null;
    if (activeTool !== 'cursor') {
      selectedId = null;
      updateSelectionBar();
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
  // Pointer Interaction on Chart Container (Capture Phase)
  // =========================================================================
  function commitDrawing(item) {
    if (item.type === 'measure') {
      transientMeasure = item;
      setActiveTool('cursor');
      return;
    }
    const list = getCurrentDrawings();
    list.push(item);
    persistDrawings();
    selectedId = item.id;
    setActiveTool('cursor');
    updateSelectionBar();
    primitive.requestRedraw();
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

      if (activeTool === 'horizontal_line') {
        commitDrawing({
          id: uid(),
          type: 'horizontal_line',
          p1: anchor,
          color: '#2962ff',
        });
        return;
      }

      if (activeTool === 'horizontal_ray') {
        commitDrawing({
          id: uid(),
          type: 'horizontal_ray',
          p1: anchor,
          color: '#06b6d4',
        });
        return;
      }

      if (activeTool === 'long_position' || activeTool === 'short_position') {
        const isLong = activeTool === 'long_position';
        const unit = getDefaultUnitPrice(anchor.price);
        commitDrawing({
          id: uid(),
          type: activeTool,
          p1: anchor,
          p2: { logical: anchor.logical + 18, price: anchor.price },
          targetPrice: isLong ? anchor.price + unit * 2 : anchor.price - unit * 2,
          stopPrice: isLong ? anchor.price - unit : anchor.price + unit,
        });
        return;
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
            _downX: x,
            _downY: y,
          };
          updateStatusPill();
          primitive.requestRedraw();
        } else {
          draft.p2 = anchor;
          const finished = { ...draft };
          delete finished._downX;
          delete finished._downY;
          delete finished._isPreview;
          draft = null;
          commitDrawing(finished);
        }
        return;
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
          };
          updateStatusPill();
          primitive.requestRedraw();
        } else if (draft._step === 2) {
          draft.p2 = anchor;
          draft._step = 3;
          updateStatusPill();
          primitive.requestRedraw();
        } else if (draft._step === 3) {
          const dl = draft.p2.logical - draft.p1.logical;
          const t = Math.abs(dl) > 1e-4 ? (anchor.logical - draft.p1.logical) / dl : 0;
          const linePrice = draft.p1.price + t * (draft.p2.price - draft.p1.price);
          draft.offsetPrice = anchor.price - linePrice;
          const finished = { ...draft };
          delete finished._step;
          delete finished._isPreview;
          draft = null;
          commitDrawing(finished);
        }
        return;
      }
      return;
    }

    // 2. Cursor Mode: Check if user clicked on an existing drawing or handle
    const hitRadius = e.pointerType === 'touch' ? 18 : 9;
    const hit = hitTest(x, y, hitRadius);
    if (hit) {
      e.stopPropagation();
      setChartScrollEnabled(false);
      if (container) container.style.touchAction = 'none';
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
    const anchor = pixelToAnchor(x, y);

    if (dragState && anchor) {
      const d = dragState.drawing;
      const o = dragState.orig;
      const dL = anchor.logical - dragState.startAnchor.logical;
      const dP = anchor.price - dragState.startAnchor.price;

      if (d.type === 'horizontal_line') {
        d.p1.price = o.p1.price + dP;
      } else if (d.type === 'horizontal_ray') {
        if (dragState.handle === 'p1') {
          d.p1.logical = o.p1.logical + dL;
          d.p1.price = o.p1.price + dP;
        } else {
          d.p1.price = o.p1.price + dP;
        }
      } else if (d.type === 'rectangle' || d.type === 'fib_retracement') {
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
            ? Math.max(d.p1.price + 0.01, anchor.price)
            : Math.min(d.p1.price - 0.01, anchor.price);
        } else if (dragState.handle === 'sl') {
          d.stopPrice = isLong
            ? Math.min(d.p1.price - 0.01, anchor.price)
            : Math.max(d.p1.price + 0.01, anchor.price);
        } else if (dragState.handle === 'width') {
          d.p2.logical = Math.max(d.p1.logical + 4, anchor.logical);
        } else {
          d.p1 = { logical: o.p1.logical + dL, price: o.p1.price + dP };
          d.p2 = { logical: o.p2.logical + dL, price: o.p2.price + dP };
          d.targetPrice = o.targetPrice + dP;
          d.stopPrice = o.stopPrice + dP;
        }
        updateSelectionBar();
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

    if (draft && anchor) {
      if (draft.type === 'parallel_channel') {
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
      primitive.requestRedraw();
      return;
    }

    if (activeTool === 'cursor') {
      const hit = hitTest(x, y);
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
              : 'move';
      } else {
        container.style.cursor = '';
      }
    }
  }

  function handlePointerUp(e) {
    if (dragState) {
      dragState = null;
      persistDrawings();
      if (container) container.style.touchAction = activeTool === 'cursor' ? '' : 'none';
      setChartScrollEnabled(true);
      return;
    }

    // Support drag-to-draw in addition to 2-click placement
    if (
      draft &&
      (draft.type === 'measure' || draft.type === 'rectangle' || draft.type === 'fib_retracement') &&
      draft._downX != null
    ) {
      const { x, y } = getLocalCoords(e.clientX, e.clientY);
      const dragDist = Math.hypot(x - draft._downX, y - draft._downY);
      if (dragDist > 12) {
        const anchor = pixelToAnchor(x, y);
        if (anchor) draft.p2 = anchor;
        const finished = { ...draft };
        delete finished._downX;
        delete finished._downY;
        delete finished._isPreview;
        draft = null;
        commitDrawing(finished);
      }
    }

    if (container && activeTool === 'cursor') {
      container.style.touchAction = '';
    }
    setChartScrollEnabled(true);
  }

  function handleKeyDown(e) {
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if (e.key === 'Escape') {
      if (draft) {
        draft = null;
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
    }
  }

  buildToolbarDOM();
  container?.addEventListener('pointerdown', handlePointerDown, { capture: true });
  container?.addEventListener('pointermove', handlePointerMove, { capture: true });
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerUp);
  document.addEventListener('keydown', handleKeyDown);

  return {
    attachPrimitive,
    syncContext() {
      selectedId = null;
      transientMeasure = null;
      draft = null;
      updateSelectionBar();
      updateStatusPill();
      primitive.requestRedraw();
    },
    refresh() {
      primitive.requestRedraw();
    },
    setActiveTool,
  };
}
