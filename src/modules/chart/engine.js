/**
 * Main Application Entry Point
 *
 * Defaults:
 *   - Symbol: NIFTY 50 (^NSEI)
 *   - Timeframe: 5m
 *   - Chart Type: Renko (Dr. Devendra ÷12)
 *   - Theme: Obsidian Gold (Dark) + Aurora Mesh + Neon Glow
 *   - Features: Multi-Chart Split Layout (1x / 2x / 4x + Crosshair Sync) & Bar Replay
 */

import { fetchChartData, getFriendlySymbolName } from '../../core/api.js';
import { buildRenko, transformChartData } from './chartTypes.js';
import {
  CandleStylePrimitive,
  IndicatorManager,
  getIndicatorDefinition,
} from '../indicators/index.js';
import { createUIController, getCandlePointsDisplay } from '../ui/index.js';
import {
  initNotificationsManager,
  checkAndSendIndicatorAlerts,
  syncBackgroundAlertsConfig,
} from '../notifications/index.js';
import { initPWA } from '../pwa/index.js';
import { formatTimeframeCode, isIntradayTimeframe, getStepSeconds } from '../../core/timeframes.js';
import {
  DEFAULT_APPEARANCE,
  getThemeMeta,
  hexToRgba,
  loadSavedAppearance,
  normalizeRenderMode,
  resolveRenderProfile,
  saveAppearance,
} from '../appearance/index.js';
import { ensureIconGradientDefs, ICONS } from '../../core/icons.js';
import { createDrawingManager } from '../drawing/index.js';
import { createReplayController } from '../replay/index.js';
import {
  DEFAULT_SESSION_SETTINGS,
  SessionOverlayPrimitive,
  computeSessionOverlays,
} from '../sessions/index.js';
import { performLogout } from '../auth/index.js';
import {
  CONFIGURABLE_CHART_TYPES,
  DEFAULT_CHART_SETTINGS,
  STORAGE_THEME_KEY,
  createIndicatorInstanceId,
  isNonLinearBoxType,
  isSpecialPrimitiveType,
  loadSavedChartSettings,
  saveChartSettings,
} from '../../core/config.js';
import {
  filterCandlesByExtendedHours,
  findNearestBarByRealTime,
  formatRealTimestamp,
  getLineStyleEnum,
} from '../../core/format.js';

const initialAppearance = loadSavedAppearance();

function isAutoZoomChartActive(pane) {
  if (!pane) return false;
  return Boolean(state.chartSettings?.auto_zoom?.enabled !== false) && pane.chartType === 'auto_chart';
}

const state = {
  theme: initialAppearance.theme || 'light',
  appearance: initialAppearance,
  isFullscreen: false,
  layout: '1x1', // '1x1' | '2x1' | '1x2' | '2x2'
  syncOptions: {
    crosshair: true,
    symbol: false,
    interval: false,
  },
  renko: {
    boxMode: 'dr_devendra', // 'atr' | 'auto_vol' | 'dr_devendra' | 'fixed' | 'pct_ltp' | 'pct_compounding'
    atrLength: 5,
    fixedBoxSize: 50,
    pctValue: 0.25,
    autoPreset: 'intraday', // 'scalp' | 'intraday' | 'swing' | 'custom'
    autoBricksPerDay: 14,
    devendraDivisor: 12,
    sourceMaType: 'None',
    sourceMaLength: 5,
  },
  chartSettings: loadSavedChartSettings(),
  activeIndicators: [],
  mtfCandlesCache: new Map(), // key: `${symbol}::${tf}` -> candles[]
};

const PANE_DEFAULTS = [
  { symbol: '^NSEI', name: 'NIFTY 50', interval: '5m', chartType: 'candlesticks' },
  { symbol: '^NSEI', name: 'NIFTY 50', interval: '5m', chartType: 'renko' },
  { symbol: '^NSEBANK', name: 'NIFTY BANK', interval: '30m', chartType: 'renko' },
  { symbol: 'RELIANCE.NS', name: 'RELIANCE', interval: '15m', chartType: 'candlesticks' },
];

const panes = [];
let activePaneIndex = 0;
let isSyncingCrosshair = false;
let drawingManager = null;
let replayController = null;

function createPaneState(index) {
  const def = PANE_DEFAULTS[index] || PANE_DEFAULTS[0];
  return {
    index,
    el: document.getElementById(`pane-${index}`),
    containerEl: document.getElementById(index === 0 ? 'chart-container' : `chart-container-${index}`),
    badgeEl: document.getElementById(`pane-badge-${index}`),
    symbol: def.symbol,
    interval: def.interval,
    chartType: def.chartType,
    chart: null,
    mainSeries: null,
    ltpPriceLine: null,
    volumeSeries: null,
    candleStylePrimitive: null,
    sessionPrimitive: null,
    hoverPtsEl: null,
    yZoomFactor: 1,
    indicatorManager: new IndicatorManager(),
    allRawCandles: [],
    fullRawCandles: [],
    rawCandles: [],
    renkoBars: [],
    renderedBars: [],
    chartMeta: null,
    realTimeMap: new Map(),
    isNonLinearTime: true,
    meta: {
      symbol: def.symbol,
      name: def.name,
      exchange: 'NSE',
      currency: 'INR',
      gmtOffsetSeconds: 19800,
      regularMarketPrice: 0,
      previousClose: 0,
    },
    lastBarColors: null,
    hasCustomBarColors: false,
    hoveredBar: null,
    currentBoxSize: 0,
    currentAtrValue: 0,
    currentDailyVol: 0,
    currentDevendraAtr: 0,
    resizeObserver: null,
    subPanesWrapEl: null,
    subPanes: new Map(),
    isSyncingSubRange: false,
  };
}

function getActivePane() {
  return panes[activePaneIndex] || panes[0];
}

function getVisiblePaneCount() {
  if (state.layout === '2x2') return 4;
  if (state.layout === '2x1' || state.layout === '1x2') return 2;
  return 1;
}

function getVisiblePanes() {
  return panes.slice(0, getVisiblePaneCount());
}



function buildChartOptionsFromAppearance(pane) {
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const themeMeta = getThemeMeta(appCfg.theme);
  const LWC = window.LightweightCharts;

  const gridStyleVal = getLineStyleEnum(appCfg.gridStyle);
  const showVert = appCfg.gridMode === 'both' || appCfg.gridMode === 'vert';
  const showHorz = appCfg.gridMode === 'both' || appCfg.gridMode === 'horz';

  const crossVisible = appCfg.crosshairStyle !== 'none';
  const crossStyleVal = getLineStyleEnum(appCfg.crosshairStyle);
  const crossMode = LWC
    ? appCfg.crosshairMagnet
      ? LWC.CrosshairMode.Magnet
      : LWC.CrosshairMode.Normal
    : 0;

  const wmColor = themeMeta.isDark
    ? 'rgba(226, 232, 240, 0.16)'
    : 'rgba(15, 23, 42, 0.13)';
  const wmSymbol = getFriendlySymbolName(pane?.meta?.symbol || pane?.symbol, pane?.meta?.name);
  const wmText = `${wmSymbol.toUpperCase()} · ${String(pane?.interval || '5m').toUpperCase()}`;
  const isCompactPane = getVisiblePaneCount() > 1;

  const showPriceScale = appCfg.showPriceScale !== false;

  return {
    layout: {
      background: { type: 'solid', color: themeMeta.bg },
      textColor: themeMeta.text,
      fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
      attributionLogo: false,
    },
    grid: {
      vertLines: { visible: showVert, color: themeMeta.grid, style: gridStyleVal },
      horzLines: { visible: showHorz, color: themeMeta.grid, style: gridStyleVal },
    },
    rightPriceScale: {
      visible: showPriceScale,
      borderColor: themeMeta.border,
    },
    timeScale: {
      borderColor: themeMeta.border,
    },
    crosshair: {
      mode: crossMode,
      vertLine: {
        visible: crossVisible,
        style: crossStyleVal,
        color: themeMeta.crosshair,
        labelBackgroundColor: themeMeta.crosshairLabel,
      },
      horzLine: {
        visible: crossVisible,
        style: crossStyleVal,
        color: themeMeta.crosshair,
        labelBackgroundColor: themeMeta.crosshairLabel,
      },
    },
    watermark: {
      visible: Boolean(appCfg.showWatermark),
      fontSize: isCompactPane ? 26 : window.innerWidth < 768 ? 34 : 54,
      horzAlign: 'center',
      vertAlign: 'center',
      color: wmColor,
      text: wmText,
    },
  };
}



function syncCrosshairFromPane(sourcePane, param) {
  if (!state.syncOptions.crosshair || isSyncingCrosshair) return;
  if (getVisiblePaneCount() <= 1) return;

  isSyncingCrosshair = true;
  try {
    if (!param || !param.time) {
      for (const other of getVisiblePanes()) {
        if (other.index === sourcePane.index || !other.chart) continue;
        other.hoveredBar = null;
        try {
          other.chart.clearCrosshairPosition();
        } catch {
          // Ignore
        }
        updatePaneBadge(other);
      }
      return;
    }

    const sourceRealTime = sourcePane.realTimeMap.get(param.time) ?? param.time;
    for (const other of getVisiblePanes()) {
      if (other.index === sourcePane.index || !other.chart || !other.mainSeries) continue;
      const match = findNearestBarByRealTime(other, sourceRealTime);
      if (match) {
        other.hoveredBar = match;
        try {
          other.chart.setCrosshairPosition(match.close, match.time, other.mainSeries);
        } catch {
          // Ignore
        }
        if (other.index === 0) refreshPrimaryLegend();
        else updatePaneBadge(other);
      }
    }
  } finally {
    isSyncingCrosshair = false;
  }
}

function syncSubPaneCrosshairs(pane, time) {
  if (!pane?.subPanes || pane.subPanes.size === 0) return;
  for (const sp of pane.subPanes.values()) {
    if (!sp?.chart || !sp.primarySeries) continue;
    updateSubPaneHeaderValues(sp, time);
    if (time == null) {
      try {
        sp.chart.clearCrosshairPosition();
      } catch {
        // Ignore
      }
      continue;
    }
    const pt = sp.primarySeriesData?.get(time);
    if (pt != null && Number.isFinite(pt)) {
      try {
        sp.chart.setCrosshairPosition(pt, time, sp.primarySeries);
      } catch {
        // Ignore
      }
    }
  }
}

function updateSubPaneHeaderValues(sp, time) {
  if (!sp?.valsEl || !sp?.output) return;
  const lines = Array.isArray(sp.output.lines) ? sp.output.lines : [];
  const legendEntry = time != null ? sp.output.legendMap?.get(time) : null;
  const fallbackEntry = sp.output.latestSummary || null;
  const info = legendEntry || fallbackEntry;

  sp.valsEl.innerHTML = '';
  if (info && Array.isArray(info.items) && info.items.length > 0) {
    for (const item of info.items) {
      const span = document.createElement('span');
      span.style.color = item.color || 'var(--tv-text)';
      span.textContent = item.text;
      sp.valsEl.appendChild(span);
    }
    return;
  }

  for (const ln of lines) {
    const val = time != null && sp.lineValueMaps?.get(ln)?.has(time)
      ? sp.lineValueMaps.get(ln).get(time)
      : sp.latestLineValues?.get(ln);
    if (!Number.isFinite(val)) continue;
    const span = document.createElement('span');
    span.style.color = ln.color || 'var(--tv-text)';
    const formatted = sp.output.valueFormatter
      ? sp.output.valueFormatter(val)
      : Math.abs(val) >= 1000
        ? val.toLocaleString('en-US', { maximumFractionDigits: 2 })
        : val.toFixed(2);
    span.textContent = ln.shortLabel ? `${ln.shortLabel} ${formatted}` : formatted;
    sp.valsEl.appendChild(span);
  }
}

function destroySubPaneState(sp) {
  if (!sp) return;
  try {
    sp.resizeObserver?.disconnect();
  } catch {
    // Ignore
  }
  try {
    sp.logoObserver?.disconnect();
  } catch {
    // Ignore
  }
  try {
    sp.chart?.remove();
  } catch {
    // Ignore
  }
  try {
    sp.rootEl?.remove();
  } catch {
    // Ignore
  }
}

const OSC_HEIGHTS_STORAGE_KEY = 'devansh_osc_heights_v1';
const OSC_Y_ZOOMS_STORAGE_KEY = 'devansh_osc_y_zoom_v1';
const OSC_MIN_HEIGHT = 56;
const OSC_MIN_BOTTOM_HEIGHT = 76;

function getDefaultOscHeight() {
  return window.innerWidth <= 767 ? 96 : 124;
}

function getMinOscHeight(isBottomMost = false) {
  return isBottomMost ? OSC_MIN_BOTTOM_HEIGHT : OSC_MIN_HEIGHT;
}

function getMaxOscHeight(pane) {
  const paneH = pane?.el?.clientHeight || window.innerHeight || 600;
  return Math.max(180, Math.round(paneH * 0.65));
}

function clampOscHeight(h, pane, isBottomMost = false) {
  const minH = getMinOscHeight(isBottomMost);
  const num = Number(h);
  if (!Number.isFinite(num)) return Math.max(minH, getDefaultOscHeight());
  return Math.max(minH, Math.min(getMaxOscHeight(pane), Math.round(num)));
}

