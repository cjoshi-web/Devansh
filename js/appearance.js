/**
 * Devansh Theme, UI Surface & Candlestick Appearance Configuration
 *
 * Defines 6 modern color themes, 6 tactile UI Surface Styles (Neumorphism, Liquid Glass,
 * Claymorphism, Skeuomorphism, Aurora Mesh, Bento Grid), 4 Candlestick/Brick Render Styles
 * (Glossy 3D, Gradient, Neon Glow, Classic), Indicator Gloss/Gradient mode, and 7 palettes.
 */

export const STORAGE_APPEARANCE_KEY = 'devansh_appearance_v2';

export const THEME_OPTIONS = [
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
];

export const UI_STYLES = [
  { id: 'liquid_glass', name: 'Liquid Glass', subtitle: 'Blur, specular reflections & fluid depth' },
  { id: 'neumorphism', name: 'Neumorphism', subtitle: 'Soft UI extruded & pressed surfaces' },
  { id: 'claymorphism', name: 'Claymorphism', subtitle: 'Rounded 3D tactile highlights & shadows' },
  { id: 'skeuomorphism', name: 'Skeuomorphism', subtitle: 'Brushed metallic hardware & keycaps' },
  { id: 'aurora_mesh', name: 'Aurora Mesh', subtitle: 'Multi-color vibrant gradient backdrop' },
  { id: 'bento_grid', name: 'Bento Grid', subtitle: 'Clean modular tiles & layered elevation' },
  { id: 'spatial_vision', name: 'Spatial VisionOS', subtitle: '3D floating depth & ambient lighting' },
  { id: 'neobrutalism', name: 'Neobrutalism', subtitle: 'Bold colors, thick borders & hard shadows' },
  { id: 'minimal_bento', name: 'Minimalist Bento', subtitle: 'Crisp cards with thin hairline borders' },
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
  { id: 'candlesticks', label: 'Candlesticks' },
  { id: 'heikin_ashi', label: 'Heikin Ashi' },
  { id: 'hollow_candles', label: 'Hollow Candles' },
  { id: 'smoothed_ha', label: 'Smoothed HA' },
  { id: 'ohlc_bars', label: 'OHLC Bars' },
  { id: 'area_line', label: 'Gradient Area' },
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
  { id: 'glossy_gradient', label: 'Glossy & Gradient' },
  { id: 'neon_laser', label: 'Neon Laser' },
  { id: 'aurora_mist', label: 'Aurora Mist' },
  { id: 'frosted_hud', label: 'Frosted HUD' },
  { id: 'prism_hologram', label: 'Prism Holo' },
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
  { id: 'monochrome', label: 'Minimal Slate', up: '#e2e8f0', down: '#64748b' },
];

export const DEFAULT_APPEARANCE = {
  theme: 'light',
  uiStyle: 'liquid_glass',
  candleStyle: 'glossy',
  indicatorStyle: 'glossy_gradient',
  candlePreset: 'emerald_crimson',
  upColor: '#059669',
  downColor: '#e11d48',
  hollowUp: false,
  showWicks: true,
  showBorders: true,
  gridMode: 'both',                // 'both' | 'horz' | 'vert' | 'none'
  gridStyle: 'solid',              // 'solid' | 'dashed' | 'dotted'
  crosshairStyle: 'dashed',        // 'dashed' | 'dotted' | 'solid' | 'none'
  crosshairMagnet: false,
  showWatermark: true,
  showPriceLine: true,
  showVolume: true,
  legendStyle: 'minimal',          // 'minimal' | 'glass' | 'compact'
  chartBgGlow: true,
};

export function loadSavedAppearance() {
  try {
    const raw =
      localStorage.getItem(STORAGE_APPEARANCE_KEY) ||
      localStorage.getItem('devansh_appearance_v1');
    if (!raw) {
      const legacyTheme = localStorage.getItem('chartview_theme');
      if (legacyTheme === 'dark') {
        return {
          ...DEFAULT_APPEARANCE,
          theme: 'dark',
          upColor: '#10b981',
          downColor: '#f43f5e',
        };
      }
      return { ...DEFAULT_APPEARANCE };
    }
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_APPEARANCE, ...(parsed || {}) };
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
  return THEME_OPTIONS.find((t) => t.id === themeId) || THEME_OPTIONS[0];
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
