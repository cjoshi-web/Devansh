/**
 * Universal TradingView-Style Indicator Styling Engine
 *
 * Shared between IndicatorManager (2D canvas + LWC series + sub-panes) and the
 * Indicator Settings modal so EVERY indicator supports flexible line thickness,
 * line style (solid/dashed/dotted/large-dashed), line shape, opacity, zone
 * shading/borders, and clean label/marker/price-line visibility toggles.
 */

export const LINE_WIDTH_OPTIONS = [
  { value: 'auto', label: 'Auto', px: null },
  { value: 1, label: '1px', px: 1 },
  { value: 2, label: '2px', px: 2 },
  { value: 3, label: '3px', px: 3 },
  { value: 4, label: '4px', px: 4 },
];

export const LINE_STYLE_OPTIONS = [
  { value: 'auto', label: 'Auto', dash: null, title: 'Default indicator style' },
  { value: 0, label: 'Solid', dash: [], title: 'Solid line' },
  { value: 2, label: 'Dash', dash: [6, 4], title: 'Dashed line' },
  { value: 1, label: 'Dot', dash: [2, 2], title: 'Dotted line' },
  { value: 3, label: 'Long', dash: [10, 5], title: 'Large dashed line' },
];

export const ZONE_BORDER_OPTIONS = [
  { value: 'auto', label: 'Auto', dash: null, title: 'Default border style' },
  { value: 0, label: 'Solid', dash: [], title: 'Solid border' },
  { value: 2, label: 'Dash', dash: [6, 4], title: 'Dashed border' },
  { value: 1, label: 'Dot', dash: [2, 2], title: 'Dotted border' },
  { value: 'none', label: 'Off', dash: null, title: 'Hide zone border' },
];

export function getLineTypeOptions() {
  const opts = [
    { value: 'auto', label: 'Auto', title: 'Default plot shape' },
    { value: 0, label: 'Line', title: 'Standard straight segments' },
    { value: 1, label: 'Step', title: 'Step line' },
  ];
  const hasCurved =
    typeof window === 'undefined' ||
    window.LightweightCharts?.LineType?.Curved !== undefined ||
    window.LightweightCharts?.LineType === undefined;
  if (hasCurved) {
    opts.push({ value: 2, label: 'Curve', title: 'Smooth curved line' });
  }
  return opts;
}

/**
 * Clean-by-default overrides for indicators whose built-in canvas output adds
 * noisy captions, mystery midlines, or full-width text price lines. Every one
 * remains 100% toggleable back ON inside the indicator's Style tab.
 */
export const CLEAN_DEFAULT_INDICATORS = {
  red_bar: { showLabels: false, showZoneMid: false, showPriceLines: false },
  red_bar_bias: { showLabels: false },
  renko_reversal: { showLabels: false, showZoneMid: false, showPriceLines: false },
  renko_reversal_line: { showLabels: false },
  renko_zones: { showLabels: false },
  renko_breakout: { showLabels: false, showPriceLines: false },
  renko_smc: { showLabels: false },
  renko_mtf_planner: { showLabels: false },
  renko_shadow_brick: { showLabels: false, keepShadowBoxLabels: true },
  high_low: { showLabels: false },
  cpr: { showLabels: false },
  levels: { showLabels: true },
};

export function lineStyleToDash(style) {
  const code = normalizeLineStyleValue(style);
  if (code === 1) return [2, 2.5];
  if (code === 2) return [6, 4];
  if (code === 3) return [10, 5];
  if (code === 4) return [2, 6];
  return [];
}

export function normalizeLineStyleValue(val) {
  if (val === null || val === undefined || val === '' || val === 'auto') return null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    const n = Math.round(val);
    return n >= 0 && n <= 4 ? n : null;
  }
  const s = String(val).trim().toLowerCase();
  if (s === '0' || s === 'solid') return 0;
  if (s === '1' || s === 'dotted' || s === 'dot') return 1;
  if (s === '2' || s === 'dashed' || s === 'dash') return 2;
  if (s === '3' || s === 'large_dashed' || s === 'largedashed' || s === 'long') return 3;
  if (s === '4' || s === 'sparse_dotted' || s === 'sparsedotted') return 4;
  return null;
}

