import { drawRoundedRect, sizeCanvas } from './canvas.js';
import { THEME_PRESETS, computeEma, formatNum, getSymbolData } from './mockData.js';
import { hasWebGLSupport } from '../../core/motion3d.js';

export function createHeroPreview({ reducedMotion = false, isActive = () => true } = {}) {
  const canvas = document.getElementById('lp-hero-canvas');
  const stageEl = document.querySelector('.lp-preview-stage');
  const frameEl = document.querySelector('.lp-preview-frame');
  const host3d = document.getElementById('lp-hero-3d-host');
  const wrap3d = document.getElementById('lp-hero-3d-wrap');
  const metaEl = document.getElementById('lp-hero-meta');
  const priceEl = document.getElementById('lp-hero-price');
  const ohlcEl = document.getElementById('lp-hero-ohlc');

  const webglReady = hasWebGLSupport();

  const state = {
    symbol: 'NIFTY',
    mode: webglReady ? 'stage3d' : 'renko',
    smartEma: true,
    ema200: true,
    cpr: false,
    hoverIdx: -1,
    progress: reducedMotion ? 1 : 0,
    style3d: 'candles',
    preset3d: 'hero',
    orbit3d: true,
  };

  let animRaf = 0;
  let scene3d = null;
  let scene3dLoading = null;
  let isVisible = false;

  function getBars() {
    const { cfg, candles, renko } = getSymbolData(state.symbol);
    if (state.mode === 'stage3d') {
      return state.style3d === 'renko'
        ? { cfg, bars: renko, isRenko: true }
        : { cfg, bars: candles.slice(-52), isRenko: false };
    }
    if (state.mode === 'renko') return { cfg, bars: renko, isRenko: true };
    if (state.mode === 'footprint') return { cfg, bars: candles.slice(-14), isRenko: false };
    if (state.mode === 'svp') return { cfg, bars: candles.slice(-36), isRenko: false };
    return { cfg, bars: candles.slice(-46), isRenko: false };
  }

  function updateReadout(cfg, bars, idx, overrideBar = null) {
    if (!bars.length) return;
    const active = overrideBar || (idx >= 0 && idx < bars.length ? bars[idx] : bars[bars.length - 1]);
    const first = bars[0];
    const diff = active.close - first.open;
    const pct = (diff / first.open) * 100;
    const sign = diff >= 0 ? '+' : '';

    if (metaEl) {
      const modeNames = {
        stage3d: '3D Stage',
        renko: 'Clean Blocks',
        candles: 'Price Bars',
        footprint: 'Buy vs Sell',
        svp: 'Busy Zones',
      };
      metaEl.textContent = `${cfg.exchange} · ${cfg.timeframe} · ${modeNames[state.mode] || 'Clean Blocks'}`;
    }

    if (priceEl) {
      priceEl.textContent = `${formatNum(active.close, cfg.decimals)}  ${sign}${formatNum(diff, cfg.decimals)} (${sign}${pct.toFixed(2)}%)`;
      priceEl.classList.toggle('is-up', diff >= 0);
      priceEl.classList.toggle('is-down', diff < 0);
    }

    if (ohlcEl) {
      ohlcEl.textContent = `Open ${formatNum(active.open, cfg.decimals)}   High ${formatNum(active.high, cfg.decimals)}   Low ${formatNum(active.low, cfg.decimals)}   Close ${formatNum(active.close, cfg.decimals)}`;
    }
  }

  function syncModeClasses() {
    const is3d = state.mode === 'stage3d' && webglReady;
    stageEl?.classList.toggle('is-3d', is3d);
    frameEl?.classList.toggle('is-tilt-disabled', is3d);
    wrap3d?.classList.toggle('hidden', !is3d);
  }

  function sync3dDockUI() {
    document.querySelectorAll('[data-lp3d-style]').forEach((btn) => {
      const active = btn.getAttribute('data-lp3d-style') === state.style3d;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-lp3d-cam]').forEach((btn) => {
      const active = btn.getAttribute('data-lp3d-cam') === state.preset3d;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const orbitBtn = document.querySelector('[data-lp3d-orbit]');
    if (orbitBtn) {
      orbitBtn.classList.toggle('is-active', state.orbit3d);
      orbitBtn.setAttribute('aria-pressed', state.orbit3d ? 'true' : 'false');
    }
  }

  function pushDataTo3d(animate = true) {
    const { cfg, bars } = getBars();
    updateReadout(cfg, bars, -1);
    if (!scene3d) return;
    scene3d.setOverlays({
      trend: state.smartEma,
      volume: state.ema200,
      levels: state.cpr,
    });
    scene3d.setData(bars, {
      decimals: cfg.decimals,
      style: state.style3d,
      key: `${state.symbol}::${state.style3d}`,
      animate,
    });
  }

  async function ensureScene3d() {
    if (!webglReady || !host3d) return null;
    if (scene3d) return scene3d;
    if (scene3dLoading) return scene3dLoading;

    scene3dLoading = import('../chart3d/chart3dScene.js')
      .then(({ createChart3DScene }) => {
        if (!host3d) return null;
        scene3d = createChart3DScene(host3d, {
          themeMode: 'landing',
          initialStyle: state.style3d,
          initialPreset: state.preset3d,
          autoOrbit: state.orbit3d,
          onHoverBar(bar) {
            const { cfg, bars } = getBars();
            updateReadout(cfg, bars, -1, bar || null);
          },
          onContextLost() {
            if (state.mode === 'stage3d') {
              setMode('renko');
            }
          },
        });
        if (scene3d?.isSoftwareGl) {
          state.orbit3d = false;
          sync3dDockUI();
        }
        pushDataTo3d(true);
        return scene3d;
      })
      .catch(() => null)
      .finally(() => {
        scene3dLoading = null;
      });
    return scene3dLoading;
  }

  async function sync3dPlayback(animate = false) {
    const shouldRun = isActive() && isVisible && state.mode === 'stage3d' && webglReady;
    if (!shouldRun) {
      scene3d?.stop();
      return;
    }
    const ctrl = await ensureScene3d();
    if (!ctrl || !isActive() || !isVisible || state.mode !== 'stage3d') return;
    if (animate) pushDataTo3d(true);
    ctrl.resize();
    ctrl.start();
  }

  function setMode(mode) {
    const resolved = mode === 'stage3d' && !webglReady ? 'renko' : mode;
    if (!resolved || state.mode === resolved) return;
    state.mode = resolved;
    state.hoverIdx = -1;
    document.querySelectorAll('[data-hero-mode]').forEach((b) => {
      const active = b.getAttribute('data-hero-mode') === resolved;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    syncModeClasses();
    triggerEntrance();
  }

  function draw() {
    if (state.mode === 'stage3d' && webglReady) {
      scene3d?.resize();
      return;
    }
    const sized = sizeCanvas(canvas);
    if (!sized) return;
    const { ctx, w, h } = sized;
    const { cfg, bars, isRenko } = getBars();
    if (!bars.length) return;

    const palette = THEME_PRESETS.obsidian;
    ctx.fillStyle = '#090e18';
    ctx.fillRect(0, 0, w, h);

    const padLeft = w < 520 ? 10 : 18;
    const padRight = w < 520 ? 58 : 74;
    const padTop = w < 520 ? 48 : 50;
    const padBottom = 28;
    const plotW = Math.max(40, w - padLeft - padRight);
    const plotH = Math.max(40, h - padTop - padBottom);
    const svpReserve = state.mode === 'svp' ? Math.min(115, plotW * 0.24) : 0;
    const seriesW = plotW - svpReserve - 8;

    const closes = bars.map((b) => b.close);
    const emaFast = computeEma(closes, 7);
    const emaSlow = computeEma(closes, 22);
    const bandWidth = isRenko ? cfg.brick * 1.35 : cfg.volatility * 1.45;

    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = 0; i < bars.length; i++) {
      minP = Math.min(minP, bars[i].low);
      maxP = Math.max(maxP, bars[i].high);
      if (state.ema200) {
        minP = Math.min(minP, emaSlow[i] - bandWidth);
        maxP = Math.max(maxP, emaSlow[i] + bandWidth);
      }
    }
    const padP = (maxP - minP) * 0.11 || cfg.volatility;
    minP -= padP;
    maxP += padP;
    const priceToY = (p) => padTop + ((maxP - p) / (maxP - minP)) * plotH;
    const axisDecimals = cfg.decimals > 1 && w < 440 ? 0 : cfg.decimals;

    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (let r = 0; r <= 5; r++) {
      const y = padTop + (plotH * r) / 5;
      const p = maxP - ((maxP - minP) * r) / 5;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.075)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();
      ctx.fillStyle = '#7c8ba1';
      ctx.fillText(formatNum(p, axisDecimals), w - padRight + 8, y);
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(w - padRight + 0.5, 0);
    ctx.lineTo(w - padRight + 0.5, h);
    ctx.moveTo(0, h - padBottom + 0.5);
    ctx.lineTo(w, h - padBottom + 0.5);
    ctx.stroke();

    const stepX = seriesW / bars.length;
    const barCenterX = (i) => padLeft + stepX * (i + 0.5);
    const revealCount = Math.max(2, Math.ceil(bars.length * state.progress));

    if (state.cpr) {
      const pivot = maxP * 0.45 + minP * 0.55;
      const halfSpread = (maxP - minP) * 0.045;
      const cprLevels = [
        { p: pivot + halfSpread, label: 'High Zone' },
        { p: pivot, label: 'Mid Line' },
        { p: pivot - halfSpread, label: 'Low Zone' },
      ];
      ctx.save();
      ctx.setLineDash([4, 4]);
      cprLevels.forEach((lv, idx) => {
        const y = priceToY(lv.p);
        ctx.strokeStyle = idx === 1 ? 'rgba(234, 179, 8, 0.52)' : 'rgba(148, 163, 184, 0.34)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(w - padRight, y);
        ctx.stroke();
        ctx.fillStyle = idx === 1 ? '#eab308' : '#8b9bb2';
        ctx.font = '500 9.5px "JetBrains Mono", monospace';
        ctx.fillText(lv.label, padLeft + 4, y - 8);
      });
      ctx.restore();
    }

    if (state.ema200) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < revealCount; i++) {
        const x = barCenterX(i);
        const y = priceToY(emaSlow[i] + bandWidth);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = revealCount - 1; i >= 0; i--) {
        ctx.lineTo(barCenterX(i), priceToY(emaSlow[i] - bandWidth));
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(234, 179, 8, 0.08)';
      ctx.fill();

      ctx.strokeStyle = 'rgba(234, 179, 8, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i < revealCount; i++) {
        const x = barCenterX(i);
        const y = priceToY(emaSlow[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (state.mode === 'candles' || state.mode === 'svp') {
      const maxVol = Math.max(...bars.map((b) => b.volume || 1));
      const volH = plotH * 0.16;
      for (let i = 0; i < revealCount; i++) {
        const b = bars[i];
        const vh = ((b.volume || 0) / maxVol) * volH;
        const bw = Math.max(2, stepX * 0.56);
        ctx.fillStyle = b.close >= b.open ? 'rgba(6, 182, 212, 0.18)' : 'rgba(234, 88, 12, 0.18)';
        ctx.fillRect(barCenterX(i) - bw / 2, padTop + plotH - vh, bw, vh);
      }
    }

    if (state.mode === 'svp') {
      const bins = 22;
      const hist = new Array(bins).fill(0);
      const buyHist = new Array(bins).fill(0);
      for (const b of bars) {
        const bin = Math.min(bins - 1, Math.max(0, Math.floor(((b.close - minP) / (maxP - minP)) * bins)));
        hist[bin] += b.volume || 1000;
        if (b.close >= b.open) buyHist[bin] += b.volume || 1000;
        if (bin > 0) hist[bin - 1] += (b.volume || 1000) * 0.35;
        if (bin < bins - 1) hist[bin + 1] += (b.volume || 1000) * 0.35;
      }
      const peak = Math.max(...hist, 1);
      const pocBin = hist.indexOf(peak);
      const rightEdge = w - padRight - 2;
      const binH = plotH / bins;
      for (let i = 0; i < bins; i++) {
        const y = padTop + plotH - (i + 1) * binH + 1;
        const len = (hist[i] / peak) * (svpReserve - 6) * state.progress;
        const buyRatio = hist[i] > 0 ? Math.min(1, buyHist[i] / hist[i]) : 0.5;
        ctx.fillStyle = i === pocBin ? 'rgba(234, 179, 8, 0.72)' : 'rgba(234, 88, 12, 0.32)';
        ctx.fillRect(rightEdge - len, y, len, Math.max(2, binH - 2));
        if (i !== pocBin) {
          ctx.fillStyle = 'rgba(6, 182, 212, 0.38)';
          ctx.fillRect(rightEdge - len * buyRatio, y, len * buyRatio, Math.max(2, binH - 2));
        }
      }
      const pocY = padTop + plotH - (pocBin + 0.5) * binH;
      ctx.save();
      ctx.strokeStyle = 'rgba(234, 179, 8, 0.75)';
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(padLeft, pocY);
      ctx.lineTo(rightEdge, pocY);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < revealCount; i++) {
      const b = bars[i];
      const cx = barCenterX(i);
      const up = b.close >= b.open;
      const color = up ? palette.up : palette.down;
      const yO = priceToY(b.open);
      const yC = priceToY(b.close);
      const yH = priceToY(b.high);
      const yL = priceToY(b.low);

      if (state.mode === 'footprint') {
        const cellW = Math.max(12, stepX * 0.78);
        const halfW = cellW / 2;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, yH);
        ctx.lineTo(cx, yL);
        ctx.stroke();

        const levels = b.levels || [];
        const rowH = Math.max(8, Math.abs(yL - yH) / Math.max(1, levels.length));
        levels.forEach((lv, rIdx) => {
          const ly = priceToY(lv.price) - rowH / 2;
          const bidW = Math.min(halfW - 2, (lv.bid / 240) * (halfW - 2));
          const askW = Math.min(halfW - 2, (lv.ask / 240) * (halfW - 2));
          ctx.fillStyle = 'rgba(234, 88, 12, 0.42)';
          ctx.fillRect(cx - bidW - 1, ly + 1, bidW, Math.max(4, rowH - 2));
          ctx.fillStyle = 'rgba(6, 182, 212, 0.46)';
          ctx.fillRect(cx + 1, ly + 1, askW, Math.max(4, rowH - 2));
          if (rIdx === b.pocIdx) {
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = 1;
            ctx.strokeRect(cx - halfW, ly + 1, cellW, Math.max(4, rowH - 2));
          }
          if (w >= 640 && rowH >= 11) {
            ctx.font = '500 8.5px "JetBrains Mono", monospace';
            ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
            ctx.textAlign = 'right';
            ctx.fillText(String(lv.bid), cx - 3, ly + rowH / 2 + 0.5);
            ctx.textAlign = 'left';
            ctx.fillText(String(lv.ask), cx + 3, ly + rowH / 2 + 0.5);
          }
        });
        ctx.textAlign = 'left';
      } else if (isRenko) {
        const bw = Math.max(4, stepX * 0.84);
        const top = Math.min(yO, yC);
        const bh = Math.max(3, Math.abs(yC - yO));
        ctx.strokeStyle = up ? 'rgba(6, 182, 212, 0.45)' : 'rgba(234, 88, 12, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, yH);
        ctx.lineTo(cx, yL);
        ctx.stroke();

        ctx.fillStyle = up ? 'rgba(6, 182, 212, 0.88)' : 'rgba(234, 88, 12, 0.88)';
        drawRoundedRect(ctx, cx - bw / 2, top, bw, bh, 1.5);
        ctx.fill();
        ctx.strokeStyle = up ? 'rgba(165, 243, 252, 0.35)' : 'rgba(254, 215, 170, 0.28)';
        ctx.lineWidth = 0.75;
        ctx.stroke();
      } else {
        const bw = Math.max(3, stepX * 0.62);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx, yH);
        ctx.lineTo(cx, yL);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fillRect(cx - bw / 2, Math.min(yO, yC), bw, Math.max(2, Math.abs(yC - yO)));
      }
    }

    if (state.smartEma) {
      ctx.lineWidth = 1.8;
      for (let i = 1; i < revealCount; i++) {
        ctx.strokeStyle = emaFast[i] >= emaFast[i - 1] ? '#22d3ee' : '#fb923c';
        ctx.beginPath();
        ctx.moveTo(barCenterX(i - 1), priceToY(emaFast[i - 1]));
        ctx.lineTo(barCenterX(i), priceToY(emaFast[i]));
        ctx.stroke();
      }
    }

    const tickCount = w < 480 ? 4 : w < 820 ? 5 : 7;
    ctx.fillStyle = '#7c8ba1';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (let t = 0; t < tickCount; t++) {
      const idx = Math.min(bars.length - 1, Math.round((t * (bars.length - 1)) / Math.max(1, tickCount - 1)));
      ctx.fillText(bars[idx].shortLabel, barCenterX(idx), h - padBottom / 2 + 1);
    }

    const lastBar = bars[Math.min(bars.length - 1, revealCount - 1)];
    const lastY = priceToY(lastBar.close);
    ctx.save();
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.55)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padLeft, lastY);
    ctx.lineTo(w - padRight, lastY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#eab308';
    drawRoundedRect(ctx, w - padRight + 4, lastY - 9, padRight - 8, 18, 3);
    ctx.fill();
    ctx.fillStyle = '#080c14';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(formatNum(lastBar.close, axisDecimals), w - padRight + 8, lastY + 0.5);

    if (state.hoverIdx >= 0 && state.hoverIdx < revealCount) {
      const hb = bars[state.hoverIdx];
      const hx = barCenterX(state.hoverIdx);
      const hy = priceToY(hb.close);

      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(hx, padTop - 8);
      ctx.lineTo(hx, h - padBottom);
      ctx.moveTo(padLeft, hy);
      ctx.lineTo(w - padRight, hy);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#e2e8f0';
      drawRoundedRect(ctx, w - padRight + 4, hy - 9, padRight - 8, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#070b12';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(formatNum(hb.close, axisDecimals), w - padRight + 8, hy + 0.5);

      const labelW = 54;
      const lx = Math.min(w - padRight - labelW, Math.max(padLeft, hx - labelW / 2));
      ctx.fillStyle = '#1e293b';
      drawRoundedRect(ctx, lx, h - padBottom + 4, labelW, 19, 3);
      ctx.fill();
      ctx.fillStyle = '#f1f5f9';
      ctx.textAlign = 'center';
      ctx.fillText(hb.shortLabel, lx + labelW / 2, h - padBottom + 14);
    }

    updateReadout(cfg, bars, state.hoverIdx);
  }

  function stop() {
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    scene3d?.stop();
  }

  function setVisible(visible) {
    isVisible = Boolean(visible);
    sync3dPlayback(false);
  }

  function triggerEntrance() {
    stop();
    if (state.mode === 'stage3d' && webglReady) {
      const { cfg, bars } = getBars();
      updateReadout(cfg, bars, -1);
      sync3dPlayback(true);
      return;
    }
    if (reducedMotion) {
      state.progress = 1;
      draw();
      return;
    }
    const start = performance.now();
    const duration = 560;
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      state.progress = 1 - Math.pow(1 - t, 3);
      draw();
      if (t < 1 && isActive()) {
        animRaf = requestAnimationFrame(step);
      } else {
        animRaf = 0;
      }
    };
    animRaf = requestAnimationFrame(step);
  }

  function mount() {
    if (!webglReady) {
      const stageBtn = document.querySelector('[data-hero-mode="stage3d"]');
      if (stageBtn) stageBtn.classList.add('hidden');
      document.querySelectorAll('[data-hero-mode]').forEach((b) => {
        const active = b.getAttribute('data-hero-mode') === state.mode;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    syncModeClasses();
    sync3dDockUI();

    document.querySelectorAll('[data-hero-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-hero-mode');
        if (mode) setMode(mode);
      });
    });

    const symSelect = document.getElementById('lp-hero-symbol');
    symSelect?.addEventListener('change', () => {
      state.symbol = symSelect.value;
      state.hoverIdx = -1;
      triggerEntrance();
    });

    document.querySelectorAll('[data-hero-overlay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-hero-overlay');
        if (!key || !(key in state)) return;
        state[key] = !state[key];
        btn.classList.toggle('is-active', state[key]);
        btn.setAttribute('aria-pressed', state[key] ? 'true' : 'false');
        if (state.mode === 'stage3d' && scene3d) {
          scene3d.setOverlays({
            trend: state.smartEma,
            volume: state.ema200,
            levels: state.cpr,
          });
        } else {
          draw();
        }
      });
    });

    document.querySelectorAll('[data-lp3d-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-lp3d-style');
        if (!next || next === state.style3d) return;
        state.style3d = next;
        sync3dDockUI();
        pushDataTo3d(true);
      });
    });

    document.querySelectorAll('[data-lp3d-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cam = btn.getAttribute('data-lp3d-cam');
        if (!cam) return;
        state.preset3d = cam;
        sync3dDockUI();
        scene3d?.setCameraPreset(cam);
      });
    });

    const orbitBtn = document.querySelector('[data-lp3d-orbit]');
    orbitBtn?.addEventListener('click', () => {
      state.orbit3d = !state.orbit3d;
      scene3d?.setAutoOrbit(state.orbit3d);
      sync3dDockUI();
    });

    const explodeInput = document.getElementById('lp-3d-explode');
    explodeInput?.addEventListener('input', (e) => {
      scene3d?.setExplode(Number(e.currentTarget.value) / 100);
    });

    if (canvas) {
      const updateHover = (clientX) => {
        const rect = canvas.getBoundingClientRect();
        const padLeft = rect.width < 520 ? 10 : 18;
        const padRight = rect.width < 520 ? 58 : 74;
        const plotW = Math.max(40, rect.width - padLeft - padRight);
        const svpReserve = state.mode === 'svp' ? Math.min(115, plotW * 0.24) : 0;
        const seriesW = plotW - svpReserve - 8;
        const relX = clientX - rect.left - padLeft;
        const { bars } = getBars();
        if (relX < 0 || relX > seriesW || !bars.length) {
          if (state.hoverIdx !== -1) {
            state.hoverIdx = -1;
            draw();
          }
          return;
        }
        const idx = Math.min(bars.length - 1, Math.max(0, Math.floor((relX / seriesW) * bars.length)));
        if (idx !== state.hoverIdx) {
          state.hoverIdx = idx;
          draw();
        }
      };

      canvas.addEventListener('pointermove', (e) => updateHover(e.clientX));
      canvas.addEventListener('pointerdown', (e) => updateHover(e.clientX));
      canvas.addEventListener('pointerleave', () => {
        if (state.hoverIdx !== -1) {
          state.hoverIdx = -1;
          draw();
        }
      });
    }
  }

  return { canvas, mount, draw, triggerEntrance, setVisible, stop };
}
