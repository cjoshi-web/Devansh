/**
 * Main Application Entry Point
 *
 * Defaults:
 *   - Symbol: NIFTY 50 (^NSEI)
 *   - Timeframe: Daily (1d)
 *   - Chart Type: Renko (ATR 5)
 *   - Indicator: Renko Line (2-Brick Reversal)
 *   - Theme: Light (with Dark toggle)
 */

import { fetchChartData } from './api.js';
import { buildRenko, transformChartData } from './chartTypes.js';
import {
  CandleStylePrimitive,
  IndicatorManager,
  getIndicatorDefinition,
} from '../indicators/registry.js';
import { createUIController } from './ui.js';
import { getStepSeconds, isIntradayTimeframe } from './timeframes.js';
import { initPWA } from './pwa.js';
import {
  DEFAULT_APPEARANCE,
  getThemeMeta,
  hexToRgba,
  loadSavedAppearance,
  saveAppearance,
} from './appearance.js';
import { createDrawingManager } from './drawingTools.js';

const STORAGE_THEME_KEY = 'chartview_theme';
const initialAppearance = loadSavedAppearance();

const state = {
  symbol: '^NSEI',
  interval: '30m',
  chartType: 'renko', // 'renko' | 'candlesticks' | 'heikin_ashi' | 'hollow_candles' | 'smoothed_ha' | 'ohlc_bars' | 'area_line' | 'point_and_figure'
  theme: initialAppearance.theme || 'dark',
  appearance: initialAppearance,
  isFullscreen: false,
  renko: {
    boxMode: 'dr_devendra', // 'atr' | 'auto_vol' | 'dr_devendra' | 'fixed' | 'pct_ltp' | 'pct_compounding'
    atrLength: 5,
    fixedBoxSize: 50,
    pctValue: 0.25,
    autoPreset: 'intraday', // 'scalp' | 'intraday' | 'swing' | 'custom'
    autoBricksPerDay: 14,
    devendraDivisor: 12,
  },
  activeIndicators: [],
  rawCandles: [],
  mtfCandlesCache: new Map(), // key: `${symbol}::${tf}` -> candles[]
  meta: {
    symbol: '^NSEI',
    name: 'NIFTY 50',
    exchange: 'NSE',
    currency: 'INR',
    gmtOffsetSeconds: 19800,
    regularMarketPrice: 0,
    previousClose: 0,
  },
  renkoBars: [],
  renderedBars: [],
  realTimeMap: new Map(),
  isNonLinearTime: true,
  currentBoxSize: 0,
  currentAtrValue: 0,
  currentDailyVol: 0,
  currentDevendraAtr: 0,
};

let chart = null;
let mainSeries = null;
let volumeSeries = null;
let candleStylePrimitive = null;
let lastBarColors = null;
let hoveredBar = null;
let hasCustomBarColors = false;
let drawingManager = null;
const indicatorManager = new IndicatorManager();

function getLineStyleEnum(styleStr) {
  const ls = window.LightweightCharts?.LineStyle;
  if (!ls) return 0;
  if (styleStr === 'dotted') return ls.Dotted;
  if (styleStr === 'dashed') return ls.Dashed;
  return ls.Solid;
}

function buildChartOptionsFromAppearance() {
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
    ? 'rgba(226, 232, 240, 0.055)'
    : 'rgba(15, 23, 42, 0.055)';
  const wmSymbol = (state.meta?.symbol || state.symbol || 'DEVANSH').replace(/^\^/, '');
  const wmText = `${wmSymbol} · ${String(state.interval || '1d').toUpperCase()}`;

  return {
    layout: {
      background: { type: 'solid', color: themeMeta.bg },
      textColor: themeMeta.text,
      fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    },
    grid: {
      vertLines: { visible: showVert, color: themeMeta.grid, style: gridStyleVal },
      horzLines: { visible: showHorz, color: themeMeta.grid, style: gridStyleVal },
    },
    rightPriceScale: {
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
      fontSize: window.innerWidth < 768 ? 34 : 54,
      horzAlign: 'center',
      vertAlign: 'center',
      color: wmColor,
      text: wmText,
    },
  };
}