function parseColor(colorStr) {
  if (!colorStr || typeof colorStr !== 'string') return null;
  const trimmed = colorStr.trim();
  if (trimmed === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (trimmed.startsWith('#')) {
    const clean = trimmed.slice(1);
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean.length === 4
          ? clean
              .slice(0, 3)
              .split('')
              .map((c) => c + c)
              .join('')
          : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    if (!Number.isFinite(num)) return null;
    let a = 1;
    if (clean.length === 8) {
      const aNum = parseInt(clean.slice(6, 8), 16);
      if (Number.isFinite(aNum)) a = aNum / 255;
    }
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255, a };
  }
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(trimmed);
  if (m) {
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] != null ? Math.max(0, Math.min(1, Number(m[4]))) : 1,
    };
  }
  return null;
}

export function setColorAlpha(colorStr, alpha) {
  const parsed = parseColor(colorStr);
  if (!parsed) return colorStr;
  const clamped = Math.max(0, Math.min(1, Number(alpha)));
  return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${Number(clamped.toFixed(3))})`;
}

export function extractColorAlpha(colorStr) {
  const parsed = parseColor(colorStr);
  return parsed ? parsed.a : 1;
}

/**
 * Classifies any indicator schema field into 'Inputs' or 'Style' so even
 * legacy strategies (Elite Shikhar, Keep It Simple) that omit `tab` get a
 * clean, complete Style tab automatically.
 */
const STYLE_KEY_RE =
  /(color|colour|alpha|opacity|transp|linewidth|width|linestyle|dash|fill|shade|label|text|marker|signal|arrow|dot|badge|pill|hud|dashboard|table|legend|barcolor|candlecolor|bg|background|border|glow|aura|plot|midline|priceline)/i;
const INPUT_KEY_RE =
  /^(length|len|period|mult|factor|source|src|timeframe|tf\d*|interval|maType|method|mode|divisor|lookback|offset|shift|threshold|ratio|lowerRatio|upperRatio|deviation|bricks|box|atr|rsi|adx|ema|sma|vwap|target|tp\d+|sl|stop|sensitivity|max[A-Z]|min[A-Z]|use[A-Z]|enable[A-Z]|ignore[A-Z]|include[A-Z]|stop[A-Z]|hide[A-Z]|sync[A-Z]|auto[A-Z]|reverse|confirm|anchor|session|anchorDate|candleMode|resistanceCount|supportCount|ocLookback|comparison|stepDataSource|stepSrc|stepMode|stepSize|stepMult|stepDiv|renko)/i;

export function resolveFieldTab(field) {
  if (!field) return 'Inputs';
  if (field.tab === 'Style') return 'Style';
  if (field.tab === 'Inputs') return 'Inputs';
  if (field.tab) return 'Inputs'; // Extra tabs like 'MTF Timeframes' stay grouped inside Inputs
  if (field.type === 'color') return 'Style';
  const key = String(field.key || '');
  const label = String(field.label || '');
  if (INPUT_KEY_RE.test(key) && !/color|opacity|alpha|width|style|label/i.test(key)) {
    return 'Inputs';
  }
  if (field.type === 'boolean' && (/^(show|esShow|color|shade|highlight)/i.test(key) || /^show\s/i.test(label))) {
    return 'Style';
  }
  if (STYLE_KEY_RE.test(key)) return 'Style';
  return 'Inputs';
}

export function resolveFieldSection(field, fallback = 'General') {
  if (!field) return fallback;
  if (field.section) return String(field.section);
  if (field.group) return String(field.group);
  if (field.tab && field.tab !== 'Inputs' && field.tab !== 'Style') return String(field.tab);
  return fallback;
}

export function isWidthField(field) {
  if (!field || field.type !== 'number') return false;
  const key = String(field.key || '');
  if (/px$/i.test(key)) return false;
  const max = Number(field.max ?? 0);
  const min = Number(field.min ?? 0);
  return /width/i.test(key) && min >= 0.5 && max > 0 && max <= 6;
}

export function isLineStyleField(field) {
  if (!field || field.type !== 'select') return false;
  const key = String(field.key || '');
  if (!/linestyle|borderstyle/i.test(key)) return false;
  const opts = typeof field.options === 'function' ? field.options() : field.options || [];
  return Array.isArray(opts) && opts.length > 0 && opts.length <= 5;
}

export function isOpacityField(field) {
  if (!field || field.type !== 'number') return false;
  const key = String(field.key || '');
  const max = Number(field.max ?? 0);
  const min = Number(field.min ?? 0);
  if (!/(alpha|opacity|transp)/i.test(key)) return false;
  return (max > 0 && max <= 1 && min >= 0) || (max >= 10 && max <= 100 && min >= 0);
}

/**
 * Inspects an indicator's raw (pre-stripped) output + definition so the Style
 * tab renders only relevant controls and stays accurate even when labels,
 * midlines, or price lines are currently toggled off.
 */
export function inspectIndicatorCapabilities(def, rawOutput = null) {
  const schema = Array.isArray(def?.paramSchema) ? def.paramSchema : [];
  const defaults = def?.defaultParams || {};
  const keys = new Set([...schema.map((f) => f.key), ...Object.keys(defaults)]);
  const isOscillator = def?.pane === 'separate';

  const lines = Array.isArray(rawOutput?.lines) ? rawOutput.lines : [];
  const zones = Array.isArray(rawOutput?.zones) ? rawOutput.zones : [];
  const fills = Array.isArray(rawOutput?.fills) ? rawOutput.fills : [];
  const priceLines = Array.isArray(rawOutput?.priceLines) ? rawOutput.priceLines : [];
  const markers = Array.isArray(rawOutput?.markers) ? rawOutput.markers : [];
  const floatingLabels = Array.isArray(rawOutput?.floatingLabels) ? rawOutput.floatingLabels : [];

  const schemaHasShowLabels = keys.has('showLabels');
  const schemaHasShowPriceLines = keys.has('showPriceLines');
  const schemaHasShowMid = keys.has('showMeanLine') || keys.has('showZoneMidLine') || keys.has('esShowMid');
  const schemaHasShowMarkers =
    keys.has('showMarkers') ||
    keys.has('showSignals') ||
    keys.has('showBreakoutSignals') ||
    keys.has('showReversalSignals') ||
    keys.has('showFlipSignals') ||
    keys.has('showChochSignals');

  const rawHasZoneLabels = zones.some((z) => Boolean(z?.label && z.labelPos !== 'none'));
  const rawHasPriceLineTitles = priceLines.some((pl) => Boolean(pl?.title));
  const rawHasZoneMid = zones.some((z) => z?.showMid || Number.isFinite(z?.pMid));

  const cleanMeta = CLEAN_DEFAULT_INDICATORS[def?.id] || null;

  const hasLines =
    lines.length > 0 ||
    isOscillator ||
    keys.has('lineWidth') && !['red_bar', 'high_low', 'cpr'].includes(def?.id) ||
    keys.has('colorBySlope') ||
    ['ema', 'smart_ema', 'renko_ema', 'vwap', 'anchored_vwap', 'supertrend', 'renko_supertrend', 'smoothing_supertrend', 'rsi_50_step_line', 'ema_9_15_cloud', 'ema_10_smart_cloud', 'ema_200_channel', 'keep_it_simple', 'keep_it_simple_old', 'elite_shikhar', 'renko_reversal', 'renko_reversal_line', 'renko_mtf_planner'].includes(def?.id);

  const hasZones =
    zones.length > 0 ||
    keys.has('fillAlpha') ||
    keys.has('zoneOpacity') ||
    keys.has('obOpacity') ||
    keys.has('showZones') ||
    keys.has('showZoneFill') ||
    keys.has('showOrderBlocks') ||
    keys.has('showShadowBoxes') ||
    keys.has('showTargetZone') ||
    ['red_bar', 'cpr', 'high_low', 'levels', 'renko_reversal', 'renko_zones', 'renko_breakout', 'renko_smc', 'renko_mtf_planner', 'renko_shadow_brick', 'renko_reversal_line', 'elite_shikhar', 'keep_it_simple'].includes(def?.id);

  const hasFills =
    fills.length > 0 ||
    ['vwap', 'anchored_vwap', 'ema_9_15_cloud', 'ema_10_smart_cloud', 'ema_200_channel', 'supertrend', 'renko_supertrend', 'smoothing_supertrend', 'keep_it_simple', 'keep_it_simple_old', 'elite_shikhar'].includes(def?.id);

  const hasPriceLines =
    priceLines.length > 0 ||
    schemaHasShowPriceLines ||
    keys.has('showTradeLevels') ||
    keys.has('showEquilibrium') ||
    ['rsi', 'adx', 'red_bar', 'red_bar_bias', 'renko_reversal', 'renko_reversal_line', 'renko_breakout', 'renko_smc', 'renko_mtf_planner', 'renko_shadow_brick'].includes(def?.id);

  const hasMarkers = markers.length > 0 || schemaHasShowMarkers;

  const hasLabels =
    rawHasZoneLabels ||
    rawHasPriceLineTitles ||
    floatingLabels.length > 0 ||
    schemaHasShowLabels ||
    Boolean(cleanMeta) ||
    hasZones ||
    (hasPriceLines && !isOscillator);

  const hasZoneMid =
    rawHasZoneMid ||
    schemaHasShowMid ||
    ['red_bar', 'renko_reversal'].includes(def?.id);

  const schemaHasNativeLineWidth = schema.some((f) => f.key === 'lineWidth' && resolveFieldTab(f) === 'Style');
  const schemaHasNativeLineStyle = schema.some((f) => f.key === 'lineStyle' && resolveFieldTab(f) === 'Style');

  return {
    isOscillator,
    hasLines,
    hasZones,
    hasFills,
    hasPriceLines,
    hasMarkers,
    hasLabels,
    hasZoneMid,
    schemaHasShowLabels,
    schemaHasShowPriceLines,
    schemaHasShowMid,
    schemaHasShowMarkers,
    schemaHasNativeLineWidth,
    schemaHasNativeLineStyle,
    cleanMeta,
  };
}

export function getEffectiveCleanFlag(flagName, params, def, fallback = true) {
  const st = params?._style || {};
  if (typeof st[flagName] === 'boolean') return st[flagName];
  if (flagName === 'showLabels' && typeof params?.showLabels === 'boolean') return params.showLabels;
  if (flagName === 'showPriceLines' && typeof params?.showPriceLines === 'boolean') return params.showPriceLines;
  if (flagName === 'showZoneMid') {
    if (typeof params?.showMeanLine === 'boolean') return params.showMeanLine;
    if (typeof params?.showZoneMidLine === 'boolean') return params.showZoneMidLine;
  }
  const cleanMeta = CLEAN_DEFAULT_INDICATORS[def?.id];
  if (cleanMeta && typeof cleanMeta[flagName] === 'boolean') return cleanMeta[flagName];
  if (flagName === 'showLabels' && typeof def?.defaultParams?.showLabels === 'boolean') return def.defaultParams.showLabels;
  if (flagName === 'showPriceLines' && typeof def?.defaultParams?.showPriceLines === 'boolean') return def.defaultParams.showPriceLines;
  return fallback;
}

/**
 * Applies universal `_style` overrides cleanly to any indicator's calculate()
 * output (lines, zones, fills, priceLines, markers, floatingLabels) without
 * mutating the indicator's underlying calculation or legend data.
 */
export function applyUniversalStyle(rawOutput, params = {}, def = null) {
  if (!rawOutput || typeof rawOutput !== 'object') return rawOutput;
  const st = params?._style && typeof params._style === 'object' ? params._style : {};
  const isOscillator = def?.pane === 'separate';
  const cleanMeta = CLEAN_DEFAULT_INDICATORS[def?.id] || null;
  const caps = inspectIndicatorCapabilities(def, rawOutput);

  const overrideWidth =
    st.lineWidth !== undefined && st.lineWidth !== null && st.lineWidth !== 'auto' && Number.isFinite(Number(st.lineWidth))
      ? Math.max(1, Math.min(5, Number(st.lineWidth)))
      : null;
  const overrideLineStyle = normalizeLineStyleValue(st.lineStyle);
  const overrideLineType =
    st.lineType !== undefined && st.lineType !== null && st.lineType !== 'auto' && Number.isFinite(Number(st.lineType))
      ? Math.max(0, Math.min(2, Math.round(Number(st.lineType))))
      : null;
  const overrideLineOpacity =
    st.lineOpacity !== undefined && st.lineOpacity !== null && st.lineOpacity !== 'auto' && Number.isFinite(Number(st.lineOpacity))
      ? Math.max(0.15, Math.min(1, Number(st.lineOpacity)))
      : null;

  const overrideZoneOpacity =
    st.zoneOpacity !== undefined && st.zoneOpacity !== null && st.zoneOpacity !== 'auto' && Number.isFinite(Number(st.zoneOpacity))
      ? Math.max(0, Math.min(0.85, Number(st.zoneOpacity)))
      : null;
  const overrideZoneBorder =
    st.zoneBorderStyle === 'none'
      ? 'none'
      : normalizeLineStyleValue(st.zoneBorderStyle);

  const showLines = st.showLines !== false;
  const showZones = st.showZones !== false;
  const showFills = st.showFills !== false;
  const showMarkers = st.showMarkers !== false;
  const showLabels = isOscillator
    ? st.showLabels !== false
    : getEffectiveCleanFlag('showLabels', params, def, true);
  const showPriceLines =
    typeof st.showPriceLines === 'boolean'
      ? st.showPriceLines
      : typeof params?.showPriceLines === 'boolean'
        ? params.showPriceLines
        : true;
  const hasExplicitZoneMid = typeof st.showZoneMid === 'boolean';
  const showZoneMid = hasExplicitZoneMid ? st.showZoneMid : null;
  const hasExplicitAxis = typeof st.showAxisLabels === 'boolean';

  // 1. Lines
  let lines = Array.isArray(rawOutput.lines) ? rawOutput.lines : [];
  if (!showLines) {
    lines = [];
  } else if (lines.length > 0) {
    lines = lines.map((ln) => {
      const next = { ...ln };
      if (overrideWidth !== null) next.lineWidth = overrideWidth;
      if (overrideLineStyle !== null) next.lineStyle = overrideLineStyle;
      if (overrideLineType !== null) next.lineType = overrideLineType;
      if (overrideLineOpacity !== null && overrideLineOpacity < 1 && next.color) {
        next.color = setColorAlpha(next.color, overrideLineOpacity);
      }
      if (hasExplicitAxis) {
        next.lastValueVisible = st.showAxisLabels;
      } else if (!isOscillator && next.lastValueVisible === undefined) {
        next.lastValueVisible = false;
      }
      return next;
    });
  }

  // 2. Zones
  let zones = Array.isArray(rawOutput.zones) ? rawOutput.zones : [];
  if (!showZones) {
    zones = [];
  } else if (zones.length > 0) {
    zones = zones.map((z) => {
      const next = { ...z };
      if (overrideZoneOpacity !== null && next.fillColor) {
        if (overrideZoneOpacity <= 0.001) {
          next.fillColor = '';
        } else {
          const origA = extractColorAlpha(next.fillColor);
          const scaled = origA > 0 && origA <= 0.11 ? overrideZoneOpacity * 0.5 : overrideZoneOpacity;
          next.fillColor = setColorAlpha(next.fillColor, scaled);
        }
      }
      if (overrideZoneBorder === 'none') {
        next.lineColor = 'transparent';
        next.showBorder = false;
        next.showTop = false;
        next.showBot = false;
      } else if (overrideZoneBorder !== null) {
        next.dashPattern = lineStyleToDash(overrideZoneBorder);
        next.dashed = overrideZoneBorder !== 0;
      }
      if (overrideWidth !== null && next.lineColor && next.lineColor !== 'transparent') {
        next.lineWidth = Math.max(0.8, Math.min(4, overrideWidth));
      }
      if (showZoneMid !== null && (next.showMid !== undefined || Number.isFinite(next.pMid))) {
        next.showMid = showZoneMid;
      }
      if (!showLabels && next.label) {
        const keepMicroShadow =
          cleanMeta?.keepShadowBoxLabels &&
          next.isShadowBox &&
          st.showLabels !== false;
        if (!keepMicroShadow) {
          next.label = '';
          next.labelPos = 'none';
        }
      }
      return next;
    });
  }

  // 3. Band Fills
  let fills = Array.isArray(rawOutput.fills) ? rawOutput.fills : [];
  if (!showFills) {
    fills = [];
  } else if (overrideZoneOpacity !== null && fills.length > 0) {
    if (overrideZoneOpacity <= 0.001) {
      fills = [];
    } else {
      fills = fills.map((fill) => ({
        ...fill,
        points: Array.isArray(fill.points)
          ? fill.points.map((pt) =>
              pt && pt.color ? { ...pt, color: setColorAlpha(pt.color, overrideZoneOpacity) } : pt
            )
          : [],
      }));
    }
  }

  // 4. Price Lines
  let priceLines = Array.isArray(rawOutput.priceLines) ? rawOutput.priceLines : [];
  if (!showPriceLines) {
    priceLines = [];
  } else if (priceLines.length > 0) {
    priceLines = priceLines.map((pl) => {
      const next = { ...pl };
      if (overrideWidth !== null) next.lineWidth = Math.max(1, Math.min(4, overrideWidth));
      if (overrideLineStyle !== null && !isOscillator) {
        next.lineStyle = overrideLineStyle;
      } else if (overrideZoneBorder !== null && overrideZoneBorder !== 'none' && !isOscillator) {
        next.lineStyle = overrideZoneBorder;
      }
      if (!showLabels && !isOscillator) {
        next.title = '';
      }
      if (hasExplicitAxis) {
        next.axisLabelVisible = st.showAxisLabels;
      } else if (!isOscillator) {
        next.axisLabelVisible = false;
      }
      return next;
    });
  }

  // 5. Markers (preserve BUY/SELL/EXIT unless showMarkers is explicitly turned off)
  let markers = Array.isArray(rawOutput.markers) ? rawOutput.markers : [];
  if (!showMarkers) {
    markers = [];
  } else if (!showLabels && markers.length > 0) {
    markers = markers.map((m) => {
      const txt = String(m?.text || '').trim().toUpperCase();
      if (!txt || txt === 'BUY' || txt === 'SELL' || txt === 'EXIT') return m;
      return { ...m, text: '' };
    });
  }

  // 6. Floating Labels (only hidden when user explicitly disables showLabels or clean default is off)
  let floatingLabels = Array.isArray(rawOutput.floatingLabels) ? rawOutput.floatingLabels : [];
  if (!showLabels && floatingLabels.length > 0) {
    floatingLabels = [];
  }

  return {
    ...rawOutput,
    lines,
    zones,
    fills,
    priceLines,
    markers,
    floatingLabels,
    _caps: caps,
    _hasExplicitLineWidth: overrideWidth !== null,
  };
}

/**
 * Strips empty/'auto' entries from a `_style` object before saving so defaults
 * stay clean and compact.
 */
export function compactStyleOverrides(styleObj) {
  if (!styleObj || typeof styleObj !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(styleObj)) {
    if (v === undefined || v === null || v === '' || v === 'auto') continue;
    out[k] = v;
  }
  return out;
}
