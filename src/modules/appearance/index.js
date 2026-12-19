/**
 * Devansh Theme, UI Surface & Candlestick Appearance Configuration
 *
 * Defines 6 modern color themes, 6 tactile UI Surface Styles (Neumorphism, Liquid Glass,
 * Claymorphism, Skeuomorphism, Aurora Mesh, Bento Grid), 4 Candlestick/Brick Render Styles
 * (Glossy 3D, Gradient, Neon Glow, Classic), Indicator Gloss/Gradient mode, and 7 palettes.
 */

export const STORAGE_APPEARANCE_KEY = 'devansh_appearance_v5';

export const THEME_OPTIONS = [
  {
    id: 'dark',
    name: 'Obsidian Gold',
    subtitle: 'Deep Luxury Gold',
    isDark: true,
    bg: '#0b0f18',
    surface: '#111827',
    grid: '#151d2e',
    text: '#e2e8f0',
    accent: '#eab308',
    up: '#10b981',
    down: '#f43f5e',
    border: 'rgba(148, 163, 184, 0.14)',
    crosshair: '#64748b',
    crosshairLabel: '#1e293b',
  },
  {
    id: 'light',
    name: 'Daylight Pro',
    subtitle: 'Crisp Clean Light',
    isDark: false,
    bg: '#f0f4fa',
    surface: '#ffffff',
    grid: '#e4eaf3',
    text: '#0f172a',
    accent: '#2962ff',
    up: '#059669',
    down: '#e11d48',
    border: 'rgba(15, 23, 42, 0.1)',
    crosshair: '#94a3b8',
    crosshairLabel: '#0f172a',
  },
  {
    id: 'zenvest',
    name: 'Zenvest Glass',
    subtitle: 'Soft Frosted Sky',
    isDark: false,
    bg: '#eaf1f8',
    surface: '#ffffff',
    grid: '#dce5f0',
    text: '#0f172a',
    accent: '#0284c7',
    up: '#059669',
    down: '#e11d48',
    border: 'rgba(148, 163, 184, 0.22)',
    crosshair: '#64748b',
    crosshairLabel: '#0284c7',
  },
  {
    id: 'midnight_blue',
    name: 'Midnight Terminal',
    subtitle: 'Navy & Electric Cyan',
    isDark: true,
    bg: '#090e1c',
    surface: '#0f172a',
    grid: '#131d36',
    text: '#f0f9ff',
    accent: '#38bdf8',
    up: '#34d399',
    down: '#fb7185',
    border: 'rgba(56, 189, 248, 0.16)',
    crosshair: '#38bdf8',
    crosshairLabel: '#0f172a',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Neon',
    subtitle: 'Violet & Neon Pulse',
    isDark: true,
    bg: '#0b0714',
    surface: '#140d24',
    grid: '#1a1030',
    text: '#f5f3ff',
    accent: '#a855f7',
    up: '#00f5d4',
    down: '#ff0055',
    border: 'rgba(168, 85, 247, 0.22)',
    crosshair: '#c084fc',
    crosshairLabel: '#3b0764',
  },
  {
    id: 'oled_black',
    name: 'OLED Pure Black',
    subtitle: '100% True Pitch Black',
    isDark: true,
    bg: '#000000',
    surface: '#08080a',
    grid: '#121216',
    text: '#ffffff',
    accent: '#eab308',
    up: '#00ff66',
    down: '#ff1744',
    border: 'rgba(255, 255, 255, 0.12)',
    crosshair: '#71717a',
    crosshairLabel: '#18181b',
  },
  {
    id: 'emerald_matrix',
    name: 'Emerald Matrix',
    subtitle: 'Quant Forest Terminal',
    isDark: true,
    bg: '#06110d',
    surface: '#0b1c15',
    grid: '#10291f',
    text: '#ecfdf5',
    accent: '#10b981',
    up: '#34d399',
    down: '#fb7185',
    border: 'rgba(16, 185, 129, 0.2)',
    crosshair: '#34d399',
    crosshairLabel: '#064e3b',
  },
  {
    id: 'royal_crimson',
    name: 'Royal Crimson',
    subtitle: 'Velvet Burgundy Desk',
    isDark: true,
    bg: '#13080c',
    surface: '#1f0e15',
    grid: '#2b131d',
    text: '#fff1f2',
    accent: '#f43f5e',
    up: '#2dd4bf',
    down: '#fb7185',
    border: 'rgba(244, 63, 94, 0.22)',
    crosshair: '#fda4af',
    crosshairLabel: '#4c0519',
  },
  {
    id: 'arctic_nord',
    name: 'Arctic Nord',
    subtitle: 'Cool Frost Slate',
    isDark: true,
    bg: '#181d27',
    surface: '#202735',
    grid: '#283142',
    text: '#eceff4',
    accent: '#88c0d0',
    up: '#a3be8c',
    down: '#bf616a',
    border: 'rgba(136, 192, 208, 0.2)',
    crosshair: '#81a1c1',
    crosshairLabel: '#2e3440',
  },
  {
    id: 'solar_amber',
    name: 'Solar Amber',
    subtitle: 'Bloomberg Warm Glow',
    isDark: true,
    bg: '#120e07',
    surface: '#1c160b',
    grid: '#271f10',
    text: '#fef3c7',
    accent: '#f59e0b',
    up: '#22c55e',
    down: '#ef4444',
    border: 'rgba(245, 158, 11, 0.22)',
    crosshair: '#fbbf24',
    crosshairLabel: '#451a03',
  },
  {
    id: 'amethyst_dusk',
    name: 'Amethyst Dusk',
    subtitle: 'Deep Royal Plum',
    isDark: true,
    bg: '#100b1a',
    surface: '#181126',
    grid: '#221936',
    text: '#f3e8ff',
    accent: '#c084fc',
    up: '#34d399',
    down: '#f472b6',
    border: 'rgba(192, 132, 252, 0.22)',
    crosshair: '#d8b4fe',
    crosshairLabel: '#3b0764',
  },
  {
    id: 'platinum_slate',
    name: 'Platinum Slate',
    subtitle: 'Metallic Swiss Light',
    isDark: false,
    bg: '#e8edf3',
    surface: '#f8fafc',
    grid: '#d5dde8',
    text: '#0f172a',
    accent: '#475569',
    up: '#059669',
    down: '#dc2626',
    border: 'rgba(71, 85, 105, 0.2)',
    crosshair: '#64748b',
    crosshairLabel: '#1e293b',
  },
  {
    id: 'ocean_teal',
    name: 'Ocean Abyss',
    subtitle: 'Deep Marine Cyan',
    isDark: true,
    bg: '#051318',
    surface: '#091e26',
    grid: '#0e2c36',
    text: '#ecfeff',
    accent: '#06b6d4',
    up: '#2dd4bf',
    down: '#fb923c',
    border: 'rgba(6, 182, 212, 0.22)',
    crosshair: '#22d3ee',
    crosshairLabel: '#083344',
  },
  {
    id: 'warm_espresso',
    name: 'Espresso Luxe',
    subtitle: 'Dark Roast & Copper',
    isDark: true,
    bg: '#140f0c',
    surface: '#1f1712',
    grid: '#2c211a',
    text: '#faf5f0',
    accent: '#d97706',
    up: '#4ade80',
    down: '#f87171',
    border: 'rgba(217, 119, 6, 0.22)',
    crosshair: '#f59e0b',
    crosshairLabel: '#451a03',
  },
  {
    id: 'ivory_cream',
    name: 'Ivory Editorial',
    subtitle: 'Warm Paper Journal',
    isDark: false,
    bg: '#f7f3eb',
    surface: '#fffdf8',
    grid: '#e8dfd0',
    text: '#1c1917',
    accent: '#b45309',
    up: '#15803d',
    down: '#b91c1c',
    border: 'rgba(120, 113, 108, 0.2)',
    crosshair: '#78716c',
    crosshairLabel: '#44403c',
  },
];