function loadSavedOscHeights() {
  try {
    const raw = localStorage.getItem(OSC_HEIGHTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getSavedOscHeight(instanceKey, defId, pane, isBottomMost = false) {
  const map = loadSavedOscHeights();
  const saved = map[instanceKey] ?? map[defId];
  return Number.isFinite(Number(saved))
    ? clampOscHeight(saved, pane, isBottomMost)
    : clampOscHeight(getDefaultOscHeight(), pane, isBottomMost);
}

function saveOscHeight(instanceKey, defId, heightPx) {
  try {
    const map = loadSavedOscHeights();
    const rounded = Math.round(heightPx);
    map[instanceKey] = rounded;
    if (defId) map[defId] = rounded;
    localStorage.setItem(OSC_HEIGHTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function clearSavedOscHeight(instanceKey, defId) {
  try {
    const map = loadSavedOscHeights();
    delete map[instanceKey];
    if (defId) delete map[defId];
    localStorage.setItem(OSC_HEIGHTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

function loadSavedOscYZooms() {
  try {
    const raw = localStorage.getItem(OSC_Y_ZOOMS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getSavedOscYZoom(instanceKey, defId) {
  const map = loadSavedOscYZooms();
  const saved = Number(map[instanceKey] ?? map[defId]);
  if (!Number.isFinite(saved)) return 1;
  return Math.max(0.25, Math.min(5.0, saved));
}

function saveOscYZoom(instanceKey, defId, zoomVal) {
  try {
    const map = loadSavedOscYZooms();
    const clamped = Math.max(0.25, Math.min(5.0, Number(zoomVal) || 1));
    if (Math.abs(clamped - 1) <= 0.015) {
      delete map[instanceKey];
      if (defId) delete map[defId];
    } else {
      const rounded = Math.round(clamped * 100) / 100;
      map[instanceKey] = rounded;
      if (defId) map[defId] = rounded;
    }
    localStorage.setItem(OSC_Y_ZOOMS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

function getSubPaneVisualConfig(heightPx, isBottomMost) {
  const plotH = Math.max(0, (Number(heightPx) || getDefaultOscHeight()) - (isBottomMost ? 26 : 0));
  if (plotH <= 64) {
    return {
      tier: 'compact',
      fontSize: 9.5,
      scaleMargins: { top: 0.07, bottom: 0.06 },
    };
  }
  if (plotH >= 145) {
    return {
      tier: 'tall',
      fontSize: 12,
      scaleMargins: { top: 0.14, bottom: 0.12 },
    };
  }
  return {
    tier: 'normal',
    fontSize: 11,
    scaleMargins: { top: 0.11, bottom: 0.09 },
  };
}

function computeCombinedVisibleRange(sp) {
  const list = Array.isArray(sp?.seriesDataList) ? sp.seriesDataList : [];
  if (list.length === 0 || !sp?.chart) return null;
  const lr = sp.chart.timeScale?.().getVisibleLogicalRange?.();
  const minTimeIdx = lr && Number.isFinite(lr.from) ? Math.floor(lr.from) - 1 : -Infinity;
  const maxTimeIdx = lr && Number.isFinite(lr.to) ? Math.ceil(lr.to) + 1 : Infinity;

  // Map visible logical indices to time bounds via main pane bars when available
  let minTime = -Infinity;
  let maxTime = Infinity;
  const bars = sp.paneRef?.renderedBars;
  if (Array.isArray(bars) && bars.length > 0 && Number.isFinite(minTimeIdx) && Number.isFinite(maxTimeIdx)) {
    const lo = Math.max(0, Math.min(bars.length - 1, minTimeIdx));
    const hi = Math.max(0, Math.min(bars.length - 1, maxTimeIdx));
    minTime = bars[lo].time;
    maxTime = bars[hi].time;
  }

  let minV = Infinity;
  let maxV = -Infinity;
  for (const dataArr of list) {
    for (let i = 0; i < dataArr.length; i++) {
      const pt = dataArr[i];
      if (!pt || !Number.isFinite(pt.value)) continue;
      if (pt.time < minTime || pt.time > maxTime) continue;
      if (pt.value < minV) minV = pt.value;
      if (pt.value > maxV) maxV = pt.value;
    }
  }
  if (!Number.isFinite(minV) || !Number.isFinite(maxV)) {
    for (const dataArr of list) {
      for (let i = 0; i < dataArr.length; i++) {
        const pt = dataArr[i];
        if (!pt || !Number.isFinite(pt.value)) continue;
        if (pt.value < minV) minV = pt.value;
        if (pt.value > maxV) maxV = pt.value;
      }
    }
  }
  if (!Number.isFinite(minV) || !Number.isFinite(maxV)) return null;
  return { minValue: minV, maxValue: maxV };
}

function makeSubPaneAutoscaleProvider(sp, isPrimary) {
  return (original) => {
    const z = sp?.yZoomFactor ?? 1;
    if (Math.abs(z - 1) <= 0.015) {
      return original();
    }
    if (!isPrimary) {
      return null;
    }
    const combined = computeCombinedVisibleRange(sp);
    const base = combined || original()?.priceRange;
    if (!base || !Number.isFinite(base.minValue) || !Number.isFinite(base.maxValue)) {
      return original();
    }
    const mid = (base.minValue + base.maxValue) / 2;
    const rawHalf = (base.maxValue - base.minValue) / 2;
    const half = rawHalf > 1e-9 ? rawHalf : Math.max(Math.abs(mid) * 0.1, 1);
    const scaledHalf = half / z;
    return {
      priceRange: {
        minValue: mid - scaledHalf,
        maxValue: mid + scaledHalf,
      },
    };
  };
}

function syncSubPaneZoomUI(sp, active = false) {
  if (!sp?.yZoomHudEl || !sp?.yZoomLabelBtn) return;
  const z = sp.yZoomFactor ?? 1;
  const isDefault = Math.abs(z - 1) <= 0.015;
  sp.yZoomLabelBtn.textContent = isDefault ? 'Auto' : `${z.toFixed(2).replace(/\.00$/, '')}×`;
  sp.yZoomHudEl.classList.toggle('is-zoomed', !isDefault);
  sp.yZoomHudEl.classList.toggle('is-bottom', Boolean(sp.isBottomMost));
  const showPriceScale = state.appearance?.showPriceScale !== false;
  sp.yZoomHudEl.classList.toggle('has-scale', showPriceScale);
  sp.yZoomRailEl?.classList.toggle('hidden', showPriceScale);
  if (active) {
    sp.yZoomHudEl.classList.add('is-active');
    clearTimeout(sp._yZoomFadeTimer);
    sp._yZoomFadeTimer = setTimeout(() => {
      sp.yZoomHudEl?.classList.remove('is-active');
    }, 1200);
  }
}

function syncSubPaneVisualScale(sp, heightPx) {
  if (!sp?.rootEl || !sp?.chart) return;
  const h = Number(heightPx) || sp.rootEl.getBoundingClientRect().height || getDefaultOscHeight();
  const cfg = getSubPaneVisualConfig(h, Boolean(sp.isBottomMost));
  sp.rootEl.classList.toggle('is-compact', cfg.tier === 'compact');
  sp.rootEl.classList.toggle('is-tall', cfg.tier === 'tall');
  const prevTier = sp._visualTier;
  sp._visualTier = cfg.tier;
  if (prevTier !== cfg.tier) {
    try {
      sp.chart.applyOptions({
        layout: { fontSize: cfg.fontSize },
        rightPriceScale: { scaleMargins: cfg.scaleMargins },
      });
    } catch {
      // Ignore
    }
  }
  syncSubPaneZoomUI(sp, false);
}

function resizeSubPaneChartNow(sp) {
  if (!sp?.chart || !sp?.canvasEl) return;
  const w = Math.floor(sp.canvasEl.clientWidth);
  const h = Math.floor(sp.canvasEl.clientHeight);
  if (w > 0 && h > 0) {
    try {
      sp.chart.resize(w, h);
    } catch {
      try {
        sp.chart.applyOptions({ width: w, height: h });
      } catch {
        // Ignore
      }
    }
  }
}

function syncSubPanesForPane(pane) {
  if (!pane?.el || !pane?.chart) return;
  if (!pane.subPanesWrapEl) {
    const wrap = document.createElement('div');
    wrap.className = 'osc-subpanes-wrap';
    pane.el.appendChild(wrap);
    pane.subPanesWrapEl = wrap;
  }

  const subOutputs = Array.isArray(pane.indicatorManager?.subPaneOutputs)
    ? pane.indicatorManager.subPaneOutputs
    : [];
  const activeKeys = new Set(subOutputs.map((s) => s.instanceKey));

  // Remove old subpanes
  for (const [key, sp] of pane.subPanes.entries()) {
    if (!activeKeys.has(key)) {
      clearTimeout(sp?._yZoomFadeTimer);
      destroySubPaneState(sp);
      pane.subPanes.delete(key);
    }
  }

  const hasSubPanes = subOutputs.length > 0;
  const showPriceScale = state.appearance?.showPriceScale !== false;
  pane.chart.applyOptions({
    rightPriceScale: {
      visible: showPriceScale,
      minimumWidth: showPriceScale ? 68 : 0,
    },
    timeScale: { visible: !hasSubPanes },
  });

  if (!hasSubPanes) {
    if (pane.index === 0) requestAnimationFrame(() => syncChartNavLiveHud(pane));
    return;
  }

  const themeOpts = buildChartOptionsFromAppearance(pane);
  const isIntraday = isIntradayTimeframe(pane.interval);
  const mainRange = pane.chart.timeScale().getVisibleLogicalRange();

  for (let idx = 0; idx < subOutputs.length; idx++) {
    const entry = subOutputs[idx];
    const { instance, instanceKey, def, output } = entry;
    const isBottomMost = idx === subOutputs.length - 1;
    let sp = pane.subPanes.get(instanceKey);

    if (!sp) {
      const initialHeight = getSavedOscHeight(instanceKey, def.id, pane, isBottomMost);
      const initialYZoom = getSavedOscYZoom(instanceKey, def.id);
      const initialVisual = getSubPaneVisualConfig(initialHeight, isBottomMost);
      const rootEl = document.createElement('div');
      rootEl.className = 'osc-subpane';
      rootEl.dataset.instanceKey = instanceKey;
      rootEl.style.height = `${initialHeight}px`;
      rootEl.classList.toggle('is-compact', initialVisual.tier === 'compact');
      rootEl.classList.toggle('is-tall', initialVisual.tier === 'tall');

      // Top drag-to-resize handle (mouse + touch)
      const resizerEl = document.createElement('div');
      resizerEl.className = 'osc-subpane-resizer';
      resizerEl.setAttribute('role', 'separator');
      resizerEl.setAttribute('aria-orientation', 'horizontal');
      resizerEl.setAttribute('aria-label', `Resize ${def.name} panel`);
      resizerEl.title = 'Drag to resize · Double-click to reset';

      const resizerGrip = document.createElement('span');
      resizerGrip.className = 'osc-subpane-resizer-grip';
      resizerGrip.setAttribute('aria-hidden', 'true');
      resizerEl.appendChild(resizerGrip);

      const headerEl = document.createElement('div');
      headerEl.className = 'osc-subpane-header';

      const titleEl = document.createElement('span');
      titleEl.className = 'osc-subpane-title';
      titleEl.title = `Configure ${def.name}`;
      titleEl.addEventListener('click', (e) => {
        e.stopPropagation();
        ui.openIndicatorSettingsModal(instanceKey);
      });

      const valsEl = document.createElement('span');
      valsEl.className = 'osc-subpane-vals';

      const actionsEl = document.createElement('span');
      actionsEl.className = 'osc-subpane-actions';

      const sizeBtn = document.createElement('button');
      sizeBtn.type = 'button';
      sizeBtn.className = 'osc-subpane-btn osc-subpane-size-btn';
      sizeBtn.title = 'Toggle panel height (Small / Normal / Large)';
      sizeBtn.setAttribute('aria-label', `Resize ${def.name} panel`);
      sizeBtn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="m8 7 4-4 4 4"/><path d="m8 17 4 4 4-4"/></svg>';

      const gearBtn = document.createElement('button');
      gearBtn.type = 'button';
      gearBtn.className = 'osc-subpane-btn';
      gearBtn.title = `${def.name} Settings`;
      gearBtn.setAttribute('aria-label', `${def.name} Settings`);
      gearBtn.innerHTML = ICONS.settings;
      gearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        ui.openIndicatorSettingsModal(instanceKey);
      });

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'osc-subpane-btn';
      closeBtn.title = `Remove ${def.name}`;
      closeBtn.setAttribute('aria-label', `Remove ${def.name}`);
      closeBtn.innerHTML = ICONS.close;
      closeBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const removeIdx = state.activeIndicators.findIndex(
          (item) => (item.instanceId || item.id) === instanceKey
        );
        if (removeIdx >= 0) {
          state.activeIndicators.splice(removeIdx, 1);
          await Promise.all(getVisiblePanes().map((p) => applyActiveIndicatorsForPane(p)));
          refreshPrimaryLegend();
        }
      });

      actionsEl.append(sizeBtn, gearBtn, closeBtn);
      headerEl.append(titleEl, valsEl, actionsEl);

      // Compact inner Y-value zoom pill (− / Auto / +)
      const yZoomHudEl = document.createElement('div');
      yZoomHudEl.className = 'osc-subpane-yzoom';
      yZoomHudEl.innerHTML = `
        <button type="button" class="osc-yz-btn" data-oyz="out" title="Shrink oscillator values (Y−)" aria-label="Zoom out oscillator scale">−</button>
        <button type="button" class="osc-yz-badge" data-oyz="reset" title="Reset oscillator scale to Auto">Auto</button>
        <button type="button" class="osc-yz-btn" data-oyz="in" title="Expand oscillator values (Y+)" aria-label="Zoom in oscillator scale">+</button>
      `;
      const yZoomLabelBtn = yZoomHudEl.querySelector('[data-oyz="reset"]');

      // Right-edge vertical drag rail when right price scale is hidden
      const yZoomRailEl = document.createElement('div');
      yZoomRailEl.className = 'osc-subpane-yrail hidden';
      yZoomRailEl.title = 'Drag up/down to scale values · Double-tap to reset';

      const canvasEl = document.createElement('div');
      canvasEl.className = 'osc-subpane-canvas';

      rootEl.append(resizerEl, canvasEl, headerEl, yZoomHudEl, yZoomRailEl);
      pane.subPanesWrapEl.appendChild(rootEl);

      const subChart = window.LightweightCharts.createChart(canvasEl, {
        width: canvasEl.clientWidth || pane.containerEl?.clientWidth || 400,
        height: canvasEl.clientHeight || initialHeight,
        ...themeOpts,
        layout: {
          ...themeOpts.layout,
          fontSize: initialVisual.fontSize,
        },
        watermark: { visible: false },
        rightPriceScale: {
          ...themeOpts.rightPriceScale,
          minimumWidth: themeOpts.rightPriceScale.visible ? 68 : 0,
          scaleMargins: initialVisual.scaleMargins,
          autoScale: true,
        },
        timeScale: {
          ...themeOpts.timeScale,
          visible: isBottomMost,
          timeVisible: isIntraday,
          secondsVisible: false,
          rightOffset: 6,
          minBarSpacing: 0.35,
          maxBarSpacing: 160,
          tickMarkFormatter: (time) => {
            const realTime = pane.realTimeMap.get(time) ?? time;
            return formatRealTimestamp(realTime, isIntraday, true);
          },
        },
        localization: {
          timeFormatter: (time) => {
            const realTime = pane.realTimeMap.get(time) ?? time;
            return formatRealTimestamp(realTime, isIntraday, false);
          },
        },
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: false,
        },
        handleScale: {
          axisPressedMouseMove: { time: true, price: true },
          axisDoubleClickReset: { time: true, price: true },
          mouseWheel: true,
          pinch: true,
        },
      });

      const hideSubLogo = () => {
        for (const a of canvasEl.querySelectorAll('a')) {
          a.style.display = 'none';
          a.style.pointerEvents = 'none';
        }
      };
      hideSubLogo();
      const logoObserver = new MutationObserver(() => hideSubLogo());
      logoObserver.observe(canvasEl, { childList: true, subtree: true });

      sp = {
        instanceKey,
        defId: def.id,
        paneRef: pane,
        isBottomMost,
        rootEl,
        canvasEl,
        titleEl,
        valsEl,
        yZoomHudEl,
        yZoomLabelBtn,
        yZoomRailEl,
        chart: subChart,
        seriesList: [],
        seriesEntries: [],
        seriesDataList: [],
        seriesSignature: '',
        priceLines: [],
        priceLinesSignature: '',
        primarySeries: null,
        primarySeriesData: new Map(),
        lineValueMaps: new Map(),
        latestLineValues: new Map(),
        yZoomFactor: initialYZoom,
        _visualTier: initialVisual.tier,
        _yZoomFadeTimer: 0,
        output,
        resizeObserver: null,
        logoObserver,
      };

      const applySubPaneYZoom = (nextZoom, persist = true, showActive = true) => {
        const clamped = Math.max(0.25, Math.min(5.0, Number(nextZoom) || 1));
        sp.yZoomFactor = clamped;
        const visualCfg = getSubPaneVisualConfig(
          sp.rootEl.getBoundingClientRect().height || getDefaultOscHeight(),
          Boolean(sp.isBottomMost)
        );
        try {
          sp.chart.priceScale('right').applyOptions({
            autoScale: true,
            scaleMargins: visualCfg.scaleMargins,
          });
          // Re-trigger autoscale calculation on every series
          for (const se of sp.seriesEntries) {
            se.series.applyOptions({
              autoscaleInfoProvider: makeSubPaneAutoscaleProvider(sp, se.series === sp.primarySeries),
            });
          }
        } catch {
          // Ignore
        }
        if (persist) {
          saveOscYZoom(instanceKey, def.id, clamped);
        }
        syncSubPaneZoomUI(sp, showActive);
      };
      sp.applyYZoom = applySubPaneYZoom;

      const applySubPaneHeight = (nextH, persist = false) => {
        const paneH = pane?.el?.clientHeight || window.innerHeight || 600;
        const minH = getMinOscHeight(Boolean(sp.isBottomMost));
        let siblingH = 0;
        for (const [k, otherSp] of pane.subPanes.entries()) {
          if (k !== instanceKey && otherSp?.rootEl) {
            siblingH += otherSp.rootEl.getBoundingClientRect().height || 0;
          }
        }
        const availMax = Math.max(minH, Math.min(getMaxOscHeight(pane), Math.round(paneH - 120 - siblingH)));
        const clamped = Math.max(minH, Math.min(availMax, Math.round(Number(nextH) || getDefaultOscHeight())));
        rootEl.style.height = `${clamped}px`;
        syncSubPaneVisualScale(sp, clamped);
        resizeSubPaneChartNow(sp);
        if (persist) {
          saveOscHeight(instanceKey, def.id, clamped);
        }
        if (pane.index === 0) {
          requestAnimationFrame(() => syncChartNavLiveHud(pane));
        }
        return clamped;
      };
      sp.applyHeight = applySubPaneHeight;

      let activeDrag = null;
      resizerEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        e.stopPropagation();
        const startY = e.clientY;
        const startH = rootEl.getBoundingClientRect().height || initialHeight;
        activeDrag = { pointerId: e.pointerId, startY, startH };
        rootEl.classList.add('is-resizing');
        document.body.classList.add('is-resizing-osc');
        try {
          resizerEl.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      });

      resizerEl.addEventListener('pointermove', (e) => {
        if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
        e.preventDefault();
        const deltaY = activeDrag.startY - e.clientY; // Drag up = taller
        applySubPaneHeight(activeDrag.startH + deltaY, false);
      });

      const endDrag = (e) => {
        if (!activeDrag || (e && e.pointerId !== activeDrag.pointerId)) return;
        const finalH = rootEl.getBoundingClientRect().height;
        activeDrag = null;
        rootEl.classList.remove('is-resizing');
        document.body.classList.remove('is-resizing-osc');
        try {
          if (e) resizerEl.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        applySubPaneHeight(finalH, true);
      };

      resizerEl.addEventListener('pointerup', endDrag);
      resizerEl.addEventListener('pointercancel', endDrag);
      resizerEl.addEventListener('lostpointercapture', endDrag);
      resizerEl.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearSavedOscHeight(instanceKey, def.id);
        applySubPaneHeight(getDefaultOscHeight(), false);
      });

      sizeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const curH = rootEl.getBoundingClientRect().height || getDefaultOscHeight();
        const defH = clampOscHeight(getDefaultOscHeight(), pane, Boolean(sp.isBottomMost));
        const largeH = clampOscHeight(
          Math.round(Math.max(defH * 1.9, getMaxOscHeight(pane) * 0.62)),
          pane,
          Boolean(sp.isBottomMost)
        );
        const smallH = getMinOscHeight(Boolean(sp.isBottomMost));
        const nextH =
          curH < defH - 12 ? defH : curH < largeH - 24 ? largeH : smallH;
        applySubPaneHeight(nextH, true);
      });

      // Inner Y-value zoom button controls (− / Auto / +)
      yZoomHudEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      yZoomHudEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = e.target?.closest?.('[data-oyz]')?.dataset?.oyz;
        if (!act) return;
        if (act === 'in') applySubPaneYZoom((sp.yZoomFactor || 1) * 1.32, true, true);
        else if (act === 'out') applySubPaneYZoom((sp.yZoomFactor || 1) / 1.32, true, true);
        else if (act === 'reset') applySubPaneYZoom(1, true, true);
      });

      // Right-edge touch/mouse drag rail for oscillators when price scale is hidden
      let oscRailDrag = null;
      let lastOscRailTapAt = 0;
      yZoomRailEl.addEventListener('pointerdown', (e) => {
        if (state.appearance?.showPriceScale !== false) return;
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const now = Date.now();
        if (e.pointerType !== 'mouse' && now - lastOscRailTapAt < 300) {
          lastOscRailTapAt = 0;
          applySubPaneYZoom(1, true, true);
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        lastOscRailTapAt = now;
        oscRailDrag = {
          pointerId: e.pointerId,
          startY: e.clientY,
          startZoom: sp.yZoomFactor || 1,
        };
        yZoomRailEl.classList.add('is-dragging');
        try {
          yZoomRailEl.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        e.preventDefault();
        e.stopPropagation();
      });
      yZoomRailEl.addEventListener('pointermove', (e) => {
        if (!oscRailDrag || e.pointerId !== oscRailDrag.pointerId) return;
        const dy = e.clientY - oscRailDrag.startY;
        applySubPaneYZoom(oscRailDrag.startZoom * Math.exp(-dy / 90), false, true);
        e.preventDefault();
        e.stopPropagation();
      });
      const endOscRailDrag = (e) => {
        if (!oscRailDrag || (e && e.pointerId !== oscRailDrag.pointerId)) return;
        try {
          if (e && yZoomRailEl.hasPointerCapture?.(e.pointerId)) {
            yZoomRailEl.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
        yZoomRailEl.classList.remove('is-dragging');
        oscRailDrag = null;
        saveOscYZoom(instanceKey, def.id, sp.yZoomFactor || 1);
      };
      yZoomRailEl.addEventListener('pointerup', endOscRailDrag);
      yZoomRailEl.addEventListener('pointercancel', endOscRailDrag);
      yZoomRailEl.addEventListener('dblclick', (e) => {
        if (state.appearance?.showPriceScale !== false) return;
        applySubPaneYZoom(1, true, true);
        e.preventDefault();
        e.stopPropagation();
      });

      const resizeObserver = new ResizeObserver(() => {
        resizeSubPaneChartNow(sp);
      });
      resizeObserver.observe(canvasEl);
      sp.resizeObserver = resizeObserver;

      subChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (pane.isSyncingSubRange || !range || !pane.chart) return;
        pane.isSyncingSubRange = true;
        try {
          pane.chart.timeScale().setVisibleLogicalRange(range);
          for (const [k, otherSp] of pane.subPanes.entries()) {
            if (k !== instanceKey && otherSp?.chart) {
              otherSp.chart.timeScale().setVisibleLogicalRange(range);
            }
          }
        } catch {
          // Ignore
        } finally {
          pane.isSyncingSubRange = false;
        }
      });

      subChart.subscribeCrosshairMove((param) => {
        if (isSyncingCrosshair) return;
        isSyncingCrosshair = true;
        try {
          const t = param?.time ?? null;
          updateSubPaneHeaderValues(sp, t);
          if (t != null && pane.mainSeries) {
            const match = pane.renderedBars.find((b) => b.time === t);
            if (match) {
              pane.hoveredBar = match;
              pane.chart.setCrosshairPosition(match.close, match.time, pane.mainSeries);
              for (const [k, otherSp] of pane.subPanes.entries()) {
                if (k !== instanceKey && otherSp?.chart && otherSp.primarySeries) {
                  updateSubPaneHeaderValues(otherSp, t);
                  const pt = otherSp.primarySeriesData?.get(t);
                  if (pt != null && Number.isFinite(pt)) {
                    otherSp.chart.setCrosshairPosition(pt, t, otherSp.primarySeries);
                  }
                }
              }
            }
          } else {
            pane.hoveredBar = null;
            pane.chart?.clearCrosshairPosition();
            for (const [k, otherSp] of pane.subPanes.entries()) {
              if (k !== instanceKey) {
                updateSubPaneHeaderValues(otherSp, null);
                otherSp.chart?.clearCrosshairPosition();
              }
            }
          }
          if (pane.index === 0) refreshPrimaryLegend();
          else updatePaneBadge(pane);
        } catch {
          // Ignore
        } finally {
          isSyncingCrosshair = false;
        }
      });

      pane.subPanes.set(instanceKey, sp);
    } else {
      // Ensure DOM order matches active indicator stack
      pane.subPanesWrapEl.appendChild(sp.rootEl);
    }

    const bottomChanged = sp.isBottomMost !== isBottomMost;
    sp.isBottomMost = isBottomMost;
    sp.output = output;
    sp.titleEl.textContent = output.headerTitle || `${def.shortName}`;

    const curHeight = clampOscHeight(
      sp.rootEl.getBoundingClientRect().height || getSavedOscHeight(instanceKey, def.id, pane, isBottomMost),
      pane,
      isBottomMost
    );
    if (bottomChanged || parseFloat(sp.rootEl.style.height) < getMinOscHeight(isBottomMost)) {
      sp.rootEl.style.height = `${curHeight}px`;
    }
    const visualCfg = getSubPaneVisualConfig(curHeight, isBottomMost);
    sp.rootEl.classList.toggle('is-compact', visualCfg.tier === 'compact');
    sp.rootEl.classList.toggle('is-tall', visualCfg.tier === 'tall');
    sp._visualTier = visualCfg.tier;

    // Apply updated theme/timeScale visibility without resetting user's manual Y-axis zoom
    sp.chart.applyOptions({
      ...themeOpts,
      layout: {
        ...themeOpts.layout,
        fontSize: visualCfg.fontSize,
      },
      watermark: { visible: false },
      rightPriceScale: {
        ...themeOpts.rightPriceScale,
        minimumWidth: themeOpts.rightPriceScale.visible ? 68 : 0,
        scaleMargins: visualCfg.scaleMargins,
      },
      timeScale: {
        ...themeOpts.timeScale,
        visible: isBottomMost,
        timeVisible: isIntraday,
      },
    });
    resizeSubPaneChartNow(sp);
    syncSubPaneZoomUI(sp, false);

    // Prepare sanitized datasets
    const priceFmt = output.priceFormat || { type: 'price', precision: 2, minMove: 0.01 };
    const nextHistDefs = [];
    for (const hist of output.histograms || []) {
      const cleanHist = (hist.data || []).filter((pt) => pt && pt.time != null && Number.isFinite(pt.value));
      if (cleanHist.length > 0) nextHistDefs.push({ hist, data: cleanHist });
    }
    const nextLineDefs = [];
    for (const ln of output.lines || []) {
      const cleanData = [];
      const valMap = new Map();
      for (const pt of ln.data || []) {
        if (!pt || pt.time == null || !Number.isFinite(pt.value)) continue;
        const prev = cleanData[cleanData.length - 1];
        if (prev && prev.time === pt.time) {
          prev.value = pt.value;
        } else if (!prev || pt.time > prev.time) {
          cleanData.push({ time: pt.time, value: pt.value });
        }
        valMap.set(pt.time, pt.value);
      }
      if (cleanData.length > 0) nextLineDefs.push({ ln, data: cleanData, valMap });
    }

    const nextSig = `H${nextHistDefs.length}|L${nextLineDefs.length}`;
    const canReuseSeries = sp.seriesSignature === nextSig && sp.seriesEntries.length === nextHistDefs.length + nextLineDefs.length;

    sp.primarySeriesData.clear();
    sp.lineValueMaps.clear();
    sp.latestLineValues.clear();
    sp.seriesDataList = [];

    if (!canReuseSeries) {
      // Clear previous series & priceLines only when series topology actually changes
      for (const pl of sp.priceLines) {
        try {
          sp.primarySeries?.removePriceLine(pl);
        } catch {
          // Ignore
        }
      }
      sp.priceLines = [];
      sp.priceLinesSignature = '';
      for (const ser of sp.seriesList) {
        try {
          sp.chart.removeSeries(ser);
        } catch {
          // Ignore
        }
      }
      sp.seriesList = [];
      sp.seriesEntries = [];
      sp.primarySeries = null;

      let sIdx = 0;
      for (const { data: cleanHist } of nextHistDefs) {
        const isPrimary = sIdx === 0;
        const hSeries = sp.chart.addHistogramSeries({
          priceScaleId: 'right',
          priceFormat: priceFmt,
          priceLineVisible: false,
          lastValueVisible: false,
          autoscaleInfoProvider: makeSubPaneAutoscaleProvider(sp, isPrimary),
        });
        hSeries.setData(cleanHist);
        sp.seriesList.push(hSeries);
        sp.seriesEntries.push({ type: 'hist', series: hSeries });
        sp.seriesDataList.push(cleanHist);
        if (isPrimary) {
          sp.primarySeries = hSeries;
          for (const pt of cleanHist) sp.primarySeriesData.set(pt.time, pt.value);
        }
        sIdx++;
      }

      for (const { ln, data: cleanData, valMap } of nextLineDefs) {
        const isPrimary = !sp.primarySeries;
        const lSeries = sp.chart.addLineSeries({
          priceScaleId: 'right',
          color: ln.color || '#38bdf8',
          lineWidth: ln.lineWidth || 2,
          lineType: ln.lineType ?? 0,
          lineStyle: ln.lineStyle ?? 0,
          priceFormat: priceFmt,
          priceLineVisible: false,
          lastValueVisible: ln.lastValueVisible !== false,
          crosshairMarkerVisible: true,
          autoscaleInfoProvider: makeSubPaneAutoscaleProvider(sp, isPrimary),
        });
        lSeries.setData(cleanData);
        sp.seriesList.push(lSeries);
        sp.seriesEntries.push({ type: 'line', series: lSeries });
        sp.seriesDataList.push(cleanData);
        sp.lineValueMaps.set(ln, valMap);
        sp.latestLineValues.set(ln, cleanData[cleanData.length - 1].value);
        if (isPrimary) {
          sp.primarySeries = lSeries;
          for (const pt of cleanData) sp.primarySeriesData.set(pt.time, pt.value);
        }
        sIdx++;
      }
      sp.seriesSignature = nextSig;
    } else {
      // Reuse existing series in place so user's manual Y-axis scale/zoom persists
      let sIdx = 0;
      for (const { data: cleanHist } of nextHistDefs) {
        const hSeries = sp.seriesEntries[sIdx].series;
        const isPrimary = sIdx === 0;
        hSeries.applyOptions({
          priceFormat: priceFmt,
          autoscaleInfoProvider: makeSubPaneAutoscaleProvider(sp, isPrimary),
        });
        hSeries.setData(cleanHist);
        sp.seriesDataList.push(cleanHist);
        if (isPrimary) {
          sp.primarySeries = hSeries;
          for (const pt of cleanHist) sp.primarySeriesData.set(pt.time, pt.value);
        }
        sIdx++;
      }
      for (const { ln, data: cleanData, valMap } of nextLineDefs) {
        const lSeries = sp.seriesEntries[sIdx].series;
        const isPrimary = sIdx === 0;
        lSeries.applyOptions({
          color: ln.color || '#38bdf8',
          lineWidth: ln.lineWidth || 2,
          lineType: ln.lineType ?? 0,
          lineStyle: ln.lineStyle ?? 0,
          priceFormat: priceFmt,
          lastValueVisible: ln.lastValueVisible !== false,
          autoscaleInfoProvider: makeSubPaneAutoscaleProvider(sp, isPrimary),
        });
        lSeries.setData(cleanData);
        sp.seriesDataList.push(cleanData);
        sp.lineValueMaps.set(ln, valMap);
        sp.latestLineValues.set(ln, cleanData[cleanData.length - 1].value);
        if (isPrimary) {
          sp.primarySeries = lSeries;
          for (const pt of cleanData) sp.primarySeriesData.set(pt.time, pt.value);
        }
        sIdx++;
      }
    }

    // Update reference priceLines (e.g. RSI 70/50/30, ADX 25) only when changed
    const nextPriceLines = Array.isArray(output.priceLines) ? output.priceLines : [];
    const nextPlSig = JSON.stringify(
      nextPriceLines.map((pl) => [pl.price, pl.color, pl.lineWidth, pl.lineStyle, pl.axisLabelVisible, pl.title])
    );
    if (sp.primarySeries && sp.priceLinesSignature !== nextPlSig) {
      for (const pl of sp.priceLines) {
        try {
          sp.primarySeries.removePriceLine(pl);
        } catch {
          // Ignore
        }
      }
      sp.priceLines = [];
      for (const pl of nextPriceLines) {
        if (!Number.isFinite(pl.price)) continue;
        const created = sp.primarySeries.createPriceLine({
          price: pl.price,
          color: pl.color || 'rgba(148, 163, 184, 0.45)',
          lineWidth: pl.lineWidth || 1,
          lineStyle: pl.lineStyle ?? 2,
          axisLabelVisible: pl.axisLabelVisible ?? true,
          title: pl.title || '',
        });
        sp.priceLines.push(created);
      }
      sp.priceLinesSignature = nextPlSig;
    }

    updateSubPaneHeaderValues(sp, pane.hoveredBar?.time ?? null);

    if (mainRange) {
      pane.isSyncingSubRange = true;
      try {
        sp.chart.timeScale().setVisibleLogicalRange(mainRange);
      } catch {
        // Ignore
      } finally {
        pane.isSyncingSubRange = false;
      }
    }
  }
  if (pane.index === 0) requestAnimationFrame(() => syncChartNavLiveHud(pane));
}

function syncChartNavLiveHud(pane = panes[0], range = null) {
  const hud = document.getElementById('chart-time-nav-hud');
  if (!hud) return;
  if (!pane || pane.index !== 0 || !pane.chart) {
    hud.classList.remove('is-visible');
    hud.setAttribute('aria-hidden', 'true');
    return;
  }

  // Keep cleanly above oscillator subpanes (when present) and always above the bottom time scale
  const subWrapH = pane.subPanesWrapEl?.offsetHeight || 0;
  let bottomPx;
  if (subWrapH > 0) {
    bottomPx = subWrapH + 14;
  } else {
    const tsH = Number(pane.chart.timeScale?.().height?.()) || 0;
    bottomPx = Math.max(28, Math.ceil(tsH)) + 14;
  }

  const replayBar = document.getElementById('replay-bar');
  if (
    replayBar &&
    !replayBar.classList.contains('hidden') &&
    !replayBar.classList.contains('is-positioned')
  ) {
    const replayH = replayBar.offsetHeight || 0;
    if (replayH > 0) {
      bottomPx = Math.max(bottomPx, replayH + 22);
    }
  }
  hud.style.bottom = `${bottomPx}px`;

  // Center over the chart plotting area (excluding right price scale width when visible)
  const showPriceScale = state.appearance?.showPriceScale !== false;
  let priceScaleW = 0;
  if (showPriceScale) {
    try {
      priceScaleW = Number(pane.chart.priceScale('right')?.width?.()) || 68;
    } catch {
      priceScaleW = 68;
    }
  }
  hud.style.left = `calc(50% - ${Math.round(priceScaleW / 2)}px)`;

  const lastIdx = (pane.renderedBars?.length || 0) - 1;
  const lr = range || pane.chart.timeScale?.().getVisibleLogicalRange?.();
  const isScrolledBack = lastIdx >= 0 && Boolean(lr && Number.isFinite(lr.to) && lr.to < lastIdx - 1.5);
  if (!isScrolledBack) {
    pane._scrollingToLiveUntil = 0;
  }
  const shouldShow = isScrolledBack && Date.now() >= (pane._scrollingToLiveUntil || 0);
  hud.classList.toggle('is-visible', shouldShow);
  hud.setAttribute('aria-hidden', shouldShow ? 'false' : 'true');
}

function setActivePane(index) {
  const count = getVisiblePaneCount();
  const safeIdx = Math.max(0, Math.min(count - 1, index));
  activePaneIndex = safeIdx;

  for (const p of panes) {
    p.el?.classList.toggle('is-active', p.index === safeIdx);
  }

  const pane = getActivePane();
  if (!pane) return;
  ui.updateSymbolUI(pane.symbol);
  ui.updateTimeframeUI(pane.interval);
  ui.updateChartTypeUI(pane.chartType);
  replayController?.attachCutPrimitive();
  emitChart3DSnapshot(pane);
}

function emitChart3DSnapshot(pane) {
  if (!pane || pane.index !== activePaneIndex || typeof window === 'undefined') return;
  const bars = pane.renderedBars?.length ? pane.renderedBars : pane.rawCandles || [];
  window.dispatchEvent(
    new CustomEvent('devansh:chart-data', {
      detail: {
        symbol: pane.symbol,
        name: getFriendlySymbolName(pane.symbol, pane.meta?.name),
        exchange: pane.meta?.exchange || '',
        interval: pane.interval || '',
        chartType: pane.chartType || 'candlesticks',
        gmtOffsetSeconds: pane.meta?.gmtOffsetSeconds || 0,
        regularMarketPrice: pane.meta?.regularMarketPrice || 0,
        previousClose: pane.meta?.previousClose || 0,
        boxSize: pane.currentBoxSize || 0,
        bars,
        rawCandles: pane.rawCandles || [],
        renkoBars: pane.renkoBars || [],
        realTimeMap: pane.realTimeMap || null,
        appearance: state.appearance || null,
      },
    })
  );
}

function updatePaneBadge(pane) {
  if (!pane || !pane.badgeEl || pane.index === 0) return;
  const bar = pane.hoveredBar || pane.renderedBars.at(-1);
  const price = bar?.close ?? pane.meta?.regularMarketPrice;
  const prev = pane.meta?.previousClose;
  const diff = Number.isFinite(price) && Number.isFinite(prev) && prev > 0 ? price - prev : 0;
  const isUp = diff >= 0;
  const sym = getFriendlySymbolName(pane.symbol, pane.meta?.name);
  const tf = formatTimeframeCode(pane.interval);
  const badgeTypeMap = {
    auto_chart: 'Auto',
    renko: 'Renko',
    point_and_figure: 'P&F',
    line_break: 'LineBrk',
    kagi: 'Kagi',
    volume_candle: 'VolCdl',
    volume_footprint: 'Footprint',
    exochart: 'Exo',
    session_volume_profile: 'SVP',
    tpo: 'TPO',
    heatmap: 'Heatmap',
    dom_heatmap: 'DOM',
    heikin_ashi: 'HA',
    hollow_candles: 'Hollow',
    smoothed_ha: 'SmHA',
    smoothed_chart: 'Smooth',
    ohlc_bars: 'OHLC',
    area_line: 'Area',
    candlesticks: 'Candles',
  };
  const typeShort = badgeTypeMap[pane.chartType] || 'Candles';

  const priceStr = Number.isFinite(price)
    ? price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '—';

  pane.badgeEl.innerHTML = '';

  const symBtn = document.createElement('button');
  symBtn.type = 'button';
  symBtn.className = 'pane-badge-sym';
  symBtn.textContent = sym;
  symBtn.title = 'Click to change symbol for this pane';
  symBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setActivePane(pane.index);
    ui.openSearchModal();
  });

  const metaSpan = document.createElement('span');
  metaSpan.className = 'pane-badge-meta';
  metaSpan.textContent = `${tf} · ${typeShort}`;

  const priceSpan = document.createElement('span');
  priceSpan.className = `pane-badge-price ${isUp ? 'val-up' : 'val-down'}`;
  priceSpan.textContent = priceStr;

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'pane-badge-settings';
  settingsBtn.title = 'Open Settings';
  settingsBtn.setAttribute('aria-label', 'Open Settings');
  settingsBtn.innerHTML = ICONS.settings;
  settingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setActivePane(pane.index);
    ui.openSettingsModal(getActiveSettingsSnapshot());
  });

  pane.badgeEl.appendChild(symBtn);
  pane.badgeEl.appendChild(metaSpan);
  pane.badgeEl.appendChild(priceSpan);
  pane.badgeEl.appendChild(settingsBtn);
}

function handleTimeframeChange(nextTf) {
  if (!nextTf) return;
  const targets = state.syncOptions.interval ? getVisiblePanes() : [getActivePane()];
  let anyChanged = false;
  for (const p of targets) {
    if (p.interval === nextTf) continue;
    p.interval = nextTf;
    anyChanged = true;
    loadPaneMarketData(p);
  }
  ui.updateTimeframeUI(nextTf);
  if (anyChanged && targets.some((t) => t.index === 0)) {
    drawingManager?.syncContext();
    replayController?.onDataReloaded();
  }
}

function getExtendedHoursStats(pane) {
  const list = Array.isArray(pane?.allRawCandles) ? pane.allRawCandles : [];
  let preCount = 0;
  let postCount = 0;
  let regularCount = 0;
  for (const c of list) {
    if (c?.sessionPhase === 'pre') preCount++;
    else if (c?.sessionPhase === 'post') postCount++;
    else regularCount++;
  }
  return {
    preCount,
    postCount,
    regularCount,
    isIntraday: isIntradayTimeframe(pane?.interval),
  };
}

function getActiveSettingsSnapshot() {
  const pane = getActivePane();
  return {
    chartType: pane.chartType,
    activeMeta: pane.meta,
    activeInterval: pane.interval,
    extendedHoursStats: getExtendedHoursStats(pane),
    renko: state.renko,
    chartSettings: state.chartSettings,
    currentBoxSize: pane.currentBoxSize,
    currentAtrValue: pane.currentAtrValue,
    currentDailyVol: pane.currentDailyVol,
    currentDevendraAtr: pane.currentDevendraAtr,
    autoZoomRenkoBoxSize: pane.autoZoomRenkoBoxSize,
    autoZoomDevendraAtr: pane.autoZoomDevendraAtr,
  };
}

const ui = createUIController({
  onSelectSymbol(symbol) {
    const targets = state.syncOptions.symbol ? getVisiblePanes() : [getActivePane()];
    for (const p of targets) {
      p.symbol = symbol;
      loadPaneMarketData(p);
    }
    ui.updateSymbolUI(symbol);
    if (targets.some((t) => t.index === 0)) {
      drawingManager?.syncContext();
      replayController?.onDataReloaded();
    }
  },
  onChangeTimeframe: handleTimeframeChange,
  onChangeChartType(nextType) {
    if (!nextType) return;
    const pane = getActivePane();
    if (pane.chartType === nextType) return;
    pane.chartType = nextType;
    ui.updateChartTypeUI(nextType);
    if (pane.index === 0) drawingManager?.syncContext();
    renderPaneChartSeries(pane);
  },
  getLayout: () => state.layout,
  getSyncOptions: () => ({ ...state.syncOptions }),
  onChangeLayout(nextLayout) {
    setLayout(nextLayout);
  },
  onChangeSyncOptions(nextSync) {
    state.syncOptions = { ...state.syncOptions, ...nextSync };
  },
  async onAddIndicator(defId) {
    const def = getIndicatorDefinition(defId);
    if (!def) return;
    state.activeIndicators.push({
      instanceId: createIndicatorInstanceId(defId),
      id: defId,
      visible: true,
      params: {
        ...def.defaultParams,
        alerts: { enabled: false, notifyOn: 'all' },
      },
    });
    await Promise.all(getVisiblePanes().map((p) => applyActiveIndicatorsForPane(p)));
    refreshPrimaryLegend();
  },
  async onToggleIndicator(defId) {
    await this.onAddIndicator(defId);
  },
  async onRemoveLastIndicator(defId) {
    let idx = -1;
    for (let i = state.activeIndicators.length - 1; i >= 0; i--) {
      if (state.activeIndicators[i].id === defId) {
        idx = i;
        break;
      }
    }
    if (idx < 0) return;
    state.activeIndicators.splice(idx, 1);
    await Promise.all(getVisiblePanes().map((p) => applyActiveIndicatorsForPane(p)));
    refreshPrimaryLegend();
  },
  async onRemoveIndicator(instanceKey) {
    const idx = state.activeIndicators.findIndex(
      (item) => (item.instanceId || item.id) === instanceKey
    );
    if (idx < 0) return;
    state.activeIndicators.splice(idx, 1);
    await Promise.all(getVisiblePanes().map((p) => applyActiveIndicatorsForPane(p)));
    refreshPrimaryLegend();
  },
  async onToggleIndicatorVisibility(instanceKey) {
    const item = state.activeIndicators.find(
      (i) => (i.instanceId || i.id) === instanceKey
    );
    if (!item) return;
    item.visible = !item.visible;
    await Promise.all(getVisiblePanes().map((p) => applyActiveIndicatorsForPane(p)));
    refreshPrimaryLegend();
  },
  async onUpdateIndicatorParams(instanceKey, params, opts = {}) {
    const item = state.activeIndicators.find(
      (i) => (i.instanceId || i.id) === instanceKey
    );
    if (!item) return;
    item.params = opts?.replace ? { ...(params || {}) } : { ...item.params, ...(params || {}) };
    if (!opts?.keepVisibility) {
      item.visible = true;
    }
    await Promise.all(getVisiblePanes().map((p) => applyActiveIndicatorsForPane(p)));
    refreshPrimaryLegend();
  },
  async onUpdateRenkoSettings(nextRenko) {
    state.renko = { ...state.renko, ...nextRenko };
    for (const p of getVisiblePanes()) {
      await ensureRenkoAuxCandlesIfNeeded(p);
      await renderPaneChartSeries(p);
    }
  },
  async onUpdateChartSettings(category, nextCfg, opts = {}) {
    if (!category || !DEFAULT_CHART_SETTINGS[category]) return;
    const prevSessions = state.chartSettings.sessions || DEFAULT_SESSION_SETTINGS;
    if (opts.reset) {
      state.chartSettings[category] = { ...DEFAULT_CHART_SETTINGS[category] };
    } else if (nextCfg && typeof nextCfg === 'object') {
      state.chartSettings[category] = { ...state.chartSettings[category], ...nextCfg };
    }
    saveChartSettings(state.chartSettings);
    if (category === 'sessions') {
      const nextSessions = state.chartSettings.sessions || DEFAULT_SESSION_SETTINGS;
      const extHoursChanged =
        Boolean(prevSessions.showPreMarket) !== Boolean(nextSessions.showPreMarket) ||
        Boolean(prevSessions.showAfterMarket) !== Boolean(nextSessions.showAfterMarket);

      for (const p of getVisiblePanes()) {
        if (extHoursChanged && Array.isArray(p.allRawCandles) && p.allRawCandles.length > 0) {
          p.fullRawCandles = filterCandlesByExtendedHours(
            p.allRawCandles,
            nextSessions,
            p.interval
          );
          if (replayController?.isReplayActive() && p.index === activePaneIndex) {
            replayController.onDataReloaded();
          } else {
            p.rawCandles = p.fullRawCandles;
            await renderPaneChartSeries(p);

            // If user just enabled Pre-Market (or After-Market), ensure the most recent revealed session is visible
            const enabledPre = !prevSessions.showPreMarket && nextSessions.showPreMarket;
            const enabledPost = !prevSessions.showAfterMarket && nextSessions.showAfterMarket;
            if ((enabledPre || enabledPost) && Array.isArray(p.renderedBars) && p.renderedBars.length > 0 && p.chart) {
              const targetPhase = enabledPre && !nextSessions.showAfterMarket ? 'pre' : enabledPost ? 'post' : 'pre';
              const phaseByTime = new Map();
              for (const c of p.rawCandles) {
                if (c?.sessionPhase) phaseByTime.set(c.time, c.sessionPhase);
              }
              let lastMatchIdx = -1;
              for (let i = p.renderedBars.length - 1; i >= 0; i--) {
                const bar = p.renderedBars[i];
                const rt = p.realTimeMap?.get(bar.time) ?? bar.realTime ?? bar.time;
                if ((bar.sessionPhase || phaseByTime.get(rt)) === targetPhase) {
                  lastMatchIdx = i;
                  break;
                }
              }
              if (lastMatchIdx >= 0) {
                const len = p.renderedBars.length;
                const span = Math.max(90, Math.min(260, len - lastMatchIdx + 45));
                p.chart.timeScale().setVisibleLogicalRange({
                  from: Math.max(0, len - span),
                  to: len + 3,
                });
              }
            }
          }
        } else {
          syncSessionOverlayPrimitiveForPane(p);
          p.chart?.applyOptions({});
        }
      }
      return;
    }
    const preserveRange =
      category === 'auto_zoom' ||
      category === 'volume_footprint' ||
      category === 'exochart' ||
      category === 'session_volume_profile' ||
      category === 'heatmap' ||
      category === 'dom_heatmap';
    for (const p of getVisiblePanes()) {
      const savedRange = preserveRange ? p.chart?.timeScale().getVisibleLogicalRange() : null;
      await ensureRenkoAuxCandlesIfNeeded(p);
      await renderPaneChartSeries(p);
      if (savedRange && p.chart) {
        p.chart.timeScale().setVisibleLogicalRange(savedRange);
      }
    }
  },
  getActiveIndicators() {
    return state.activeIndicators;
  },
  getIndicatorResult(instanceKey) {
    return getActivePane().indicatorManager.getIndicatorResult(instanceKey);
  },
  getSettingsSnapshot() {
    return getActiveSettingsSnapshot();
  },
  getAppearance() {
    return { ...state.appearance };
  },
  onUpdateAppearance(partial, opts = {}) {
    applyAppearance(partial, opts);
  },
  onResetAppearance() {
    applyAppearance({ ...DEFAULT_APPEARANCE }, { rerenderSeries: true });
  },
});

function initPaneChart(pane) {
  if (!pane || !pane.containerEl || pane.chart) return;
  const container = pane.containerEl;
  const themeOpts = buildChartOptionsFromAppearance(pane);
  const isIntraday = isIntradayTimeframe(pane.interval);

  pane.chart = window.LightweightCharts.createChart(container, {
    width: container.clientWidth || 400,
    height: container.clientHeight || 300,
    ...themeOpts,
    rightPriceScale: {
      ...themeOpts.rightPriceScale,
      minimumWidth: themeOpts.rightPriceScale.visible ? 68 : 0,
      scaleMargins: { top: 0.14, bottom: 0.12 },
    },
    timeScale: {
      ...themeOpts.timeScale,
      timeVisible: isIntraday,
      secondsVisible: false,
      rightOffset: 6,
      minBarSpacing: 0.35,
      maxBarSpacing: 160,
      tickMarkFormatter: (time) => {
        const realTime = pane.realTimeMap.get(time) ?? time;
        return formatRealTimestamp(realTime, isIntraday, true);
      },
    },
    localization: {
      timeFormatter: (time) => {
        const realTime = pane.realTimeMap.get(time) ?? time;
        return formatRealTimestamp(realTime, isIntraday, false);
      },
    },
    handleScroll: {
      mouseWheel: true,
      pressedMouseMove: true,
      horzTouchDrag: true,
      vertTouchDrag: true,
    },
    handleScale: {
      axisPressedMouseMove: true,
      mouseWheel: true,
      pinch: true,
    },
  });

  const hideTvLogo = () => {
    const links = container.querySelectorAll('a');
    for (const l of links) {
      if (l.href?.includes('tradingview') || l.querySelector('svg') || l.textContent?.includes('TradingView')) {
        l.style.display = 'none';
        l.style.pointerEvents = 'none';
        l.setAttribute('aria-hidden', 'true');
      }
    }
  };
  hideTvLogo();
  const logoObserver = new MutationObserver(() => hideTvLogo());
  logoObserver.observe(container, { childList: true, subtree: true });

  if (!pane.hoverPtsEl && pane.el) {
    const tip = document.createElement('div');
    tip.className = 'candle-hover-pts hidden';
    tip.setAttribute('aria-hidden', 'true');
    pane.el.appendChild(tip);
    pane.hoverPtsEl = tip;
  }

  const updateHoverPointsTooltip = (param) => {
    const tip = pane.hoverPtsEl;
    if (!tip) return;
    if (!param || !param.point || !pane.hoveredBar) {
      tip.classList.add('hidden');
      return;
    }
    const ptsInfo = getCandlePointsDisplay(pane.hoveredBar);
    if (!ptsInfo) {
      tip.classList.add('hidden');
      return;
    }
    tip.textContent = ptsInfo.text;
    tip.className = `candle-hover-pts ${ptsInfo.cls}`;
    const hostW = pane.containerEl?.clientWidth || pane.el?.clientWidth || 600;
    const hostH = pane.containerEl?.clientHeight || pane.el?.clientHeight || 400;
    const tipW = tip.offsetWidth || 120;
    const rawX = Number(param.point.x);
    const rawY = Number(param.point.y);
    const left = rawX + 16 + tipW > hostW - 60 ? Math.max(8, rawX - tipW - 14) : Math.max(8, rawX + 14);
    const top = Math.max(8, Math.min(hostH - 36, rawY - 34));
    tip.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  };

  pane.chart.subscribeCrosshairMove((param) => {
    if (!param || !param.time || !pane.mainSeries) {
      pane.hoveredBar = null;
      updateHoverPointsTooltip(null);
      syncSubPaneCrosshairs(pane, null);
      if (pane.index === 0) refreshPrimaryLegend();
      else updatePaneBadge(pane);
      syncCrosshairFromPane(pane, null);
      return;
    }
    const barData = param.seriesData.get(pane.mainSeries);
    if (barData && barData.open != null) {
      pane.hoveredBar = { ...barData, time: param.time };
    } else if (barData) {
      const matched = pane.renderedBars.find((b) => b.time === param.time);
      pane.hoveredBar = matched ? { ...matched } : null;
    } else {
      pane.hoveredBar = null;
    }
    updateHoverPointsTooltip(param);
    syncSubPaneCrosshairs(pane, param.time);
    if (pane.index === 0) refreshPrimaryLegend();
    else updatePaneBadge(pane);
    syncCrosshairFromPane(pane, param);
  });

  pane.chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
    if (pane.index === 0) {
      syncChartNavLiveHud(pane, range);
    }
    if (pane.isSyncingSubRange || !range || !pane.subPanes || pane.subPanes.size === 0) return;
    pane.isSyncingSubRange = true;
    try {
      for (const sp of pane.subPanes.values()) {
        sp?.chart?.timeScale().setVisibleLogicalRange(range);
      }
    } catch {
      // Ignore
    } finally {
      pane.isSyncingSubRange = false;
    }
  });

  pane.el?.addEventListener('pointerdown', () => {
    pane._scrollingToLiveUntil = 0;
    if (activePaneIndex !== pane.index) {
      setActivePane(pane.index);
    }
  });

  // Visible Right-Edge Y-Zoom Rail + Floating Mini HUD when Right Price Scale is OFF
  let yZoomRail = pane.containerEl?.querySelector('.y-zoom-rail');
  let yZoomHud = pane.containerEl?.querySelector('.y-zoom-hud');
  let yZoomLabelBtn = null;

  if (!yZoomRail && pane.containerEl) {
    yZoomRail = document.createElement('div');
    yZoomRail.className = 'y-zoom-rail hidden';
    yZoomRail.title = 'Drag up/down or scroll to zoom price · Double-tap to reset';
    yZoomRail.setAttribute('aria-label', 'Vertical price zoom handle');
    yZoomRail.innerHTML =
      '<div class="y-zoom-grip"><span class="y-zoom-arrows">↕</span><span class="y-zoom-dots"></span></div>';
    pane.containerEl.appendChild(yZoomRail);
  }

  if (!yZoomHud && pane.containerEl) {
    yZoomHud = document.createElement('div');
    yZoomHud.className = 'y-zoom-hud hidden';
    yZoomHud.innerHTML = `
      <button type="button" class="y-zoom-btn" data-yz="out" title="Zoom out price (Y-)" aria-label="Zoom out price">−</button>
      <button type="button" class="y-zoom-badge" data-yz="reset" title="Drag right edge ↕ to zoom · Tap to reset Auto">Auto</button>
      <button type="button" class="y-zoom-btn" data-yz="in" title="Zoom in price (Y+)" aria-label="Zoom in price">+</button>
    `;
    pane.containerEl.appendChild(yZoomHud);
  }

  yZoomLabelBtn = yZoomHud?.querySelector('[data-yz="reset"]') || null;
  pane.yZoomRailEl = yZoomRail;
  pane.yZoomHudEl = yZoomHud;

  let targetZoom = pane.yZoomFactor || 1;
  let animRafId = 0;
  let hudFadeTimer = 0;

  const updateZoomBadge = (z, active = false) => {
    if (!yZoomLabelBtn || !yZoomHud) return;
    const isDefault = Math.abs(z - 1) <= 0.015;
    yZoomLabelBtn.textContent = isDefault ? 'Auto' : `${z.toFixed(2).replace(/\.00$/, '')}×`;
    yZoomHud.classList.toggle('is-zoomed', !isDefault);
    yZoomHud.classList.toggle('is-active', active);
    if (active) {
      clearTimeout(hudFadeTimer);
      hudFadeTimer = setTimeout(() => {
        yZoomHud?.classList.remove('is-active');
      }, 1100);
    }
  };

  const commitZoomFrame = (z) => {
    const clamped = Math.max(0.22, Math.min(5.5, Number(z) || 1));
    pane.yZoomFactor = clamped;
    if (pane.chart) {
      pane.chart.__devanshYZoomFactor = clamped;
    }
    try {
      pane.mainSeries?.priceScale().applyOptions({
        autoScale: true,
        scaleMargins: { top: 0.14, bottom: 0.12 },
      });
    } catch {
      // Ignore
    }
    updateZoomBadge(clamped, true);
  };

  const scheduleImmediateZoom = (nextZoom) => {
    targetZoom = Math.max(0.22, Math.min(5.5, Number(nextZoom) || 1));
    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
    animRafId = requestAnimationFrame(() => {
      animRafId = 0;
      commitZoomFrame(targetZoom);
    });
  };

  const animateZoomTo = (nextZoom) => {
    targetZoom = Math.max(0.22, Math.min(5.5, Number(nextZoom) || 1));
    if (animRafId) return;
    const step = () => {
      const cur = pane.yZoomFactor || 1;
      const diff = targetZoom - cur;
      if (Math.abs(diff) <= 0.004) {
        animRafId = 0;
        commitZoomFrame(targetZoom);
        return;
      }
      commitZoomFrame(cur + diff * 0.34);
      animRafId = requestAnimationFrame(step);
    };
    animRafId = requestAnimationFrame(step);
  };

  pane.syncYZoomVisibility = () => {
    const hiddenScale = state.appearance?.showPriceScale === false;
    yZoomRail?.classList.toggle('hidden', !hiddenScale);
    yZoomHud?.classList.toggle('hidden', !hiddenScale);
    if (!hiddenScale) {
      targetZoom = 1;
      pane.yZoomFactor = 1;
      if (pane.chart) pane.chart.__devanshYZoomFactor = 1;
    }
    updateZoomBadge(pane.yZoomFactor || 1, false);
  };
  pane.syncYZoomVisibility();

  yZoomHud?.addEventListener('pointerdown', (e) => e.stopPropagation());
  yZoomHud?.addEventListener('click', (e) => {
    e.stopPropagation();
    const act = e.target?.closest?.('[data-yz]')?.dataset?.yz;
    if (!act) return;
    if (act === 'in') animateZoomTo(targetZoom * 1.28);
    else if (act === 'out') animateZoomTo(targetZoom / 1.28);
    else if (act === 'reset') animateZoomTo(1);
  });

  let yDragState = null;
  let lastRailTapAt = 0;

  if (yZoomRail) {
    yZoomRail.addEventListener('pointerdown', (e) => {
      if (state.appearance?.showPriceScale !== false) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      const now = Date.now();
      if (e.pointerType !== 'mouse' && now - lastRailTapAt < 300) {
        lastRailTapAt = 0;
        animateZoomTo(1);
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      lastRailTapAt = now;

      yDragState = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startZoom: pane.yZoomFactor || 1,
      };
      yZoomRail.classList.add('is-dragging');
      try {
        yZoomRail.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      e.preventDefault();
      e.stopPropagation();
    });

    yZoomRail.addEventListener('pointermove', (e) => {
      if (!yDragState || e.pointerId !== yDragState.pointerId) return;
      const dy = e.clientY - yDragState.startY;
      scheduleImmediateZoom(yDragState.startZoom * Math.exp(-dy / 145));
      e.preventDefault();
      e.stopPropagation();
    });

    const endRailDrag = (e) => {
      if (!yDragState || e.pointerId !== yDragState.pointerId) return;
      try {
        if (yZoomRail.hasPointerCapture?.(e.pointerId)) {
          yZoomRail.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      yZoomRail.classList.remove('is-dragging');
      yDragState = null;
    };
    yZoomRail.addEventListener('pointerup', endRailDrag);
    yZoomRail.addEventListener('pointercancel', endRailDrag);

    yZoomRail.addEventListener('dblclick', (e) => {
      if (state.appearance?.showPriceScale !== false) return;
      animateZoomTo(1);
      e.preventDefault();
      e.stopPropagation();
    });

    yZoomRail.addEventListener(
      'wheel',
      (e) => {
        if (state.appearance?.showPriceScale !== false) return;
        const delta = -Math.sign(e.deltaY) * 0.16;
        if (delta !== 0) {
          animateZoomTo(targetZoom * Math.exp(delta));
          e.preventDefault();
          e.stopPropagation();
        }
      },
      { passive: false }
    );
  }

  container.addEventListener(
    'wheel',
    (e) => {
      if (state.appearance?.showPriceScale !== false) return;
      if (!e.shiftKey && !e.altKey) return;
      const delta = -Math.sign(e.deltaY) * 0.16;
      if (delta !== 0) {
        animateZoomTo(targetZoom * Math.exp(delta));
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { passive: false, capture: true }
  );

  // In rotated CSS orientation, map physical left-right (dx) to time and up-down (dy) to price
  let rotTouchLastX = 0;
  let rotTouchLastY = 0;
  let rotPinchDist = 0;

  container.addEventListener(
    'touchstart',
    (e) => {
      if (!document.getElementById('app')?.classList.contains('is-rotated')) return;
      if (e.touches.length === 1) {
        rotTouchLastX = e.touches[0].clientX;
        rotTouchLastY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        rotPinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    },
    { passive: true, capture: true }
  );

  container.addEventListener(
    'touchmove',
    (e) => {
      if (!document.getElementById('app')?.classList.contains('is-rotated')) return;
      if (!pane.chart) return;

      if (e.touches.length === 1) {
        const curX = e.touches[0].clientX;
        const curY = e.touches[0].clientY;
        const dx = curX - rotTouchLastX;
        const dy = curY - rotTouchLastY;
        rotTouchLastX = curX;
        rotTouchLastY = curY;

        // Up-Down (dy): moves Time scale
        if (Math.abs(dy) > 0.5) {
          const timeScale = pane.chart.timeScale();
          const vr = timeScale.getVisibleLogicalRange();
          if (vr) {
            const barSpacing = timeScale.options().barSpacing || 6;
            const barShift = (-dy / barSpacing) * 0.9;
            timeScale.setVisibleLogicalRange({
              from: vr.from + barShift,
              to: vr.to + barShift,
            });
          }
        }

        // Right-Left (dx): moves Price scale (inverted direction)
        if (Math.abs(dx) > 0.5) {
          const zoomDelta = dx * 0.005;
          scheduleImmediateZoom((pane.yZoomFactor || 1) * Math.exp(zoomDelta));
        }

        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      } else if (e.touches.length === 2) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        if (rotPinchDist > 0 && Math.abs(dist - rotPinchDist) > 2) {
          const ratio = dist / rotPinchDist;
          rotPinchDist = dist;
          const timeScale = pane.chart.timeScale();
          const vr = timeScale.getVisibleLogicalRange();
          if (vr) {
            const span = vr.to - vr.from;
            const newSpan = Math.max(10, span / ratio);
            const center = (vr.from + vr.to) / 2;
            timeScale.setVisibleLogicalRange({
              from: center - newSpan / 2,
              to: center + newSpan / 2,
            });
          }
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
        }
      }
    },
    { passive: false, capture: true }
  );


  pane.resizeObserver = new ResizeObserver(() => {
    if (!pane.chart || !pane.containerEl) return;
    if (pane.containerEl.clientWidth > 0 && pane.containerEl.clientHeight > 0) {
      pane.chart.applyOptions({
        width: pane.containerEl.clientWidth,
        height: pane.containerEl.clientHeight,
      });
    }
    if (pane.index === 0) {
      syncChartNavLiveHud(pane);
    }
  });
  pane.resizeObserver.observe(container);
}

function getPaneLtpInfo(pane) {
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const upCol = appCfg.upColor || '#0ea5e9';
  const downCol = appCfg.downColor || '#f97316';
  const isBoxChart = isNonLinearBoxType(pane?.chartType);
  const lastRaw = pane?.rawCandles?.at(-1);
  const lastRendered = pane?.renderedBars?.at(-1);

  if (isBoxChart) {
    const liveClose = pane?.meta?.regularMarketPrice || lastRaw?.close || lastRendered?.close;
    const prevClose = pane?.meta?.previousClose || lastRaw?.open || liveClose;
    const color =
      Number.isFinite(liveClose) && Number.isFinite(prevClose) && liveClose < prevClose
        ? downCol
        : upCol;
    return { price: liveClose, color, isBoxChart: true };
  }

  const close = lastRendered?.close ?? lastRaw?.close;
  const open = lastRendered?.open ?? lastRaw?.open ?? close;
  const color =
    Number.isFinite(close) && Number.isFinite(open) && close < open ? downCol : upCol;
  return { price: close, color, isBoxChart: false };
}

function syncPaneLtpPriceLine(pane) {
  if (!pane?.mainSeries) return;
  if (pane.ltpPriceLine) {
    try {
      pane.mainSeries.removePriceLine(pane.ltpPriceLine);
    } catch {
      // Ignore
    }
    pane.ltpPriceLine = null;
  }

  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const showPriceLine = Boolean(appCfg.showPriceLine);
  const showPriceScale = appCfg.showPriceScale !== false;
  const dashedStyle = window.LightweightCharts?.LineStyle?.Dashed ?? 2;
  const { price, color, isBoxChart } = getPaneLtpInfo(pane);

  if (!isBoxChart) {
    pane.mainSeries.applyOptions({
      priceLineVisible: showPriceLine,
      priceLineColor: color,
      priceLineWidth: 1,
      priceLineStyle: dashedStyle,
    });
    return;
  }

  pane.mainSeries.applyOptions({ priceLineVisible: false });
  if (showPriceLine && Number.isFinite(price)) {
    pane.ltpPriceLine = pane.mainSeries.createPriceLine({
      price,
      color,
      lineWidth: 1,
      lineStyle: dashedStyle,
      axisLabelVisible: showPriceScale,
      title: '',
    });
  }
}

function getSeriesStyleOptionsForPane(pane, isBoxChart) {
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const upCol = appCfg.upColor || '#0ea5e9';
  const downCol = appCfg.downColor || '#f97316';
  const isArea = pane.chartType === 'area_line';
  const isBar = pane.chartType === 'ohlc_bars';
  const showPriceLine = Boolean(appCfg.showPriceLine);
  const dashedStyle = window.LightweightCharts?.LineStyle?.Dashed ?? 2;
  const { color: ltpColor } = getPaneLtpInfo(pane);

  const autoscaleInfoProvider = (original) => {
    const res = original();
    const z = pane?.yZoomFactor || 1;
    if (!res || !res.priceRange || !Number.isFinite(z) || Math.abs(z - 1) <= 0.002) {
      return res;
    }
    const { minValue, maxValue } = res.priceRange;
    const mid = (minValue + maxValue) / 2;
    const half = Math.max(1e-9, (maxValue - minValue) / 2) / z;
    return {
      ...res,
      priceRange: {
        minValue: mid - half,
        maxValue: mid + half,
      },
    };
  };

  if (isArea) {
    return {
      priceScaleId: 'right',
      lineColor: upCol,
      topColor: hexToRgba(upCol, 0.36),
      bottomColor: hexToRgba(upCol, 0.02),
      lineWidth: 2,
      priceLineVisible: showPriceLine,
      priceLineColor: ltpColor,
      priceLineWidth: 1,
      priceLineStyle: dashedStyle,
      lastValueVisible: true,
      autoscaleInfoProvider,
    };
  }

  if (isBar) {
    return {
      priceScaleId: 'right',
      upColor: upCol,
      downColor: downCol,
      thinBars: false,
      openVisible: true,
      priceLineVisible: showPriceLine,
      priceLineColor: ltpColor,
      priceLineWidth: 1,
      priceLineStyle: dashedStyle,
      lastValueVisible: true,
      autoscaleInfoProvider,
    };
  }

  const renderProfile = resolveRenderProfile(appCfg);
  const isCustomCandleStyle =
    isSpecialPrimitiveType(pane.chartType) ||
    isAutoZoomChartActive(pane) ||
    renderProfile.useCanvasCandles;
  const showBorders = isBoxChart ? Boolean(appCfg.hollowUp) : Boolean(appCfg.showBorders);
  const showWicks = !isBoxChart && Boolean(appCfg.showWicks);

  if (isCustomCandleStyle) {
    return {
      priceScaleId: 'right',
      upColor: 'rgba(0,0,0,0)',
      downColor: 'rgba(0,0,0,0)',
      borderVisible: false,
      borderUpColor: 'rgba(0,0,0,0)',
      borderDownColor: 'rgba(0,0,0,0)',
      wickVisible: false,
      wickUpColor: 'rgba(0,0,0,0)',
      wickDownColor: 'rgba(0,0,0,0)',
      priceLineVisible: !isBoxChart && showPriceLine,
      priceLineColor: ltpColor,
      priceLineWidth: 1,
      priceLineStyle: dashedStyle,
      lastValueVisible: !isBoxChart,
      autoscaleInfoProvider,
    };
  }

  const themeMeta = getThemeMeta(state.theme);
  const isNearBlack = (hex) => {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (r + g + b) / 3 < 36;
  };
  const upOutline = themeMeta?.isDark && isNearBlack(upCol) ? '#94a3b8' : upCol;
  const downOutline = themeMeta?.isDark && isNearBlack(downCol) ? '#94a3b8' : downCol;

  return {
    priceScaleId: 'right',
    upColor: appCfg.hollowUp ? 'rgba(0,0,0,0)' : upCol,
    downColor: downCol,
    borderVisible: showBorders || (themeMeta?.isDark && isNearBlack(upCol)),
    borderUpColor: upOutline,
    borderDownColor: downOutline,
    wickVisible: showWicks,
    wickUpColor: upOutline,
    wickDownColor: downOutline,
    priceLineVisible: !isBoxChart && showPriceLine,
    priceLineColor: ltpColor,
    priceLineWidth: 1,
    priceLineStyle: dashedStyle,
    lastValueVisible: !isBoxChart,
    autoscaleInfoProvider,
  };
}

function syncCandleStylePrimitiveForPane(pane) {
  if (!pane?.mainSeries) return;
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const renderProfile = resolveRenderProfile(appCfg);
  const isRenko = pane.chartType === 'renko';
  const isPnF = pane.chartType === 'point_and_figure';
  const isVolumeCandle = pane.chartType === 'volume_candle';
  const isVolumeFootprint = pane.chartType === 'volume_footprint';
  const isExochart = pane.chartType === 'exochart';
  const isSessionVolProfile = pane.chartType === 'session_volume_profile';
  const isTPO = pane.chartType === 'tpo';
  const isHeatmap = pane.chartType === 'heatmap';
  const isDomHeatmap = pane.chartType === 'dom_heatmap';
  const isKagi = pane.chartType === 'kagi';
  const isNonCandleSeries = pane.chartType === 'ohlc_bars' || pane.chartType === 'area_line';

  if (pane.candleStylePrimitive) {
    try {
      pane.mainSeries.detachPrimitive(pane.candleStylePrimitive);
    } catch {
      // Ignore
    }
    pane.candleStylePrimitive = null;
  }

  const isAutoZoom = isAutoZoomChartActive(pane);
  const shouldAttach =
    isSpecialPrimitiveType(pane.chartType) ||
    isAutoZoom ||
    (renderProfile.useCanvasCandles && !isNonCandleSeries);

  if (shouldAttach && pane.renderedBars.length > 0) {
    const themeMeta = getThemeMeta(state.theme);
    pane.candleStylePrimitive = new CandleStylePrimitive();
    pane.candleStylePrimitive.setData(
      pane.renderedBars,
      {
        candleStyle: renderProfile.candleStyle,
        disableGlow: renderProfile.disableGlow,
        isDarkTheme: themeMeta?.isDark !== false,
        isRenko,
        isPointAndFigure: isPnF,
        isVolumeCandle,
        isVolumeFootprint,
        isExochart,
        isSessionVolProfile,
        isTPO,
        isHeatmap,
        isDomHeatmap,
        isKagi,
        isAutoChart: pane.chartType === 'auto_chart',
        autoZoom: isAutoZoom ? state.chartSettings.auto_zoom : null,
        chartMeta: pane.chartMeta,
        isHollowCandles: pane.chartType === 'hollow_candles',
        upColor: appCfg.upColor || '#0ea5e9',
        downColor: appCfg.downColor || '#f97316',
        hollowUp: Boolean(appCfg.hollowUp),
        showWicks: Boolean(appCfg.showWicks),
        showBorders: Boolean(appCfg.showBorders),
      },
      pane.lastBarColors
    );
    if (typeof pane.mainSeries.attachPrimitive === 'function') {
      pane.mainSeries.attachPrimitive(pane.candleStylePrimitive);
    }
  }
}



function syncSessionOverlayPrimitiveForPane(pane) {
  if (!pane?.mainSeries) return;
  const sessionCfg = state.chartSettings?.sessions || DEFAULT_SESSION_SETTINGS;

  const anyEnabled =
    sessionCfg.showSessionBreaks !== false ||
    Boolean(sessionCfg.showPreMarket) ||
    Boolean(sessionCfg.showAfterMarket) ||
    Boolean(sessionCfg.showSydneySession) ||
    Boolean(sessionCfg.showAsiaSession) ||
    Boolean(sessionCfg.showHongKongSession) ||
    Boolean(sessionCfg.showIndiaSession) ||
    Boolean(sessionCfg.showEuropeSession) ||
    Boolean(sessionCfg.showLondonSession) ||
    Boolean(sessionCfg.showNewYorkSession) ||
    Boolean(sessionCfg.showOverlapSession);

  if (!anyEnabled || !Array.isArray(pane.renderedBars) || pane.renderedBars.length === 0) {
    if (pane.sessionPrimitive) {
      pane.sessionPrimitive.setData({ breaks: [], zones: [], totalBars: 0, settings: sessionCfg, isDark: true });
      try {
        pane.mainSeries.detachPrimitive(pane.sessionPrimitive);
      } catch {
        // Ignore
      }
      pane.sessionPrimitive = null;
    }
    return;
  }

  const { breaks, zones, totalBars } = computeSessionOverlays({
    bars: pane.renderedBars,
    rawCandles: pane.rawCandles,
    realTimeMap: pane.realTimeMap,
    interval: pane.interval,
    meta: pane.meta,
    settings: sessionCfg,
  });

  if (breaks.length === 0 && zones.length === 0) {
    if (pane.sessionPrimitive) {
      pane.sessionPrimitive.setData({ breaks: [], zones: [], totalBars: 0, settings: sessionCfg, isDark: true });
    }
    return;
  }

  const themeMeta = getThemeMeta(state.theme);
  if (!pane.sessionPrimitive) {
    pane.sessionPrimitive = new SessionOverlayPrimitive();
    if (typeof pane.mainSeries.attachPrimitive === 'function') {
      pane.mainSeries.attachPrimitive(pane.sessionPrimitive);
    }
  }
  pane.sessionPrimitive.setData({
    breaks,
    zones,
    totalBars,
    settings: sessionCfg,
    isDark: Boolean(themeMeta?.isDark),
  });
}

function applyAppearance(partial = {}, { rerenderSeries = false } = {}) {
  const prevIndicatorStyle = state.appearance?.indicatorStyle;
  const prevRenderMode = normalizeRenderMode(state.appearance?.renderMode);
  const prevPriceScale = state.appearance?.showPriceScale !== false;
  const next = { ...state.appearance, ...partial };
  next.renderMode = normalizeRenderMode(next.renderMode);
  state.appearance = next;
  state.theme = next.theme;
  saveAppearance(next);

  ensureIconGradientDefs();
  document.documentElement.setAttribute('data-theme', next.theme);
  document.documentElement.setAttribute('data-ui-style', next.uiStyle || 'aurora_mesh');
  document.documentElement.setAttribute('data-icon-pack', next.iconPack || 'precision_pro');
  const themeMeta = getThemeMeta(next.theme);
  localStorage.setItem(STORAGE_THEME_KEY, themeMeta.isDark ? 'dark' : 'light');
  ui.updateThemeIcon(next.theme);

  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme) {
    metaTheme.setAttribute('content', themeMeta.bg);
  }

  const legendEl = document.querySelector('.chart-legend');
  if (legendEl) {
    legendEl.classList.remove(
      'legend-minimal',
      'legend-glass',
      'legend-compact',
      'legend-cyber_hud',
      'legend-pill_bar',
      'legend-bento_tile',
      'legend-editorial_strip',
      'legend-ultra_mini'
    );
    legendEl.classList.add(`legend-${next.legendStyle || 'ultra_mini'}`);
  }

  const stageEl = document.querySelector('.chart-stage');
  if (stageEl) {
    stageEl.classList.toggle('no-bg-glow', !next.chartBgGlow);
  }

  const renderModeChanged = prevRenderMode !== next.renderMode;
  const priceScaleChanged = prevPriceScale !== (next.showPriceScale !== false);
  const nextProfile = resolveRenderProfile(next);
  const restoredRanges = [];

  for (const pane of getVisiblePanes()) {
    const savedRange =
      priceScaleChanged && pane.chart ? pane.chart.timeScale().getVisibleLogicalRange() : null;
    if (savedRange) {
      restoredRanges.push({ pane, savedRange });
    }
    if (priceScaleChanged && next.showPriceScale !== false) {
      pane.yZoomFactor = 1;
      if (pane.chart) pane.chart.__devanshYZoomFactor = 1;
    }
    pane.syncYZoomVisibility?.();

    if (pane.chart) {
      const mainThemeOpts = buildChartOptionsFromAppearance(pane);
      const scaleOpts = {
        ...mainThemeOpts.rightPriceScale,
        minimumWidth: mainThemeOpts.rightPriceScale.visible ? 68 : 0,
      };
      if (priceScaleChanged && next.showPriceScale !== false) {
        scaleOpts.scaleMargins = { top: 0.14, bottom: 0.12 };
      }
      pane.chart.applyOptions({
        ...mainThemeOpts,
        rightPriceScale: scaleOpts,
      });
    }
    if (pane.subPanes && pane.subPanes.size > 0) {
      const subThemeOpts = buildChartOptionsFromAppearance(pane);
      for (const sp of pane.subPanes.values()) {
        if (!sp?.chart) continue;
        const visualCfg = getSubPaneVisualConfig(
          sp.rootEl?.getBoundingClientRect?.().height || getDefaultOscHeight(),
          Boolean(sp.isBottomMost)
        );
        sp.chart.applyOptions({
          ...subThemeOpts,
          layout: {
            ...subThemeOpts.layout,
            fontSize: visualCfg.fontSize,
          },
          watermark: { visible: false },
          rightPriceScale: {
            ...subThemeOpts.rightPriceScale,
            minimumWidth: subThemeOpts.rightPriceScale.visible ? 68 : 0,
            scaleMargins: visualCfg.scaleMargins,
          },
        });
        syncSubPaneZoomUI(sp, false);
        resizeSubPaneChartNow(sp);
      }
    }

    if (rerenderSeries && pane.rawCandles.length > 0) {
      renderPaneChartSeries(pane);
      continue;
    }

    if (pane.mainSeries) {
      const isBoxChart = isNonLinearBoxType(pane.chartType);
      pane.mainSeries.applyOptions(getSeriesStyleOptionsForPane(pane, isBoxChart));
      if (
        (pane.chartType === 'hollow_candles' && !nextProfile.useCanvasCandles) ||
        (renderModeChanged && pane.renderedBars.length > 0)
      ) {
        applyBarColorsToPaneSeries(pane, pane.lastBarColors, true);
      } else {
        syncCandleStylePrimitiveForPane(pane);
      }
      syncSessionOverlayPrimitiveForPane(pane);
      syncPaneLtpPriceLine(pane);
      if (pane.chart) pane.chart.applyOptions({});
    }

    if ((prevIndicatorStyle !== next.indicatorStyle || renderModeChanged) && pane.renderedBars.length > 0) {
      applyActiveIndicatorsForPane(pane);
    }

    if (pane.volumeSeries) {
      pane.volumeSeries.applyOptions({ visible: Boolean(next.showVolume) });
    }
  }

  if (renderModeChanged || priceScaleChanged) {
    requestAnimationFrame(() => {
      resizeAllVisibleCharts();
      for (const { pane, savedRange } of restoredRanges) {
        try {
          pane.chart?.timeScale().setVisibleLogicalRange(savedRange);
        } catch {
          // Ignore
        }
      }
      syncChartNavLiveHud(panes[0]);
    });
  }

  drawingManager?.refresh();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('devansh:theme-change', { detail: { appearance: state.appearance } }));
  }
}

function applyTheme(theme) {
  applyAppearance({ theme });
}

function resizeAllVisibleCharts() {
  for (const pane of getVisiblePanes()) {
    if (pane.chart && pane.containerEl && pane.containerEl.clientWidth > 0 && pane.containerEl.clientHeight > 0) {
      pane.chart.applyOptions({
        width: pane.containerEl.clientWidth,
        height: pane.containerEl.clientHeight,
      });
    }
  }
}

function setLayout(nextLayout) {
  const valid = ['1x1', '2x1', '1x2', '2x2'];
  if (!valid.includes(nextLayout) || state.layout === nextLayout) return;
  state.layout = nextLayout;

  const gridEl = document.getElementById('chart-grid');
  if (gridEl) gridEl.setAttribute('data-layout', nextLayout);

  const count = getVisiblePaneCount();
  for (let i = 0; i < panes.length; i++) {
    const p = panes[i];
    const show = i < count;
    p.el?.classList.toggle('hidden', !show);
    if (show) {
      if (!p.chart) initPaneChart(p);
      if (p.fullRawCandles.length === 0) {
        loadPaneMarketData(p);
      } else {
        p.chart?.applyOptions(buildChartOptionsFromAppearance(p));
      }
    }
  }

  if (activePaneIndex >= count) {
    setActivePane(0);
  }
  ui.updateLayoutUI(nextLayout);
  requestAnimationFrame(() => resizeAllVisibleCharts());
  setTimeout(resizeAllVisibleCharts, 90);
}

function setFullscreen(nextFullscreen) {
  state.isFullscreen = Boolean(nextFullscreen);
  const appShell = document.getElementById('app');
  if (appShell) {
    appShell.classList.toggle('is-fullscreen', state.isFullscreen);
  }
  ui.updateFullscreenUI?.(state.isFullscreen);

  if (state.isFullscreen) {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } else if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }

  requestAnimationFrame(() => resizeAllVisibleCharts());
}

function toggleFullscreen() {
  setFullscreen(!state.isFullscreen);
}

function refreshPrimaryLegend() {
  const pane = panes[0];
  if (!pane) return;
  const displayBar = pane.hoveredBar || pane.renderedBars.at(-1) || null;
  const chartRenko = {
    boxMode: state.renko.boxMode,
    atrLength: state.renko.atrLength,
    pctValue: state.renko.pctValue,
    autoPreset: state.renko.autoPreset,
    autoBricksPerDay: state.renko.autoBricksPerDay,
    devendraDivisor: state.renko.devendraDivisor,
    atrValue: pane.currentAtrValue,
    dailyVol: pane.currentDailyVol,
    devendraAtr6h: pane.currentDevendraAtr,
    boxSize: pane.currentBoxSize,
  };
  const showBoxInfo = pane.chartType === 'renko' || pane.chartType === 'point_and_figure';
  ui.updateLegend({
    meta: pane.meta,
    interval: pane.interval,
    chartType: pane.chartType,
    renkoInfo: showBoxInfo ? chartRenko : null,
    chartRenko,
    chartSettings: state.chartSettings,
    bar: displayBar,
    activeIndicators: state.activeIndicators,
    indicatorManager: pane.indicatorManager,
  });
}

function getCachedDailyCandlesForPane(pane) {
  if (pane.interval === '1d') return pane.rawCandles;
  return state.mtfCandlesCache.get(`${pane.symbol}::1d`) || null;
}

function getCachedSixHourCandlesForPane(pane) {
  if (pane.interval === '6h') return pane.rawCandles;
  return state.mtfCandlesCache.get(`${pane.symbol}::6h`) || null;
}

async function ensureRenkoAuxCandlesIfNeeded(pane) {
  const fetchPromises = [];
  const pnfMode = pane.chartType === 'point_and_figure' ? state.chartSettings?.point_and_figure?.boxMode : null;
  const azCfg = state.chartSettings?.auto_zoom;
  const azRenkoActive = isAutoZoomChartActive(pane) && azCfg?.enableRenkoZoomOut !== false;
  const azRenkoMode = azCfg?.renkoBoxMode || 'dr_devendra';
  const azNeedsDaily =
    azRenkoActive &&
    (azRenkoMode === 'auto_vol' || (azRenkoMode === 'chart' && state.renko.boxMode === 'auto_vol'));
  const azNeeds6h =
    azRenkoActive &&
    (azRenkoMode === 'dr_devendra' || (azRenkoMode === 'chart' && state.renko.boxMode === 'dr_devendra'));

  const mainNeedsDaily = state.renko.boxMode === 'auto_vol' || pnfMode === 'auto_vol' || azNeedsDaily;
  const indNeedsDaily = state.activeIndicators.some(
    (ind) =>
      ind.visible &&
      (ind.params?.renkoBoxMode === 'auto_vol' ||
        ((!ind.params?.renkoBoxMode || ind.params?.renkoBoxMode === 'chart') && state.renko.boxMode === 'auto_vol'))
  );
  if ((mainNeedsDaily || indNeedsDaily) && pane.interval !== '1d') {
    const cacheKey = `${pane.symbol}::1d`;
    if (!state.mtfCandlesCache.has(cacheKey)) {
      fetchPromises.push(
        fetchChartData({ symbol: pane.symbol, interval: '1d' })
          .then((res) => {
            state.mtfCandlesCache.set(cacheKey, Array.isArray(res.candles) ? res.candles : []);
          })
          .catch(() => {})
      );
    }
  }

  const mainNeeds6h = state.renko.boxMode === 'dr_devendra' || pnfMode === 'dr_devendra' || azNeeds6h;
  const indNeeds6h = state.activeIndicators.some(
    (ind) =>
      ind.visible &&
      (ind.params?.renkoBoxMode === 'dr_devendra' ||
        ((!ind.params?.renkoBoxMode || ind.params?.renkoBoxMode === 'chart') && state.renko.boxMode === 'dr_devendra'))
  );
  if ((mainNeeds6h || indNeeds6h) && pane.interval !== '6h') {
    const cacheKey = `${pane.symbol}::6h`;
    if (!state.mtfCandlesCache.has(cacheKey)) {
      fetchPromises.push(
        fetchChartData({ symbol: pane.symbol, interval: '6h' })
          .then((res) => {
            state.mtfCandlesCache.set(cacheKey, Array.isArray(res.candles) ? res.candles : []);
          })
          .catch(() => {})
      );
    }
  }

  if (fetchPromises.length > 0) {
    await Promise.all(fetchPromises);
  }
}

async function ensureMtfCandlesLoaded(pane) {
  const neededTfs = new Set();
  if (state.renko.boxMode === 'auto_vol' && pane.interval !== '1d') neededTfs.add('1d');
  if (state.renko.boxMode === 'dr_devendra' && pane.interval !== '6h') neededTfs.add('6h');

  for (const ind of state.activeIndicators) {
    if (!ind.visible) continue;
    const def = getIndicatorDefinition(ind.id);
    if (typeof def?.getRequiredTimeframes === 'function') {
      for (const reqTf of def.getRequiredTimeframes(ind.params, pane.interval)) {
        if (reqTf && reqTf !== 'chart' && reqTf !== pane.interval) neededTfs.add(reqTf);
      }
    }
    const tf = ind.params?.timeframe;
    if (tf && tf !== 'chart' && tf !== pane.interval) neededTfs.add(tf);
    const usesAutoVol =
      ind.params?.renkoBoxMode === 'auto_vol' ||
      ((!ind.params?.renkoBoxMode || ind.params?.renkoBoxMode === 'chart') &&
        state.renko.boxMode === 'auto_vol');
    if (usesAutoVol && pane.interval !== '1d') neededTfs.add('1d');
    const usesDevendra =
      ind.params?.renkoBoxMode === 'dr_devendra' ||
      ((!ind.params?.renkoBoxMode || ind.params?.renkoBoxMode === 'chart') &&
        state.renko.boxMode === 'dr_devendra');
    if (usesDevendra && pane.interval !== '6h') neededTfs.add('6h');
  }

  const uncached = [...neededTfs].filter(
    (tf) => !state.mtfCandlesCache.has(`${pane.symbol}::${tf}`)
  );

  await Promise.all(
    uncached.map(async (tf) => {
      const cacheKey = `${pane.symbol}::${tf}`;
      try {
        const res = await fetchChartData({ symbol: pane.symbol, interval: tf });
        state.mtfCandlesCache.set(cacheKey, Array.isArray(res.candles) ? res.candles : []);
      } catch {
        // Ignore
      }
    })
  );
}

function buildSeriesDataForPane(pane, barColors) {
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const upCol = appCfg.upColor || '#0ea5e9';
  const downCol = appCfg.downColor || '#f97316';
  const isArea = pane.chartType === 'area_line';
  const isBar = pane.chartType === 'ohlc_bars';
  const isHollow = pane.chartType === 'hollow_candles';
  const hasColors = barColors instanceof Map && barColors.size > 0;

  if (isArea) {
    return pane.renderedBars.map((b) => ({
      time: b.time,
      value: b.close,
    }));
  }

  return pane.renderedBars.map((b) => {
    const base = {
      time: b.time,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
    };
    const override = hasColors ? barColors.get(b.time) : null;
    if (override) {
      base.color = override;
      if (!isBar) {
        base.borderColor = override;
        base.wickColor = override;
      }
    } else if (isHollow) {
      const col = b.isTrendUp ? upCol : downCol;
      base.color = b.close >= b.open ? 'rgba(0,0,0,0)' : col;
      base.borderColor = col;
      base.wickColor = col;
    }
    return base;
  });
}

function applyBarColorsToPaneSeries(pane, barColors, forceReset = false) {
  if (!pane.mainSeries || pane.renderedBars.length === 0) return;
  const hasColors = barColors instanceof Map && barColors.size > 0;
  pane.lastBarColors = hasColors ? barColors : null;

  const renderProfile = resolveRenderProfile(state.appearance || DEFAULT_APPEARANCE);
  const isNonCandleSeries = pane.chartType === 'ohlc_bars' || pane.chartType === 'area_line';
  const isCustomCandleStyle =
    isSpecialPrimitiveType(pane.chartType) ||
    isAutoZoomChartActive(pane) ||
    (renderProfile.useCanvasCandles && !isNonCandleSeries);

  if (isCustomCandleStyle) {
    syncCandleStylePrimitiveForPane(pane);
    if (pane.chart) pane.chart.applyOptions({});
    return;
  }

  if (pane.candleStylePrimitive) {
    syncCandleStylePrimitiveForPane(pane);
  }

  if (pane.chartType === 'area_line') return;
  if (!hasColors && !pane.hasCustomBarColors && !forceReset) return;
  pane.hasCustomBarColors = hasColors;

  pane.mainSeries.setData(buildSeriesDataForPane(pane, barColors));
}

async function applyActiveIndicatorsForPane(pane, opts = {}) {
  if (!pane?.chart || !pane?.mainSeries) return;
  if (!opts.skipMtfFetch) {
    await ensureMtfCandlesLoaded(pane);
  }

  const isReplay = replayController?.isReplayActive() && pane.index === activePaneIndex;
  const cutoffTime = isReplay && pane.rawCandles.length > 0 ? pane.rawCandles.at(-1).time : Infinity;

  const { barColors, dashboardData, matrixData, swingHighwayData, redBarBiasData } = pane.indicatorManager.applyIndicators({
    chart: pane.chart,
    mainSeries: pane.mainSeries,
    chartType: pane.chartType,
    interval: pane.interval,
    gmtOffsetSeconds: pane.meta.gmtOffsetSeconds,
    rawCandles: pane.rawCandles,
    bars: pane.renderedBars,
    renkoBars: pane.renkoBars,
    renkoConfig: state.renko,
    chartSettings: state.chartSettings,
    indicatorStyle: state.appearance?.indicatorStyle || 'classic',
    renderMode: state.appearance?.renderMode || 'lightweight',
    getCandlesForTimeframe: (tf) => {
      const resolvedTf = !tf || tf === 'chart' ? pane.interval : tf;
      if (resolvedTf === pane.interval) return pane.rawCandles;
      const rawCached = state.mtfCandlesCache.get(`${pane.symbol}::${resolvedTf}`) || [];
      const cached = filterCandlesByExtendedHours(
        rawCached,
        state.chartSettings?.sessions,
        resolvedTf
      );
      return Number.isFinite(cutoffTime) ? cached.filter((c) => c.time <= cutoffTime) : cached;
    },
    buildRenkoForIndicator: (tf, renkoOpts) => {
      const resolvedTf = !tf || tf === 'chart' ? pane.interval : tf;
      const rawSource =
        resolvedTf === pane.interval
          ? pane.rawCandles
          : filterCandlesByExtendedHours(
              state.mtfCandlesCache.get(`${pane.symbol}::${resolvedTf}`) || [],
              state.chartSettings?.sessions,
              resolvedTf
            );
      const sourceCandles =
        Number.isFinite(cutoffTime) && resolvedTf !== pane.interval
          ? rawSource.filter((c) => c.time <= cutoffTime)
          : rawSource;

      const effectiveOpts =
        !renkoOpts || renkoOpts.boxMode === 'chart'
          ? {
              ...state.renko,
              ...(renkoOpts?.sourceMaType && renkoOpts.sourceMaType !== 'None'
                ? {
                    sourceMaType: renkoOpts.sourceMaType,
                    sourceMaLength: renkoOpts.sourceMaLength ?? 5,
                  }
                : {}),
            }
          : renkoOpts;

      const sameSizing =
        effectiveOpts.boxMode === 'atr'
          ? effectiveOpts.atrLength === state.renko.atrLength
          : effectiveOpts.boxMode === 'fixed'
            ? effectiveOpts.fixedBoxSize === state.renko.fixedBoxSize
            : effectiveOpts.boxMode === 'auto_vol'
              ? effectiveOpts.autoBricksPerDay === state.renko.autoBricksPerDay
              : effectiveOpts.boxMode === 'dr_devendra'
                ? effectiveOpts.devendraDivisor === state.renko.devendraDivisor
                : effectiveOpts.pctValue === state.renko.pctValue;

      const sameSmoothing =
        (effectiveOpts.sourceMaType || 'None') === (state.renko.sourceMaType || 'None') &&
        (effectiveOpts.sourceMaType === 'None' ||
          !effectiveOpts.sourceMaType ||
          (effectiveOpts.sourceMaLength || 5) === (state.renko.sourceMaLength || 5));

      if (
        resolvedTf === pane.interval &&
        effectiveOpts.boxMode === state.renko.boxMode &&
        sameSizing &&
        sameSmoothing
      ) {
        return {
          bars: pane.renkoBars,
          boxMode: state.renko.boxMode,
          boxSize: pane.currentBoxSize,
          atrValue: pane.currentAtrValue,
          dailyVol: pane.currentDailyVol,
          devendraAtr6h: pane.currentDevendraAtr,
          devendraDivisor: state.renko.devendraDivisor,
          atrLength: state.renko.atrLength,
          pctValue: state.renko.pctValue,
          autoPreset: state.renko.autoPreset,
          autoBricksPerDay: state.renko.autoBricksPerDay,
          sourceMaType: state.renko.sourceMaType,
          sourceMaLength: state.renko.sourceMaLength,
        };
      }

      return buildRenko(sourceCandles, {
        ...effectiveOpts,
        dailyCandles: getCachedDailyCandlesForPane(pane),
        sixHourCandles: getCachedSixHourCandlesForPane(pane),
        gmtOffsetSeconds: pane.meta.gmtOffsetSeconds,
        stepSeconds: getStepSeconds(resolvedTf),
      });
    },
    activeIndicators: state.activeIndicators,
  });

  applyBarColorsToPaneSeries(pane, barColors);
  syncSubPanesForPane(pane);
  if (pane.index === 0) {
    ui.updateDashboard(dashboardData);
    ui.updateRenkoMatrix(matrixData);
    ui.updateSwingHighway(swingHighwayData);
    ui.updateRedBarBias(redBarBiasData);

    const lastBar = pane.renderedBars[pane.renderedBars.length - 1];
    checkAndSendIndicatorAlerts(state.activeIndicators, pane.indicatorManager, lastBar, pane.meta.name || pane.symbol);
    syncBackgroundAlertsConfig({
      symbol: pane.symbol,
      interval: pane.interval,
      chartType: pane.chartType,
      renko: state.renko,
      chartSettings: state.chartSettings,
      activeIndicators: state.activeIndicators,
    });
  }
}

function computeTransformedDataForPane(pane) {
  const renkoBuildOpts = {
    ...state.renko,
    dailyCandles: getCachedDailyCandlesForPane(pane),
    sixHourCandles: getCachedSixHourCandlesForPane(pane),
    gmtOffsetSeconds: pane.meta.gmtOffsetSeconds,
    stepSeconds: getStepSeconds(pane.interval),
  };

  const renkoResult = buildRenko(pane.rawCandles, renkoBuildOpts);
  pane.renkoBars = renkoResult.bars;
  pane.currentBoxSize = renkoResult.boxSize;
  pane.currentAtrValue = renkoResult.atrValue;
  pane.currentDailyVol = renkoResult.dailyVol || 0;
  pane.currentDevendraAtr = renkoResult.devendraAtr6h || 0;

  let macroRenkoResult = renkoResult;
  const azCfg = state.chartSettings?.auto_zoom;
  if (isAutoZoomChartActive(pane) && azCfg?.enableRenkoZoomOut !== false) {
    const azMode = azCfg?.renkoBoxMode || 'dr_devendra';
    if (azMode !== 'chart') {
      const azBuildOpts = {
        ...renkoBuildOpts,
        boxMode: azMode,
        devendraDivisor: Number(azCfg.renkoDevendraDivisor) || 12,
        atrLength: Number(azCfg.renkoAtrLength) || 5,
        autoPreset: azCfg.renkoAutoPreset || 'intraday',
        autoBricksPerDay: Number(azCfg.renkoAutoBricksPerDay) || 14,
        fixedBoxSize: Number(azCfg.renkoFixedBoxSize) || 50,
        pctValue: Number(azCfg.renkoPctValue) || 0.25,
      };
      const matchesMain =
        azBuildOpts.boxMode === renkoBuildOpts.boxMode &&
        azBuildOpts.devendraDivisor === renkoBuildOpts.devendraDivisor &&
        azBuildOpts.atrLength === renkoBuildOpts.atrLength &&
        azBuildOpts.autoPreset === renkoBuildOpts.autoPreset &&
        azBuildOpts.autoBricksPerDay === renkoBuildOpts.autoBricksPerDay &&
        azBuildOpts.fixedBoxSize === renkoBuildOpts.fixedBoxSize &&
        azBuildOpts.pctValue === renkoBuildOpts.pctValue;
      macroRenkoResult = matchesMain ? renkoResult : buildRenko(pane.rawCandles, azBuildOpts);
    }
  }
  pane.autoZoomRenkoBoxSize = macroRenkoResult.boxSize;
  pane.autoZoomDevendraAtr = macroRenkoResult.devendraAtr6h || 0;

  const transformed =
    pane.chartType === 'renko'
      ? renkoResult
      : transformChartData(pane.rawCandles, pane.chartType, {
          ...renkoBuildOpts,
          ...state.chartSettings,
          renkoBars: macroRenkoResult.bars,
          renkoBoxSize: macroRenkoResult.boxSize,
        });

  pane.renderedBars = transformed.bars;
  pane.chartMeta = pane.chartType === 'renko' ? null : transformed;
  pane.realTimeMap = transformed.realTimeMap;
  pane.isNonLinearTime = transformed.isNonLinearTime;
  if (pane.chartType === 'point_and_figure' && transformed.boxSize > 0) {
    pane.currentBoxSize = transformed.boxSize;
  }
}

async function renderPaneChartSeries(pane) {
  if (!pane?.chart) return;

  pane.indicatorManager.clearSeries(pane.chart);

  if (pane.mainSeries) {
    if (pane.candleStylePrimitive) {
      try {
        pane.mainSeries.detachPrimitive(pane.candleStylePrimitive);
      } catch {
        // Ignore
      }
      pane.candleStylePrimitive = null;
    }
    if (pane.sessionPrimitive) {
      try {
        pane.mainSeries.detachPrimitive(pane.sessionPrimitive);
      } catch {
        // Ignore
      }
      pane.sessionPrimitive = null;
    }
    pane.chart.removeSeries(pane.mainSeries);
    pane.mainSeries = null;
    pane.ltpPriceLine = null;
  }
  if (pane.volumeSeries) {
    pane.chart.removeSeries(pane.volumeSeries);
    pane.volumeSeries = null;
  }

  await ensureRenkoAuxCandlesIfNeeded(pane);
  computeTransformedDataForPane(pane);

  const isIntraday = isIntradayTimeframe(pane.interval);
  const chartAppearanceOpts = buildChartOptionsFromAppearance(pane);
  pane.chart.applyOptions({
    watermark: chartAppearanceOpts.watermark,
    timeScale: {
      timeVisible: isIntraday,
      tickMarkFormatter: (time) => {
        const realTime = pane.realTimeMap.get(time) ?? time;
        return formatRealTimestamp(realTime, isIntraday, true);
      },
    },
    localization: {
      timeFormatter: (time) => {
        const realTime = pane.realTimeMap.get(time) ?? time;
        return formatRealTimestamp(realTime, isIntraday, false);
      },
    },
  });

  const isBoxChart = isNonLinearBoxType(pane.chartType);
  const hideBottomVolume =
    isBoxChart ||
    pane.chartType === 'volume_footprint' ||
    pane.chartType === 'exochart' ||
    pane.chartType === 'session_volume_profile' ||
    pane.chartType === 'tpo' ||
    pane.chartType === 'heatmap' ||
    pane.chartType === 'dom_heatmap';
  const isArea = pane.chartType === 'area_line';
  const isBar = pane.chartType === 'ohlc_bars';
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const upCol = appCfg.upColor || '#0ea5e9';
  const downCol = appCfg.downColor || '#f97316';

  if (isArea) {
    pane.mainSeries = pane.chart.addAreaSeries(getSeriesStyleOptionsForPane(pane, isBoxChart));
  } else if (isBar) {
    pane.mainSeries = pane.chart.addBarSeries(getSeriesStyleOptionsForPane(pane, isBoxChart));
  } else {
    pane.mainSeries = pane.chart.addCandlestickSeries(getSeriesStyleOptionsForPane(pane, isBoxChart));
  }

  pane.hasCustomBarColors = false;
  pane.lastBarColors = null;
  pane.mainSeries.setData(buildSeriesDataForPane(pane, null));
  syncCandleStylePrimitiveForPane(pane);
  syncSessionOverlayPrimitiveForPane(pane);
  if (pane.index === 0) drawingManager?.attachPrimitive();
  if (pane.index === activePaneIndex) replayController?.attachCutPrimitive();

  syncPaneLtpPriceLine(pane);

  if (!hideBottomVolume && appCfg.showVolume) {
    const hasVolume = pane.renderedBars.some((b) => b.volume > 0);
    if (hasVolume) {
      pane.volumeSeries = pane.chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      pane.volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.84, bottom: 0 },
      });
      pane.volumeSeries.setData(
        pane.renderedBars.map((b) => ({
          time: b.time,
          value: b.volume || 0,
          color: b.close >= b.open ? hexToRgba(upCol, 0.25) : hexToRgba(downCol, 0.25),
        }))
      );
    }
  }

  pane.chart.applyOptions(buildChartOptionsFromAppearance(pane));

  await applyActiveIndicatorsForPane(pane);
  pane.hoveredBar = null;
  if (pane.index === 0) refreshPrimaryLegend();
  else updatePaneBadge(pane);

  if (pane.renderedBars.length > 0) {
    const isMobile = window.innerWidth < 768;
    const visibleBarsCount = Math.min(
      pane.renderedBars.length,
      isBoxChart ? (isMobile ? 42 : 70) : isMobile ? 60 : 100
    );
    pane.chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, pane.renderedBars.length - visibleBarsCount),
      to: pane.renderedBars.length + 3,
    });
  }
  if (pane.index === 0) {
    requestAnimationFrame(() => syncChartNavLiveHud(pane));
  }
  emitChart3DSnapshot(pane);
}