function formatRealTimestamp(unixSeconds, isIntraday, compact = false) {
  if (!Number.isFinite(unixSeconds)) return '';
  const date = new Date(unixSeconds * 1000);
  if (isIntraday) {
    if (compact) {
      return date.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
    return date.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: compact ? '2-digit' : 'numeric',
  });
}

function handleTimeframeChange(nextTf) {
  if (!nextTf || nextTf === state.interval) return;
  state.interval = nextTf;
  ui.updateTimeframeUI(nextTf);
  drawingManager?.syncContext();
  loadMarketData();
}

const ui = createUIController({
  onSelectSymbol(symbol) {
    if (symbol !== state.symbol) {
      state.mtfCandlesCache.clear();
    }
    state.symbol = symbol;
    drawingManager?.syncContext();
    loadMarketData();
  },
  onChangeTimeframe: handleTimeframeChange,
  onChangeChartType(nextType) {
    if (!nextType || state.chartType === nextType) return;
    state.chartType = nextType;
    ui.updateChartTypeUI(nextType);
    drawingManager?.syncContext();
    renderChartSeries();
  },
  async onToggleIndicator(id) {
    const idx = state.activeIndicators.findIndex((item) => item.id === id);
    if (idx >= 0) {
      state.activeIndicators.splice(idx, 1);
    } else {
      const def = getIndicatorDefinition(id);
      if (def) {
        state.activeIndicators.push({
          id,
          visible: true,
          params: { ...def.defaultParams },
        });
      }
    }
    await applyActiveIndicators();
    refreshLegend();
  },
  async onRemoveIndicator(id) {
    const idx = state.activeIndicators.findIndex((item) => item.id === id);
    if (idx < 0) return;
    state.activeIndicators.splice(idx, 1);
    await applyActiveIndicators();
    refreshLegend();
  },
  async onToggleIndicatorVisibility(id) {
    const item = state.activeIndicators.find((i) => i.id === id);
    if (!item) return;
    item.visible = !item.visible;
    await applyActiveIndicators();
    refreshLegend();
  },
  async onUpdateIndicatorParams(id, params) {
    const item = state.activeIndicators.find((i) => i.id === id);
    if (!item) return;
    item.params = { ...item.params, ...params };
    item.visible = true;
    await applyActiveIndicators();
    refreshLegend();
  },
  async onUpdateRenkoSettings(nextRenko) {
    state.renko = { ...state.renko, ...nextRenko };
    await ensureRenkoAuxCandlesIfNeeded();
    await renderChartSeries();
  },
  getActiveIndicators() {
    return state.activeIndicators;
  },
  getIndicatorResult(id) {
    return indicatorManager.getIndicatorResult(id);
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

function initChart() {
  const container = document.getElementById('chart-container');
  const themeOpts = buildChartOptionsFromAppearance();
  const isIntraday = isIntradayTimeframe(state.interval);

  chart = window.LightweightCharts.createChart(container, {
    width: container.clientWidth,
    height: container.clientHeight,
    ...themeOpts,
    rightPriceScale: {
      ...themeOpts.rightPriceScale,
      scaleMargins: { top: 0.14, bottom: 0.12 },
    },
    timeScale: {
      ...themeOpts.timeScale,
      timeVisible: isIntraday,
      secondsVisible: false,
      rightOffset: 6,
      tickMarkFormatter: (time) => {
        const realTime = state.realTimeMap.get(time) ?? time;
        return formatRealTimestamp(realTime, isIntraday, true);
      },
    },
    localization: {
      timeFormatter: (time) => {
        const realTime = state.realTimeMap.get(time) ?? time;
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

  chart.subscribeCrosshairMove((param) => {
    if (!param || !param.time || !mainSeries) {
      hoveredBar = null;
      refreshLegend();
      return;
    }
    const barData = param.seriesData.get(mainSeries);
    if (barData && barData.open != null) {
      hoveredBar = { ...barData, time: param.time };
    } else if (barData) {
      const matched = state.renderedBars.find((b) => b.time === param.time);
      hoveredBar = matched ? { ...matched } : null;
    } else {
      hoveredBar = null;
    }
    refreshLegend();
  });

  const resizeObserver = new ResizeObserver(() => {
    if (!chart) return;
    chart.applyOptions({
      width: container.clientWidth,
      height: container.clientHeight,
    });
  });
  resizeObserver.observe(container);
}

function getSeriesStyleOptions(isBoxChart) {
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const upCol = appCfg.upColor || '#06b6d4';
  const downCol = appCfg.downColor || '#ea580c';
  const isArea = state.chartType === 'area_line';
  const isBar = state.chartType === 'ohlc_bars';
  const isPnF = state.chartType === 'point_and_figure';
  const showPriceLine = !isBoxChart && Boolean(appCfg.showPriceLine);

  if (isArea) {
    return {
      lineColor: upCol,
      topColor: hexToRgba(upCol, 0.36),
      bottomColor: hexToRgba(upCol, 0.02),
      lineWidth: 2,
      priceLineVisible: showPriceLine,
      lastValueVisible: true,
    };
  }

  if (isBar) {
    return {
      upColor: upCol,
      downColor: downCol,
      thinBars: false,
      openVisible: true,
      priceLineVisible: showPriceLine,
      lastValueVisible: true,
    };
  }

  const isCustomCandleStyle = isPnF || (appCfg.candleStyle && appCfg.candleStyle !== 'classic');
  const showBorders = isBoxChart ? Boolean(appCfg.hollowUp) : Boolean(appCfg.showBorders);
  const showWicks = !isBoxChart && Boolean(appCfg.showWicks);

  if (isCustomCandleStyle) {
    return {
      upColor: 'rgba(0,0,0,0)',
      downColor: 'rgba(0,0,0,0)',
      borderVisible: false,
      borderUpColor: 'rgba(0,0,0,0)',
      borderDownColor: 'rgba(0,0,0,0)',
      wickVisible: false,
      wickUpColor: 'rgba(0,0,0,0)',
      wickDownColor: 'rgba(0,0,0,0)',
      priceLineVisible: showPriceLine,
      lastValueVisible: !isBoxChart,
    };
  }

  return {
    upColor: appCfg.hollowUp ? 'rgba(0,0,0,0)' : upCol,
    downColor: downCol,
    borderVisible: showBorders,
    borderUpColor: upCol,
    borderDownColor: downCol,
    wickVisible: showWicks,
    wickUpColor: upCol,
    wickDownColor: downCol,
    priceLineVisible: showPriceLine,
    lastValueVisible: !isBoxChart,
  };
}

function syncCandleStylePrimitive() {
  if (!mainSeries) return;
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const isRenko = state.chartType === 'renko';
  const isPnF = state.chartType === 'point_and_figure';
  const isNonCandleSeries = state.chartType === 'ohlc_bars' || state.chartType === 'area_line';

  if (candleStylePrimitive) {
    try {
      mainSeries.detachPrimitive(candleStylePrimitive);
    } catch {
      // Ignore
    }
    candleStylePrimitive = null;
  }

  const shouldAttach =
    isPnF || (!isNonCandleSeries && appCfg.candleStyle && appCfg.candleStyle !== 'classic');

  if (shouldAttach && state.renderedBars.length > 0) {
    candleStylePrimitive = new CandleStylePrimitive();
    candleStylePrimitive.setData(
      state.renderedBars,
      {
        candleStyle: appCfg.candleStyle || 'neon',
        isRenko,
        isPointAndFigure: isPnF,
        isHollowCandles: state.chartType === 'hollow_candles',
        upColor: appCfg.upColor || '#06b6d4',
        downColor: appCfg.downColor || '#ea580c',
        hollowUp: Boolean(appCfg.hollowUp),
        showWicks: Boolean(appCfg.showWicks),
        showBorders: Boolean(appCfg.showBorders),
      },
      lastBarColors
    );
    if (typeof mainSeries.attachPrimitive === 'function') {
      mainSeries.attachPrimitive(candleStylePrimitive);
    }
  }
}

function applyAppearance(partial = {}, { rerenderSeries = false } = {}) {
  const prevIndicatorStyle = state.appearance?.indicatorStyle;
  const next = { ...state.appearance, ...partial };
  state.appearance = next;
  state.theme = next.theme;
  saveAppearance(next);

  document.documentElement.setAttribute('data-theme', next.theme);
  document.documentElement.setAttribute('data-ui-style', next.uiStyle || 'liquid_glass');
  const themeMeta = getThemeMeta(next.theme);
  localStorage.setItem(STORAGE_THEME_KEY, themeMeta.isDark ? 'dark' : 'light');
  ui.updateThemeIcon(next.theme);

  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme) {
    metaTheme.setAttribute('content', themeMeta.bg);
  }

  // Apply legend style class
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
    legendEl.classList.add(`legend-${next.legendStyle || 'minimal'}`);
  }

  // Apply stage glow toggle
  const stageEl = document.querySelector('.chart-stage');
  if (stageEl) {
    stageEl.classList.toggle('no-bg-glow', !next.chartBgGlow);
  }

  if (chart) {
    chart.applyOptions(buildChartOptionsFromAppearance());
  }

  if (rerenderSeries && state.rawCandles.length > 0) {
    renderChartSeries();
    return;
  }

  if (mainSeries) {
    const isBoxChart = state.chartType === 'renko' || state.chartType === 'point_and_figure';
    mainSeries.applyOptions(getSeriesStyleOptions(isBoxChart));
    if (state.chartType === 'hollow_candles' && next.candleStyle === 'classic') {
      applyBarColorsToMainSeries(lastBarColors, true);
    } else {
      syncCandleStylePrimitive();
    }
    if (chart) chart.applyOptions({});
  }

  if (prevIndicatorStyle !== next.indicatorStyle && state.renderedBars.length > 0) {
    applyActiveIndicators();
  }

  if (volumeSeries) {
    volumeSeries.applyOptions({ visible: Boolean(next.showVolume) });
  }
  drawingManager?.refresh();
}

function applyTheme(theme) {
  applyAppearance({ theme });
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

  // Ensure chart resizes immediately
  requestAnimationFrame(() => {
    const container = document.getElementById('chart-container');
    if (chart && container) {
      chart.applyOptions({
        width: container.clientWidth,
        height: container.clientHeight,
      });
    }
  });
}

function toggleFullscreen() {
  setFullscreen(!state.isFullscreen);
}

function refreshLegend() {
  const displayBar = hoveredBar || state.renderedBars.at(-1) || null;
  const chartRenko = {
    boxMode: state.renko.boxMode,
    atrLength: state.renko.atrLength,
    pctValue: state.renko.pctValue,
    autoPreset: state.renko.autoPreset,
    autoBricksPerDay: state.renko.autoBricksPerDay,
    devendraDivisor: state.renko.devendraDivisor,
    atrValue: state.currentAtrValue,
    dailyVol: state.currentDailyVol,
    devendraAtr6h: state.currentDevendraAtr,
    boxSize: state.currentBoxSize,
  };
  const showBoxInfo = state.chartType === 'renko' || state.chartType === 'point_and_figure';
  ui.updateLegend({
    meta: state.meta,
    interval: state.interval,
    chartType: state.chartType,
    renkoInfo: showBoxInfo ? chartRenko : null,
    chartRenko,
    bar: displayBar,
    activeIndicators: state.activeIndicators,
    indicatorManager,
  });
}

function getCachedDailyCandles() {
  if (state.interval === '1d') return state.rawCandles;
  return state.mtfCandlesCache.get(`${state.symbol}::1d`) || null;
}

function getCachedSixHourCandles() {
  if (state.interval === '6h') return state.rawCandles;
  return state.mtfCandlesCache.get(`${state.symbol}::6h`) || null;
}

async function ensureRenkoAuxCandlesIfNeeded() {
  const fetchPromises = [];

  const mainNeedsDaily = state.renko.boxMode === 'auto_vol';
  const indNeedsDaily = state.activeIndicators.some(
    (ind) =>
      ind.visible &&
      (ind.params?.renkoBoxMode === 'auto_vol' ||
        ((!ind.params?.renkoBoxMode || ind.params?.renkoBoxMode === 'chart') && mainNeedsDaily))
  );
  if ((mainNeedsDaily || indNeedsDaily) && state.interval !== '1d') {
    const cacheKey = `${state.symbol}::1d`;
    if (!state.mtfCandlesCache.has(cacheKey)) {
      fetchPromises.push(
        fetchChartData({ symbol: state.symbol, interval: '1d' })
          .then((res) => {
            state.mtfCandlesCache.set(cacheKey, Array.isArray(res.candles) ? res.candles : []);
          })
          .catch(() => {})
      );
    }
  }

  const mainNeeds6h = state.renko.boxMode === 'dr_devendra';
  const indNeeds6h = state.activeIndicators.some(
    (ind) =>
      ind.visible &&
      (ind.params?.renkoBoxMode === 'dr_devendra' ||
        ((!ind.params?.renkoBoxMode || ind.params?.renkoBoxMode === 'chart') && mainNeeds6h))
  );
  if ((mainNeeds6h || indNeeds6h) && state.interval !== '6h') {
    const cacheKey = `${state.symbol}::6h`;
    if (!state.mtfCandlesCache.has(cacheKey)) {
      fetchPromises.push(
        fetchChartData({ symbol: state.symbol, interval: '6h' })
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

async function ensureMtfCandlesLoaded() {
  const neededTfs = new Set();
  if (state.renko.boxMode === 'auto_vol' && state.interval !== '1d') {
    neededTfs.add('1d');
  }
  if (state.renko.boxMode === 'dr_devendra' && state.interval !== '6h') {
    neededTfs.add('6h');
  }

  for (const ind of state.activeIndicators) {
    if (!ind.visible) continue;
    const def = getIndicatorDefinition(ind.id);
    if (typeof def?.getRequiredTimeframes === 'function') {
      for (const reqTf of def.getRequiredTimeframes(ind.params, state.interval)) {
        if (reqTf && reqTf !== 'chart' && reqTf !== state.interval) {
          neededTfs.add(reqTf);
        }
      }
    }
    const tf = ind.params?.timeframe;
    if (tf && tf !== 'chart' && tf !== state.interval) {
      neededTfs.add(tf);
    }
    const usesAutoVol =
      ind.params?.renkoBoxMode === 'auto_vol' ||
      ((!ind.params?.renkoBoxMode || ind.params?.renkoBoxMode === 'chart') &&
        state.renko.boxMode === 'auto_vol');
    if (usesAutoVol && state.interval !== '1d') {
      neededTfs.add('1d');
    }
    const usesDevendra =
      ind.params?.renkoBoxMode === 'dr_devendra' ||
      ((!ind.params?.renkoBoxMode || ind.params?.renkoBoxMode === 'chart') &&
        state.renko.boxMode === 'dr_devendra');
    if (usesDevendra && state.interval !== '6h') {
      neededTfs.add('6h');
    }
  }

  const uncached = [...neededTfs].filter(
    (tf) => !state.mtfCandlesCache.has(`${state.symbol}::${tf}`)
  );

  await Promise.all(
    uncached.map(async (tf) => {
      const cacheKey = `${state.symbol}::${tf}`;
      try {
        const res = await fetchChartData({ symbol: state.symbol, interval: tf });
        const mtfCandles = Array.isArray(res.candles) ? res.candles : [];
        state.mtfCandlesCache.set(cacheKey, mtfCandles);
      } catch {
        // Leave uncached so a retry can re-fetch
      }
    })
  );
}

function buildSeriesData(barColors) {
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const upCol = appCfg.upColor || '#059669';
  const downCol = appCfg.downColor || '#e11d48';
  const isArea = state.chartType === 'area_line';
  const isBar = state.chartType === 'ohlc_bars';
  const isHollow = state.chartType === 'hollow_candles';
  const hasColors = barColors instanceof Map && barColors.size > 0;

  if (isArea) {
    return state.renderedBars.map((b) => ({
      time: b.time,
      value: b.close,
    }));
  }

  return state.renderedBars.map((b) => {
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

function applyBarColorsToMainSeries(barColors, forceReset = false) {
  if (!mainSeries || state.renderedBars.length === 0) return;
  const hasColors = barColors instanceof Map && barColors.size > 0;
  lastBarColors = hasColors ? barColors : null;

  const isNonCandleSeries = state.chartType === 'ohlc_bars' || state.chartType === 'area_line';
  const isCustomCandleStyle =
    state.chartType === 'point_and_figure' ||
    (!isNonCandleSeries && state.appearance?.candleStyle && state.appearance.candleStyle !== 'classic');

  if (isCustomCandleStyle) {
    syncCandleStylePrimitive();
    if (chart) chart.applyOptions({});
    return;
  }

  if (state.chartType === 'area_line') return;
  if (!hasColors && !hasCustomBarColors && !forceReset) return;
  hasCustomBarColors = hasColors;

  mainSeries.setData(buildSeriesData(barColors));
}

async function applyActiveIndicators() {
  await ensureMtfCandlesLoaded();

  const { barColors, dashboardData, matrixData } = indicatorManager.applyIndicators({
    chart,
    mainSeries,
    chartType: state.chartType,
    interval: state.interval,
    gmtOffsetSeconds: state.meta.gmtOffsetSeconds,
    rawCandles: state.rawCandles,
    bars: state.renderedBars,
    renkoBars: state.renkoBars,
    indicatorStyle: state.appearance?.indicatorStyle || 'glossy_gradient',
    getCandlesForTimeframe: (tf) => {
      const resolvedTf = !tf || tf === 'chart' ? state.interval : tf;
      if (resolvedTf === state.interval) return state.rawCandles;
      return state.mtfCandlesCache.get(`${state.symbol}::${resolvedTf}`) || [];
    },
    buildRenkoForIndicator: (tf, renkoOpts) => {
      const resolvedTf = !tf || tf === 'chart' ? state.interval : tf;
      const sourceCandles =
        resolvedTf === state.interval
          ? state.rawCandles
          : state.mtfCandlesCache.get(`${state.symbol}::${resolvedTf}`) || [];

      const effectiveOpts =
        !renkoOpts || renkoOpts.boxMode === 'chart'
          ? { ...state.renko }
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

      if (
        resolvedTf === state.interval &&
        effectiveOpts.boxMode === state.renko.boxMode &&
        sameSizing
      ) {
        return {
          bars: state.renkoBars,
          boxMode: state.renko.boxMode,
          boxSize: state.currentBoxSize,
          atrValue: state.currentAtrValue,
          dailyVol: state.currentDailyVol,
          devendraAtr6h: state.currentDevendraAtr,
          devendraDivisor: state.renko.devendraDivisor,
          atrLength: state.renko.atrLength,
          pctValue: state.renko.pctValue,
          autoPreset: state.renko.autoPreset,
          autoBricksPerDay: state.renko.autoBricksPerDay,
        };
      }

      return buildRenko(sourceCandles, {
        ...effectiveOpts,
        dailyCandles: getCachedDailyCandles(),
        sixHourCandles: getCachedSixHourCandles(),
        gmtOffsetSeconds: state.meta.gmtOffsetSeconds,
        stepSeconds: getStepSeconds(resolvedTf),
      });
    },
    activeIndicators: state.activeIndicators,
  });

  applyBarColorsToMainSeries(barColors);
  ui.updateDashboard(dashboardData);
  ui.updateRenkoMatrix(matrixData);
}

async function renderChartSeries() {
  if (!chart) return;

  indicatorManager.clearSeries(chart);

  if (mainSeries) {
    if (candleStylePrimitive) {
      try {
        mainSeries.detachPrimitive(candleStylePrimitive);
      } catch {
        // Ignore
      }
      candleStylePrimitive = null;
    }
    chart.removeSeries(mainSeries);
    mainSeries = null;
  }
  if (volumeSeries) {
    chart.removeSeries(volumeSeries);
    volumeSeries = null;
  }

  await ensureRenkoAuxCandlesIfNeeded();

  const renkoBuildOpts = {
    ...state.renko,
    dailyCandles: getCachedDailyCandles(),
    sixHourCandles: getCachedSixHourCandles(),
    gmtOffsetSeconds: state.meta.gmtOffsetSeconds,
    stepSeconds: getStepSeconds(state.interval),
  };

  // Always compute Renko base from raw candles so Renko indicators stay Renko-based on all chart types
  const renkoResult = buildRenko(state.rawCandles, renkoBuildOpts);
  state.renkoBars = renkoResult.bars;
  state.currentBoxSize = renkoResult.boxSize;
  state.currentAtrValue = renkoResult.atrValue;
  state.currentDailyVol = renkoResult.dailyVol || 0;
  state.currentDevendraAtr = renkoResult.devendraAtr6h || 0;

  const transformed =
    state.chartType === 'renko'
      ? renkoResult
      : transformChartData(state.rawCandles, state.chartType, renkoBuildOpts);

  state.renderedBars = transformed.bars;
  state.realTimeMap = transformed.realTimeMap;
  state.isNonLinearTime = transformed.isNonLinearTime;
  if (state.chartType === 'point_and_figure' && transformed.boxSize > 0) {
    state.currentBoxSize = transformed.boxSize;
  }

  const isIntraday = isIntradayTimeframe(state.interval);
  chart.applyOptions({
    timeScale: {
      timeVisible: isIntraday,
      tickMarkFormatter: (time) => {
        const realTime = state.realTimeMap.get(time) ?? time;
        return formatRealTimestamp(realTime, isIntraday, true);
      },
    },
    localization: {
      timeFormatter: (time) => {
        const realTime = state.realTimeMap.get(time) ?? time;
        return formatRealTimestamp(realTime, isIntraday, false);
      },
    },
  });

  const isRenko = state.chartType === 'renko';
  const isBoxChart = isRenko || state.chartType === 'point_and_figure';
  const isArea = state.chartType === 'area_line';
  const isBar = state.chartType === 'ohlc_bars';
  const appCfg = state.appearance || DEFAULT_APPEARANCE;
  const upCol = appCfg.upColor || '#06b6d4';
  const downCol = appCfg.downColor || '#ea580c';

  if (isArea) {
    mainSeries = chart.addAreaSeries(getSeriesStyleOptions(isBoxChart));
  } else if (isBar) {
    mainSeries = chart.addBarSeries(getSeriesStyleOptions(isBoxChart));
  } else {
    mainSeries = chart.addCandlestickSeries(getSeriesStyleOptions(isBoxChart));
  }

  hasCustomBarColors = false;
  lastBarColors = null;
  mainSeries.setData(buildSeriesData(null));
  syncCandleStylePrimitive();
  drawingManager?.attachPrimitive();

  // On Renko & Point and Figure, show a clean live price line at the actual latest market close
  if (isBoxChart && appCfg.showPriceLine && state.rawCandles.length > 0) {
    const liveClose = state.meta.regularMarketPrice || state.rawCandles.at(-1).close;
    const prevClose = state.meta.previousClose || liveClose;
    mainSeries.createPriceLine({
      price: liveClose,
      color: liveClose >= prevClose ? upCol : downCol,
      lineWidth: 1,
      lineStyle: window.LightweightCharts.LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });
  }

  // Add subtle bottom Volume bars on Candlesticks & Heikin Ashi when volume exists
  if (!isBoxChart && appCfg.showVolume) {
    const hasVolume = state.renderedBars.some((b) => b.volume > 0);
    if (hasVolume) {
      volumeSeries = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.84, bottom: 0 },
      });
      volumeSeries.setData(
        state.renderedBars.map((b) => ({
          time: b.time,
          value: b.volume || 0,
          color: b.close >= b.open ? hexToRgba(upCol, 0.25) : hexToRgba(downCol, 0.25),
        }))
      );
    }
  }

  // Refresh chart watermark text for current symbol/interval
  if (chart) {
    chart.applyOptions(buildChartOptionsFromAppearance());
  }

  await applyActiveIndicators();
  hoveredBar = null;
  refreshLegend();

  if (state.renderedBars.length > 0) {
    const isMobile = window.innerWidth < 768;
    const visibleBarsCount = Math.min(
      state.renderedBars.length,
      isBoxChart ? (isMobile ? 42 : 70) : (isMobile ? 60 : 100)
    );
    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, state.renderedBars.length - visibleBarsCount),
      to: state.renderedBars.length + 3,
    });
  }
}

async function loadMarketData() {
  ui.setError(null);
  ui.setLoading(true);

  try {
    const data = await fetchChartData({
      symbol: state.symbol,
      interval: state.interval,
    });

    state.rawCandles = Array.isArray(data.candles) ? data.candles : [];
    state.mtfCandlesCache.set(`${state.symbol}::${state.interval}`, state.rawCandles);
    state.meta = {
      symbol: data.symbol || state.symbol,
      name: data.name || state.symbol,
      exchange: data.exchange || '',
      currency: data.currency || '',
      gmtOffsetSeconds: Number(data.gmtOffsetSeconds ?? 0),
      regularMarketPrice: data.regularMarketPrice || 0,
      previousClose: data.previousClose || 0,
    };

    if (state.rawCandles.length === 0) {
      throw new Error(`No historical price data available for ${state.symbol}.`);
    }

    await renderChartSeries();
  } catch (err) {
    ui.setError(err?.message || 'Unable to load chart data.');
  } finally {
    ui.setLoading(false);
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

  document.getElementById('btn-chart-settings').addEventListener('click', () => {
    ui.openSettingsModal(state);
  });

  document.getElementById('legend-chart-info').addEventListener('click', () => {
    if (state.chartType === 'renko' || state.chartType === 'point_and_figure') {
      ui.openSettingsModal(state);
    }
  });

  document.getElementById('btn-fit-chart').addEventListener('click', () => {
    if (chart) chart.timeScale().fitContent();
  });

  document.getElementById('btn-refresh').addEventListener('click', () => {
    state.mtfCandlesCache.clear();
    loadMarketData();
  });

  document.getElementById('btn-retry').addEventListener('click', () => {
    loadMarketData();
  });

  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const currentMeta = getThemeMeta(state.theme);
    applyTheme(currentMeta.isDark ? 'light' : 'dark');
  });

  document.getElementById('btn-appearance')?.addEventListener('click', () => {
    ui.openAppearanceModal?.();
  });

  document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
    toggleFullscreen();
  });

  document.getElementById('btn-exit-fullscreen')?.addEventListener('click', () => {
    setFullscreen(false);
  });

  // Sync browser native fullscreen exit (e.g., Esc key)
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && state.isFullscreen) {
      setFullscreen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === 'Escape' && state.isFullscreen) {
      setFullscreen(false);
    }
  });

  // Mobile thumb-zone bottom dock actions (tf & type popovers wired in ui.js)
  document.getElementById('mob-btn-search')?.addEventListener('click', () => {
    ui.openSearchModal();
  });
  document.getElementById('mob-btn-indicators')?.addEventListener('click', () => {
    ui.openIndicatorsModal(state.activeIndicators);
  });
  document.getElementById('mob-btn-settings')?.addEventListener('click', () => {
    ui.openSettingsModal(state);
  });
  document.getElementById('mob-btn-appearance')?.addEventListener('click', () => {
    ui.openAppearanceModal?.();
  });
}

function initDrawingTools() {
  drawingManager = createDrawingManager({
    container: document.getElementById('chart-container'),
    toolbarShell: document.getElementById('drawing-toolbar-shell'),
    getChart: () => chart,
    getSeries: () => mainSeries,
    getBars: () => state.renderedBars,
    getRealTimeMap: () => state.realTimeMap,
    getBoxSize: () => state.currentBoxSize,
    getThemeMeta: () => {
      const m = getThemeMeta(state.theme);
      return {
        ...m,
        upColor: state.appearance?.upColor || '#06b6d4',
        downColor: state.appearance?.downColor || '#ea580c',
      };
    },
    getContextKey: () => `${state.symbol}::${state.interval}::${state.chartType}`,
  });
}

function bootstrap() {
  applyAppearance(state.appearance);
  ui.updateTimeframeUI(state.interval);
  ui.updateChartTypeUI(state.chartType);
  ui.updateFullscreenUI?.(false);
  initChart();
  initDrawingTools();
  setupEventListeners();
  loadMarketData();
  initPWA();
}

bootstrap();
