import { ICONS } from '../../core/icons.js';

const STATIC_ICON_SLOTS = {
  'icon-search': 'search',
  'icon-symbol-chevron': 'chevronDown',
  'icon-tf-chevron': 'chevronDown',
  'icon-candles': 'renko',
  'icon-type-chevron': 'chevronDown',
  'icon-indicators': 'indicators',
  'icon-settings': 'settings',
  'icon-fit': 'fit',
  'icon-refresh': 'refresh',
  'icon-legend-chevron': 'chevronDown',
  'modal-search-icon': 'search',
  'indicators-search-icon': 'search',
  'icon-chart-nav-live': 'forward',
  'icon-rotate-screen': 'rotate',
  'icon-replay': 'replay',
  'icon-view-3d': 'cube3d',
  'icon-layout': 'layoutGrid',
  'icon-layout-chevron': 'chevronDown',
  'icon-alerts': 'bell',
  'icon-appearance': 'palette',
  'icon-fullscreen': 'fullscreen',
  'icon-exit-fullscreen': 'fullscreenExit',
  'icon-pwa-install': 'download',
  'icon-reset-devansh': 'resetDevansh',
  'icon-logout': 'logout',
  'icon-mobile-more': 'more',
  'mob-more-icon-replay': 'replay',
  'mob-more-icon-3d': 'cube3d',
  'mob-more-icon-layout': 'layoutGrid',
  'mob-more-icon-alerts': 'bell',
  'mob-more-icon-fit': 'fit',
  'mob-more-icon-refresh': 'refresh',
  'mob-more-icon-fullscreen': 'fullscreen',
  'mob-more-icon-theme': 'moon',
  'mob-more-icon-logout': 'logout',
  'mob-more-icon-reset': 'resetDevansh',
  'icon-legend-settings': 'settings',
  'icon-tf-clock': 'clock',
  'menu-icon-renko': 'renko',
  'menu-icon-auto-chart': 'autoChart',
  'menu-icon-candles': 'candles',
  'menu-icon-ha': 'heikinAshi',
  'menu-icon-hollow': 'hollowCandles',
  'menu-icon-smoothed-ha': 'smoothedHa',
  'menu-icon-smoothed-chart': 'smoothedChart',
  'menu-icon-ohlc': 'ohlcBars',
  'menu-icon-area': 'areaLine',
  'menu-icon-pnf': 'pointAndFigure',
  'menu-icon-vol-candle': 'volumeCandle',
  'menu-icon-footprint': 'volumeFootprint',
  'menu-icon-exochart': 'exochart',
  'menu-icon-svp': 'sessionVolProfile',
  'menu-icon-tpo': 'tpoProfile',
  'menu-icon-heatmap': 'heatmap',
  'menu-icon-dom-heatmap': 'domHeatmap',
  'menu-icon-line-break': 'lineBreak',
  'menu-icon-kagi': 'kagiChart',
};

export function populateStaticIcons() {
  for (const [id, iconKey] of Object.entries(STATIC_ICON_SLOTS)) {
    const el = document.getElementById(id);
    if (el && ICONS[iconKey]) {
      el.innerHTML = ICONS[iconKey];
    }
  }

  document.querySelectorAll('.close-icon-slot').forEach((slot) => {
    slot.innerHTML = ICONS.close;
  });
}