export const UI_STYLES = [
  { id: 'skeuomorphism', name: 'Skeuomorphism', subtitle: 'Brushed aluminum bezels, dials & tactile keys' },
  { id: 'neumorphism', name: 'Neomorphism', subtitle: 'Soft extruded UI & recessed pressed controls' },
  { id: 'glassmorphism', name: 'Glass Morphism', subtitle: 'Multi-layer frosted blur & crisp glass edges' },
  { id: 'claymorphism', name: 'Clay Morphism', subtitle: 'Plush 3D inflated clay & soft inner light' },
  { id: 'neobrutalism', name: 'Brutalism', subtitle: 'Bold ink frames & zero-blur hard offset shadows' },
  { id: 'minimal_bento', name: 'Minimalism', subtitle: 'Crisp hairline geometry & calm precision' },
  { id: 'maximalism', name: 'Maximalism', subtitle: 'Rich layered gradients, vivid borders & high energy' },
  { id: 'liquid_glass', name: 'Liquid Glass', subtitle: 'Refractive specular glass & fluid reflections' },
  { id: 'bento_grid', name: 'Bento Grid', subtitle: 'Modular bento tiles & structured elevation' },
  { id: 'spatial_vision', name: 'Spatial UI', subtitle: 'VisionOS floating 3D planes & ambient glow' },
  { id: 'aurora_mesh', name: 'Aurora Mesh', subtitle: 'Multi-color vibrant gradient backdrop' },
  { id: 'dark_glow', name: 'Dark Glow Cyber', subtitle: 'Neon light aura & luminous borders' },
  { id: 'grainy_noise', name: 'Grainy / Noise', subtitle: 'Artistic paper & film texture grain' },
  { id: 'flat_2', name: 'Flat 2.0 Modern', subtitle: 'Clean flat blocks & subtle elevation' },
  { id: 'tactile_haptic', name: 'Tactile / Haptic', subtitle: 'Mechanical spring press & key travel' },
  { id: 'swiss_typo', name: 'Swiss / Typographic', subtitle: 'Bold typography & architectural grid' },
  { id: 'retro_y2k', name: 'Retro Y2K / CRT', subtitle: '90s synthwave screen, scanlines & chrome' },
  { id: 'organic_fluid', name: 'Organic / Fluid', subtitle: 'Flowing wave curves & soft blob pills' },
  { id: 'monochrome_hc', name: 'Monochrome Luxury', subtitle: 'Stark high-contrast black & white chrome' },
  { id: 'isometric_3d', name: '3D Isometric Clay', subtitle: 'Extruded 3D layered blocks & depth' },
  { id: 'paper_editorial', name: 'Paper / Editorial', subtitle: 'Cream paper, Serif headings & hairlines' },
  { id: 'holographic', name: 'Holographic CD', subtitle: 'Iridescent rainbow metallic sheen' },
  { id: 'kinetic_motion', name: 'Kinetic Motion', subtitle: 'Animated gradient sweeps & fluid drift' },
  { id: 'linear_dark', name: 'Linear Spotlight', subtitle: 'Hairline borders & top spotlight beam' },
  { id: 'playful_micro', name: 'Playful Micro', subtitle: 'Bouncy spring physics & lively buttons' },
  { id: 'blueprint_wire', name: 'Blueprint Wireframe', subtitle: 'Engineering grid & technical monospace' },
];

