/**
 * UI Controller:
 *   - Timeframe Favorite Strip & Full TradingView Dropdown + Custom Intervals
 *   - Stock Search Modal / Mobile Sheet
 *   - Indicators Configuration Modal / Mobile Sheet (including MTF + Custom Timeframes)
 *   - Chart & Renko Brick Size Settings Modal
 *   - TradingView Top-Left Legend Updates (XSS-safe DOM creation)
 */

import { ICONS } from './icons.js';
import { QUICK_SYMBOLS, searchSymbols } from './api.js';
import { AVAILABLE_INDICATORS, getIndicatorDefinition } from '../indicators/registry.js';
import {
  CUSTOM_UNITS,
  QUICK_TIMEFRAMES,
  STANDARD_TIMEFRAME_GROUPS,
  addCustomTimeframe,
  formatTimeframeCode,
  formatTimeframeLabel,
  getCustomTimeframes,
  removeCustomTimeframe,
} from './timeframes.js';

const QUICK_TF_SET = new Set(QUICK_TIMEFRAMES);

export function formatPrice(value) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const decimals = abs >= 100 ? 2 : abs >= 1 ? 2 : 4;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function createUIController(callbacks) {
  const modalBackdrop = document.getElementById('modal-backdrop');
  const modalSearch = document.getElementById('modal-search');
  const modalIndicators = document.getElementById('modal-indicators');
  const modalSettings = document.getElementById('modal-settings');

  const searchInput = document.getElementById('symbol-search-input');
  const searchResultsEl = document.getElementById('search-results');
  const indicatorsBodyEl = document.getElementById('indicators-modal-body');
  const settingsBodyEl = document.getElementById('settings-modal-body');

  let searchDebounce = null;
  let searchSeq = 0;
  let activeTimeframe = '1d';

  // Populate static inline SVG icons
  document.getElementById('icon-search').innerHTML = ICONS.search;
  document.getElementById('icon-symbol-chevron').innerHTML = ICONS.chevronDown;
  document.getElementById('icon-tf-chevron').innerHTML = ICONS.chevronDown;
  document.getElementById('icon-candles').innerHTML = ICONS.candles;
  document.getElementById('icon-type-chevron').innerHTML = ICONS.chevronDown;
  document.getElementById('icon-indicators').innerHTML = ICONS.indicators;
  document.getElementById('icon-settings').innerHTML = ICONS.settings;
  document.getElementById('icon-fit').innerHTML = ICONS.fit;
  document.getElementById('icon-refresh').innerHTML = ICONS.refresh;
  document.getElementById('modal-search-icon').innerHTML = ICONS.search;

  document.querySelectorAll('.close-icon-slot').forEach((slot) => {
    slot.innerHTML = ICONS.close;
  });

  function closeAllModals() {
    modalBackdrop.classList.add('hidden');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    modalSearch.classList.add('hidden');
    modalIndicators.classList.add('hidden');
    modalSettings.classList.add('hidden');
  }

  function openModal(targetModal) {
    modalSearch.classList.add('hidden');
    modalIndicators.classList.add('hidden');
    modalSettings.classList.add('hidden');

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
  const tfDropdownMenu = document.getElementById('tf-dropdown-menu');
  const tfCustomBtn = document.getElementById('tf-custom-btn');

  function closeTfMenu() {
    tfDropdownMenu.classList.add('hidden');
    btnTfMenu.setAttribute('aria-expanded', 'false');
  }

  function positionPopover(triggerEl, menuEl, menuWidth) {
    const rect = triggerEl.getBoundingClientRect();
    const top = Math.min(rect.bottom + 6, window.innerHeight - 320);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 10));
    menuEl.style.top = `${Math.max(52, top)}px`;
    menuEl.style.left = `${left}px`;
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

    wrap.appendChild(btn);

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
        if (activeTimeframe === value) {
          callbacks.onChangeTimeframe('1d');
        } else {
          renderTimeframeDropdown(activeTimeframe);
        }
      });
      wrap.appendChild(delBtn);
    }

    return wrap;
  }

  function renderTimeframeDropdown(currentInterval) {
    tfDropdownMenu.innerHTML = '';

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

  btnTfMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    closeChartTypeMenu();
    const isHidden = tfDropdownMenu.classList.contains('hidden');
    if (isHidden) {
      renderTimeframeDropdown(activeTimeframe);
      positionPopover(btnTfMenu, tfDropdownMenu, 254);
      tfDropdownMenu.classList.remove('hidden');
      btnTfMenu.setAttribute('aria-expanded', 'true');
    } else {
      closeTfMenu();
    }
  });

  function updateTimeframeUI(interval) {
    activeTimeframe = interval;
    const isQuick = QUICK_TF_SET.has(interval);
    if (isQuick) {
      tfCustomBtn.classList.add('hidden');
      tfCustomBtn.setAttribute('data-tf', '');
      tfCustomBtn.textContent = '';
    } else {
      tfCustomBtn.classList.remove('hidden');
      tfCustomBtn.setAttribute('data-tf', interval);
      tfCustomBtn.textContent = formatTimeframeCode(interval);
    }

    document.querySelectorAll('.tf-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tf') === interval);
    });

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

  btnChartType.addEventListener('click', (e) => {
    e.stopPropagation();
    closeTfMenu();
    const isHidden = chartTypeMenu.classList.contains('hidden');
    if (isHidden) {
      positionPopover(btnChartType, chartTypeMenu, 188);
      chartTypeMenu.classList.remove('hidden');
      btnChartType.setAttribute('aria-expanded', 'true');
    } else {
      closeChartTypeMenu();
    }
  });

  document.addEventListener('click', (e) => {
    if (!chartTypeMenu.contains(e.target) && !btnChartType.contains(e.target)) {
      closeChartTypeMenu();
    }
    if (!tfDropdownMenu.contains(e.target) && !btnTfMenu.contains(e.target)) {
      closeTfMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllModals();
      closeChartTypeMenu();
      closeTfMenu();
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
      candlesticks: 'Candles',
      heikin_ashi: 'Heikin Ashi',
    };
    document.getElementById('chart-type-label').textContent = labelMap[chartType] || 'Renko';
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

      const sym = document.createElement('span');
      sym.className = 'search-row-symbol';
      sym.textContent = item.symbol;

      const name = document.createElement('span');
      name.className = 'search-row-name';
      name.textContent = item.name;

      left.appendChild(sym);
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
  // Indicators Modal (Shared Timeframes + Inline Custom Interval support)
  // =========================================================================
  function openIndicatorsModal(activeIndicators) {
    openModal(modalIndicators);
    indicatorsBodyEl.innerHTML = '';

    for (const def of AVAILABLE_INDICATORS) {
      const instance = activeIndicators.find((i) => i.id === def.id);
      const isEnabled = Boolean(instance);
      const params = instance ? { ...def.defaultParams, ...instance.params } : { ...def.defaultParams };

      const card = document.createElement('div');
      card.className = 'setting-card';

      const head = document.createElement('div');
      head.className = 'setting-row-head';

      const info = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'setting-title';
      title.textContent = def.name;
      const desc = document.createElement('div');
      desc.className = 'setting-desc';
      desc.textContent = def.description;
      info.appendChild(title);
      info.appendChild(desc);

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = `toggle-switch ${isEnabled ? 'on' : ''}`;
      toggleBtn.setAttribute('aria-pressed', String(isEnabled));
      toggleBtn.setAttribute('aria-label', `Toggle ${def.name}`);
      const knob = document.createElement('span');
      knob.className = 'toggle-knob';
      toggleBtn.appendChild(knob);

      toggleBtn.addEventListener('click', async () => {
        await callbacks.onToggleIndicator(def.id);
        openIndicatorsModal(callbacks.getActiveIndicators());
      });

      head.appendChild(info);
      head.appendChild(toggleBtn);
      card.appendChild(head);

      if (isEnabled && Array.isArray(def.paramSchema)) {
        const indResult = callbacks.getIndicatorResult?.(def.id);
        const resultInfo = indResult?.renkoInfo;
        if (
          def.id === 'supertrend' &&
          resultInfo &&
          Number.isFinite(resultInfo.boxSize) &&
          resultInfo.boxSize > 0
        ) {
          const banner = document.createElement('div');
          banner.className = 'info-banner';
          if (resultInfo.boxMode === 'fixed') {
            banner.textContent = `Supertrend Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (Fixed)`;
          } else if (resultInfo.boxMode === 'pct_ltp') {
            banner.textContent = `Supertrend Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (${resultInfo.pctValue}% LTP)`;
          } else if (resultInfo.boxMode === 'pct_compounding') {
            banner.textContent = `Supertrend Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (${resultInfo.pctValue}% Compounding)`;
          } else {
            banner.textContent = `Supertrend Renko Brick Size: ${formatPrice(resultInfo.boxSize)} (ATR ${resultInfo.atrLength})`;
          }
          card.appendChild(banner);
        }

        const kisInfo = indResult?.kisInfo;
        if (def.id === 'keep_it_simple' && kisInfo) {
          const banner = document.createElement('div');
          banner.className = 'info-banner';
          const parts = [`Method: ${kisInfo.stepMode}`];
          if (Number.isFinite(kisInfo.brickSize)) {
            parts.push(`Step Size: ${formatPrice(kisInfo.brickSize)}`);
          }
          if (Number.isFinite(kisInfo.dailyATR)) {
            parts.push(`Daily ATR: ${formatPrice(kisInfo.dailyATR)}`);
          }
          if (!kisInfo.intradayOk) {
            parts.push('Intraday zones active on 1m–4h charts');
          }
          banner.textContent = parts.join('  ·  ');
          card.appendChild(banner);
        }

        const inputRefs = {};
        const fieldWraps = {};

        function syncConditionalFields() {
          for (const entry of Object.values(fieldWraps)) {
            if (!entry.showWhen) continue;
            const controller = inputRefs[entry.showWhen.key];
            const currentVal = controller ? controller.value : params[entry.showWhen.key];
            const matches = Array.isArray(entry.showWhen.in)
              ? entry.showWhen.in.includes(currentVal)
              : currentVal === entry.showWhen.equals;
            entry.wrap.classList.toggle('hidden', !matches);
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
              const opts =
                typeof field.options === 'function' ? field.options() : field.options || [];
              for (const opt of opts) {
                const optEl = document.createElement('option');
                optEl.value = opt.value;
                optEl.textContent = opt.label;
                sel.appendChild(optEl);
              }
              sel.value = String(selectedVal ?? 'chart');
            }

            populateSelectOptions(params[field.key]);
            sel.addEventListener('change', syncConditionalFields);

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
            const span = document.createElement('span');
            span.textContent = field.label;

            inputRefs[field.key] = chk;
            lbl.appendChild(chk);
            lbl.appendChild(span);
            targetExtras.push(lbl);
          }
        }

        const hasGroups = def.paramSchema.some((f) => Boolean(f.group));
        if (hasGroups) {
          const groupOrder = [];
          const groupMap = new Map();
          for (const field of def.paramSchema) {
            const gName = field.group || 'General';
            if (!groupMap.has(gName)) {
              groupMap.set(gName, []);
              groupOrder.push(gName);
            }
            groupMap.get(gName).push(field);
          }

          groupOrder.forEach((gName, gIdx) => {
            const details = document.createElement('details');
            details.className = 'ind-group-details';
            if (gIdx < 2) details.open = true;

            const summary = document.createElement('summary');
            summary.className = 'ind-group-summary';
            summary.textContent = gName;
            details.appendChild(summary);

            const body = document.createElement('div');
            body.className = 'ind-group-body';

            const groupExtras = [];
            const groupGrid = document.createElement('div');
            groupGrid.className = 'form-grid';

            for (const field of groupMap.get(gName)) {
              renderFieldControl(field, groupGrid, groupExtras);
            }

            for (const blk of groupExtras) body.appendChild(blk);
            if (groupGrid.children.length > 0) body.appendChild(groupGrid);
            details.appendChild(body);
            card.appendChild(details);
          });
        } else {
          const grid = document.createElement('div');
          grid.className = 'form-grid';
          const extraBlocks = [];
          for (const field of def.paramSchema) {
            renderFieldControl(field, grid, extraBlocks);
          }
          card.appendChild(grid);
          for (const blk of extraBlocks) {
            card.appendChild(blk);
          }
        }

        syncConditionalFields();

        const footer = document.createElement('div');
        footer.className = 'sheet-footer';

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'secondary-btn';
        resetBtn.textContent = 'Reset Default';
        resetBtn.addEventListener('click', () => {
          callbacks.onUpdateIndicatorParams(def.id, { ...def.defaultParams });
          closeAllModals();
        });

        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'primary-btn';
        applyBtn.textContent = 'Apply';
        applyBtn.addEventListener('click', () => {
          const updatedParams = {};
          for (const field of def.paramSchema) {
            const el = inputRefs[field.key];
            if (!el) continue;
            if (field.type === 'number') {
              const num = Number(el.value);
              const minVal = field.min ?? -Infinity;
              const maxVal = field.max ?? Infinity;
              updatedParams[field.key] = Number.isFinite(num)
                ? Math.max(minVal, Math.min(maxVal, num))
                : def.defaultParams[field.key];
            } else if (field.type === 'select' || field.type === 'timeframe' || field.type === 'color') {
              updatedParams[field.key] = el.value;
            } else if (field.type === 'boolean') {
              updatedParams[field.key] = el.checked;
            }
          }
          callbacks.onUpdateIndicatorParams(def.id, updatedParams);
          closeAllModals();
        });

        footer.appendChild(resetBtn);
        footer.appendChild(applyBtn);
        card.appendChild(footer);
      }

      indicatorsBodyEl.appendChild(card);
    }
  }

  // =========================================================================
  // Chart / Renko Settings Modal
  // =========================================================================
  function openSettingsModal(state) {
    openModal(modalSettings);
    settingsBodyEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'setting-card';

    const title = document.createElement('div');
    title.className = 'setting-title';
    title.textContent = 'Renko Brick Size & Calculation';
    card.appendChild(title);

    const liveAtrInfo = document.createElement('div');
    liveAtrInfo.className = 'info-banner';
    const pctLabel = state.renko.pctValue ?? 0.25;
    if (state.renko.boxMode === 'pct_ltp') {
      liveAtrInfo.textContent =
        `Active Brick Value: ${formatPrice(state.currentBoxSize)} (${pctLabel}% of LTP)  ·  ATR(${state.renko.atrLength}): ${formatPrice(state.currentAtrValue)}`;
    } else if (state.renko.boxMode === 'pct_compounding') {
      liveAtrInfo.textContent =
        `Active Mode: ${pctLabel}% Compounding (Latest step ~${formatPrice(state.currentBoxSize)})  ·  ATR(${state.renko.atrLength}): ${formatPrice(state.currentAtrValue)}`;
    } else if (state.renko.boxMode === 'fixed') {
      liveAtrInfo.textContent =
        `Active Brick Value: ${formatPrice(state.currentBoxSize)} (Fixed)  ·  ATR(${state.renko.atrLength}): ${formatPrice(state.currentAtrValue)}`;
    } else {
      liveAtrInfo.textContent =
        `Active Brick Value: ${formatPrice(state.currentBoxSize)}  ·  Current ATR(${state.renko.atrLength}): ${formatPrice(state.currentAtrValue)}`;
    }
    card.appendChild(liveAtrInfo);

    const explain = document.createElement('div');
    explain.className = 'setting-desc';
    explain.textContent =
      'Choose how Renko bricks are sized: ATR (Wilder ATR), Traditional Fixed Size, Percentage (LTP) for a constant % of latest price, or Percentage (Compounding) where each brick scales by % of the previous brick.';
    card.appendChild(explain);

    const grid = document.createElement('div');
    grid.className = 'form-grid';

    const modeField = document.createElement('div');
    modeField.className = 'form-field';
    const modeLabel = document.createElement('label');
    modeLabel.className = 'form-label';
    modeLabel.textContent = 'Box Size Method';
    const modeSelect = document.createElement('select');
    modeSelect.className = 'form-select';
    modeSelect.innerHTML = `
      <option value="atr">ATR (TradingView Default)</option>
      <option value="fixed">Traditional (Fixed Size)</option>
      <option value="pct_ltp">Percentage (LTP)</option>
      <option value="pct_compounding">Percentage (Compounding)</option>
    `;
    modeSelect.value = state.renko.boxMode;
    modeField.appendChild(modeLabel);
    modeField.appendChild(modeSelect);

    const atrField = document.createElement('div');
    atrField.className = 'form-field';
    const atrLabel = document.createElement('label');
    atrLabel.className = 'form-label';
    atrLabel.textContent = 'ATR Length';
    const atrInput = document.createElement('input');
    atrInput.type = 'number';
    atrInput.className = 'form-input';
    atrInput.min = '1';
    atrInput.max = '100';
    atrInput.step = '1';
    atrInput.value = String(state.renko.atrLength);
    atrField.appendChild(atrLabel);
    atrField.appendChild(atrInput);

    const fixedField = document.createElement('div');
    fixedField.className = 'form-field';
    const fixedLabel = document.createElement('label');
    fixedLabel.className = 'form-label';
    fixedLabel.textContent = 'Fixed Brick Value';
    const fixedInput = document.createElement('input');
    fixedInput.type = 'number';
    fixedInput.className = 'form-input';
    fixedInput.min = '0.01';
    fixedInput.step = 'any';
    fixedInput.value = String(state.renko.fixedBoxSize || state.currentAtrValue || 50);
    fixedField.appendChild(fixedLabel);
    fixedField.appendChild(fixedInput);

    const pctField = document.createElement('div');
    pctField.className = 'form-field';
    const pctLabelEl = document.createElement('label');
    pctLabelEl.className = 'form-label';
    pctLabelEl.textContent = 'Percentage (%)';
    const pctInput = document.createElement('input');
    pctInput.type = 'number';
    pctInput.className = 'form-input';
    pctInput.min = '0.02';
    pctInput.max = '50';
    pctInput.step = '0.05';
    pctInput.value = String(state.renko.pctValue ?? 0.25);
    pctField.appendChild(pctLabelEl);
    pctField.appendChild(pctInput);

    function syncVisibility() {
      const mode = modeSelect.value;
      atrField.classList.toggle('hidden', mode !== 'atr');
      fixedField.classList.toggle('hidden', mode !== 'fixed');
      pctField.classList.toggle('hidden', mode !== 'pct_ltp' && mode !== 'pct_compounding');
    }
    modeSelect.addEventListener('change', syncVisibility);
    syncVisibility();

    grid.appendChild(modeField);
    grid.appendChild(atrField);
    grid.appendChild(fixedField);
    grid.appendChild(pctField);
    card.appendChild(grid);

    const footer = document.createElement('div');
    footer.className = 'sheet-footer';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'secondary-btn';
    resetBtn.textContent = 'Reset Default';
    resetBtn.addEventListener('click', () => {
      callbacks.onUpdateRenkoSettings({
        boxMode: 'atr',
        atrLength: 5,
        fixedBoxSize: state.currentAtrValue || 50,
        pctValue: 0.25,
      });
      closeAllModals();
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'primary-btn';
    saveBtn.textContent = 'Apply Settings';
    saveBtn.addEventListener('click', () => {
      const validModes = new Set(['atr', 'fixed', 'pct_ltp', 'pct_compounding']);
      const selectedMode = validModes.has(modeSelect.value) ? modeSelect.value : 'atr';
      const rawPct = Number(pctInput.value);
      const clampedPct = Number.isFinite(rawPct) ? Math.max(0.02, Math.min(50, rawPct)) : 0.25;
      callbacks.onUpdateRenkoSettings({
        boxMode: selectedMode,
        atrLength: Math.max(1, Math.min(100, Number(atrInput.value) || 5)),
        fixedBoxSize: Math.max(0.01, Number(fixedInput.value) || state.currentAtrValue || 50),
        pctValue: clampedPct,
      });
      closeAllModals();
    });

    footer.appendChild(resetBtn);
    footer.appendChild(saveBtn);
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
    bar,
    activeIndicators,
    indicatorManager,
  }) {
    document.getElementById('topbar-symbol').textContent = meta.symbol;
    document.getElementById('legend-title').textContent = meta.name || meta.symbol;
    document.getElementById('legend-tf').textContent = formatTimeframeCode(interval);
    document.getElementById('legend-exchange').textContent = meta.exchange || 'Yahoo';

    const chartInfoEl = document.getElementById('legend-chart-info');
    if (chartType === 'renko' && renkoInfo) {
      chartInfoEl.classList.remove('hidden');
      if (renkoInfo.boxMode === 'fixed') {
        chartInfoEl.textContent = `Renko · Brick Size: ${formatPrice(renkoInfo.boxSize)} (Fixed)`;
      } else if (renkoInfo.boxMode === 'pct_ltp') {
        chartInfoEl.textContent = `Renko · Brick Size: ${formatPrice(renkoInfo.boxSize)} (${renkoInfo.pctValue ?? 0.25}% LTP)`;
      } else if (renkoInfo.boxMode === 'pct_compounding') {
        chartInfoEl.textContent = `Renko · ${renkoInfo.pctValue ?? 0.25}% Compounding (~${formatPrice(renkoInfo.boxSize)})`;
      } else {
        chartInfoEl.textContent = `Renko · Brick Size: ${formatPrice(renkoInfo.boxSize)} (ATR ${renkoInfo.atrLength})`;
      }
    } else if (chartType === 'heikin_ashi') {
      chartInfoEl.classList.remove('hidden');
      chartInfoEl.textContent = 'Heikin Ashi';
    } else {
      chartInfoEl.classList.add('hidden');
      chartInfoEl.textContent = '';
    }

    const priceWrap = document.getElementById('legend-price-wrap');
    priceWrap.innerHTML = '';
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
    }

    const ohlcRow = document.getElementById('legend-ohlc');
    ohlcRow.innerHTML = '';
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
    }

    const indList = document.getElementById('legend-indicators');
    indList.innerHTML = '';

    for (const instance of activeIndicators) {
      const def = getIndicatorDefinition(instance.id);
      if (!def) continue;

      const row = document.createElement('div');
      row.className = 'indicator-legend-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'indicator-legend-name';
      if (instance.id === 'supertrend') {
        const tf = instance.params.timeframe || 'chart';
        const boxMode = instance.params.renkoBoxMode || 'atr';
        const atrLen = instance.params.renkoAtrLength ?? 5;
        const pctVal = instance.params.renkoPctValue ?? 0.25;
        const renkoModeTag =
          boxMode === 'fixed'
            ? 'Fixed'
            : boxMode === 'pct_ltp'
              ? `${pctVal}% LTP`
              : boxMode === 'pct_compounding'
                ? `${pctVal}% Comp.`
                : `ATR ${atrLen}`;
        const tfTag =
          tf === 'chart'
            ? `Renko ${renkoModeTag}`
            : `${formatTimeframeCode(tf)} Renko ${renkoModeTag}`;
        nameEl.textContent = `${def.shortName} (${instance.params.period}, ${instance.params.multiplier} · ${tfTag})`;
      } else if (instance.id === 'keep_it_simple') {
        nameEl.textContent = `${def.shortName} (${instance.params.stepMode || 'Daily ATR %'})`;
      } else {
        nameEl.textContent = def.shortName;
      }
      row.appendChild(nameEl);

      const valInfo = instance.visible
        ? indicatorManager.getLegendValue(instance.id, bar?.time)
        : null;

      if (valInfo && Number.isFinite(valInfo.value)) {
        const valEl = document.createElement('span');
        valEl.className = `indicator-legend-val ${valInfo.direction === 1 ? 'val-up' : 'val-down'}`;
        valEl.textContent = formatPrice(valInfo.value);
        row.appendChild(valEl);

        const sigEl = document.createElement('span');
        sigEl.className = `indicator-legend-signal ${valInfo.direction === 1 ? 'val-up' : 'val-down'}`;
        sigEl.textContent =
          instance.id === 'keep_it_simple'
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

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = 'legend-mini-btn';
      eyeBtn.title = instance.visible ? 'Hide Indicator' : 'Show Indicator';
      eyeBtn.setAttribute('aria-label', eyeBtn.title);
      eyeBtn.innerHTML = instance.visible ? ICONS.eye : ICONS.eyeOff;
      eyeBtn.addEventListener('click', () => callbacks.onToggleIndicatorVisibility(instance.id));

      const gearBtn = document.createElement('button');
      gearBtn.type = 'button';
      gearBtn.className = 'legend-mini-btn';
      gearBtn.title = 'Indicator Settings';
      gearBtn.setAttribute('aria-label', 'Indicator Settings');
      gearBtn.innerHTML = ICONS.settings;
      gearBtn.addEventListener('click', () =>
        openIndicatorsModal(callbacks.getActiveIndicators())
      );

      actions.appendChild(eyeBtn);
      actions.appendChild(gearBtn);
      row.appendChild(actions);

      indList.appendChild(row);
    }
  }

  function updateThemeIcon(theme) {
    const iconEl = document.getElementById('icon-theme');
    iconEl.innerHTML = theme === 'dark' ? ICONS.sun : ICONS.moon;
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
    head.textContent = 'ELITE SHIKHAR';
    dashEl.appendChild(head);

    const table = document.createElement('table');
    table.className = 'kis-dash-table';

    const dir = dashboardData.stepDirection || 0;
    const currentSuffix = dir === 1 ? ' (Call)' : dir === -1 ? ' (Put)' : '';
    const upSuffix = dir === 1 ? ' (Target)' : dir === -1 ? ' (SL)' : '';
    const downSuffix = dir === 1 ? ' (SL)' : dir === -1 ? ' (Target)' : '';

    const rows = [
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

  return {
    openSearchModal,
    openIndicatorsModal,
    openSettingsModal,
    updateTimeframeUI,
    updateChartTypeUI,
    updateLegend,
    updateDashboard,
    updateThemeIcon,
    setLoading,
    setError,
  };
}