// Track user zoom/pan interaction so Replay never fights gestures
let replayUserInteractUntil = 0;
let replayInteractBoundEl = null;

function bindReplayInteractionTracker(pane) {
  const el = pane?.containerEl;
  if (!el || replayInteractBoundEl === el) return;
  const markInteracting = (ms = 420) => {
    replayUserInteractUntil = Math.max(replayUserInteractUntil, Date.now() + ms);
  };
  el.addEventListener('wheel', () => markInteracting(380), { passive: true, capture: true });
  el.addEventListener('pointerdown', () => markInteracting(500), { passive: true, capture: true });
  el.addEventListener(
    'pointermove',
    (e) => {
      if (e.buttons > 0 || e.pointerType === 'touch') markInteracting(320);
    },
    { passive: true, capture: true }
  );
  el.addEventListener('touchmove', () => markInteracting(380), { passive: true, capture: true });
  replayInteractBoundEl = el;
}

function isReplayUserInteracting() {
  return Date.now() < replayUserInteractUntil;
}

// Pure in-memory brick search for Renko / P&F / Line Break / Kagi (zero chart redraws)
function findReplayBrickStepIndex(pane, currentIdx, direction) {
  const full = pane?.fullRawCandles;
  if (!full?.length) return currentIdx;
  const minIdx = 12;
  const maxIdx = full.length - 1;
  const baseLast = pane.renderedBars?.at(-1);
  const baseCount = pane.renderedBars?.length || 0;
  const baseKey = baseLast ? `${baseLast.time}:${baseLast.close}:${baseLast.high}:${baseLast.low}` : '';

  const renkoBuildOpts = {
    ...state.renko,
    dailyCandles: getCachedDailyCandlesForPane(pane),
    sixHourCandles: getCachedSixHourCandlesForPane(pane),
    gmtOffsetSeconds: pane.meta.gmtOffsetSeconds,
    stepSeconds: getStepSeconds(pane.interval),
  };

  let idx = currentIdx;
  let steps = 0;
  while (steps < 25) {
    const nextIdx = direction > 0 ? idx + 1 : idx - 1;
    if (nextIdx < minIdx || nextIdx > maxIdx) break;
    idx = nextIdx;
    steps++;
    try {
      const sliced = full.slice(0, idx + 1);
      const result =
        pane.chartType === 'renko'
          ? buildRenko(sliced, renkoBuildOpts)
          : transformChartData(sliced, pane.chartType, {
              ...renkoBuildOpts,
              ...state.chartSettings,
            });
      const bars = result?.bars || [];
      const last = bars.at(-1);
      const key = last ? `${last.time}:${last.close}:${last.high}:${last.low}` : '';
      if (bars.length !== baseCount || key !== baseKey) {
        return idx;
      }
    } catch {
      return idx;
    }
  }
  return idx;
}