export const CHART_TYPES = [
  { id: 'renko', label: 'Renko Bricks' },
  { id: 'auto_chart', label: 'Auto Chart (LOD)' },
  { id: 'candlesticks', label: 'Candlesticks' },
  { id: 'heikin_ashi', label: 'Heikin Ashi' },
  { id: 'hollow_candles', label: 'Hollow Candles' },
  { id: 'smoothed_chart', label: 'Smoothing Chart' },
  { id: 'smoothed_ha', label: 'Smoothed HA' },
  { id: 'ohlc_bars', label: 'OHLC Bars' },
  { id: 'area_line', label: 'Gradient Area' },
  { id: 'point_and_figure', label: 'Point & Figure' },
  { id: 'volume_candle', label: 'Volume Candle' },
  { id: 'volume_footprint', label: 'Volume Footprint' },
  { id: 'exochart', label: 'Exochart' },
  { id: 'session_volume_profile', label: 'Session Vol Profile' },
  { id: 'tpo', label: 'TPO (Market Profile)' },
  { id: 'heatmap', label: 'Heatmap Chart' },
  { id: 'dom_heatmap', label: 'DOM Heatmap' },
  { id: 'line_break', label: 'Line Break' },
  { id: 'kagi', label: 'Kagi' },
];

export const CANDLE_STYLES = [
  { id: 'glossy', label: 'Glossy 3D' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'neon', label: 'Neon Glow' },
  { id: 'holographic', label: 'Holographic' },
  { id: 'bevel_3d', label: '3D Bevel' },
  { id: 'glass_pill', label: 'Liquid Pill' },
  { id: 'brushed_metal', label: 'Metallic' },
  { id: 'sketch_brutal', label: 'Neobrutal' },
  { id: 'outline_glow', label: 'Laser Rim' },
  { id: 'aurora_prism', label: 'Aurora Prism' },
  { id: 'obsidian_crystal', label: 'Crystal Facet' },
  { id: 'cyber_scan', label: 'Cyber Grid' },
  { id: 'velvet_matte', label: 'Velvet Matte' },
  { id: 'dual_core', label: 'Dual Plasma' },
  { id: 'classic', label: 'Classic' },
];

