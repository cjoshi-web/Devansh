/**
 * Modern Inline SVG Icon System (Zero external CDN dependencies)
 * Supports 15 live Icon Packs via [data-icon-pack] & shared SVG gradient defs.
 */

const SVG_BASE =
  'class="devansh-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export function ensureIconGradientDefs() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('devansh-icon-defs')) return;

  const svgNS = 'http://www.w3.org/2000/svg';
  const defsSvg = document.createElementNS(svgNS, 'svg');
  defsSvg.setAttribute('id', 'devansh-icon-defs');
  defsSvg.setAttribute('aria-hidden', 'true');
  defsSvg.setAttribute('width', '0');
  defsSvg.setAttribute('height', '0');
  defsSvg.style.position = 'absolute';
  defsSvg.style.width = '0';
  defsSvg.style.height = '0';
  defsSvg.style.overflow = 'hidden';
  defsSvg.style.pointerEvents = 'none';

  defsSvg.innerHTML = `
    <defs>
      <linearGradient id="ico-grad-prism" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22">
        <stop offset="0%" stop-color="#38bdf8" />
        <stop offset="52%" stop-color="#a855f7" />
        <stop offset="100%" stop-color="#10b981" />
      </linearGradient>
      <linearGradient id="ico-grad-gold" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22">
        <stop offset="0%" stop-color="#fef08a" />
        <stop offset="48%" stop-color="#eab308" />
        <stop offset="100%" stop-color="#d97706" />
      </linearGradient>
      <linearGradient id="ico-grad-aurora" gradientUnits="userSpaceOnUse" x1="2" y1="22" x2="22" y2="2">
        <stop offset="0%" stop-color="#2dd4bf" />
        <stop offset="55%" stop-color="#38bdf8" />
        <stop offset="100%" stop-color="#818cf8" />
      </linearGradient>
      <linearGradient id="ico-grad-cyber" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22">
        <stop offset="0%" stop-color="#00f5d4" />
        <stop offset="55%" stop-color="#c084fc" />
        <stop offset="100%" stop-color="#f43f5e" />
      </linearGradient>
    </defs>
  `;

  document.body?.prepend(defsSvg);
}