let replayFrameInFlight = false;
let pendingReplayRequest = null;

// Fast flicker-free replay update path that preserves user zoom & pan position
async function updatePaneReplayFrame(pane, replayIdx) {
  if (!pane?.chart || !pane?.mainSeries || !pane?.fullRawCandles?.length) return;
  bindReplayInteractionTracker(pane);

  if (replayFrameInFlight) {
    pendingReplayRequest = { pane, replayIdx };
    return;
  }
  replayFrameInFlight = true;

  try {
    const prevLen = pane.renderedBars?.length || 0;
    const prevVr = pane.chart.timeScale().getVisibleLogicalRange();
    // Follow live replay edge ONLY if user was already sitting near it and not gesturing
    const wasFollowingEdge =
      Boolean(prevVr) &&
      !isReplayUserInteracting() &&
      prevLen > 0 &&
      prevVr.to >= prevLen - 3 &&
      prevVr.to <= prevLen + 18;

    pane.rawCandles = pane.fullRawCandles.slice(0, replayIdx + 1);
    computeTransformedDataForPane(pane);

    const hasActiveIndicators = state.activeIndicators.length > 0;
    if (hasActiveIndicators) {
      await applyActiveIndicatorsForPane(pane, { skipMtfFetch: true });
      // Apply mainSeries data once if indicator barColors did not already set it
      if (!pane.hasCustomBarColors) {
        pane.mainSeries.setData(buildSeriesDataForPane(pane, null));
      }
    } else {
      pane.hasCustomBarColors = false;
      pane.lastBarColors = null;
      pane.mainSeries.setData(buildSeriesDataForPane(pane, null));
    }

    syncCandleStylePrimitiveForPane(pane);
    syncSessionOverlayPrimitiveForPane(pane);
    syncPaneLtpPriceLine(pane);

    if (pane.volumeSeries) {
      const appCfg = state.appearance || DEFAULT_APPEARANCE;
      const upCol = appCfg.upColor || '#0ea5e9';
      const downCol = appCfg.downColor || '#f97316';
      pane.volumeSeries.setData(
        pane.renderedBars.map((b) => ({
          time: b.time,
          value: b.volume || 0,
          color: b.close >= b.open ? hexToRgba(upCol, 0.25) : hexToRgba(downCol, 0.25),
        }))
      );
    }

    pane.hoveredBar = null;
    if (pane.index === 0) refreshPrimaryLegend();
    else updatePaneBadge(pane);
    emitChart3DSnapshot(pane);

    // Keep user's EXACT zoom span & pan position steady — NEVER snap to last bar!
    const nextLen = pane.renderedBars.length;
    if (prevVr && nextLen > 0) {
      const delta = nextLen - prevLen;
      if (wasFollowingEdge && delta !== 0) {
        pane.chart.timeScale().setVisibleLogicalRange({
          from: prevVr.from + delta,
          to: prevVr.to + delta,
        });
      } else {
        const curVr = pane.chart.timeScale().getVisibleLogicalRange();
        if (
          !curVr ||
          Math.abs(curVr.from - prevVr.from) > 0.05 ||
          Math.abs(curVr.to - prevVr.to) > 0.05
        ) {
          pane.chart.timeScale().setVisibleLogicalRange(prevVr);
        }
      }
    }
  } finally {
    replayFrameInFlight = false;
    if (pendingReplayRequest) {
      const next = pendingReplayRequest;
      pendingReplayRequest = null;
      await updatePaneReplayFrame(next.pane, next.replayIdx);
    }
  }
}