export const INDICATOR_STYLES = [
  { id: 'aurora_mist', label: 'Aurora Mist' },
  { id: 'glossy_gradient', label: 'Glossy & Gradient' },
  { id: 'neon_laser', label: 'Neon Laser' },
  { id: 'frosted_hud', label: 'Frosted HUD' },
  { id: 'prism_hologram', label: 'Prism Holo' },
  { id: 'cyber_pulse', label: 'Cyber Pulse' },
  { id: 'velvet_ribbon', label: 'Velvet Ribbon' },
  { id: 'liquid_metal', label: 'Liquid Metal' },
  { id: 'blueprint_dash', label: 'Blueprint Dash' },
  { id: 'plasma_core', label: 'Plasma Core' },
  { id: 'pastel_cloud', label: 'Pastel Cloud' },
  { id: 'thermal_heat', label: 'Thermal Heat' },
  { id: 'obsidian_shadow', label: 'Obsidian Shadow' },
  { id: 'minimal_hairline', label: 'Hairline Pro' },
  { id: 'classic', label: 'Classic Flat' },
];

export const LEGEND_STYLES = [
  { id: 'minimal', label: 'Floating' },
  { id: 'glass', label: 'Liquid Glass' },
  { id: 'compact', label: 'Compact' },
  { id: 'cyber_hud', label: 'Cyber HUD' },
  { id: 'pill_bar', label: 'Capsule Pill' },
  { id: 'bento_tile', label: 'Bento Card' },
  { id: 'editorial_strip', label: 'Editorial' },
  { id: 'ultra_mini', label: 'Micro Slim' },
];

