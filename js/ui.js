/**
 * UI Controller:
 *   - Timeframe Favorite Strip & Full TradingView Dropdown + Custom Intervals
 *   - Stock Search Modal / Mobile Sheet
 *   - Indicators Configuration Modal / Mobile Sheet (including MTF + Custom Timeframes)
 *   - Chart & Renko Brick Size Settings Modal
 *   - TradingView Top-Left Legend Updates (XSS-safe DOM creation)
 */

import { ICONS } from './icons.js';
import { QUICK_SYMBOLS, searchSymbols, getFriendlySymbolName } from './api.js';
import { RENKO_AUTO_PRESETS } from './chartTypes.js';
import { MA_TYPE_OPTIONS } from '../indicators/kisMath.js';
import { AVAILABLE_INDICATORS, getIndicatorDefinition } from '../indicators/registry.js';
import {
  THEME_OPTIONS,
  UI_STYLES,
  ICON_PACKS,
  CHART_TYPES,
  CANDLE_STYLES,
  INDICATOR_STYLES,
  LEGEND_STYLES,
  CANDLE_PRESETS,
  RENDER_MODE_OPTIONS,
  normalizeRenderMode,
  getThemeMeta,
} from './appearance.js';
import {
  CUSTOM_UNITS,
  QUICK_TIMEFRAMES,
  STANDARD_TIMEFRAME_GROUPS,
  addCustomTimeframe,
  formatTimeframeCode,
  formatTimeframeLabel,
  getCustomTimeframes,
  getFavoriteTimeframes,
  removeCustomTimeframe,
  toggleFavoriteTimeframe,
} from './timeframes.js';
import {
  DEFAULT_SESSION_SETTINGS,
  GLOBAL_SESSION_DEFS,
  classifyAssetMarket,
} from './sessions.js';
import {
  requestNotificationPermission,
  sendTestPushNotification,
  getNotificationPermissionState,
  getNotificationPrefs,
  saveNotificationPrefs,
  getPushDiagnostics,
  subscribePermissionChanges,
} from './notifications.js';

export function formatPrice(value) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const decimals = abs >= 100 ? 2 : abs >= 1 ? 2 : 4;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function getCandlePointsDisplay(bar) {
  if (!bar || !Number.isFinite(bar.open) || !Number.isFinite(bar.close)) return null;
  const isUp = bar.close >= bar.open;
  const bodyDiff = bar.close - bar.open;
  const high = Number.isFinite(bar.high) ? bar.high : Math.max(bar.open, bar.close);
  const low = Number.isFinite(bar.low) ? bar.low : Math.min(bar.open, bar.close);
  const rangePts = Math.max(0, high - low);
  const isBox = Math.abs(rangePts - Math.abs(bodyDiff)) < 1e-6;
  const sign = bodyDiff >= 0 ? '+' : '';
  const text = isBox
    ? `${sign}${formatPrice(bodyDiff)} pts`
    : `${formatPrice(rangePts)} pts (${sign}${formatPrice(bodyDiff)})`;
  return {
    isUp,
    cls: isUp ? 'candle-pts-up' : 'candle-pts-down',
    rangePts,
    bodyDiff,
    text,
  };
}