let livePollTimer = null;

function stopLivePolling() {
  if (livePollTimer) {
    clearInterval(livePollTimer);
    livePollTimer = null;
  }
}

function startLivePolling() {
  stopLivePolling();
  livePollTimer = setInterval(async () => {
    if (document.body.classList.contains('is-guest')) return;
    if (replayController?.isReplayActive()) return;
    const visiblePanes = getVisiblePanes();
    for (const pane of visiblePanes) {
      if (!pane || !pane.symbol || !pane.chart || !pane.mainSeries) continue;
      try {
        const data = await fetchChartData({
          symbol: pane.symbol,
          interval: pane.interval,
        });
        const candles = Array.isArray(data.candles) ? data.candles : [];
        if (candles.length === 0) continue;
        pane.meta.regularMarketPrice = data.regularMarketPrice || candles.at(-1).close;
        pane.meta.previousClose = data.previousClose || pane.meta.previousClose;

        pane.allRawCandles = candles;
        pane.fullRawCandles = filterCandlesByExtendedHours(
          candles,
          state.chartSettings?.sessions,
          pane.interval
        );
        pane.rawCandles = pane.fullRawCandles;

        computeTransformedDataForPane(pane);
        pane.hasCustomBarColors = false;
        pane.lastBarColors = null;
        pane.mainSeries.setData(buildSeriesDataForPane(pane, null));
        syncCandleStylePrimitiveForPane(pane);
        syncSessionOverlayPrimitiveForPane(pane);
        syncPaneLtpPriceLine(pane);

        if (pane.volumeSeries) {
          const appCfg = state.appearance || DEFAULT_APPEARANCE;
          const upCol = appCfg.upColor || '#0ea5e9';
          const downCol = appCfg.downColor || '#f97316';
          pane.volumeSeries.setData(
            pane.renderedBars.map((b) => ({
              time: b.time,
              value: b.volume || 0,
              color: b.close >= b.open ? hexToRgba(upCol, 0.25) : hexToRgba(downCol, 0.25),
            }))
          );
        }

        if (state.activeIndicators.length > 0) {
          await applyActiveIndicatorsForPane(pane);
        }
        pane.hoveredBar = null;
        if (pane.index === 0) refreshPrimaryLegend();
        else updatePaneBadge(pane);
        emitChart3DSnapshot(pane);
      } catch {
        // Ignore poll failures
      }
    }
  }, 10000);
}