export const CANDLE_PRESETS = [
  { id: 'emerald_crimson', label: 'Emerald & Crimson', up: '#059669', down: '#e11d48' },
  { id: 'tv_classic', label: 'TV Classic', up: '#089981', down: '#f23645' },
  { id: 'cyber_neon', label: 'Cyber Neon', up: '#00f5d4', down: '#ff0055' },
  { id: 'electric_matrix', label: 'Electric Matrix', up: '#00ff66', down: '#ff1744' },
  { id: 'ocean_amber', label: 'Ocean & Amber', up: '#0ea5e9', down: '#f97316' },
  { id: 'gold_violet', label: 'Gold & Violet', up: '#eab308', down: '#a855f7' },
  { id: 'aurora_mint_rose', label: 'Mint & Rose', up: '#2dd4bf', down: '#fb7185' },
  { id: 'cobalt_coral', label: 'Cobalt & Coral', up: '#3b82f6', down: '#f43f5e' },
  { id: 'lime_magenta', label: 'Lime & Magenta', up: '#84cc16', down: '#ec4899' },
  { id: 'jade_ruby', label: 'Jade & Ruby', up: '#10b981', down: '#ef4444' },
  { id: 'cyan_orange', label: 'Ice Cyan & Lava', up: '#06b6d4', down: '#ea580c' },
  { id: 'indigo_amber', label: 'Indigo & Sunset', up: '#818cf8', down: '#f59e0b' },
  { id: 'mint_plum', label: 'Mint & Plum', up: '#34d399', down: '#c084fc' },
  { id: 'solar_ice', label: 'Solar & Ice', up: '#fbbf24', down: '#38bdf8' },
  { id: 'black_red', label: 'Black & Red (Bull/Bear)', up: '#000000', down: '#ef4444' },
  { id: 'monochrome', label: 'Minimal Slate', up: '#e2e8f0', down: '#64748b' },
];

export const ICON_PACKS = [
  { id: 'precision_pro', name: 'Precision Pro', subtitle: 'Crisp geometric vectors & soft duotone' },
  { id: 'sf_hairline', name: 'SF Hairline', subtitle: 'Ultra-thin airy Apple-style lines' },
  { id: 'bold_studio', name: 'Bold Studio', subtitle: 'Thick high-contrast strokes' },
  { id: 'duotone_accent', name: 'Duotone Accent', subtitle: 'Accent-tinted fills & crisp outlines' },
  { id: 'solid_glyph', name: 'Solid Glyph', subtitle: 'Rich filled shapes & solid contrast' },
  { id: 'neon_cyber', name: 'Neon Cyber', subtitle: 'Luminous electric glow vectors' },
  { id: 'gradient_prism', name: 'Gradient Prism', subtitle: 'Cyan-violet-emerald multi-hue strokes' },
  { id: 'obsidian_gold', name: 'Obsidian Gold', subtitle: 'Champagne & warm gold metallic strokes' },
  { id: 'glass_squircle', name: 'Liquid Glass Tile', subtitle: 'Frosted squircles with specular rim' },
  { id: 'phosphor_soft', name: 'Phosphor Soft', subtitle: 'Rounded friendly strokes in soft pills' },
  { id: 'swiss_sharp', name: 'Swiss Architectural', subtitle: 'Sharp 90° mitered drafting corners' },
  { id: 'metallic_bevel', name: 'Metallic Bevel', subtitle: '3D brushed hardware keycap frames' },
  { id: 'brutal_ink', name: 'Neo-Brutal Ink', subtitle: 'Heavy ink lines in hard-shadow tiles' },
  { id: 'aurora_halo', name: 'Aurora Halo', subtitle: 'Ambient dual-tone glow around vectors' },
  { id: 'blueprint_cad', name: 'Blueprint CAD', subtitle: 'Technical wireframe & dashed frames' },
];

export const RENDER_MODE_OPTIONS = [
  {
    id: 'lightweight',
    label: 'Lightweight',
    description: 'TradingView Lightweight Charts (Default) · Pure Canvas engine',
  },
  {
    id: 'hybrid',
    label: 'Hybrid Canvas',
    description: 'Lightweight Charts + Custom Canvas Candlestick & Indicator Overlays',
  },
  {
    id: 'hd_crisp',
    label: 'HD Crisp',
    description: 'High-DPI retina canvas precision rendering with sharp antialiasing',
  },
  {
    id: 'canvas',
    label: 'Pure Canvas',
    description: 'Full custom high-performance canvas rendering pipeline',
  },
  {
    id: 'neon_studio',
    label: 'Neon Studio',
    description: 'Cyberpunk neon glow studio renderer with holographic depth',
  },
];

