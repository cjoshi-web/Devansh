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
import { IndicatorManager, getIndicatorDefinition } from '../indicators/registry.js';
import { createUIController } from './ui.js';
import { getStepSeconds, isIntradayTimeframe } from './timeframes.js';
import { initPWA } from './pwa.js';

const STORAGE_THEME_KEY = 'chartview_theme';

const state = {
  symbol: '^NSEI',
  interval: '1d',
  chartType: 'renko', // 'renko' | 'candlesticks' | 'heikin_ashi'
  theme: localStorage.getItem(STORAGE_THEME_KEY) === 'dark' ? 'dark' : 'light',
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
let hoveredBar = null;
let hasCustomBarColors = false;
const indicatorManager = new IndicatorManager();

const CHART_THEMES = {
  light: {
    layout: {
      background: { type: 'solid', color: '#f6f8fc' },
      textColor: '#0f172a',
      fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    },
    grid: {
      vertLines: { color: '#e8edf5' },
      horzLines: { color: '#e8edf5' },
    },
    rightPriceScale: {
      borderColor: 'rgba(15, 23, 42, 0.1)',
    },
    timeScale: {
      borderColor: 'rgba(15, 23, 42, 0.1)',
    },
    crosshair: {
      vertLine: { color: '#94a3b8', labelBackgroundColor: '#0f172a' },
      horzLine: { color: '#94a3b8', labelBackgroundColor: '#0f172a' },
    },
  },
  dark: {
    layout: {
      background: { type: 'solid', color: '#080c14' },
      textColor: '#e2e8f0',
      fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    },
    grid: {
      vertLines: { color: '#111827' },
      horzLines: { color: '#111827' },
    },
    rightPriceScale: {
      borderColor: 'rgba(148, 163, 184, 0.14)',
    },
    timeScale: {
      borderColor: 'rgba(148, 163, 184, 0.14)',
    },
    crosshair: {
      vertLine: { color: '#64748b', labelBackgroundColor: '#1e293b' },
      horzLine: { color: '#64748b', labelBackgroundColor: '#1e293b' },
    },
  },
};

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
  loadMarketData();
}