async function loadPaneMarketData(pane) {
  if (pane.index === activePaneIndex) {
    ui.setError(null);
    ui.setLoading(true);
  }

  try {
    const data = await fetchChartData({
      symbol: pane.symbol,
      interval: pane.interval,
    });

    const candles = Array.isArray(data.candles) ? data.candles : [];
    pane.allRawCandles = candles;
    pane.fullRawCandles = filterCandlesByExtendedHours(
      candles,
      state.chartSettings?.sessions,
      pane.interval
    );
    pane.rawCandles = pane.fullRawCandles;
    state.mtfCandlesCache.set(`${pane.symbol}::${pane.interval}`, candles);
    pane.meta = {
      symbol: data.symbol || pane.symbol,
      name: getFriendlySymbolName(data.symbol || pane.symbol, data.name),
      exchange: data.exchange || '',
      currency: data.currency || '',
      gmtOffsetSeconds: Number(data.gmtOffsetSeconds ?? 0),
      regularMarketPrice: data.regularMarketPrice || 0,
      previousClose: data.previousClose || 0,
    };

    if (candles.length === 0) {
      throw new Error(`No historical price data available for ${pane.symbol}.`);
    }

    await renderPaneChartSeries(pane);
  } catch (err) {
    if (pane.index === activePaneIndex) {
      ui.setError(err?.message || 'Unable to load chart data.');
    }
  } finally {
    if (pane.index === activePaneIndex) {
      ui.setLoading(false);
    }
  }
}