export function normalizeRenderMode(mode) {
  return RENDER_MODE_OPTIONS.some((m) => m.id === mode) ? mode : 'lightweight';
}

export function resolveRenderProfile(appCfg = {}) {
  const mode = normalizeRenderMode(appCfg.renderMode);
  const rawCandle = appCfg.candleStyle || 'classic';
  const rawIndicator = appCfg.indicatorStyle || 'classic';
  const isCanvasMode = mode === 'canvas' || mode === 'neon_studio';
  const isHybrid = mode === 'hybrid';
  const isHdCrisp = mode === 'hd_crisp';
  const isLightweight = mode === 'lightweight';

  return {
    mode,
    isLightweight,
    isAltEngine: false,
    useCanvasCandles:
      isCanvasMode || (isHybrid && rawCandle !== 'classic') || (isHdCrisp && rawCandle !== 'classic'),
    useCanvasIndicators:
      isCanvasMode || (isHybrid && rawIndicator !== 'classic') || (isHdCrisp && rawIndicator !== 'classic'),
    candleStyle: isCanvasMode && rawCandle === 'classic' ? 'glossy' : rawCandle,
    indicatorStyle: isCanvasMode && rawIndicator === 'classic' ? 'aurora_mist' : rawIndicator,
    disableGlow: mode === 'lightweight' && rawCandle === 'classic' && rawIndicator === 'classic',
  };
}

export const DEFAULT_APPEARANCE = {
  renderMode: 'lightweight',       // 'lightweight' | 'hybrid' | 'hd_crisp' | 'canvas' | 'neon_studio'
  theme: 'light',
  uiStyle: 'aurora_mesh',
  iconPack: 'precision_pro',
  candleStyle: 'classic',
  indicatorStyle: 'classic',
  candlePreset: 'ocean_amber',
  upColor: '#0ea5e9',
  downColor: '#f97316',
  hollowUp: false,
  showWicks: true,
  showBorders: true,
  gridMode: 'none',                // 'both' | 'horz' | 'vert' | 'none'
  gridStyle: 'dotted',             // 'solid' | 'dashed' | 'dotted'
  crosshairStyle: 'dashed',        // 'dashed' | 'dotted' | 'solid' | 'none'
  crosshairMagnet: false,
  showWatermark: false,
  showPriceLine: true,
  showPriceScale: true,
  showVolume: true,
  legendStyle: 'ultra_mini',
  chartBgGlow: true,
};

export function loadSavedAppearance() {
  try {
    const raw = localStorage.getItem(STORAGE_APPEARANCE_KEY);
    if (!raw) {
      return { ...DEFAULT_APPEARANCE };
    }
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_APPEARANCE, ...(parsed || {}) };
    merged.renderMode = normalizeRenderMode(merged.renderMode);
    return merged;
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function saveAppearance(appearance) {
  try {
    localStorage.setItem(STORAGE_APPEARANCE_KEY, JSON.stringify(appearance));
  } catch {
    // Ignore storage errors
  }
}

export function getThemeMeta(themeId) {
  return (
    THEME_OPTIONS.find((t) => t.id === themeId) ||
    THEME_OPTIONS.find((t) => t.id === 'light') ||
    THEME_OPTIONS[0]
  );
}

export function hexToRgba(hex, alpha = 0.25) {
  const clean = String(hex || '#059669').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(5, 150, 105, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

export function shiftHexBrightness(hex, amount = 0) {
  const clean = String(hex || '#059669').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return hex || '#059669';
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((num >> 16) & 255) + amount);
  const g = clamp(((num >> 8) & 255) + amount);
  const b = clamp((num & 255) + amount);
  return `rgb(${r}, ${g}, ${b})`;
}
