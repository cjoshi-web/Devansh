/**
 * UI Controller:
 *   - Timeframe Favorite Strip & Full TradingView Dropdown + Custom Intervals
 *   - Stock Search Modal / Mobile Sheet
 *   - Indicators Configuration Modal / Mobile Sheet (including MTF + Custom Timeframes)
 *   - Chart & Renko Brick Size Settings Modal
 *   - TradingView Top-Left Legend Updates (XSS-safe DOM creation)
 */

import { ICONS } from '../../core/icons.js';
import { QUICK_SYMBOLS, searchSymbols, getFriendlySymbolName } from '../../core/api.js';
import { RENKO_AUTO_PRESETS } from '../chart/chartTypes.js';
import { MA_TYPE_OPTIONS, formatMaShortCode } from '../indicators/shared/kisMath.js';
import { AVAILABLE_INDICATORS, getIndicatorDefinition } from '../indicators/index.js';
import {
  LINE_WIDTH_OPTIONS,
  LINE_STYLE_OPTIONS,
  ZONE_BORDER_OPTIONS,
  getLineTypeOptions,
  resolveFieldTab,
  resolveFieldSection,
  isWidthField,
  isLineStyleField,
  isOpacityField,
  inspectIndicatorCapabilities,
  getEffectiveCleanFlag,
  normalizeLineStyleValue,
  lineStyleToDash,
  compactStyleOverrides,
} from '../indicators/shared/styleEngine.js';
import {
  THEME_OPTIONS,
  UI_STYLES,
  ICON_PACKS,
  CANDLE_STYLES,
  INDICATOR_STYLES,
  LEGEND_STYLES,
  CANDLE_PRESETS,
  normalizeRenderMode,
  getThemeMeta,
} from '../appearance/index.js';
import {
  CUSTOM_UNITS,
  STANDARD_TIMEFRAME_GROUPS,
  addCustomTimeframe,
  formatTimeframeCode,
  formatTimeframeLabel,
  getCustomTimeframes,
  getFavoriteTimeframes,
  removeCustomTimeframe,
  toggleFavoriteTimeframe,
} from '../../core/timeframes.js';
import {
  DEFAULT_SESSION_SETTINGS,
  GLOBAL_SESSION_DEFS,
  classifyAssetMarket,
} from '../sessions/index.js';
import {
  requestNotificationPermission,
  sendTestPushNotification,
  getNotificationPrefs,
  saveNotificationPrefs,
  getPushDiagnostics,
  subscribePermissionChanges,
} from '../notifications/index.js';
import { formatPrice, getCandlePointsDisplay } from './formatters.js';
import { populateStaticIcons } from './iconsMap.js';
import { CHART_TYPE_LABELS, getChartTypeIcon } from './chartTypeMeta.js';

export { formatPrice, getCandlePointsDisplay };