const ui = createUIController({
  onSelectSymbol(symbol) {
    if (symbol !== state.symbol) {
      state.mtfCandlesCache.clear();
    }
    state.symbol = symbol;
    loadMarketData();
  },
  onChangeTimeframe: handleTimeframeChange,
  onChangeChartType(nextType) {
    if (!nextType || state.chartType === nextType) return;
    state.chartType = nextType;
    ui.updateChartTypeUI(nextType);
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
});

function initChart() {
  const container = document.getElementById('chart-container');
  const themeOpts = CHART_THEMES[state.theme];
  const isIntraday = isIntradayTimeframe(state.interval);

  chart = window.LightweightCharts.createChart(container, {
    width: container.clientWidth,
    height: container.clientHeight,
    ...themeOpts,
    crosshair: {
      mode: window.LightweightCharts.CrosshairMode.Normal,
      ...themeOpts.crosshair,
    },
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
    hoveredBar = barData ? { ...barData, time: param.time } : null;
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

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_THEME_KEY, theme);
  ui.updateThemeIcon(theme);

  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#080c14' : '#f6f8fc');
  }

  if (chart) {
    const opts = CHART_THEMES[theme];
    chart.applyOptions({
      ...opts,
      crosshair: {
        mode: window.LightweightCharts.CrosshairMode.Normal,
        ...opts.crosshair,
      },
    });
  }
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
  ui.updateLegend({
    meta: state.meta,
    interval: state.interval,
    chartType: state.chartType,
    renkoInfo: state.chartType === 'renko' ? chartRenko : null,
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

function applyBarColorsToMainSeries(barColors) {
  if (!mainSeries || state.renderedBars.length === 0) return;
  const hasColors = barColors instanceof Map && barColors.size > 0;
  if (!hasColors && !hasCustomBarColors) return;
  hasCustomBarColors = hasColors;

  mainSeries.setData(
    state.renderedBars.map((b) => {
      const base = {
        time: b.time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      };
      if (hasColors) {
        const c = barColors.get(b.time);
        if (c) {
          base.color = c;
          base.borderColor = c;
          base.wickColor = c;
        }
      }
      return base;
    })
  );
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
    chart.removeSeries(mainSeries);
    mainSeries = null;
  }
  if (volumeSeries) {
    chart.removeSeries(volumeSeries);
    volumeSeries = null;
  }

  await ensureRenkoAuxCandlesIfNeeded();

  // Always compute Renko base from raw candles so Renko indicators stay Renko-based on all chart types
  const renkoResult = buildRenko(state.rawCandles, {
    ...state.renko,
    dailyCandles: getCachedDailyCandles(),
    sixHourCandles: getCachedSixHourCandles(),
    gmtOffsetSeconds: state.meta.gmtOffsetSeconds,
    stepSeconds: getStepSeconds(state.interval),
  });
  state.renkoBars = renkoResult.bars;
  state.currentBoxSize = renkoResult.boxSize;
  state.currentAtrValue = renkoResult.atrValue;
  state.currentDailyVol = renkoResult.dailyVol || 0;
  state.currentDevendraAtr = renkoResult.devendraAtr6h || 0;

  const transformed =
    state.chartType === 'renko'
      ? renkoResult
      : transformChartData(state.rawCandles, state.chartType, state.renko);

  state.renderedBars = transformed.bars;
  state.realTimeMap = transformed.realTimeMap;
  state.isNonLinearTime = transformed.isNonLinearTime;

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
  mainSeries = chart.addCandlestickSeries({
    upColor: '#059669',
    downColor: '#e11d48',
    borderVisible: !isRenko,
    borderUpColor: '#059669',
    borderDownColor: '#e11d48',
    wickVisible: !isRenko,
    wickUpColor: '#059669',
    wickDownColor: '#e11d48',
    priceLineVisible: !isRenko,
    lastValueVisible: !isRenko,
  });

  hasCustomBarColors = false;
  mainSeries.setData(
    state.renderedBars.map((b) => ({
      time: b.time,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
    }))
  );

  // On Renko, show a clean live price line at the actual latest market close
  if (isRenko && state.rawCandles.length > 0) {
    const liveClose = state.meta.regularMarketPrice || state.rawCandles.at(-1).close;
    const prevClose = state.meta.previousClose || liveClose;
    mainSeries.createPriceLine({
      price: liveClose,
      color: liveClose >= prevClose ? '#059669' : '#e11d48',
      lineWidth: 1,
      lineStyle: window.LightweightCharts.LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });
  }

  // Add subtle bottom Volume bars on Candlesticks & Heikin Ashi when volume exists
  if (!isRenko) {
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
          color: b.close >= b.open ? 'rgba(5, 150, 105, 0.25)' : 'rgba(225, 29, 72, 0.25)',
        }))
      );
    }
  }

  await applyActiveIndicators();
  hoveredBar = null;
  refreshLegend();

  if (state.renderedBars.length > 0) {
    const isMobile = window.innerWidth < 768;
    const visibleBarsCount = Math.min(
      state.renderedBars.length,
      isRenko ? (isMobile ? 42 : 70) : (isMobile ? 60 : 100)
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

  document.querySelectorAll('.tf-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTf = btn.getAttribute('data-tf');
      handleTimeframeChange(nextTf);
    });
  });

  document.getElementById('btn-indicators').addEventListener('click', () => {
    ui.openIndicatorsModal(state.activeIndicators);
  });

  document.getElementById('btn-chart-settings').addEventListener('click', () => {
    ui.openSettingsModal(state);
  });

  document.getElementById('legend-chart-info').addEventListener('click', () => {
    if (state.chartType === 'renko') {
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
    applyTheme(state.theme === 'light' ? 'dark' : 'light');
  });

  // Slim desktop app rail quick actions
  document.querySelectorAll('.rail-btn[data-quick-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-quick-type');
      if (!nextType || state.chartType === nextType) return;
      state.chartType = nextType;
      ui.updateChartTypeUI(nextType);
      renderChartSeries();
    });
  });

  document.querySelectorAll('.rail-btn[data-rail-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-rail-action');
      if (action === 'search') ui.openSearchModal();
      else if (action === 'indicators') ui.openIndicatorsModal(state.activeIndicators);
      else if (action === 'settings') ui.openSettingsModal(state);
      else if (action === 'fit' && chart) chart.timeScale().fitContent();
    });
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
}

function bootstrap() {
  applyTheme(state.theme);
  ui.updateTimeframeUI(state.interval);
  ui.updateChartTypeUI(state.chartType);
  initChart();
  setupEventListeners();
  loadMarketData();
  initPWA();
}

bootstrap();
