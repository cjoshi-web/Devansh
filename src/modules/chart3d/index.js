/**
 * Terminal 3D Market View Feature Module.
 *
 * Mounts an interactive Three.js 3D chart overlay inside `.chart-stage` backed by
 * the active pane's real live market data (symbol switches, 10s live polling,
 * new candle/Renko brick formation, bar replay steps, and all 15 color themes).
 * Reuses the app's exact 2D formatters, indicator legend values, and IST
 * timestamps so hovering any 3D candle or wickless Renko brick displays the
 * same data as 2D alongside full date and time.
 * Lazy-loads Three.js on first activation so initial terminal startup stays instant.
 */
import { hasWebGLSupport } from '../../core/motion3d.js';
import { formatRealTimestamp, findNearestBarByRealTime } from '../../core/format.js';
import { formatTimeframeCode, isIntradayTimeframe } from '../../core/timeframes.js';
import { formatPrice as format2DPrice, getCandlePointsDisplay } from '../ui/formatters.js';
import { getIndicatorDefinition } from '../indicators/index.js';

const NON_LINEAR_CHART_TYPES = new Set([
  'renko',
  'point_and_figure',
  'line_break',
  'kagi',
]);

const MAX_HUD_INDICATORS = 4;
const MAX_CARD_INDICATORS = 6;

function isSecondsTimeframe(tf) {
  return /^\d+s$/i.test(String(tf || '').trim());
}

function guessDecimals(bars) {
  if (!bars?.length) return 2;
  const last = Math.abs(Number(bars[bars.length - 1]?.close) || 0);
  if (last === 0) return 2;
  if (last < 1) return 4;
  return 2;
}

function resolveRealUnix(bar, realTimeMap) {
  if (!bar) return NaN;
  if (Number.isFinite(bar.realTime) && bar.realTime > 100000000) return bar.realTime;
  if (realTimeMap && typeof realTimeMap.get === 'function') {
    const mapped = realTimeMap.get(bar.time);
    if (Number.isFinite(mapped) && mapped > 100000000) return mapped;
  }
  if (Number.isFinite(bar.time) && bar.time > 100000000) return bar.time;
  return NaN;
}

function formatDayKey(unixSeconds) {
  if (!Number.isFinite(unixSeconds)) return '';
  return new Date(unixSeconds * 1000).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  });
}

function formatFullDateTime(unixSeconds, interval) {
  if (!Number.isFinite(unixSeconds)) return '';
  const date = new Date(unixSeconds * 1000);
  const datePart = date.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  if (!isIntradayTimeframe(interval || '30m')) {
    return datePart;
  }
  const timeOpts = {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  };
  if (isSecondsTimeframe(interval)) {
    timeOpts.second = '2-digit';
  }
  const timePart = date.toLocaleTimeString('en-IN', timeOpts);
  return `${datePart} · ${timePart} IST`;
}

