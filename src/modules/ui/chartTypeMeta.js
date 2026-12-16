import { ICONS } from '../../core/icons.js';

export const CHART_TYPE_LABELS = {
  renko: 'Renko',
  auto_chart: 'Auto Chart',
  candlesticks: 'Candles',
  heikin_ashi: 'Heikin Ashi',
  hollow_candles: 'Hollow',
  smoothed_ha: 'Smoothed HA',
  smoothed_chart: 'Smoothing Chart',
  ohlc_bars: 'OHLC Bars',
  area_line: 'Area Glow',
  point_and_figure: 'P&F (X/O)',
  volume_candle: 'Vol Candle',
  volume_footprint: 'Footprint',
  exochart: 'Exochart',
  session_volume_profile: 'Session VP',
  tpo: 'TPO Profile',
  heatmap: 'Heatmap',
  dom_heatmap: 'DOM Heatmap',
  line_break: 'Line Break',
  kagi: 'Kagi',
};

export const CHART_TYPE_ICON_KEYS = {
  renko: 'renko',
  auto_chart: 'autoChart',
  candlesticks: 'candles',
  heikin_ashi: 'heikinAshi',
  hollow_candles: 'hollowCandles',
  smoothed_ha: 'smoothedHa',
  smoothed_chart: 'smoothedChart',
  ohlc_bars: 'ohlcBars',
  area_line: 'areaLine',
  point_and_figure: 'pointAndFigure',
  volume_candle: 'volumeCandle',
  volume_footprint: 'volumeFootprint',
  exochart: 'exochart',
  session_volume_profile: 'sessionVolProfile',
  tpo: 'tpoProfile',
  heatmap: 'heatmap',
  dom_heatmap: 'domHeatmap',
  line_break: 'lineBreak',
  kagi: 'kagiChart',
};

export function getChartTypeIcon(chartType) {
  const key = CHART_TYPE_ICON_KEYS[chartType] || 'renko';
  return ICONS[key] || ICONS.renko;
}