// =========================================================================
// Wire Toolbar Events & Boot
// =========================================================================
function setupEventListeners() {
  document.getElementById('btn-symbol-search').addEventListener('click', () => {
    ui.openSearchModal();
  });

  document.getElementById('btn-indicators').addEventListener('click', () => {
    ui.openIndicatorsModal(state.activeIndicators);
  });

  document.getElementById('btn-replay')?.addEventListener('click', () => {
    replayController?.toggleReplayMode();
  });

  document.getElementById('btn-alerts')?.addEventListener('click', () => {
    ui.openSettingsModal(getActiveSettingsSnapshot(), 'alerts');
  });

  document.getElementById('btn-chart-settings')?.addEventListener('click', () => {
    ui.openSettingsModal(getActiveSettingsSnapshot());
  });

  document.getElementById('btn-legend-settings')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setActivePane(0);
    ui.openSettingsModal(getActiveSettingsSnapshot());
  });

  document.getElementById('legend-chart-info').addEventListener('click', () => {
    const pane = panes[0];
    if (pane.chartType === 'auto_chart') {
      setActivePane(0);
      ui.openSettingsModal(getActiveSettingsSnapshot(), 'auto_zoom');
    } else if (CONFIGURABLE_CHART_TYPES.has(pane.chartType)) {
      setActivePane(0);
      ui.openSettingsModal(getActiveSettingsSnapshot(), pane.chartType);
    }
  });

  document.getElementById('btn-fit-chart').addEventListener('click', () => {
    getActivePane()?.chart?.timeScale().fitContent();
  });

  const btnChartNavLive = document.getElementById('btn-chart-nav-live');
  btnChartNavLive?.addEventListener('pointerdown', (e) => e.stopPropagation());
  btnChartNavLive?.addEventListener('click', (e) => {
    e.stopPropagation();
    const pane = panes[0];
    if (!pane?.chart) return;
    pane._scrollingToLiveUntil = Date.now() + 1000;
    pane.chart.timeScale().scrollToRealTime();
    syncChartNavLiveHud(pane);
  });


  document.getElementById('btn-refresh').addEventListener('click', () => {
    state.mtfCandlesCache.clear();
    for (const p of getVisiblePanes()) {
      loadPaneMarketData(p);
    }
  });

  document.getElementById('btn-reset-devansh')?.addEventListener('click', () => {
    ui.openConfirmModal({
      title: 'Reset Devansh to Factory Defaults?',
      message:
        'This restores factory default theme (Dark), default chart & session settings (Session Vertical Line ON/Dashed, World Zones OFF, Pre/After-Market OFF), and clears all saved indicators, alerts, drawings, custom timeframes, cache, and local storage.',
      confirmLabel: 'Reset Everything',
      cancelLabel: 'Cancel',
      danger: true,
      async onConfirm() {
        if (livePollTimer) {
          clearInterval(livePollTimer);
          livePollTimer = null;
        }
        try {
          localStorage.clear();
          sessionStorage.clear();
        } catch {
          // Ignore storage errors
        }

        const cleanupTasks = [];
        try {
          if ('caches' in window) {
            cleanupTasks.push(
              caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n))))
            );
          }
        } catch {
          // Ignore cache errors
        }
        try {
          if ('serviceWorker' in navigator) {
            cleanupTasks.push(
              navigator.serviceWorker
                .getRegistrations()
                .then((regs) => Promise.all(regs.map((r) => r.unregister())))
            );
          }
        } catch {
          // Ignore SW errors
        }
        try {
          if (window.indexedDB && typeof window.indexedDB.databases === 'function') {
            cleanupTasks.push(
              window.indexedDB.databases().then((dbs) =>
                Promise.all(
                  (dbs || [])
                    .filter((d) => d && d.name)
                    .map(
                      (d) =>
                        new Promise((resolve) => {
                          const req = window.indexedDB.deleteDatabase(d.name);
                          req.onsuccess = () => resolve();
                          req.onerror = () => resolve();
                          req.onblocked = () => resolve();
                        })
                    )
                )
              )
            );
          }
        } catch {
          // Ignore IndexedDB errors
        }

        await Promise.race([
          Promise.allSettled(cleanupTasks),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);

        window.location.replace(window.location.pathname);
      },
    });
  });

  document.getElementById('btn-retry').addEventListener('click', () => {
    loadPaneMarketData(getActivePane());
  });

  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const currentMeta = getThemeMeta(state.theme);
    applyTheme(currentMeta.isDark ? 'light' : 'dark');
  });

  document.getElementById('btn-logout')?.addEventListener('click', () => {
    performLogout();
  });

  document.getElementById('btn-appearance')?.addEventListener('click', () => {
    ui.openSettingsModal(getActiveSettingsSnapshot(), 'themes');
  });

  document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
    toggleFullscreen();
  });

  document.getElementById('btn-exit-fullscreen')?.addEventListener('click', () => {
    const appShell = document.getElementById('app');
    appShell?.classList.remove('is-rotated');
    try {
      if (screen.orientation && typeof screen.orientation.unlock === 'function') {
        screen.orientation.unlock();
      }
    } catch {}
    setFullscreen(false);
    requestAnimationFrame(() => resizeAllVisibleCharts());
  });

  document.getElementById('btn-rotate-screen')?.addEventListener('click', () => {
    const appShell = document.getElementById('app');
    const isRotated = appShell.classList.toggle('is-rotated');
    try {
      if (screen.orientation) {
        if (isRotated && typeof screen.orientation.lock === 'function') {
          screen.orientation.lock('landscape').catch(() => {});
        } else if (!isRotated && typeof screen.orientation.unlock === 'function') {
          screen.orientation.unlock();
        }
      }
    } catch (err) {
      // ignore
    }
    requestAnimationFrame(() => resizeAllVisibleCharts());
    setTimeout(resizeAllVisibleCharts, 120);
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && state.isFullscreen) {
      document.getElementById('app')?.classList.remove('is-rotated');
      try {
        if (screen.orientation && typeof screen.orientation.unlock === 'function') {
          screen.orientation.unlock();
        }
      } catch {}
      setFullscreen(false);
      requestAnimationFrame(() => resizeAllVisibleCharts());
    }
  });

  document.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('is-guest')) return;
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === 'Escape' && state.isFullscreen) {
      setFullscreen(false);
    }
  });
}

