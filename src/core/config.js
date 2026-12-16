/**
 * Core Application Storage Keys, Default Chart Settings & Chart-Type Guards
 */
import { DEFAULT_SESSION_SETTINGS } from '../modules/sessions/index.js';

export const STORAGE_THEME_KEY = 'chartview_theme';
export const STORAGE_CHART_SETTINGS_KEY = 'devansh_chart_settings_v1';

export const DEFAULT_CHART_SETTINGS = {
  point_and_figure: {
    boxMode: 'atr',
    atrLength: 5,
    fixedBoxSize: 50,
    pctValue: 0.25,
    autoPreset: 'intraday',
    autoBricksPerDay: 14,
    devendraDivisor: 12,
    reversalBoxes: 3,
  },
  line_break: {
    lineCount: 3,
    source: 'close',
  },
  kagi: {
    reversalMode: 'atr',
    atrLength: 14,
    pctValue: 1.0,
    fixedAmount: 50,
  },
  volume_candle: {
    lookback: 50,
    scaleMode: 'relative',
    minWidthRatio: 0.28,
    maxWidthRatio: 1.9,
  },
  volume_footprint: {
    rowsPerBar: 8,
    imbalanceRatio: 3.0,
    displayMode: 'bid_ask',
    colorTheme: 'bid_ask_classic',
    showPoc: true,
    showDelta: true,
  },
  exochart: {
    rowsPerBar: 10,
    imbalanceRatio: 3.0,
    valueAreaPct: 70,
    showPoc: true,
    showValueArea: true,
    showStatsTable: true,
    colorTheme: 'exochart_pro',
  },
  auto_zoom: {
    defaultsVer: 6,
    enabled: true,
    enableExochartZoomIn: true,
    enableFootprintZoomIn: true,
    enableSvpZoomOut: true,
    enableHeatmapZoomOut: true,
    enableRenkoZoomOut: true,
    exochartBarSpacing: 16,
    footprintBarSpacing: 16,
    svpBarSpacing: 16,
    heatmapBarSpacing: 20,
    renkoBarSpacing: 2,
    renkoBoxMode: 'dr_devendra',
    renkoDevendraDivisor: 12,
    renkoAtrLength: 5,
    renkoAutoPreset: 'intraday',
    renkoAutoBricksPerDay: 14,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
  },
  session_volume_profile: {
    rowCount: 24,
    valueAreaPct: 70,
    profileWidthPct: 44,
    sessionGrouping: 'auto',
    showPoc: true,
    showValueArea: true,
    splitUpDown: true,
  },
  tpo: {
    rowsCount: 22,
    periodMinutes: 30,
    valueAreaPct: 70,
    ibPeriods: 2,
    sessionGrouping: 'auto',
    showCandles: true,
    showLetters: true,
    showPoc: true,
  },
  heatmap: {
    priceBins: 36,
    persistence: 14,
    palette: 'thermal',
    threshold: 14,
    showCandles: true,
    showWalls: true,
    showColorScale: true,
  },
  dom_heatmap: {
    priceBins: 44,
    persistence: 16,
    palette: 'bookmap_pro',
    threshold: 10,
    domWidthPx: 148,
    showDomLadder: true,
    showTradeBubbles: true,
    showWalls: true,
    showCandles: true,
  },
  smoothed_chart: {
    maType: 'EMA',
    length: 10,
  },
  sessions: {
    ...DEFAULT_SESSION_SETTINGS,
  },
};

export const CONFIGURABLE_CHART_TYPES = new Set([
  'auto_chart',
  'renko',
  'point_and_figure',
  'line_break',
  'kagi',
  'volume_candle',
  'volume_footprint',
  'exochart',
  'session_volume_profile',
  'tpo',
  'heatmap',
  'dom_heatmap',
  'smoothed_chart',
]);

export function cloneDefaultChartSettings() {
  return JSON.parse(JSON.stringify(DEFAULT_CHART_SETTINGS));
}

export function loadSavedChartSettings() {
  const base = cloneDefaultChartSettings();
  try {
    const raw = localStorage.getItem(STORAGE_CHART_SETTINGS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      for (const k of Object.keys(base)) {
        if (parsed[k] && typeof parsed[k] === 'object') {
          base[k] = { ...base[k], ...parsed[k] };
        }
      }
      if (parsed.auto_zoom && Number(parsed.auto_zoom.defaultsVer || 0) < 3) {
        base.auto_zoom.footprintBarSpacing = 60;
        base.auto_zoom.svpBarSpacing = 20;
        base.auto_zoom.renkoBarSpacing = 2;
        if (!parsed.auto_zoom.renkoBoxMode) {
          base.auto_zoom.renkoBoxMode = 'dr_devendra';
        }
      }
      if (parsed.auto_zoom && Number(parsed.auto_zoom.defaultsVer || 0) < 4) {
        base.auto_zoom.defaultsVer = 4;
        base.auto_zoom.enableHeatmapZoomOut = true;
        base.auto_zoom.heatmapBarSpacing = 20;
      }
      if (parsed.auto_zoom && Number(parsed.auto_zoom.defaultsVer || 0) < 6) {
        base.auto_zoom.defaultsVer = 6;
        base.auto_zoom.exochartBarSpacing = 16;
        base.auto_zoom.footprintBarSpacing = 16;
        base.auto_zoom.svpBarSpacing = 16;
      }
      delete base.auto_zoom.enableOrderFlowHeatmap;
      delete base.auto_zoom.enableWebglAcceleration;
      delete base.auto_zoom.enableDrillDownInspector;
    }
  } catch {
    // Ignore storage errors
  }
  return base;
}

export function saveChartSettings(cfg) {
  try {
    localStorage.setItem(STORAGE_CHART_SETTINGS_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore quota errors
  }
}

export function isSpecialPrimitiveType(chartType) {
  return (
    chartType === 'auto_chart' ||
    chartType === 'point_and_figure' ||
    chartType === 'volume_candle' ||
    chartType === 'volume_footprint' ||
    chartType === 'exochart' ||
    chartType === 'session_volume_profile' ||
    chartType === 'tpo' ||
    chartType === 'heatmap' ||
    chartType === 'dom_heatmap' ||
    chartType === 'kagi'
  );
}

export function isNonLinearBoxType(chartType) {
  return (
    chartType === 'renko' ||
    chartType === 'point_and_figure' ||
    chartType === 'line_break' ||
    chartType === 'kagi'
  );
}

let nextIndicatorSeq = 1;
export function createIndicatorInstanceId(defId) {
  return `${defId}__${Date.now().toString(36)}_${nextIndicatorSeq++}`;
}