export function createUIController(callbacks) {
  const modalBackdrop = document.getElementById('modal-backdrop');
  const modalSearch = document.getElementById('modal-search');
  const indicatorsDropdownMenu = document.getElementById('indicators-dropdown-menu');
  const btnIndicators = document.getElementById('btn-indicators');
  const modalIndicatorSettings = document.getElementById('modal-indicator-settings');
  const modalSettings = document.getElementById('modal-settings');

  const searchInput = document.getElementById('symbol-search-input');
  const searchResultsEl = document.getElementById('search-results');
  const indicatorsSearchInput = document.getElementById('indicators-search-input');
  const indicatorsCategoriesEl = document.getElementById('indicators-categories');
  const indicatorsBodyEl = document.getElementById('indicators-modal-body');
  const indicatorSettingsTitleEl = document.getElementById('indicator-settings-title');
  const indicatorSettingsTabsEl = document.getElementById('indicator-settings-tabs');
  const indicatorSettingsBodyEl = document.getElementById('indicator-settings-body');
  const indicatorSettingsFooterEl = document.getElementById('indicator-settings-footer');
  const settingsTitleEl = document.getElementById('settings-modal-title');
  const settingsBodyEl = document.getElementById('settings-modal-body');

  let searchDebounce = null;
  let searchSeq = 0;
  let activeTimeframe = '30m';
  let activeIndicatorCategory = 'All';
  let lastSettingsSnapshot = null;

  // Populate static inline SVG icons
  populateStaticIcons();

  // Legend collapse toggle
  const chartLegendEl = document.querySelector('.chart-legend');
  const btnLegendCollapse = document.getElementById('btn-legend-collapse');
  btnLegendCollapse?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!chartLegendEl) return;
    const isCollapsed = chartLegendEl.classList.toggle('is-collapsed');
    btnLegendCollapse.setAttribute('aria-expanded', String(!isCollapsed));
  });

  let activeVisualPickerEl = null;
  let activeVisualPickerTrigger = null;
  let pendingIndicatorRevert = null;
  let indicatorPreviewTimer = null;

  function closeVisualPickerMenu() {
    if (activeVisualPickerEl) {
      activeVisualPickerEl.remove();
      activeVisualPickerEl = null;
    }
    if (activeVisualPickerTrigger) {
      activeVisualPickerTrigger.classList.remove('is-open');
      activeVisualPickerTrigger.setAttribute('aria-expanded', 'false');
      activeVisualPickerTrigger = null;
    }
  }

  function closeIndicatorsMenu() {
    if (!indicatorsDropdownMenu) return;
    indicatorsDropdownMenu.classList.add('hidden');
    btnIndicators?.setAttribute('aria-expanded', 'false');
  }

  function closeAllModals(opts = {}) {
    closeVisualPickerMenu();
    closeIndicatorsMenu();
    if (indicatorPreviewTimer) {
      clearTimeout(indicatorPreviewTimer);
      indicatorPreviewTimer = null;
    }
    if (!opts?.commitPreview && typeof pendingIndicatorRevert === 'function') {
      const revertFn = pendingIndicatorRevert;
      pendingIndicatorRevert = null;
      revertFn();
    } else if (opts?.commitPreview) {
      pendingIndicatorRevert = null;
    }
    modalBackdrop.classList.remove('is-live-preview');
    modalBackdrop.classList.add('hidden');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    modalSearch.classList.add('hidden');
    modalIndicatorSettings.classList.add('hidden');
    modalSettings.classList.add('hidden');
    document.getElementById('modal-fib-settings')?.classList.add('hidden');
    document.getElementById('modal-text-settings')?.classList.add('hidden');
    window.dispatchEvent(new CustomEvent('tv:modals-closed'));
  }

  function openModal(targetModal, opts = {}) {
    closeVisualPickerMenu();
    closeChartTypeMenu?.();
    closeTfMenu?.();
    closeIndicatorsMenu?.();
    closeLayoutMenu?.();
    closeMobileMoreMenu?.();
    if (!opts?.preserveRevert && typeof pendingIndicatorRevert === 'function') {
      const revertFn = pendingIndicatorRevert;
      pendingIndicatorRevert = null;
      revertFn();
    }
    modalSearch.classList.add('hidden');
    modalIndicatorSettings.classList.add('hidden');
    modalSettings.classList.add('hidden');
    document.getElementById('modal-fib-settings')?.classList.add('hidden');
    document.getElementById('modal-text-settings')?.classList.add('hidden');

    modalBackdrop.classList.toggle('is-live-preview', Boolean(opts?.livePreview));
    modalBackdrop.classList.remove('hidden');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    targetModal.classList.remove('hidden');
  }

  let backdropTouchStarted = false;
  modalBackdrop.addEventListener(
    'touchstart',
    (e) => {
      backdropTouchStarted = e.target === modalBackdrop;
    },
    { passive: true }
  );
  modalBackdrop.addEventListener('touchend', (e) => {
    if (backdropTouchStarted && e.target === modalBackdrop) {
      backdropTouchStarted = false;
      if (e.cancelable) e.preventDefault();
      closeAllModals();
    }
  });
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
  const tfDropdownMenu = document.getElementById('tf-dropdown-menu');
  const tfFavStrip = document.getElementById('tf-fav-strip');

  function closeTfMenu() {
    tfDropdownMenu.classList.add('hidden');
    btnTfMenu.setAttribute('aria-expanded', 'false');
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

  function createTfListRow(value, code, labelText, isActive, removable = false) {
    const wrap = document.createElement('div');
    wrap.className = 'menu-item-wrap tf-list-row';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `menu-item ${isActive ? 'active' : ''}`;
    btn.setAttribute('data-tf', value);
    btn.setAttribute('role', 'menuitem');

    const left = document.createElement('span');
    left.className = 'menu-left';
    left.textContent = labelText || code;

    const right = document.createElement('span');
    right.className = 'menu-right';
    const codeSpan = document.createElement('span');
    codeSpan.className = 'menu-code';
    codeSpan.textContent = code;
    right.appendChild(codeSpan);

    btn.append(left, right);
    btn.addEventListener('click', () => {
      closeTfMenu();
      callbacks.onChangeTimeframe(value);
    });

    const isFav = getFavoriteTimeframes().includes(value);
    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = `menu-star-btn ${isFav ? 'is-fav' : ''}`;
    favBtn.title = isFav ? `Unpin ${code}` : `Pin ${code} to top bar`;
    favBtn.setAttribute('aria-label', favBtn.title);
    favBtn.innerHTML = isFav ? ICONS.starFilled : ICONS.star;
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavoriteTimeframe(value);
      updateTimeframeUI(activeTimeframe);
    });

    wrap.append(btn, favBtn);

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

    const mobileTitle = document.createElement('div');
    mobileTitle.className = 'popover-mobile-title';
    mobileTitle.textContent = 'Select Timeframe';
    tfDropdownMenu.appendChild(mobileTitle);

    for (const group of STANDARD_TIMEFRAME_GROUPS) {
      const secLabel = document.createElement('div');
      secLabel.className = 'menu-section-label';
      secLabel.textContent = group.group;
      tfDropdownMenu.appendChild(secLabel);

      for (const item of group.items) {
        tfDropdownMenu.appendChild(
          createTfListRow(item.value, item.code, item.label, item.value === currentInterval, false)
        );
      }
    }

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
          createTfListRow(
            cVal,
            formatTimeframeCode(cVal),
            formatTimeframeLabel(cVal),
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
    closeIndicatorsMenu();
    closeLayoutMenu?.();
    closeMobileMoreMenu?.();
    const isHidden = tfDropdownMenu.classList.contains('hidden');
    if (isHidden) {
      renderTimeframeDropdown(activeTimeframe);
      positionPopover(triggerEl, tfDropdownMenu, 244);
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

    const mobileTfLabel = document.getElementById('mobile-tf-label');
    if (mobileTfLabel) mobileTfLabel.textContent = code;

    if (!tfDropdownMenu.classList.contains('hidden')) {
      renderTimeframeDropdown(interval);
    }
  }

  // =========================================================================
  // Chart Type Dropdown Popover
  // =========================================================================
  const btnChartType = document.getElementById('btn-chart-type');
  const chartTypeMenu = document.getElementById('chart-type-menu');

  function closeChartTypeMenu() {
    chartTypeMenu.classList.add('hidden');
    btnChartType.setAttribute('aria-expanded', 'false');
  }

  function toggleChartTypeMenuFrom(triggerEl) {
    closeTfMenu();
    closeIndicatorsMenu();
    closeLayoutMenu();
    closeMobileMoreMenu?.();
    const isHidden = chartTypeMenu.classList.contains('hidden');
    if (isHidden) {
      positionPopover(triggerEl, chartTypeMenu, 244);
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
    closeIndicatorsMenu();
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
    closeIndicatorsMenu();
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
  wireMobileAction('mob-more-logout', 'btn-logout');
  wireMobileAction('mob-more-reset', 'btn-reset-devansh');

  function handleOutsideDismiss(target) {
    if (!target) return;
    if (
      !chartTypeMenu.classList.contains('hidden') &&
      !chartTypeMenu.contains(target) &&
      !btnChartType.contains(target)
    ) {
      closeChartTypeMenu();
    }
    if (
      !tfDropdownMenu.classList.contains('hidden') &&
      !tfDropdownMenu.contains(target) &&
      !btnTfMenu.contains(target)
    ) {
      closeTfMenu();
    }
    if (
      indicatorsDropdownMenu &&
      !indicatorsDropdownMenu.classList.contains('hidden') &&
      !indicatorsDropdownMenu.contains(target) &&
      (!btnIndicators || !btnIndicators.contains(target))
    ) {
      closeIndicatorsMenu();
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
    if (
      activeVisualPickerEl &&
      !activeVisualPickerEl.contains(target) &&
      (!activeVisualPickerTrigger || !activeVisualPickerTrigger.contains(target))
    ) {
      closeVisualPickerMenu();
    }
  }

  document.addEventListener(
    'click',
    (e) => {
      handleOutsideDismiss(e.target);
    },
    true
  );

  document.addEventListener(
    'pointerdown',
    (e) => {
      handleOutsideDismiss(e.target);
    },
    { capture: true, passive: true }
  );

  document.addEventListener(
    'touchstart',
    (e) => {
      handleOutsideDismiss(e.target);
    },
    { capture: true, passive: true }
  );

  function closeAllOverlays() {
    closeVisualPickerMenu();
    closeAllModals();
    closeChartTypeMenu();
    closeTfMenu();
    closeIndicatorsMenu();
    closeLayoutMenu();
    closeMobileMoreMenu();
  }

  document.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('is-guest')) return;
    if (e.key === 'Escape') {
      closeAllOverlays();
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
    document.getElementById('chart-type-label').textContent = CHART_TYPE_LABELS[chartType] || 'Renko';
    const topIcon = document.getElementById('icon-candles');
    if (topIcon) topIcon.innerHTML = getChartTypeIcon(chartType);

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
      if (def.description) row.title = def.description;

      const leftGroup = document.createElement('div');
      leftGroup.className = 'ind-compact-left';

      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = `ind-compact-star ${isFav ? 'is-fav' : ''}`;
      favBtn.title = isFav ? 'Remove from Favorites' : 'Add to Favorites';
      favBtn.setAttribute('aria-label', favBtn.title);
      favBtn.innerHTML = isFav ? ICONS.starFilled : ICONS.star;
      favBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavoriteIndicator(def.id);
        renderIndicatorsLibrary();
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'ind-modern-name';
      nameSpan.textContent = def.name;

      leftGroup.append(favBtn, nameSpan);

      if (activeCount > 0) {
        const countEl = document.createElement('span');
        countEl.className = 'ind-compact-count';
        countEl.textContent = activeCount > 1 ? `(${activeCount})` : 'Active';
        leftGroup.appendChild(countEl);
      }

      const rightGroup = document.createElement('div');
      rightGroup.className = 'ind-modern-actions';

      if (def.category) {
        const catEl = document.createElement('span');
        catEl.className = 'ind-compact-cat';
        catEl.textContent = def.category;
        rightGroup.appendChild(catEl);
      }

      if (isEnabled) {
        const latestInst = matchingInstances[matchingInstances.length - 1];
        const latestKey = latestInst.instanceId || latestInst.id;

        const gearBtn = document.createElement('button');
        gearBtn.type = 'button';
        gearBtn.className = 'ind-lib-icon-btn ind-compact-icon-btn';
        gearBtn.title =
          activeCount > 1
            ? `Configure latest ${def.name} (#${activeCount})`
            : `${def.name} Settings`;
        gearBtn.setAttribute('aria-label', gearBtn.title);
        gearBtn.innerHTML = ICONS.settings;
        gearBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          closeIndicatorsMenu();
          openIndicatorSettingsModal(latestKey);
        });
        rightGroup.appendChild(gearBtn);

        const minusBtn = document.createElement('button');
        minusBtn.type = 'button';
        minusBtn.className = 'ind-lib-icon-btn ind-compact-icon-btn ind-lib-minus-btn';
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
        rightGroup.appendChild(minusBtn);
      }

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = `ind-add-btn ind-compact-add-btn ${isEnabled ? 'has-instances' : ''}`;
      addBtn.title = isEnabled ? `Add another ${def.name}` : `Add ${def.name}`;
      addBtn.setAttribute('aria-label', addBtn.title);
      addBtn.innerHTML = ICONS.plus;
      addBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await addOneInstance(def.id);
      });
      rightGroup.appendChild(addBtn);

      row.append(leftGroup, rightGroup);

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
    if (!indicatorsDropdownMenu) return;
    const isHidden = indicatorsDropdownMenu.classList.contains('hidden');
    if (!isHidden) {
      closeIndicatorsMenu();
      return;
    }
    closeAllModals();
    closeChartTypeMenu();
    closeTfMenu();
    closeLayoutMenu();
    closeMobileMoreMenu();
    if (indicatorsSearchInput) {
      indicatorsSearchInput.value = '';
      indicatorsSearchInput.blur();
    }
    renderIndicatorsLibrary();
    if (btnIndicators) {
      positionPopover(btnIndicators, indicatorsDropdownMenu, 288);
    }
    indicatorsDropdownMenu.classList.remove('hidden');
    btnIndicators?.setAttribute('aria-expanded', 'true');
  }

  function openIndicatorSettingsModal(instanceKey, initialTab = 'Inputs', modalOpts = {}) {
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

    const initialSnapshot = modalOpts?.revertSnapshot
      ? JSON.parse(JSON.stringify(modalOpts.revertSnapshot))
      : JSON.parse(JSON.stringify(instance.params || {}));
    const initialVisible =
      modalOpts?.revertVisible !== undefined ? Boolean(modalOpts.revertVisible) : instance.visible !== false;

    const params = { ...def.defaultParams, ...(instance.params || {}) };
    const styleState = { ...(instance.params?._style || {}) };
    const alertParams = instance.params?.alerts || { enabled: false, notifyOn: 'all' };

    openModal(modalIndicatorSettings, { livePreview: true, preserveRevert: Boolean(modalOpts?.revertSnapshot) });
    indicatorSettingsTitleEl.textContent =
      sameTypeList.length > 1 ? `${def.name} (#${instanceNum})` : def.name;
    indicatorSettingsTabsEl.innerHTML = '';
    indicatorSettingsTabsEl.classList.remove('hidden');
    indicatorSettingsBodyEl.innerHTML = '';
    indicatorSettingsFooterEl.innerHTML = '';

    const tabs = [
      { id: 'Inputs', label: 'Inputs' },
      { id: 'Style', label: 'Style' },
      { id: 'Alerts', label: 'Alerts' },
    ];

    let activeSettingTab = tabs.some((t) => t.id === initialTab) ? initialTab : 'Inputs';
    const tabElements = {};

    for (const t of tabs) {
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.setAttribute('role', 'tab');
      tabBtn.setAttribute('aria-selected', String(activeSettingTab === t.id));
      tabBtn.className = `tv-tab-btn ${activeSettingTab === t.id ? 'active' : ''}`;
      tabBtn.textContent = t.label;
      tabBtn.addEventListener('click', () => {
        activeSettingTab = t.id;
        for (const [id, el] of Object.entries(tabElements)) {
          el.classList.toggle('hidden', id !== activeSettingTab);
        }
        for (const b of indicatorSettingsTabsEl.querySelectorAll('.tv-tab-btn')) {
          const isAct = b === tabBtn;
          b.classList.toggle('active', isAct);
          b.setAttribute('aria-selected', String(isAct));
        }
      });
      indicatorSettingsTabsEl.appendChild(tabBtn);
    }

    const panes = {};
    for (const t of tabs) {
      const pane = document.createElement('div');
      pane.className = `tv-tab-pane ${activeSettingTab === t.id ? '' : 'hidden'}`;
      pane.setAttribute('role', 'tabpanel');
      panes[t.id] = pane;
      tabElements[t.id] = pane;
      indicatorSettingsBodyEl.appendChild(pane);
    }

    const indResult = callbacks.getIndicatorResult?.(resolvedKey);
    const caps = indResult?._caps || inspectIndicatorCapabilities(def, indResult);

    // Place informational banners neatly at the top of the Inputs tab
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
      panes['Inputs'].appendChild(banner);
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
      panes['Inputs'].appendChild(banner);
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
      panes['Inputs'].appendChild(banner);
    }

    const schema = Array.isArray(def.paramSchema) ? def.paramSchema : [];
    const inputRefs = {};
    const fieldWraps = {};
    let hasMutatedPreview = Boolean(modalOpts?.revertSnapshot);

    const alertChk = document.createElement('input');
    alertChk.type = 'checkbox';
    alertChk.checked = alertParams.enabled === true;

    const notifyOnSel = document.createElement('select');
    notifyOnSel.className = 'form-select';
    notifyOnSel.innerHTML = `
      <option value="all">All Signals (Buy, Sell & Exit)</option>
      <option value="entries">Entries Only (Buy & Sell)</option>
      <option value="exits">Exits Only (Flat / Exit)</option>
    `;
    notifyOnSel.value = alertParams.notifyOn || 'all';

    function buildPayload() {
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
      const cleanStyle = compactStyleOverrides(styleState);
      if (Object.keys(cleanStyle).length > 0) {
        updatedParams._style = cleanStyle;
      }
      updatedParams.alerts = {
        enabled: alertChk.checked,
        notifyOn: notifyOnSel.value,
      };
      return updatedParams;
    }

    function ensureRevertHook() {
      if (pendingIndicatorRevert) return;
      pendingIndicatorRevert = () => {
        if (!hasMutatedPreview) return;
        callbacks.onUpdateIndicatorParams?.(resolvedKey, initialSnapshot, {
          replace: true,
          keepVisibility: !initialVisible,
        });
      };
    }

    function scheduleLivePreview(immediate = false) {
      hasMutatedPreview = true;
      ensureRevertHook();
      if (indicatorPreviewTimer) {
        clearTimeout(indicatorPreviewTimer);
        indicatorPreviewTimer = null;
      }
      const run = () => {
        indicatorPreviewTimer = null;
        callbacks.onUpdateIndicatorParams?.(resolvedKey, buildPayload(), {
          replace: true,
          preview: true,
        });
      };
      if (immediate) run();
      else indicatorPreviewTimer = setTimeout(run, 55);
    }

    if (modalOpts?.revertSnapshot) {
      ensureRevertHook();
    }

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

    function makeSettingRow(title, hint = '', kind = '') {
      const row = document.createElement('div');
      row.className = kind ? `tv-setting-row is-${kind}` : 'tv-setting-row';
      const labelWrap = document.createElement('div');
      labelWrap.className = 'tv-setting-row-label';
      const titleEl = document.createElement('span');
      titleEl.className = 'tv-setting-row-title';
      titleEl.textContent = title;
      labelWrap.appendChild(titleEl);
      if (hint) {
        const hintEl = document.createElement('span');
        hintEl.className = 'tv-setting-row-hint';
        hintEl.textContent = hint;
        labelWrap.appendChild(hintEl);
      }
      const ctrlWrap = document.createElement('div');
      ctrlWrap.className = 'tv-setting-row-control';
      row.appendChild(labelWrap);
      row.appendChild(ctrlWrap);
      return { row, ctrlWrap };
    }

    function makeToggleSwitch(checked, ariaLabel, onChange) {
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(checked);
      chk.style.display = 'none';

      const swBtn = document.createElement('button');
      swBtn.type = 'button';
      swBtn.className = `toggle-switch${chk.checked ? ' on' : ''}`;
      swBtn.setAttribute('role', 'switch');
      swBtn.setAttribute('aria-label', ariaLabel);
      swBtn.setAttribute('aria-checked', String(chk.checked));
      const knob = document.createElement('span');
      knob.className = 'toggle-knob';
      swBtn.appendChild(knob);

      swBtn.addEventListener('click', () => {
        chk.checked = !chk.checked;
        swBtn.classList.toggle('on', chk.checked);
        swBtn.setAttribute('aria-checked', String(chk.checked));
        onChange(chk.checked);
      });
      return { chk, swBtn };
    }

    function makeStrokeSvg(dashArr, widthPx = 2) {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 22 10');
      svg.setAttribute('class', 'tv-seg-svg');
      svg.setAttribute('aria-hidden', 'true');
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', '1');
      line.setAttribute('y1', '5');
      line.setAttribute('x2', '21');
      line.setAttribute('y2', '5');
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('stroke-width', String(widthPx));
      line.setAttribute('stroke-linecap', 'round');
      if (Array.isArray(dashArr) && dashArr.length > 0) {
        line.setAttribute('stroke-dasharray', dashArr.join(' '));
      }
      svg.appendChild(line);
      return svg;
    }

    function makeSegmentedPicker({ options, value, onSelect, kind = 'text', ariaLabel = '' }) {
      const group = document.createElement('div');
      group.className = 'tv-seg-picker';
      if (ariaLabel) group.setAttribute('aria-label', ariaLabel);
      const btns = [];
      const curStr = value === undefined || value === null ? 'auto' : String(value);

      for (const opt of options) {
        const b = document.createElement('button');
        b.type = 'button';
        const optStr = String(opt.value);
        const isActive = optStr === curStr;
        b.className = `tv-seg-opt${isActive ? ' is-active' : ''}${kind === 'width' || kind === 'dash' ? ' is-icon' : ''}`;
        b.setAttribute('aria-pressed', String(isActive));
        if (opt.title || opt.label) b.title = opt.title || opt.label;

        if (kind === 'width' && opt.px != null) {
          b.appendChild(makeStrokeSvg([], Math.max(1, Math.min(4.2, opt.px))));
        } else if (kind === 'dash' && opt.dash !== null && opt.dash !== undefined) {
          b.appendChild(makeStrokeSvg(opt.dash, 2));
        } else {
          b.textContent = opt.label;
          b.classList.remove('is-icon');
        }

        b.addEventListener('click', () => {
          for (const entry of btns) {
            const act = entry.btn === b;
            entry.btn.classList.toggle('is-active', act);
            entry.btn.setAttribute('aria-pressed', String(act));
          }
          onSelect(opt.value);
        });
        btns.push({ btn: b, value: opt.value });
        group.appendChild(b);
      }
      return group;
    }

    function makeOpacitySlider({ valuePct, minPct = 0, maxPct = 80, stepPct = 1, isAuto = false, allowAuto = false, onChange }) {
      const wrap = document.createElement('div');
      wrap.className = 'tv-range-wrap';

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'tv-range-slider';
      slider.min = String(minPct);
      slider.max = String(maxPct);
      slider.step = String(stepPct);
      slider.value = String(Math.round(valuePct));

      const readout = document.createElement('span');
      readout.className = 'tv-range-val';
      readout.textContent = isAuto ? 'Auto' : `${Math.round(valuePct)}%`;

      let resetBtnEl = null;
      if (allowAuto) {
        resetBtnEl = document.createElement('button');
        resetBtnEl.type = 'button';
        resetBtnEl.className = `tv-range-reset${isAuto ? ' hidden' : ''}`;
        resetBtnEl.textContent = '×';
        resetBtnEl.title = 'Reset to default';
        resetBtnEl.setAttribute('aria-label', 'Reset opacity to default');
        resetBtnEl.addEventListener('click', () => {
          readout.textContent = 'Auto';
          resetBtnEl.classList.add('hidden');
          onChange(null);
        });
      }

      slider.addEventListener('input', () => {
        const pct = Number(slider.value);
        readout.textContent = `${Math.round(pct)}%`;
        if (resetBtnEl) resetBtnEl.classList.remove('hidden');
        onChange(pct);
      });

      wrap.appendChild(slider);
      wrap.appendChild(readout);
      if (resetBtnEl) wrap.appendChild(resetBtnEl);
      return { wrap, slider, readout };
    }

    function normalizeHexColor(val) {
      const raw = String(val || '').trim();
      if (/^#[0-9a-f]{6}$/i.test(raw)) return raw;
      if (/^#[0-9a-f]{3}$/i.test(raw)) {
        return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
      }
      if (/^#[0-9a-f]{8}$/i.test(raw)) return raw.slice(0, 7);
      return '#38bdf8';
    }

    function buildSchemaFieldRow(field) {
      let rowKind = 'text';
      if (field.type === 'boolean') rowKind = 'toggle';
      else if (isWidthField(field) || isLineStyleField(field)) rowKind = 'seg';
      else if (isOpacityField(field)) rowKind = 'range';
      else if (field.type === 'number') rowKind = 'number';
      else if (field.type === 'color') rowKind = 'color';
      else if (field.type === 'timeframe') rowKind = 'timeframe';
      else if (field.type === 'select') rowKind = 'select';

      const { row, ctrlWrap } = makeSettingRow(field.label, field.hint || '', rowKind);

      if (field.type === 'boolean') {
        const { chk, swBtn } = makeToggleSwitch(Boolean(params[field.key]), field.label, () => {
          syncConditionalFields();
          scheduleLivePreview(true);
        });
        inputRefs[field.key] = chk;
        fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
        ctrlWrap.appendChild(chk);
        ctrlWrap.appendChild(swBtn);
      } else if (isWidthField(field)) {
        const hiddenInp = document.createElement('input');
        hiddenInp.type = 'hidden';
        const curNum = Math.round(Number(params[field.key] ?? def.defaultParams[field.key] ?? 2));
        hiddenInp.value = String(curNum);
        const minW = Math.max(1, Math.round(Number(field.min ?? 1)));
        const maxW = Math.min(4, Math.max(minW + 1, Math.round(Number(field.max ?? 4))));
        const wOpts = [];
        for (let w = minW; w <= maxW; w++) {
          wOpts.push({ value: w, label: `${w}px`, px: w, title: `${w}px width` });
        }
        const picker = makeSegmentedPicker({
          options: wOpts,
          value: Math.max(minW, Math.min(maxW, curNum)),
          kind: 'width',
          ariaLabel: field.label,
          onSelect: (val) => {
            hiddenInp.value = String(val);
            delete styleState.lineWidth;
            scheduleLivePreview(true);
          },
        });
        inputRefs[field.key] = hiddenInp;
        fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
        ctrlWrap.appendChild(hiddenInp);
        ctrlWrap.appendChild(picker);
      } else if (isOpacityField(field)) {
        const isFraction = Number(field.max ?? 1) <= 1;
        const hiddenInp = document.createElement('input');
        hiddenInp.type = 'hidden';
        const rawCur = Number(params[field.key] ?? def.defaultParams[field.key] ?? (isFraction ? 0.2 : 20));
        hiddenInp.value = String(rawCur);
        const curPct = isFraction ? rawCur * 100 : rawCur;
        const minPct = isFraction ? Math.round(Number(field.min ?? 0) * 100) : Math.round(Number(field.min ?? 0));
        const maxPct = isFraction ? Math.round(Number(field.max ?? 0.8) * 100) : Math.round(Number(field.max ?? 80));
        const { wrap: sliderWrap } = makeOpacitySlider({
          valuePct: curPct,
          minPct,
          maxPct,
          stepPct: 1,
          onChange: (pct) => {
            hiddenInp.value = isFraction ? String(Number((pct / 100).toFixed(3))) : String(Math.round(pct));
            delete styleState.zoneOpacity;
            scheduleLivePreview(false);
          },
        });
        inputRefs[field.key] = hiddenInp;
        fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
        ctrlWrap.appendChild(hiddenInp);
        ctrlWrap.appendChild(sliderWrap);
      } else if (isLineStyleField(field)) {
        const hiddenInp = document.createElement('input');
        hiddenInp.type = 'hidden';
        hiddenInp.value = String(params[field.key] ?? def.defaultParams[field.key] ?? 'solid');
        const rawOpts = typeof field.options === 'function' ? field.options() : field.options || [];
        const segOpts = rawOpts.map((o) => {
          const code = normalizeLineStyleValue(o.value);
          return {
            value: o.value,
            label: o.label,
            title: o.label,
            dash: code !== null ? lineStyleToDash(code) : null,
          };
        });
        const picker = makeSegmentedPicker({
          options: segOpts,
          value: hiddenInp.value,
          kind: 'dash',
          ariaLabel: field.label,
          onSelect: (val) => {
            hiddenInp.value = String(val);
            delete styleState.lineStyle;
            syncConditionalFields();
            scheduleLivePreview(true);
          },
        });
        inputRefs[field.key] = hiddenInp;
        fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
        ctrlWrap.appendChild(hiddenInp);
        ctrlWrap.appendChild(picker);
      } else if (field.type === 'number') {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.className = 'form-input';
        inp.min = String(field.min ?? 0);
        inp.max = String(field.max ?? 100000);
        inp.step = String(field.step ?? 1);
        inp.value = String(params[field.key] ?? '');
        inp.addEventListener('input', () => {
          if (field.key === 'renkoBricksPerDay') {
            const presetSel = inputRefs.renkoAutoPreset;
            if (presetSel) {
              const n = Number(inp.value);
              const matched = Object.entries(RENKO_AUTO_PRESETS).find(([, v]) => v === n);
              presetSel.value = matched ? matched[0] : 'custom';
            }
          }
          scheduleLivePreview(false);
        });
        inputRefs[field.key] = inp;
        fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
        ctrlWrap.appendChild(inp);
      } else if (field.type === 'text') {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'form-input';
        if (field.placeholder) inp.placeholder = field.placeholder;
        inp.value = String(params[field.key] ?? '');
        inp.addEventListener('input', () => scheduleLivePreview(false));
        inputRefs[field.key] = inp;
        fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
        ctrlWrap.appendChild(inp);
      } else if (field.type === 'color') {
        const chip = document.createElement('label');
        chip.className = 'tv-color-chip';
        const inp = document.createElement('input');
        inp.type = 'color';
        inp.value = normalizeHexColor(params[field.key]);
        const hexEl = document.createElement('span');
        hexEl.className = 'tv-color-hex';
        hexEl.textContent = inp.value.toUpperCase();
        inp.addEventListener('input', () => {
          hexEl.textContent = inp.value.toUpperCase();
          scheduleLivePreview(false);
        });
        inp.addEventListener('change', () => scheduleLivePreview(true));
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
        sel.addEventListener('change', () => {
          if (field.key === 'renkoAutoPreset' && inputRefs.renkoBricksPerDay) {
            const presetNum = RENKO_AUTO_PRESETS[sel.value];
            if (presetNum) {
              inputRefs.renkoBricksPerDay.value = String(presetNum);
            }
          }
          syncConditionalFields();
          scheduleLivePreview(true);
        });
        inputRefs[field.key] = sel;
        fieldWraps[field.key] = { wrap: row, showWhen: field.showWhen };
        ctrlWrap.appendChild(sel);

        if (field.type === 'timeframe') {
          const toggleCustomBtn = document.createElement('button');
          toggleCustomBtn.type = 'button';
          toggleCustomBtn.className = 'inline-custom-toggle';
          toggleCustomBtn.textContent = '+ Add custom interval';

          const customPanel = buildCustomIntervalWidget((newTf) => {
            populateSelectOptions(newTf);
            customPanel.classList.add('hidden');
            toggleCustomBtn.classList.remove('hidden');
            scheduleLivePreview(true);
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

      return row;
    }

    function renderGroupedFields(fields, targetContainer, fallbackSection) {
      if (!fields.length) return;
      const groups = new Map();
      for (const field of fields) {
        const sec = resolveFieldSection(field, fallbackSection);
        if (!groups.has(sec)) groups.set(sec, []);
        groups.get(sec).push(field);
      }

      const useCollapsible = groups.size >= 4;
      let idx = 0;
      for (const [secName, secFields] of groups.entries()) {
        if (useCollapsible) {
          const details = document.createElement('details');
          details.className = 'ind-group-details';
          if (idx < 2) details.open = true;
          const summary = document.createElement('summary');
          summary.className = 'ind-group-summary';
          summary.textContent = secName;
          const body = document.createElement('div');
          body.className = 'ind-group-body tv-settings-section-inner';
          for (const f of secFields) body.appendChild(buildSchemaFieldRow(f));
          details.appendChild(summary);
          details.appendChild(body);
          targetContainer.appendChild(details);
        } else {
          const card = document.createElement('div');
          card.className = 'tv-settings-section';
          const titleEl = document.createElement('div');
          titleEl.className = 'tv-settings-section-title';
          titleEl.textContent = secName;
          const body = document.createElement('div');
          body.className = 'tv-settings-section-inner';
          for (const f of secFields) body.appendChild(buildSchemaFieldRow(f));
          card.appendChild(titleEl);
          card.appendChild(body);
          targetContainer.appendChild(card);
        }
        idx++;
      }
    }

    const inputFields = schema.filter((f) => resolveFieldTab(f) !== 'Style');
    const styleFields = schema.filter((f) => resolveFieldTab(f) === 'Style');

    // --- 1. Inputs Tab ---
    const inputsContainer = document.createElement('div');
    inputsContainer.className = 'tv-settings-sections';
    renderGroupedFields(inputFields, inputsContainer, 'Inputs');
    if (inputsContainer.childElementCount > 0) {
      panes['Inputs'].appendChild(inputsContainer);
    } else {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'tv-style-empty';
      emptyEl.textContent = 'No calculation inputs for this indicator. Customize appearance in the Style tab.';
      panes['Inputs'].appendChild(emptyEl);
    }

    // --- 2. Style Tab (Universal TradingView Controls + Indicator Colors & Options) ---
    const styleContainer = document.createElement('div');
    styleContainer.className = 'tv-settings-sections';
    const promotedKeys = new Set();

    const nativeWidthField = styleFields.find((f) => f.key === 'lineWidth' && isWidthField(f));
    const nativeLineStyleField = styleFields.find((f) => f.key === 'lineStyle' && isLineStyleField(f));
    const nativeOpacityFields = styleFields.filter((f) => isOpacityField(f));
    const singleNativeOpacity = nativeOpacityFields.length === 1 ? nativeOpacityFields[0] : null;
    const nativeShowLabelsField = styleFields.find((f) => f.key === 'showLabels' && f.type === 'boolean');
    const nativeShowPriceLinesField = styleFields.find((f) => f.key === 'showPriceLines' && f.type === 'boolean');
    const nativeShowMidField = styleFields.find(
      (f) => (f.key === 'showMeanLine' || f.key === 'showZoneMidLine') && f.type === 'boolean'
    );

    // 2A. Lines & Plot Appearance Card
    if (caps.hasLines || caps.hasZones || caps.hasFills || caps.hasPriceLines) {
      const linesCard = document.createElement('div');
      linesCard.className = 'tv-settings-section';
      const linesTitle = document.createElement('div');
      linesTitle.className = 'tv-settings-section-title';
      linesTitle.textContent = caps.hasLines ? 'Lines & Plots' : 'Zones & Lines';
      const linesBody = document.createElement('div');
      linesBody.className = 'tv-settings-section-inner';
      linesCard.appendChild(linesTitle);
      linesCard.appendChild(linesBody);

      // Line Width
      if (nativeWidthField) {
        promotedKeys.add(nativeWidthField.key);
        linesBody.appendChild(buildSchemaFieldRow(nativeWidthField));
      } else {
        const { row, ctrlWrap } = makeSettingRow(
          caps.hasLines ? 'Line Width' : 'Border Width',
          'Override stroke thickness',
          'seg'
        );
        ctrlWrap.appendChild(
          makeSegmentedPicker({
            options: LINE_WIDTH_OPTIONS,
            value: styleState.lineWidth ?? 'auto',
            kind: 'width',
            ariaLabel: 'Line Width',
            onSelect: (val) => {
              if (val === 'auto') delete styleState.lineWidth;
              else styleState.lineWidth = Number(val);
              scheduleLivePreview(true);
            },
          })
        );
        linesBody.appendChild(row);
      }

      // Line Style (Solid / Dashed / Dotted / Long)
      if (nativeLineStyleField) {
        promotedKeys.add(nativeLineStyleField.key);
        linesBody.appendChild(buildSchemaFieldRow(nativeLineStyleField));
      } else if (caps.hasLines || (caps.hasPriceLines && !caps.hasZones)) {
        const { row, ctrlWrap } = makeSettingRow('Line Style', 'Solid, dashed or dotted', 'seg');
        ctrlWrap.appendChild(
          makeSegmentedPicker({
            options: LINE_STYLE_OPTIONS,
            value: styleState.lineStyle ?? 'auto',
            kind: 'dash',
            ariaLabel: 'Line Style',
            onSelect: (val) => {
              if (val === 'auto') delete styleState.lineStyle;
              else styleState.lineStyle = Number(val);
              scheduleLivePreview(true);
            },
          })
        );
        linesBody.appendChild(row);
      }

      // Plot Shape (Line / Step / Curve) for line indicators
      if (caps.hasLines) {
        const { row, ctrlWrap } = makeSettingRow('Line Type', 'Straight, step or curved', 'seg');
        ctrlWrap.appendChild(
          makeSegmentedPicker({
            options: getLineTypeOptions(),
            value: styleState.lineType ?? 'auto',
            kind: 'text',
            ariaLabel: 'Line Type',
            onSelect: (val) => {
              if (val === 'auto') delete styleState.lineType;
              else styleState.lineType = Number(val);
              scheduleLivePreview(true);
            },
          })
        );
        linesBody.appendChild(row);
      }

      // Zone Border Style
      if (caps.hasZones && (!nativeLineStyleField || caps.hasLines)) {
        const { row, ctrlWrap } = makeSettingRow('Zone Border', 'Outline around shaded boxes', 'seg');
        ctrlWrap.appendChild(
          makeSegmentedPicker({
            options: ZONE_BORDER_OPTIONS,
            value: styleState.zoneBorderStyle ?? 'auto',
            kind: 'dash',
            ariaLabel: 'Zone Border',
            onSelect: (val) => {
              if (val === 'auto') delete styleState.zoneBorderStyle;
              else styleState.zoneBorderStyle = val === 'none' ? 'none' : Number(val);
              scheduleLivePreview(true);
            },
          })
        );
        linesBody.appendChild(row);
      }

      // Zone / Fill Opacity Slider
      if (singleNativeOpacity) {
        promotedKeys.add(singleNativeOpacity.key);
        linesBody.appendChild(buildSchemaFieldRow(singleNativeOpacity));
      } else if (caps.hasZones || caps.hasFills) {
        const isAuto = styleState.zoneOpacity === undefined || styleState.zoneOpacity === null;
        const { row, ctrlWrap } = makeSettingRow('Fill Opacity', 'Zone & cloud shading strength', 'range');
        const { wrap: sliderWrap } = makeOpacitySlider({
          valuePct: isAuto ? 20 : Math.round(Number(styleState.zoneOpacity) * 100),
          minPct: 0,
          maxPct: 80,
          stepPct: 1,
          isAuto,
          allowAuto: true,
          onChange: (pct) => {
            if (pct === null) delete styleState.zoneOpacity;
            else styleState.zoneOpacity = Number((pct / 100).toFixed(3));
            scheduleLivePreview(false);
          },
        });
        ctrlWrap.appendChild(sliderWrap);
        linesBody.appendChild(row);
      }

      // Line Opacity Slider
      if (caps.hasLines) {
        const isAuto = styleState.lineOpacity === undefined || styleState.lineOpacity === null;
        const { row, ctrlWrap } = makeSettingRow('Line Opacity', 'Soften indicator lines', 'range');
        const { wrap: sliderWrap } = makeOpacitySlider({
          valuePct: isAuto ? 100 : Math.round(Number(styleState.lineOpacity) * 100),
          minPct: 20,
          maxPct: 100,
          stepPct: 5,
          isAuto,
          allowAuto: true,
          onChange: (pct) => {
            if (pct === null) delete styleState.lineOpacity;
            else styleState.lineOpacity = Number((pct / 100).toFixed(3));
            scheduleLivePreview(false);
          },
        });
        ctrlWrap.appendChild(sliderWrap);
        linesBody.appendChild(row);
      }

      styleContainer.appendChild(linesCard);
    }

    // 2B. Labels & Chart Cleanliness Card
    const cleanCard = document.createElement('div');
    cleanCard.className = 'tv-settings-section';
    const cleanTitle = document.createElement('div');
    cleanTitle.className = 'tv-settings-section-title';
    cleanTitle.textContent = 'Labels & Visibility';
    const cleanBody = document.createElement('div');
    cleanBody.className = 'tv-settings-section-inner';
    cleanCard.appendChild(cleanTitle);
    cleanCard.appendChild(cleanBody);

    if (nativeShowLabelsField) {
      promotedKeys.add(nativeShowLabelsField.key);
      cleanBody.appendChild(buildSchemaFieldRow(nativeShowLabelsField));
    } else if (caps.hasLabels && !caps.isOscillator) {
      const curShow = getEffectiveCleanFlag('showLabels', params, def, true);
      const { row, ctrlWrap } = makeSettingRow(
        'On-Chart Labels',
        'Zone captions, level titles & floating text',
        'toggle'
      );
      const { swBtn } = makeToggleSwitch(curShow, 'On-Chart Labels', (val) => {
        styleState.showLabels = val;
        scheduleLivePreview(true);
      });
      ctrlWrap.appendChild(swBtn);
      cleanBody.appendChild(row);
    }

    if (nativeShowMidField) {
      promotedKeys.add(nativeShowMidField.key);
      cleanBody.appendChild(buildSchemaFieldRow(nativeShowMidField));
    } else if (caps.hasZoneMid && !caps.schemaHasShowMid) {
      const curMid = getEffectiveCleanFlag('showZoneMid', params, def, true);
      const { row, ctrlWrap } = makeSettingRow(
        'Zone Midpoint (50%) Line',
        'Center line inside shaded zones',
        'toggle'
      );
      const { swBtn } = makeToggleSwitch(curMid, 'Zone Midpoint Line', (val) => {
        styleState.showZoneMid = val;
        scheduleLivePreview(true);
      });
      ctrlWrap.appendChild(swBtn);
      cleanBody.appendChild(row);
    }

    if (nativeShowPriceLinesField) {
      promotedKeys.add(nativeShowPriceLinesField.key);
      cleanBody.appendChild(buildSchemaFieldRow(nativeShowPriceLinesField));
    } else if (caps.hasPriceLines) {
      const curPl = getEffectiveCleanFlag('showPriceLines', params, def, true);
      const { row, ctrlWrap } = makeSettingRow(
        caps.isOscillator ? 'Reference Levels' : 'Full-Width Price Lines',
        caps.isOscillator ? 'Horizontal threshold lines' : 'Horizontal lines across full chart',
        'toggle'
      );
      const { swBtn } = makeToggleSwitch(curPl, 'Full-Width Price Lines', (val) => {
        styleState.showPriceLines = val;
        scheduleLivePreview(true);
      });
      ctrlWrap.appendChild(swBtn);
      cleanBody.appendChild(row);
    }

    if (caps.hasMarkers && !caps.schemaHasShowMarkers) {
      const curMk = styleState.showMarkers !== false;
      const { row, ctrlWrap } = makeSettingRow('Signals & Markers', 'Arrows and entry badges on bars', 'toggle');
      const { swBtn } = makeToggleSwitch(curMk, 'Signals & Markers', (val) => {
        styleState.showMarkers = val;
        scheduleLivePreview(true);
      });
      ctrlWrap.appendChild(swBtn);
      cleanBody.appendChild(row);
    }

    if (caps.hasLines || caps.hasPriceLines) {
      const defaultAxis = Boolean(caps.isOscillator);
      const curAxis =
        typeof styleState.showAxisLabels === 'boolean' ? styleState.showAxisLabels : defaultAxis;
      const { row, ctrlWrap } = makeSettingRow(
        'Price-Axis Values',
        'Show latest numeric tag on right scale',
        'toggle'
      );
      const { swBtn } = makeToggleSwitch(curAxis, 'Price-Axis Values', (val) => {
        if (val === defaultAxis) delete styleState.showAxisLabels;
        else styleState.showAxisLabels = val;
        scheduleLivePreview(true);
      });
      ctrlWrap.appendChild(swBtn);
      cleanBody.appendChild(row);
    }

    if (cleanBody.childElementCount > 0) {
      styleContainer.appendChild(cleanCard);
    }

    // 2C. Indicator-Specific Colors & Element Controls
    const remainingStyleFields = styleFields.filter((f) => !promotedKeys.has(f.key));
    renderGroupedFields(remainingStyleFields, styleContainer, 'Colors & Elements');

    panes['Style'].appendChild(styleContainer);

    // --- 3. Alerts Tab (Uniform Card Design, OFF by Default) ---
    const alertsPane = panes['Alerts'];
    const alertsWrap = document.createElement('div');
    alertsWrap.className = 'tv-settings-sections';

    const alertRuleCard = document.createElement('div');
    alertRuleCard.className = 'tv-settings-section';
    const alertRuleTitle = document.createElement('div');
    alertRuleTitle.className = 'tv-settings-section-title';
    alertRuleTitle.textContent = 'Indicator Alert Rule';
    const alertRuleBody = document.createElement('div');
    alertRuleBody.className = 'tv-settings-section-inner';

    const { row: enableRow, ctrlWrap: enableCtrl } = makeSettingRow(
      'Enable Signal Alerts',
      'Off by default — turn on to receive alerts',
      'toggle'
    );
    const alertToggleBtn = document.createElement('button');
    alertToggleBtn.type = 'button';
    alertToggleBtn.className = `toggle-switch${alertChk.checked ? ' on' : ''}`;
    alertToggleBtn.setAttribute('role', 'switch');
    alertToggleBtn.setAttribute('aria-label', `Enable alerts for ${def.name}`);
    alertToggleBtn.setAttribute('aria-checked', String(alertChk.checked));
    alertToggleBtn.innerHTML = '<span class="toggle-knob"></span>';
    alertChk.style.display = 'none';
    alertToggleBtn.addEventListener('click', () => {
      alertChk.checked = !alertChk.checked;
      alertToggleBtn.classList.toggle('on', alertChk.checked);
      alertToggleBtn.setAttribute('aria-checked', String(alertChk.checked));
      scheduleLivePreview(true);
    });
    enableCtrl.append(alertChk, alertToggleBtn);
    alertRuleBody.appendChild(enableRow);

    const { row: triggerRow, ctrlWrap: triggerCtrl } = makeSettingRow(
      'Trigger On',
      'Which signals send notifications',
      'select'
    );
    notifyOnSel.addEventListener('change', () => scheduleLivePreview(true));
    triggerCtrl.appendChild(notifyOnSel);
    alertRuleBody.appendChild(triggerRow);

    alertRuleCard.append(alertRuleTitle, alertRuleBody);
    alertsWrap.appendChild(alertRuleCard);

    const deviceCard = document.createElement('div');
    deviceCard.className = 'tv-settings-section';
    const deviceTitle = document.createElement('div');
    deviceTitle.className = 'tv-settings-section-title';
    deviceTitle.textContent = 'Device Push Notifications';
    const deviceBody = document.createElement('div');
    deviceBody.className = 'tv-alert-actions';

    const alertHeadSub = document.createElement('div');
    alertHeadSub.className = 'tv-setting-row-hint';
    alertHeadSub.textContent = 'Push notifications and sounds stay off until you enable them on this device.';
    deviceBody.appendChild(alertHeadSub);

    const permBtn = document.createElement('button');
    permBtn.type = 'button';
    permBtn.className = 'secondary-btn tv-alert-btn';

    const standaloneLink = document.createElement('a');
    standaloneLink.href = typeof window !== 'undefined' ? window.location.href : '/';
    standaloneLink.target = '_blank';
    standaloneLink.rel = 'noopener noreferrer';
    standaloneLink.className = 'primary-btn tv-alert-btn hidden';
    standaloneLink.textContent = 'Open Standalone App for Push';

    const refreshPermBtnLabel = async () => {
      const diag = await getPushDiagnostics();
      if (diag.perm === 'granted') {
        permBtn.textContent = diag.webPushActive
          ? 'Background Push Active'
          : 'Push Notifications Enabled';
        standaloneLink.classList.add('hidden');
      } else if (diag.perm === 'iframe_restricted') {
        permBtn.textContent = 'Preview Blocks Push — Open Standalone';
        standaloneLink.classList.remove('hidden');
      } else if (diag.perm === 'denied') {
        permBtn.textContent = 'Blocked in Browser — Tap to Re-check';
        standaloneLink.classList.add('hidden');
      } else if (diag.perm === 'unsupported') {
        permBtn.textContent = 'Browser Push Unsupported';
        standaloneLink.classList.add('hidden');
      } else {
        permBtn.textContent = 'Enable Mobile / Desktop Push';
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
    void unsubPerm;

    const testAlertBtn = document.createElement('button');
    testAlertBtn.type = 'button';
    testAlertBtn.className = 'secondary-btn tv-alert-btn';
    testAlertBtn.textContent = 'Send Test Alert & Chime';
    testAlertBtn.addEventListener('click', () => {
      sendTestPushNotification(def.name);
    });

    deviceBody.append(permBtn, standaloneLink, testAlertBtn);
    deviceCard.append(deviceTitle, deviceBody);
    alertsWrap.appendChild(deviceCard);

    alertsPane.appendChild(alertsWrap);

    syncConditionalFields();

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'secondary-btn';
    resetBtn.textContent = 'Defaults';
    resetBtn.addEventListener('click', async () => {
      if (indicatorPreviewTimer) {
        clearTimeout(indicatorPreviewTimer);
        indicatorPreviewTimer = null;
      }
      hasMutatedPreview = true;
      ensureRevertHook();
      await callbacks.onUpdateIndicatorParams?.(
        resolvedKey,
        { ...def.defaultParams, alerts: { enabled: false, notifyOn: 'all' } },
        { replace: true }
      );
      openIndicatorSettingsModal(resolvedKey, activeSettingTab, {
        revertSnapshot: initialSnapshot,
        revertVisible: initialVisible,
      });
    });

    const rightGroup = document.createElement('div');
    rightGroup.className = 'tv-settings-footer-right';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'secondary-btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => closeAllModals());

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'primary-btn';
    okBtn.textContent = 'Ok';
    okBtn.addEventListener('click', () => {
      if (indicatorPreviewTimer) {
        clearTimeout(indicatorPreviewTimer);
        indicatorPreviewTimer = null;
      }
      callbacks.onUpdateIndicatorParams?.(resolvedKey, buildPayload(), { replace: true });
      closeAllModals({ commitPreview: true });
    });

    rightGroup.appendChild(cancelBtn);
    rightGroup.appendChild(okBtn);
    indicatorSettingsFooterEl.appendChild(resetBtn);
    indicatorSettingsFooterEl.appendChild(rightGroup);
  }

  // =========================================================================
  // Unified 2-Pane Settings Studio Modal
  // =========================================================================
  function openSettingsModal(snapshot, preferredTab = null) {
    lastSettingsSnapshot = snapshot || { chartSettings: {} };
    if (settingsTitleEl) settingsTitleEl.textContent = 'Settings';
    openModal(modalSettings);
    const allSettings = lastSettingsSnapshot.chartSettings || {};

    const navSections = [
      { id: 'chart', label: 'Chart Settings', icon: ICONS.candles },
      { id: 'themes', label: 'Themes & Look', icon: ICONS.palette },
      { id: 'canvas', label: 'Candles & Canvas', icon: ICONS.sliders },
      { id: 'sessions', label: 'Sessions & Zones', icon: ICONS.clock },
      { id: 'alerts', label: 'Alerts & Push', icon: ICONS.bell },
    ];

    const chartConfigOptions = [
      { id: 'auto_zoom', label: 'Auto Chart (LOD)', icon: ICONS.autoChart },
      { id: 'renko', label: 'Renko', icon: ICONS.renko },
      { id: 'smoothed_chart', label: 'Smoothing Chart', icon: ICONS.smoothedChart },
      { id: 'point_and_figure', label: 'Point & Figure', icon: ICONS.pointAndFigure },
      { id: 'line_break', label: 'Line Break', icon: ICONS.lineBreak },
      { id: 'kagi', label: 'Kagi', icon: ICONS.kagiChart },
      { id: 'volume_candle', label: 'Volume Candle', icon: ICONS.volumeCandle },
      { id: 'volume_footprint', label: 'Footprint', icon: ICONS.volumeFootprint },
      { id: 'exochart', label: 'Exochart', icon: ICONS.exochart },
      { id: 'session_volume_profile', label: 'Session VP', icon: ICONS.sessionVolProfile },
      { id: 'tpo', label: 'TPO Profile', icon: ICONS.tpoProfile },
      { id: 'heatmap', label: 'Heatmap', icon: ICONS.heatmap },
      { id: 'dom_heatmap', label: 'DOM Heatmap', icon: ICONS.domHeatmap },
    ];

    const normalizedPref = preferredTab === 'auto_chart' ? 'auto_zoom' : preferredTab;
    const normalizedSnapChart =
      lastSettingsSnapshot.chartType === 'auto_chart' ? 'auto_zoom' : lastSettingsSnapshot.chartType;

    let activeSection = 'chart';
    if (normalizedPref === 'themes') {
      activeSection = 'themes';
    } else if (normalizedPref === 'canvas' || normalizedPref === 'appearance') {
      activeSection = 'canvas';
    } else if (normalizedPref === 'sessions') {
      activeSection = 'sessions';
    } else if (normalizedPref === 'alerts') {
      activeSection = 'alerts';
    } else if (chartConfigOptions.some((c) => c.id === normalizedPref)) {
      activeSection = 'chart';
    }

    let selectedChartType = chartConfigOptions.some((c) => c.id === normalizedPref)
      ? normalizedPref
      : chartConfigOptions.some((c) => c.id === normalizedSnapChart)
        ? normalizedSnapChart
        : 'auto_zoom';

    function renderSettingsTab(preserveScroll = false) {
      closeVisualPickerMenu();
      const prevMain = settingsBodyEl.querySelector('.settings-main');
      const savedScrollTop = preserveScroll && prevMain ? prevMain.scrollTop : 0;

      settingsBodyEl.innerHTML = '';

      const layout = document.createElement('div');
      layout.className = 'settings-studio-layout';

      const sidebar = document.createElement('nav');
      sidebar.className = 'settings-sidebar';
      sidebar.setAttribute('aria-label', 'Settings categories');

      for (const item of navSections) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `settings-nav-btn ${activeSection === item.id ? 'active' : ''}`;
        btn.dataset.settingsNav = item.id;

        const iconSpan = document.createElement('span');
        iconSpan.className = 'settings-nav-icon';
        iconSpan.innerHTML = item.icon;

        const textSpan = document.createElement('span');
        textSpan.textContent = item.label;

        btn.append(iconSpan, textSpan);
        btn.addEventListener('click', () => {
          activeSection = item.id;
          renderSettingsTab(false);
        });
        sidebar.appendChild(btn);
      }

      const mainEl = document.createElement('div');
      mainEl.className = 'settings-main';

      layout.append(sidebar, mainEl);
      settingsBodyEl.appendChild(layout);

      requestAnimationFrame(() => {
        sidebar.querySelector('.settings-nav-btn.active')?.scrollIntoView({
          inline: 'center',
          block: 'nearest',
        });
        if (preserveScroll && savedScrollTop > 0) {
          mainEl.scrollTop = savedScrollTop;
        }
      });

      if (activeSection === 'themes') {
        renderThemesLookSection(mainEl, () => renderSettingsTab(true));
        return;
      }

      if (activeSection === 'canvas') {
        renderCandlesCanvasSection(mainEl, () => renderSettingsTab(true));
        return;
      }

      if (activeSection === 'chart') {
        const selectorSec = makeStudioCard();
        const selectorStack = document.createElement('div');
        selectorStack.className = 'studio-clean-stack';

        const activeChartComparable =
          lastSettingsSnapshot.chartType === 'auto_chart'
            ? 'auto_zoom'
            : lastSettingsSnapshot.chartType;

        let chartStatusEl;
        if (selectedChartType === activeChartComparable) {
          chartStatusEl = document.createElement('span');
          chartStatusEl.className = 'studio-chart-switch-pill';
          chartStatusEl.textContent = 'Active';
        } else {
          chartStatusEl = document.createElement('button');
          chartStatusEl.type = 'button';
          chartStatusEl.className = 'secondary-btn studio-action-btn';
          chartStatusEl.textContent = 'Use on Chart';
          chartStatusEl.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const targetChart = selectedChartType === 'auto_zoom' ? 'auto_chart' : selectedChartType;
            callbacks.onChangeChartType?.(targetChart);
            lastSettingsSnapshot = { ...lastSettingsSnapshot, chartType: targetChart };
            renderSettingsTab(false);
          });
        }

        selectorStack.appendChild(
          createVisualPickerRow({
            iconSvg: ICONS.candles,
            labelText: 'Configure Chart',
            options: chartConfigOptions.map((c) => ({ value: c.id, label: c.label, icon: c.icon })),
            activeValue: selectedChartType,
            renderPreview: (opt) => buildSvgIconPreview(opt.icon || ICONS.candles),
            extraEl: chartStatusEl,
            menuWidth: 320,
            onSelect: (val) => {
              selectedChartType = val;
              renderSettingsTab(false);
            },
          })
        );
        selectorSec.appendChild(selectorStack);
        mainEl.appendChild(selectorSec);
      }

      const activeTab = activeSection === 'chart' ? selectedChartType : activeSection;
      const snap = lastSettingsSnapshot || { chartSettings: {} };

      if (activeTab === 'sessions') {
        const cfg = { ...DEFAULT_SESSION_SETTINGS, ...(allSettings.sessions || {}) };
        const marketInfo = classifyAssetMarket(snap.activeMeta || {});
        const extStats = snap.extendedHoursStats || { preCount: 0, postCount: 0, isIntraday: true };
        const symLbl = snap.activeMeta?.symbol || 'Chart';

        mainEl.appendChild(
          makeStudioHeader('Sessions & Zones', `${symLbl} (${marketInfo.label}) · Applies to all charts`)
        );

        const sepSec = makeStudioCard('Separator & Extended Hours');
        const sepStack = document.createElement('div');
        sepStack.className = 'studio-clean-stack';

        const lineStyleRow = createVisualPickerRow({
          iconSvg: ICONS.sliders,
          labelText: 'Separator Line Style',
          options: [
            { value: 'dashed', label: 'Dashed' },
            { value: 'dotted', label: 'Dotted' },
            { value: 'solid', label: 'Solid' },
          ],
          activeValue: cfg.breakLineStyle || 'dashed',
          renderPreview: (opt) => buildLineStyleMiniPreview(opt.value),
          columns: 1,
          menuWidth: 210,
          onSelect: () => {},
        });
        const lineOpacityInp = buildCleanNumberInput(
          Math.round((cfg.breakLineOpacity ?? 0.28) * 100),
          { min: 6, max: 85, step: 2 }
        );
        sepStack.append(
          lineStyleRow,
          createCleanControlRow(ICONS.eye, 'Line Opacity', lineOpacityInp, '%')
        );
        sepSec.appendChild(sepStack);

        const sepToggles = document.createElement('div');
        sepToggles.className = 'studio-toggles-grid';
        const chkBreaks = createCompactIconToggleRow(
          ICONS.clock,
          'Session Separator',
          cfg.showSessionBreaks !== false
        );
        const chkLabels = createCompactIconToggleRow(
          ICONS.drawText,
          'Zone Labels',
          cfg.showSessionLabels !== false
        );
        const chkPreMarket = createCompactIconToggleRow(
          ICONS.sun,
          `Pre-Market${extStats.preCount > 0 ? ` (${extStats.preCount})` : ''}`,
          Boolean(cfg.showPreMarket)
        );
        const chkAfterMarket = createCompactIconToggleRow(
          ICONS.moon,
          `After-Market${extStats.postCount > 0 ? ` (${extStats.postCount})` : ''}`,
          Boolean(cfg.showAfterMarket)
        );
        sepToggles.append(chkBreaks, chkLabels, chkPreMarket, chkAfterMarket);
        sepSec.appendChild(sepToggles);

        if (extStats.isIntraday && extStats.preCount === 0 && extStats.postCount === 0) {
          const ethRow = document.createElement('div');
          ethRow.className = 'studio-row-clean';
          const ethLeft = document.createElement('span');
          ethLeft.className = 'studio-muted-note';
          ethLeft.textContent = `${symLbl} has no Pre/After candles`;
          const loadUsBtn = document.createElement('button');
          loadUsBtn.type = 'button';
          loadUsBtn.className = 'secondary-btn studio-action-btn';
          loadUsBtn.textContent = 'Switch to AAPL';
          loadUsBtn.addEventListener('click', () => {
            callbacks.onSelectSymbol?.('AAPL');
            closeAllModals();
          });
          ethRow.append(ethLeft, loadUsBtn);
          sepSec.appendChild(ethRow);
        }
        mainEl.appendChild(sepSec);

        const zoneSec = makeStudioCard(`Global Market Zones (${GLOBAL_SESSION_DEFS.length})`);
        const zoneGrid = document.createElement('div');
        zoneGrid.className = 'studio-toggles-grid';
        const zoneTiles = {};
        for (const def of GLOBAL_SESSION_DEFS) {
          const tile = createSessionZoneTile(def, cfg[def.settingKey]);
          zoneTiles[def.settingKey] = tile;
          zoneGrid.appendChild(tile);
        }
        zoneSec.appendChild(zoneGrid);

        const zoneStack = document.createElement('div');
        zoneStack.className = 'studio-clean-stack';
        const zoneOpacityInp = buildCleanNumberInput(
          Math.round((cfg.zoneOpacity ?? 0.12) * 100),
          { min: 4, max: 40, step: 1 }
        );
        zoneStack.appendChild(
          createCleanControlRow(ICONS.palette, 'Zone Fill Opacity', zoneOpacityInp, '%')
        );
        zoneSec.appendChild(zoneStack);
        mainEl.appendChild(zoneSec);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('sessions', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              const nextSessions = {
                showSessionBreaks: chkBreaks.getChecked(),
                breakLineStyle: lineStyleRow.getValue(),
                breakLineOpacity: Math.max(0.06, Math.min(0.85, (Number(lineOpacityInp.value) || 34) / 100)),
                showPreMarket: chkPreMarket.getChecked(),
                showAfterMarket: chkAfterMarket.getChecked(),
                showSessionLabels: chkLabels.getChecked(),
                zoneOpacity: Math.max(0.04, Math.min(0.4, (Number(zoneOpacityInp.value) || 12) / 100)),
              };
              for (const def of GLOBAL_SESSION_DEFS) {
                nextSessions[def.settingKey] = Boolean(zoneTiles[def.settingKey]?.getChecked());
              }
              callbacks.onUpdateChartSettings?.('sessions', nextSessions);
              closeAllModals();
            },
          })
        );
      } else if (activeTab === 'alerts') {
        mainEl.appendChild(
          makeStudioHeader('Alerts & Push', '24/7 indicator signals & device lock-screen alerts')
        );

        const deviceSec = makeStudioCard('Device Push & Audio');
        const deviceStack = document.createElement('div');
        deviceStack.className = 'studio-clean-stack';

        const statusChip = document.createElement('div');
        statusChip.className = 'studio-status-chip';
        statusChip.textContent = 'Checking push status...';

        const actionRow = document.createElement('div');
        actionRow.className = 'studio-row-clean';

        const permBtn = document.createElement('button');
        permBtn.type = 'button';
        permBtn.className = 'primary-btn studio-action-btn';

        const standaloneBtn = document.createElement('a');
        standaloneBtn.href = typeof window !== 'undefined' ? window.location.href : '/';
        standaloneBtn.target = '_blank';
        standaloneBtn.rel = 'noopener noreferrer';
        standaloneBtn.className = 'primary-btn studio-action-btn hidden';
        standaloneBtn.textContent = 'Open Standalone App';

        const testBtn = document.createElement('button');
        testBtn.type = 'button';
        testBtn.className = 'secondary-btn studio-action-btn';
        testBtn.textContent = 'Test Alert';
        testBtn.addEventListener('click', () => {
          sendTestPushNotification(snap.activeMeta?.symbol || 'Devansh');
        });

        const syncPermBtn = async () => {
          const diag = await getPushDiagnostics();
          if (diag.perm === 'granted') {
            permBtn.classList.remove('hidden');
            standaloneBtn.classList.add('hidden');
            permBtn.textContent = diag.webPushActive ? 'Push Active' : 'Sync Push';
            statusChip.textContent = 'Background push active for closed-app notifications';
          } else if (diag.perm === 'iframe_restricted') {
            permBtn.classList.add('hidden');
            standaloneBtn.classList.remove('hidden');
            statusChip.textContent = 'Preview iframe blocks push — open standalone tab';
          } else if (diag.perm === 'denied') {
            permBtn.classList.remove('hidden');
            standaloneBtn.classList.add('hidden');
            permBtn.textContent = 'Re-check Permission';
            statusChip.textContent = 'Allow site notifications in browser lock menu';
          } else if (diag.perm === 'unsupported') {
            permBtn.classList.remove('hidden');
            standaloneBtn.classList.add('hidden');
            permBtn.textContent = 'Push Unsupported';
            statusChip.textContent = 'In-app banners & audio chime active while open';
          } else {
            permBtn.classList.remove('hidden');
            standaloneBtn.classList.add('hidden');
            permBtn.textContent = 'Enable Push';
            statusChip.textContent = 'Enable background push for closed-app alerts';
          }
        };
        syncPermBtn();
        subscribePermissionChanges(() => syncPermBtn());
        permBtn.addEventListener('click', async () => {
          await requestNotificationPermission();
          await syncPermBtn();
        });

        const btnGroup = document.createElement('div');
        btnGroup.className = 'studio-row-right';
        btnGroup.append(permBtn, standaloneBtn, testBtn);
        actionRow.append(statusChip, btnGroup);
        deviceStack.appendChild(actionRow);
        deviceSec.appendChild(deviceStack);

        const prefs = getNotificationPrefs();
        const alertToggles = document.createElement('div');
        alertToggles.className = 'studio-toggles-grid';
        alertToggles.append(
          createCompactIconToggleRow(
            ICONS.bell,
            'Signal Alerts',
            prefs.globalEnabled === true,
            (v) => saveNotificationPrefs({ globalEnabled: v })
          ),
          createCompactIconToggleRow(
            ICONS.play,
            'Audio Chime',
            prefs.soundEnabled === true,
            (v) => saveNotificationPrefs({ soundEnabled: v })
          )
        );
        deviceSec.appendChild(alertToggles);
        mainEl.appendChild(deviceSec);

        const activeList = callbacks.getActiveIndicators?.() || [];
        const indSec = makeStudioCard(`Indicator Alert Rules (${activeList.length})`);
        if (activeList.length === 0) {
          const emptyRow = document.createElement('div');
          emptyRow.className = 'studio-row-clean';
          const note = document.createElement('span');
          note.className = 'studio-muted-note';
          note.textContent = 'No active indicators yet';
          const addIndBtn = document.createElement('button');
          addIndBtn.type = 'button';
          addIndBtn.className = 'secondary-btn studio-action-btn';
          addIndBtn.textContent = '+ Indicators';
          addIndBtn.addEventListener('click', () => {
            closeAllModals();
            openIndicatorsModal(callbacks.getActiveIndicators?.() || []);
          });
          emptyRow.append(note, addIndBtn);
          indSec.appendChild(emptyRow);
        } else {
          const rulesStack = document.createElement('div');
          rulesStack.className = 'studio-clean-stack';
          for (const inst of activeList) {
            const def = getIndicatorDefinition(inst.id);
            if (!def) continue;
            const resolvedKey = inst.instanceId || inst.id;
            const alertCfg = inst.params?.alerts || { enabled: false, notifyOn: 'all' };

            const ruleRow = document.createElement('div');
            ruleRow.className = 'studio-alert-row';

            const left = document.createElement('div');
            left.className = 'studio-row-left';
            const sw = document.createElement('button');
            sw.type = 'button';
            let isOn = alertCfg.enabled === true;
            sw.className = `toggle-switch ${isOn ? 'on' : ''}`;
            sw.setAttribute('aria-pressed', String(isOn));
            sw.innerHTML = '<span class="toggle-knob"></span>';

            const nameEl = document.createElement('span');
            nameEl.className = 'studio-row-title';
            nameEl.textContent = def.name;
            left.append(sw, nameEl);

            let notifyVal = alertCfg.notifyOn || 'all';
            const right = document.createElement('div');
            right.className = 'studio-alert-controls';

            const seg = document.createElement('div');
            seg.className = 'segmented-control';
            const segBtns = [];
            for (const opt of [
              { value: 'all', label: 'All' },
              { value: 'entries', label: 'Entry' },
              { value: 'exits', label: 'Exit' },
            ]) {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = `segmented-btn ${notifyVal === opt.value ? 'active' : ''}`;
              b.textContent = opt.label;
              b.addEventListener('click', () => {
                notifyVal = opt.value;
                for (const item of segBtns) {
                  item.b.classList.toggle('active', item.v === notifyVal);
                }
                callbacks.onUpdateIndicatorParams?.(resolvedKey, {
                  alerts: { enabled: isOn, notifyOn: notifyVal },
                });
              });
              segBtns.push({ b, v: opt.value });
              seg.appendChild(b);
            }

            sw.addEventListener('click', () => {
              isOn = !isOn;
              sw.classList.toggle('on', isOn);
              sw.setAttribute('aria-pressed', String(isOn));
              callbacks.onUpdateIndicatorParams?.(resolvedKey, {
                alerts: { enabled: isOn, notifyOn: notifyVal },
              });
            });

            const gearBtn = document.createElement('button');
            gearBtn.type = 'button';
            gearBtn.className = 'studio-mini-gear-btn';
            gearBtn.title = `${def.name} Settings`;
            gearBtn.innerHTML = ICONS.settings;
            gearBtn.addEventListener('click', () => {
              closeAllModals();
              openIndicatorSettingsModal(resolvedKey);
            });

            right.append(seg, gearBtn);
            ruleRow.append(left, right);
            rulesStack.appendChild(ruleRow);
          }
          indSec.appendChild(rulesStack);
        }
        mainEl.appendChild(indSec);
        mainEl.appendChild(makeStudioFooter({ doneOnly: true }));
      } else if (activeTab === 'renko') {
        const renkoCfg = snap.renko || {};
        const pctLabel = renkoCfg.pctValue ?? 0.25;
        let subText = `Brick: ${formatPrice(snap.currentBoxSize)}`;
        if (renkoCfg.boxMode === 'auto_vol') {
          subText = `Brick: ${formatPrice(snap.currentBoxSize)} · Auto ${renkoCfg.autoPreset || 'intraday'} (${renkoCfg.autoBricksPerDay ?? 14} B/day)`;
        } else if (renkoCfg.boxMode === 'dr_devendra') {
          subText = `Brick: ${formatPrice(snap.currentBoxSize)} · Dr. Devendra ÷${renkoCfg.devendraDivisor ?? 12}`;
        } else if (renkoCfg.boxMode === 'pct_ltp') {
          subText = `Brick: ${formatPrice(snap.currentBoxSize)} · ${pctLabel}% LTP`;
        } else if (renkoCfg.boxMode === 'pct_compounding') {
          subText = `${pctLabel}% Compounding (~${formatPrice(snap.currentBoxSize)})`;
        } else if (renkoCfg.boxMode === 'atr') {
          subText = `Brick: ${formatPrice(snap.currentBoxSize)} · ATR(${renkoCfg.atrLength ?? 5})`;
        }
        mainEl.appendChild(makeStudioHeader('Renko Bricks', subText));

        const sec1 = makeStudioCard('Brick Size Calculation');
        const stack1 = document.createElement('div');
        stack1.className = 'studio-clean-stack';

        const bricksPerDayInput = buildCleanNumberInput(renkoCfg.autoBricksPerDay ?? 14, { min: 2, max: 120, step: 1 });
        const atrInput = buildCleanNumberInput(renkoCfg.atrLength ?? 5, { min: 1, max: 100, step: 1 });
        const fixedInput = buildCleanNumberInput(renkoCfg.fixedBoxSize || snap.currentAtrValue || 50, { min: 0.01, step: 'any' });
        const pctInput = buildCleanNumberInput(renkoCfg.pctValue ?? 0.25, { min: 0.02, max: 50, step: 0.05 });
        const devendraInput = buildCleanNumberInput(renkoCfg.devendraDivisor ?? 12, { min: 1, max: 200, step: 'any' });
        const renkoMaLenInput = buildCleanNumberInput(renkoCfg.sourceMaLength ?? 5, { min: 1, max: 200, step: 1 });

        let autoPresetRow;
        let bricksPerDayRow;
        let devendraRow;
        let atrRow;
        let fixedRow;
        let pctRow;
        let renkoMaLenRow;

        const modeRow = createVisualPickerRow({
          iconSvg: ICONS.renko,
          labelText: 'Box Size Method',
          options: [
            { value: 'auto_vol', label: 'Auto Volatility', code: 'AUTO' },
            { value: 'dr_devendra', label: 'Dr. Devendra (6H ATR)', code: 'DEV' },
            { value: 'atr', label: 'Chart ATR', code: 'ATR' },
            { value: 'fixed', label: 'Fixed Size', code: 'FIX' },
            { value: 'pct_ltp', label: '% of LTP', code: '%LTP' },
            { value: 'pct_compounding', label: '% Compounding', code: '%CMP' },
          ],
          activeValue: renkoCfg.boxMode || 'dr_devendra',
          renderPreview: (opt) => buildPresetBadgePreview(opt.code),
          menuWidth: 310,
          onSelect: () => syncVisibility(),
        });

        autoPresetRow = createVisualPickerRow({
          iconSvg: ICONS.sliders,
          labelText: 'Auto Style Preset',
          options: [
            { value: 'scalp', label: 'Scalp (24 B/day)', code: '24' },
            { value: 'intraday', label: 'Intraday (14 B/day)', code: '14' },
            { value: 'swing', label: 'Swing (6 B/day)', code: '6' },
            { value: 'custom', label: 'Custom', code: 'CUS' },
          ],
          activeValue: renkoCfg.autoPreset || 'intraday',
          renderPreview: (opt) => buildPresetBadgePreview(opt.code),
          menuWidth: 270,
          onSelect: (val) => {
            const presetVal = RENKO_AUTO_PRESETS[val];
            if (presetVal) bricksPerDayInput.value = String(presetVal);
          },
        });

        bricksPerDayInput.addEventListener('input', () => {
          const n = Number(bricksPerDayInput.value);
          const matched = Object.entries(RENKO_AUTO_PRESETS).find(([, v]) => v === n);
          autoPresetRow.setValue(matched ? matched[0] : 'custom');
        });

        bricksPerDayRow = createCleanControlRow(ICONS.candles, 'Target Bricks / Day', bricksPerDayInput, 'B/d');
        devendraRow = createCleanControlRow(ICONS.sliders, '6H 5D ATR Divisor', devendraInput, '÷');
        atrRow = createCleanControlRow(ICONS.indicators, 'ATR Length', atrInput);
        fixedRow = createCleanControlRow(ICONS.drawMeasure, 'Fixed Brick Value', fixedInput);
        pctRow = createCleanControlRow(ICONS.indicators, 'Percentage Step', pctInput, '%');

        stack1.append(modeRow, autoPresetRow, bricksPerDayRow, devendraRow, atrRow, fixedRow, pctRow);
        sec1.appendChild(stack1);
        mainEl.appendChild(sec1);

        const sec2 = makeStudioCard('Price Source Smoothing');
        const stack2 = document.createElement('div');
        stack2.className = 'studio-clean-stack';

        const renkoMaTypeRow = createVisualPickerRow({
          iconSvg: ICONS.smoothedChart,
          labelText: 'Source MA Type',
          options: [
            { value: 'None', label: 'None (Raw)', code: 'RAW' },
            ...MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v, code: formatMaShortCode(v) })),
          ],
          activeValue: renkoCfg.sourceMaType || 'None',
          renderPreview: (opt) => buildPresetBadgePreview(opt.code),
          menuWidth: 360,
          maxMenuHeight: 340,
          searchable: true,
          onSelect: () => syncVisibility(),
        });
        renkoMaLenRow = createCleanControlRow(ICONS.sliders, 'Smoothing Length', renkoMaLenInput);

        const syncVisibility = () => {
          const mode = modeRow.getValue();
          autoPresetRow.classList.toggle('hidden', mode !== 'auto_vol');
          bricksPerDayRow.classList.toggle('hidden', mode !== 'auto_vol');
          devendraRow.classList.toggle('hidden', mode !== 'dr_devendra');
          atrRow.classList.toggle('hidden', mode !== 'atr');
          fixedRow.classList.toggle('hidden', mode !== 'fixed');
          pctRow.classList.toggle('hidden', mode !== 'pct_ltp' && mode !== 'pct_compounding');
          const smMa = renkoMaTypeRow.getValue();
          renkoMaLenRow.classList.toggle('hidden', smMa === 'None' || smMa === 'Heikin Ashi');
        };
        syncVisibility();

        stack2.append(renkoMaTypeRow, renkoMaLenRow);
        sec2.appendChild(stack2);
        mainEl.appendChild(sec2);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateRenkoSettings({
                boxMode: 'dr_devendra',
                atrLength: 5,
                fixedBoxSize: snap.currentAtrValue || 50,
                pctValue: 0.25,
                autoPreset: 'intraday',
                autoBricksPerDay: 14,
                devendraDivisor: 12,
                sourceMaType: 'None',
                sourceMaLength: 5,
              });
              closeAllModals();
            },
            onApply: () => {
              const validModes = new Set(['atr', 'auto_vol', 'dr_devendra', 'fixed', 'pct_ltp', 'pct_compounding']);
              const selectedMode = validModes.has(modeRow.getValue()) ? modeRow.getValue() : 'dr_devendra';
              const rawPct = Number(pctInput.value);
              const rawBpd = Number(bricksPerDayInput.value);
              const rawDiv = Number(devendraInput.value);
              callbacks.onUpdateRenkoSettings({
                boxMode: selectedMode,
                autoPreset: autoPresetRow.getValue() || 'intraday',
                autoBricksPerDay: Number.isFinite(rawBpd) ? Math.max(2, Math.min(120, Math.round(rawBpd))) : 14,
                devendraDivisor: Number.isFinite(rawDiv) && rawDiv >= 1 ? Math.min(200, rawDiv) : 12,
                atrLength: Math.max(1, Math.min(100, Number(atrInput.value) || 5)),
                fixedBoxSize: Math.max(0.01, Number(fixedInput.value) || snap.currentAtrValue || 50),
                pctValue: Number.isFinite(rawPct) ? Math.max(0.02, Math.min(50, rawPct)) : 0.25,
                sourceMaType: renkoMaTypeRow.getValue() || 'None',
                sourceMaLength: Math.max(1, Math.min(200, Math.round(Number(renkoMaLenInput.value) || 5))),
              });
              closeAllModals();
            },
          })
        );
      } else if (activeTab === 'smoothed_chart') {
        const cfg = allSettings.smoothed_chart || { length: 10, maType: 'EMA' };
        const formatSmoothSubtitle = (ma, len) => {
          if (ma === 'None') return 'Raw OHLC candles';
          if (ma === 'Heikin Ashi') return 'OHLC transformed via Heikin Ashi';
          return `OHLC smoothed via ${ma || 'EMA'} (${len})`;
        };
        const headerEl = makeStudioHeader(
          'Smoothing Chart',
          formatSmoothSubtitle(cfg.maType || 'EMA', cfg.length ?? 10)
        );
        mainEl.appendChild(headerEl);
        const headerSubEl = headerEl.querySelector('.settings-pane-subtitle');

        const sec = makeStudioCard('OHLC Smoothing');
        const stack = document.createElement('div');
        stack.className = 'studio-clean-stack';

        const lenInp = buildCleanNumberInput(cfg.length ?? 10, { min: 1, max: 200, step: 1 });
        const lenRow = createCleanControlRow(ICONS.sliders, 'Smoothing Length', lenInp);
        let liveTimer = null;
        const getDraft = () => ({
          length: Math.max(1, Math.min(200, Math.round(Number(lenInp.value) || 10))),
          maType: maRow.getValue() || 'EMA',
        });
        const applyLive = () => {
          const draft = getDraft();
          callbacks.onUpdateChartSettings?.('smoothed_chart', draft);
        };
        const maRow = createVisualPickerRow({
          iconSvg: ICONS.smoothedChart,
          labelText: 'MA Type',
          options: [
            { value: 'None', label: 'None (Raw)', code: 'RAW' },
            ...MA_TYPE_OPTIONS.map((v) => ({ value: v, label: v, code: formatMaShortCode(v) })),
          ],
          activeValue: cfg.maType || 'EMA',
          renderPreview: (opt) => buildPresetBadgePreview(opt.code),
          menuWidth: 360,
          maxMenuHeight: 340,
          searchable: true,
          onSelect: () => {
            syncSmoothedVis();
            applyLive();
          },
        });
        const syncSmoothedVis = () => {
          const draft = getDraft();
          lenRow.classList.toggle('hidden', draft.maType === 'None' || draft.maType === 'Heikin Ashi');
          if (headerSubEl) {
            headerSubEl.textContent = formatSmoothSubtitle(draft.maType, draft.length);
          }
        };
        lenInp.addEventListener('input', () => {
          syncSmoothedVis();
          clearTimeout(liveTimer);
          liveTimer = setTimeout(applyLive, 120);
        });
        lenInp.addEventListener('change', () => {
          clearTimeout(liveTimer);
          syncSmoothedVis();
          applyLive();
        });
        syncSmoothedVis();

        stack.append(maRow, lenRow);
        sec.appendChild(stack);
        mainEl.appendChild(sec);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              clearTimeout(liveTimer);
              callbacks.onUpdateChartSettings?.('smoothed_chart', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              clearTimeout(liveTimer);
              callbacks.onUpdateChartSettings?.('smoothed_chart', getDraft());
              closeAllModals();
            },
          })
        );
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
        const sub =
          snap.chartType === 'point_and_figure' && snap.currentBoxSize > 0
            ? `Active Box: ${formatPrice(snap.currentBoxSize)} · ${cfg.reversalBoxes ?? 3}-Box Reversal`
            : 'Configure X/O column box size & reversal rule';
        mainEl.appendChild(makeStudioHeader('Point & Figure (X/O)', sub));

        const sec = makeStudioCard('Box Sizing & Reversal');
        const stack = document.createElement('div');
        stack.className = 'studio-clean-stack';

        const revInp = buildCleanNumberInput(cfg.reversalBoxes ?? 3, { min: 1, max: 10, step: 1 });
        const atrInp = buildCleanNumberInput(cfg.atrLength ?? 5, { min: 1, max: 100, step: 1 });
        const fixedInp = buildCleanNumberInput(cfg.fixedBoxSize ?? 50, { min: 0.01, step: 'any' });
        const pctInp = buildCleanNumberInput(cfg.pctValue ?? 0.25, { min: 0.02, max: 50, step: 0.05 });
        const bpdInp = buildCleanNumberInput(cfg.autoBricksPerDay ?? 14, { min: 2, max: 120, step: 1 });
        const divInp = buildCleanNumberInput(cfg.devendraDivisor ?? 12, { min: 1, max: 200, step: 'any' });

        const fRev = createCleanControlRow(ICONS.pointAndFigure, 'Reversal Amount', revInp, 'Box');
        const fAtr = createCleanControlRow(ICONS.indicators, 'ATR Length', atrInp);
        const fFixed = createCleanControlRow(ICONS.drawMeasure, 'Fixed Box Size', fixedInp);
        const fPct = createCleanControlRow(ICONS.indicators, 'Percentage Step', pctInp, '%');
        const fBpd = createCleanControlRow(ICONS.candles, 'Target Boxes / Day', bpdInp, 'B/d');
        const fDiv = createCleanControlRow(ICONS.sliders, '6H 5D ATR Divisor', divInp, '÷');

        const modeRow = createVisualPickerRow({
          iconSvg: ICONS.pointAndFigure,
          labelText: 'Box Assignment',
          options: [
            { value: 'atr', label: 'Chart ATR', code: 'ATR' },
            { value: 'auto_vol', label: 'Auto Volatility', code: 'AUTO' },
            { value: 'dr_devendra', label: 'Dr. Devendra', code: 'DEV' },
            { value: 'fixed', label: 'Fixed Size', code: 'FIX' },
            { value: 'pct_ltp', label: '% of LTP', code: '%LTP' },
          ],
          activeValue: cfg.boxMode || 'atr',
          renderPreview: (opt) => buildPresetBadgePreview(opt.code),
          menuWidth: 280,
          onSelect: () => syncPnf(),
        });

        const syncPnf = () => {
          const m = modeRow.getValue();
          fAtr.classList.toggle('hidden', m !== 'atr');
          fFixed.classList.toggle('hidden', m !== 'fixed');
          fPct.classList.toggle('hidden', m !== 'pct_ltp');
          fBpd.classList.toggle('hidden', m !== 'auto_vol');
          fDiv.classList.toggle('hidden', m !== 'dr_devendra');
        };
        syncPnf();

        stack.append(modeRow, fRev, fAtr, fFixed, fPct, fBpd, fDiv);
        sec.appendChild(stack);
        mainEl.appendChild(sec);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('point_and_figure', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('point_and_figure', {
                boxMode: modeRow.getValue(),
                reversalBoxes: Math.max(1, Math.min(10, Math.round(Number(revInp.value) || 3))),
                atrLength: Math.max(1, Math.min(100, Math.round(Number(atrInp.value) || 5))),
                fixedBoxSize: Math.max(0.01, Number(fixedInp.value) || 50),
                pctValue: Math.max(0.02, Math.min(50, Number(pctInp.value) || 0.25)),
                autoBricksPerDay: Math.max(2, Math.min(120, Math.round(Number(bpdInp.value) || 14))),
                devendraDivisor: Math.max(1, Math.min(200, Number(divInp.value) || 12)),
              });
              closeAllModals();
            },
          })
        );
      } else if (activeTab === 'line_break') {
        const cfg = allSettings.line_break || { lineCount: 3, source: 'close' };
        mainEl.appendChild(makeStudioHeader('Line Break', 'Prior lines required for trend reversal'));

        const sec = makeStudioCard('Line Break Rules');
        const stack = document.createElement('div');
        stack.className = 'studio-clean-stack';

        const linesInp = buildCleanNumberInput(cfg.lineCount ?? 3, { min: 1, max: 10, step: 1 });
        const srcSeg = createCleanSegmentedRow(
          ICONS.candles,
          'Price Source',
          [
            { value: 'close', label: 'Close' },
            { value: 'hl', label: 'High/Low' },
          ],
          cfg.source || 'close'
        );
        stack.append(createCleanControlRow(ICONS.lineBreak, 'Number of Lines', linesInp), srcSeg);
        sec.appendChild(stack);
        mainEl.appendChild(sec);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('line_break', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('line_break', {
                lineCount: Math.max(1, Math.min(10, Math.round(Number(linesInp.value) || 3))),
                source: srcSeg.getValue() === 'hl' ? 'hl' : 'close',
              });
              closeAllModals();
            },
          })
        );
      } else if (activeTab === 'kagi') {
        const cfg = allSettings.kagi || { reversalMode: 'atr', atrLength: 14, pctValue: 1.0, fixedAmount: 50 };
        mainEl.appendChild(makeStudioHeader('Kagi Chart', 'Yang (thick) & Yin (thin) reversal threshold'));

        const sec = makeStudioCard('Reversal Configuration');
        const stack = document.createElement('div');
        stack.className = 'studio-clean-stack';

        const atrInp = buildCleanNumberInput(cfg.atrLength ?? 14, { min: 2, max: 100, step: 1 });
        const pctInp = buildCleanNumberInput(cfg.pctValue ?? 1.0, { min: 0.05, max: 25, step: 0.05 });
        const fixedInp = buildCleanNumberInput(cfg.fixedAmount ?? 50, { min: 0.01, step: 'any' });

        const fAtr = createCleanControlRow(ICONS.indicators, 'ATR Length', atrInp);
        const fPct = createCleanControlRow(ICONS.indicators, 'Reversal Percentage', pctInp, '%');
        const fFixed = createCleanControlRow(ICONS.drawMeasure, 'Fixed Reversal Points', fixedInp, 'pts');

        const modeSeg = createCleanSegmentedRow(
          ICONS.kagiChart,
          'Reversal Method',
          [
            { value: 'atr', label: 'ATR' },
            { value: 'pct', label: '%' },
            { value: 'fixed', label: 'Fixed' },
          ],
          cfg.reversalMode || 'atr',
          () => syncKagi()
        );

        const syncKagi = () => {
          const m = modeSeg.getValue();
          fAtr.classList.toggle('hidden', m !== 'atr');
          fPct.classList.toggle('hidden', m !== 'pct');
          fFixed.classList.toggle('hidden', m !== 'fixed');
        };
        syncKagi();

        stack.append(modeSeg, fAtr, fPct, fFixed);
        sec.appendChild(stack);
        mainEl.appendChild(sec);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('kagi', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('kagi', {
                reversalMode: modeSeg.getValue(),
                atrLength: Math.max(2, Math.min(100, Math.round(Number(atrInp.value) || 14))),
                pctValue: Math.max(0.05, Math.min(25, Number(pctInp.value) || 1.0)),
                fixedAmount: Math.max(0.01, Number(fixedInp.value) || 50),
              });
              closeAllModals();
            },
          })
        );
      } else if (activeTab === 'volume_candle') {
        const cfg = allSettings.volume_candle || { lookback: 50, scaleMode: 'relative', minWidthRatio: 0.28, maxWidthRatio: 1.9 };
        mainEl.appendChild(makeStudioHeader('Volume Candle', 'Candle width scales dynamically by volume'));

        const sec = makeStudioCard('Width Scaling');
        const stack = document.createElement('div');
        stack.className = 'studio-clean-stack';

        const lbInp = buildCleanNumberInput(cfg.lookback ?? 50, { min: 5, max: 200, step: 1 });
        const minWInp = buildCleanNumberInput(cfg.minWidthRatio ?? 0.28, { min: 0.15, max: 1.0, step: 0.05 });
        const maxWInp = buildCleanNumberInput(cfg.maxWidthRatio ?? 1.9, { min: 1.1, max: 2.6, step: 0.1 });
        const modeSeg = createCleanSegmentedRow(
          ICONS.volumeCandle,
          'Width Scaling',
          [
            { value: 'relative', label: 'Linear' },
            { value: 'log', label: 'Log' },
          ],
          cfg.scaleMode || 'relative'
        );

        stack.append(
          modeSeg,
          createCleanControlRow(ICONS.clock, 'Volume Lookback', lbInp, 'bars'),
          createCleanControlRow(ICONS.sliders, 'Min Width Ratio', minWInp, 'x'),
          createCleanControlRow(ICONS.sliders, 'Max Width Ratio', maxWInp, 'x')
        );
        sec.appendChild(stack);
        mainEl.appendChild(sec);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('volume_candle', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('volume_candle', {
                lookback: Math.max(5, Math.min(200, Math.round(Number(lbInp.value) || 50))),
                scaleMode: modeSeg.getValue() === 'log' ? 'log' : 'relative',
                minWidthRatio: Math.max(0.15, Math.min(1.0, Number(minWInp.value) || 0.28)),
                maxWidthRatio: Math.max(1.1, Math.min(2.6, Number(maxWInp.value) || 1.9)),
              });
              closeAllModals();
            },
          })
        );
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

        mainEl.appendChild(
          makeStudioHeader('Auto Chart (Zoom LOD)', 'Zoom In → Exochart · Out → Heatmap/SVP · Deep Out → Renko')
        );

        const modeSec = makeStudioCard('Adaptive Behavior');
        const modeStack = document.createElement('div');
        modeStack.className = 'studio-clean-stack';

        const zoomSec = makeStudioCard('LOD Triggers');
        const threshSec = makeStudioCard('Trigger Sensitivity (px/bar)');
        const renkoSec = makeStudioCard('Macro Renko Calculation');

        const modeSeg = createCleanSegmentedRow(
          ICONS.autoChart,
          'Auto Selection',
          [
            { value: 'auto', label: 'Auto LOD' },
            { value: 'normal', label: 'Normal Only' },
          ],
          cfg.enabled !== false ? 'auto' : 'normal',
          () => syncDisabled()
        );
        modeStack.appendChild(modeSeg);
        modeSec.appendChild(modeStack);
        mainEl.appendChild(modeSec);

        const zoomGrid = document.createElement('div');
        zoomGrid.className = 'studio-toggles-grid';
        const fpToggle = createCompactIconToggleRow(
          ICONS.exochart,
          'Zoom In → Exochart',
          cfg.enableExochartZoomIn !== false && cfg.enableFootprintZoomIn !== false
        );
        const svpToggle = createCompactIconToggleRow(
          ICONS.sessionVolProfile,
          'Zoom Out → Session VP',
          cfg.enableSvpZoomOut !== false
        );
        const hmToggle = createCompactIconToggleRow(
          ICONS.heatmap,
          'Zoom Out → Heatmap',
          cfg.enableHeatmapZoomOut !== false
        );
        const renkoToggle = createCompactIconToggleRow(
          ICONS.renko,
          'Deep Out → Renko',
          cfg.enableRenkoZoomOut !== false
        );
        zoomGrid.append(fpToggle, svpToggle, hmToggle, renkoToggle);
        zoomSec.appendChild(zoomGrid);
        mainEl.appendChild(zoomSec);

        const threshStack = document.createElement('div');
        threshStack.className = 'studio-clean-stack';
        const fpSpacingInp = buildCleanNumberInput(cfg.exochartBarSpacing ?? cfg.footprintBarSpacing ?? 16, { min: 8, max: 140, step: 1 });
        const svpSpacingInp = buildCleanNumberInput(cfg.svpBarSpacing ?? 16, { min: 4, max: 50, step: 0.5 });
        const hmSpacingInp = buildCleanNumberInput(cfg.heatmapBarSpacing ?? 20, { min: 4, max: 50, step: 0.5 });
        const renkoSpacingInp = buildCleanNumberInput(cfg.renkoBarSpacing ?? 2, { min: 0.4, max: 10, step: 0.1 });
        threshStack.append(
          createCleanControlRow(ICONS.exochart, 'Exochart Trigger', fpSpacingInp, 'px'),
          createCleanControlRow(ICONS.sessionVolProfile, 'Session VP Trigger', svpSpacingInp, 'px'),
          createCleanControlRow(ICONS.heatmap, 'Heatmap Trigger', hmSpacingInp, 'px'),
          createCleanControlRow(ICONS.renko, 'Macro Renko Trigger', renkoSpacingInp, 'px')
        );
        threshSec.appendChild(threshStack);
        mainEl.appendChild(threshSec);

        const activeAzBox = snap.autoZoomRenkoBoxSize ?? snap.currentBoxSize ?? 0;
        const activeAzMode = cfg.renkoBoxMode || 'dr_devendra';
        const azNote = document.createElement('div');
        azNote.className = 'studio-status-chip';
        azNote.textContent =
          activeAzMode === 'dr_devendra'
            ? `Macro Brick: ${formatPrice(activeAzBox)} (Dr. Devendra ÷${cfg.renkoDevendraDivisor ?? 12})`
            : activeAzMode === 'chart'
              ? `Macro Brick: ${formatPrice(activeAzBox)} (Main Renko)`
              : `Macro Brick: ${formatPrice(activeAzBox)} (${activeAzMode})`;
        renkoSec.appendChild(azNote);

        const renkoStack = document.createElement('div');
        renkoStack.className = 'studio-clean-stack';
        const azDevDivInp = buildCleanNumberInput(cfg.renkoDevendraDivisor ?? 12, { min: 1, max: 200, step: 'any' });
        const azBricksDayInp = buildCleanNumberInput(cfg.renkoAutoBricksPerDay ?? 14, { min: 2, max: 120, step: 1 });
        const azAtrInp = buildCleanNumberInput(cfg.renkoAtrLength ?? 5, { min: 1, max: 100, step: 1 });
        const azFixedInp = buildCleanNumberInput(cfg.renkoFixedBoxSize || activeAzBox || 50, { min: 0.01, step: 'any' });
        const azPctInp = buildCleanNumberInput(cfg.renkoPctValue ?? 0.25, { min: 0.02, max: 50, step: 0.05 });

        let azAutoPresetRow;
        const azBoxModeRow = createVisualPickerRow({
          iconSvg: ICONS.renko,
          labelText: 'Box Size Method',
          options: [
            { value: 'dr_devendra', label: 'Dr. Devendra (Default)', code: 'DEV' },
            { value: 'chart', label: 'Follow Renko Tab', code: 'SYNC' },
            { value: 'auto_vol', label: 'Auto Volatility', code: 'AUTO' },
            { value: 'atr', label: 'Chart ATR', code: 'ATR' },
            { value: 'fixed', label: 'Fixed Size', code: 'FIX' },
            { value: 'pct_ltp', label: '% of LTP', code: '%LTP' },
            { value: 'pct_compounding', label: '% Compounding', code: '%CMP' },
          ],
          activeValue: activeAzMode,
          renderPreview: (opt) => buildPresetBadgePreview(opt.code),
          menuWidth: 310,
          onSelect: () => syncAzRenkoVis(),
        });

        azAutoPresetRow = createVisualPickerRow({
          iconSvg: ICONS.sliders,
          labelText: 'Auto Style Preset',
          options: [
            { value: 'scalp', label: 'Scalp (24 B/d)', code: '24' },
            { value: 'intraday', label: 'Intraday (14 B/d)', code: '14' },
            { value: 'swing', label: 'Swing (6 B/d)', code: '6' },
            { value: 'custom', label: 'Custom', code: 'CUS' },
          ],
          activeValue: cfg.renkoAutoPreset || 'intraday',
          renderPreview: (opt) => buildPresetBadgePreview(opt.code),
          menuWidth: 260,
          onSelect: (val) => {
            const pv = RENKO_AUTO_PRESETS[val];
            if (pv) azBricksDayInp.value = String(pv);
          },
        });

        azBricksDayInp.addEventListener('input', () => {
          const n = Number(azBricksDayInp.value);
          const m = Object.entries(RENKO_AUTO_PRESETS).find(([, v]) => v === n);
          azAutoPresetRow.setValue(m ? m[0] : 'custom');
        });

        const azDevDivRow = createCleanControlRow(ICONS.sliders, '6H 5D ATR Divisor', azDevDivInp, '÷');
        const azBricksDayRow = createCleanControlRow(ICONS.candles, 'Target Bricks / Day', azBricksDayInp, 'B/d');
        const azAtrRow = createCleanControlRow(ICONS.indicators, 'ATR Length', azAtrInp);
        const azFixedRow = createCleanControlRow(ICONS.drawMeasure, 'Fixed Brick Value', azFixedInp);
        const azPctRow = createCleanControlRow(ICONS.indicators, 'Percentage Step', azPctInp, '%');

        const syncAzRenkoVis = () => {
          const m = azBoxModeRow.getValue();
          azDevDivRow.classList.toggle('hidden', m !== 'dr_devendra');
          azAutoPresetRow.classList.toggle('hidden', m !== 'auto_vol');
          azBricksDayRow.classList.toggle('hidden', m !== 'auto_vol');
          azAtrRow.classList.toggle('hidden', m !== 'atr');
          azFixedRow.classList.toggle('hidden', m !== 'fixed');
          azPctRow.classList.toggle('hidden', m !== 'pct_ltp' && m !== 'pct_compounding');
        };
        syncAzRenkoVis();

        renkoStack.append(
          azBoxModeRow,
          azDevDivRow,
          azAutoPresetRow,
          azBricksDayRow,
          azAtrRow,
          azFixedRow,
          azPctRow
        );
        renkoSec.appendChild(renkoStack);
        mainEl.appendChild(renkoSec);

        const syncDisabled = () => {
          const isNormal = modeSeg.getValue() === 'normal';
          zoomSec.classList.toggle('studio-disabled-group', isNormal);
          threshSec.classList.toggle('studio-disabled-group', isNormal);
          renkoSec.classList.toggle('studio-disabled-group', isNormal);
        };
        syncDisabled();

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('auto_zoom', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              const validModes = new Set(['dr_devendra', 'chart', 'auto_vol', 'atr', 'fixed', 'pct_ltp', 'pct_compounding']);
              const rawDiv = Number(azDevDivInp.value);
              const rawBpd = Number(azBricksDayInp.value);
              const rawPct = Number(azPctInp.value);
              callbacks.onUpdateChartSettings?.('auto_zoom', {
                defaultsVer: 6,
                enabled: modeSeg.getValue() === 'auto',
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
                renkoBoxMode: validModes.has(azBoxModeRow.getValue()) ? azBoxModeRow.getValue() : 'dr_devendra',
                renkoDevendraDivisor: Number.isFinite(rawDiv) && rawDiv >= 1 ? Math.min(200, rawDiv) : 12,
                renkoAutoPreset: azAutoPresetRow.getValue() || 'intraday',
                renkoAutoBricksPerDay: Number.isFinite(rawBpd) ? Math.max(2, Math.min(120, Math.round(rawBpd))) : 14,
                renkoAtrLength: Math.max(1, Math.min(100, Number(azAtrInp.value) || 5)),
                renkoFixedBoxSize: Math.max(0.01, Number(azFixedInp.value) || activeAzBox || 50),
                renkoPctValue: Number.isFinite(rawPct) ? Math.max(0.02, Math.min(50, rawPct)) : 0.25,
              });
              closeAllModals();
            },
          })
        );
      } else if (activeTab === 'volume_footprint') {
        const cfg = allSettings.volume_footprint || {
          rowsPerBar: 8,
          imbalanceRatio: 3.0,
          displayMode: 'bid_ask',
          colorTheme: 'bid_ask_classic',
          showPoc: true,
          showDelta: true,
        };
        mainEl.appendChild(makeStudioHeader('Volume Footprint', 'Bid/Ask clusters, POC box & bar Delta'));

        const sec1 = makeStudioCard('Cluster Layout');
        const stack1 = document.createElement('div');
        stack1.className = 'studio-clean-stack';

        const rowsInp = buildCleanNumberInput(cfg.rowsPerBar ?? 8, { min: 4, max: 18, step: 1 });
        const imbInp = buildCleanNumberInput(cfg.imbalanceRatio ?? 3.0, { min: 1.5, max: 10, step: 0.25 });
        const modeSeg = createCleanSegmentedRow(
          ICONS.volumeFootprint,
          'Display Mode',
          [
            { value: 'bid_ask', label: 'Bid/Ask' },
            { value: 'delta', label: 'Delta' },
            { value: 'total', label: 'Total' },
          ],
          cfg.displayMode || 'bid_ask'
        );
        const colThemeRow = createVisualPickerRow({
          iconSvg: ICONS.palette,
          labelText: 'Footprint Colors',
          options: [
            { value: 'bid_ask_classic', label: 'Classic Bid/Ask', up: '#22c55e', down: '#ef4444' },
            { value: 'chart_theme', label: 'Chart Theme', up: '#38bdf8', down: '#f43f5e' },
          ],
          activeValue: cfg.colorTheme || 'bid_ask_classic',
          renderPreview: (opt) => buildColorPairMiniPreview(opt.up, opt.down),
          columns: 1,
          menuWidth: 230,
          onSelect: () => {},
        });

        stack1.append(
          modeSeg,
          colThemeRow,
          createCleanControlRow(ICONS.layoutGrid, 'Rows / Candle', rowsInp),
          createCleanControlRow(ICONS.sliders, 'Imbalance Ratio', imbInp, 'x')
        );
        sec1.appendChild(stack1);
        mainEl.appendChild(sec1);

        const sec2 = makeStudioCard('Overlays');
        const tGrid = document.createElement('div');
        tGrid.className = 'studio-toggles-grid';
        const chkPoc = createCompactIconToggleRow(ICONS.drawHorzLine, 'Highlight POC', cfg.showPoc !== false);
        const chkDelta = createCompactIconToggleRow(ICONS.volumeCandle, 'Bar Delta Pill', cfg.showDelta !== false);
        tGrid.append(chkPoc, chkDelta);
        sec2.appendChild(tGrid);
        mainEl.appendChild(sec2);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('volume_footprint', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('volume_footprint', {
                rowsPerBar: Math.max(4, Math.min(18, Math.round(Number(rowsInp.value) || 8))),
                imbalanceRatio: Math.max(1.5, Math.min(10, Number(imbInp.value) || 3.0)),
                displayMode: modeSeg.getValue(),
                colorTheme: colThemeRow.getValue(),
                showPoc: chkPoc.getChecked(),
                showDelta: chkDelta.getChecked(),
              });
              closeAllModals();
            },
          })
        );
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
        mainEl.appendChild(makeStudioHeader('Exochart', 'Order flow clusters, VAH/VAL, VPOC & CVD table'));

        const sec1 = makeStudioCard('Orderflow Configuration');
        const stack1 = document.createElement('div');
        stack1.className = 'studio-clean-stack';

        const rowsInp = buildCleanNumberInput(cfg.rowsPerBar ?? 10, { min: 4, max: 20, step: 1 });
        const imbInp = buildCleanNumberInput(cfg.imbalanceRatio ?? 3.0, { min: 1.5, max: 10, step: 0.25 });
        const vaInp = buildCleanNumberInput(cfg.valueAreaPct ?? 70, { min: 10, max: 95, step: 5 });
        const modeSeg = createCleanSegmentedRow(
          ICONS.exochart,
          'Cluster Mode',
          [
            { value: 'bid_ask', label: 'Bid × Ask' },
            { value: 'delta', label: 'Net Delta' },
          ],
          cfg.displayMode || 'bid_ask'
        );
        const colThemeRow = createVisualPickerRow({
          iconSvg: ICONS.palette,
          labelText: 'Color Theme',
          options: [
            { value: 'exochart_pro', label: 'Exochart Pro', grad: 'linear-gradient(90deg, #06b6d4, #f59e0b, #ef4444)' },
            { value: 'matrix', label: 'Matrix Terminal', grad: 'linear-gradient(90deg, #10b981, #22c55e, #ef4444)' },
            { value: 'icefire', label: 'Ice & Fire', grad: 'linear-gradient(90deg, #3b82f6, #f97316)' },
          ],
          activeValue: cfg.colorTheme || 'exochart_pro',
          renderPreview: (opt) => buildPaletteMiniPreview(opt.grad),
          columns: 1,
          menuWidth: 235,
          onSelect: () => {},
        });

        stack1.append(
          modeSeg,
          colThemeRow,
          createCleanControlRow(ICONS.layoutGrid, 'Rows / Candle', rowsInp),
          createCleanControlRow(ICONS.sliders, 'Imbalance Ratio', imbInp, 'x'),
          createCleanControlRow(ICONS.drawFib, 'Value Area', vaInp, '%')
        );
        sec1.appendChild(stack1);
        mainEl.appendChild(sec1);

        const sec2 = makeStudioCard('Profile Elements');
        const tGrid = document.createElement('div');
        tGrid.className = 'studio-toggles-grid';
        const chkPoc = createCompactIconToggleRow(ICONS.drawHorzLine, 'Highlight VPOC', cfg.showPoc !== false);
        const chkVa = createCompactIconToggleRow(ICONS.drawRect, 'Value Area (VA)', cfg.showValueArea !== false);
        const chkStats = createCompactIconToggleRow(ICONS.layoutGrid, 'Cluster Stats', cfg.showStatsTable !== false);
        tGrid.append(chkPoc, chkVa, chkStats);
        sec2.appendChild(tGrid);
        mainEl.appendChild(sec2);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('exochart', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('exochart', {
                rowsPerBar: Math.max(4, Math.min(20, Math.round(Number(rowsInp.value) || 10))),
                imbalanceRatio: Math.max(1.5, Math.min(10, Number(imbInp.value) || 3.0)),
                valueAreaPct: Math.max(10, Math.min(95, Math.round(Number(vaInp.value) || 70))),
                colorTheme: colThemeRow.getValue(),
                displayMode: modeSeg.getValue(),
                showPoc: chkPoc.getChecked(),
                showValueArea: chkVa.getChecked(),
                showStatsTable: chkStats.getChecked(),
              });
              closeAllModals();
            },
          })
        );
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
        mainEl.appendChild(makeStudioHeader('Session Volume Profile', 'Anchored volume histogram, VAH/VAL & POC'));

        const sec1 = makeStudioCard('Profile Settings');
        const stack1 = document.createElement('div');
        stack1.className = 'studio-clean-stack';

        const rowsInp = buildCleanNumberInput(cfg.rowCount ?? 24, { min: 8, max: 60, step: 1 });
        const vaInp = buildCleanNumberInput(cfg.valueAreaPct ?? 70, { min: 10, max: 95, step: 5 });
        const widthInp = buildCleanNumberInput(cfg.profileWidthPct ?? 38, { min: 15, max: 80, step: 2 });
        const sessSeg = createCleanSegmentedRow(
          ICONS.clock,
          'Session Scope',
          [
            { value: 'auto', label: 'Auto' },
            { value: 'daily', label: 'Daily' },
            { value: 'weekly', label: 'Weekly' },
          ],
          cfg.sessionGrouping || 'auto'
        );

        stack1.append(
          sessSeg,
          createCleanControlRow(ICONS.layoutGrid, 'Price Row Bins', rowsInp),
          createCleanControlRow(ICONS.drawFib, 'Value Area', vaInp, '%'),
          createCleanControlRow(ICONS.sessionVolProfile, 'Histogram Width', widthInp, '%')
        );
        sec1.appendChild(stack1);
        mainEl.appendChild(sec1);

        const sec2 = makeStudioCard('Display');
        const tGrid = document.createElement('div');
        tGrid.className = 'studio-toggles-grid';
        const chkPoc = createCompactIconToggleRow(ICONS.drawHorzLine, 'POC Line', cfg.showPoc !== false);
        const chkVa = createCompactIconToggleRow(ICONS.drawRect, 'Shade Value Area', cfg.showValueArea !== false);
        const chkSplit = createCompactIconToggleRow(ICONS.candles, 'Split Bull/Bear', cfg.splitUpDown !== false);
        tGrid.append(chkPoc, chkVa, chkSplit);
        sec2.appendChild(tGrid);
        mainEl.appendChild(sec2);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('session_volume_profile', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('session_volume_profile', {
                rowCount: Math.max(8, Math.min(60, Math.round(Number(rowsInp.value) || 24))),
                valueAreaPct: Math.max(10, Math.min(95, Number(vaInp.value) || 70)),
                profileWidthPct: Math.max(15, Math.min(80, Number(widthInp.value) || 38)),
                sessionGrouping: sessSeg.getValue(),
                showPoc: chkPoc.getChecked(),
                showValueArea: chkVa.getChecked(),
                splitUpDown: chkSplit.getChecked(),
              });
              closeAllModals();
            },
          })
        );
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
        mainEl.appendChild(makeStudioHeader('TPO Market Profile', 'Lettered TPO periods, IB, Value Area & POC'));

        const sec1 = makeStudioCard('Market Profile Grid');
        const stack1 = document.createElement('div');
        stack1.className = 'studio-clean-stack';

        const rowsInp = buildCleanNumberInput(cfg.rowsCount ?? 22, { min: 8, max: 48, step: 1 });
        const periodInp = buildCleanNumberInput(cfg.periodMinutes ?? 30, { min: 5, max: 240, step: 5 });
        const vaInp = buildCleanNumberInput(cfg.valueAreaPct ?? 70, { min: 10, max: 95, step: 5 });
        const ibInp = buildCleanNumberInput(cfg.ibPeriods ?? 2, { min: 1, max: 6, step: 1 });
        const sessSeg = createCleanSegmentedRow(
          ICONS.clock,
          'Session Scope',
          [
            { value: 'auto', label: 'Auto' },
            { value: 'daily', label: 'Daily' },
            { value: 'weekly', label: 'Weekly' },
          ],
          cfg.sessionGrouping || 'auto'
        );

        stack1.append(
          sessSeg,
          createCleanControlRow(ICONS.layoutGrid, 'TPO Price Rows', rowsInp),
          createCleanControlRow(ICONS.clock, 'Period Block', periodInp, 'min'),
          createCleanControlRow(ICONS.drawFib, 'Value Area', vaInp, '%'),
          createCleanControlRow(ICONS.tpoProfile, 'Initial Balance', ibInp, 'prd')
        );
        sec1.appendChild(stack1);
        mainEl.appendChild(sec1);

        const sec2 = makeStudioCard('Display');
        const tGrid = document.createElement('div');
        tGrid.className = 'studio-toggles-grid';
        const chkLetters = createCompactIconToggleRow(ICONS.drawText, 'Period Letters', cfg.showLetters !== false);
        const chkCandles = createCompactIconToggleRow(ICONS.candles, 'Overlay Candles', cfg.showCandles !== false);
        const chkPoc = createCompactIconToggleRow(ICONS.drawHorzLine, 'TPO POC Line', cfg.showPoc !== false);
        tGrid.append(chkLetters, chkCandles, chkPoc);
        sec2.appendChild(tGrid);
        mainEl.appendChild(sec2);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('tpo', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('tpo', {
                rowsCount: Math.max(8, Math.min(48, Math.round(Number(rowsInp.value) || 22))),
                periodMinutes: Math.max(5, Math.min(240, Math.round(Number(periodInp.value) || 30))),
                valueAreaPct: Math.max(10, Math.min(95, Number(vaInp.value) || 70)),
                ibPeriods: Math.max(1, Math.min(6, Math.round(Number(ibInp.value) || 2))),
                sessionGrouping: sessSeg.getValue(),
                showLetters: chkLetters.getChecked(),
                showCandles: chkCandles.getChecked(),
                showPoc: chkPoc.getChecked(),
              });
              closeAllModals();
            },
          })
        );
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
        mainEl.appendChild(makeStudioHeader('Heatmap Chart', 'Resting liquidity intensity & liquidity walls'));

        const sec1 = makeStudioCard('Liquidity Field');
        const stack1 = document.createElement('div');
        stack1.className = 'studio-clean-stack';

        const binsInp = buildCleanNumberInput(cfg.priceBins ?? 36, { min: 16, max: 80, step: 2 });
        const persistInp = buildCleanNumberInput(cfg.persistence ?? 14, { min: 2, max: 48, step: 1 });
        const threshInp = buildCleanNumberInput(cfg.threshold ?? 14, { min: 2, max: 60, step: 2 });
        const paletteRow = createVisualPickerRow({
          iconSvg: ICONS.palette,
          labelText: 'Color Palette',
          options: [
            { value: 'thermal', label: 'Thermal Glow', grad: 'linear-gradient(90deg, #1e1b4b, #9333ea, #f59e0b, #fef08a)' },
            { value: 'inferno', label: 'Inferno', grad: 'linear-gradient(90deg, #3b0764, #dc2626, #fb923c, #fde047)' },
            { value: 'oceanic', label: 'Oceanic', grad: 'linear-gradient(90deg, #0f172a, #0284c7, #22d3ee, #a5f3fc)' },
            { value: 'delta_flow', label: 'Buy/Sell Polarity', grad: 'linear-gradient(90deg, #10b981, #334155, #ef4444)' },
          ],
          activeValue: cfg.palette || 'thermal',
          renderPreview: (opt) => buildPaletteMiniPreview(opt.grad),
          columns: 1,
          menuWidth: 240,
          onSelect: () => {},
        });

        stack1.append(
          paletteRow,
          createCleanControlRow(ICONS.layoutGrid, 'Price Resolution', binsInp, 'bins'),
          createCleanControlRow(ICONS.clock, 'Persistence', persistInp, 'bars'),
          createCleanControlRow(ICONS.sliders, 'Cutoff Threshold', threshInp, '%')
        );
        sec1.appendChild(stack1);
        mainEl.appendChild(sec1);

        const sec2 = makeStudioCard('Overlays');
        const tGrid = document.createElement('div');
        tGrid.className = 'studio-toggles-grid';
        const chkCandles = createCompactIconToggleRow(ICONS.candles, 'Overlay Candles', cfg.showCandles !== false);
        const chkWalls = createCompactIconToggleRow(ICONS.drawHorzLine, 'Liquidity Walls', cfg.showWalls !== false);
        const chkScale = createCompactIconToggleRow(ICONS.heatmap, 'Intensity Scale', cfg.showColorScale !== false);
        tGrid.append(chkCandles, chkWalls, chkScale);
        sec2.appendChild(tGrid);
        mainEl.appendChild(sec2);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('heatmap', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('heatmap', {
                priceBins: Math.max(16, Math.min(80, Math.round(Number(binsInp.value) || 36))),
                persistence: Math.max(2, Math.min(48, Math.round(Number(persistInp.value) || 14))),
                threshold: Math.max(2, Math.min(60, Math.round(Number(threshInp.value) || 14))),
                palette: paletteRow.getValue(),
                showCandles: chkCandles.getChecked(),
                showWalls: chkWalls.getChecked(),
                showColorScale: chkScale.getChecked(),
              });
              closeAllModals();
            },
          })
        );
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
        mainEl.appendChild(makeStudioHeader('DOM Heatmap', 'Bookmap-style orderbook depth, DOM ladder & bubbles'));

        const sec1 = makeStudioCard('Orderbook & Depth');
        const stack1 = document.createElement('div');
        stack1.className = 'studio-clean-stack';

        const binsInp = buildCleanNumberInput(cfg.priceBins ?? 44, { min: 20, max: 84, step: 2 });
        const persistInp = buildCleanNumberInput(cfg.persistence ?? 16, { min: 2, max: 48, step: 1 });
        const threshInp = buildCleanNumberInput(cfg.threshold ?? 10, { min: 2, max: 55, step: 2 });
        const widthInp = buildCleanNumberInput(cfg.domWidthPx ?? 148, { min: 100, max: 220, step: 4 });
        const paletteRow = createVisualPickerRow({
          iconSvg: ICONS.palette,
          labelText: 'Heatmap Palette',
          options: [
            { value: 'bookmap_pro', label: 'Bookmap Pro', grad: 'linear-gradient(90deg, #10b981, #0ea5e9, #ef4444)' },
            { value: 'cyber_depth', label: 'Cyber Depth', grad: 'linear-gradient(90deg, #06b6d4, #6366f1, #ec4899)' },
            { value: 'thermal', label: 'Thermal Glow', grad: 'linear-gradient(90deg, #1e1b4b, #9333ea, #f59e0b)' },
          ],
          activeValue: cfg.palette || 'bookmap_pro',
          renderPreview: (opt) => buildPaletteMiniPreview(opt.grad),
          columns: 1,
          menuWidth: 230,
          onSelect: () => {},
        });

        stack1.append(
          paletteRow,
          createCleanControlRow(ICONS.layoutGrid, 'Price Resolution', binsInp, 'bins'),
          createCleanControlRow(ICONS.clock, 'Persistence', persistInp, 'bars'),
          createCleanControlRow(ICONS.sliders, 'Depth Cutoff', threshInp, '%'),
          createCleanControlRow(ICONS.domHeatmap, 'DOM Ladder Width', widthInp, 'px')
        );
        sec1.appendChild(stack1);
        mainEl.appendChild(sec1);

        const sec2 = makeStudioCard('Bookmap Overlays');
        const tGrid = document.createElement('div');
        tGrid.className = 'studio-toggles-grid';
        const chkLadder = createCompactIconToggleRow(ICONS.domHeatmap, 'Right DOM Ladder', cfg.showDomLadder !== false);
        const chkBubbles = createCompactIconToggleRow(ICONS.volumeCandle, 'Trade Bubbles', cfg.showTradeBubbles !== false);
        const chkWalls = createCompactIconToggleRow(ICONS.drawHorzLine, 'Bid/Ask Walls', cfg.showWalls !== false);
        const chkCandles = createCompactIconToggleRow(ICONS.candles, 'Overlay Candles', cfg.showCandles !== false);
        tGrid.append(chkLadder, chkBubbles, chkWalls, chkCandles);
        sec2.appendChild(tGrid);
        mainEl.appendChild(sec2);

        mainEl.appendChild(
          makeStudioFooter({
            onReset: () => {
              callbacks.onUpdateChartSettings?.('dom_heatmap', null, { reset: true });
              closeAllModals();
            },
            onApply: () => {
              callbacks.onUpdateChartSettings?.('dom_heatmap', {
                priceBins: Math.max(20, Math.min(84, Math.round(Number(binsInp.value) || 44))),
                persistence: Math.max(2, Math.min(48, Math.round(Number(persistInp.value) || 16))),
                threshold: Math.max(2, Math.min(55, Math.round(Number(threshInp.value) || 10))),
                domWidthPx: Math.max(100, Math.min(220, Math.round(Number(widthInp.value) || 148))),
                palette: paletteRow.getValue(),
                showDomLadder: chkLadder.getChecked(),
                showTradeBubbles: chkBubbles.getChecked(),
                showWalls: chkWalls.getChecked(),
                showCandles: chkCandles.getChecked(),
              });
              closeAllModals();
            },
          })
        );
      }
    }

    renderSettingsTab(false);
  }

  function openConfirmModal({
    title = 'Confirm Action',
    message = '',
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    danger = false,
    onConfirm = null,
  } = {}) {
    if (settingsTitleEl) settingsTitleEl.textContent = title;
    openModal(modalSettings);
    settingsBodyEl.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.className = 'settings-confirm-wrap';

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
    wrap.appendChild(card);
    settingsBodyEl.appendChild(wrap);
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
      const scMa = sc?.maType || 'EMA';
      chartInfoEl.textContent =
        scMa === 'None'
          ? 'Smoothing Chart (None · Raw)'
          : scMa === 'Heikin Ashi'
            ? 'Smoothing Chart (Heikin Ashi)'
            : `Smoothing Chart (${scMa} ${sc?.length ?? 10})`;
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
    document.getElementById('btn-rotate-screen')?.classList.toggle('hidden', !isFullscreen);
    if (!isFullscreen) {
      document.getElementById('app')?.classList.remove('is-rotated');
    }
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

  function buildThemeMiniPreview(t) {
    const box = document.createElement('span');
    box.className = 'vpick-theme-preview';
    box.style.backgroundColor = t.bg;
    box.innerHTML = `
      <span class="vpick-tbar" style="height:46%;background:${t.up}"></span>
      <span class="vpick-tbar" style="height:78%;background:${t.up}"></span>
      <span class="vpick-tbar" style="height:56%;background:${t.down}"></span>
      <span class="vpick-tbar" style="height:92%;background:${t.accent}"></span>
    `;
    return box;
  }

  function buildUiStyleMiniPreview(styleId) {
    const wrap = document.createElement('span');
    wrap.className = `vpick-ui-wrap ui-preview-${styleId}`;
    const demo = document.createElement('span');
    demo.className = 'ui-style-demo';
    if (styleId === 'bento_grid') {
      demo.innerHTML =
        '<span class="demo-bento-a"></span><span class="demo-bento-b"></span><span class="demo-bento-c"></span>';
    } else {
      demo.innerHTML = '<span class="demo-pill"></span><span class="demo-knob"></span>';
    }
    wrap.appendChild(demo);
    return wrap;
  }

  function buildIconPackMiniPreview(packId) {
    const strip = document.createElement('span');
    strip.className = 'vpick-icon-strip';
    strip.setAttribute('data-preview-icon-pack', packId);
    for (const svg of [ICONS.candles, ICONS.indicators, ICONS.palette]) {
      const slot = document.createElement('span');
      slot.className = 'vpick-icon-slot';
      slot.innerHTML = svg;
      strip.appendChild(slot);
    }
    return strip;
  }

  function buildCandleStyleMiniPreview(styleId) {
    const mini = document.createElement('span');
    mini.className = `candle-mini-preview candle-mini-${styleId}`;
    return mini;
  }

  function buildColorPairMiniPreview(up, down) {
    const dots = document.createElement('span');
    dots.className = 'candle-duo-dots';
    const upDot = document.createElement('span');
    upDot.style.background = `linear-gradient(180deg, ${up}, ${up}aa)`;
    const downDot = document.createElement('span');
    downDot.style.background = `linear-gradient(180deg, ${down}, ${down}aa)`;
    dots.append(upDot, downDot);
    return dots;
  }

  function buildIndicatorFinishMiniPreview(styleId) {
    const box = document.createElement('span');
    box.className = `vpick-ind-preview vpick-ind-${styleId}`;
    box.innerHTML =
      '<svg width="24" height="14" viewBox="0 0 24 14" fill="none" aria-hidden="true"><path d="M1.5 11.5C5.5 11 7 4 11.5 5.5C15.5 7 18 2.5 22.5 2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    return box;
  }

  function buildLegendMiniPreview(styleId) {
    const box = document.createElement('span');
    box.className = `vpick-leg-preview vpick-leg-${styleId}`;
    box.innerHTML = '<span>OHLC</span>';
    return box;
  }

  function buildPaletteMiniPreview(gradientCss) {
    const bar = document.createElement('span');
    bar.className = 'studio-palette-bar';
    bar.style.background = gradientCss;
    return bar;
  }

  function buildLineStyleMiniPreview(styleId) {
    const box = document.createElement('span');
    box.className = 'studio-linestyle-preview';
    const dash = styleId === 'dashed' ? '4 2.5' : styleId === 'dotted' ? '1.5 2.5' : 'none';
    box.innerHTML = `<svg width="22" height="10" viewBox="0 0 22 10" fill="none" aria-hidden="true"><line x1="2" y1="5" x2="20" y2="5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"${dash !== 'none' ? ` stroke-dasharray="${dash}"` : ''}/></svg>`;
    return box;
  }

  function buildPresetBadgePreview(code) {
    const badge = document.createElement('span');
    badge.className = 'studio-preset-badge';
    badge.textContent = code;
    return badge;
  }

  function buildSvgIconPreview(svg) {
    const slot = document.createElement('span');
    slot.className = 'vpick-icon-slot';
    slot.innerHTML = svg;
    return slot;
  }

  function buildCleanNumberInput(value, { min = 0, max = 100000, step = 'any' } = {}) {
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.className = 'studio-num-input';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(value);
    return inp;
  }

  function createCleanControlRow(iconSvg, labelText, controlEl, unitText = '') {
    const row = document.createElement('div');
    row.className = 'studio-row-clean';

    const left = document.createElement('div');
    left.className = 'studio-row-left';
    if (iconSvg) {
      const ico = document.createElement('span');
      ico.className = 'studio-row-icon';
      ico.innerHTML = iconSvg;
      left.appendChild(ico);
    }
    const txt = document.createElement('span');
    txt.className = 'studio-row-title';
    txt.textContent = labelText;
    left.appendChild(txt);

    const right = document.createElement('div');
    right.className = 'studio-row-right';
    if (unitText) {
      const u = document.createElement('span');
      u.className = 'studio-unit-tag';
      u.textContent = unitText;
      right.appendChild(u);
    }
    right.appendChild(controlEl);

    row.append(left, right);
    return row;
  }

  function createVisualPickerRow({
    iconSvg,
    labelText,
    options,
    activeValue,
    renderPreview,
    onSelect,
    extraEl = null,
    columns = 2,
    menuWidth = 320,
    maxMenuHeight = 260,
    searchable = false,
  }) {
    const row = document.createElement('div');
    row.className = 'studio-row-clean';

    const left = document.createElement('div');
    left.className = 'studio-row-left';
    if (iconSvg) {
      const ico = document.createElement('span');
      ico.className = 'studio-row-icon';
      ico.innerHTML = iconSvg;
      left.appendChild(ico);
    }
    const txt = document.createElement('span');
    txt.className = 'studio-row-title';
    txt.textContent = labelText;
    left.appendChild(txt);

    const right = document.createElement('div');
    right.className = 'studio-row-right';
    if (extraEl) right.appendChild(extraEl);

    let currentVal = activeValue;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'vpick-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    const prevWrap = document.createElement('span');
    prevWrap.className = 'vpick-trigger-preview';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'vpick-trigger-label';

    const chev = document.createElement('span');
    chev.className = 'vpick-trigger-chev';
    chev.innerHTML = ICONS.chevronDown;

    const syncTriggerUI = (val) => {
      currentVal = val;
      const matched = options.find((o) => o.value === val) || options[0];
      prevWrap.innerHTML = '';
      if (matched && renderPreview) {
        prevWrap.appendChild(renderPreview(matched));
        prevWrap.style.display = '';
      } else {
        prevWrap.style.display = 'none';
      }
      nameSpan.textContent = matched ? matched.label : String(val || '');
    };
    syncTriggerUI(activeValue);

    trigger.append(prevWrap, nameSpan, chev);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasSame = activeVisualPickerTrigger === trigger;
      closeVisualPickerMenu();
      if (wasSame) return;

      const menu = document.createElement('div');
      menu.className = searchable
        ? 'vpick-menu vpick-menu-has-search'
        : `vpick-menu ${columns === 1 ? 'vpick-cols-1' : 'vpick-cols-2'}`;
      menu.setAttribute('role', 'listbox');
      menu.setAttribute('aria-label', labelText);

      const themeAttr = document.documentElement.getAttribute('data-theme');
      if (themeAttr) menu.setAttribute('data-theme', themeAttr);

      const listHost = searchable ? document.createElement('div') : menu;
      if (searchable) {
        listHost.className = `vpick-list ${columns === 1 ? 'vpick-cols-1' : 'vpick-cols-2'}`;
        const searchInp = document.createElement('input');
        searchInp.type = 'search';
        searchInp.className = 'vpick-search';
        searchInp.placeholder = `Search ${labelText.toLowerCase()}...`;
        searchInp.setAttribute('aria-label', `Search ${labelText}`);
        searchInp.addEventListener('click', (ev) => ev.stopPropagation());
        menu.append(searchInp, listHost);

        const emptyEl = document.createElement('div');
        emptyEl.className = 'vpick-empty hidden';
        emptyEl.textContent = 'No matching MA type';

        const filterList = () => {
          const q = searchInp.value.trim().toLowerCase();
          let visibleCount = 0;
          for (const child of listHost.children) {
            if (!child.classList.contains('vpick-option')) continue;
            const hay = child.dataset.search || '';
            const show = !q || hay.includes(q);
            child.classList.toggle('hidden', !show);
            if (show) visibleCount++;
          }
          emptyEl.classList.toggle('hidden', visibleCount > 0);
        };
        searchInp.addEventListener('input', filterList);
        listHost.appendChild(emptyEl);
      }

      let activeOptBtn = null;
      for (const opt of options) {
        const isSel = opt.value === currentVal;
        const optBtn = document.createElement('button');
        optBtn.type = 'button';
        optBtn.className = `vpick-option ${isSel ? 'active' : ''}`;
        optBtn.setAttribute('role', 'option');
        optBtn.setAttribute('aria-selected', String(isSel));
        optBtn.dataset.search = `${opt.label || ''} ${opt.value || ''} ${opt.code || ''}`.toLowerCase();

        if (renderPreview) {
          const optPrev = document.createElement('span');
          optPrev.className = 'vpick-opt-preview';
          optPrev.appendChild(renderPreview(opt));
          optBtn.appendChild(optPrev);
        }

        const optLbl = document.createElement('span');
        optLbl.className = 'vpick-opt-label';
        optLbl.textContent = opt.label;
        optBtn.title = opt.label;
        optBtn.appendChild(optLbl);

        if (isSel) {
          const chk = document.createElement('span');
          chk.className = 'vpick-opt-check';
          chk.innerHTML = ICONS.check;
          optBtn.appendChild(chk);
          activeOptBtn = optBtn;
        }

        optBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          syncTriggerUI(opt.value);
          closeVisualPickerMenu();
          onSelect?.(opt.value, opt);
        });
        listHost.appendChild(optBtn);
      }

      document.body.appendChild(menu);

      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const targetW = Math.min(menuWidth, vw - 20);
      menu.style.width = `${targetW}px`;

      const menuH = Math.min(menu.scrollHeight || maxMenuHeight, maxMenuHeight);
      const spaceBelow = vh - rect.bottom - 10;
      const spaceAbove = rect.top - 10;
      const openUp = spaceBelow < Math.min(220, menuH) && spaceAbove > spaceBelow;

      const leftPos = Math.max(10, Math.min(rect.right - targetW, vw - targetW - 10));
      menu.style.left = `${leftPos}px`;

      if (openUp) {
        menu.style.top = 'auto';
        menu.style.bottom = `${vh - rect.top + 6}px`;
        menu.style.maxHeight = `${Math.max(160, Math.min(maxMenuHeight, spaceAbove))}px`;
      } else {
        menu.style.bottom = 'auto';
        menu.style.top = `${rect.bottom + 6}px`;
        menu.style.maxHeight = `${Math.max(160, Math.min(maxMenuHeight, spaceBelow))}px`;
      }

      if (activeOptBtn) {
        activeOptBtn.scrollIntoView({ block: 'nearest' });
      }
      if (searchable) {
        const searchInp = menu.querySelector('.vpick-search');
        searchInp?.focus({ preventScroll: true });
      }

      trigger.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      activeVisualPickerEl = menu;
      activeVisualPickerTrigger = trigger;
    });

    right.appendChild(trigger);
    row.append(left, right);
    row.getValue = () => currentVal;
    row.setValue = (val) => syncTriggerUI(val);
    return row;
  }

  function createCleanSegmentedRow(iconSvg, labelText, options, activeVal, onChange) {
    const row = document.createElement('div');
    row.className = 'studio-row-clean';

    const left = document.createElement('div');
    left.className = 'studio-row-left';
    if (iconSvg) {
      const ico = document.createElement('span');
      ico.className = 'studio-row-icon';
      ico.innerHTML = iconSvg;
      left.appendChild(ico);
    }
    const txt = document.createElement('span');
    txt.className = 'studio-row-title';
    txt.textContent = labelText;
    left.appendChild(txt);

    let currentVal = activeVal;
    const group = document.createElement('div');
    group.className = 'segmented-control';
    const btns = [];
    const syncBtns = (val) => {
      currentVal = val;
      for (const { btn, value } of btns) {
        btn.classList.toggle('active', value === currentVal);
      }
    };

    for (const opt of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `segmented-btn ${currentVal === opt.value ? 'active' : ''}`;
      b.textContent = opt.label;
      b.addEventListener('click', () => {
        syncBtns(opt.value);
        onChange?.(opt.value);
      });
      btns.push({ btn: b, value: opt.value });
      group.appendChild(b);
    }

    row.append(left, group);
    row.getValue = () => currentVal;
    row.setValue = (val) => syncBtns(val);
    return row;
  }

  function createCompactIconToggleRow(iconSvg, labelText, checked, onChange) {
    const row = document.createElement('div');
    row.className = 'studio-toggle-tile';

    const left = document.createElement('div');
    left.className = 'studio-row-left';
    if (iconSvg) {
      const ico = document.createElement('span');
      ico.className = 'studio-row-icon';
      ico.innerHTML = iconSvg;
      left.appendChild(ico);
    }
    const txt = document.createElement('span');
    txt.className = 'studio-row-title';
    txt.textContent = labelText;
    left.appendChild(txt);

    let isChecked = Boolean(checked);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `toggle-switch ${isChecked ? 'on' : ''}`;
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-label', labelText);
    btn.setAttribute('aria-checked', String(isChecked));
    const knob = document.createElement('span');
    knob.className = 'toggle-knob';
    btn.appendChild(knob);
    btn.addEventListener('click', () => {
      isChecked = !isChecked;
      btn.classList.toggle('on', isChecked);
      btn.setAttribute('aria-checked', String(isChecked));
      onChange?.(isChecked);
    });

    row.append(left, btn);
    row.getChecked = () => isChecked;
    return row;
  }

  function createSessionZoneTile(def, checked, onChange) {
    const row = document.createElement('div');
    row.className = 'studio-toggle-tile';

    const left = document.createElement('div');
    left.className = 'studio-row-left';

    const dot = document.createElement('span');
    dot.className = `session-dot session-dot-${def.id === 'newyork' ? 'ny' : def.id}`;

    const txt = document.createElement('span');
    txt.className = 'studio-row-title';
    txt.textContent = def.title;

    left.append(dot, txt);

    const right = document.createElement('div');
    right.className = 'studio-row-right';

    const fmtHr = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}`;
    const meta = document.createElement('span');
    meta.className = 'studio-zone-meta';
    meta.textContent = `${fmtHr(def.startMinUtc)}–${fmtHr(def.endMinUtc)}u`;
    meta.title = `${def.istHours}`;

    let isChecked = Boolean(checked);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `toggle-switch ${isChecked ? 'on' : ''}`;
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-label', def.title);
    btn.setAttribute('aria-checked', String(isChecked));
    const knob = document.createElement('span');
    knob.className = 'toggle-knob';
    btn.appendChild(knob);
    btn.addEventListener('click', () => {
      isChecked = !isChecked;
      btn.classList.toggle('on', isChecked);
      btn.setAttribute('aria-checked', String(isChecked));
      onChange?.(isChecked);
    });

    right.append(meta, btn);
    row.append(left, right);
    row.getChecked = () => isChecked;
    return row;
  }

  function makeStudioHeader(titleText, subtitleElOrText = '') {
    const header = document.createElement('div');
    header.className = 'settings-pane-header';
    const hTitle = document.createElement('div');
    hTitle.className = 'settings-pane-title';
    hTitle.textContent = titleText;
    header.appendChild(hTitle);
    if (subtitleElOrText) {
      if (typeof subtitleElOrText === 'string') {
        const sub = document.createElement('div');
        sub.className = 'settings-pane-subtitle';
        sub.textContent = subtitleElOrText;
        header.appendChild(sub);
      } else {
        header.appendChild(subtitleElOrText);
      }
    }
    return header;
  }

  function makeStudioCard(labelText = '') {
    const sec = document.createElement('div');
    sec.className = 'appearance-section appearance-bento-card';
    if (labelText) {
      const lbl = document.createElement('div');
      lbl.className = 'studio-section-label';
      lbl.textContent = labelText;
      sec.appendChild(lbl);
    }
    return sec;
  }

  function makeStudioFooter({ resetLabel = 'Reset Default', applyLabel = 'Apply', onReset = null, onApply = null, doneOnly = false }) {
    const footer = document.createElement('div');
    footer.className = 'appearance-footer';
    if (!doneOnly && onReset) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'secondary-btn';
      resetBtn.textContent = resetLabel;
      resetBtn.addEventListener('click', onReset);
      footer.appendChild(resetBtn);
    }
    const primaryBtn = document.createElement('button');
    primaryBtn.type = 'button';
    primaryBtn.className = 'primary-btn';
    primaryBtn.textContent = doneOnly ? 'Done' : applyLabel;
    primaryBtn.addEventListener('click', doneOnly ? closeAllModals : onApply);
    footer.appendChild(primaryBtn);
    return footer;
  }

  function renderThemesLookSection(containerEl, onRefresh) {
    if (!containerEl) return;
    const cfg = callbacks.getAppearance?.() || {};

    const updateAndRefresh = (partial, opts = {}) => {
      callbacks.onUpdateAppearance?.(partial, opts);
      onRefresh?.();
    };

    const header = document.createElement('div');
    header.className = 'settings-pane-header';
    const hTitle = document.createElement('div');
    hTitle.className = 'settings-pane-title';
    hTitle.textContent = 'Themes & Look';
    header.append(hTitle);
    containerEl.appendChild(header);

    const card = document.createElement('div');
    card.className = 'appearance-section appearance-bento-card';
    const list = document.createElement('div');
    list.className = 'studio-clean-stack';

    const activeTheme = THEME_OPTIONS.find((t) => t.id === cfg.theme) || THEME_OPTIONS[0];
    list.appendChild(
      createVisualPickerRow({
        iconSvg: ICONS.palette,
        labelText: 'Terminal Theme',
        options: THEME_OPTIONS.map((t) => ({ value: t.id, label: t.name, data: t })),
        activeValue: activeTheme.id,
        renderPreview: (opt) => buildThemeMiniPreview(opt.data),
        menuWidth: 330,
        onSelect: (themeId) => {
          const t = THEME_OPTIONS.find((x) => x.id === themeId);
          if (!t) return;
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
        },
      })
    );

    const curUiStyle = cfg.uiStyle || 'aurora_mesh';
    list.appendChild(
      createVisualPickerRow({
        iconSvg: ICONS.layoutGrid,
        labelText: 'UI Aesthetic',
        options: UI_STYLES.map((st) => ({ value: st.id, label: st.name, data: st })),
        activeValue: curUiStyle,
        renderPreview: (opt) => buildUiStyleMiniPreview(opt.value),
        menuWidth: 330,
        onSelect: (val) => updateAndRefresh({ uiStyle: val }),
      })
    );

    const curIconPack = cfg.iconPack || 'precision_pro';
    list.appendChild(
      createVisualPickerRow({
        iconSvg: ICONS.sliders,
        labelText: 'Icon Pack',
        options: ICON_PACKS.map((p) => ({ value: p.id, label: p.name, data: p })),
        activeValue: curIconPack,
        renderPreview: (opt) => buildIconPackMiniPreview(opt.value),
        menuWidth: 340,
        onSelect: (val) => updateAndRefresh({ iconPack: val }),
      })
    );

    card.appendChild(list);
    containerEl.appendChild(card);

    const toggleSec = document.createElement('div');
    toggleSec.className = 'appearance-section appearance-bento-card';
    const toggleGrid = document.createElement('div');
    toggleGrid.className = 'studio-toggles-grid';
    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.sun,
        'Ambient Top Glow',
        Boolean(cfg.chartBgGlow),
        (v) => updateAndRefresh({ chartBgGlow: v })
      )
    );
    toggleSec.appendChild(toggleGrid);
    containerEl.appendChild(toggleSec);

    const footer = document.createElement('div');
    footer.className = 'appearance-footer';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'secondary-btn';
    resetBtn.textContent = 'Reset Defaults';
    resetBtn.addEventListener('click', () => {
      callbacks.onResetAppearance?.();
      onRefresh?.();
    });
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'primary-btn';
    doneBtn.textContent = 'Done';
    doneBtn.addEventListener('click', closeAllModals);
    footer.append(resetBtn, doneBtn);
    containerEl.appendChild(footer);
  }

  function renderCandlesCanvasSection(containerEl, onRefresh) {
    if (!containerEl) return;
    const cfg = callbacks.getAppearance?.() || {};

    const updateAndRefresh = (partial, opts = {}) => {
      callbacks.onUpdateAppearance?.(partial, opts);
      onRefresh?.();
    };

    const header = document.createElement('div');
    header.className = 'settings-pane-header';
    const hTitle = document.createElement('div');
    hTitle.className = 'settings-pane-title';
    hTitle.textContent = 'Candles & Canvas';
    header.append(hTitle);
    containerEl.appendChild(header);

    // 1. Visual Pickers (Single clean stack - zero clipping, live previews)
    const styleSec = document.createElement('div');
    styleSec.className = 'appearance-section appearance-bento-card';
    const styleList = document.createElement('div');
    styleList.className = 'studio-clean-stack';

    styleList.appendChild(
      createVisualPickerRow({
        iconSvg: ICONS.candles,
        labelText: 'Candle Style',
        options: CANDLE_STYLES.map((cs) => ({ value: cs.id, label: cs.label })),
        activeValue: cfg.candleStyle || 'classic',
        renderPreview: (opt) => buildCandleStyleMiniPreview(opt.value),
        menuWidth: 310,
        onSelect: (val) =>
          updateAndRefresh({
            candleStyle: val,
            ...(val !== 'classic' ? { renderMode: 'canvas' } : {}),
          }),
      })
    );

    const activePreset = CANDLE_PRESETS.find(
      (p) =>
        cfg.upColor?.toLowerCase() === p.up.toLowerCase() &&
        cfg.downColor?.toLowerCase() === p.down.toLowerCase()
    );
    const colorPickersWrap = document.createElement('span');
    colorPickersWrap.className = 'studio-inline-colors';

    const upInput = document.createElement('input');
    upInput.type = 'color';
    upInput.className = 'color-swatch-mini';
    upInput.title = 'Bullish / Up Color';
    upInput.value = cfg.upColor || '#059669';
    upInput.addEventListener('input', (e) => {
      callbacks.onUpdateAppearance?.({ candlePreset: 'custom', upColor: e.target.value }, { rerenderSeries: true });
    });
    upInput.addEventListener('change', () => onRefresh?.());

    const downInput = document.createElement('input');
    downInput.type = 'color';
    downInput.className = 'color-swatch-mini';
    downInput.title = 'Bearish / Down Color';
    downInput.value = cfg.downColor || '#e11d48';
    downInput.addEventListener('input', (e) => {
      callbacks.onUpdateAppearance?.({ candlePreset: 'custom', downColor: e.target.value }, { rerenderSeries: true });
    });
    downInput.addEventListener('change', () => onRefresh?.());

    colorPickersWrap.append(upInput, downInput);
    styleList.appendChild(
      createVisualPickerRow({
        iconSvg: ICONS.palette,
        labelText: 'Candle Colors',
        options: [
          ...CANDLE_PRESETS.map((p) => ({ value: p.id, label: p.label, up: p.up, down: p.down })),
          {
            value: 'custom',
            label: 'Custom',
            up: cfg.upColor || '#059669',
            down: cfg.downColor || '#e11d48',
          },
        ],
        activeValue: activePreset ? activePreset.id : 'custom',
        renderPreview: (opt) => buildColorPairMiniPreview(opt.up, opt.down),
        extraEl: colorPickersWrap,
        menuWidth: 320,
        onSelect: (val) => {
          const preset = CANDLE_PRESETS.find((p) => p.id === val);
          if (!preset) return;
          updateAndRefresh(
            { candlePreset: preset.id, upColor: preset.up, downColor: preset.down },
            { rerenderSeries: true }
          );
        },
      })
    );

    styleList.appendChild(
      createVisualPickerRow({
        iconSvg: ICONS.indicators,
        labelText: 'Indicator Finish',
        options: INDICATOR_STYLES.map((is) => ({ value: is.id, label: is.label })),
        activeValue: cfg.indicatorStyle || 'classic',
        renderPreview: (opt) => buildIndicatorFinishMiniPreview(opt.value),
        menuWidth: 310,
        onSelect: (val) => {
          const curMode = normalizeRenderMode(cfg.renderMode);
          const supportsCustomInd =
            curMode === 'hybrid' || curMode === 'canvas' || curMode === 'neon_studio';
          updateAndRefresh({
            indicatorStyle: val,
            ...(val !== 'classic' && !supportsCustomInd ? { renderMode: 'canvas' } : {}),
          });
        },
      })
    );

    styleList.appendChild(
      createVisualPickerRow({
        iconSvg: ICONS.drawText,
        labelText: 'Legend Style',
        options: LEGEND_STYLES.map((ls) => ({ value: ls.id, label: ls.label })),
        activeValue: cfg.legendStyle || 'minimal',
        renderPreview: (opt) => buildLegendMiniPreview(opt.value),
        menuWidth: 290,
        onSelect: (val) => updateAndRefresh({ legendStyle: val }),
      })
    );

    styleList.appendChild(
      createCleanSegmentedRow(
        ICONS.layoutGrid,
        'Grid Lines',
        [
          { value: 'both', label: 'Both' },
          { value: 'horz', label: 'Horz' },
          { value: 'none', label: 'Off' },
        ],
        cfg.gridMode || 'both',
        (v) => updateAndRefresh({ gridMode: v })
      )
    );

    styleList.appendChild(
      createCleanSegmentedRow(
        ICONS.sliders,
        'Grid Style',
        [
          { value: 'solid', label: 'Solid' },
          { value: 'dashed', label: 'Dash' },
          { value: 'dotted', label: 'Dot' },
        ],
        cfg.gridStyle || 'solid',
        (v) => updateAndRefresh({ gridStyle: v })
      )
    );

    styleList.appendChild(
      createCleanSegmentedRow(
        ICONS.drawCursor,
        'Crosshair',
        [
          { value: 'dashed', label: 'Dash' },
          { value: 'solid', label: 'Solid' },
          { value: 'none', label: 'Off' },
        ],
        cfg.crosshairStyle || 'dashed',
        (v) => updateAndRefresh({ crosshairStyle: v })
      )
    );

    styleSec.appendChild(styleList);
    containerEl.appendChild(styleSec);

    // 2. Clean 2-col Toggle Grid
    const toggleSec = document.createElement('div');
    toggleSec.className = 'appearance-section appearance-bento-card';
    const toggleGrid = document.createElement('div');
    toggleGrid.className = 'studio-toggles-grid';

    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.hollowCandles,
        'Hollow Up',
        Boolean(cfg.hollowUp),
        (v) => updateAndRefresh({ hollowUp: v })
      )
    );
    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.ohlcBars,
        'Borders & Wicks',
        Boolean(cfg.showBorders && cfg.showWicks),
        (v) => updateAndRefresh({ showBorders: v, showWicks: v })
      )
    );
    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.drawMagnet,
        'Magnet Snap',
        Boolean(cfg.crosshairMagnet),
        (v) => updateAndRefresh({ crosshairMagnet: v })
      )
    );
    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.eye,
        'Watermark',
        Boolean(cfg.showWatermark),
        (v) => updateAndRefresh({ showWatermark: v })
      )
    );
    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.volumeCandle,
        'Volume Bars',
        Boolean(cfg.showVolume),
        (v) => updateAndRefresh({ showVolume: v }, { rerenderSeries: true })
      )
    );
    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.drawHorzLine,
        'Live Price Line',
        Boolean(cfg.showPriceLine),
        (v) => updateAndRefresh({ showPriceLine: v }, { rerenderSeries: true })
      )
    );
    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.fit,
        'Right Price Scale',
        cfg.showPriceScale !== false,
        (v) => updateAndRefresh({ showPriceScale: v })
      )
    );
    toggleGrid.appendChild(
      createCompactIconToggleRow(
        ICONS.sun,
        'Ambient Glow',
        Boolean(cfg.chartBgGlow),
        (v) => updateAndRefresh({ chartBgGlow: v })
      )
    );

    toggleSec.appendChild(toggleGrid);
    containerEl.appendChild(toggleSec);

    const footer = document.createElement('div');
    footer.className = 'appearance-footer';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'secondary-btn';
    resetBtn.textContent = 'Reset Defaults';
    resetBtn.addEventListener('click', () => {
      callbacks.onResetAppearance?.();
      onRefresh?.();
    });

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'primary-btn';
    doneBtn.textContent = 'Done';
    doneBtn.addEventListener('click', closeAllModals);

    footer.append(resetBtn, doneBtn);
    containerEl.appendChild(footer);
  }

  function openAppearanceModal() {
    const snap = callbacks.getSettingsSnapshot?.() || lastSettingsSnapshot || { chartSettings: {} };
    openSettingsModal(snap, 'themes');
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
    closeAllOverlays,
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