function initDrawingTools() {
  const p0 = panes[0];
  drawingManager = createDrawingManager({
    container: p0.containerEl,
    toolbarShell: document.getElementById('drawing-toolbar-shell'),
    getChart: () => p0.chart,
    getSeries: () => p0.mainSeries,
    getBars: () => p0.renderedBars,
    getRealTimeMap: () => p0.realTimeMap,
    getBoxSize: () => p0.currentBoxSize,
    getThemeMeta: () => {
      const m = getThemeMeta(state.theme);
      return {
        ...m,
        upColor: state.appearance?.upColor || '#0ea5e9',
        downColor: state.appearance?.downColor || '#f97316',
      };
    },
    getContextKey: () => `${p0.symbol}::${p0.interval}::${p0.chartType}`,
  });
}

function initReplay() {
  replayController = createReplayController({
    replayBarEl: document.getElementById('replay-bar'),
    replayBtnEl: document.getElementById('btn-replay'),
    getActivePane,
    onApplyReplayIndex(pane, idx) {
      return updatePaneReplayFrame(pane, idx);
    },
    onFindNextBrickIndex(pane, idx, dir) {
      return findReplayBrickStepIndex(pane, idx, dir);
    },
    isUserInteracting() {
      return isReplayUserInteracting();
    },
    onRestoreLive(pane) {
      if (!pane) return;
      pane.rawCandles = pane.fullRawCandles;
      renderPaneChartSeries(pane);
    },
  });
}

function bootstrap() {
  for (let i = 0; i < 4; i++) {
    panes.push(createPaneState(i));
  }

  applyAppearance(state.appearance);
  ui.updateSymbolUI(panes[0].symbol);
  ui.updateTimeframeUI(panes[0].interval);
  ui.updateChartTypeUI(panes[0].chartType);
  ui.updateLayoutUI(state.layout);
  ui.updateFullscreenUI?.(false);

  initPaneChart(panes[0]);
  initDrawingTools();
  initReplay();
  setupEventListeners();
  loadPaneMarketData(panes[0]);
  startLivePolling();
  initPWA();
  initNotificationsManager();
}

let hasBootstrapped = false;

function handleAuthenticated() {
  if (!hasBootstrapped) {
    hasBootstrapped = true;
    bootstrap();
    requestAnimationFrame(() => resizeAllVisibleCharts());
    setTimeout(resizeAllVisibleCharts, 120);
    return;
  }

  applyAppearance(state.appearance);
  for (const pane of getVisiblePanes()) {
    if (pane?.chart) {
      loadPaneMarketData(pane);
    }
  }
  startLivePolling();
  requestAnimationFrame(() => resizeAllVisibleCharts());
  setTimeout(resizeAllVisibleCharts, 120);
}

function handleLoggedOut() {
  stopLivePolling();
  ui.closeAllOverlays?.();
  if (replayController?.isReplayActive?.()) {
    replayController.exitReplay?.();
  }
  const appShell = document.getElementById('app');
  appShell?.classList.remove('is-rotated');
  try {
    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
      screen.orientation.unlock();
    }
  } catch {
    // Ignore orientation unlock errors
  }
  if (state.isFullscreen || document.fullscreenElement) {
    setFullscreen(false);
  }
}

export function createTerminalApp() {
  return {
    id: 'terminal',
    onAuthenticated: () => handleAuthenticated(),
    onLoggedOut: () => handleLoggedOut(),
    getActivePane,
    getState: () => state,
  };
}