function formatAxisDateTime(unixSeconds, interval) {
  if (!Number.isFinite(unixSeconds)) return '';
  const date = new Date(unixSeconds * 1000);
  if (!isIntradayTimeframe(interval || '30m')) {
    return date.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  const opts = {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  };
  if (isSecondsTimeframe(interval)) {
    opts.second = '2-digit';
  }
  return date.toLocaleString('en-IN', opts);
}

function formatTimeOnly(unixSeconds, includeSeconds = false) {
  if (!Number.isFinite(unixSeconds)) return '';
  const opts = {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  };
  if (includeSeconds) opts.second = '2-digit';
  return new Date(unixSeconds * 1000).toLocaleTimeString('en-IN', opts);
}

function formatDuration(seconds) {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  if (sec <= 0) return '';
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (hrs < 24) return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remHr = hrs % 24;
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`;
}

function formatVolume(vol) {
  const n = Number(vol);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return Math.round(n).toLocaleString('en-US');
}

function styleFromChartType(chartType) {
  if (chartType === 'renko') return 'renko';
  if (chartType === 'area_line') return 'terrain';
  return 'candles';
}

function formatRenkoModeSummary(snap, st, boxSize) {
  const sizeNum = Number(boxSize) || Number(snap?.boxSize) || 0;
  const renko = st?.renko;
  if (sizeNum <= 0) return 'Renko';
  if (!renko || snap?.chartType !== 'renko') {
    return `Renko · Brick ${format2DPrice(sizeNum)}`;
  }
  if (renko.boxMode === 'auto_vol') {
    const bpd = renko.autoBricksPerDay ?? 14;
    const lbl =
      renko.autoPreset === 'scalp'
        ? 'Scalp'
        : renko.autoPreset === 'swing'
          ? 'Swing'
          : renko.autoPreset === 'custom'
            ? 'Custom'
            : 'Intraday';
    return `Renko · Brick ${format2DPrice(sizeNum)} (Auto ${lbl} · ${bpd}B/d)`;
  }
  if (renko.boxMode === 'dr_devendra') {
    return `Renko · Brick ${format2DPrice(sizeNum)} (Dr. Devendra ÷${renko.devendraDivisor ?? 12})`;
  }
  if (renko.boxMode === 'fixed') {
    return `Renko · Brick ${format2DPrice(sizeNum)} (Fixed)`;
  }
  if (renko.boxMode === 'pct_ltp') {
    return `Renko · Brick ${format2DPrice(sizeNum)} (${renko.pctValue ?? 0.25}% LTP)`;
  }
  if (renko.boxMode === 'pct_compounding') {
    return `Renko · ${renko.pctValue ?? 0.25}% Compounding (~${format2DPrice(sizeNum)})`;
  }
  return `Renko · Brick ${format2DPrice(sizeNum)} (ATR ${renko.atrLength ?? 14})`;
}

function formatIndicatorEntry(instance, def, ord, total, valInfo) {
  if (!valInfo) return null;
  const label = `${def.shortName || def.name}${total > 1 ? ` #${ord}` : ''}`;
  const direction = valInfo.direction === 1 ? 1 : valInfo.direction === -1 ? -1 : 0;
  let valueText = '';
  let signalText = '';
  let color = '';

  if (
    instance.id === 'renko_zones' ||
    instance.id === 'renko_shadow_brick' ||
    instance.id === 'red_bar' ||
    instance.id === 'renko_reversal' ||
    instance.id === 'renko_breakout' ||
    instance.id === 'renko_smc'
  ) {
    valueText = valInfo.displayText || '';
  } else if (instance.id === 'renko_mtf_planner' && Number.isFinite(valInfo.value)) {
    signalText = valInfo.alignmentText || '';
    const parts = [`SL ${format2DPrice(valInfo.value)}`];
    if (Number.isFinite(valInfo.t1)) parts.push(`T1 ${format2DPrice(valInfo.t1)}`);
    valueText = parts.join(' · ');
  } else if (instance.id === 'renko_reversal_line' && Number.isFinite(valInfo.value)) {
    valueText = `Rev ${format2DPrice(valInfo.value)}`;
    signalText = direction === 1 ? 'BULL' : direction === -1 ? 'BEAR' : '';
    if (Number.isFinite(valInfo.contLevel)) {
      valueText += ` · Next ${format2DPrice(valInfo.contLevel)}`;
    }
  } else if (instance.id === 'swing_highway') {
    const fmt = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
    valueText = `M:${fmt(valInfo.mRsi)} W:${fmt(valInfo.wRsi)} D:${fmt(valInfo.dRsi)}`;
    signalText = valInfo.allPass ? 'PASS' : 'WAIT';
  } else if (instance.id === 'red_bar_bias') {
    signalText = valInfo.alignmentText || '';
    if (Number.isFinite(valInfo.value)) valueText = `Avg ${format2DPrice(valInfo.value)}`;
  } else if (instance.id === 'high_low' && Number.isFinite(valInfo.high) && Number.isFinite(valInfo.low)) {
    valueText = `H ${format2DPrice(valInfo.high)} · L ${format2DPrice(valInfo.low)}`;
  } else if (instance.id === 'cpr' && Number.isFinite(valInfo.pivot)) {
    const parts = [`P ${format2DPrice(valInfo.pivot)}`];
    if (Number.isFinite(valInfo.tc) && Number.isFinite(valInfo.bc)) {
      parts.push(`TC ${format2DPrice(valInfo.tc)}`, `BC ${format2DPrice(valInfo.bc)}`);
    }
    valueText = parts.join(' · ');
    color = valInfo.pivotColor || '';
  } else if (
    (instance.id === 'vwap' || instance.id === 'ema' || instance.id === 'anchored_vwap') &&
    Number.isFinite(valInfo.value)
  ) {
    valueText = format2DPrice(valInfo.value);
    if (instance.id === 'ema' && Number.isFinite(valInfo.ema2)) {
      valueText += ` / ${format2DPrice(valInfo.ema2)}`;
    }
    color = valInfo.color || '';
  } else if (
    (instance.id === 'rsi' || instance.id === 'adx' || instance.id === 'atr' || instance.id === 'obv') &&
    Array.isArray(valInfo.items)
  ) {
    valueText = valInfo.items
      .slice(0, 3)
      .map((it) => it.text)
      .filter(Boolean)
      .join(' · ');
  } else if (Number.isFinite(valInfo.value)) {
    valueText = format2DPrice(valInfo.value);
    signalText =
      instance.id === 'keep_it_simple' || instance.id === 'keep_it_simple_old'
        ? direction === 1
          ? 'BULL'
          : 'BEAR'
        : direction === 1
          ? 'BUY'
          : 'SELL';
  } else if (valInfo.displayText) {
    valueText = valInfo.displayText;
  }

  if (!valueText && !signalText) return null;
  return { label, valueText, signalText, direction, color };
}

function makeEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function isTouchOrCompact() {
  if (typeof window === 'undefined') return false;
  return window.innerWidth <= 768 || Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
}

export function createChart3DModule(terminalApp) {
  let isOpen = false;
  let isAuthenticated = false;
  let dockCollapsed = false;
  let sceneCtrl = null;
  let loadingPromise = null;
  let lastSnapshot = null;
  let lastChartType = '';
  let lastSymbol = '';
  let lastCardKey = '';
  let lastHoveredKey = '';

  const compactInit = isTouchOrCompact();
  let currentStyle = 'candles';
  let currentPreset = compactInit ? 'latest' : 'hero';
  let autoOrbit = !compactInit;
  let panMode = false;
  let hasPickedPreset = false;
  let hasToggledOrbit = false;
  let showTrend = true;
  let showVolume = true;
  let showLevels = false;

  const getEls = () => ({
    overlay: document.getElementById('terminal-3d-overlay'),
    mount: document.getElementById('terminal-3d-mount'),
    fallback: document.getElementById('terminal-3d-fallback'),
    hoverCard: document.getElementById('t3d-hover-card'),
    hoverTime: document.getElementById('t3d-hover-time'),
    hoverPrice: document.getElementById('t3d-hover-price'),
    btnToggle: document.getElementById('btn-view-3d'),
    btnMobile: document.getElementById('mob-more-3d'),
    btnClose: document.getElementById('t3d-btn-close'),
    btnFallbackClose: document.getElementById('t3d-fallback-close'),
    dockWrap: document.getElementById('t3d-dock-wrap'),
    btnCollapse: document.getElementById('t3d-dock-toggle'),
    explodeInput: document.getElementById('t3d-explode'),
    hud: document.getElementById('t3d-hud'),
    hudSymbol: document.getElementById('t3d-hud-symbol'),
    hudMeta: document.getElementById('t3d-hud-meta'),
    hudTime: document.getElementById('t3d-hud-time'),
    hudPrice: document.getElementById('t3d-hud-price'),
    hudChange: document.getElementById('t3d-hud-change'),
    hudPts: document.getElementById('t3d-hud-pts'),
    hudOhlc: document.getElementById('t3d-hud-ohlc'),
    hudIndicators: document.getElementById('t3d-hud-indicators'),
    chartGrid: document.getElementById('chart-grid'),
  });

  function readSnapshotFromTerminal() {
    if (lastSnapshot && (lastSnapshot.bars?.length || lastSnapshot.rawCandles?.length || lastSnapshot.renkoBars?.length)) {
      return lastSnapshot;
    }
    const pane = terminalApp?.getActivePane?.();
    const st = terminalApp?.getState?.();
    if (!pane) return null;
    const bars = pane.renderedBars?.length ? pane.renderedBars : pane.rawCandles || [];
    return {
      symbol: pane.symbol,
      name: pane.meta?.name || pane.symbol || 'MARKET',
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
      appearance: st?.appearance || null,
    };
  }

  function pickBarsForStyle(snap, style) {
    if (!snap) return { source: [], precomputedRenko: false };
    if (style === 'renko') {
      if (snap.renkoBars?.length) return { source: snap.renkoBars, precomputedRenko: true };
      return { source: snap.bars || snap.rawCandles || [], precomputedRenko: snap.chartType === 'renko' };
    }
    if (NON_LINEAR_CHART_TYPES.has(snap.chartType) && snap.rawCandles?.length) {
      return { source: snap.rawCandles, precomputedRenko: false };
    }
    return {
      source: snap.bars?.length ? snap.bars : snap.rawCandles || [],
      precomputedRenko: false,
    };
  }

  function normalizeBars(snap, source, isRenkoStyle) {
    if (!source?.length) return [];
    const interval = snap.interval || '30m';
    const intraday = isIntradayTimeframe(interval);
    const rtMap = snap.realTimeMap;
    return source.map((b, idx) => {
      const open = Number(b.open ?? b.value ?? 0);
      const close = Number(b.close ?? b.value ?? 0);
      // Keep 3D Renko bricks strictly wickless
      const high = isRenkoStyle ? Math.max(open, close) : Number(b.high ?? Math.max(open, close));
      const low = isRenkoStyle ? Math.min(open, close) : Number(b.low ?? Math.min(open, close));
      const unix = resolveRealUnix(b, rtMap);
      const startUnix = Number.isFinite(b.startRealTime) && b.startRealTime > 100000000 ? b.startRealTime : NaN;
      const prevBar = idx > 0 ? source[idx - 1] : null;
      const prevClose = prevBar ? Number(prevBar.close ?? prevBar.value ?? 0) : NaN;
      const shortLabel = Number.isFinite(unix)
        ? formatRealTimestamp(unix, intraday, true)
        : (b.shortLabel || '');
      const fullLabel = Number.isFinite(unix)
        ? formatRealTimestamp(unix, intraday, false)
        : shortLabel;
      const axisLabel = Number.isFinite(unix) ? formatAxisDateTime(unix, interval) : fullLabel;
      const dateTimeLabel = Number.isFinite(unix) ? formatFullDateTime(unix, interval) : fullLabel;
      const dayLabel = intraday && Number.isFinite(unix) ? formatDayKey(unix) : '';
      return {
        open,
        high,
        low,
        close,
        prevClose,
        volume: Number(b.volume ?? 0),
        sourceTime: b.time,
        realTime: Number.isFinite(unix) ? unix : b.time,
        startRealTime: startUnix,
        durationSec: Number.isFinite(b.durationSec) ? b.durationSec : NaN,
        candleCount: Number.isFinite(b.candleCount) ? b.candleCount : NaN,
        boxSize: Number.isFinite(b.boxSize) ? b.boxSize : Number(snap.boxSize) || 0,
        shortLabel,
        fullLabel,
        axisLabel,
        dateTimeLabel,
        dayLabel,
      };
    });
  }

  function resolveIndicatorLookupTime(pane, bar, isRenkoStyle) {
    if (!pane || !bar) return undefined;
    const sameSeriesSpace =
      (isRenkoStyle && pane.chartType === 'renko') ||
      (!isRenkoStyle && !NON_LINEAR_CHART_TYPES.has(pane.chartType));
    if (sameSeriesSpace) {
      return bar.sourceTime ?? bar.time ?? bar.realTime;
    }
    const unix = resolveRealUnix(bar, pane.realTimeMap);
    if (Number.isFinite(unix) && pane.renderedBars?.length) {
      const nearest = findNearestBarByRealTime(pane, unix);
      if (nearest && nearest.time != null) return nearest.time;
    }
    return bar.sourceTime ?? bar.time ?? bar.realTime;
  }

  function collectIndicatorRows(bar) {
    const pane = terminalApp?.getActivePane?.();
    const st = terminalApp?.getState?.();
    const activeIndicators = st?.activeIndicators;
    const indicatorManager = pane?.indicatorManager;
    if (!pane || !indicatorManager || !Array.isArray(activeIndicators) || activeIndicators.length === 0) {
      return [];
    }

    const defTotals = new Map();
    for (const inst of activeIndicators) {
      if (inst?.visible === false) continue;
      defTotals.set(inst.id, (defTotals.get(inst.id) || 0) + 1);
    }

    const defOrdinals = new Map();
    const lookupTime = bar ? resolveIndicatorLookupTime(pane, bar, currentStyle === 'renko') : undefined;
    const rows = [];

    for (const instance of activeIndicators) {
      if (!instance || instance.visible === false) continue;
      const def = getIndicatorDefinition(instance.id);
      if (!def) continue;
      const instanceKey = instance.instanceId || instance.id;
      const ord = (defOrdinals.get(instance.id) || 0) + 1;
      defOrdinals.set(instance.id, ord);
      const valInfo = indicatorManager.getLegendValue(instanceKey, lookupTime);
      const entry = formatIndicatorEntry(instance, def, ord, defTotals.get(instance.id) || 1, valInfo);
      if (entry) rows.push(entry);
    }
    return rows;
  }

  function renderIndicatorList(container, rows, maxVisible, rowClass) {
    if (!container) return;
    container.replaceChildren();
    if (!rows.length) {
      container.classList.add('hidden');
      return;
    }
    container.classList.remove('hidden');
    const slice = rows.slice(0, maxVisible);
    for (const item of slice) {
      const row = makeEl('div', rowClass);
      const dotCls = item.direction === 1 ? 'is-up' : item.direction === -1 ? 'is-down' : '';
      const dot = makeEl('span', `c3d-ind-dot ${dotCls}`.trim());
      if (!dotCls && item.color) dot.style.backgroundColor = item.color;
      row.appendChild(dot);

      row.appendChild(makeEl('span', 'c3d-ind-name', item.label));

      const valWrap = makeEl('span', 'c3d-ind-values');
      const dirCls = item.direction === 1 ? 'val-up' : item.direction === -1 ? 'val-down' : '';
      if (item.valueText) {
        const valEl = makeEl('span', `c3d-ind-val ${item.color ? '' : dirCls}`.trim(), item.valueText);
        if (item.color) valEl.style.color = item.color;
        valWrap.appendChild(valEl);
      }
      if (item.signalText) {
        const sigEl = makeEl('span', `c3d-ind-sig ${dirCls}`.trim(), item.signalText);
        valWrap.appendChild(sigEl);
      }
      row.appendChild(valWrap);
      container.appendChild(row);
    }
    if (rows.length > maxVisible) {
      container.appendChild(makeEl('div', 'c3d-ind-more', `+${rows.length - maxVisible} more`));
    }
  }

  function renderOhlcRow(container, bar, includeVolume) {
    if (!container) return;
    container.replaceChildren();
    if (!bar) return;
    const isUp = Number(bar.close) >= Number(bar.open);
    const valCls = isUp ? 'val-up' : 'val-down';
    const items = [
      ['O', bar.open],
      ['H', bar.high],
      ['L', bar.low],
      ['C', bar.close],
    ];
    for (const [label, num] of items) {
      const span = makeEl('span', 'c3d-ohlc-item');
      span.appendChild(document.createTextNode(`${label} `));
      span.appendChild(makeEl('strong', valCls, format2DPrice(Number(num))));
      container.appendChild(span);
    }
    const ptsInfo = getCandlePointsDisplay(bar);
    if (ptsInfo) {
      const ptsSpan = makeEl('span', 'c3d-ohlc-item c3d-ohlc-pts');
      ptsSpan.appendChild(document.createTextNode('Pts '));
      ptsSpan.appendChild(makeEl('strong', ptsInfo.cls, ptsInfo.text));
      container.appendChild(ptsSpan);
    }
    if (includeVolume) {
      const volText = formatVolume(bar.volume);
      if (volText) {
        const volSpan = makeEl('span', 'c3d-ohlc-item');
        volSpan.appendChild(document.createTextNode('Vol '));
        volSpan.appendChild(makeEl('strong', 'c3d-ohlc-vol', volText));
        container.appendChild(volSpan);
      }
    }
  }

  function computeBarDateTime(bar, snap) {
    if (!bar) return '';
    if (bar.dateTimeLabel) return bar.dateTimeLabel;
    const unix = resolveRealUnix(bar, snap?.realTimeMap);
    if (Number.isFinite(unix)) return formatFullDateTime(unix, snap?.interval || '30m');
    return bar.fullLabel || bar.shortLabel || '';
  }

  function computeAxisDateTime(bar, snap) {
    if (!bar) return '';
    if (bar.axisLabel) return bar.axisLabel;
    const unix = resolveRealUnix(bar, snap?.realTimeMap);
    if (Number.isFinite(unix)) return formatAxisDateTime(unix, snap?.interval || '30m');
    return bar.fullLabel || bar.shortLabel || '';
  }

  function computeRenkoSpanLine(bar, interval) {
    if (currentStyle !== 'renko' || !bar) return '';
    const parts = [];
    const includeSec = isSecondsTimeframe(interval);
    if (
      isIntradayTimeframe(interval || '30m') &&
      Number.isFinite(bar.startRealTime) &&
      Number.isFinite(bar.realTime) &&
      bar.startRealTime !== bar.realTime
    ) {
      parts.push(`${formatTimeOnly(bar.startRealTime, includeSec)} → ${formatTimeOnly(bar.realTime, includeSec)}`);
    }
    const dur = formatDuration(bar.durationSec);
    if (dur) parts.push(dur);
    if (Number.isFinite(bar.candleCount) && bar.candleCount > 0) {
      parts.push(`${bar.candleCount} ${bar.candleCount === 1 ? 'candle' : 'candles'}`);
    }
    return parts.join(' · ');
  }

  function getBarKey(bar) {
    if (!bar) return '';
    return `${bar.sourceTime ?? bar.realTime ?? bar.shortLabel ?? ''}::${bar.open}::${bar.high}::${bar.low}::${bar.close}::${currentStyle}`;
  }

  function hideAllHoverOverlays() {
    const { hoverCard, hoverTime, hoverPrice, hud } = getEls();
    hoverCard?.classList.add('hidden');
    hoverTime?.classList.add('hidden');
    hoverPrice?.classList.add('hidden');
    hud?.classList.remove('is-hovering');
    lastCardKey = '';
    lastHoveredKey = '';
  }

  function buildHoverCardContent(card, bar, snap, indicatorRows) {
    card.replaceChildren();
    const open = Number(bar.open);
    const high = Number(bar.high ?? Math.max(open, Number(bar.close)));
    const low = Number(bar.low ?? Math.min(open, Number(bar.close)));
    const close = Number(bar.close);
    const isUp = close >= open;
    const valCls = isUp ? 'val-up' : 'val-down';
    const interval = snap?.interval || '30m';

    card.classList.toggle('is-up', isUp);
    card.classList.toggle('is-down', !isUp);

    // Header: Full IST Date & Time + Direction/Points readout (matching 2D)
    const header = makeEl('div', 'c3d-hc-head');
    const dateText = computeBarDateTime(bar, snap) || (currentStyle === 'renko' ? 'Renko Brick' : 'Candle');
    header.appendChild(makeEl('div', 'c3d-hc-date', dateText));

    const ptsInfo = getCandlePointsDisplay(bar);
    if (ptsInfo) {
      const arrow = isUp ? '▲' : '▼';
      header.appendChild(makeEl('div', `c3d-hc-pts ${ptsInfo.cls}`, `${arrow} ${ptsInfo.text}`));
    }
    card.appendChild(header);

    // Optional Renko brick formation span (start -> end time, duration, candle count)
    const spanLine = computeRenkoSpanLine(bar, interval);
    if (spanLine) {
      card.appendChild(makeEl('div', 'c3d-hc-span', spanLine));
    }

    // OHLC 2x2 grid (matching 2D exact values & colors)
    const grid = makeEl('div', 'c3d-hc-ohlc');
    const ohlcPairs = [
      ['O', open],
      ['H', high],
      ['L', low],
      ['C', close],
    ];
    for (const [label, val] of ohlcPairs) {
      const cell = makeEl('div', 'c3d-hc-cell');
      cell.appendChild(makeEl('span', 'c3d-hc-lbl', label));
      cell.appendChild(makeEl('span', `c3d-hc-val ${valCls}`, format2DPrice(val)));
      grid.appendChild(cell);
    }
    card.appendChild(grid);

    // Key metrics: Change (diff & %), Brick Size (Renko), Volume (when available)
    const refPrice =
      currentStyle !== 'renko' && Number.isFinite(bar.prevClose) && bar.prevClose > 0
        ? bar.prevClose
        : open;
    const chgDiff = close - refPrice;
    const chgPct = refPrice > 0 ? (chgDiff / refPrice) * 100 : 0;
    const chgUp = chgDiff >= 0;
    const chgSign = chgUp ? '+' : '';

    const meta = makeEl('div', 'c3d-hc-meta');
    const addMetaRow = (label, value, extraCls = '') => {
      const row = makeEl('div', 'c3d-hc-row');
      row.appendChild(makeEl('span', 'c3d-hc-lbl', label));
      row.appendChild(makeEl('span', `c3d-hc-val ${extraCls}`.trim(), value));
      meta.appendChild(row);
    };

    addMetaRow(
      'Change',
      `${chgSign}${format2DPrice(chgDiff)} (${chgSign}${chgPct.toFixed(2)}%)`,
      chgUp ? 'val-up' : 'val-down'
    );

    if (currentStyle === 'renko') {
      const bSize = Number(bar.boxSize) || Number(snap?.boxSize) || Math.abs(close - open);
      if (bSize > 0) {
        addMetaRow('Brick Size', format2DPrice(bSize));
      }
    }

    const volText = formatVolume(bar.volume);
    if (volText) {
      addMetaRow('Volume', volText);
    }

    card.appendChild(meta);

    // Active visible indicator values at this exact bar (matching 2D)
    if (indicatorRows.length > 0) {
      const indWrap = makeEl('div', 'c3d-hc-indicators');
      renderIndicatorList(indWrap, indicatorRows, MAX_CARD_INDICATORS, 'c3d-ind-row');
      card.appendChild(indWrap);
    }
  }

  function positionHoverCard(card, overlay, hud, dockWrap, screenPos) {
    const maxW = overlay.clientWidth || 320;
    const maxH = overlay.clientHeight || 400;
    const cardW = card.offsetWidth || 236;
    const cardH = card.offsetHeight || 168;
    const dockH = dockWrap ? dockWrap.offsetHeight + 22 : 96;
    const pad = 12;

    if (maxW <= 600) {
      const hudBottom = hud ? hud.offsetTop + hud.offsetHeight + 8 : 96;
      const left = Math.max(8, Math.min(maxW - cardW - 8, (maxW - cardW) * 0.5));
      const top = Math.max(8, Math.min(maxH - dockH - cardH, hudBottom));
      card.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      return;
    }

    const anchorX = Number.isFinite(screenPos.pointerX) ? screenPos.pointerX : screenPos.x;
    const anchorY = Number.isFinite(screenPos.pointerY) ? screenPos.pointerY : screenPos.y;
    const gap = 18;

    let left = anchorX + gap;
    if (left + cardW > maxW - pad) {
      left = anchorX - cardW - gap;
    }
    left = Math.max(pad, Math.min(maxW - cardW - pad, left));

    let top = anchorY - cardH * 0.42;
    const maxTop = Math.max(pad, maxH - dockH - cardH);
    top = Math.max(pad, Math.min(maxTop, top));

    // Avoid overlapping the top-left HUD card when cursor is near the left edge
    if (hud) {
      const hudRight = hud.offsetLeft + hud.offsetWidth + 10;
      const hudBottom = hud.offsetTop + hud.offsetHeight + 10;
      if (left < hudRight && top < hudBottom) {
        if (hudRight + cardW + pad <= maxW) {
          left = hudRight;
        } else {
          top = Math.min(maxTop, hudBottom);
        }
      }
    }

    card.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  }

  function updateHoverOverlays(bar, screenPos, snap, indicatorRows) {
    const { overlay, hoverCard, hoverTime, hoverPrice, hud, dockWrap } = getEls();
    if (!overlay || !bar || !screenPos) {
      hideAllHoverOverlays();
      return;
    }

    const maxW = overlay.clientWidth || 320;
    const maxH = overlay.clientHeight || 400;
    const dockH = dockWrap ? dockWrap.offsetHeight + 18 : 92;

    // 1. Projected Date & Time tag on front 3D time-axis rail
    if (hoverTime) {
      if (Number.isFinite(screenPos.axisX) && Number.isFinite(screenPos.axisY)) {
        const axisLabel = computeAxisDateTime(bar, snap);
        if (axisLabel) {
          hoverTime.textContent = axisLabel;
          hoverTime.classList.remove('hidden');
          const chipW = hoverTime.offsetWidth || 108;
          const clampedX = Math.max(chipW * 0.5 + 8, Math.min(maxW - chipW * 0.5 - 8, screenPos.axisX));
          const clampedY = Math.max(68, Math.min(maxH - dockH - 12, screenPos.axisY));
          hoverTime.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        } else {
          hoverTime.classList.add('hidden');
        }
      } else {
        hoverTime.classList.add('hidden');
      }
    }

    // 2. Projected Close Price tag at right edge of horizontal hover crosshair line
    if (hoverPrice) {
      if (Number.isFinite(screenPos.priceAxisX) && Number.isFinite(screenPos.priceAxisY)) {
        const isUp = Number(bar.close) >= Number(bar.open);
        hoverPrice.textContent = format2DPrice(Number(bar.close));
        hoverPrice.classList.toggle('is-up', isUp);
        hoverPrice.classList.toggle('is-down', !isUp);
        hoverPrice.classList.remove('hidden');
        const pw = hoverPrice.offsetWidth || 68;
        const px = Math.max(pw * 0.5 + 8, Math.min(maxW - pw * 0.5 - 8, screenPos.priceAxisX));
        const py = Math.max(56, Math.min(maxH - dockH - 18, screenPos.priceAxisY));
        hoverPrice.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
      } else {
        hoverPrice.classList.add('hidden');
      }
    }

    // 3. Floating 2D-matching hover tooltip card (rebuild only when bar changes)
    if (hoverCard) {
      const key = getBarKey(bar);
      if (key !== lastCardKey) {
        buildHoverCardContent(hoverCard, bar, snap, indicatorRows);
        lastCardKey = key;
      }
      hoverCard.classList.remove('hidden');
      positionHoverCard(hoverCard, overlay, hud, dockWrap, screenPos);
    }
  }

  function updateHud(snap, hoveredBar = null, precomputedIndicators = null) {
    const {
      hud,
      hudSymbol,
      hudMeta,
      hudTime,
      hudPrice,
      hudChange,
      hudPts,
      hudOhlc,
      hudIndicators,
    } = getEls();
    if (!snap) return;

    const st = terminalApp?.getState?.();
    const { source } = pickBarsForStyle(snap, currentStyle);
    const active = hoveredBar || source[source.length - 1];
    const isHovering = Boolean(hoveredBar);
    const tfCode = formatTimeframeCode(snap.interval || '');
    const modeTag =
      currentStyle === 'renko'
        ? formatRenkoModeSummary(snap, st, active?.boxSize || snap.boxSize)
        : currentStyle === 'terrain'
          ? 'Terrain'
          : 'Candles';

    hud?.classList.toggle('is-hovering', isHovering);

    if (hudSymbol) hudSymbol.textContent = snap.name || snap.symbol || 'Chart';
    if (hudMeta) {
      hudMeta.textContent = [snap.exchange, tfCode, modeTag].filter(Boolean).join(' · ');
    }

    if (!active) {
      if (hudTime) {
        hudTime.textContent = '';
        hudTime.classList.add('hidden');
      }
      if (hudPrice) hudPrice.textContent = 'Loading…';
      if (hudChange) hudChange.textContent = '';
      if (hudPts) hudPts.textContent = '';
      if (hudOhlc) hudOhlc.textContent = 'Waiting for live market feed';
      hudIndicators?.classList.add('hidden');
      return;
    }

    const displayPrice = isHovering
      ? Number(active.close)
      : Number.isFinite(snap.regularMarketPrice) && snap.regularMarketPrice > 0
        ? Number(snap.regularMarketPrice)
        : Number(active.close);
    const prevRef =
      Number.isFinite(snap.previousClose) && snap.previousClose > 0
        ? Number(snap.previousClose)
        : Number(source[0]?.open) || Number(active.open) || displayPrice;
    const diff = displayPrice - prevRef;
    const pct = prevRef > 0 ? (diff / prevRef) * 100 : 0;
    const isUp = diff >= 0;
    const sign = isUp ? '+' : '';
    const valCls = isUp ? 'val-up' : 'val-down';

    if (hudPrice) {
      hudPrice.textContent = format2DPrice(displayPrice);
      hudPrice.className = `c3d-hud-price ${valCls}`;
    }
    if (hudChange) {
      hudChange.textContent = `${sign}${format2DPrice(diff)} (${sign}${pct.toFixed(2)}%)`;
      hudChange.className = `c3d-hud-change ${valCls}`;
    }

    // Clamp Renko OHLC to wickless body on idle raw snapshot objects too
    const displayBar =
      currentStyle === 'renko'
        ? {
            ...active,
            high: Math.max(Number(active.open), Number(active.close)),
            low: Math.min(Number(active.open), Number(active.close)),
          }
        : active;

    const ptsInfo = getCandlePointsDisplay(displayBar);
    if (hudPts) {
      if (ptsInfo) {
        hudPts.textContent = `· ${ptsInfo.text}`;
        hudPts.className = `c3d-hud-pts ${ptsInfo.cls}`;
      } else {
        hudPts.textContent = '';
        hudPts.className = 'c3d-hud-pts';
      }
    }

    if (hudTime) {
      const dtText = computeBarDateTime(active, snap);
      if (dtText) {
        hudTime.textContent = dtText;
        hudTime.classList.remove('hidden');
      } else {
        hudTime.textContent = '';
        hudTime.classList.add('hidden');
      }
    }

    renderOhlcRow(hudOhlc, displayBar, true);

    const indicatorRows = precomputedIndicators ?? collectIndicatorRows(active);
    renderIndicatorList(hudIndicators, indicatorRows, MAX_HUD_INDICATORS, 'c3d-ind-row');
  }

  function pushSnapshotToScene(snap, forceAnimate = undefined) {
    if (!sceneCtrl || !snap) return;
    const { source, precomputedRenko } = pickBarsForStyle(snap, currentStyle);
    const normalized = normalizeBars(snap, source, currentStyle === 'renko');
    const decimals = guessDecimals(normalized);
    const key = `${snap.symbol}::${snap.interval}::${currentStyle}::${snap.boxSize || 0}`;
    hideAllHoverOverlays();
    sceneCtrl.setData(normalized, {
      decimals,
      key,
      style: currentStyle,
      precomputedRenko,
      totalCount: source.length,
      appearance: snap.appearance,
      animate: forceAnimate,
    });
    if (lastHoveredKey === '') {
      updateHud(snap, null);
    }
  }

  function syncDockButtons() {
    document.querySelectorAll('[data-t3d-style]').forEach((btn) => {
      const active = btn.getAttribute('data-t3d-style') === currentStyle;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-t3d-cam]').forEach((btn) => {
      const active = btn.getAttribute('data-t3d-cam') === currentPreset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const setToggle = (attr, val) => {
      document.querySelectorAll(`[data-t3d-toggle="${attr}"]`).forEach((btn) => {
        btn.classList.toggle('is-active', val);
        btn.setAttribute('aria-pressed', val ? 'true' : 'false');
      });
    };
    setToggle('orbit', autoOrbit);
    setToggle('pan', panMode);
    setToggle('trend', showTrend);
    setToggle('volume', showVolume);
    setToggle('levels', showLevels);

    const { dockWrap, btnCollapse } = getEls();
    dockWrap?.classList.toggle('is-collapsed', dockCollapsed);
    if (btnCollapse) {
      btnCollapse.textContent = dockCollapsed ? '▴ Show Controls' : '▾ Hide Controls';
      btnCollapse.setAttribute('aria-expanded', dockCollapsed ? 'false' : 'true');
    }
  }

  async function ensureScene() {
    if (sceneCtrl) return sceneCtrl;
    if (loadingPromise) return loadingPromise;

    const { mount, fallback } = getEls();
    if (!mount || !hasWebGLSupport()) {
      fallback?.classList.remove('hidden');
      return null;
    }

    fallback?.classList.add('hidden');
    loadingPromise = import('./chart3dScene.js')
      .then(({ createChart3DScene }) => {
        if (!isOpen) return null;
        sceneCtrl = createChart3DScene(mount, {
          themeMode: 'terminal',
          initialStyle: currentStyle,
          initialPreset: currentPreset,
          autoOrbit,
          onHoverBar(bar, _idx, screenPos) {
            const snap = readSnapshotFromTerminal();
            if (!bar || !screenPos) {
              if (lastHoveredKey !== '') {
                hideAllHoverOverlays();
                updateHud(snap, null);
              }
              return;
            }
            const key = getBarKey(bar);
            if (key !== lastHoveredKey) {
              const indicatorRows = collectIndicatorRows(bar);
              lastHoveredKey = key;
              updateHud(snap, bar, indicatorRows);
              updateHoverOverlays(bar, screenPos, snap, indicatorRows);
            } else {
              updateHoverOverlays(bar, screenPos, snap, null);
            }
          },
          onContextLost() {
            hideAllHoverOverlays();
            getEls().fallback?.classList.remove('hidden');
          },
          onContextRestored() {
            getEls().fallback?.classList.add('hidden');
          },
        });
        if (sceneCtrl?.isSoftwareGl) {
          autoOrbit = false;
        }
        sceneCtrl?.setOverlays({ trend: showTrend, volume: showVolume, levels: showLevels });
        sceneCtrl?.setPanMode?.(panMode);
        syncDockButtons();
        return sceneCtrl;
      })
      .finally(() => {
        loadingPromise = null;
      });
    return loadingPromise;
  }

  async function open() {
    if (isOpen || !isAuthenticated) return;
    const { overlay, btnToggle, chartGrid } = getEls();
    if (!overlay) return;

    isOpen = true;
    overlay.classList.remove('hidden', 'is-closing');
    overlay.classList.add('is-open');
    hideAllHoverOverlays();
    chartGrid?.classList.add('is-3d-active');
    btnToggle?.classList.add('active');
    btnToggle?.setAttribute('aria-pressed', 'true');
    document.getElementById('mobile-more-menu')?.classList.add('hidden');

    const compactNow = isTouchOrCompact();
    if (!hasPickedPreset) {
      currentPreset = compactNow ? 'latest' : 'hero';
    }
    if (!hasToggledOrbit) {
      autoOrbit = !compactNow && !sceneCtrl?.isSoftwareGl;
    }

    const snap = readSnapshotFromTerminal();
    if (snap) {
      lastChartType = snap.chartType || '';
      lastSymbol = snap.symbol || '';
      currentStyle = styleFromChartType(snap.chartType);
    }
    syncDockButtons();
    updateHud(snap, null);

    const ctrl = await ensureScene();
    if (!isOpen || !ctrl) return;
    ctrl.resize();
    ctrl.refreshTheme(snap?.appearance || null);
    ctrl.setAutoOrbit(autoOrbit);
    ctrl.setPanMode?.(panMode);
    if (snap) pushSnapshotToScene(snap, true);
    if (!hasPickedPreset) {
      ctrl.setCameraPreset(currentPreset, true);
    }
    requestAnimationFrame(() => {
      ctrl.resize();
      ctrl.start();
    });
  }

  function close() {
    if (!isOpen) return;
    const { overlay, btnToggle, chartGrid } = getEls();
    isOpen = false;
    sceneCtrl?.stop();
    hideAllHoverOverlays();
    overlay?.classList.remove('is-open');
    overlay?.classList.add('hidden');
    chartGrid?.classList.remove('is-3d-active');
    btnToggle?.classList.remove('active');
    btnToggle?.setAttribute('aria-pressed', 'false');
  }

  function toggle() {
    if (isOpen) close();
    else open();
  }

  function init() {
    const { btnToggle, btnMobile, btnClose, btnFallbackClose, btnCollapse, explodeInput } = getEls();

    btnToggle?.addEventListener('click', toggle);
    btnMobile?.addEventListener('click', () => {
      document.getElementById('mobile-more-menu')?.classList.add('hidden');
      toggle();
    });
    btnClose?.addEventListener('click', close);
    btnFallbackClose?.addEventListener('click', close);

    btnCollapse?.addEventListener('click', () => {
      dockCollapsed = !dockCollapsed;
      syncDockButtons();
    });

    document.querySelectorAll('[data-t3d-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-t3d-style');
        if (!next || next === currentStyle) return;
        currentStyle = next;
        syncDockButtons();
        const snap = readSnapshotFromTerminal();
        if (snap && sceneCtrl) {
          pushSnapshotToScene(snap, true);
        } else {
          sceneCtrl?.setStyle(next);
        }
      });
    });

    document.querySelectorAll('[data-t3d-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cam = btn.getAttribute('data-t3d-cam');
        if (!cam) return;
        hasPickedPreset = true;
        currentPreset = cam;
        hideAllHoverOverlays();
        syncDockButtons();
        sceneCtrl?.setCameraPreset(cam);
      });
    });

    document.querySelectorAll('[data-t3d-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-t3d-toggle');
        if (key === 'orbit') {
          hasToggledOrbit = true;
          autoOrbit = !autoOrbit;
          sceneCtrl?.setAutoOrbit(autoOrbit);
        } else if (key === 'pan') {
          panMode = !panMode;
          sceneCtrl?.setPanMode?.(panMode);
        } else if (key === 'trend') {
          showTrend = !showTrend;
          sceneCtrl?.setOverlays({ trend: showTrend });
        } else if (key === 'volume') {
          showVolume = !showVolume;
          sceneCtrl?.setOverlays({ volume: showVolume });
        } else if (key === 'levels') {
          showLevels = !showLevels;
          sceneCtrl?.setOverlays({ levels: showLevels });
        }
        syncDockButtons();
      });
    });

    explodeInput?.addEventListener('input', (e) => {
      const val = Number(e.currentTarget.value) / 100;
      sceneCtrl?.setExplode(val);
    });

    window.addEventListener('devansh:chart-data', (e) => {
      const snap = e.detail;
      if (!snap) return;
      const chartTypeChanged = Boolean(lastChartType && snap.chartType && snap.chartType !== lastChartType);
      const symbolChanged = Boolean(lastSymbol && snap.symbol && snap.symbol !== lastSymbol);
      lastSnapshot = snap;
      lastChartType = snap.chartType || lastChartType;
      lastSymbol = snap.symbol || lastSymbol;

      if (chartTypeChanged && isOpen) {
        currentStyle = styleFromChartType(snap.chartType);
        syncDockButtons();
      }
      if (isOpen && sceneCtrl) {
        pushSnapshotToScene(snap, chartTypeChanged || symbolChanged ? true : undefined);
      } else if (isOpen) {
        updateHud(snap, null);
      }
    });

    window.addEventListener('devansh:theme-change', (e) => {
      const appearance = e.detail?.appearance || null;
      if (lastSnapshot && appearance) {
        lastSnapshot = { ...lastSnapshot, appearance };
      }
      if (sceneCtrl) {
        requestAnimationFrame(() => sceneCtrl?.refreshTheme(appearance));
      }
    });

    document.addEventListener('keydown', (e) => {
      if (!isAuthenticated) return;
      const tag = document.activeElement?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.altKey && e.key === '3') {
        e.preventDefault();
        toggle();
        return;
      }
      if (!isOpen || isTyping) return;
      if (e.key === 'h' || e.key === 'H') {
        dockCollapsed = !dockCollapsed;
        syncDockButtons();
      } else if (e.key === 'Escape') {
        const modalOpen = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
        if (!modalOpen) {
          close();
        }
      }
    });
  }

  return {
    id: 'chart3d',
    init,
    onAuthenticated() {
      isAuthenticated = true;
    },
    onLoggedOut() {
      isAuthenticated = false;
      close();
      if (sceneCtrl) {
        sceneCtrl.dispose();
        sceneCtrl = null;
      }
      lastSnapshot = null;
      lastChartType = '';
      lastSymbol = '';
      panMode = false;
      hasPickedPreset = false;
      hasToggledOrbit = false;
    },
    open,
    close,
    toggle,
    isOpen: () => isOpen,
  };
}