export const ICONS = {
  // Search: Sleek optical magnifier with subtle glass highlight
  search: `<svg width="16" height="16" ${SVG_BASE}><circle class="ico-duo" cx="10.5" cy="10.5" r="7" fill="currentColor" fill-opacity="0.1" stroke="none"/><circle cx="10.5" cy="10.5" r="7"/><path d="M8 8.2a3.5 3.5 0 0 1 2.5-1" opacity="0.55"/><path d="m15.7 15.7 4.8 4.8"/></svg>`,

  // Candlesticks: Balanced modern bull/bear candles
  candles: `<svg width="16" height="16" ${SVG_BASE}><path d="M7.5 3.5v4"/><rect class="ico-duo" x="5.2" y="7.5" width="4.6" height="8" rx="1.2" fill="currentColor" fill-opacity="0.18"/><path d="M7.5 15.5v5"/><path d="M16.5 4.5v3.5"/><rect x="14.2" y="8" width="4.6" height="7.5" rx="1.2"/><path d="M16.5 15.5v4"/></svg>`,

  // Renko: Ascending interlocking precision bricks
  renko: `<svg width="16" height="16" ${SVG_BASE}><rect class="ico-duo" x="2.8" y="13.5" width="5.4" height="6" rx="1.3" fill="currentColor" fill-opacity="0.18"/><rect x="9.3" y="8.5" width="5.4" height="6" rx="1.3"/><rect class="ico-duo" x="15.8" y="3.5" width="5.4" height="6" rx="1.3" fill="currentColor" fill-opacity="0.28"/></svg>`,

  // Heikin Ashi: Smoothed trend-aligned candles
  heikinAshi: `<svg width="16" height="16" ${SVG_BASE}><path d="M6.5 15.5v4"/><rect class="ico-duo" x="4.5" y="10.5" width="4" height="5" rx="1" fill="currentColor" fill-opacity="0.2"/><path d="M12 7v3"/><rect class="ico-duo" x="10" y="9.5" width="4" height="6" rx="1" fill="currentColor" fill-opacity="0.14"/><path d="M17.5 4.5v4"/><rect x="15.5" y="7.5" width="4" height="5.5" rx="1"/></svg>`,

  // Hollow Candles: High-contrast hollow vs solid contrast
  hollowCandles: `<svg width="16" height="16" ${SVG_BASE}><path d="M7.5 4v4"/><rect x="5.2" y="8" width="4.6" height="7.5" rx="1.2"/><path d="M7.5 15.5v4.5"/><path d="M16.5 4v3.5"/><rect x="14.2" y="7.5" width="4.6" height="8" rx="1.2" fill="currentColor"/><path d="M16.5 15.5v4.5"/></svg>`,

  // Smoothed HA: Flowing spline curve over rounded HA blocks
  smoothedHa: `<svg width="16" height="16" ${SVG_BASE}><path d="M2.5 17.5c3.5-5.5 7-8.5 11.5-8.5 3 0 5-2 7.5-4.5"/><rect class="ico-duo" x="4.5" y="12.5" width="3.5" height="6" rx="1" fill="currentColor" fill-opacity="0.18"/><rect x="10.2" y="9.5" width="3.5" height="6.5" rx="1"/><rect class="ico-duo" x="16" y="6.5" width="3.5" height="6" rx="1" fill="currentColor" fill-opacity="0.26"/></svg>`,

  // Smoothing Chart: Silk spline ribbon + smoothed candle wave
  smoothedChart: `<svg width="16" height="16" ${SVG_BASE}><path class="ico-duo" d="M3 16.5c3.5-6 6.5-8 9.5-5.5s5-4 8.5-7.5V19H3Z" fill="currentColor" fill-opacity="0.14" stroke="none"/><path d="M3 16.5c3.5-6 6.5-8 9.5-5.5s5-4 8.5-7.5"/><circle cx="12.5" cy="11" r="1.6" fill="currentColor"/><rect x="5.2" y="13" width="2.6" height="5" rx="0.8"/><rect x="16.2" y="7.5" width="2.6" height="6" rx="0.8"/></svg>`,

  // OHLC Bars: Precision institutional ticks
  ohlcBars: `<svg width="16" height="16" ${SVG_BASE}><path d="M7.5 4.5v15"/><path d="M4 12.5h3.5"/><path d="M7.5 8h3.5"/><path d="M16.5 4v15.5"/><path d="M13 8.5h3.5"/><path d="M16.5 15h3.5"/></svg>`,

  // Gradient Area: Crisp mountain area sparkline
  areaLine: `<svg width="16" height="16" ${SVG_BASE}><path class="ico-duo" d="M3 17.5l5-5.5 4 3 9-9.5V20H3Z" fill="currentColor" fill-opacity="0.2" stroke="none"/><path d="M3 17.5l5-5.5 4 3 9-9.5"/><circle cx="20.5" cy="6" r="1.6" fill="currentColor"/></svg>`,

  // Point & Figure: Crisp X and O columns
  pointAndFigure: `<svg width="16" height="16" ${SVG_BASE}><path d="m4.5 5 4 4m0-4-4 4"/><path d="m4.5 12.5 4 4m0-4-4 4"/><circle class="ico-duo" cx="16.5" cy="7" r="2.3" fill="currentColor" fill-opacity="0.15"/><circle cx="16.5" cy="13.5" r="2.3"/><circle cx="16.5" cy="19.3" r="1.6"/></svg>`,

  // Indicators: TradingView-style fx + pulse node
  indicators: `<svg width="17" height="17" ${SVG_BASE}><path d="M10.5 4.8c-1.5 0-2.3 1-2.6 2.6L6.2 17.2c-.3 1.4-1 2.2-2.4 2.2"/><path d="M4.2 11h5.2"/><path d="m13 10.8 6.5 7.2"/><path d="m19.5 10.8-6.5 7.2"/><circle cx="19.2" cy="5.2" r="1.4" fill="currentColor" stroke="none"/></svg>`,

  // Settings: Clean standard gear icon
  settings: `<svg width="16" height="16" ${SVG_BASE}><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06-.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  forward: `<svg width="15" height="15" ${SVG_BASE}><path d="m5 18 6-6-6-6"/><path d="m13 18 6-6-6-6"/></svg>`,


  // Sliders: 3-band precision equalizer
  sliders: `<svg width="16" height="16" ${SVG_BASE}><path d="M4 6.5h16"/><path d="M4 12h16"/><path d="M4 17.5h16"/><circle class="ico-duo" cx="9" cy="6.5" r="2.2" fill="currentColor"/><circle class="ico-duo" cx="15.5" cy="12" r="2.2" fill="currentColor"/><circle class="ico-duo" cx="10" cy="17.5" r="2.2" fill="currentColor"/></svg>`,

  // Clock: Minimal precision dial
  clock: `<svg width="16" height="16" ${SVG_BASE}><circle class="ico-duo" cx="12" cy="12" r="9.2" fill="currentColor" fill-opacity="0.12"/><path d="M12 7.2V12l3.4 2"/></svg>`,

  // Sun: Crisp radiant core
  sun: `<svg width="16" height="16" ${SVG_BASE}><circle class="ico-duo" cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity="0.22"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>`,

  // Moon: Clean crescent + accent star
  moon: `<svg width="16" height="16" ${SVG_BASE}><path class="ico-duo" d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" fill="currentColor" fill-opacity="0.18"/><path d="M17.5 5.5v2M16.5 6.5h2" opacity="0.75"/></svg>`,

  // Refresh: Clean circular dual-arc sync
  refresh: `<svg width="16" height="16" ${SVG_BASE}><path d="M20.5 11.5A8.5 8.5 0 0 0 6.2 5.7L3.5 8.5"/><path d="M3.5 4v4.5H8"/><path d="M3.5 12.5a8.5 8.5 0 0 0 14.3 5.8l2.7-2.8"/><path d="M20.5 20v-4.5H16"/></svg>`,

  // Reset / Power Clean (Circular arrow with cross/dot)
  resetDevansh: `<svg width="16" height="16" ${SVG_BASE}><path d="M3.5 12a8.5 8.5 0 1 1 2.5 6l-2 2"/><path d="M3.5 16V20h4"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.18"/></svg>`,

  // Fit Chart: Outward precision frame arrows
  fit: `<svg width="16" height="16" ${SVG_BASE}><path d="M15 3.5h5.5V9M9 20.5H3.5V15M20.5 3.5l-6.2 6.2M3.5 20.5l6.2-6.2"/></svg>`,

  // Eye / Eye Off
  eye: `<svg width="15" height="15" ${SVG_BASE}><path class="ico-duo" d="M2.2 12s3.5-6.5 9.8-6.5S21.8 12 21.8 12s-3.5 6.5-9.8 6.5S2.2 12 2.2 12Z" fill="currentColor" fill-opacity="0.12"/><circle cx="12" cy="12" r="2.8"/></svg>`,
  eyeOff: `<svg width="15" height="15" ${SVG_BASE}><path d="M10.5 6.2A10 10 0 0 1 12 6c6.3 0 9.8 6 9.8 6a14 14 0 0 1-2.5 3.4"/><path d="M6.7 6.8C4 8.4 2.2 12 2.2 12s3.5 6 9.8 6c1.5 0 2.9-.3 4.1-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><line x1="3" y1="3" x2="21" y2="21"/></svg>`,

  // Close, Plus, Minus, Chevron, Check
  close: `<svg width="16" height="16" ${SVG_BASE}><path d="M17.5 6.5 6.5 17.5M6.5 6.5l11 11"/></svg>`,
  plus: `<svg width="15" height="15" ${SVG_BASE}><path d="M12 5v14M5 12h14"/></svg>`,
  minus: `<svg width="15" height="15" ${SVG_BASE}><path d="M5 12h14"/></svg>`,
  chevronDown: `<svg width="14" height="14" ${SVG_BASE}><path d="m6 9.5 6 5.5 6-5.5"/></svg>`,
  check: `<svg width="15" height="15" ${SVG_BASE}><path d="M19.5 6.5 9.5 17 4.5 12"/></svg>`,

  // Star / Star Filled
  star: `<svg width="15" height="15" ${SVG_BASE}><polygon points="12 2.8 14.9 8.6 21.3 9.5 16.6 14 17.7 20.4 12 17.3 6.3 20.4 7.4 14 2.7 9.5 9.1 8.6 12 2.8"/></svg>`,
  starFilled: `<svg width="15" height="15" ${SVG_BASE}><polygon points="12 2.8 14.9 8.6 21.3 9.5 16.6 14 17.7 20.4 12 17.3 6.3 20.4 7.4 14 2.7 9.5 9.1 8.6 12 2.8" fill="#f59e0b" stroke="#f59e0b"/></svg>`,

  // Fullscreen / Exit
  fullscreen: `<svg width="16" height="16" ${SVG_BASE}><path d="M8.5 3.8H5.2A1.7 1.7 0 0 0 3.5 5.5v3.3M15.5 3.8h3.3a1.7 1.7 0 0 1 1.7 1.7v3.3M20.5 15.2v3.3a1.7 1.7 0 0 1-1.7 1.7h-3.3M3.5 15.2v3.3a1.7 1.7 0 0 0 1.7 1.7h3.3"/></svg>`,
  fullscreenExit: `<svg width="16" height="16" ${SVG_BASE}><path d="M4 14.5h4.5V19M19.5 9.5H15V5M15 19v-4.5h4.5M8.5 5v4.5H4"/></svg>`,
  rotate: `<svg width="16" height="16" ${SVG_BASE}><path d="M21.5 12a9.5 9.5 0 1 1-3.5-7.4"/><path d="M21.5 4.5v5h-5"/></svg>`,


  // Theme Palette: Refined paint/studio wheel
  palette: `<svg width="16" height="16" ${SVG_BASE}><path class="ico-duo" d="M12 2.8a9.2 9.2 0 1 0 0 18.4c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.4-1.2-.3-.4-.4-.8-.4-1.3 0-1 .8-1.7 1.8-1.7h2c2.5 0 4.4-2 4.4-4.5 0-4.6-4.1-8-9.2-8Z" fill="currentColor" fill-opacity="0.14"/><circle cx="7.5" cy="10.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="10.2" cy="6.8" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.6" cy="7.2" r="1.2" fill="currentColor" stroke="none"/><circle cx="17" cy="11" r="1.2" fill="currentColor" stroke="none"/></svg>`,

  // Download / Install App
  download: `<svg width="15" height="15" ${SVG_BASE}><path d="M12 3.5v11.5"/><path d="m7.5 11 4.5 4.5 4.5-4.5"/><path d="M4 17.5v1.8A1.7 1.7 0 0 0 5.7 21h12.6a1.7 1.7 0 0 0 1.7-1.7v-1.8"/></svg>`,

  // Bell: Push Notifications & Alerts
  bell: `<svg width="16" height="16" ${SVG_BASE}><path class="ico-duo" d="M6.3 9.8a5.7 5.7 0 1 1 11.4 0c0 4.5 2 5.9 2 5.9H4.3s2-1.4 2-5.9Z" fill="currentColor" fill-opacity="0.16"/><path d="M10.2 19.2a2.1 2.1 0 0 0 3.6 0"/></svg>`,

  // Drawing Tools
  drawCursor: `<svg width="17" height="17" ${SVG_BASE}><path d="M12 3.2v5.3M12 15.5v5.3M3.2 12h5.3M15.5 12h5.3"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>`,
  drawMeasure: `<svg width="17" height="17" ${SVG_BASE}><rect class="ico-duo" x="2.8" y="8" width="18.4" height="8" rx="1.8" transform="rotate(-45 12 12)" fill="currentColor" fill-opacity="0.15"/><path d="m14.2 12.2 2-2M11.3 9.3l2-2M8.4 6.4l2-2M17 15l2-2"/></svg>`,
  drawLongPos: `<svg width="17" height="17" ${SVG_BASE}><rect x="4" y="4" width="16" height="8" rx="1.4" fill="#10b981" fill-opacity="0.26" stroke="#10b981"/><rect x="4" y="13" width="16" height="7" rx="1.4" fill="#ef4444" fill-opacity="0.24" stroke="#ef4444"/><line x1="2.8" y1="12.5" x2="21.2" y2="12.5" stroke="currentColor" stroke-width="2"/><circle cx="6.2" cy="12.5" r="1.6" fill="currentColor" stroke="none"/></svg>`,
  drawShortPos: `<svg width="17" height="17" ${SVG_BASE}><rect x="4" y="4" width="16" height="7" rx="1.4" fill="#ef4444" fill-opacity="0.24" stroke="#ef4444"/><rect x="4" y="12" width="16" height="8" rx="1.4" fill="#10b981" fill-opacity="0.26" stroke="#10b981"/><line x1="2.8" y1="11.5" x2="21.2" y2="11.5" stroke="currentColor" stroke-width="2"/><circle cx="6.2" cy="11.5" r="1.6" fill="currentColor" stroke="none"/></svg>`,
  drawRect: `<svg width="17" height="17" ${SVG_BASE}><rect class="ico-duo" x="4.2" y="6" width="15.6" height="12" rx="1.6" fill="currentColor" fill-opacity="0.15"/><circle cx="4.2" cy="6" r="1.8" fill="currentColor"/><circle cx="19.8" cy="18" r="1.8" fill="currentColor"/></svg>`,
  drawHorzRay: `<svg width="17" height="17" ${SVG_BASE}><line x1="6.5" y1="12" x2="20.8" y2="12"/><polyline points="16.8 8.2 20.8 12 16.8 15.8"/><circle cx="5.2" cy="12" r="2.3" fill="currentColor"/></svg>`,
  drawHorzLine: `<svg width="17" height="17" ${SVG_BASE}><line x1="2.5" y1="12" x2="9.2" y2="12"/><line x1="14.8" y1="12" x2="21.5" y2="12"/><circle cx="12" cy="12" r="2.3" fill="currentColor"/></svg>`,
  drawFib: `<svg width="17" height="17" ${SVG_BASE}><line x1="3.5" y1="5" x2="20.5" y2="5"/><line x1="3.5" y1="9.8" x2="20.5" y2="9.8" stroke-dasharray="2.5 2.5"/><line x1="3.5" y1="14.2" x2="20.5" y2="14.2"/><line x1="3.5" y1="19" x2="20.5" y2="19"/><circle cx="6.5" cy="5" r="1.6" fill="currentColor"/><circle cx="17.5" cy="19" r="1.6" fill="currentColor"/></svg>`,
  drawChannel: `<svg width="17" height="17" ${SVG_BASE}><line x1="3.2" y1="14.8" x2="17" y2="4"/><line x1="7" y1="20" x2="20.8" y2="9.2"/><line x1="5" y1="17.4" x2="19" y2="6.6" stroke-dasharray="2.5 2.5" opacity="0.65"/><circle cx="5.2" cy="13.2" r="1.6" fill="currentColor"/><circle cx="14.8" cy="5.7" r="1.6" fill="currentColor"/></svg>`,
  drawMagnet: `<svg width="16" height="16" ${SVG_BASE}><path class="ico-duo" d="m6 15-3.8-3.8 6.5-6.5a7.5 7.5 0 0 1 10.6 10.6l-6.5 6.5L9 18l6.2-6.2a2.2 2.2 0 0 0-3.1-3.1L6 15Z" fill="currentColor" fill-opacity="0.14"/><path d="m5.2 8.2 3.8 3.8M12 15l3.8 3.8"/></svg>`,
  drawPin: `<svg width="15" height="15" ${SVG_BASE}><path d="M12 17v4.5"/><path class="ico-duo" d="M9 10.5a2 2 0 0 1-1.1 1.8l-1.9.9a2 2 0 0 0-1 1.7V16h14v-1.1a2 2 0 0 0-1-1.7l-1.9-.9A2 2 0 0 1 15 10.5V7a1 1 0 0 1 1-1 1.8 1.8 0 0 0 0-3.5H8A1.8 1.8 0 0 0 8 6a1 1 0 0 1 1 1Z" fill="currentColor" fill-opacity="0.16"/></svg>`,
  drawTrash: `<svg width="16" height="16" ${SVG_BASE}><path d="M3.8 6h16.4"/><path class="ico-duo" d="M6.5 6v13a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2V6Z" fill="currentColor" fill-opacity="0.14"/><path d="M9 6V4.2A1.2 1.2 0 0 1 10.2 3h3.6A1.2 1.2 0 0 1 15 4.2V6"/><path d="M10 10.5v6M14 10.5v6"/></svg>`,
  drawPenTab: `<svg width="14" height="14" ${SVG_BASE}><path d="M12 20h9"/><path class="ico-duo" d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" fill="currentColor" fill-opacity="0.18"/></svg>`,
  drawText: `<svg width="17" height="17" ${SVG_BASE}><path d="M5 6.5V5h14v1.5" stroke-width="2"/><path d="M12 5v14" stroke-width="2"/><path d="M9 19h6" stroke-width="2"/></svg>`,

  // Layout Grids
  layoutGrid: `<svg width="16" height="16" ${SVG_BASE}><rect class="ico-duo" x="3.2" y="3.2" width="17.6" height="17.6" rx="2.6" fill="currentColor" fill-opacity="0.12"/><path d="M12 3.2v17.6M3.2 12h17.6"/></svg>`,
  layout1x1: `<svg width="22" height="18" ${SVG_BASE}><rect class="ico-duo" x="2.5" y="2.5" width="19" height="17" rx="2.5" fill="currentColor" fill-opacity="0.12"/></svg>`,
  layout2x1: `<svg width="22" height="18" ${SVG_BASE}><rect class="ico-duo" x="2.5" y="2.5" width="19" height="17" rx="2.5" fill="currentColor" fill-opacity="0.12"/><path d="M12 2.5v17"/></svg>`,
  layout1x2: `<svg width="22" height="18" ${SVG_BASE}><rect class="ico-duo" x="2.5" y="2.5" width="19" height="17" rx="2.5" fill="currentColor" fill-opacity="0.12"/><path d="M2.5 11h19"/></svg>`,
  layout2x2: `<svg width="22" height="18" ${SVG_BASE}><rect class="ico-duo" x="2.5" y="2.5" width="19" height="17" rx="2.5" fill="currentColor" fill-opacity="0.12"/><path d="M12 2.5v17M2.5 11h19"/></svg>`,

  // Bar Replay
  replay: `<svg width="16" height="16" ${SVG_BASE}><polygon class="ico-duo" points="11 18.5 3 12 11 5.5 11 18.5" fill="currentColor" fill-opacity="0.22"/><polygon class="ico-duo" points="21 18.5 13 12 21 5.5 21 18.5" fill="currentColor" fill-opacity="0.22"/></svg>`,
  play: `<svg width="15" height="15" ${SVG_BASE}><polygon points="6.5 4.2 19.5 12 6.5 19.8 6.5 4.2" fill="currentColor"/></svg>`,
  pause: `<svg width="15" height="15" ${SVG_BASE}><rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor"/></svg>`,
  stepBack: `<svg width="15" height="15" ${SVG_BASE}><polygon points="18.5 19 9 12 18.5 5 18.5 19" fill="currentColor"/><line x1="5.5" y1="18.5" x2="5.5" y2="5.5"/></svg>`,
  stepForward: `<svg width="15" height="15" ${SVG_BASE}><polygon points="5.5 5 15 12 5.5 19 5.5 5" fill="currentColor"/><line x1="18.5" y1="5.5" x2="18.5" y2="18.5"/></svg>`,
  scissors: `<svg width="15" height="15" ${SVG_BASE}><circle cx="6.2" cy="6.2" r="2.8"/><circle cx="6.2" cy="17.8" r="2.8"/><path d="M20 4.2 8.2 15.8M14.5 14.5 20 19.8M8.2 8.2l3.8 3.8"/></svg>`,

  // Pro Chart Types
  volumeCandle: `<svg width="16" height="16" ${SVG_BASE}><path d="M6 4v3M6 16v4"/><rect x="4.4" y="7" width="3.2" height="9" rx="0.9"/><path d="M15.2 4.5v2.5M15.2 17v3"/><rect class="ico-duo" x="11.4" y="7" width="7.6" height="10" rx="1.2" fill="currentColor" fill-opacity="0.25"/></svg>`,
  volumeFootprint: `<svg width="16" height="16" ${SVG_BASE}><path d="M12 3.2v17.6"/><rect class="ico-duo" x="9.6" y="5" width="4.8" height="14" rx="1" fill="currentColor" fill-opacity="0.16"/><path d="M4.5 7.5h5M12 7.5h7.2M6.5 12h3M12 12h5.2M4 16.5h5.5M12 16.5h8"/></svg>`,
  sessionVolProfile: `<svg width="16" height="16" ${SVG_BASE}><path d="M4 3.5v17"/><path d="M4 6h7M4 9.5h12.5M4 13h16" stroke-width="2.2"/><path d="M4 16.5h10M4 19.5h6"/></svg>`,
  tpoProfile: `<svg width="16" height="16" ${SVG_BASE}><path d="M4 3.5v17"/><rect x="6.5" y="4.8" width="4" height="3.2" rx="0.7"/><rect x="11.8" y="4.8" width="4" height="3.2" rx="0.7"/><rect class="ico-duo" x="6.5" y="10.2" width="4" height="3.2" rx="0.7" fill="currentColor" fill-opacity="0.3"/><rect x="11.8" y="10.2" width="4" height="3.2" rx="0.7"/><rect x="17" y="10.2" width="3.4" height="3.2" rx="0.7"/><rect x="6.5" y="15.6" width="4" height="3.2" rx="0.7"/></svg>`,
  lineBreak: `<svg width="16" height="16" ${SVG_BASE}><rect x="3" y="12" width="4.5" height="7" rx="1"/><rect x="9.5" y="7" width="4.5" height="6" rx="1"/><rect class="ico-duo" x="16" y="4" width="4.5" height="12" rx="1" fill="currentColor" fill-opacity="0.25"/></svg>`,
  kagiChart: `<svg width="16" height="16" ${SVG_BASE}><polyline points="4 18.5 4 8 10 8 10 15 15.2 15 15.2 5 20.5 5 20.5 12"/><circle cx="15.2" cy="5" r="1.4" fill="currentColor" stroke="none"/></svg>`,
  heatmap: `<svg width="16" height="16" ${SVG_BASE}><rect x="3.5" y="3.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.22"/><rect x="9.5" y="3.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.55"/><rect x="15.5" y="3.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.88"/><rect x="3.5" y="9.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.65"/><rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.95"/><rect x="15.5" y="9.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.35"/><rect x="3.5" y="15.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.18"/><rect x="9.5" y="15.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.48"/><rect x="15.5" y="15.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity="0.72"/></svg>`,
  domHeatmap: `<svg width="16" height="16" ${SVG_BASE}><rect x="3" y="4" width="9.5" height="3.2" rx="0.8" fill="#ef4444" fill-opacity="0.38" stroke="none"/><rect x="3" y="8.4" width="9.5" height="3.2" rx="0.8" fill="#38bdf8" fill-opacity="0.35" stroke="none"/><rect x="3" y="12.8" width="9.5" height="3.2" rx="0.8" fill="#10b981" fill-opacity="0.42" stroke="none"/><rect x="3" y="17.2" width="9.5" height="2.8" rx="0.8" fill="#10b981" fill-opacity="0.72" stroke="none"/><line x1="14" y1="3" x2="14" y2="21" stroke-width="1.3"/><rect x="15.5" y="4.2" width="5" height="2.4" rx="0.6" fill="#ef4444" stroke="none"/><rect x="15.5" y="7.8" width="3.5" height="2.4" rx="0.6" fill="#ef4444" fill-opacity="0.65" stroke="none"/><rect x="15.5" y="13.2" width="4.2" height="2.4" rx="0.6" fill="#10b981" fill-opacity="0.7" stroke="none"/><rect x="15.5" y="16.8" width="5.5" height="2.4" rx="0.6" fill="#10b981" stroke="none"/></svg>`,
  autoChart: `<svg width="16" height="16" ${SVG_BASE}><path d="M7 4v2.5M7 14v3"/><rect class="ico-duo" x="5" y="6.5" width="4" height="7.5" rx="1" fill="currentColor" fill-opacity="0.22"/><path d="M13 6v2M13 13.5v2.5"/><rect x="11" y="8" width="4" height="5.5" rx="1"/><path d="M18.5 3.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" fill="currentColor" stroke="none"/><path d="M3.5 19.5h17" opacity="0.55"/></svg>`,
  exochart: `<svg width="16" height="16" ${SVG_BASE}><rect class="ico-duo" x="3" y="3.5" width="18" height="17" rx="1.5" fill="currentColor" fill-opacity="0.12"/><line x1="12" y1="2" x2="12" y2="22" stroke-width="1.4"/><rect x="5.2" y="7" width="5" height="2.8" rx="0.6" fill="#ef4444" fill-opacity="0.75" stroke="none"/><rect x="13.8" y="7" width="5.5" height="2.8" rx="0.6" fill="#14b8a6" fill-opacity="0.75" stroke="none"/><rect x="4" y="10.8" width="6.2" height="3.2" rx="0.6" fill="#f59e0b" stroke="#f59e0b" stroke-width="1.2"/><rect x="12" y="10.8" width="8" height="3.2" rx="0.6" fill="#f59e0b" fill-opacity="0.3" stroke="#f59e0b" stroke-width="1.2"/><rect x="6.8" y="15" width="3.4" height="2.8" rx="0.6" fill="#ef4444" fill-opacity="0.75" stroke="none"/><rect x="13.8" y="15" width="4.5" height="2.8" rx="0.6" fill="#14b8a6" fill-opacity="0.75" stroke="none"/></svg>`,

  // Overflow / More Options (Three Dots)
  more: `<svg width="16" height="16" ${SVG_BASE}><circle cx="5" cy="12" r="1.9" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.9" fill="currentColor" stroke="none"/></svg>`,

  // 3D Chart View
  cube3d: `<svg width="16" height="16" ${SVG_BASE}><polygon class="ico-duo" points="12 2.8 20 7.4 12 12 4 7.4 12 2.8" fill="currentColor" fill-opacity="0.22" stroke="none"/><path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Z"/><path d="M4 7.4 12 12l8-4.6"/><path d="M12 12v9.2"/></svg>`,

  // Sign Out / Logout
  logout: `<svg width="16" height="16" ${SVG_BASE}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
};