export function createUIController(callbacks) {
  const modalBackdrop = document.getElementById('modal-backdrop');
  const modalSearch = document.getElementById('modal-search');
  const modalIndicators = document.getElementById('modal-indicators');
  const modalAppearance = document.getElementById('modal-appearance');
  const modalIndicatorSettings = document.getElementById('modal-indicator-settings');
  const modalSettings = document.getElementById('modal-settings');

  const searchInput = document.getElementById('symbol-search-input');
  const searchResultsEl = document.getElementById('search-results');
  const indicatorsSearchInput = document.getElementById('indicators-search-input');
  const indicatorsCategoriesEl = document.getElementById('indicators-categories');
  const indicatorsBodyEl = document.getElementById('indicators-modal-body');
  const appearanceBodyEl = document.getElementById('appearance-modal-body');
  const indicatorSettingsTitleEl = document.getElementById('indicator-settings-title');
  const indicatorSettingsTabsEl = document.getElementById('indicator-settings-tabs');
  const indicatorSettingsBodyEl = document.getElementById('indicator-settings-body');
  const indicatorSettingsFooterEl = document.getElementById('indicator-settings-footer');
  const settingsBodyEl = document.getElementById('settings-modal-body');

  let searchDebounce = null;
  let searchSeq = 0;
  let activeTimeframe = '30m';
  let activeIndicatorCategory = 'All';

  // Populate static inline SVG icons
  document.getElementById('icon-search').innerHTML = ICONS.search;
  document.getElementById('icon-symbol-chevron').innerHTML = ICONS.chevronDown;
  document.getElementById('icon-tf-chevron').innerHTML = ICONS.chevronDown;
  document.getElementById('icon-candles').innerHTML = ICONS.renko;
  document.getElementById('icon-type-chevron').innerHTML = ICONS.chevronDown;
  document.getElementById('icon-indicators').innerHTML = ICONS.indicators;
  document.getElementById('icon-settings').innerHTML = ICONS.settings;
  document.getElementById('icon-fit').innerHTML = ICONS.fit;
  document.getElementById('icon-refresh').innerHTML = ICONS.refresh;
  document.getElementById('icon-legend-chevron').innerHTML = ICONS.chevronDown;
  document.getElementById('modal-search-icon').innerHTML = ICONS.search;
  document.getElementById('indicators-search-icon').innerHTML = ICONS.search;

  const railIcons = {
    'icon-replay': ICONS.replay,
    'icon-layout': ICONS.layoutGrid,
    'icon-layout-chevron': ICONS.chevronDown,
    'icon-alerts': ICONS.bell,
    'icon-appearance': ICONS.palette,
    'icon-fullscreen': ICONS.fullscreen,
    'icon-exit-fullscreen': ICONS.fullscreenExit,
    'icon-pwa-install': ICONS.download,
    'icon-reset-devansh': ICONS.resetDevansh,
    'icon-mobile-more': ICONS.more,
    'mob-more-icon-replay': ICONS.replay,
    'mob-more-icon-layout': ICONS.layoutGrid,
    'mob-more-icon-alerts': ICONS.bell,
    'mob-more-icon-fit': ICONS.fit,
    'mob-more-icon-refresh': ICONS.refresh,
    'mob-more-icon-fullscreen': ICONS.fullscreen,
    'mob-more-icon-theme': ICONS.moon,
    'mob-more-icon-reset': ICONS.resetDevansh,
    'mob-icon-search': ICONS.search,
    'mob-icon-tf': ICONS.clock,
    'mob-icon-type': ICONS.renko,
    'mob-icon-indicators': ICONS.indicators,
    'mob-icon-settings': ICONS.sliders,
    'mob-icon-appearance': ICONS.palette,
    'menu-icon-renko': ICONS.renko,
    'menu-icon-auto-chart': ICONS.autoChart,
    'menu-icon-candles': ICONS.candles,
    'menu-icon-ha': ICONS.heikinAshi,
    'menu-icon-hollow': ICONS.hollowCandles,
    'menu-icon-smoothed-ha': ICONS.smoothedHa,
    'menu-icon-smoothed-chart': ICONS.smoothedChart,
    'menu-icon-ohlc': ICONS.ohlcBars,
    'menu-icon-area': ICONS.areaLine,
    'menu-icon-pnf': ICONS.pointAndFigure,
    'menu-icon-vol-candle': ICONS.volumeCandle,
    'menu-icon-footprint': ICONS.volumeFootprint,
    'menu-icon-exochart': ICONS.exochart,
    'menu-icon-svp': ICONS.sessionVolProfile,
    'menu-icon-tpo': ICONS.tpoProfile,
    'menu-icon-heatmap': ICONS.heatmap,
    'menu-icon-dom-heatmap': ICONS.domHeatmap,
    'menu-icon-line-break': ICONS.lineBreak,
    'menu-icon-kagi': ICONS.kagiChart,
  };
  for (const [id, svg] of Object.entries(railIcons)) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = svg;
  }

  document.querySelectorAll('.close-icon-slot').forEach((slot) => {
    slot.innerHTML = ICONS.close;
  });

  // Legend collapse toggle
  const chartLegendEl = document.querySelector('.chart-legend');
  const btnLegendCollapse = document.getElementById('btn-legend-collapse');
  btnLegendCollapse?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!chartLegendEl) return;
    const isCollapsed = chartLegendEl.classList.toggle('is-collapsed');
    btnLegendCollapse.setAttribute('aria-expanded', String(!isCollapsed));
  });

  function closeAllModals() {
    modalBackdrop.classList.add('hidden');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    modalSearch.classList.add('hidden');
    modalIndicators.classList.add('hidden');
    modalAppearance?.classList.add('hidden');
    modalIndicatorSettings.classList.add('hidden');
    modalSettings.classList.add('hidden');
    document.getElementById('modal-fib-settings')?.classList.add('hidden');
    document.getElementById('modal-text-settings')?.classList.add('hidden');
    window.dispatchEvent(new CustomEvent('tv:modals-closed'));
  }

  function openModal(targetModal) {
    modalSearch.classList.add('hidden');
    modalIndicators.classList.add('hidden');
    modalAppearance?.classList.add('hidden');
    modalIndicatorSettings.classList.add('hidden');
    modalSettings.classList.add('hidden');
    document.getElementById('modal-fib-settings')?.classList.add('hidden');
    document.getElementById('modal-text-settings')?.classList.add('hidden');

    modalBackdrop.classList.remove('hidden');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    targetModal.classList.remove('hidden');
  }

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) {
      closeAllModals();
    }
  });

  document.querySelectorAll('.modal-close').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });

  // =========================================================================
  // Timeframe Dropdown Popover + Custom Interval Creator
  // =========================================================================
  const btnTfMenu = document.getElementById('btn-tf-menu');
  const mobBtnTf = document.getElementById('mob-btn-tf');
  const tfDropdownMenu = document.getElementById('tf-dropdown-menu');
  const tfFavStrip = document.getElementById('tf-fav-strip');

  function closeTfMenu() {
    tfDropdownMenu.classList.add('hidden');
    btnTfMenu.setAttribute('aria-expanded', 'false');
    mobBtnTf?.setAttribute('aria-expanded', 'false');
  }

  function positionPopover(triggerEl, menuEl, menuWidth) {
    const rect = triggerEl.getBoundingClientRect();
    const isMobile = window.innerWidth <= 768;

    if (isMobile) {
      const isBottomTrigger = rect.top > window.innerHeight * 0.55;
      menuEl.style.left = '';
      menuEl.style.right = '';
      if (isBottomTrigger) {
        const bottomOffset = Math.max(12, window.innerHeight - rect.top + 8);
        menuEl.style.top = 'auto';
        menuEl.style.bottom = `${bottomOffset}px`;
        menuEl.classList.add('popover-up');
      } else {
        const topOffset = Math.max(52, rect.bottom + 8);
        menuEl.style.bottom = 'auto';
        menuEl.style.top = `${topOffset}px`;
        menuEl.classList.remove('popover-up');
      }
      return;
    }

    const openUpward = rect.bottom + 260 > window.innerHeight && rect.top > 240;
    const left = Math.max(10, Math.min(rect.left, window.innerWidth - menuWidth - 10));
    menuEl.style.left = `${left}px`;
    menuEl.style.right = 'auto';

    if (openUpward) {
      const bottomOffset = Math.max(10, window.innerHeight - rect.top + 8);
      menuEl.style.top = 'auto';
      menuEl.style.bottom = `${bottomOffset}px`;
      menuEl.classList.add('popover-up');
    } else {
      const topOffset = Math.max(52, Math.min(rect.bottom + 6, window.innerHeight - 320));
      menuEl.style.bottom = 'auto';
      menuEl.style.top = `${topOffset}px`;
      menuEl.classList.remove('popover-up');
    }
  }

  function buildCustomIntervalWidget(onCreated) {
    const box = document.createElement('div');
    box.className = 'custom-tf-box';

    const title = document.createElement('div');
    title.className = 'custom-tf-title';
    title.textContent = 'Add custom interval';
    box.appendChild(title);

    const row = document.createElement('div');
    row.className = 'custom-tf-row';

    const numInput = document.createElement('input');
    numInput.type = 'number';
    numInput.className = 'custom-tf-num';
    numInput.min = '1';
    numInput.max = '240';
    numInput.value = '7';
    numInput.setAttribute('aria-label', 'Custom interval number');

    const unitSelect = document.createElement('select');
    unitSelect.className = 'custom-tf-unit';
    unitSelect.setAttribute('aria-label', 'Custom interval unit');
    for (const u of CUSTOM_UNITS) {
      const opt = document.createElement('option');
      opt.value = u.value;
      opt.textContent = u.label;
      unitSelect.appendChild(opt);
    }

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'custom-tf-add';
    addBtn.textContent = 'Add';

    const errEl = document.createElement('div');
    errEl.className = 'custom-tf-error hidden';

    function submitCustom() {
      const res = addCustomTimeframe(numInput.value, unitSelect.value);
      if (!res.ok) {
        errEl.textContent = res.error;
        errEl.classList.remove('hidden');
        return;
      }
      errEl.classList.add('hidden');
      onCreated(res.value);
    }

    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      submitCustom();
    });
    numInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitCustom();
      }
    });

    row.appendChild(numInput);
    row.appendChild(unitSelect);
    row.appendChild(addBtn);
    box.appendChild(row);
    box.appendChild(errEl);

    return box;
  }

  function createMenuRow(value, label, code, isActive, removable = false) {
    const wrap = document.createElement('div');
    wrap.className = 'menu-item-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `menu-item tf-menu-item ${isActive ? 'active' : ''}`;
    btn.setAttribute('data-tf', value);
    btn.setAttribute('role', 'menuitem');

    const leftSpan = document.createElement('span');
    leftSpan.textContent = label;

    const rightSpan = document.createElement('span');
    rightSpan.className = 'menu-right';

    const codeSpan = document.createElement('span');
    codeSpan.className = 'menu-code';
    codeSpan.textContent = code;

    const checkSpan = document.createElement('span');
    checkSpan.className = 'menu-check';
    checkSpan.innerHTML = isActive ? ICONS.check : '';

    rightSpan.appendChild(codeSpan);
    rightSpan.appendChild(checkSpan);
    btn.appendChild(leftSpan);
    btn.appendChild(rightSpan);

    btn.addEventListener('click', () => {
      closeTfMenu();
      callbacks.onChangeTimeframe(value);
    });

    const isFav = getFavoriteTimeframes().includes(value);
    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = `tf-fav-star-btn ${isFav ? 'is-fav' : ''}`;
    favBtn.title = isFav ? `Unpin ${code} from top bar` : `Pin ${code} to top bar (Favorite)`;
    favBtn.setAttribute('aria-label', favBtn.title);
    favBtn.innerHTML = isFav ? ICONS.starFilled : ICONS.star;
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavoriteTimeframe(value);
      updateTimeframeUI(activeTimeframe);
    });

    wrap.appendChild(btn);
    wrap.appendChild(favBtn);

    if (removable) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'menu-del-btn';
      delBtn.title = `Remove ${code}`;
      delBtn.setAttribute('aria-label', `Remove custom timeframe ${code}`);
      delBtn.innerHTML = ICONS.close;
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeCustomTimeframe(value);
        if (getFavoriteTimeframes().includes(value)) {
          toggleFavoriteTimeframe(value);
        }
        if (activeTimeframe === value) {
          callbacks.onChangeTimeframe('30m');
        } else {
          updateTimeframeUI(activeTimeframe);
        }
      });
      wrap.appendChild(delBtn);
    }

    return wrap;
  }

  function renderTimeframeDropdown(currentInterval) {
    tfDropdownMenu.innerHTML = '';

    const handle = document.createElement('div');
    handle.className = 'popover-handle';
    handle.setAttribute('aria-hidden', 'true');
    tfDropdownMenu.appendChild(handle);

    const mobTitle = document.createElement('div');
    mobTitle.className = 'popover-mobile-title';
    mobTitle.textContent = 'Select Timeframe';
    tfDropdownMenu.appendChild(mobTitle);

    const favHint = document.createElement('div');
    favHint.className = 'tf-fav-hint';
    favHint.textContent = '★ Star timeframes to pin on top bar';
    tfDropdownMenu.appendChild(favHint);

    if (window.innerWidth <= 768) {
      const quickGrid = document.createElement('div');
      quickGrid.className = 'tf-quick-grid';
      for (const qTf of QUICK_TIMEFRAMES) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `tf-quick-chip ${qTf === currentInterval ? 'active' : ''}`;
        chip.textContent = formatTimeframeCode(qTf);
        chip.addEventListener('click', () => {
          closeTfMenu();
          callbacks.onChangeTimeframe(qTf);
        });
        quickGrid.appendChild(chip);
      }
      tfDropdownMenu.appendChild(quickGrid);

      const qDiv = document.createElement('div');
      qDiv.className = 'menu-divider';
      tfDropdownMenu.appendChild(qDiv);
    }

    STANDARD_TIMEFRAME_GROUPS.forEach((group, gIdx) => {
      if (gIdx > 0) {
        const div = document.createElement('div');
        div.className = 'menu-divider';
        tfDropdownMenu.appendChild(div);
      }

      const secLabel = document.createElement('div');
      secLabel.className = 'menu-section-label';
      secLabel.textContent = group.group;
      tfDropdownMenu.appendChild(secLabel);

      for (const item of group.items) {
        tfDropdownMenu.appendChild(
          createMenuRow(item.value, item.label, item.code, item.value === currentInterval, false)
        );
      }
    });

    const customs = getCustomTimeframes();
    if (customs.length > 0) {
      const div = document.createElement('div');
      div.className = 'menu-divider';
      tfDropdownMenu.appendChild(div);

      const secLabel = document.createElement('div');
      secLabel.className = 'menu-section-label';
      secLabel.textContent = 'Custom';
      tfDropdownMenu.appendChild(secLabel);

      for (const cVal of customs) {
        tfDropdownMenu.appendChild(
          createMenuRow(
            cVal,
            formatTimeframeLabel(cVal),
            formatTimeframeCode(cVal),
            cVal === currentInterval,
            true
          )
        );
      }
    }

    const bottomDiv = document.createElement('div');
    bottomDiv.className = 'menu-divider';
    tfDropdownMenu.appendChild(bottomDiv);

    const customWidget = buildCustomIntervalWidget((newTf) => {
      closeTfMenu();
      callbacks.onChangeTimeframe(newTf);
    });
    tfDropdownMenu.appendChild(customWidget);
  }

  function toggleTfMenuFrom(triggerEl) {
    closeChartTypeMenu();
    closeLayoutMenu?.();
    const isHidden = tfDropdownMenu.classList.contains('hidden');
    if (isHidden) {
      renderTimeframeDropdown(activeTimeframe);
      positionPopover(triggerEl, tfDropdownMenu, 254);
      tfDropdownMenu.classList.remove('hidden');
      triggerEl.setAttribute('aria-expanded', 'true');
    } else {
      closeTfMenu();
    }
  }

  btnTfMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleTfMenuFrom(btnTfMenu);
  });

  mobBtnTf?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleTfMenuFrom(mobBtnTf);
  });

  function updateTimeframeUI(interval) {
    activeTimeframe = interval;
    const code = formatTimeframeCode(interval);
    const favs = getFavoriteTimeframes();
    const visibleTfs =
      favs.length > 0 ? (favs.includes(interval) ? favs : [...favs, interval]) : [interval];

    if (tfFavStrip) {
      tfFavStrip.innerHTML = '';
      for (const tf of visibleTfs) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tv-btn tf-btn ${tf === interval ? 'active' : ''}`;
        b.setAttribute('data-tf', tf);
        b.textContent = formatTimeframeCode(tf);
        b.addEventListener('click', () => callbacks.onChangeTimeframe(tf));
        tfFavStrip.appendChild(b);
      }
    }

    const mobTfLabel = document.getElementById('mob-tf-label');
    if (mobTfLabel) mobTfLabel.textContent = code;

    if (!tfDropdownMenu.classList.contains('hidden')) {
      renderTimeframeDropdown(interval);
    }
  }

  // =========================================================================
  // Chart Type Dropdown Popover
  // =========================================================================
  const btnChartType = document.getElementById('btn-chart-type');
  const mobBtnType = document.getElementById('mob-btn-type');
  const chartTypeMenu = document.getElementById('chart-type-menu');

  function closeChartTypeMenu() {
    chartTypeMenu.classList.add('hidden');
    btnChartType.setAttribute('aria-expanded', 'false');
    mobBtnType?.setAttribute('aria-expanded', 'false');
  }

  function toggleChartTypeMenuFrom(triggerEl) {
    closeTfMenu();
    closeLayoutMenu();
    const isHidden = chartTypeMenu.classList.contains('hidden');
    if (isHidden) {
      positionPopover(triggerEl, chartTypeMenu, 194);
      chartTypeMenu.classList.remove('hidden');
      triggerEl.setAttribute('aria-expanded', 'true');
    } else {
      closeChartTypeMenu();
    }
  }

  btnChartType.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleChartTypeMenuFrom(btnChartType);
  });

  mobBtnType?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleChartTypeMenuFrom(mobBtnType);
  });

  // =========================================================================
  // Multi-Chart Split Layout Popover (1x, 2x Vertical, 2x Horizontal, 4x Grid)
  // =========================================================================
  const btnLayout = document.getElementById('btn-layout');
  const layoutMenu = document.getElementById('layout-menu');
  const layoutLabelEl = document.getElementById('layout-label');

  function closeLayoutMenu() {
    if (!layoutMenu) return;
    layoutMenu.classList.add('hidden');
    btnLayout?.setAttribute('aria-expanded', 'false');
  }

  function renderLayoutMenu() {
    if (!layoutMenu) return;
    const curLayout = callbacks.getLayout?.() || '1x1';
    const curSync = callbacks.getSyncOptions?.() || {
      crosshair: true,
      symbol: false,
      interval: false,
    };

    layoutMenu.innerHTML = '';

    const handle = document.createElement('div');
    handle.className = 'popover-handle';
    handle.setAttribute('aria-hidden', 'true');
    layoutMenu.appendChild(handle);

    const title = document.createElement('div');
    title.className = 'menu-section-label';
    title.textContent = 'Chart Layout';
    layoutMenu.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'layout-options-grid';

    const modes = [
      { id: '1x1', label: 'Single', icon: ICONS.layout1x1 },
      { id: '2x1', label: '2 Columns', icon: ICONS.layout2x1 },
      { id: '1x2', label: '2 Rows', icon: ICONS.layout1x2 },
      { id: '2x2', label: '4 Grid', icon: ICONS.layout2x2 },
    ];

    for (const m of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `layout-option-btn ${curLayout === m.id ? 'active' : ''}`;
      btn.innerHTML = `<span class="layout-opt-icon">${m.icon}</span><span class="layout-opt-lbl">${m.label}</span>`;
      btn.addEventListener('click', () => {
        closeLayoutMenu();
        callbacks.onChangeLayout?.(m.id);
      });
      grid.appendChild(btn);
    }
    layoutMenu.appendChild(grid);

    const div = document.createElement('div');
    div.className = 'menu-divider';
    layoutMenu.appendChild(div);

    const syncTitle = document.createElement('div');
    syncTitle.className = 'menu-section-label';
    syncTitle.textContent = 'Sync Across Panes';
    layoutMenu.appendChild(syncTitle);

    const syncItems = [
      { key: 'crosshair', label: 'Sync Crosshair' },
      { key: 'symbol', label: 'Sync Symbol' },
      { key: 'interval', label: 'Sync Timeframe' },
    ];

    for (const s of syncItems) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'menu-item layout-sync-row';
      const isOn = Boolean(curSync[s.key]);
      row.innerHTML = `<span>${s.label}</span><span class="toggle-switch ${isOn ? 'on' : ''}" aria-hidden="true"></span>`;
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = { ...curSync, [s.key]: !isOn };
        callbacks.onChangeSyncOptions?.(next);
        renderLayoutMenu();
      });
      layoutMenu.appendChild(row);
    }
  }

  btnLayout?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeTfMenu();
    closeChartTypeMenu();
    if (!layoutMenu) return;
    const isHidden = layoutMenu.classList.contains('hidden');
    if (isHidden) {
      renderLayoutMenu();
      positionPopover(btnLayout, layoutMenu, 232);
      layoutMenu.classList.remove('hidden');
      btnLayout.setAttribute('aria-expanded', 'true');
    } else {
      closeLayoutMenu();
    }
  });

  function updateLayoutUI(layout) {
    const shortMap = { '1x1': '1x', '2x1': '2x', '1x2': '2x', '2x2': '4x' };
    if (layoutLabelEl) layoutLabelEl.textContent = shortMap[layout] || '1x';
    btnLayout?.classList.toggle('active', layout !== '1x1');
  }

  function updateSymbolUI(symbol) {
    const el = document.getElementById('topbar-symbol');
    if (el && symbol) el.textContent = getFriendlySymbolName(symbol);
  }

  // =========================================================================
  // Mobile Topbar Overflow Menu (Three Dots)
  // =========================================================================
  const btnMobileMore = document.getElementById('btn-mobile-more');
  const mobileMoreMenu = document.getElementById('mobile-more-menu');

  function closeMobileMoreMenu() {
    if (!mobileMoreMenu) return;
    mobileMoreMenu.classList.add('hidden');
    btnMobileMore?.setAttribute('aria-expanded', 'false');
  }

  function toggleMobileMoreMenu() {
    if (!mobileMoreMenu) return;
    closeChartTypeMenu();
    closeTfMenu();
    closeLayoutMenu();
    const isHidden = mobileMoreMenu.classList.contains('hidden');
    if (isHidden) {
      const curLayout = callbacks.getLayout?.() || '1x1';
      const shortMap = { '1x1': '1x', '2x1': '2x', '1x2': '2x', '2x2': '4x' };
      const layoutValEl = document.getElementById('mob-more-layout-val');
      if (layoutValEl) layoutValEl.textContent = shortMap[curLayout] || '1x';

      positionPopover(btnMobileMore, mobileMoreMenu, 240);
      mobileMoreMenu.classList.remove('hidden');
      btnMobileMore?.setAttribute('aria-expanded', 'true');
    } else {
      closeMobileMoreMenu();
    }
  }

  btnMobileMore?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMobileMoreMenu();
  });

  const wireMobileAction = (id, targetId) => {
    document.getElementById(id)?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMobileMoreMenu();
      document.getElementById(targetId)?.click();
    });
  };

  wireMobileAction('mob-more-replay', 'btn-replay');
  wireMobileAction('mob-more-layout', 'btn-layout');
  wireMobileAction('mob-more-alerts', 'btn-alerts');
  wireMobileAction('mob-more-fit', 'btn-fit-chart');
  wireMobileAction('mob-more-refresh', 'btn-refresh');
  wireMobileAction('mob-more-fullscreen', 'btn-fullscreen');
  wireMobileAction('mob-more-theme', 'btn-theme-toggle');
  wireMobileAction('mob-more-reset', 'btn-reset-devansh');

  function handleOutsideDismiss(target) {
    if (
      !chartTypeMenu.classList.contains('hidden') &&
      !chartTypeMenu.contains(target) &&
      !btnChartType.contains(target) &&
      (!mobBtnType || !mobBtnType.contains(target))
    ) {
      closeChartTypeMenu();
    }
    if (
      !tfDropdownMenu.classList.contains('hidden') &&
      !tfDropdownMenu.contains(target) &&
      !btnTfMenu.contains(target) &&
      (!mobBtnTf || !mobBtnTf.contains(target))
    ) {
      closeTfMenu();
    }
    if (
      layoutMenu &&
      !layoutMenu.classList.contains('hidden') &&
      !layoutMenu.contains(target) &&
      (!btnLayout || !btnLayout.contains(target))
    ) {
      closeLayoutMenu();
    }
    if (
      mobileMoreMenu &&
      !mobileMoreMenu.classList.contains('hidden') &&
      !mobileMoreMenu.contains(target) &&
      (!btnMobileMore || !btnMobileMore.contains(target))
    ) {
      closeMobileMoreMenu();
    }
  }

  document.addEventListener('click', (e) => {
    handleOutsideDismiss(e.target);
  });

  document.addEventListener(
    'touchstart',
    (e) => {
      handleOutsideDismiss(e.target);
    },
    { passive: true }
  );

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllModals();
      closeChartTypeMenu();
      closeTfMenu();
      closeLayoutMenu();
      closeMobileMoreMenu();
      return;
    }
    if (
      e.key === '/' &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      modalBackdrop.classList.contains('hidden')
    ) {
      const tag = document.activeElement?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        openSearchModal();
      }
    }
  });

  chartTypeMenu.querySelectorAll('.menu-item').forEach((item) => {
    item.addEventListener('click', () => {
      const nextType = item.getAttribute('data-type');
      closeChartTypeMenu();
      callbacks.onChangeChartType(nextType);
    });
  });

  function updateChartTypeUI(chartType) {
    const labelMap = {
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
    const mobLabelMap = {
      renko: 'Renko',
      auto_chart: 'Auto',
      candlesticks: 'Candles',
      heikin_ashi: 'Heikin',
      hollow_candles: 'Hollow',
      smoothed_ha: 'Smooth HA',
      smoothed_chart: 'Smooth',
      ohlc_bars: 'Bars',
      area_line: 'Area',
      point_and_figure: 'P&F',
      volume_candle: 'Vol Cdl',
      volume_footprint: 'Footprint',
      exochart: 'Exo',
      session_volume_profile: 'SVP',
      tpo: 'TPO',
      heatmap: 'Heat',
      dom_heatmap: 'DOM',
      line_break: 'LineBrk',
      kagi: 'Kagi',
    };
    const iconMap = {
      renko: ICONS.renko,
      auto_chart: ICONS.autoChart,
      candlesticks: ICONS.candles,
      heikin_ashi: ICONS.heikinAshi,
      hollow_candles: ICONS.hollowCandles,
      smoothed_ha: ICONS.smoothedHa,
      smoothed_chart: ICONS.smoothedChart,
      ohlc_bars: ICONS.ohlcBars,
      area_line: ICONS.areaLine,
      point_and_figure: ICONS.pointAndFigure,
      volume_candle: ICONS.volumeCandle,
      volume_footprint: ICONS.volumeFootprint,
      exochart: ICONS.exochart,
      session_volume_profile: ICONS.sessionVolProfile,
      tpo: ICONS.tpoProfile,
      heatmap: ICONS.heatmap,
      dom_heatmap: ICONS.domHeatmap,
      line_break: ICONS.lineBreak,
      kagi: ICONS.kagiChart,
    };

    document.getElementById('chart-type-label').textContent = labelMap[chartType] || 'Renko';
    const topIcon = document.getElementById('icon-candles');
    if (topIcon) topIcon.innerHTML = iconMap[chartType] || ICONS.renko;

    const mobTypeLbl = document.getElementById('mob-type-label');
    if (mobTypeLbl) mobTypeLbl.textContent = mobLabelMap[chartType] || 'Renko';
    const mobTypeIcon = document.getElementById('mob-icon-type');
    if (mobTypeIcon) mobTypeIcon.innerHTML = iconMap[chartType] || ICONS.renko;

    chartTypeMenu.querySelectorAll('.menu-item').forEach((item) => {
      const type = item.getAttribute('data-type');
      const isActive = type === chartType;
      item.classList.toggle('active', isActive);
      const checkEl = item.querySelector('.menu-check');
      checkEl.innerHTML = isActive ? ICONS.check : '';
    });
  }

  // =========================================================================
  // Stock Search Modal
  // =========================================================================
  function renderSearchList(items, sectionLabel) {
    searchResultsEl.innerHTML = '';

    const labelEl = document.createElement('div');
    labelEl.className = 'search-section-label';
    labelEl.textContent = sectionLabel;
    searchResultsEl.appendChild(labelEl);

    if (!items || items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = 'No matching symbols found. Try e.g. RELIANCE.NS, ^NSEI, AAPL, BTC-USD.';
      searchResultsEl.appendChild(empty);
      return;
    }

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-row';

      const left = document.createElement('div');
      left.className = 'search-row-left';

      const head = document.createElement('div');
      head.className = 'search-row-head';

      const sym = document.createElement('span');
      sym.className = 'search-row-symbol';
      const friendlyName = item.name || getFriendlySymbolName(item.symbol, item.fullName || item.name);
      sym.textContent = friendlyName;
      head.appendChild(sym);

      const ticker = document.createElement('span');
      ticker.className = 'search-row-ticker';
      ticker.textContent = item.symbol;
      head.appendChild(ticker);

      left.appendChild(head);

      const name = document.createElement('span');
      name.className = 'search-row-name';
      const sub = item.fullName || (item.name && item.name !== item.symbol ? item.name : item.symbol);
      name.textContent = sub;
      left.appendChild(name);

      const right = document.createElement('span');
      right.className = 'search-row-right';
      right.textContent = [item.type, item.exchange].filter(Boolean).join(' · ');

      btn.appendChild(left);
      btn.appendChild(right);

      btn.addEventListener('click', () => {
        closeAllModals();
        callbacks.onSelectSymbol(item.symbol);
      });

      searchResultsEl.appendChild(btn);
    }
  }

  function openSearchModal() {
    openModal(modalSearch);
    searchInput.value = '';
    renderSearchList(QUICK_SYMBOLS, 'Popular Symbols');
    setTimeout(() => searchInput.focus(), 40);
  }

  searchInput.addEventListener('input', () => {
    const query = searchInput.value.trim();
    clearTimeout(searchDebounce);

    if (!query) {
      renderSearchList(QUICK_SYMBOLS, 'Popular Symbols');
      return;
    }

    const currentSeq = ++searchSeq;
    searchDebounce = setTimeout(async () => {
      try {
        searchResultsEl.innerHTML = '<div class="search-empty">Searching Yahoo Finance...</div>';
        const results = await searchSymbols(query);
        if (currentSeq !== searchSeq) return;
        renderSearchList(results, `Search Results for "${query}"`);
      } catch (err) {
        if (currentSeq !== searchSeq) return;
        searchResultsEl.innerHTML = '';
        const errDiv = document.createElement('div');
        errDiv.className = 'search-empty';
        errDiv.textContent = err?.message || 'Unable to search symbols right now.';
        searchResultsEl.appendChild(errDiv);
      }
    }, 280);
  });

  // =========================================================================
  // TradingView-Style Indicators Library & Dedicated Settings Dialog
  // =========================================================================
  const FAVORITE_INDICATORS_KEY = 'chartview_favorite_indicators';

  function getFavoriteIndicators() {
    try {
      const raw = localStorage.getItem(FAVORITE_INDICATORS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function toggleFavoriteIndicator(id) {
    const favs = getFavoriteIndicators();
    if (favs.has(id)) {
      favs.delete(id);
    } else {
      favs.add(id);
    }
    try {
      localStorage.setItem(FAVORITE_INDICATORS_KEY, JSON.stringify([...favs]));
    } catch {
      // Ignore storage errors
    }
    return favs;
  }

  function formatRenkoModeTag(
    renkoBoxMode,
    atrLen,
    pctVal,
    autoPreset,
    bricksPerDay,
    devendraDivisor
  ) {
    if (renkoBoxMode === 'auto_vol') {
      const bpd = bricksPerDay ?? RENKO_AUTO_PRESETS[autoPreset] ?? 14;
      const lbl =
        autoPreset === 'scalp'
          ? 'Scalp'
          : autoPreset === 'swing'
            ? 'Swing'
            : autoPreset === 'custom'
              ? 'Custom'
              : 'Intraday';
      return `Auto ${lbl} ${bpd}B`;
    }
    if (renkoBoxMode === 'dr_devendra') return `Devendra ÷${devendraDivisor ?? 12}`;
    if (renkoBoxMode === 'fixed') return 'Fixed';
    if (renkoBoxMode === 'pct_ltp') return `${pctVal ?? 0.25}% LTP`;
    if (renkoBoxMode === 'pct_compounding') return `${pctVal ?? 0.25}% Comp.`;
    return `ATR ${atrLen ?? 5}`;
  }

  function renderIndicatorsLibrary() {
    const activeList = callbacks.getActiveIndicators?.() || [];
    const activeByDef = new Map();
    for (const inst of activeList) {
      if (!activeByDef.has(inst.id)) activeByDef.set(inst.id, []);
      activeByDef.get(inst.id).push(inst);
    }
    const favIds = getFavoriteIndicators();
    const query = (indicatorsSearchInput?.value || '').trim().toLowerCase();

    const categories = [
      { id: 'All', label: 'All' },
      { id: 'Active', label: 'Active' },
      { id: 'Favorites', label: 'Favorites' },
      { id: 'Renko & Volatility', label: 'Renko & Volatility' },
      { id: 'Trend & Momentum', label: 'Trend & Momentum' },
      { id: 'Support & Resistance', label: 'S/R & Channels' },
      { id: 'Institutional & Zones', label: 'Institutional & Zones' },
    ];

    function matchesCategory(def, catId) {
      if (catId === 'All') return true;
      if (catId === 'Favorites') return favIds.has(def.id);
      if (catId === 'Active') return (activeByDef.get(def.id)?.length || 0) > 0;
      return (def.category || 'Renko & Volatility') === catId;
    }

    if (indicatorsCategoriesEl) {
      indicatorsCategoriesEl.style.display = 'none';
    }

    const filtered = AVAILABLE_INDICATORS.filter((def) => {
      if (!query) return true;
      const hay = `${def.name} ${def.shortName} ${def.description} ${def.category || ''}`.toLowerCase();
      return hay.includes(query);
    });

    filtered.sort((a, b) => {
      const aFav = favIds.has(a.id) ? 1 : 0;
      const bFav = favIds.has(b.id) ? 1 : 0;
      return bFav - aFav;
    });

    indicatorsBodyEl.innerHTML = '';
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ind-lib-empty';
      empty.textContent =
        activeIndicatorCategory === 'Favorites'
          ? 'No favorite indicators yet. Click the star icon on any indicator to save it here.'
          : activeIndicatorCategory === 'Active'
            ? 'No indicators currently active on the chart.'
            : 'No indicators match your search.';
      indicatorsBodyEl.appendChild(empty);
      return;
    }

    const addOneInstance = async (defId) => {
      if (callbacks.onAddIndicator) {
        await callbacks.onAddIndicator(defId);
      } else {
        await callbacks.onToggleIndicator?.(defId);
      }
      renderIndicatorsLibrary();
    };

    for (const def of filtered) {
      const matchingInstances = activeByDef.get(def.id) || [];
      const activeCount = matchingInstances.length;
      const isEnabled = activeCount > 0;
      const isFav = favIds.has(def.id);

      const row = document.createElement('div');
      row.className = `ind-modern-row ${isEnabled ? 'is-active' : ''}`;

      const info = document.createElement('div');
      info.className = 'ind-modern-info';

      const titleLine = document.createElement('div');
      titleLine.className = 'ind-modern-title-line';

      const dot = document.createElement('span');
      dot.className = 'ind-modern-dot';
      titleLine.appendChild(dot);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'ind-modern-name';
      nameSpan.textContent = def.name;
      titleLine.appendChild(nameSpan);

      if (activeCount > 0) {
        const countBadge = document.createElement('span');
        countBadge.className = 'ind-active-count-badge';
        countBadge.textContent = `${activeCount}× on chart`;
        titleLine.appendChild(countBadge);
      }

      const catTag = document.createElement('span');
      catTag.className = 'ind-modern-cat-tag';
      catTag.textContent = def.category || 'Technical';
      titleLine.appendChild(catTag);

      const desc = document.createElement('div');
      desc.className = 'ind-modern-desc';
      desc.textContent = def.description;

      info.appendChild(titleLine);
      info.appendChild(desc);

      const actions = document.createElement('div');
      actions.className = 'ind-modern-actions';

      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = 'ind-lib-icon-btn';
      favBtn.title = isFav ? 'Remove from Favorites' : 'Add to Favorites';
      favBtn.setAttribute('aria-label', favBtn.title);
      favBtn.innerHTML = isFav ? ICONS.starFilled : ICONS.star;
      favBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavoriteIndicator(def.id);
        renderIndicatorsLibrary();
      });
      actions.appendChild(favBtn);

      if (isEnabled) {
        const latestInst = matchingInstances[matchingInstances.length - 1];
        const latestKey = latestInst.instanceId || latestInst.id;

        const gearBtn = document.createElement('button');
        gearBtn.type = 'button';
        gearBtn.className = 'ind-lib-icon-btn';
        gearBtn.title =
          activeCount > 1
            ? `Configure latest ${def.name} (#${activeCount})`
            : `${def.name} Settings`;
        gearBtn.setAttribute('aria-label', gearBtn.title);
        gearBtn.innerHTML = ICONS.settings;
        gearBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openIndicatorSettingsModal(latestKey);
        });
        actions.appendChild(gearBtn);

        const minusBtn = document.createElement('button');
        minusBtn.type = 'button';
        minusBtn.className = 'ind-lib-icon-btn ind-lib-minus-btn';
        minusBtn.title =
          activeCount > 1 ? `Remove last ${def.name} instance` : `Remove ${def.name}`;
        minusBtn.setAttribute('aria-label', minusBtn.title);
        minusBtn.innerHTML = ICONS.minus;
        minusBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (callbacks.onRemoveLastIndicator) {
            await callbacks.onRemoveLastIndicator(def.id);
          } else {
            await callbacks.onRemoveIndicator?.(latestKey);
          }
          renderIndicatorsLibrary();
        });
        actions.appendChild(minusBtn);
      }

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = `ind-add-btn ${isEnabled ? 'has-instances' : ''}`;
      addBtn.title = isEnabled ? `Add another ${def.name}` : `Add ${def.name}`;
      addBtn.setAttribute('aria-label', addBtn.title);
      addBtn.innerHTML = `${ICONS.plus}<span>Add</span>`;
      addBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await addOneInstance(def.id);
      });
      actions.appendChild(addBtn);

      row.appendChild(info);
      row.appendChild(actions);

      row.addEventListener('click', async () => {
        await addOneInstance(def.id);
      });

      indicatorsBodyEl.appendChild(row);
    }
  }

  indicatorsSearchInput?.addEventListener('input', () => {
    renderIndicatorsLibrary();
  });

  function openIndicatorsModal() {
    openModal(modalIndicators);
    if (indicatorsSearchInput) {
      indicatorsSearchInput.value = '';
    }
    renderIndicatorsLibrary();
    setTimeout(() => indicatorsSearchInput?.focus(), 40);
  }

  function openIndicatorSettingsModal(instanceKey) {
    const activeList = callbacks.getActiveIndicators?.() || [];
    const instance =
      activeList.find((i) => (i.instanceId || i.id) === instanceKey) ||
      activeList.find((i) => i.id === instanceKey);
    if (!instance) return;
    const def = getIndicatorDefinition(instance.id);
    if (!def) return;
    const resolvedKey = instance.instanceId || instance.id;
    const sameTypeList = activeList.filter((i) => i.id === def.id);
    const instanceNum = sameTypeList.indexOf(instance) + 1;

    const params = { ...def.defaultParams, ...instance.params };
    const alertParams = instance.params?.alerts || { enabled: true, notifyOn: 'all' };

    openModal(modalIndicatorSettings);
    indicatorSettingsTitleEl.textContent =
      sameTypeList.length > 1 ? `${def.name} (#${instanceNum})` : def.name;
    indicatorSettingsTabsEl.innerHTML = '';
    indicatorSettingsBodyEl.innerHTML = '';
    indicatorSettingsFooterEl.innerHTML = '';

    const tabs = [
      { id: 'Inputs', label: 'Inputs' },
      { id: 'Style', label: 'Style' },
      { id: 'Alerts', label: '🔔 Push Alerts' },
    ];

    let activeSettingTab = 'Inputs';
    const tabElements = {};

    for (const t of tabs) {
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = `tv-tab-btn ${activeSettingTab === t.id ? 'active' : ''}`;
      tabBtn.textContent = t.label;
      tabBtn.addEventListener('click', () => {
        activeSettingTab = t.id;
        for (const [id, el] of Object.entries(tabElements)) {
          el.classList.toggle('hidden', id !== activeSettingTab);
        }
        for (const b of indicatorSettingsTabsEl.querySelectorAll('.tv-tab-btn')) {
          b.classList.toggle('active', b === tabBtn);
        }
      });
      indicatorSettingsTabsEl.appendChild(tabBtn);
    }

    const panes = {};
    for (const t of tabs) {
      const pane = document.createElement('div');
      pane.className = `tv-tab-pane ${activeSettingTab === t.id ? '' : 'hidden'}`;
      panes[t.id] = pane;
      tabElements[t.id] = pane;
      indicatorSettingsBodyEl.appendChild(pane);
    }

    const indResult = callbacks.getIndicatorResult?.(resolvedKey);
    const resultInfo = indResult?.renkoInfo;
    if (resultInfo && Number.isFinite(resultInfo.boxSize) && resultInfo.boxSize > 0) {
      const banner = document.createElement('div');
      banner.className = 'info-banner';
      const syncPrefix = resultInfo.isSyncedToChart ? 'Synced w/ Chart · ' : '';
      if (resultInfo.boxMode === 'auto_vol') {
        const bpd = resultInfo.autoBricksPerDay ?? 14;
        const pName =
          resultInfo.autoPreset === 'scalp'
            ? 'Scalp'
            : resultInfo.autoPreset === 'swing'
              ? 'Swing'
              : resultInfo.autoPreset === 'custom'
                ? 'Custom'
                : 'Intraday';
        const dVolTxt = resultInfo.dailyVol > 0 ? ` · Daily Vol: ${formatPrice(resultInfo.dailyVol)}` : '';
        banner.textContent = `${syncPrefix}Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (Auto ${pName} · ${bpd} B/day${dVolTxt})`;
      } else if (resultInfo.boxMode === 'dr_devendra') {
        const divVal = resultInfo.devendraDivisor ?? 12;
        const atr6hTxt =
          resultInfo.devendraAtr6h > 0
            ? ` · 6H 5D ATR: ${formatPrice(resultInfo.devendraAtr6h)}`
            : '';
        banner.textContent = `${syncPrefix}Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (Dr. Devendra ÷${divVal}${atr6hTxt})`;
      } else if (resultInfo.boxMode === 'fixed') {
        banner.textContent = `${syncPrefix}Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (Fixed)`;
      } else if (resultInfo.boxMode === 'pct_ltp') {
        banner.textContent = `${syncPrefix}Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (${resultInfo.pctValue}% LTP)`;
      } else if (resultInfo.boxMode === 'pct_compounding') {
        banner.textContent = `${syncPrefix}Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (${resultInfo.pctValue}% Compounding)`;
      } else {
        banner.textContent = `${syncPrefix}Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (ATR ${resultInfo.atrLength})`;
      }
      indicatorSettingsBodyEl.appendChild(banner);
    }

    const smoothingInfo = indResult?.smoothingInfo;
    if (smoothingInfo) {
      const banner = document.createElement('div');
      banner.className = 'info-banner';
      const syncPrefix = smoothingInfo.isSyncedToChart ? 'Synced w/ Chart Smoothing · ' : 'Custom Smoothing · ';
      banner.textContent =
        smoothingInfo.maType === 'None'
          ? `${syncPrefix}${smoothingInfo.tfPrefix}Background Candles: None (Raw)`
          : `${syncPrefix}${smoothingInfo.tfPrefix}Background Candles: ${smoothingInfo.maType} (${smoothingInfo.length})`;
      indicatorSettingsBodyEl.appendChild(banner);
    }

    const kisInfo = indResult?.kisInfo;
    if ((def.id === 'keep_it_simple' || def.id === 'keep_it_simple_old') && kisInfo) {
      const banner = document.createElement('div');
      banner.className = 'info-banner';
      const parts = [`Method: ${kisInfo.stepMode}`];
      if (Number.isFinite(kisInfo.brickSize)) {
        parts.push(`Step Size: ${formatPrice(kisInfo.brickSize)}`);
      }
      if (Number.isFinite(kisInfo.dailyATR)) {
        parts.push(`Daily ATR: ${formatPrice(kisInfo.dailyATR)}`);
      }
      if (def.id === 'keep_it_simple' && !kisInfo.intradayOk) {
        parts.push('Intraday zones active on 1m–4h charts');
      }
      banner.textContent = parts.join('  ·  ');
      indicatorSettingsBodyEl.appendChild(banner);
    }

    const inputRefs = {};
    const fieldWraps = {};

    function evalShowWhen(cond) {
      if (!cond) return true;
      const controller = inputRefs[cond.key];
      const currentVal = controller
        ? controller.type === 'checkbox'
          ? controller.checked
          : controller.value
        : params[cond.key];
      const baseMatch = Array.isArray(cond.in)
        ? cond.in.includes(currentVal)
        : cond.notEquals !== undefined
          ? currentVal !== cond.notEquals
          : currentVal === cond.equals;
      if (!baseMatch) return false;
      return cond.and ? evalShowWhen(cond.and) : true;
    }

    function syncConditionalFields() {
      for (const entry of Object.values(fieldWraps)) {
        if (!entry.showWhen) continue;
        entry.wrap.classList.toggle('hidden', !evalShowWhen(entry.showWhen));
      }
    }

    function renderFieldControl(field, targetGrid, targetExtras) {
      if (field.type === 'number') {
        const wrap = document.createElement('div');
        wrap.className = 'form-field';
        const lbl = document.createElement('label');
        lbl.className = 'form-label';
        lbl.textContent = field.label;

        const inp = document.createElement('input');
        inp.type = 'number';
        inp.className = 'form-input';
        inp.min = String(field.min ?? 0);
        inp.max = String(field.max ?? 100000);
        inp.step = String(field.step ?? 1);
        inp.value = String(params[field.key]);

        if (field.key === 'renkoBricksPerDay') {
          inp.addEventListener('input', () => {
            const presetSel = inputRefs.renkoAutoPreset;
            if (!presetSel) return;
            const n = Number(inp.value);
            const matched = Object.entries(RENKO_AUTO_PRESETS).find(([, v]) => v === n);
            presetSel.value = matched ? matched[0] : 'custom';
          });
        }

        inputRefs[field.key] = inp;
        fieldWraps[field.key] = { wrap, showWhen: field.showWhen };
        wrap.appendChild(lbl);
        wrap.appendChild(inp);
        targetGrid.appendChild(wrap);
      } else if (field.type === 'text') {
        const wrap = document.createElement('div');
        wrap.className = 'form-field';
        const lbl = document.createElement('label');
        lbl.className = 'form-label';
        lbl.textContent = field.label;

        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'form-input';
        if (field.placeholder) inp.placeholder = field.placeholder;
        inp.value = String(params[field.key] ?? '');

        inputRefs[field.key] = inp;
        fieldWraps[field.key] = { wrap, showWhen: field.showWhen };
        wrap.appendChild(lbl);
        wrap.appendChild(inp);
        targetGrid.appendChild(wrap);
      } else if (field.type === 'color') {
        const wrap = document.createElement('div');
        wrap.className = 'form-field';
        const lbl = document.createElement('label');
        lbl.className = 'form-label';
        lbl.textContent = field.label;

        const inp = document.createElement('input');
        inp.type = 'color';
        inp.className = 'form-color';
        inp.value = String(params[field.key] || '#000000');

        inputRefs[field.key] = inp;
        fieldWraps[field.key] = { wrap, showWhen: field.showWhen };
        wrap.appendChild(lbl);
        wrap.appendChild(inp);
        targetGrid.appendChild(wrap);
      } else if (field.type === 'select' || field.type === 'timeframe') {
        const wrap = document.createElement('div');
        wrap.className = 'form-field';
        const lbl = document.createElement('label');
        lbl.className = 'form-label';
        lbl.textContent = field.label;

        const sel = document.createElement('select');
        sel.className = 'form-select';

        function populateSelectOptions(selectedVal) {
          sel.innerHTML = '';
          const opts = typeof field.options === 'function' ? field.options() : field.options || [];
          for (const opt of opts) {
            const optEl = document.createElement('option');
            optEl.value = opt.value;
            optEl.textContent = opt.label;
            sel.appendChild(optEl);
          }
          sel.value = String(selectedVal ?? 'chart');
        }

        populateSelectOptions(params[field.key]);
        sel.addEventListener('change', () => {
          if (field.key === 'renkoAutoPreset' && inputRefs.renkoBricksPerDay) {
            const presetNum = RENKO_AUTO_PRESETS[sel.value];
            if (presetNum) {
              inputRefs.renkoBricksPerDay.value = String(presetNum);
            }
          }
          syncConditionalFields();
        });

        inputRefs[field.key] = sel;
        fieldWraps[field.key] = { wrap, showWhen: field.showWhen };
        wrap.appendChild(lbl);
        wrap.appendChild(sel);

        if (field.type === 'timeframe') {
          const toggleCustomBtn = document.createElement('button');
          toggleCustomBtn.type = 'button';
          toggleCustomBtn.className = 'inline-custom-toggle';
          toggleCustomBtn.textContent = '+ Add custom interval';

          const customPanel = buildCustomIntervalWidget((newTf) => {
            populateSelectOptions(newTf);
            customPanel.classList.add('hidden');
            toggleCustomBtn.classList.remove('hidden');
          });
          customPanel.classList.add('hidden');

          toggleCustomBtn.addEventListener('click', () => {
            customPanel.classList.remove('hidden');
            toggleCustomBtn.classList.add('hidden');
          });

          wrap.appendChild(toggleCustomBtn);
          wrap.appendChild(customPanel);
        }

        targetGrid.appendChild(wrap);
      } else if (field.type === 'boolean') {
        const lbl = document.createElement('label');
        lbl.className = 'checkbox-row';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = Boolean(params[field.key]);
        chk.addEventListener('change', syncConditionalFields);
        const span = document.createElement('span');
        span.textContent = field.label;

        inputRefs[field.key] = chk;
        fieldWraps[field.key] = { wrap: lbl, showWhen: field.showWhen };
        lbl.appendChild(chk);
        lbl.appendChild(span);
        targetExtras.push(lbl);
      }
    }

    const schema = Array.isArray(def.paramSchema) ? def.paramSchema : [];

    function renderSectionedPane(fields, paneEl) {
      const container = document.createElement('div');
      container.className = 'tv-settings-sections';
      const sectionCards = new Map();

      const getSectionCard = (sectionName) => {
        const key = sectionName || 'GENERAL';
        if (sectionCards.has(key)) return sectionCards.get(key);
        const card = document.createElement('div');
        card.className = 'tv-settings-section';
        const titleEl = document.createElement('div');
        titleEl.className = 'tv-settings-section-title';
        titleEl.textContent = key;
        card.appendChild(titleEl);
        container.appendChild(card);
        sectionCards.set(key, card);
        return card;
      };

      for (const field of fields) {
        const card = getSectionCard(field.section);
        const row = document.createElement('div');
        row.className = 'tv-setting-row';

        const labelWrap = document.createElement('div');
        labelWrap.className = 'tv-setting-row-label';
        const titleEl = document.createElement('span');
        titleEl.className = 'tv-setting-row-title';
        titleEl.textContent = field.label;
        labelWrap.appendChild(titleEl);
        if (field.hint) {
          const hintEl = document.createElement('span');
          hintEl.className = 'tv-setting-row-hint';
          hintEl.textContent = field.hint;
          labelWrap.appendChild(hintEl);
        }

        const ctrlWrap = document.createElement('div');
        ctrlWrap.className = 'tv-setting-row-control';

        if (field.type === 'boolean') {
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = Boolean(params[field.key]);
          chk.style.display = 'none';

          const swBtn = document.createElement('button');
          swBtn.type = 'button';
          swBtn.className = `toggle-switch${chk.checked ? ' on' : ''}`;
          swBtn.setAttribute('aria-label', field.label);
          swBtn.setAttribute('aria-pressed', String(chk.checked));
          const knob = document.createElement('span');
          knob.className = 'toggle-knob';
          swBtn.appendChild(knob);

          swBtn.addEventListener('click', () => {
            chk.checked = !chk.checked;
            swBtn.classList.toggle('on', chk.checked);
            swBtn.setAttribute('aria-pressed', String(chk.checked));
            syncConditionalFields();
          });

          inputRefs[field.key] = chk;
          fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
          ctrlWrap.appendChild(chk);
          ctrlWrap.appendChild(swBtn);
        } else if (field.type === 'number') {
          const inp = document.createElement('input');
          inp.type = 'number';
          inp.className = 'form-input';
          inp.min = String(field.min ?? 0);
          inp.max = String(field.max ?? 100000);
          inp.step = String(field.step ?? 1);
          inp.value = String(params[field.key]);
          inputRefs[field.key] = inp;
          fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
          ctrlWrap.appendChild(inp);
        } else if (field.type === 'text') {
          const inp = document.createElement('input');
          inp.type = 'text';
          inp.className = 'form-input';
          if (field.placeholder) inp.placeholder = field.placeholder;
          inp.value = String(params[field.key] ?? '');
          inputRefs[field.key] = inp;
          fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
          ctrlWrap.appendChild(inp);
        } else if (field.type === 'color') {
          const chip = document.createElement('label');
          chip.className = 'tv-color-chip';
          const inp = document.createElement('input');
          inp.type = 'color';
          inp.value = String(params[field.key] || '#000000');
          const hexEl = document.createElement('span');
          hexEl.className = 'tv-color-hex';
          hexEl.textContent = inp.value.toUpperCase();
          inp.addEventListener('input', () => {
            hexEl.textContent = inp.value.toUpperCase();
          });
          chip.appendChild(inp);
          chip.appendChild(hexEl);
          inputRefs[field.key] = inp;
          fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
          ctrlWrap.appendChild(chip);
        } else if (field.type === 'select' || field.type === 'timeframe') {
          const sel = document.createElement('select');
          sel.className = 'form-select';
          const populateSelectOptions = (selectedVal) => {
            sel.innerHTML = '';
            const opts = typeof field.options === 'function' ? field.options() : field.options || [];
            for (const opt of opts) {
              const optEl = document.createElement('option');
              optEl.value = opt.value;
              optEl.textContent = opt.label;
              sel.appendChild(optEl);
            }
            sel.value = String(selectedVal ?? '');
          };
          populateSelectOptions(params[field.key]);
          sel.addEventListener('change', syncConditionalFields);
          inputRefs[field.key] = sel;
          fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
          ctrlWrap.appendChild(sel);

          if (field.type === 'timeframe') {
            ctrlWrap.style.flexDirection = 'column';
            ctrlWrap.style.alignItems = 'flex-end';
            const toggleCustomBtn = document.createElement('button');
            toggleCustomBtn.type = 'button';
            toggleCustomBtn.className = 'inline-custom-toggle';
            toggleCustomBtn.textContent = '+ Add custom interval';

            const customPanel = buildCustomIntervalWidget((newTf) => {
              populateSelectOptions(newTf);
              customPanel.classList.add('hidden');
              toggleCustomBtn.classList.remove('hidden');
            });
            customPanel.classList.add('hidden');

            toggleCustomBtn.addEventListener('click', () => {
              customPanel.classList.remove('hidden');
              toggleCustomBtn.classList.add('hidden');
            });

            ctrlWrap.appendChild(toggleCustomBtn);
            ctrlWrap.appendChild(customPanel);
          }
        }

        row.appendChild(labelWrap);
        row.appendChild(ctrlWrap);
        card.appendChild(row);
      }

      paneEl.appendChild(container);
    }

    const inputFields = schema.filter((f) => (f.tab || 'Inputs') !== 'Style');
    const styleFields = schema.filter((f) => f.tab === 'Style');

    if (inputFields.some((f) => f.section)) {
      renderSectionedPane(inputFields, panes['Inputs']);
    } else {
      const inputsGrid = document.createElement('div');
      inputsGrid.className = 'form-grid';
      const inputsExtras = [];
      for (const field of inputFields) {
        renderFieldControl(field, inputsGrid, inputsExtras);
      }
      panes['Inputs'].appendChild(inputsGrid);
      if (inputsExtras.length > 0) {
        const extraBox = document.createElement('div');
        extraBox.className = 'form-group-column';
        for (const ex of inputsExtras) extraBox.appendChild(ex);
        panes['Inputs'].appendChild(extraBox);
      }
    }

    if (styleFields.some((f) => f.section)) {
      renderSectionedPane(styleFields, panes['Style']);
    } else {
      const styleGrid = document.createElement('div');
      styleGrid.className = 'form-grid';
      const styleExtras = [];
      for (const field of styleFields) {
        renderFieldControl(field, styleGrid, styleExtras);
      }
      panes['Style'].appendChild(styleGrid);
      if (styleExtras.length > 0) {
        const extraBox = document.createElement('div');
        extraBox.className = 'form-group-column';
        for (const ex of styleExtras) extraBox.appendChild(ex);
        panes['Style'].appendChild(extraBox);
      }
    }

    // Build Push Alerts tab pane
    const alertsPane = panes['Alerts'];
    const alertCard = document.createElement('div');
    alertCard.className = 'setting-card';
    alertCard.style.cssText = 'display: flex; flex-direction: column; gap: 14px;';

    const alertHeader = document.createElement('div');
    alertHeader.innerHTML = `
      <div style="font-weight: 700; font-size: 14px; color: var(--tv-text); margin-bottom: 4px;">Mobile Push Notifications for ${def.name}</div>
      <div style="font-size: 12px; color: var(--tv-text-muted); line-height: 1.4;">Get instant device push alerts and audio chimes whenever this indicator triggers a BUY, SELL, or EXIT signal.</div>
    `;
    alertCard.appendChild(alertHeader);

    const permBtn = document.createElement('button');
    permBtn.type = 'button';
    permBtn.className = 'secondary-btn';
    permBtn.style.cssText = 'width: 100%; justify-content: center; gap: 8px; font-weight: 600;';

    const standaloneLink = document.createElement('a');
    standaloneLink.href = typeof window !== 'undefined' ? window.location.href : '/';
    standaloneLink.target = '_blank';
    standaloneLink.rel = 'noopener noreferrer';
    standaloneLink.className = 'primary-btn hidden';
    standaloneLink.style.cssText = 'width: 100%; justify-content: center; text-decoration: none; gap: 8px; font-weight: 600;';
    standaloneLink.textContent = '↗ Open Standalone App for Lock-Screen Push';

    const refreshPermBtnLabel = async () => {
      const diag = await getPushDiagnostics();
      if (diag.perm === 'granted') {
        permBtn.textContent = diag.webPushActive
          ? '✓ Background Push Active (Works Even When Closed)'
          : '✓ Push Notifications Enabled';
        standaloneLink.classList.add('hidden');
      } else if (diag.perm === 'iframe_restricted') {
        permBtn.textContent = '⚠ Preview Frame Blocks Browser Push — Tap Link Below';
        standaloneLink.classList.remove('hidden');
      } else if (diag.perm === 'denied') {
        permBtn.textContent = '⚠ Blocked in Browser — Allow Site Notifications & Tap to Re-check';
        standaloneLink.classList.add('hidden');
      } else if (diag.perm === 'unsupported') {
        permBtn.textContent = '⚠ In-App & Audio Alerts Only (Browser Push Unsupported)';
        standaloneLink.classList.add('hidden');
      } else {
        permBtn.textContent = '🔔 Enable Background Mobile / Desktop Push';
        standaloneLink.classList.add('hidden');
      }
    };
    refreshPermBtnLabel();
    const unsubPerm = subscribePermissionChanges(() => {
      refreshPermBtnLabel();
    });
    permBtn.addEventListener('click', async () => {
      await requestNotificationPermission();
      await refreshPermBtnLabel();
    });
    alertCard.appendChild(permBtn);
    alertCard.appendChild(standaloneLink);
    void unsubPerm;

    const alertChkRow = document.createElement('label');
    alertChkRow.className = 'checkbox-row';
    const alertChk = document.createElement('input');
    alertChk.type = 'checkbox';
    alertChk.checked = alertParams.enabled !== false;
    const alertChkSpan = document.createElement('span');
    alertChkSpan.textContent = `Enable Active Alerts for ${def.name}`;
    alertChkRow.appendChild(alertChk);
    alertChkRow.appendChild(alertChkSpan);
    alertCard.appendChild(alertChkRow);

    const notifyOnField = document.createElement('div');
    notifyOnField.className = 'form-field';
    const notifyOnLbl = document.createElement('label');
    notifyOnLbl.className = 'form-label';
    notifyOnLbl.textContent = 'Trigger On Signal Type';
    const notifyOnSel = document.createElement('select');
    notifyOnSel.className = 'form-select';
    notifyOnSel.innerHTML = `
      <option value="all">All Signals (Buy, Sell & Exit)</option>
      <option value="entries">Entries Only (Buy & Sell)</option>
      <option value="exits">Exits Only (Flat / Exit)</option>
    `;
    notifyOnSel.value = alertParams.notifyOn || 'all';
    notifyOnField.appendChild(notifyOnLbl);
    notifyOnField.appendChild(notifyOnSel);
    alertCard.appendChild(notifyOnField);

    const testAlertBtn = document.createElement('button');
    testAlertBtn.type = 'button';
    testAlertBtn.className = 'secondary-btn';
    testAlertBtn.style.cssText = 'width: 100%; justify-content: center; gap: 8px; font-weight: 600;';
    testAlertBtn.textContent = '🔊 Send Test Push & Sound Alert';
    testAlertBtn.addEventListener('click', () => {
      sendTestPushNotification(def.name);
    });
    alertCard.appendChild(testAlertBtn);

    alertsPane.appendChild(alertCard);

    syncConditionalFields();

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'secondary-btn';
    resetBtn.textContent = 'Defaults';
    resetBtn.addEventListener('click', () => {
      callbacks.onUpdateIndicatorParams(resolvedKey, { ...def.defaultParams });
      closeAllModals();
    });

    const rightGroup = document.createElement('div');
    rightGroup.className = 'tv-settings-footer-right';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'secondary-btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', closeAllModals);

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'primary-btn';
    okBtn.textContent = 'Ok';
    okBtn.addEventListener('click', () => {
      const updatedParams = {};
      for (const field of schema) {
        const el = inputRefs[field.key];
        if (!el) continue;
        if (field.type === 'number') {
          const num = Number(el.value);
          const minVal = field.min ?? -Infinity;
          const maxVal = field.max ?? Infinity;
          updatedParams[field.key] = Number.isFinite(num)
            ? Math.max(minVal, Math.min(maxVal, num))
            : def.defaultParams[field.key];
        } else if (
          field.type === 'select' ||
          field.type === 'timeframe' ||
          field.type === 'color' ||
          field.type === 'text'
        ) {
          updatedParams[field.key] = el.value;
        } else if (field.type === 'boolean') {
          updatedParams[field.key] = el.checked;
        }
      }
      callbacks.onUpdateIndicatorParams(resolvedKey, {
        ...updatedParams,
        alerts: {
          enabled: alertChk.checked,
          notifyOn: notifyOnSel.value,
        },
      });
      closeAllModals();
    });

    rightGroup.appendChild(cancelBtn);
    rightGroup.appendChild(okBtn);
    indicatorSettingsFooterEl.appendChild(resetBtn);
    indicatorSettingsFooterEl.appendChild(rightGroup);
  }

  // =========================================================================
  // Tabbed Chart & Session Settings Modal
  // =========================================================================
  function openSettingsModal(snapshot, preferredTab = null) {
    openModal(modalSettings);
    const allSettings = snapshot.chartSettings || {};
    const configurableTabs = [
      { id: 'auto_zoom', label: 'Auto Chart (LOD)' },
      { id: 'sessions', label: 'Sessions & Zones' },
      { id: 'alerts', label: '🔔 Alerts & Push' },
      { id: 'renko', label: 'Renko' },
      { id: 'smoothed_chart', label: 'Smoothing Chart' },
      { id: 'point_and_figure', label: 'P&F (X/O)' },
      { id: 'line_break', label: 'Line Break' },
      { id: 'kagi', label: 'Kagi' },
      { id: 'volume_candle', label: 'Vol Candle' },
      { id: 'volume_footprint', label: 'Footprint' },
      { id: 'exochart', label: 'Exochart' },
      { id: 'session_volume_profile', label: 'Session VP' },
      { id: 'tpo', label: 'TPO Profile' },
      { id: 'heatmap', label: 'Heatmap' },
      { id: 'dom_heatmap', label: 'DOM Heatmap' },
    ];
    let activeTab =
      preferredTab && configurableTabs.some((t) => t.id === preferredTab)
        ? preferredTab
        : configurableTabs.some((t) => t.id === snapshot.chartType)
          ? snapshot.chartType
          : snapshot.chartType === 'auto_chart'
            ? 'auto_zoom'
            : 'sessions';

    function makeField(labelText, controlEl) {
      const wrap = document.createElement('div');
      wrap.className = 'form-field';
      const lbl = document.createElement('label');
      lbl.className = 'form-label';
      lbl.textContent = labelText;
      wrap.appendChild(lbl);
      wrap.appendChild(controlEl);
      return wrap;
    }

    function makeSelect(options, value) {
      const sel = document.createElement('select');
      sel.className = 'form-select';
      for (const opt of options) {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        sel.appendChild(o);
      }
      sel.value = String(value);
      return sel;
    }

    function makeNumberInput(value, { min = 0, max = 100000, step = 'any' } = {}) {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.className = 'form-input';
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(step);
      inp.value = String(value);
      return inp;
    }

    function makeCheckbox(labelText, checked) {
      const lbl = document.createElement('label');
      lbl.className = 'checkbox-row';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(checked);
      const span = document.createElement('span');
      span.textContent = labelText;
      lbl.appendChild(chk);
      lbl.appendChild(span);
      return { row: lbl, input: chk };
    }

    function renderSettingsTab() {
      settingsBodyEl.innerHTML = '';

      const tabsStrip = document.createElement('div');
      tabsStrip.className = 'settings-tabs-strip';
      for (const t of configurableTabs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `settings-tab-pill ${activeTab === t.id ? 'active' : ''}`;
        btn.textContent = t.label;
        btn.addEventListener('click', () => {
          activeTab = t.id;
          renderSettingsTab();
        });
        tabsStrip.appendChild(btn);
      }
      settingsBodyEl.appendChild(tabsStrip);
      requestAnimationFrame(() => {
        tabsStrip.querySelector('.settings-tab-pill.active')?.scrollIntoView({
          inline: 'center',
          block: 'nearest',
        });
      });

      const card = document.createElement('div');
      card.className = 'setting-card';

      if (activeTab === 'sessions') {
        const cfg = { ...DEFAULT_SESSION_SETTINGS, ...(allSettings.sessions || {}) };
        const marketInfo = classifyAssetMarket(snapshot.activeMeta || {});

        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Session Lines & Global Session Zones';
        card.appendChild(title);

        const assetBanner = document.createElement('div');
        assetBanner.className = 'info-banner';
        assetBanner.textContent = `Asset Profile: ${snapshot.activeMeta?.symbol || 'Chart'} (${marketInfo.label}) · Works on all chart types`;
        card.appendChild(assetBanner);

        // 1. Session-Wise Vertical Line Block (Default ON)
        const breakBlock = document.createElement('div');
        breakBlock.className = 'session-section-block';
        const breakHead = document.createElement('div');
        breakHead.className = 'session-section-title';
        breakHead.textContent = 'Session End Vertical Separator';
        breakBlock.appendChild(breakHead);

        const chkBreaks = makeCheckbox(
          'Show Session-Wise Vertical Line (Default ON)',
          cfg.showSessionBreaks !== false
        );
        breakBlock.appendChild(chkBreaks.row);

        const breakGrid = document.createElement('div');
        breakGrid.className = 'form-grid';
        const lineStyleSel = makeSelect(
          [
            { value: 'dashed', label: 'Dashed (Subtle)' },
            { value: 'dotted', label: 'Dotted' },
            { value: 'solid', label: 'Solid' },
          ],
          cfg.breakLineStyle || 'dashed'
        );
        const lineOpacityInp = makeNumberInput(
          Math.round((cfg.breakLineOpacity ?? 0.28) * 100),
          { min: 6, max: 85, step: 2 }
        );
        breakGrid.append(
          makeField('Line Style', lineStyleSel),
          makeField('Line Opacity (%)', lineOpacityInp)
        );
        breakBlock.appendChild(breakGrid);
        card.appendChild(breakBlock);

        // 2. Extended Trading Hours (Pre-Market & After-Market, Default OFF)
        const extHoursBlock = document.createElement('div');
        extHoursBlock.className = 'session-section-block';
        const extHead = document.createElement('div');
        extHead.className = 'session-section-title';
        extHead.textContent = 'Extended Trading Hours (Default OFF)';
        extHoursBlock.appendChild(extHead);

        const extStats = snapshot.extendedHoursStats || { preCount: 0, postCount: 0, isIntraday: true };
        const extStatusBanner = document.createElement('div');
        extStatusBanner.className = 'info-banner';
        const symLbl = snapshot.activeMeta?.symbol || 'Chart';
        const tfLbl = snapshot.activeInterval || '';
        if (!extStats.isIntraday) {
          extStatusBanner.textContent = `${symLbl} (${tfLbl}): Extended hours apply to intraday timeframes (1m–4h). Switch to an intraday timeframe to view Pre/After-Market candles.`;
        } else if (extStats.preCount > 0 || extStats.postCount > 0) {
          extStatusBanner.textContent = `${symLbl} (${tfLbl}): ${extStats.preCount.toLocaleString()} Pre-Market · ${extStats.postCount.toLocaleString()} After-Market candles ready to show/hide.`;
        } else {
          extStatusBanner.textContent = `${symLbl} (${tfLbl}): Exchange feed has 0 Pre/After-Market candles (Indian indices & 24/7 crypto trade regular only; US stocks like AAPL, NVDA, TSLA, SPY have full Pre & Post sessions).`;
        }
        extHoursBlock.appendChild(extStatusBanner);

        if (extStats.isIntraday && extStats.preCount === 0 && extStats.postCount === 0) {
          const loadUsSampleBtn = document.createElement('button');
          loadUsSampleBtn.type = 'button';
          loadUsSampleBtn.className = 'secondary-btn';
          loadUsSampleBtn.style.cssText = 'align-self: flex-start; font-size: 11.5px; padding: 6px 10px; margin-bottom: 4px;';
          loadUsSampleBtn.textContent = 'Switch to AAPL (Has Pre & After-Market Candles)';
          loadUsSampleBtn.addEventListener('click', () => {
            callbacks.onSelectSymbol?.('AAPL');
            closeAllModals();
          });
          extHoursBlock.appendChild(loadUsSampleBtn);
        }

        const chkPreMarket = makeCheckbox(
          `Show Pre-Market Candles${extStats.preCount > 0 ? ` (${extStats.preCount})` : ''}`,
          Boolean(cfg.showPreMarket)
        );
        const chkAfterMarket = makeCheckbox(
          `Show After-Market (Post-Market) Candles${extStats.postCount > 0 ? ` (${extStats.postCount})` : ''}`,
          Boolean(cfg.showAfterMarket)
        );
        extHoursBlock.append(chkPreMarket.row, chkAfterMarket.row);
        card.appendChild(extHoursBlock);

        // 3. All World Market Session Zones (Default OFF)
        const zoneBlock = document.createElement('div');
        zoneBlock.className = 'session-section-block';
        const zoneHead = document.createElement('div');
        zoneHead.className = 'session-section-title';
        zoneHead.textContent = `World Market Session Zones (${GLOBAL_SESSION_DEFS.length} · Default OFF)`;
        zoneBlock.appendChild(zoneHead);

        const zoneDesc = document.createElement('div');
        zoneDesc.className = 'setting-desc';
        zoneDesc.textContent =
          'Highlight global market trading windows on intraday timeframes (1m–4h) across Candlesticks, Renko, P&F, and all other chart types.';
        zoneBlock.appendChild(zoneDesc);

        const makeZoneToggle = (def, checked) => {
          const row = document.createElement('label');
          row.className = 'checkbox-row session-zone-row';

          const left = document.createElement('span');
          left.className = 'session-zone-left';

          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = Boolean(checked);

          const dot = document.createElement('span');
          dot.className = `session-dot session-dot-${def.id === 'newyork' ? 'ny' : def.id}`;

          const lbl = document.createElement('span');
          lbl.textContent = def.title;

          left.append(chk, dot, lbl);

          const hours = document.createElement('span');
          hours.className = 'session-zone-hours';
          const fmtUtc = (m) => {
            const hh = Math.floor(m / 60);
            const mm = m % 60;
            return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
          };
          hours.textContent = `${fmtUtc(def.startMinUtc)}–${fmtUtc(def.endMinUtc)} UTC · ${def.istHours}`;

          row.append(left, hours);
          return { row, input: chk };
        };

        const zoneInputs = {};
        for (const def of GLOBAL_SESSION_DEFS) {
          const toggle = makeZoneToggle(def, cfg[def.settingKey]);
          zoneInputs[def.settingKey] = toggle.input;
          zoneBlock.appendChild(toggle.row);
        }

        const zoneOptsGrid = document.createElement('div');
        zoneOptsGrid.className = 'form-grid';
        const zoneOpacityInp = makeNumberInput(
          Math.round((cfg.zoneOpacity ?? 0.12) * 100),
          { min: 4, max: 40, step: 1 }
        );
        const chkLabels = makeCheckbox('Show Zone Labels', cfg.showSessionLabels !== false);
        zoneOptsGrid.append(makeField('Zone Fill Opacity (%)', zoneOpacityInp), chkLabels.row);
        zoneBlock.appendChild(zoneOptsGrid);
        card.appendChild(zoneBlock);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('sessions', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          const nextSessions = {
            showSessionBreaks: chkBreaks.input.checked,
            breakLineStyle: lineStyleSel.value,
            breakLineOpacity: Math.max(0.06, Math.min(0.85, (Number(lineOpacityInp.value) || 34) / 100)),
            showPreMarket: Boolean(chkPreMarket.input.checked),
            showAfterMarket: Boolean(chkAfterMarket.input.checked),
            showSessionLabels: chkLabels.input.checked,
            zoneOpacity: Math.max(0.04, Math.min(0.4, (Number(zoneOpacityInp.value) || 12) / 100)),
          };
          for (const def of GLOBAL_SESSION_DEFS) {
            nextSessions[def.settingKey] = Boolean(zoneInputs[def.settingKey]?.checked);
          }
          callbacks.onUpdateChartSettings?.('sessions', nextSessions);
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'alerts') {
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Indicator Alerts & Closed-App Push Notifications';
        card.appendChild(title);

        const info = document.createElement('div');
        info.className = 'info-banner';
        info.textContent =
          'Receive real background push notifications even when the app or browser tab is closed. Our server scans your active indicators 24/7 and pushes BUY/SELL/EXIT alerts directly to your device.';
        card.appendChild(info);

        const deviceBlock = document.createElement('div');
        deviceBlock.className = 'session-section-block';
        const deviceHead = document.createElement('div');
        deviceHead.className = 'session-section-title';
        deviceHead.textContent = 'Device Push Permission & Audio';
        deviceBlock.appendChild(deviceHead);

        const statusHint = document.createElement('div');
        statusHint.className = 'setting-desc';
        statusHint.style.marginBottom = '4px';

        const permRow = document.createElement('div');
        permRow.style.cssText = 'display: flex; flex-wrap: wrap; gap: 8px;';

        const permBtn = document.createElement('button');
        permBtn.type = 'button';
        permBtn.className = 'primary-btn';
        permBtn.style.cssText = 'flex: 1; min-width: 190px; justify-content: center;';

        const standaloneBtn = document.createElement('a');
        standaloneBtn.href = typeof window !== 'undefined' ? window.location.href : '/';
        standaloneBtn.target = '_blank';
        standaloneBtn.rel = 'noopener noreferrer';
        standaloneBtn.className = 'primary-btn hidden';
        standaloneBtn.style.cssText = 'flex: 1; min-width: 210px; justify-content: center; text-decoration: none;';
        standaloneBtn.textContent = '↗ Open Standalone App to Enable Push';

        const syncPermBtn = async () => {
          const diag = await getPushDiagnostics();
          if (diag.perm === 'granted') {
            permBtn.classList.remove('hidden');
            standaloneBtn.classList.add('hidden');
            permBtn.textContent = diag.webPushActive
              ? '✓ Background Push Active (Closed-App Ready)'
              : '✓ Push Enabled (Click to Sync Background Push)';
            statusHint.textContent =
              'Device push subscription is active. Alerts will deliver to your lock screen even when the app is completely closed.';
          } else if (diag.perm === 'iframe_restricted') {
            permBtn.classList.add('hidden');
            standaloneBtn.classList.remove('hidden');
            statusHint.textContent =
              'Browser security blocks notifications inside preview frames even if enabled in Browser Settings. Open Standalone App in its own tab (or Install PWA) to activate native closed-app push notifications.';
          } else if (diag.perm === 'denied') {
            permBtn.classList.remove('hidden');
            standaloneBtn.classList.add('hidden');
            permBtn.textContent = '↻ Re-check Browser Permission';
            statusHint.textContent =
              'Browser site permission is still blocked for this origin. Click the lock/tune icon beside the address bar → Notifications → Allow, then tap Re-check.';
          } else if (diag.perm === 'unsupported') {
            permBtn.classList.remove('hidden');
            standaloneBtn.classList.add('hidden');
            permBtn.textContent = '⚠ Browser Push Unsupported';
            statusHint.textContent =
              'This browser does not support Web Push notifications. In-app banners and audio chimes remain active while open.';
          } else {
            permBtn.classList.remove('hidden');
            standaloneBtn.classList.add('hidden');
            permBtn.textContent = '🔔 Enable Background Push Notifications';
            statusHint.textContent =
              'Tap Enable to subscribe this device for 24/7 closed-app push notifications.';
          }
        };
        syncPermBtn();
        subscribePermissionChanges(() => {
          syncPermBtn();
        });
        permBtn.addEventListener('click', async () => {
          await requestNotificationPermission();
          await syncPermBtn();
        });

        const testBtn = document.createElement('button');
        testBtn.type = 'button';
        testBtn.className = 'secondary-btn';
        testBtn.style.cssText = 'justify-content: center;';
        testBtn.textContent = '🔊 Send Test Alert';
        testBtn.addEventListener('click', () => {
          sendTestPushNotification(snapshot.activeMeta?.symbol || 'Devansh');
        });

        permRow.append(permBtn, standaloneBtn, testBtn);
        deviceBlock.append(statusHint, permRow);

        const prefs = getNotificationPrefs();
        const chkGlobal = makeCheckbox(
          'Enable Live Indicator Signal Alerts (Global Master Switch)',
          prefs.globalEnabled !== false
        );
        const chkSound = makeCheckbox(
          'Play Audio Chime When Signal Triggers',
          prefs.soundEnabled !== false
        );
        chkGlobal.input.addEventListener('change', () => {
          saveNotificationPrefs({ globalEnabled: chkGlobal.input.checked });
        });
        chkSound.input.addEventListener('change', () => {
          saveNotificationPrefs({ soundEnabled: chkSound.input.checked });
        });
        deviceBlock.append(chkGlobal.row, chkSound.row);

        card.appendChild(deviceBlock);

        const indBlock = document.createElement('div');
        indBlock.className = 'session-section-block';
        const activeList = callbacks.getActiveIndicators?.() || [];
        const indHead = document.createElement('div');
        indHead.className = 'session-section-title';
        indHead.textContent = `Per-Indicator Alert Rules (${activeList.length} Active)`;
        indBlock.appendChild(indHead);

        if (activeList.length === 0) {
          const emptyDesc = document.createElement('div');
          emptyDesc.className = 'setting-desc';
          emptyDesc.textContent =
            'No indicators are currently added on this chart. Add any indicator to set BUY, SELL, or EXIT push notifications for it.';
          indBlock.appendChild(emptyDesc);

          const addIndBtn = document.createElement('button');
          addIndBtn.type = 'button';
          addIndBtn.className = 'secondary-btn';
          addIndBtn.style.cssText = 'align-self: flex-start;';
          addIndBtn.textContent = '+ Open Indicators to Add Alert';
          addIndBtn.addEventListener('click', () => {
            closeAllModals();
            openIndicatorsModal(callbacks.getActiveIndicators?.() || []);
          });
          indBlock.appendChild(addIndBtn);
        } else {
          for (const inst of activeList) {
            const def = getIndicatorDefinition(inst.id);
            if (!def) continue;
            const resolvedKey = inst.instanceId || inst.id;
            const alertCfg = inst.params?.alerts || { enabled: true, notifyOn: 'all' };

            const row = document.createElement('div');
            row.style.cssText =
              'display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border: 1px solid var(--tv-border); border-radius: 8px; background: rgba(255,255,255,0.02);';

            const chk = makeCheckbox(def.name, alertCfg.enabled !== false);
            chk.row.style.cssText = 'margin: 0; flex: 1; min-width: 150px;';

            const rightControls = document.createElement('div');
            rightControls.style.cssText = 'display: flex; align-items: center; gap: 6px;';

            const sigSel = makeSelect(
              [
                { value: 'all', label: 'All (Buy/Sell/Exit)' },
                { value: 'entries', label: 'Entries Only' },
                { value: 'exits', label: 'Exits Only' },
              ],
              alertCfg.notifyOn || 'all'
            );
            sigSel.style.cssText = 'padding: 4px 8px; font-size: 12px; min-width: 138px;';

            const commitAlertRule = () => {
              callbacks.onUpdateIndicatorParams?.(resolvedKey, {
                alerts: {
                  enabled: chk.input.checked,
                  notifyOn: sigSel.value,
                },
              });
            };
            chk.input.addEventListener('change', commitAlertRule);
            sigSel.addEventListener('change', commitAlertRule);

            const gearBtn = document.createElement('button');
            gearBtn.type = 'button';
            gearBtn.className = 'secondary-btn';
            gearBtn.style.cssText = 'padding: 4px 8px; font-size: 11.5px;';
            gearBtn.textContent = 'Config';
            gearBtn.addEventListener('click', () => {
              closeAllModals();
              openIndicatorSettingsModal(resolvedKey);
            });

            rightControls.append(sigSel, gearBtn);
            row.append(chk.row, rightControls);
            indBlock.appendChild(row);
          }
        }
        card.appendChild(indBlock);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'primary-btn';
        doneBtn.textContent = 'Done';
        doneBtn.addEventListener('click', closeAllModals);
        footer.appendChild(doneBtn);
        card.appendChild(footer);
      } else if (activeTab === 'renko') {
        const renkoCfg = snapshot.renko;
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Renko Brick Size & Calculation';
        card.appendChild(title);

        const liveAtrInfo = document.createElement('div');
        liveAtrInfo.className = 'info-banner';
        const pctLabel = renkoCfg.pctValue ?? 0.25;
        if (renkoCfg.boxMode === 'auto_vol') {
          const bpd = renkoCfg.autoBricksPerDay ?? 14;
          const pName =
            renkoCfg.autoPreset === 'scalp'
              ? 'Scalp'
              : renkoCfg.autoPreset === 'swing'
                ? 'Swing'
                : renkoCfg.autoPreset === 'custom'
                  ? 'Custom'
                  : 'Intraday';
          const volStr = snapshot.currentDailyVol > 0 ? `  ·  Daily Vol: ${formatPrice(snapshot.currentDailyVol)}` : '';
          liveAtrInfo.textContent =
            `Active Brick Value: ${formatPrice(snapshot.currentBoxSize)} (Auto ${pName} · ${bpd} B/day)${volStr}`;
        } else if (renkoCfg.boxMode === 'dr_devendra') {
          const divVal = renkoCfg.devendraDivisor ?? 12;
          const atr6hStr =
            snapshot.currentDevendraAtr > 0
              ? `  ·  6H 5D ATR: ${formatPrice(snapshot.currentDevendraAtr)}`
              : '';
          liveAtrInfo.textContent = `Active Brick Value: ${formatPrice(snapshot.currentBoxSize)} (Dr. Devendra ÷${divVal})${atr6hStr}`;
        } else if (renkoCfg.boxMode === 'pct_ltp') {
          liveAtrInfo.textContent =
            `Active Brick Value: ${formatPrice(snapshot.currentBoxSize)} (${pctLabel}% of LTP)  ·  ATR(${renkoCfg.atrLength}): ${formatPrice(snapshot.currentAtrValue)}`;
        } else if (renkoCfg.boxMode === 'pct_compounding') {
          liveAtrInfo.textContent =
            `Active Mode: ${pctLabel}% Compounding (Latest step ~${formatPrice(snapshot.currentBoxSize)})  ·  ATR(${renkoCfg.atrLength}): ${formatPrice(snapshot.currentAtrValue)}`;
        } else if (renkoCfg.boxMode === 'fixed') {
          liveAtrInfo.textContent =
            `Active Brick Value: ${formatPrice(snapshot.currentBoxSize)} (Fixed)  ·  ATR(${renkoCfg.atrLength}): ${formatPrice(snapshot.currentAtrValue)}`;
        } else {
          liveAtrInfo.textContent =
            `Active Brick Value: ${formatPrice(snapshot.currentBoxSize)}  ·  Current ATR(${renkoCfg.atrLength}): ${formatPrice(snapshot.currentAtrValue)}`;
        }
        card.appendChild(liveAtrInfo);

        const explain = document.createElement('div');
        explain.className = 'setting-desc';
        explain.textContent =
          'Auto Volatility & Dr. Devendra Brick Size (6H 5-Day ATR ÷ 12) automatically adapt brick size to any market. Or choose ATR, Fixed Size, or Percentage.';
        card.appendChild(explain);

        const grid = document.createElement('div');
        grid.className = 'form-grid';

        const modeSelect = makeSelect(
          [
            { value: 'auto_vol', label: 'Auto Volatility (Daily ATR Target)' },
            { value: 'dr_devendra', label: 'Dr. Devendra Brick Size' },
            { value: 'atr', label: 'ATR (Chart Timeframe)' },
            { value: 'fixed', label: 'Traditional (Fixed Size)' },
            { value: 'pct_ltp', label: 'Percentage (LTP)' },
            { value: 'pct_compounding', label: 'Percentage (Compounding)' },
          ],
          renkoCfg.boxMode
        );
        const modeField = makeField('Box Size Method', modeSelect);

        const autoPresetSelect = makeSelect(
          [
            { value: 'scalp', label: 'Scalp (Fast · 24 bricks/day)' },
            { value: 'intraday', label: 'Intraday (Balanced · 14 bricks/day)' },
            { value: 'swing', label: 'Swing (Trend · 6 bricks/day)' },
            { value: 'custom', label: 'Custom Bricks / Day' },
          ],
          renkoCfg.autoPreset || 'intraday'
        );
        const autoPresetField = makeField('Auto Style Preset', autoPresetSelect);

        const bricksPerDayInput = makeNumberInput(renkoCfg.autoBricksPerDay ?? 14, { min: 2, max: 120, step: 1 });
        const bricksPerDayField = makeField('Target Bricks / Day', bricksPerDayInput);

        autoPresetSelect.addEventListener('change', () => {
          const presetVal = RENKO_AUTO_PRESETS[autoPresetSelect.value];
          if (presetVal) bricksPerDayInput.value = String(presetVal);
        });
        bricksPerDayInput.addEventListener('input', () => {
          const n = Number(bricksPerDayInput.value);
          const matched = Object.entries(RENKO_AUTO_PRESETS).find(([, v]) => v === n);
          autoPresetSelect.value = matched ? matched[0] : 'custom';
        });

        const atrInput = makeNumberInput(renkoCfg.atrLength, { min: 1, max: 100, step: 1 });
        const atrField = makeField('ATR Length', atrInput);

        const fixedInput = makeNumberInput(renkoCfg.fixedBoxSize || snapshot.currentAtrValue || 50, { min: 0.01, step: 'any' });
        const fixedField = makeField('Fixed Brick Value', fixedInput);

        const pctInput = makeNumberInput(renkoCfg.pctValue ?? 0.25, { min: 0.02, max: 50, step: 0.05 });
        const pctField = makeField('Percentage (%)', pctInput);

        const devendraInput = makeNumberInput(renkoCfg.devendraDivisor ?? 12, { min: 1, max: 200, step: 'any' });
        const devendraField = makeField('6H 5-Day ATR Divisor (Default 12)', devendraInput);

        const renkoMaTypeSel = makeSelect(
          [
            { value: 'None', label: 'None (Raw Price / Classic)' },
            ...MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
          ],
          renkoCfg.sourceMaType || 'None'
        );
        const renkoMaTypeField = makeField('Source Smoothing (MA Type)', renkoMaTypeSel);

        const renkoMaLenInput = makeNumberInput(renkoCfg.sourceMaLength ?? 5, { min: 1, max: 200, step: 1 });
        const renkoMaLenField = makeField('Smoothing Length', renkoMaLenInput);

        const syncVisibility = () => {
          const mode = modeSelect.value;
          autoPresetField.classList.toggle('hidden', mode !== 'auto_vol');
          bricksPerDayField.classList.toggle('hidden', mode !== 'auto_vol');
          devendraField.classList.toggle('hidden', mode !== 'dr_devendra');
          atrField.classList.toggle('hidden', mode !== 'atr');
          fixedField.classList.toggle('hidden', mode !== 'fixed');
          pctField.classList.toggle('hidden', mode !== 'pct_ltp' && mode !== 'pct_compounding');
          renkoMaLenField.classList.toggle('hidden', renkoMaTypeSel.value === 'None');
        };
        modeSelect.addEventListener('change', syncVisibility);
        renkoMaTypeSel.addEventListener('change', syncVisibility);
        syncVisibility();

        grid.append(
          modeField,
          autoPresetField,
          bricksPerDayField,
          devendraField,
          atrField,
          fixedField,
          pctField,
          renkoMaTypeField,
          renkoMaLenField
        );
        card.appendChild(grid);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateRenkoSettings({
            boxMode: 'dr_devendra',
            atrLength: 5,
            fixedBoxSize: snapshot.currentAtrValue || 50,
            pctValue: 0.25,
            autoPreset: 'intraday',
            autoBricksPerDay: 14,
            devendraDivisor: 12,
            sourceMaType: 'None',
            sourceMaLength: 5,
          });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          const validModes = new Set(['atr', 'auto_vol', 'dr_devendra', 'fixed', 'pct_ltp', 'pct_compounding']);
          const selectedMode = validModes.has(modeSelect.value) ? modeSelect.value : 'dr_devendra';
          const rawPct = Number(pctInput.value);
          const rawBpd = Number(bricksPerDayInput.value);
          const rawDiv = Number(devendraInput.value);
          callbacks.onUpdateRenkoSettings({
            boxMode: selectedMode,
            autoPreset: autoPresetSelect.value || 'intraday',
            autoBricksPerDay: Number.isFinite(rawBpd) ? Math.max(2, Math.min(120, Math.round(rawBpd))) : 14,
            devendraDivisor: Number.isFinite(rawDiv) && rawDiv >= 1 ? Math.min(200, rawDiv) : 12,
            atrLength: Math.max(1, Math.min(100, Number(atrInput.value) || 5)),
            fixedBoxSize: Math.max(0.01, Number(fixedInput.value) || snapshot.currentAtrValue || 50),
            pctValue: Number.isFinite(rawPct) ? Math.max(0.02, Math.min(50, rawPct)) : 0.25,
            sourceMaType: renkoMaTypeSel.value || 'None',
            sourceMaLength: Math.max(1, Math.min(200, Math.round(Number(renkoMaLenInput.value) || 5))),
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'smoothed_chart') {
        const cfg = allSettings.smoothed_chart || { length: 10, maType: 'EMA' };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Smoothing Chart Settings';
        card.appendChild(title);

        if (snapshot.chartType === 'smoothed_chart') {
          const info = document.createElement('div');
          info.className = 'info-banner';
          info.textContent =
            cfg.maType === 'None'
              ? 'Active Smoothing: None (Raw Candles)'
              : `Active Smoothing: ${cfg.maType || 'EMA'} (${cfg.length ?? 10} periods)`;
          card.appendChild(info);
        }

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Configure the smoothing length and Moving Average type (EMA, SMA, WMA, HMA, KAMA, VIDYA, etc.) applied to Open, High, Low, and Close prices.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const lenInp = makeNumberInput(cfg.length ?? 10, { min: 1, max: 200, step: 1 });
        const maTypeSel = makeSelect(
          [
            { value: 'None', label: 'None (Raw Candles)' },
            ...MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
          ],
          cfg.maType || 'EMA'
        );
        const lenField = makeField('Smoothing Length', lenInp);
        const maField = makeField('MA Type', maTypeSel);
        const syncSmoothedVis = () => {
          lenField.classList.toggle('hidden', maTypeSel.value === 'None');
        };
        maTypeSel.addEventListener('change', syncSmoothedVis);
        syncSmoothedVis();
        grid.append(maField, lenField);
        card.appendChild(grid);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('smoothed_chart', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('smoothed_chart', {
            length: Math.max(1, Math.min(200, Math.round(Number(lenInp.value) || 10))),
            maType: maTypeSel.value || 'EMA',
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'point_and_figure') {
        const cfg = allSettings.point_and_figure || {
          boxMode: 'atr',
          atrLength: 5,
          fixedBoxSize: 50,
          pctValue: 0.25,
          autoPreset: 'intraday',
          autoBricksPerDay: 14,
          devendraDivisor: 12,
          reversalBoxes: 3,
        };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Point & Figure (X/O) Settings';
        card.appendChild(title);

        if (snapshot.chartType === 'point_and_figure' && snapshot.currentBoxSize > 0) {
          const info = document.createElement('div');
          info.className = 'info-banner';
          info.textContent = `Active Box Size: ${formatPrice(snapshot.currentBoxSize)} · Reversal: ${cfg.reversalBoxes ?? 3} Boxes`;
          card.appendChild(info);
        }

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Configure Point & Figure box sizing method and number of reversal boxes required to flip between X and O columns.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';

        const modeSel = makeSelect(
          [
            { value: 'atr', label: 'ATR (Chart Timeframe)' },
            { value: 'auto_vol', label: 'Auto Volatility (Daily ATR)' },
            { value: 'dr_devendra', label: 'Dr. Devendra Brick Size' },
            { value: 'fixed', label: 'Traditional (Fixed Size)' },
            { value: 'pct_ltp', label: 'Percentage (LTP)' },
          ],
          cfg.boxMode || 'atr'
        );
        const revInp = makeNumberInput(cfg.reversalBoxes ?? 3, { min: 1, max: 10, step: 1 });
        const atrInp = makeNumberInput(cfg.atrLength ?? 5, { min: 1, max: 100, step: 1 });
        const fixedInp = makeNumberInput(cfg.fixedBoxSize ?? 50, { min: 0.01, step: 'any' });
        const pctInp = makeNumberInput(cfg.pctValue ?? 0.25, { min: 0.02, max: 50, step: 0.05 });
        const bpdInp = makeNumberInput(cfg.autoBricksPerDay ?? 14, { min: 2, max: 120, step: 1 });
        const divInp = makeNumberInput(cfg.devendraDivisor ?? 12, { min: 1, max: 200, step: 'any' });

        const fMode = makeField('Box Assignment Method', modeSel);
        const fRev = makeField('Reversal Amount (Boxes)', revInp);
        const fAtr = makeField('ATR Length', atrInp);
        const fFixed = makeField('Fixed Box Size', fixedInp);
        const fPct = makeField('Percentage (%)', pctInp);
        const fBpd = makeField('Target Boxes / Day', bpdInp);
        const fDiv = makeField('6H 5D ATR Divisor', divInp);

        const syncPnf = () => {
          const m = modeSel.value;
          fAtr.classList.toggle('hidden', m !== 'atr');
          fFixed.classList.toggle('hidden', m !== 'fixed');
          fPct.classList.toggle('hidden', m !== 'pct_ltp');
          fBpd.classList.toggle('hidden', m !== 'auto_vol');
          fDiv.classList.toggle('hidden', m !== 'dr_devendra');
        };
        modeSel.addEventListener('change', syncPnf);
        syncPnf();

        grid.append(fMode, fRev, fAtr, fFixed, fPct, fBpd, fDiv);
        card.appendChild(grid);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('point_and_figure', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('point_and_figure', {
            boxMode: modeSel.value,
            reversalBoxes: Math.max(1, Math.min(10, Math.round(Number(revInp.value) || 3))),
            atrLength: Math.max(1, Math.min(100, Math.round(Number(atrInp.value) || 5))),
            fixedBoxSize: Math.max(0.01, Number(fixedInp.value) || 50),
            pctValue: Math.max(0.02, Math.min(50, Number(pctInp.value) || 0.25)),
            autoBricksPerDay: Math.max(2, Math.min(120, Math.round(Number(bpdInp.value) || 14))),
            devendraDivisor: Math.max(1, Math.min(200, Number(divInp.value) || 12)),
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'line_break') {
        const cfg = allSettings.line_break || { lineCount: 3, source: 'close' };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Line Break Settings';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Controls how many prior lines price must exceed to trigger a trend reversal (classic default is 3-Line Break).';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const linesInp = makeNumberInput(cfg.lineCount ?? 3, { min: 1, max: 10, step: 1 });
        const srcSel = makeSelect(
          [
            { value: 'close', label: 'Close Price' },
            { value: 'hl', label: 'High / Low Extremes' },
          ],
          cfg.source || 'close'
        );
        grid.append(makeField('Number of Lines', linesInp), makeField('Price Source', srcSel));
        card.appendChild(grid);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('line_break', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('line_break', {
            lineCount: Math.max(1, Math.min(10, Math.round(Number(linesInp.value) || 3))),
            source: srcSel.value === 'hl' ? 'hl' : 'close',
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'kagi') {
        const cfg = allSettings.kagi || { reversalMode: 'atr', atrLength: 14, pctValue: 1.0, fixedAmount: 50 };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Kagi Chart Settings';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Thick Yang lines appear when breaking above prior Shoulders; thin Yin lines form below prior Waists.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const modeSel = makeSelect(
          [
            { value: 'atr', label: 'ATR Reversal' },
            { value: 'pct', label: 'Percentage Reversal (%)' },
            { value: 'fixed', label: 'Fixed Amount Reversal' },
          ],
          cfg.reversalMode || 'atr'
        );
        const atrInp = makeNumberInput(cfg.atrLength ?? 14, { min: 2, max: 100, step: 1 });
        const pctInp = makeNumberInput(cfg.pctValue ?? 1.0, { min: 0.05, max: 25, step: 0.05 });
        const fixedInp = makeNumberInput(cfg.fixedAmount ?? 50, { min: 0.01, step: 'any' });

        const fMode = makeField('Reversal Method', modeSel);
        const fAtr = makeField('ATR Length', atrInp);
        const fPct = makeField('Reversal Percentage (%)', pctInp);
        const fFixed = makeField('Fixed Reversal Points', fixedInp);

        const syncKagi = () => {
          const m = modeSel.value;
          fAtr.classList.toggle('hidden', m !== 'atr');
          fPct.classList.toggle('hidden', m !== 'pct');
          fFixed.classList.toggle('hidden', m !== 'fixed');
        };
        modeSel.addEventListener('change', syncKagi);
        syncKagi();

        grid.append(fMode, fAtr, fPct, fFixed);
        card.appendChild(grid);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('kagi', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('kagi', {
            reversalMode: modeSel.value,
            atrLength: Math.max(2, Math.min(100, Math.round(Number(atrInp.value) || 14))),
            pctValue: Math.max(0.05, Math.min(25, Number(pctInp.value) || 1.0)),
            fixedAmount: Math.max(0.01, Number(fixedInp.value) || 50),
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'volume_candle') {
        const cfg = allSettings.volume_candle || { lookback: 50, scaleMode: 'relative', minWidthRatio: 0.28, maxWidthRatio: 1.9 };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Volume Candle Settings';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Candle body width dynamically expands or narrows based on traded volume relative to its moving average.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const lbInp = makeNumberInput(cfg.lookback ?? 50, { min: 5, max: 200, step: 1 });
        const modeSel = makeSelect(
          [
            { value: 'relative', label: 'Linear Relative Volume' },
            { value: 'log', label: 'Logarithmic Dampened' },
          ],
          cfg.scaleMode || 'relative'
        );
        const minWInp = makeNumberInput(cfg.minWidthRatio ?? 0.28, { min: 0.15, max: 1.0, step: 0.05 });
        const maxWInp = makeNumberInput(cfg.maxWidthRatio ?? 1.9, { min: 1.1, max: 2.6, step: 0.1 });
        grid.append(
          makeField('Volume Lookback Bars', lbInp),
          makeField('Width Scaling Mode', modeSel),
          makeField('Min Width Ratio', minWInp),
          makeField('Max Width Ratio', maxWInp)
        );
        card.appendChild(grid);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('volume_candle', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('volume_candle', {
            lookback: Math.max(5, Math.min(200, Math.round(Number(lbInp.value) || 50))),
            scaleMode: modeSel.value === 'log' ? 'log' : 'relative',
            minWidthRatio: Math.max(0.15, Math.min(1.0, Number(minWInp.value) || 0.28)),
            maxWidthRatio: Math.max(1.1, Math.min(2.6, Number(maxWInp.value) || 1.9)),
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'auto_zoom') {
        const cfg = allSettings.auto_zoom || {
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
        };

        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Auto Chart Selection (Zoom LOD)';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent =
          'Zoom IN → Exochart · Normal → Candlesticks · Zoom OUT → Heatmap + Session VP · Deep Zoom OUT → Macro Renko Bricks.';
        card.appendChild(desc);

        const sectionsWrap = document.createElement('div');
        sectionsWrap.className = 'tv-settings-sections';

        const makeToggleRow = (labelText, hintText, initialChecked) => {
          const row = document.createElement('div');
          row.className = 'tv-setting-row';
          const lblBox = document.createElement('div');
          lblBox.className = 'tv-setting-row-label';
          const tEl = document.createElement('span');
          tEl.className = 'tv-setting-row-title';
          tEl.textContent = labelText;
          lblBox.appendChild(tEl);
          if (hintText) {
            const hEl = document.createElement('span');
            hEl.className = 'tv-setting-row-hint';
            hEl.textContent = hintText;
            lblBox.appendChild(hEl);
          }
          const ctrl = document.createElement('div');
          ctrl.className = 'tv-setting-row-control';
          let checked = Boolean(initialChecked);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `toggle-switch${checked ? ' on' : ''}`;
          btn.setAttribute('aria-pressed', String(checked));
          const knob = document.createElement('span');
          knob.className = 'toggle-knob';
          btn.appendChild(knob);
          btn.addEventListener('click', () => {
            checked = !checked;
            btn.classList.toggle('on', checked);
            btn.setAttribute('aria-pressed', String(checked));
          });
          ctrl.appendChild(btn);
          row.append(lblBox, ctrl);
          return { row, getChecked: () => checked, btn };
        };

        const modeSec = document.createElement('div');
        modeSec.className = 'tv-settings-section';
        const modeTitle = document.createElement('div');
        modeTitle.className = 'tv-settings-section-title';
        modeTitle.textContent = 'Chart Selection Mode';
        modeSec.appendChild(modeTitle);

        const modeSel = makeSelect(
          [
            { value: 'auto', label: 'Auto Chart Selection (Zoom-Adaptive)' },
            { value: 'normal', label: 'Normal Chart Only (Disabled)' },
          ],
          cfg.enabled !== false ? 'auto' : 'normal'
        );
        const modeRow = document.createElement('div');
        modeRow.className = 'tv-setting-row';
        const modeLblBox = document.createElement('div');
        modeLblBox.className = 'tv-setting-row-label';
        modeLblBox.innerHTML =
          '<span class="tv-setting-row-title">Auto Chart Zoom Mode</span><span class="tv-setting-row-hint">Switch between Zoom-Adaptive LOD and paused normal view inside Auto Chart</span>';
        const modeCtrl = document.createElement('div');
        modeCtrl.className = 'tv-setting-row-control';
        modeCtrl.appendChild(modeSel);
        modeRow.append(modeLblBox, modeCtrl);
        modeSec.appendChild(modeRow);

        const zoomSec = document.createElement('div');
        zoomSec.className = 'tv-settings-section';
        const zoomTitle = document.createElement('div');
        zoomTitle.className = 'tv-settings-section-title';
        zoomTitle.textContent = 'Zoom Triggers (ON / OFF)';
        zoomSec.appendChild(zoomTitle);

        const fpToggle = makeToggleRow(
          'Zoom In → Exochart',
          'Zooming in converts candles into institutional Exochart clusters, Value Area & CVD stats',
          cfg.enableExochartZoomIn !== false && cfg.enableFootprintZoomIn !== false
        );
        const svpToggle = makeToggleRow(
          'Zoom Out → Session Volume Profile',
          'Scaling down overlays horizontal Volume Profile, POC & Value Area',
          cfg.enableSvpZoomOut !== false
        );
        const hmToggle = makeToggleRow(
          'Zoom Out → Heatmap Overlay',
          'Scaling down reveals time-price liquidity Heatmap & resting walls behind candles',
          cfg.enableHeatmapZoomOut !== false
        );
        const renkoToggle = makeToggleRow(
          'Deep Zoom Out → Macro Renko Chart',
          'Zooming very far out automatically converts cramped candles into Green/Red Renko bricks',
          cfg.enableRenkoZoomOut !== false
        );
        zoomSec.append(fpToggle.row, svpToggle.row, hmToggle.row, renkoToggle.row);

        const threshSec = document.createElement('div');
        threshSec.className = 'tv-settings-section';
        const threshTitle = document.createElement('div');
        threshTitle.className = 'tv-settings-section-title';
        threshTitle.textContent = 'Zoom Sensitivity';
        threshSec.appendChild(threshTitle);

        const fpSpacingInp = makeNumberInput(cfg.exochartBarSpacing ?? cfg.footprintBarSpacing ?? 16, { min: 8, max: 140, step: 1 });
        const svpSpacingInp = makeNumberInput(cfg.svpBarSpacing ?? 16, { min: 4, max: 50, step: 0.5 });
        const hmSpacingInp = makeNumberInput(cfg.heatmapBarSpacing ?? 20, { min: 4, max: 50, step: 0.5 });
        const renkoSpacingInp = makeNumberInput(cfg.renkoBarSpacing ?? 2, { min: 0.4, max: 10, step: 0.1 });

        const makeNumRow = (lblTxt, hintTxt, inpEl) => {
          const r = document.createElement('div');
          r.className = 'tv-setting-row';
          const lb = document.createElement('div');
          lb.className = 'tv-setting-row-label';
          lb.innerHTML = `<span class="tv-setting-row-title">${lblTxt}</span><span class="tv-setting-row-hint">${hintTxt}</span>`;
          const ct = document.createElement('div');
          ct.className = 'tv-setting-row-control';
          ct.appendChild(inpEl);
          r.append(lb, ct);
          return r;
        };

        threshSec.append(
          makeNumRow('Exochart Trigger (px/bar)', 'Higher = must zoom in deeper (default 16)', fpSpacingInp),
          makeNumRow('Session VP Trigger (px/bar)', 'Higher = shows Volume Profile earlier (default 16)', svpSpacingInp),
          makeNumRow('Heatmap Trigger (px/bar)', 'Higher = shows Heatmap earlier on zoom out (default 20)', hmSpacingInp),
          makeNumRow('Macro Renko Trigger (px/bar)', 'Lower = converts on deeper zoom out (default 2)', renkoSpacingInp)
        );

        const renkoSec = document.createElement('div');
        renkoSec.className = 'tv-settings-section';
        const renkoTitle = document.createElement('div');
        renkoTitle.className = 'tv-settings-section-title';
        renkoTitle.textContent = 'Macro Renko Calculation';
        renkoSec.appendChild(renkoTitle);

        const activeAzBox = snapshot.autoZoomRenkoBoxSize ?? snapshot.currentBoxSize ?? 0;
        const activeAzMode = cfg.renkoBoxMode || 'dr_devendra';
        const azBanner = document.createElement('div');
        azBanner.className = 'info-banner';
        azBanner.style.marginBottom = '4px';
        azBanner.textContent =
          activeAzMode === 'dr_devendra'
            ? `Active Macro Brick: ${formatPrice(activeAzBox)} (Dr. Devendra ÷${cfg.renkoDevendraDivisor ?? 12})`
            : activeAzMode === 'chart'
              ? `Active Macro Brick: ${formatPrice(activeAzBox)} (Following Renko Tab)`
              : `Active Macro Brick: ${formatPrice(activeAzBox)} (${activeAzMode})`;
        renkoSec.appendChild(azBanner);

        const azBoxModeSel = makeSelect(
          [
            { value: 'dr_devendra', label: 'Dr. Devendra Brick Size (Default)' },
            { value: 'chart', label: 'Follow Main Renko Tab Settings' },
            { value: 'auto_vol', label: 'Auto Volatility (Daily ATR)' },
            { value: 'atr', label: 'ATR (Chart Timeframe)' },
            { value: 'fixed', label: 'Traditional (Fixed Size)' },
            { value: 'pct_ltp', label: 'Percentage (LTP)' },
            { value: 'pct_compounding', label: 'Percentage (Compounding)' },
          ],
          activeAzMode
        );
        const azBoxModeRow = document.createElement('div');
        azBoxModeRow.className = 'tv-setting-row';
        const azBoxModeLbl = document.createElement('div');
        azBoxModeLbl.className = 'tv-setting-row-label';
        azBoxModeLbl.innerHTML =
          '<span class="tv-setting-row-title">Box Size Method</span><span class="tv-setting-row-hint">Default uses Dr. Devendra (6H 5D ATR ÷ Divisor)</span>';
        const azBoxModeCtrl = document.createElement('div');
        azBoxModeCtrl.className = 'tv-setting-row-control';
        azBoxModeCtrl.appendChild(azBoxModeSel);
        azBoxModeRow.append(azBoxModeLbl, azBoxModeCtrl);
        renkoSec.appendChild(azBoxModeRow);

        const azDevDivInp = makeNumberInput(cfg.renkoDevendraDivisor ?? 12, { min: 1, max: 200, step: 'any' });
        const azDevDivRow = makeNumRow('6H 5-Day ATR Divisor', 'Default 12 for Dr. Devendra Renko', azDevDivInp);

        const azAutoPresetSel = makeSelect(
          [
            { value: 'scalp', label: 'Scalp (24 B/day)' },
            { value: 'intraday', label: 'Intraday (14 B/day)' },
            { value: 'swing', label: 'Swing (6 B/day)' },
            { value: 'custom', label: 'Custom Bricks / Day' },
          ],
          cfg.renkoAutoPreset || 'intraday'
        );
        const azAutoPresetRow = document.createElement('div');
        azAutoPresetRow.className = 'tv-setting-row';
        azAutoPresetRow.innerHTML =
          '<div class="tv-setting-row-label"><span class="tv-setting-row-title">Auto Style Preset</span></div>';
        const azAutoPresetCtrl = document.createElement('div');
        azAutoPresetCtrl.className = 'tv-setting-row-control';
        azAutoPresetCtrl.appendChild(azAutoPresetSel);
        azAutoPresetRow.appendChild(azAutoPresetCtrl);

        const azBricksDayInp = makeNumberInput(cfg.renkoAutoBricksPerDay ?? 14, { min: 2, max: 120, step: 1 });
        const azBricksDayRow = makeNumRow('Target Bricks / Day', 'Daily volatility target count', azBricksDayInp);

        azAutoPresetSel.addEventListener('change', () => {
          const pv = RENKO_AUTO_PRESETS[azAutoPresetSel.value];
          if (pv) azBricksDayInp.value = String(pv);
        });
        azBricksDayInp.addEventListener('input', () => {
          const n = Number(azBricksDayInp.value);
          const m = Object.entries(RENKO_AUTO_PRESETS).find(([, v]) => v === n);
          azAutoPresetSel.value = m ? m[0] : 'custom';
        });

        const azAtrInp = makeNumberInput(cfg.renkoAtrLength ?? 5, { min: 1, max: 100, step: 1 });
        const azAtrRow = makeNumRow('ATR Length', 'Chart timeframe ATR period', azAtrInp);

        const azFixedInp = makeNumberInput(cfg.renkoFixedBoxSize || activeAzBox || 50, { min: 0.01, step: 'any' });
        const azFixedRow = makeNumRow('Fixed Brick Value', 'Static price step per brick', azFixedInp);

        const azPctInp = makeNumberInput(cfg.renkoPctValue ?? 0.25, { min: 0.02, max: 50, step: 0.05 });
        const azPctRow = makeNumRow('Percentage (%)', 'Percent move per Renko brick', azPctInp);

        renkoSec.append(azDevDivRow, azAutoPresetRow, azBricksDayRow, azAtrRow, azFixedRow, azPctRow);

        const syncAzRenkoVis = () => {
          const m = azBoxModeSel.value;
          azDevDivRow.classList.toggle('hidden', m !== 'dr_devendra');
          azAutoPresetRow.classList.toggle('hidden', m !== 'auto_vol');
          azBricksDayRow.classList.toggle('hidden', m !== 'auto_vol');
          azAtrRow.classList.toggle('hidden', m !== 'atr');
          azFixedRow.classList.toggle('hidden', m !== 'fixed');
          azPctRow.classList.toggle('hidden', m !== 'pct_ltp' && m !== 'pct_compounding');
        };
        azBoxModeSel.addEventListener('change', syncAzRenkoVis);
        syncAzRenkoVis();

        const syncDisabled = () => {
          const isNormal = modeSel.value === 'normal';
          zoomSec.style.opacity = isNormal ? '0.45' : '1';
          zoomSec.style.pointerEvents = isNormal ? 'none' : 'auto';
          threshSec.style.opacity = isNormal ? '0.45' : '1';
          threshSec.style.pointerEvents = isNormal ? 'none' : 'auto';
          renkoSec.style.opacity = isNormal ? '0.45' : '1';
          renkoSec.style.pointerEvents = isNormal ? 'none' : 'auto';
        };
        modeSel.addEventListener('change', syncDisabled);
        syncDisabled();

        sectionsWrap.append(modeSec, zoomSec, threshSec, renkoSec);
        card.appendChild(sectionsWrap);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('auto_zoom', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          const validModes = new Set(['dr_devendra', 'chart', 'auto_vol', 'atr', 'fixed', 'pct_ltp', 'pct_compounding']);
          const rawDiv = Number(azDevDivInp.value);
          const rawBpd = Number(azBricksDayInp.value);
          const rawPct = Number(azPctInp.value);
          callbacks.onUpdateChartSettings?.('auto_zoom', {
            defaultsVer: 6,
            enabled: modeSel.value === 'auto',
            enableExochartZoomIn: fpToggle.getChecked(),
            enableFootprintZoomIn: fpToggle.getChecked(),
            enableSvpZoomOut: svpToggle.getChecked(),
            enableHeatmapZoomOut: hmToggle.getChecked(),
            enableRenkoZoomOut: renkoToggle.getChecked(),
            exochartBarSpacing: Math.max(8, Math.min(140, Number(fpSpacingInp.value) || 16)),
            footprintBarSpacing: Math.max(8, Math.min(140, Number(fpSpacingInp.value) || 16)),
            svpBarSpacing: Math.max(4, Math.min(50, Number(svpSpacingInp.value) || 16)),
            heatmapBarSpacing: Math.max(4, Math.min(50, Number(hmSpacingInp.value) || 20)),
            renkoBarSpacing: Math.max(0.4, Math.min(10, Number(renkoSpacingInp.value) || 2)),
            renkoBoxMode: validModes.has(azBoxModeSel.value) ? azBoxModeSel.value : 'dr_devendra',
            renkoDevendraDivisor: Number.isFinite(rawDiv) && rawDiv >= 1 ? Math.min(200, rawDiv) : 12,
            renkoAutoPreset: azAutoPresetSel.value || 'intraday',
            renkoAutoBricksPerDay: Number.isFinite(rawBpd) ? Math.max(2, Math.min(120, Math.round(rawBpd))) : 14,
            renkoAtrLength: Math.max(1, Math.min(100, Number(azAtrInp.value) || 5)),
            renkoFixedBoxSize: Math.max(0.01, Number(azFixedInp.value) || activeAzBox || 50),
            renkoPctValue: Number.isFinite(rawPct) ? Math.max(0.02, Math.min(50, rawPct)) : 0.25,
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'volume_footprint') {
        const cfg = allSettings.volume_footprint || {
          rowsPerBar: 8,
          imbalanceRatio: 3.0,
          displayMode: 'bid_ask',
          colorTheme: 'bid_ask_classic',
          showPoc: true,
          showDelta: true,
        };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Volume Footprint Settings';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Customize intra-candle Bid/Ask rows, imbalance highlights, Point of Control (POC) box, and bar Delta pill.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const rowsInp = makeNumberInput(cfg.rowsPerBar ?? 8, { min: 4, max: 18, step: 1 });
        const imbInp = makeNumberInput(cfg.imbalanceRatio ?? 3.0, { min: 1.5, max: 10, step: 0.25 });
        const modeSel = makeSelect(
          [
            { value: 'bid_ask', label: 'Bid / Ask Split' },
            { value: 'delta', label: 'Net Delta Profile' },
            { value: 'total', label: 'Total Volume Rows' },
          ],
          cfg.displayMode || 'bid_ask'
        );
        const colThemeSel = makeSelect(
          [
            { value: 'bid_ask_classic', label: 'Classic Bid/Ask (Red / Green)' },
            { value: 'chart_theme', label: 'Chart Candle Colors' },
          ],
          cfg.colorTheme || 'bid_ask_classic'
        );
        grid.append(
          makeField('Rows Per Candle', rowsInp),
          makeField('Imbalance Ratio (x)', imbInp),
          makeField('Footprint Display Mode', modeSel),
          makeField('Footprint Colors', colThemeSel)
        );
        card.appendChild(grid);

        const chkPoc = makeCheckbox('Highlight Point of Control (POC)', cfg.showPoc !== false);
        const chkDelta = makeCheckbox('Show Bar Delta Pill Below Candle', cfg.showDelta !== false);
        card.append(chkPoc.row, chkDelta.row);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('volume_footprint', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('volume_footprint', {
            rowsPerBar: Math.max(4, Math.min(18, Math.round(Number(rowsInp.value) || 8))),
            imbalanceRatio: Math.max(1.5, Math.min(10, Number(imbInp.value) || 3.0)),
            displayMode: modeSel.value,
            colorTheme: colThemeSel.value,
            showPoc: chkPoc.input.checked,
            showDelta: chkDelta.input.checked,
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'exochart') {
        const cfg = allSettings.exochart || {
          rowsPerBar: 10,
          imbalanceRatio: 3.0,
          valueAreaPct: 70,
          displayMode: 'bid_ask',
          colorTheme: 'exochart_pro',
          showPoc: true,
          showValueArea: true,
          showStatsTable: true,
        };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Exochart Settings';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Configure institutional order flow clusters, Value Area (VAH/VAL), Point of Control (VPOC), diagonal imbalances, and CVD stats.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const rowsInp = makeNumberInput(cfg.rowsPerBar ?? 10, { min: 4, max: 20, step: 1 });
        const imbInp = makeNumberInput(cfg.imbalanceRatio ?? 3.0, { min: 1.5, max: 10, step: 0.25 });
        const vaInp = makeNumberInput(cfg.valueAreaPct ?? 70, { min: 10, max: 95, step: 5 });
        const colThemeSel = makeSelect(
          [
            { value: 'exochart_pro', label: 'Exochart Pro (Cyan / Crimson / Gold)' },
            { value: 'matrix', label: 'Matrix Terminal (Emerald / Red)' },
            { value: 'icefire', label: 'Ice & Fire (Electric Blue / Orange)' },
          ],
          cfg.colorTheme || 'exochart_pro'
        );
        const modeSel = makeSelect(
          [
            { value: 'bid_ask', label: 'Bid × Ask Split Clusters' },
            { value: 'delta', label: 'Net Delta Profile Clusters' },
          ],
          cfg.displayMode || 'bid_ask'
        );
        grid.append(
          makeField('Rows Per Candle', rowsInp),
          makeField('Imbalance Ratio (x)', imbInp),
          makeField('Value Area % (VAH/VAL)', vaInp),
          makeField('Color Theme', colThemeSel),
          makeField('Cluster Mode', modeSel)
        );
        card.appendChild(grid);

        const chkPoc = makeCheckbox('Highlight Point of Control (VPOC)', cfg.showPoc !== false);
        const chkVa = makeCheckbox('Show Candle Value Area Bracket (VAH / VAL)', cfg.showValueArea !== false);
        const chkStats = makeCheckbox('Show Cluster Statistics Table (Vol / Δ / CVD / Min-Max)', cfg.showStatsTable !== false);
        card.append(chkPoc.row, chkVa.row, chkStats.row);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('exochart', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('exochart', {
            rowsPerBar: Math.max(4, Math.min(20, Math.round(Number(rowsInp.value) || 10))),
            imbalanceRatio: Math.max(1.5, Math.min(10, Number(imbInp.value) || 3.0)),
            valueAreaPct: Math.max(10, Math.min(95, Math.round(Number(vaInp.value) || 70))),
            colorTheme: colThemeSel.value,
            displayMode: modeSel.value,
            showPoc: chkPoc.input.checked,
            showValueArea: chkVa.input.checked,
            showStatsTable: chkStats.input.checked,
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'session_volume_profile') {
        const cfg = allSettings.session_volume_profile || {
          rowCount: 24,
          valueAreaPct: 70,
          profileWidthPct: 38,
          sessionGrouping: 'auto',
          showPoc: true,
          showValueArea: true,
          splitUpDown: true,
        };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Session Volume Profile (SVP) Settings';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Horizontal volume distribution histogram anchored to each trading session with Value Area (VAH/VAL) and POC.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const rowsInp = makeNumberInput(cfg.rowCount ?? 24, { min: 8, max: 60, step: 1 });
        const vaInp = makeNumberInput(cfg.valueAreaPct ?? 70, { min: 10, max: 95, step: 5 });
        const widthInp = makeNumberInput(cfg.profileWidthPct ?? 38, { min: 15, max: 80, step: 2 });
        const sessSel = makeSelect(
          [
            { value: 'auto', label: 'Auto (Based on Timeframe)' },
            { value: 'daily', label: 'Daily Sessions' },
            { value: 'weekly', label: 'Weekly Sessions' },
          ],
          cfg.sessionGrouping || 'auto'
        );
        grid.append(
          makeField('Price Row Bins', rowsInp),
          makeField('Value Area (%)', vaInp),
          makeField('Histogram Width (% of Session)', widthInp),
          makeField('Session Grouping', sessSel)
        );
        card.appendChild(grid);

        const chkPoc = makeCheckbox('Show Point of Control (POC) Line', cfg.showPoc !== false);
        const chkVa = makeCheckbox('Shade Value Area (VAH / VAL)', cfg.showValueArea !== false);
        const chkSplit = makeCheckbox('Split Bullish / Bearish Volume', cfg.splitUpDown !== false);
        card.append(chkPoc.row, chkVa.row, chkSplit.row);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('session_volume_profile', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('session_volume_profile', {
            rowCount: Math.max(8, Math.min(60, Math.round(Number(rowsInp.value) || 24))),
            valueAreaPct: Math.max(10, Math.min(95, Number(vaInp.value) || 70)),
            profileWidthPct: Math.max(15, Math.min(80, Number(widthInp.value) || 38)),
            sessionGrouping: sessSel.value,
            showPoc: chkPoc.input.checked,
            showValueArea: chkVa.input.checked,
            splitUpDown: chkSplit.input.checked,
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'tpo') {
        const cfg = allSettings.tpo || {
          rowsCount: 22,
          periodMinutes: 30,
          valueAreaPct: 70,
          ibPeriods: 2,
          sessionGrouping: 'auto',
          showCandles: true,
          showLetters: true,
          showPoc: true,
        };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Time Price Opportunity (TPO / Market Profile)';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Plots lettered Market Profile periods (A, B, C...) with Initial Balance (IB), Value Area, and POC per session.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const rowsInp = makeNumberInput(cfg.rowsCount ?? 22, { min: 8, max: 48, step: 1 });
        const periodInp = makeNumberInput(cfg.periodMinutes ?? 30, { min: 5, max: 240, step: 5 });
        const vaInp = makeNumberInput(cfg.valueAreaPct ?? 70, { min: 10, max: 95, step: 5 });
        const ibInp = makeNumberInput(cfg.ibPeriods ?? 2, { min: 1, max: 6, step: 1 });
        const sessSel = makeSelect(
          [
            { value: 'auto', label: 'Auto (Based on Timeframe)' },
            { value: 'daily', label: 'Daily Sessions' },
            { value: 'weekly', label: 'Weekly Sessions' },
          ],
          cfg.sessionGrouping || 'auto'
        );
        grid.append(
          makeField('TPO Price Rows', rowsInp),
          makeField('Period Block Size (Minutes)', periodInp),
          makeField('Value Area (%)', vaInp),
          makeField('Initial Balance Periods', ibInp),
          makeField('Session Grouping', sessSel)
        );
        card.appendChild(grid);

        const chkLetters = makeCheckbox('Show Period Letters (A, B, C...)', cfg.showLetters !== false);
        const chkCandles = makeCheckbox('Overlay Price Candles', cfg.showCandles !== false);
        const chkPoc = makeCheckbox('Show TPO POC Line', cfg.showPoc !== false);
        card.append(chkLetters.row, chkCandles.row, chkPoc.row);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('tpo', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('tpo', {
            rowsCount: Math.max(8, Math.min(48, Math.round(Number(rowsInp.value) || 22))),
            periodMinutes: Math.max(5, Math.min(240, Math.round(Number(periodInp.value) || 30))),
            valueAreaPct: Math.max(10, Math.min(95, Number(vaInp.value) || 70)),
            ibPeriods: Math.max(1, Math.min(6, Math.round(Number(ibInp.value) || 2))),
            sessionGrouping: sessSel.value,
            showLetters: chkLetters.input.checked,
            showCandles: chkCandles.input.checked,
            showPoc: chkPoc.input.checked,
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'heatmap') {
        const cfg = allSettings.heatmap || {
          priceBins: 36,
          persistence: 14,
          palette: 'thermal',
          threshold: 14,
          showCandles: true,
          showWalls: true,
          showColorScale: true,
        };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'Heatmap Chart Settings';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = 'Visualizes time-price resting liquidity intensity bands, orderflow volume clusters, and high-density liquidity walls.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const binsInp = makeNumberInput(cfg.priceBins ?? 36, { min: 16, max: 80, step: 2 });
        const persistInp = makeNumberInput(cfg.persistence ?? 14, { min: 2, max: 48, step: 1 });
        const threshInp = makeNumberInput(cfg.threshold ?? 14, { min: 2, max: 60, step: 2 });
        const paletteSel = makeSelect(
          [
            { value: 'thermal', label: 'Thermal Glow (Indigo → Gold)' },
            { value: 'inferno', label: 'Inferno (Plum → Flame)' },
            { value: 'oceanic', label: 'Oceanic (Slate → Cyan)' },
            { value: 'delta_flow', label: 'Buy / Sell Polarity' },
          ],
          cfg.palette || 'thermal'
        );
        grid.append(
          makeField('Price Resolution (Bins)', binsInp),
          makeField('Liquidity Persistence (Bars)', persistInp),
          makeField('Cutoff Threshold (%)', threshInp),
          makeField('Color Palette', paletteSel)
        );
        card.appendChild(grid);

        const chkCandles = makeCheckbox('Overlay Price Candles (Off = Trace Line)', cfg.showCandles !== false);
        const chkWalls = makeCheckbox('Highlight Resting Liquidity Walls', cfg.showWalls !== false);
        const chkScale = makeCheckbox('Show Heat Intensity Scale Bar', cfg.showColorScale !== false);
        card.append(chkCandles.row, chkWalls.row, chkScale.row);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('heatmap', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('heatmap', {
            priceBins: Math.max(16, Math.min(80, Math.round(Number(binsInp.value) || 36))),
            persistence: Math.max(2, Math.min(48, Math.round(Number(persistInp.value) || 14))),
            threshold: Math.max(2, Math.min(60, Math.round(Number(threshInp.value) || 14))),
            palette: paletteSel.value,
            showCandles: chkCandles.input.checked,
            showWalls: chkWalls.input.checked,
            showColorScale: chkScale.input.checked,
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      } else if (activeTab === 'dom_heatmap') {
        const cfg = allSettings.dom_heatmap || {
          priceBins: 44,
          persistence: 16,
          palette: 'bookmap_pro',
          threshold: 10,
          domWidthPx: 148,
          showDomLadder: true,
          showTradeBubbles: true,
          showWalls: true,
          showCandles: true,
        };
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = 'DOM Heatmap Settings';
        card.appendChild(title);

        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent =
          'Bookmap-style orderbook liquidity heatmap showing resting Bid/Ask depth, live right-edge DOM ladder, aggressive volume bubbles, and liquidity walls.';
        card.appendChild(desc);

        const grid = document.createElement('div');
        grid.className = 'form-grid';
        const binsInp = makeNumberInput(cfg.priceBins ?? 44, { min: 20, max: 84, step: 2 });
        const persistInp = makeNumberInput(cfg.persistence ?? 16, { min: 2, max: 48, step: 1 });
        const threshInp = makeNumberInput(cfg.threshold ?? 10, { min: 2, max: 55, step: 2 });
        const widthInp = makeNumberInput(cfg.domWidthPx ?? 148, { min: 100, max: 220, step: 4 });
        const paletteSel = makeSelect(
          [
            { value: 'bookmap_pro', label: 'Bookmap Pro (Bid Green / Ask Red)' },
            { value: 'cyber_depth', label: 'Cyber Depth (Cyan / Magenta)' },
            { value: 'thermal', label: 'Thermal Glow (Indigo → Gold)' },
          ],
          cfg.palette || 'bookmap_pro'
        );
        grid.append(
          makeField('Price Resolution (Bins)', binsInp),
          makeField('Orderbook Persistence (Bars)', persistInp),
          makeField('Depth Cutoff Threshold (%)', threshInp),
          makeField('DOM Ladder Width (px)', widthInp),
          makeField('Heatmap Palette', paletteSel)
        );
        card.appendChild(grid);

        const chkLadder = makeCheckbox('Show Live Right-Side DOM Ladder', cfg.showDomLadder !== false);
        const chkBubbles = makeCheckbox('Show Aggressive Volume Trade Bubbles', cfg.showTradeBubbles !== false);
        const chkWalls = makeCheckbox('Highlight Resting Bid/Ask Walls', cfg.showWalls !== false);
        const chkCandles = makeCheckbox('Overlay Price Candles (Off = Trace Line)', cfg.showCandles !== false);
        card.append(chkLadder.row, chkBubbles.row, chkWalls.row, chkCandles.row);

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('dom_heatmap', null, { reset: true });
          closeAllModals();
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Apply Settings';
        saveBtn.addEventListener('click', () => {
          callbacks.onUpdateChartSettings?.('dom_heatmap', {
            priceBins: Math.max(20, Math.min(84, Math.round(Number(binsInp.value) || 44))),
            persistence: Math.max(2, Math.min(48, Math.round(Number(persistInp.value) || 16))),
            threshold: Math.max(2, Math.min(55, Math.round(Number(threshInp.value) || 10))),
            domWidthPx: Math.max(100, Math.min(220, Math.round(Number(widthInp.value) || 148))),
            palette: paletteSel.value,
            showDomLadder: chkLadder.input.checked,
            showTradeBubbles: chkBubbles.input.checked,
            showWalls: chkWalls.input.checked,
            showCandles: chkCandles.input.checked,
          });
          closeAllModals();
        });
        footer.append(resetBtn, saveBtn);
        card.appendChild(footer);
      }

      settingsBodyEl.appendChild(card);
    }

    renderSettingsTab();
  }

  function openConfirmModal({
    title = 'Confirm Action',
    message = '',
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    danger = false,
    onConfirm = null,
  } = {}) {
    openModal(modalSettings);
    settingsBodyEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'setting-card';
    card.style.cssText = 'display: flex; flex-direction: column; gap: 14px;';

    const titleEl = document.createElement('div');
    titleEl.className = 'setting-title';
    titleEl.textContent = title;
    card.appendChild(titleEl);

    if (message) {
      const msgEl = document.createElement('div');
      msgEl.className = 'setting-desc';
      msgEl.style.cssText = 'font-size: 13px; line-height: 1.5; color: var(--tv-text);';
      msgEl.textContent = message;
      card.appendChild(msgEl);
    }

    const footer = document.createElement('div');
    footer.className = 'sheet-footer';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'secondary-btn';
    cancelBtn.textContent = cancelLabel;
    cancelBtn.addEventListener('click', closeAllModals);

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'primary-btn';
    if (danger) {
      confirmBtn.style.background = '#dc2626';
      confirmBtn.style.borderColor = '#ef4444';
      confirmBtn.style.color = '#ffffff';
    }
    confirmBtn.textContent = confirmLabel;
    confirmBtn.addEventListener('click', async () => {
      confirmBtn.disabled = true;
      cancelBtn.disabled = true;
      confirmBtn.textContent = 'Resetting...';
      try {
        await onConfirm?.();
      } catch {
        closeAllModals();
      }
    });

    footer.append(cancelBtn, confirmBtn);
    card.appendChild(footer);
    settingsBodyEl.appendChild(card);
  }

  // =========================================================================
  // TradingView Top-Left Legend Updates
  // =========================================================================
  function updateLegend({
    meta,
    interval,
    chartType,
    renkoInfo,
    chartRenko,
    chartSettings,
    bar,
    activeIndicators,
    indicatorManager,
  }) {
    const friendlySym = getFriendlySymbolName(meta.symbol, meta.name);
    document.getElementById('topbar-symbol').textContent = friendlySym;
    document.getElementById('legend-title').textContent = friendlySym;
    document.getElementById('legend-tf').textContent = formatTimeframeCode(interval);
    document.getElementById('legend-exchange').textContent = meta.exchange || 'Yahoo';

    const extBadgeEl = document.getElementById('legend-ext-badge');
    if (extBadgeEl) {
      const sessCfg = chartSettings?.sessions || {};
      const showPre = Boolean(sessCfg.showPreMarket);
      const showPost = Boolean(sessCfg.showAfterMarket);
      if (showPre || showPost) {
        extBadgeEl.textContent = showPre && showPost ? 'ETH: PRE+POST' : showPre ? 'ETH: PRE' : 'ETH: POST';
        extBadgeEl.classList.remove('hidden');
      } else {
        extBadgeEl.classList.add('hidden');
      }
    }

    const chartInfoEl = document.getElementById('legend-chart-info');
    if (chartType === 'renko' && renkoInfo) {
      chartInfoEl.classList.remove('hidden');
      if (renkoInfo.boxMode === 'auto_vol') {
        const bpd = renkoInfo.autoBricksPerDay ?? 14;
        const lbl =
          renkoInfo.autoPreset === 'scalp'
            ? 'Scalp'
            : renkoInfo.autoPreset === 'swing'
              ? 'Swing'
              : renkoInfo.autoPreset === 'custom'
                ? 'Custom'
                : 'Intraday';
        chartInfoEl.textContent = `Renko · Brick Size: ${formatPrice(renkoInfo.boxSize)} (Auto ${lbl} · ${bpd}B/d)`;
      } else if (renkoInfo.boxMode === 'dr_devendra') {
        chartInfoEl.textContent = `Renko · Brick Size: ${formatPrice(renkoInfo.boxSize)} (Dr. Devendra ÷${renkoInfo.devendraDivisor ?? 12})`;
      } else if (renkoInfo.boxMode === 'fixed') {
        chartInfoEl.textContent = `Renko · Brick Size: ${formatPrice(renkoInfo.boxSize)} (Fixed)`;
      } else if (renkoInfo.boxMode === 'pct_ltp') {
        chartInfoEl.textContent = `Renko · Brick Size: ${formatPrice(renkoInfo.boxSize)} (${renkoInfo.pctValue ?? 0.25}% LTP)`;
      } else if (renkoInfo.boxMode === 'pct_compounding') {
        chartInfoEl.textContent = `Renko · ${renkoInfo.pctValue ?? 0.25}% Compounding (~${formatPrice(renkoInfo.boxSize)})`;
      } else {
        chartInfoEl.textContent = `Renko · Brick Size: ${formatPrice(renkoInfo.boxSize)} (ATR ${renkoInfo.atrLength})`;
      }
    } else if (chartType === 'point_and_figure') {
      chartInfoEl.classList.remove('hidden');
      const boxVal = renkoInfo?.boxSize || chartRenko?.boxSize || 0;
      const revCount = chartSettings?.point_and_figure?.reversalBoxes ?? 3;
      chartInfoEl.textContent =
        boxVal > 0
          ? `Point & Figure · Box: ${formatPrice(boxVal)} (${revCount}-Box Rev)`
          : `Point & Figure (${revCount}-Box Rev)`;
    } else if (chartType === 'line_break') {
      chartInfoEl.classList.remove('hidden');
      const linesN = chartSettings?.line_break?.lineCount ?? 3;
      chartInfoEl.textContent = `Line Break (${linesN}-Line · Tap for Settings)`;
    } else if (chartType === 'kagi') {
      chartInfoEl.classList.remove('hidden');
      const kCfg = chartSettings?.kagi;
      const modeLbl = kCfg?.reversalMode === 'pct' ? `${kCfg.pctValue ?? 1}%` : kCfg?.reversalMode === 'fixed' ? `Fixed ${kCfg.fixedAmount ?? 50}` : `ATR ${kCfg?.atrLength ?? 14}`;
      chartInfoEl.textContent = `Kagi (${modeLbl} Reversal · Yang/Yin)`;
    } else if (chartType === 'volume_candle') {
      chartInfoEl.classList.remove('hidden');
      chartInfoEl.textContent = `Volume Candles (${chartSettings?.volume_candle?.scaleMode === 'log' ? 'Log' : 'Relative'} Width)`;
    } else if (chartType === 'volume_footprint') {
      chartInfoEl.classList.remove('hidden');
      const rows = chartSettings?.volume_footprint?.rowsPerBar ?? 8;
      chartInfoEl.textContent = `Volume Footprint (${rows} Rows · POC & Delta)`;
    } else if (chartType === 'exochart') {
      chartInfoEl.classList.remove('hidden');
      const exo = chartSettings?.exochart;
      const rows = exo?.rowsPerBar ?? 10;
      const va = exo?.valueAreaPct ?? 70;
      chartInfoEl.textContent = `Exochart (${rows} Clusters · VA ${va}% · CVD & VPOC)`;
    } else if (chartType === 'session_volume_profile') {
      chartInfoEl.classList.remove('hidden');
      const bins = chartSettings?.session_volume_profile?.rowCount ?? 24;
      chartInfoEl.textContent = `Session Volume Profile (${bins} Bins · VA ${chartSettings?.session_volume_profile?.valueAreaPct ?? 70}%)`;
    } else if (chartType === 'tpo') {
      chartInfoEl.classList.remove('hidden');
      const pm = chartSettings?.tpo?.periodMinutes ?? 30;
      chartInfoEl.textContent = `TPO Market Profile (${pm}m Periods · IB/VA/POC)`;
    } else if (chartType === 'heatmap') {
      chartInfoEl.classList.remove('hidden');
      const hm = chartSettings?.heatmap;
      const palLbl =
        hm?.palette === 'inferno'
          ? 'Inferno'
          : hm?.palette === 'oceanic'
            ? 'Oceanic'
            : hm?.palette === 'delta_flow'
              ? 'Polarity'
              : 'Thermal';
      chartInfoEl.textContent = `Heatmap (${hm?.priceBins ?? 36} Bins · ${palLbl})`;
    } else if (chartType === 'dom_heatmap') {
      chartInfoEl.classList.remove('hidden');
      const dh = chartSettings?.dom_heatmap;
      const palLbl =
        dh?.palette === 'cyber_depth'
          ? 'Cyber Depth'
          : dh?.palette === 'thermal'
            ? 'Thermal'
            : 'Bookmap Pro';
      chartInfoEl.textContent = `DOM Heatmap (${dh?.priceBins ?? 44} Bins · ${palLbl}${dh?.showDomLadder !== false ? ' · DOM Ladder' : ''})`;
    } else if (chartType === 'auto_chart') {
      chartInfoEl.classList.remove('hidden');
      chartInfoEl.textContent =
        chartSettings?.auto_zoom?.enabled !== false
          ? 'Auto Chart · Zoom LOD (Exochart / SVP / Heatmap / Renko)'
          : 'Auto Chart · Paused (Normal Candles)';
    } else if (chartType === 'heikin_ashi') {
      chartInfoEl.classList.remove('hidden');
      chartInfoEl.textContent = 'Heikin Ashi';
    } else if (chartType === 'candlesticks' || chartType === 'candles') {
      chartInfoEl.classList.add('hidden');
      chartInfoEl.textContent = '';
    } else if (chartType === 'hollow_candles') {
      chartInfoEl.classList.remove('hidden');
      chartInfoEl.textContent = 'Hollow Candles';
    } else if (chartType === 'smoothed_ha') {
      chartInfoEl.classList.remove('hidden');
      chartInfoEl.textContent = 'Smoothed Heikin Ashi (EMA 5)';
    } else if (chartType === 'smoothed_chart') {
      chartInfoEl.classList.remove('hidden');
      const sc = chartSettings?.smoothed_chart;
      chartInfoEl.textContent =
        sc?.maType === 'None'
          ? 'Smoothing Chart (None · Raw)'
          : `Smoothing Chart (${sc?.maType || 'EMA'} ${sc?.length ?? 10})`;
    } else if (chartType === 'ohlc_bars') {
      chartInfoEl.classList.remove('hidden');
      chartInfoEl.textContent = 'OHLC Bars';
    } else if (chartType === 'area_line') {
      chartInfoEl.classList.remove('hidden');
      chartInfoEl.textContent = 'Gradient Area';
    } else {
      chartInfoEl.classList.add('hidden');
      chartInfoEl.textContent = '';
    }

    const priceWrap = document.getElementById('legend-price-wrap');
    const mobTopPrice = document.getElementById('mobile-topbar-price');
    priceWrap.innerHTML = '';
    if (mobTopPrice) {
      mobTopPrice.textContent = '';
      mobTopPrice.className = 'mobile-topbar-price';
    }
    if (Number.isFinite(meta.regularMarketPrice) && meta.regularMarketPrice > 0) {
      const price = meta.regularMarketPrice;
      const prev = meta.previousClose || price;
      const diff = price - prev;
      const pct = prev > 0 ? (diff / prev) * 100 : 0;
      const cls = diff >= 0 ? 'val-up' : 'val-down';
      const sign = diff >= 0 ? '+' : '';

      const priceSpan = document.createElement('span');
      priceSpan.className = cls;
      priceSpan.textContent = `${formatPrice(price)}  ${sign}${formatPrice(diff)} (${sign}${pct.toFixed(2)}%)`;
      priceWrap.appendChild(priceSpan);

      if (mobTopPrice) {
        mobTopPrice.classList.add(cls);
        mobTopPrice.textContent = `${formatPrice(price)} (${sign}${pct.toFixed(2)}%)`;
      }
    }

    const ohlcRow = document.getElementById('legend-ohlc');
    const candlePtsEl = document.getElementById('legend-candle-pts');
    ohlcRow.innerHTML = '';
    if (candlePtsEl) {
      candlePtsEl.textContent = '';
      candlePtsEl.className = 'legend-candle-pts';
    }
    if (bar) {
      const isUp = bar.close >= bar.open;
      const valCls = isUp ? 'val-up' : 'val-down';
      const items = [
        ['O', bar.open],
        ['H', bar.high],
        ['L', bar.low],
        ['C', bar.close],
      ];
      for (const [label, num] of items) {
        const span = document.createElement('span');
        span.className = 'ohlc-item';
        span.textContent = label;
        const strong = document.createElement('strong');
        strong.className = valCls;
        strong.textContent = formatPrice(num);
        span.appendChild(strong);
        ohlcRow.appendChild(span);
      }

      const ptsInfo = getCandlePointsDisplay(bar);
      if (ptsInfo) {
        const ptsSpan = document.createElement('span');
        ptsSpan.className = 'ohlc-item';
        ptsSpan.textContent = 'Pts';
        const ptsStrong = document.createElement('strong');
        ptsStrong.className = ptsInfo.cls;
        ptsStrong.textContent = ptsInfo.text;
        ptsSpan.appendChild(ptsStrong);
        ohlcRow.appendChild(ptsSpan);

        if (candlePtsEl) {
          candlePtsEl.className = `legend-candle-pts ${ptsInfo.cls}`;
          candlePtsEl.textContent = `· ${ptsInfo.text}`;
        }
      }
    }

    const indList = document.getElementById('legend-indicators');
    indList.innerHTML = '';

    const defTotals = new Map();
    for (const inst of activeIndicators) {
      defTotals.set(inst.id, (defTotals.get(inst.id) || 0) + 1);
    }
    const defOrdinals = new Map();

    for (const instance of activeIndicators) {
      const def = getIndicatorDefinition(instance.id);
      if (!def) continue;

      const instanceKey = instance.instanceId || instance.id;
      const ord = (defOrdinals.get(instance.id) || 0) + 1;
      defOrdinals.set(instance.id, ord);
      const multiTag = (defTotals.get(instance.id) || 0) > 1 ? ` #${ord}` : '';

      const valInfo = instance.visible
        ? indicatorManager.getLegendValue(instanceKey, bar?.time)
        : null;

      const row = document.createElement('div');
      row.className = 'indicator-legend-row';

      const dotEl = document.createElement('span');
      const dotDirCls =
        valInfo?.direction === 1 ? 'is-up' : valInfo?.direction === -1 ? 'is-down' : '';
      dotEl.className = `indicator-legend-dot ${dotDirCls}`;
      row.appendChild(dotEl);

      const nameEl = document.createElement('span');
      nameEl.className = 'indicator-legend-name clickable';
      nameEl.title = `Configure ${def.name}${multiTag}`;
      nameEl.addEventListener('click', () => openIndicatorSettingsModal(instanceKey));

      const resolveModeTag = (p) => {
        const isChartSynced = !p.renkoBoxMode || p.renkoBoxMode === 'chart';
        const eff = isChartSynced && chartRenko ? chartRenko : null;
        return formatRenkoModeTag(
          eff ? eff.boxMode : p.renkoBoxMode,
          eff ? eff.atrLength : p.renkoAtrLength,
          eff ? eff.pctValue : p.renkoPctValue,
          eff ? eff.autoPreset : p.renkoAutoPreset,
          eff ? eff.autoBricksPerDay : p.renkoBricksPerDay,
          eff ? eff.devendraDivisor : p.renkoDevendraDivisor
        );
      };

      if (instance.id === 'renko_reversal_line') {
        const tf = instance.params.timeframe || 'chart';
        const renkoModeTag = resolveModeTag(instance.params);
        const revB = Math.max(1, Math.floor(Number(instance.params.reversalBricks ?? 2)));
        const tfTag =
          tf === 'chart'
            ? `Renko ${renkoModeTag}`
            : `${formatTimeframeCode(tf)} Renko ${renkoModeTag}`;
        nameEl.textContent = `${def.shortName}${multiTag} (${revB}B · ${tfTag})`;
      } else if (
        instance.id === 'renko_supertrend' ||
        instance.id === 'renko_zones' ||
        instance.id === 'renko_shadow_brick' ||
        instance.id === 'renko_mtf_planner' ||
        instance.id === 'renko_reversal' ||
        instance.id === 'renko_breakout' ||
        instance.id === 'renko_smc'
      ) {
        const tf = instance.params.timeframe || 'chart';
        const renkoModeTag = resolveModeTag(instance.params);
        const tfTag =
          tf === 'chart'
            ? `Renko ${renkoModeTag}`
            : `${formatTimeframeCode(tf)} Renko ${renkoModeTag}`;
        const stTag =
          instance.id === 'renko_supertrend'
            ? ` · ${instance.params.atrPeriod ?? 10}, ${instance.params.factor ?? 2}`
            : instance.id === 'renko_reversal'
              ? ` · ${instance.params.lowerRatio ?? 0.44}-${instance.params.upperRatio ?? 0.56}`
              : instance.id === 'renko_breakout'
                ? ` · ${instance.params.minSwingBricks ?? 2}B`
                : instance.id === 'renko_smc'
                  ? ` · ${instance.params.swingBricks ?? 2}B`
                  : '';
        nameEl.textContent = `${def.shortName}${multiTag} (${tfTag}${stTag})`;
      } else if (instance.id === 'supertrend') {
        const tf = instance.params.timeframe || 'chart';
        const tfPrefix = tf === 'chart' ? '' : `${formatTimeframeCode(tf)} · `;
        nameEl.textContent = `${def.shortName}${multiTag} (${tfPrefix}${instance.params.atrPeriod ?? 10}, ${instance.params.factor ?? 3})`;
      } else if (instance.id === 'smoothing_supertrend') {
        const res = indicatorManager.getIndicatorResult(instanceKey);
        const sm = res?.smoothingInfo;
        const tf = instance.params.timeframe || 'chart';
        const tfPrefix = tf === 'chart' ? '' : `${formatTimeframeCode(tf)} · `;
        const smLabel = sm
          ? sm.maType === 'None'
            ? 'Raw'
            : `${sm.maType} ${sm.length}`
          : `${instance.params.smoothMaType || 'EMA'} ${instance.params.smoothLength ?? 10}`;
        nameEl.textContent = `${def.shortName}${multiTag} (${tfPrefix}${smLabel} · ${instance.params.atrPeriod ?? 10}, ${instance.params.factor ?? 2})`;
      } else if (instance.id === 'keep_it_simple') {
        nameEl.textContent = `${def.shortName}${multiTag} (${instance.params.stepMode || 'Daily ATR %'})`;
      } else if (instance.id === 'keep_it_simple_old') {
        nameEl.textContent = `${def.shortName}${multiTag} (${instance.params.stepMode || 'Percentage (Compounding)'})`;
      } else if (instance.id === 'elite_shikhar') {
        nameEl.textContent = `${def.shortName}${multiTag} (${instance.params.esBrickSizeMode || 'ATR'})`;
      } else if (instance.id === 'smart_ema') {
        const val = indicatorManager.getLegendValue(instanceKey, bar?.time);
        const len = val?.effectiveLength ?? (instance.params.normalLength || 20);
        const isSmart = val?.isSmartActive ?? (instance.params.enableSmartMode !== false);
        nameEl.textContent = isSmart
          ? `${def.shortName}${multiTag} (${len})`
          : `${def.shortName}${multiTag} (Normal · ${len})`;
      } else if (instance.id === 'renko_ema') {
        const maType = instance.params.maType || 'EMA';
        const len = instance.params.length ?? 5;
        const isRenko = instance.params.renkoBased !== false;
        const tf = instance.params.timeframe || 'chart';
        const tfPrefix = tf === 'chart' ? '' : `${formatTimeframeCode(tf)} · `;
        if (isRenko) {
          const renkoModeTag = resolveModeTag(instance.params);
          nameEl.textContent = `${def.shortName}${multiTag} (${tfPrefix}${maType} ${len} · Renko ${renkoModeTag})`;
        } else {
          nameEl.textContent = `${def.shortName}${multiTag} (${tfPrefix}${maType} ${len} · Normal)`;
        }
      } else if (instance.id === 'red_bar') {
        const up = instance.params.upperRatio ?? 0.56;
        const low = instance.params.lowerRatio ?? 0.44;
        nameEl.textContent = `${def.shortName}${multiTag} (${low} - ${up})`;
      } else if (instance.id === 'red_bar_bias') {
        const tfs = [
          instance.params.tf1 || '1m',
          instance.params.tf2 || '5m',
          instance.params.tf3 || '15m',
          instance.params.tf4 || '30m',
          instance.params.tf5 || '1h',
        ]
          .map((t) => formatTimeframeCode(t))
          .join('·');
        nameEl.textContent = `${def.shortName}${multiTag} (${tfs})`;
      } else if (instance.id === 'rsi_50_step_line') {
        nameEl.textContent = `${def.shortName}${multiTag} (${instance.params.rsiLength ?? 9})`;
      } else if (instance.id === 'swing_highway') {
        nameEl.textContent = `${def.shortName}${multiTag} (RSI ${instance.params.rsiLength ?? 14})`;
      } else if (instance.id === 'high_low') {
        const tf = instance.params.timeframe || '30m';
        const modeTxt = instance.params.candleMode === 'all_candles' ? 'All' : '1st Candle';
        nameEl.textContent = `${def.shortName}${multiTag} (${formatTimeframeCode(tf)} · ${modeTxt})`;
      } else if (instance.id === 'cpr') {
        const tf = String(instance.params.timeframe || 'daily');
        const tfLbl = tf === 'weekly' ? 'W' : tf === 'monthly' ? 'M' : 'D';
        nameEl.textContent = `${def.shortName}${multiTag} (${tfLbl})`;
      } else if (instance.id === 'vwap') {
        const ap = String(instance.params.anchorPeriod || 'session');
        const apLbl = ap === 'week' ? 'Weekly' : ap === 'month' ? 'Monthly' : 'Session';
        nameEl.textContent = `${def.shortName}${multiTag} (${apLbl})`;
      } else if (instance.id === 'ema') {
        const tf = instance.params.timeframe || 'chart';
        const tfPrefix = tf === 'chart' ? '' : `${formatTimeframeCode(tf)} · `;
        const l1 = instance.params.length ?? 20;
        const l2 = instance.params.showEma2 ? `, ${instance.params.length2 ?? 50}` : '';
        nameEl.textContent = `${def.shortName}${multiTag} (${tfPrefix}${l1}${l2})`;
      } else if (instance.id === 'anchored_vwap') {
        const mode = instance.params.anchorMode || 'swing_high';
        const modeMap = {
          swing_high: 'Swing High',
          swing_low: 'Swing Low',
          highest_volume: 'Max Vol',
          session_open: 'Session',
          week_open: 'Week',
          month_open: 'Month',
          custom_time: 'Custom',
        };
        nameEl.textContent = `${def.shortName}${multiTag} (${modeMap[mode] || 'Anchor'})`;
      } else if (instance.id === 'rsi') {
        nameEl.textContent = `${def.shortName}${multiTag} (${instance.params.length ?? 14})`;
      } else if (instance.id === 'adx') {
        nameEl.textContent = `${def.shortName}${multiTag} (${instance.params.diLength ?? 14}, ${instance.params.adxSmoothing ?? 14})`;
      } else if (instance.id === 'atr') {
        nameEl.textContent = `${def.shortName}${multiTag} (${instance.params.length ?? 14} · ${instance.params.smoothing || 'RMA'})`;
      } else if (instance.id === 'obv') {
        nameEl.textContent = `${def.shortName}${multiTag}`;
      } else {
        nameEl.textContent = `${def.shortName}${multiTag}`;
      }
      row.appendChild(nameEl);

      if (
        valInfo &&
        (instance.id === 'renko_zones' ||
          instance.id === 'renko_shadow_brick' ||
          instance.id === 'red_bar' ||
          instance.id === 'renko_reversal' ||
          instance.id === 'renko_breakout' ||
          instance.id === 'renko_smc')
      ) {
        if (valInfo.displayText) {
          const valEl = document.createElement('span');
          valEl.className = `indicator-legend-val ${valInfo.direction === 1 ? 'val-up' : valInfo.direction === -1 ? 'val-down' : ''}`;
          valEl.textContent = valInfo.displayText;
          row.appendChild(valEl);
        }
      } else if (valInfo && instance.id === 'renko_mtf_planner' && Number.isFinite(valInfo.value)) {
        if (valInfo.alignmentText) {
          const alignEl = document.createElement('span');
          alignEl.className = `indicator-legend-signal ${valInfo.direction === 1 ? 'val-up' : 'val-down'}`;
          alignEl.textContent = valInfo.alignmentText;
          row.appendChild(alignEl);
        }
        const slEl = document.createElement('span');
        slEl.className = 'legend-meta';
        slEl.textContent = `SL ${formatPrice(valInfo.value)}`;
        row.appendChild(slEl);

        if (Number.isFinite(valInfo.t1)) {
          const t1El = document.createElement('span');
          t1El.className = 'legend-meta';
          t1El.textContent = `T1 ${formatPrice(valInfo.t1)}`;
          row.appendChild(t1El);
        }
      } else if (valInfo && instance.id === 'renko_reversal_line' && Number.isFinite(valInfo.value)) {
        const valEl = document.createElement('span');
        valEl.className = `indicator-legend-val ${valInfo.direction === 1 ? 'val-up' : 'val-down'}`;
        valEl.textContent = `Rev ${formatPrice(valInfo.value)}`;
        row.appendChild(valEl);

        const sigEl = document.createElement('span');
        sigEl.className = `indicator-legend-signal ${valInfo.direction === 1 ? 'val-up' : 'val-down'}`;
        sigEl.textContent = valInfo.direction === 1 ? 'BULL' : 'BEAR';
        row.appendChild(sigEl);

        if (Number.isFinite(valInfo.contLevel)) {
          const nextEl = document.createElement('span');
          nextEl.className = 'legend-meta';
          nextEl.textContent = `Next ${formatPrice(valInfo.contLevel)}`;
          row.appendChild(nextEl);
        }
      } else if (valInfo && instance.id === 'swing_highway') {
        const fmtRsi = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
        const mtfEl = document.createElement('span');
        mtfEl.className = 'legend-meta';
        mtfEl.textContent =
          `1M:${fmtRsi(valInfo.mRsi)}${valInfo.mPass ? '✓' : '✗'} ` +
          `1W:${fmtRsi(valInfo.wRsi)}${valInfo.wPass ? '✓' : '✗'} ` +
          `1D:${fmtRsi(valInfo.dRsi)}${valInfo.dPass ? '✓' : '✗'}`;
        row.appendChild(mtfEl);

        const sigEl = document.createElement('span');
        sigEl.className = `indicator-legend-signal ${valInfo.allPass ? 'val-up' : 'val-down'}`;
        sigEl.textContent = valInfo.allPass ? 'PASS' : 'WAIT';
        row.appendChild(sigEl);
      } else if (valInfo && instance.id === 'red_bar_bias') {
        if (valInfo.alignmentText) {
          const alignEl = document.createElement('span');
          alignEl.className = `indicator-legend-signal ${valInfo.direction === 1 ? 'val-up' : valInfo.direction === -1 ? 'val-down' : ''}`;
          alignEl.textContent = valInfo.alignmentText;
          row.appendChild(alignEl);
        }
        if (Number.isFinite(valInfo.value)) {
          const avgEl = document.createElement('span');
          avgEl.className = 'legend-meta';
          avgEl.textContent = `Avg ${formatPrice(valInfo.value)}`;
          row.appendChild(avgEl);
        }
      } else if (valInfo && instance.id === 'high_low' && Number.isFinite(valInfo.high) && Number.isFinite(valInfo.low)) {
        const hiEl = document.createElement('span');
        hiEl.className = 'indicator-legend-val val-up';
        hiEl.style.color = valInfo.highColor || '#10b981';
        hiEl.textContent = `H ${formatPrice(valInfo.high)}`;
        row.appendChild(hiEl);

        const loEl = document.createElement('span');
        loEl.className = 'indicator-legend-val val-down';
        loEl.style.color = valInfo.lowColor || '#ef4444';
        loEl.textContent = `L ${formatPrice(valInfo.low)}`;
        row.appendChild(loEl);
      } else if (valInfo && instance.id === 'cpr' && Number.isFinite(valInfo.pivot)) {
        const pEl = document.createElement('span');
        pEl.className = 'indicator-legend-val';
        pEl.style.color = valInfo.pivotColor || '#f59e0b';
        pEl.textContent = `P ${formatPrice(valInfo.pivot)}`;
        row.appendChild(pEl);

        if (Number.isFinite(valInfo.tc) && Number.isFinite(valInfo.bc)) {
          const bandEl = document.createElement('span');
          bandEl.className = 'legend-meta';
          bandEl.textContent = `TC ${formatPrice(valInfo.tc)} · BC ${formatPrice(valInfo.bc)}${valInfo.isNarrow ? ' · NARROW' : ''}`;
          row.appendChild(bandEl);
        }
      } else if (
        valInfo &&
        (instance.id === 'vwap' || instance.id === 'ema' || instance.id === 'anchored_vwap') &&
        Number.isFinite(valInfo.value)
      ) {
        const valEl = document.createElement('span');
        valEl.className = `indicator-legend-val ${valInfo.direction === 1 ? 'val-up' : valInfo.direction === -1 ? 'val-down' : ''}`;
        if (valInfo.color) valEl.style.color = valInfo.color;
        valEl.textContent = formatPrice(valInfo.value);
        row.appendChild(valEl);

        if (instance.id === 'ema' && Number.isFinite(valInfo.ema2)) {
          const e2El = document.createElement('span');
          e2El.className = 'legend-meta';
          e2El.textContent = `EMA2 ${formatPrice(valInfo.ema2)}`;
          row.appendChild(e2El);
        }
      } else if (
        valInfo &&
        (instance.id === 'rsi' || instance.id === 'adx' || instance.id === 'atr' || instance.id === 'obv') &&
        Array.isArray(valInfo.items)
      ) {
        for (const item of valInfo.items.slice(0, 3)) {
          const itEl = document.createElement('span');
          itEl.className = 'indicator-legend-val';
          if (item.color) itEl.style.color = item.color;
          itEl.textContent = item.text;
          row.appendChild(itEl);
        }
      } else if (valInfo && Number.isFinite(valInfo.value)) {
        const valEl = document.createElement('span');
        valEl.className = `indicator-legend-val ${valInfo.direction === 1 ? 'val-up' : 'val-down'}`;
        valEl.textContent = formatPrice(valInfo.value);
        row.appendChild(valEl);

        const sigEl = document.createElement('span');
        sigEl.className = `indicator-legend-signal ${valInfo.direction === 1 ? 'val-up' : 'val-down'}`;
        sigEl.textContent =
          instance.id === 'keep_it_simple' || instance.id === 'keep_it_simple_old'
            ? valInfo.direction === 1
              ? 'BULL'
              : 'BEAR'
            : valInfo.direction === 1
              ? 'BUY'
              : 'SELL';
        row.appendChild(sigEl);
      }

      const actions = document.createElement('span');
      actions.className = 'indicator-row-actions';

      if (instance.id === 'renko_ema') {
        const isRenkoMode = instance.params.renkoBased !== false;
        const modeBtn = document.createElement('button');
        modeBtn.type = 'button';
        modeBtn.className = `legend-mode-toggle ${isRenkoMode ? 'is-renko' : 'is-normal'}`;
        modeBtn.title = isRenkoMode
          ? 'EMA Renko Based: ON (Click to switch to Normal EMA)'
          : 'EMA Renko Based: OFF (Click to switch to Renko EMA)';
        modeBtn.textContent = isRenkoMode ? 'EMA Renko Based: ON' : 'EMA Renko Based: OFF';
        modeBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          callbacks.onUpdateIndicatorParams?.(instanceKey, {
            ...instance.params,
            renkoBased: !isRenkoMode,
          });
        });
        actions.appendChild(modeBtn);
      }

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = 'legend-mini-btn';
      eyeBtn.title = instance.visible ? 'Hide Indicator' : 'Show Indicator';
      eyeBtn.setAttribute('aria-label', eyeBtn.title);
      eyeBtn.innerHTML = instance.visible ? ICONS.eye : ICONS.eyeOff;
      eyeBtn.addEventListener('click', () => callbacks.onToggleIndicatorVisibility(instanceKey));

      const gearBtn = document.createElement('button');
      gearBtn.type = 'button';
      gearBtn.className = 'legend-mini-btn';
      gearBtn.title = 'Indicator Settings';
      gearBtn.setAttribute('aria-label', 'Indicator Settings');
      gearBtn.innerHTML = ICONS.settings;
      gearBtn.addEventListener('click', () => openIndicatorSettingsModal(instanceKey));

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'legend-mini-btn';
      removeBtn.title = `Remove ${def.shortName}${multiTag}`;
      removeBtn.setAttribute('aria-label', removeBtn.title);
      removeBtn.innerHTML = ICONS.close;
      removeBtn.addEventListener('click', () => callbacks.onRemoveIndicator?.(instanceKey));

      actions.appendChild(eyeBtn);
      actions.appendChild(gearBtn);
      actions.appendChild(removeBtn);
      row.appendChild(actions);

      indList.appendChild(row);
    }

    const activeCount = activeIndicators.filter((i) => i.visible).length;
    const topIndBadge = document.getElementById('top-ind-count');
    if (topIndBadge) {
      topIndBadge.textContent = String(activeCount);
      topIndBadge.classList.toggle('hidden', activeCount === 0);
    }
    const mobIndBtn = document.getElementById('mob-btn-indicators');
    const mobIndLbl = document.getElementById('mob-ind-label');
    if (mobIndBtn) mobIndBtn.classList.toggle('active', activeCount > 0);
    if (mobIndLbl) mobIndLbl.textContent = activeCount > 0 ? `Ind (${activeCount})` : 'Indicators';
  }

  function updateThemeIcon(theme) {
    const isDark = getThemeMeta(theme).isDark;
    const svg = isDark ? ICONS.sun : ICONS.moon;
    const iconEl = document.getElementById('icon-theme');
    if (iconEl) iconEl.innerHTML = svg;
    const mobMoreThemeIcon = document.getElementById('mob-more-icon-theme');
    if (mobMoreThemeIcon) mobMoreThemeIcon.innerHTML = svg;
  }

  function updateFullscreenUI(isFullscreen) {
    const svg = isFullscreen ? ICONS.fullscreenExit : ICONS.fullscreen;
    const iconEl = document.getElementById('icon-fullscreen');
    if (iconEl) iconEl.innerHTML = svg;
    const railIconEl = document.getElementById('rail-icon-fullscreen');
    if (railIconEl) railIconEl.innerHTML = svg;
    const mobMoreFsIcon = document.getElementById('mob-more-icon-fullscreen');
    if (mobMoreFsIcon) mobMoreFsIcon.innerHTML = svg;
    document.getElementById('btn-fullscreen')?.classList.toggle('active', isFullscreen);
    document
      .querySelector('[data-rail-action="fullscreen"]')
      ?.classList.toggle('active', isFullscreen);
    document.getElementById('btn-exit-fullscreen')?.classList.toggle('hidden', !isFullscreen);
  }

  // =========================================================================
  // Theme & Appearance Studio Modal
  // =========================================================================
  function createStudioToggleRow(title, subtitle, checked, onChange) {
    const row = document.createElement('div');
    row.className = 'appearance-control-row';

    const label = document.createElement('div');
    label.className = 'appearance-control-label';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const span = document.createElement('span');
    span.textContent = subtitle;
    label.appendChild(strong);
    label.appendChild(span);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `toggle-switch ${checked ? 'on' : ''}`;
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-checked', String(Boolean(checked)));
    const knob = document.createElement('span');
    knob.className = 'toggle-knob';
    btn.appendChild(knob);
    btn.addEventListener('click', () => onChange(!checked));

    row.appendChild(label);
    row.appendChild(btn);
    return row;
  }

  function createStudioSegmentedRow(title, subtitle, options, activeVal, onChange) {
    const row = document.createElement('div');
    row.className = 'appearance-control-row';

    const label = document.createElement('div');
    label.className = 'appearance-control-label';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const span = document.createElement('span');
    span.textContent = subtitle;
    label.appendChild(strong);
    label.appendChild(span);

    const group = document.createElement('div');
    group.className = 'segmented-control';
    for (const opt of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `segmented-btn ${activeVal === opt.value ? 'active' : ''}`;
      b.textContent = opt.label;
      b.addEventListener('click', () => onChange(opt.value));
      group.appendChild(b);
    }

    row.appendChild(label);
    row.appendChild(group);
    return row;
  }

  function renderAppearanceStudio() {
    if (!appearanceBodyEl) return;
    const cfg = callbacks.getAppearance?.() || {};
    appearanceBodyEl.innerHTML = '';

    const updateAndRefresh = (partial, opts = {}) => {
      callbacks.onUpdateAppearance?.(partial, opts);
      renderAppearanceStudio();
    };

    // 0. UI Surface Aesthetic Section (Bento Cards with live visual previews)
    const uiStyleSec = document.createElement('div');
    uiStyleSec.className = 'appearance-section appearance-bento-card';
    const uiStyleHead = document.createElement('div');
    uiStyleHead.className = 'appearance-section-header';
    const uiStyleTitle = document.createElement('span');
    uiStyleTitle.className = 'appearance-section-title';
    uiStyleTitle.textContent = `UI Surface Aesthetic (${UI_STYLES.length})`;
    uiStyleHead.appendChild(uiStyleTitle);
    uiStyleSec.appendChild(uiStyleHead);

    const uiStyleGrid = document.createElement('div');
    uiStyleGrid.className = 'ui-style-grid';

    for (const st of UI_STYLES) {
      const activeUi = (cfg.uiStyle || 'aurora_mesh') === st.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `ui-style-card ui-preview-${st.id} ${activeUi ? 'active' : ''}`;

      const demo = document.createElement('div');
      demo.className = 'ui-style-demo';
      if (st.id === 'bento_grid') {
        demo.innerHTML =
          '<span class="demo-bento-a"></span><span class="demo-bento-b"></span><span class="demo-bento-c"></span>';
      } else {
        demo.innerHTML = '<span class="demo-pill"></span><span class="demo-knob"></span>';
      }

      const info = document.createElement('div');
      info.className = 'ui-style-meta';
      const titleRow = document.createElement('div');
      titleRow.className = 'theme-swatch-name';
      const titleLbl = document.createElement('span');
      titleLbl.textContent = st.name;
      titleRow.appendChild(titleLbl);
      if (activeUi) {
        const chk = document.createElement('span');
        chk.className = 'ui-style-check';
        chk.innerHTML = ICONS.check;
        titleRow.appendChild(chk);
      }

      const subLbl = document.createElement('div');
      subLbl.className = 'theme-swatch-sub';
      subLbl.textContent = st.subtitle;

      info.appendChild(titleRow);
      info.appendChild(subLbl);

      card.appendChild(demo);
      card.appendChild(info);
      card.addEventListener('click', () => {
        updateAndRefresh({ uiStyle: st.id });
      });
      uiStyleGrid.appendChild(card);
    }
    uiStyleSec.appendChild(uiStyleGrid);
    appearanceBodyEl.appendChild(uiStyleSec);

    // 1. Themes Section (15)
    const themeSec = document.createElement('div');
    themeSec.className = 'appearance-section appearance-bento-card';
    const themeHead = document.createElement('div');
    themeHead.className = 'appearance-section-header';
    const themeTitle = document.createElement('span');
    themeTitle.className = 'appearance-section-title';
    themeTitle.textContent = 'Terminal Theme (15)';
    themeHead.appendChild(themeTitle);
    themeSec.appendChild(themeHead);

    const themeGrid = document.createElement('div');
    themeGrid.className = 'theme-grid';

    for (const t of THEME_OPTIONS) {
      const isSelected = cfg.theme === t.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `theme-swatch-card ${isSelected ? 'active' : ''}`;

      const preview = document.createElement('div');
      preview.className = 'theme-preview-box';
      preview.style.backgroundColor = t.bg;

      const bars = document.createElement('div');
      bars.className = 'theme-preview-bars';
      const heights = [45, 70, 52, 86, 62, 95];
      const dirs = [true, true, false, true, false, true];
      for (let i = 0; i < heights.length; i++) {
        const bar = document.createElement('span');
        bar.className = 'theme-preview-bar';
        bar.style.height = `${heights[i]}%`;
        const col = dirs[i] ? t.up : t.down;
        bar.style.background = `linear-gradient(180deg, ${col}, ${col}99)`;
        bars.appendChild(bar);
      }

      const accentPill = document.createElement('span');
      accentPill.className = 'theme-preview-accent';
      accentPill.style.backgroundColor = t.accent;

      preview.appendChild(bars);
      preview.appendChild(accentPill);

      const nameRow = document.createElement('div');
      nameRow.className = 'theme-swatch-name';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = t.name;
      nameRow.appendChild(nameSpan);
      if (isSelected) {
        const chk = document.createElement('span');
        chk.style.color = t.accent;
        chk.innerHTML = ICONS.check;
        nameRow.appendChild(chk);
      }

      const sub = document.createElement('div');
      sub.className = 'theme-swatch-sub';
      sub.textContent = t.subtitle;

      card.appendChild(preview);
      card.appendChild(nameRow);
      card.appendChild(sub);

      card.addEventListener('click', () => {
        const matchingPreset = CANDLE_PRESETS.find(
          (p) => p.up.toLowerCase() === t.up.toLowerCase() && p.down.toLowerCase() === t.down.toLowerCase()
        );
        updateAndRefresh(
          {
            theme: t.id,
            upColor: t.up,
            downColor: t.down,
            candlePreset: matchingPreset ? matchingPreset.id : 'custom',
          },
          { rerenderSeries: true }
        );
      });

      themeGrid.appendChild(card);
    }

    themeSec.appendChild(themeGrid);
    appearanceBodyEl.appendChild(themeSec);

    // 1B. Icon Styles Section (15)
    const iconSec = document.createElement('div');
    iconSec.className = 'appearance-section appearance-bento-card appearance-bento-full';
    const iconHead = document.createElement('div');
    iconHead.className = 'appearance-section-header';
    const iconTitle = document.createElement('span');
    iconTitle.className = 'appearance-section-title';
    iconTitle.textContent = 'Icon Styles (15)';
    iconHead.appendChild(iconTitle);
    iconSec.appendChild(iconHead);

    const iconGrid = document.createElement('div');
    iconGrid.className = 'icon-pack-grid';
    const curIconPack = cfg.iconPack || 'precision_pro';
    const sampleSvgs = [
      ICONS.search,
      ICONS.candles,
      ICONS.indicators,
      ICONS.palette,
      ICONS.drawLongPos,
    ];

    for (const pack of ICON_PACKS) {
      const isPackActive = curIconPack === pack.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `icon-pack-card ${isPackActive ? 'active' : ''}`;

      const strip = document.createElement('div');
      strip.className = 'icon-pack-preview-strip';
      strip.setAttribute('data-preview-icon-pack', pack.id);
      for (const svg of sampleSvgs) {
        const slot = document.createElement('span');
        slot.className = 'icon-pack-preview-slot';
        slot.innerHTML = svg;
        strip.appendChild(slot);
      }

      const meta = document.createElement('div');
      meta.className = 'ui-style-meta';

      const nameRow = document.createElement('div');
      nameRow.className = 'theme-swatch-name';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = pack.name;
      nameRow.appendChild(nameSpan);
      if (isPackActive) {
        const chk = document.createElement('span');
        chk.className = 'ui-style-check';
        chk.innerHTML = ICONS.check;
        nameRow.appendChild(chk);
      }

      const subLbl = document.createElement('div');
      subLbl.className = 'theme-swatch-sub';
      subLbl.textContent = pack.subtitle;

      meta.appendChild(nameRow);
      meta.appendChild(subLbl);

      card.appendChild(strip);
      card.appendChild(meta);
      card.addEventListener('click', () => {
        updateAndRefresh({ iconPack: pack.id });
      });
      iconGrid.appendChild(card);
    }

    iconSec.appendChild(iconGrid);
    appearanceBodyEl.appendChild(iconSec);

    // 2. Candle & Indicator Finish + Chart Type + Color Palettes Section
    const candleSec = document.createElement('div');
    candleSec.className = 'appearance-section appearance-bento-card';
    const candleHead = document.createElement('div');
    candleHead.className = 'appearance-section-header';
    const candleTitle = document.createElement('span');
    candleTitle.className = 'appearance-section-title';
    candleTitle.textContent = 'Chart Types (14), Candle Styles (15), Indicator (15) & Legend (8)';
    candleHead.appendChild(candleTitle);
    candleSec.appendChild(candleHead);

    // 2A. Chart / Candle Type Quick Switcher (14 types)
    const chartTypeLbl = document.createElement('div');
    chartTypeLbl.className = 'studio-sub-label';
    chartTypeLbl.textContent = 'Chart & Candle Type (14)';
    candleSec.appendChild(chartTypeLbl);

    const activeChartType =
      document.querySelector('#chart-type-menu .menu-item.active')?.getAttribute('data-type') || 'renko';
    const chartTypeWrap = document.createElement('div');
    chartTypeWrap.className = 'candle-styles-grid';
    for (const ct of CHART_TYPES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `candle-style-chip ${activeChartType === ct.id ? 'active' : ''}`;
      b.textContent = ct.label;
      b.addEventListener('click', () => {
        callbacks.onChangeChartType?.(ct.id);
        renderAppearanceStudio();
      });
      chartTypeWrap.appendChild(b);
    }
    candleSec.appendChild(chartTypeWrap);

    // 2B. 15 Candle & Brick Render Styles Grid
    const candleStyleLbl = document.createElement('div');
    candleStyleLbl.className = 'studio-sub-label';
    candleStyleLbl.textContent = 'Candle & Brick Render Style (15)';
    candleSec.appendChild(candleStyleLbl);

    const candleStylesWrap = document.createElement('div');
    candleStylesWrap.className = 'candle-styles-grid';
    const curCandleStyle = cfg.candleStyle || 'classic';
    for (const cs of CANDLE_STYLES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `candle-style-chip ${curCandleStyle === cs.id ? 'active' : ''}`;
      const mini = document.createElement('span');
      mini.className = `candle-mini-preview candle-mini-${cs.id}`;
      const txt = document.createElement('span');
      txt.textContent = cs.label;
      b.appendChild(mini);
      b.appendChild(txt);
      b.addEventListener('click', () =>
        updateAndRefresh({
          candleStyle: cs.id,
          ...(cs.id !== 'classic' ? { renderMode: 'canvas' } : {}),
        })
      );
      candleStylesWrap.appendChild(b);
    }
    candleSec.appendChild(candleStylesWrap);

    // 2C. Indicator Finish Grid (15 options)
    const indStyleLbl = document.createElement('div');
    indStyleLbl.className = 'studio-sub-label';
    indStyleLbl.textContent = 'Indicator Finish (15)';
    candleSec.appendChild(indStyleLbl);

    const indStylesWrap = document.createElement('div');
    indStylesWrap.className = 'candle-styles-grid';
    const curIndStyle = cfg.indicatorStyle || 'classic';
    for (const is of INDICATOR_STYLES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `candle-style-chip ${curIndStyle === is.id ? 'active' : ''}`;
      b.textContent = is.label;
      b.addEventListener('click', () => {
        const curMode = normalizeRenderMode(cfg.renderMode);
        const supportsCustomInd =
          curMode === 'hybrid' || curMode === 'canvas' || curMode === 'neon_studio';
        updateAndRefresh({
          indicatorStyle: is.id,
          ...(is.id !== 'classic' && !supportsCustomInd ? { renderMode: 'canvas' } : {}),
        });
      });
      indStylesWrap.appendChild(b);
    }
    candleSec.appendChild(indStylesWrap);

    // 2D. Legend Style Grid (8 options)
    const legStyleLbl = document.createElement('div');
    legStyleLbl.className = 'studio-sub-label';
    legStyleLbl.textContent = 'Legend Style (8)';
    candleSec.appendChild(legStyleLbl);

    const legStylesWrap = document.createElement('div');
    legStylesWrap.className = 'candle-styles-grid';
    const curLegStyle = cfg.legendStyle || 'minimal';
    for (const ls of LEGEND_STYLES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `candle-style-chip ${curLegStyle === ls.id ? 'active' : ''}`;
      b.textContent = ls.label;
      b.addEventListener('click', () => updateAndRefresh({ legendStyle: ls.id }));
      legStylesWrap.appendChild(b);
    }
    candleSec.appendChild(legStylesWrap);

    const presetLbl = document.createElement('div');
    presetLbl.className = 'studio-sub-label';
    presetLbl.textContent = `Color Combinations (${CANDLE_PRESETS.length})`;
    candleSec.appendChild(presetLbl);

    const presetsRow = document.createElement('div');
    presetsRow.className = 'candle-presets-row';
    for (const preset of CANDLE_PRESETS) {
      const isPresetActive =
        cfg.upColor?.toLowerCase() === preset.up.toLowerCase() &&
        cfg.downColor?.toLowerCase() === preset.down.toLowerCase();
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `candle-preset-btn ${isPresetActive ? 'active' : ''}`;

      const dots = document.createElement('span');
      dots.className = 'candle-duo-dots';
      const upDot = document.createElement('span');
      upDot.style.background = `linear-gradient(180deg, ${preset.up}, ${preset.up}aa)`;
      const downDot = document.createElement('span');
      downDot.style.background = `linear-gradient(180deg, ${preset.down}, ${preset.down}aa)`;
      dots.appendChild(upDot);
      dots.appendChild(downDot);

      const lbl = document.createElement('span');
      lbl.textContent = preset.label;

      btn.appendChild(dots);
      btn.appendChild(lbl);
      btn.addEventListener('click', () => {
        updateAndRefresh(
          {
            candlePreset: preset.id,
            upColor: preset.up,
            downColor: preset.down,
          },
          { rerenderSeries: true }
        );
      });
      presetsRow.appendChild(btn);
    }
    candleSec.appendChild(presetsRow);

    const candleGrid = document.createElement('div');
    candleGrid.className = 'appearance-controls-grid';

    // Custom Up Color
    const upRow = document.createElement('div');
    upRow.className = 'appearance-control-row';
    const upLabel = document.createElement('div');
    upLabel.className = 'appearance-control-label';
    upLabel.innerHTML = '<strong>Bullish / Up Color</strong><span>Candles, bricks & positive volume</span>';
    const upInput = document.createElement('input');
    upInput.type = 'color';
    upInput.className = 'color-swatch-input';
    upInput.value = cfg.upColor || '#059669';
    upInput.addEventListener('input', (e) => {
      callbacks.onUpdateAppearance?.({ candlePreset: 'custom', upColor: e.target.value }, { rerenderSeries: true });
    });
    upInput.addEventListener('change', () => renderAppearanceStudio());
    upRow.appendChild(upLabel);
    upRow.appendChild(upInput);

    // Custom Down Color
    const downRow = document.createElement('div');
    downRow.className = 'appearance-control-row';
    const downLabel = document.createElement('div');
    downLabel.className = 'appearance-control-label';
    downLabel.innerHTML = '<strong>Bearish / Down Color</strong><span>Candles, bricks & negative volume</span>';
    const downInput = document.createElement('input');
    downInput.type = 'color';
    downInput.className = 'color-swatch-input';
    downInput.value = cfg.downColor || '#e11d48';
    downInput.addEventListener('input', (e) => {
      callbacks.onUpdateAppearance?.({ candlePreset: 'custom', downColor: e.target.value }, { rerenderSeries: true });
    });
    downInput.addEventListener('change', () => renderAppearanceStudio());
    downRow.appendChild(downLabel);
    downRow.appendChild(downInput);

    candleGrid.appendChild(upRow);
    candleGrid.appendChild(downRow);
    candleGrid.appendChild(
      createStudioToggleRow(
        'Hollow Up Candles',
        'Outline-only bullish bars & bricks',
        Boolean(cfg.hollowUp),
        (v) => updateAndRefresh({ hollowUp: v })
      )
    );
    candleGrid.appendChild(
      createStudioToggleRow(
        'Candle Borders & Wicks',
        'Crisp candle outlines & shadows',
        Boolean(cfg.showBorders && cfg.showWicks),
        (v) => updateAndRefresh({ showBorders: v, showWicks: v })
      )
    );

    candleSec.appendChild(candleGrid);
    appearanceBodyEl.appendChild(candleSec);

    // 3. Chart Canvas & Modern UI Options
    const uiSec = document.createElement('div');
    uiSec.className = 'appearance-section appearance-bento-card';
    const uiHead = document.createElement('div');
    uiHead.className = 'appearance-section-header';
    const uiTitle = document.createElement('span');
    uiTitle.className = 'appearance-section-title';
    uiTitle.textContent = 'Chart Canvas & HUD Options';
    uiHead.appendChild(uiTitle);
    uiSec.appendChild(uiHead);

    const uiGrid = document.createElement('div');
    uiGrid.className = 'appearance-controls-grid';

    uiGrid.appendChild(
      createStudioSegmentedRow(
        'Grid Lines',
        'Background coordinate lines',
        [
          { value: 'both', label: 'Both' },
          { value: 'horz', label: 'Horz' },
          { value: 'none', label: 'Off' },
        ],
        cfg.gridMode || 'both',
        (v) => updateAndRefresh({ gridMode: v })
      )
    );

    uiGrid.appendChild(
      createStudioSegmentedRow(
        'Grid Style',
        'Solid, dashed or subtle dotted',
        [
          { value: 'solid', label: 'Solid' },
          { value: 'dashed', label: 'Dashed' },
          { value: 'dotted', label: 'Dotted' },
        ],
        cfg.gridStyle || 'solid',
        (v) => updateAndRefresh({ gridStyle: v })
      )
    );

    uiGrid.appendChild(
      createStudioSegmentedRow(
        'Crosshair',
        'Pointer reticle line style',
        [
          { value: 'dashed', label: 'Dashed' },
          { value: 'solid', label: 'Solid' },
          { value: 'none', label: 'Hidden' },
        ],
        cfg.crosshairStyle || 'dashed',
        (v) => updateAndRefresh({ crosshairStyle: v })
      )
    );

    uiGrid.appendChild(
      createStudioToggleRow(
        'Crosshair Magnet',
        'Snap reticle to OHLC bar prices',
        Boolean(cfg.crosshairMagnet),
        (v) => updateAndRefresh({ crosshairMagnet: v })
      )
    );

    uiGrid.appendChild(
      createStudioToggleRow(
        'Symbol Watermark',
        'Subtle ticker watermark behind chart',
        Boolean(cfg.showWatermark),
        (v) => updateAndRefresh({ showWatermark: v })
      )
    );

    uiGrid.appendChild(
      createStudioToggleRow(
        'Volume Histogram',
        'Show bottom volume bars (Candles)',
        Boolean(cfg.showVolume),
        (v) => updateAndRefresh({ showVolume: v }, { rerenderSeries: true })
      )
    );

    uiGrid.appendChild(
      createStudioToggleRow(
        'Live Price Line',
        'Horizontal dashed LTP guide line',
        Boolean(cfg.showPriceLine),
        (v) => updateAndRefresh({ showPriceLine: v }, { rerenderSeries: true })
      )
    );

    uiGrid.appendChild(
      createStudioToggleRow(
        'Ambient Top Glow',
        'Soft accent aura above chart canvas',
        Boolean(cfg.chartBgGlow),
        (v) => updateAndRefresh({ chartBgGlow: v })
      )
    );

    uiSec.appendChild(uiGrid);
    appearanceBodyEl.appendChild(uiSec);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'appearance-footer';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'secondary-btn';
    resetBtn.textContent = 'Reset to Defaults';
    resetBtn.addEventListener('click', () => {
      callbacks.onResetAppearance?.();
      renderAppearanceStudio();
    });

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'primary-btn';
    doneBtn.textContent = 'Done';
    doneBtn.addEventListener('click', closeAllModals);

    footer.appendChild(resetBtn);
    footer.appendChild(doneBtn);
    appearanceBodyEl.appendChild(footer);
  }

  function openAppearanceModal() {
    if (!modalAppearance) return;
    openModal(modalAppearance);
    renderAppearanceStudio();
  }

  function setLoading(isLoading) {
    document.getElementById('chart-loading').classList.toggle('hidden', !isLoading);
  }

  function setError(message) {
    const el = document.getElementById('chart-error');
    const msgEl = document.getElementById('chart-error-msg');
    if (message) {
      msgEl.textContent = message;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  function updateDashboard(dashboardData) {
    const dashEl = document.getElementById('kis-dashboard');
    if (!dashEl) return;
    if (!dashboardData) {
      dashEl.classList.add('hidden');
      dashEl.innerHTML = '';
      return;
    }

    const sizeCls = `kis-dash-${String(dashboardData.size || 'Normal').toLowerCase()}`;
    dashEl.className = `kis-dashboard ${sizeCls}`;
    dashEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'kis-dash-head';
    head.textContent =
      dashboardData.type === 'elite_shikhar' ? 'ELITE SHIKHAR · CONFIRMATION' : 'ELITE SHIKHAR';
    dashEl.appendChild(head);

    const table = document.createElement('table');
    table.className = 'kis-dash-table';

    let rows;
    if (dashboardData.type === 'elite_shikhar') {
      const rsiVal = Number(dashboardData.rsiValue);
      const rsiTag = rsiVal >= 70 ? ' (OB)' : rsiVal <= 30 ? ' (OS)' : '';
      const rsiCls = rsiVal >= 70 ? 'val-down' : rsiVal <= 30 ? 'val-up' : '';
      const deltaPct = Number(dashboardData.deltaPct || 0);
      const deltaSign = deltaPct >= 0 ? '+' : '';
      rows = [
        ['Engine Mode', dashboardData.renkoEnabled ? dashboardData.engineMode : 'Renko OFF', ''],
        ['Brick Mode', dashboardData.renkoEnabled ? String(dashboardData.brickMode || 'ATR') : '—', ''],
        [
          'Master ATR',
          dashboardData.renkoEnabled && Number.isFinite(dashboardData.masterAtr)
            ? `${formatPrice(dashboardData.masterAtr)} (${dashboardData.masterAtrSource || 'Session'})`
            : '—',
          '',
        ],
        [
          'Brick Size',
          dashboardData.renkoEnabled && Number.isFinite(dashboardData.brickSize)
            ? `${formatPrice(dashboardData.brickSize)} (${dashboardData.tradeTfCode})${dashboardData.brickExtra || ''}`
            : '—',
          '',
        ],
        [
          `Renko ST (${dashboardData.tradeTfCode})`,
          Number.isFinite(dashboardData.stValue) ? formatPrice(dashboardData.stValue) : '—',
          dashboardData.stDir === 1 ? 'val-up' : 'val-down',
        ],
        [
          `Renko Line (${dashboardData.tradeTfCode})`,
          Number.isFinite(dashboardData.renkoValue) ? formatPrice(dashboardData.renkoValue) : '—',
          dashboardData.renkoBull ? 'val-up' : 'val-down',
        ],
        [
          'ATR Line',
          Number.isFinite(dashboardData.atrValue) ? formatPrice(dashboardData.atrValue) : 'Neutral',
          dashboardData.atrDir === 1 ? 'val-up' : dashboardData.atrDir === -1 ? 'val-down' : '',
        ],
        [`ADX (${dashboardData.adxLength})`, Number(dashboardData.adxValue || 0).toFixed(2), ''],
        [`RSI (${dashboardData.rsiLength})`, `${rsiVal.toFixed(1)}${rsiTag}`, rsiCls],
        ['Δ% (Chart)', `${deltaSign}${deltaPct.toFixed(1)}%`, deltaPct >= 0 ? 'val-up' : 'val-down'],
      ];
    } else {
      const dir = dashboardData.stepDirection || 0;
      const currentSuffix = dir === 1 ? ' (Call)' : dir === -1 ? ' (Put)' : '';
      const upSuffix = dir === 1 ? ' (Target)' : dir === -1 ? ' (SL)' : '';
      const downSuffix = dir === 1 ? ' (SL)' : dir === -1 ? ' (Target)' : '';

      rows = [
        ['Box Method', String(dashboardData.stepMode || ''), ''],
        [
          'Master ATR (D)',
          Number.isFinite(dashboardData.masterATR) ? `${formatPrice(dashboardData.masterATR)} Pts` : 'N/A',
          '',
        ],
        [
          'Brick Size',
          Number.isFinite(dashboardData.brickSize)
            ? `${formatPrice(dashboardData.brickSize)} Pts (${Number.isFinite(dashboardData.brickPct) ? dashboardData.brickPct.toFixed(2) : '0.00'}%)`
            : 'N/A',
          '',
        ],
        [
          'Current Level',
          `${formatPrice(dashboardData.currentLevel)}${currentSuffix}`,
          dir === 1 ? 'val-up' : dir === -1 ? 'val-down' : '',
        ],
        ['Next Up Level', `${formatPrice(dashboardData.nextUpLevel)}${upSuffix}`, 'val-up'],
        ['Next Down Level', `${formatPrice(dashboardData.nextDownLevel)}${downSuffix}`, 'val-down'],
      ];
    }

    for (const [label, value, cls] of rows) {
      const tr = document.createElement('tr');
      const tdL = document.createElement('td');
      tdL.className = 'kis-dash-lbl';
      tdL.textContent = label;
      const tdV = document.createElement('td');
      tdV.className = `kis-dash-val ${cls}`;
      tdV.textContent = value;
      tr.appendChild(tdL);
      tr.appendChild(tdV);
      table.appendChild(tr);
    }

    dashEl.appendChild(table);
  }

  let matrixCollapsed = false;

  function updateRenkoMatrix(matrixData) {
    const matrixEl = document.getElementById('renko-mtf-matrix');
    if (!matrixEl) return;
    if (!matrixData) {
      matrixEl.classList.add('hidden');
      matrixEl.innerHTML = '';
      return;
    }

    matrixEl.classList.remove('hidden');
    matrixEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'renko-matrix-head';

    const title = document.createElement('span');
    title.className = 'renko-matrix-title';
    title.textContent = `Renko Bias · ${matrixData.execTf}`;

    const score = document.createElement('span');
    score.className = `renko-matrix-score ${matrixData.alignmentDir === 1 ? 'val-up' : matrixData.alignmentDir === -1 ? 'val-down' : ''}`;
    score.textContent = matrixData.alignmentText;

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'renko-matrix-toggle';
    toggleBtn.title = matrixCollapsed ? 'Expand Matrix' : 'Minimize Matrix';
    toggleBtn.setAttribute('aria-label', toggleBtn.title);
    toggleBtn.textContent = matrixCollapsed ? '+' : '−';
    toggleBtn.addEventListener('click', () => {
      matrixCollapsed = !matrixCollapsed;
      updateRenkoMatrix(matrixData);
    });

    head.appendChild(title);
    head.appendChild(score);
    head.appendChild(toggleBtn);
    matrixEl.appendChild(head);

    if (matrixCollapsed) return;

    const table = document.createElement('table');
    table.className = 'renko-matrix-table';
    const thead = document.createElement('thead');
    const hRow = document.createElement('tr');
    for (const col of ['TF', 'Trend', 'Run', 'Brick']) {
      const th = document.createElement('th');
      th.textContent = col;
      hRow.appendChild(th);
    }
    thead.appendChild(hRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const r of matrixData.rows || []) {
      const tr = document.createElement('tr');
      const tdTf = document.createElement('td');
      tdTf.textContent = r.tf;

      const tdDir = document.createElement('td');
      tdDir.className = r.dir === 1 ? 'val-up' : r.dir === -1 ? 'val-down' : '';
      tdDir.textContent = r.dir === 1 ? '↑ BULL' : r.dir === -1 ? '↓ BEAR' : '—';

      const tdRun = document.createElement('td');
      tdRun.textContent = r.runCount > 0 ? `${r.runCount}B` : '—';

      const tdBox = document.createElement('td');
      tdBox.textContent = r.boxSize > 0 ? formatPrice(r.boxSize) : '—';

      tr.appendChild(tdTf);
      tr.appendChild(tdDir);
      tr.appendChild(tdRun);
      tr.appendChild(tdBox);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    matrixEl.appendChild(table);

    const progWrap = document.createElement('div');
    progWrap.className = 'renko-matrix-prog';

    const progRow = document.createElement('div');
    progRow.className = 'renko-matrix-prog-row';
    const progLbl = document.createElement('span');
    progLbl.textContent = `Next Brick (${matrixData.progressPct.toFixed(0)}%)`;
    const progVal = document.createElement('strong');
    progVal.textContent = `${formatPrice(matrixData.toNextPts)} pts left`;
    progRow.appendChild(progLbl);
    progRow.appendChild(progVal);

    const track = document.createElement('div');
    track.className = 'renko-matrix-bar-track';
    const fill = document.createElement('div');
    fill.className = `renko-matrix-bar-fill ${matrixData.execDir === 1 ? 'bull' : 'bear'}`;
    fill.style.width = `${Math.max(2, Math.min(100, matrixData.progressPct))}%`;
    track.appendChild(fill);

    const levelsRow = document.createElement('div');
    levelsRow.className = 'renko-matrix-levels';
    const slSpan = document.createElement('span');
    slSpan.className = 'val-down';
    slSpan.textContent = `SL ${formatPrice(matrixData.slLevel)}`;
    const t1Span = document.createElement('span');
    t1Span.className = 'val-up';
    t1Span.textContent = `T1 ${formatPrice(matrixData.t1Level)}`;
    const t2Span = document.createElement('span');
    t2Span.className = 'val-up';
    t2Span.textContent = `T2 ${formatPrice(matrixData.t2Level)}`;

    levelsRow.appendChild(slSpan);
    levelsRow.appendChild(t1Span);
    levelsRow.appendChild(t2Span);

    progWrap.appendChild(progRow);
    progWrap.appendChild(track);
    progWrap.appendChild(levelsRow);
    matrixEl.appendChild(progWrap);
  }

  let swingHighwayCollapsed = false;

  function updateSwingHighway(data) {
    const hudEl = document.getElementById('swing-highway-hud');
    if (!hudEl) return;
    if (!data) {
      hudEl.classList.add('hidden');
      hudEl.innerHTML = '';
      return;
    }

    hudEl.classList.remove('hidden');
    hudEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'swing-highway-head';

    const title = document.createElement('span');
    title.className = 'swing-highway-title';
    title.textContent = 'SWING HIGHWAY';

    const badge = document.createElement('span');
    badge.className = `swing-highway-badge ${data.allPass ? 'val-up' : 'val-down'}`;
    badge.textContent = data.allPass ? '3/3 PASS' : `${data.passCount}/3 WAIT`;

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'swing-highway-toggle';
    toggleBtn.title = swingHighwayCollapsed ? 'Expand Swing Highway' : 'Minimize Swing Highway';
    toggleBtn.setAttribute('aria-label', toggleBtn.title);
    toggleBtn.textContent = swingHighwayCollapsed ? '+' : '−';
    toggleBtn.addEventListener('click', () => {
      swingHighwayCollapsed = !swingHighwayCollapsed;
      updateSwingHighway(data);
    });

    head.appendChild(title);
    head.appendChild(badge);
    head.appendChild(toggleBtn);
    hudEl.appendChild(head);

    if (swingHighwayCollapsed) return;

    const table = document.createElement('table');
    table.className = 'swing-highway-table';
    const thead = document.createElement('thead');
    const hRow = document.createElement('tr');
    for (const col of ['TF', `RSI(${data.rsiLength})`, 'Rule', 'Status']) {
      const th = document.createElement('th');
      th.textContent = col;
      hRow.appendChild(th);
    }
    thead.appendChild(hRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const r of data.rows || []) {
      const tr = document.createElement('tr');

      const tdTf = document.createElement('td');
      tdTf.textContent = r.tf;
      const codeSpan = document.createElement('span');
      codeSpan.className = 'swing-highway-tf-code';
      codeSpan.textContent = ` ${r.code}`;
      tdTf.appendChild(codeSpan);

      const tdRsi = document.createElement('td');
      tdRsi.className = r.pass ? 'val-up' : 'val-down';
      tdRsi.textContent = Number.isFinite(r.rsi) ? r.rsi.toFixed(1) : '—';

      const tdRule = document.createElement('td');
      tdRule.textContent = `${data.operator || '>'} ${r.threshold}`;

      const tdStatus = document.createElement('td');
      tdStatus.className = r.pass ? 'val-up' : 'val-down';
      tdStatus.textContent = r.pass ? '✓ PASS' : '✗ FAIL';

      tr.appendChild(tdTf);
      tr.appendChild(tdRsi);
      tr.appendChild(tdRule);
      tr.appendChild(tdStatus);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    hudEl.appendChild(table);

    const foot = document.createElement('div');
    foot.className = `swing-highway-foot ${data.allPass ? 'is-pass' : 'is-wait'}`;
    foot.textContent = data.allPass
      ? 'HIGHWAY OPEN · ALL 3 ALIGNED'
      : `WAIT · ${3 - (data.passCount || 0)} CONDITION PENDING`;
    hudEl.appendChild(foot);
  }

  let redBarBiasCollapsed = false;

  function updateRedBarBias(data) {
    const hudEl = document.getElementById('red-bar-bias-hud');
    if (!hudEl) return;
    if (!data) {
      hudEl.classList.add('hidden');
      hudEl.classList.remove('has-matrix');
      hudEl.innerHTML = '';
      return;
    }

    const matrixEl = document.getElementById('renko-mtf-matrix');
    const matrixVisible = Boolean(matrixEl && !matrixEl.classList.contains('hidden'));
    hudEl.classList.toggle('has-matrix', matrixVisible);

    hudEl.classList.remove('hidden');
    hudEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'red-bar-bias-head';

    const title = document.createElement('span');
    title.className = 'red-bar-bias-title';
    title.textContent = 'RED BAR BIAS';

    const badge = document.createElement('span');
    badge.className = `red-bar-bias-badge ${data.alignmentDir === 1 ? 'val-up' : data.alignmentDir === -1 ? 'val-down' : ''}`;
    badge.textContent = data.alignmentText || 'WAIT';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'red-bar-bias-toggle';
    toggleBtn.title = redBarBiasCollapsed ? 'Expand Red Bar Bias' : 'Minimize Red Bar Bias';
    toggleBtn.setAttribute('aria-label', toggleBtn.title);
    toggleBtn.textContent = redBarBiasCollapsed ? '+' : '−';
    toggleBtn.addEventListener('click', () => {
      redBarBiasCollapsed = !redBarBiasCollapsed;
      updateRedBarBias(data);
    });

    head.appendChild(title);
    head.appendChild(badge);
    head.appendChild(toggleBtn);
    hudEl.appendChild(head);

    if (redBarBiasCollapsed) return;

    const table = document.createElement('table');
    table.className = 'red-bar-bias-table';
    const thead = document.createElement('thead');
    const hRow = document.createElement('tr');
    for (const col of ['TF', `RB ${data.lineTag || 'Mid'}`, 'Diff', 'Bias']) {
      const th = document.createElement('th');
      th.textContent = col;
      hRow.appendChild(th);
    }
    thead.appendChild(hRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const r of data.rows || []) {
      const tr = document.createElement('tr');

      const tdTf = document.createElement('td');
      tdTf.textContent = r.label;

      const tdLine = document.createElement('td');
      tdLine.textContent = Number.isFinite(r.linePrice) ? formatPrice(r.linePrice) : '—';

      const tdDiff = document.createElement('td');
      if (Number.isFinite(r.diffPts)) {
        tdDiff.className = r.dir === 1 ? 'val-up' : r.dir === -1 ? 'val-down' : '';
        tdDiff.textContent = `${r.diffPts > 0 ? '+' : ''}${formatPrice(r.diffPts)}`;
      } else {
        tdDiff.textContent = '—';
      }

      const tdBias = document.createElement('td');
      tdBias.className = r.dir === 1 ? 'val-up' : r.dir === -1 ? 'val-down' : 'red-bar-wait';
      tdBias.textContent = r.dir === 1 ? '▲ BULL' : r.dir === -1 ? '▼ BEAR' : 'WAIT';

      tr.appendChild(tdTf);
      tr.appendChild(tdLine);
      tr.appendChild(tdDiff);
      tr.appendChild(tdBias);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    hudEl.appendChild(table);

    const foot = document.createElement('div');
    const footCls = data.alignmentDir === 1 ? 'is-bull' : data.alignmentDir === -1 ? 'is-bear' : 'is-wait';
    foot.className = `red-bar-bias-foot ${footCls}`;
    const priceTxt = Number.isFinite(data.livePrice) ? formatPrice(data.livePrice) : '—';
    if (data.validCount === 0) {
      foot.textContent = `Price ${priceTxt} · Waiting for session Red Bar`;
    } else if (data.alignmentDir === 1) {
      foot.textContent = `Price ${priceTxt} · ${data.bullCount}/${data.totalCount} Bullish`;
    } else if (data.alignmentDir === -1) {
      foot.textContent = `Price ${priceTxt} · ${data.bearCount}/${data.totalCount} Bearish`;
    } else {
      foot.textContent = `Price ${priceTxt} · Split (${data.bullCount}B / ${data.bearCount}S)`;
    }
    hudEl.appendChild(foot);
  }

  return {
    openSearchModal,
    openIndicatorsModal,
    openIndicatorSettingsModal,
    openSettingsModal,
    openAppearanceModal,
    openConfirmModal,
    updateFullscreenUI,
    updateTimeframeUI,
    updateChartTypeUI,
    updateLayoutUI,
    updateSymbolUI,
    updateLegend,
    updateDashboard,
    updateRenkoMatrix,
    updateSwingHighway,
    updateRedBarBias,
    updateThemeIcon,
    setLoading,
    setError,
  };
}
