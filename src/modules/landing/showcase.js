import { drawRoundedRect, sizeCanvas } from './canvas.js';
import { THEME_PRESETS, computeEma, computeRsi, formatNum, getSymbolData } from './mockData.js';

function getLodTier(val) {
  if (val < 30) return { id: 'candles', name: 'Candlesticks', bars: 44, note: 'Macro session view · 44 bars visible' };
  if (val < 60) return { id: 'svp', name: 'Session Volume Profile', bars: 28, note: 'Mid zoom · 28 bars + POC histogram' };
  if (val < 85) return { id: 'footprint', name: 'Volume Footprint', bars: 12, note: 'Intraday zoom · 12 bars + bid/ask split' };
  return { id: 'exochart', name: 'Exochart', bars: 6, note: 'Micro zoom · 6 wide bars + POC & imbalances' };
}

export function createShowcase({ isActive = () => true } = {}) {
  const stageEl = document.getElementById('lp-why-stage');
  const replaySeries = getSymbolData('NIFTY').candles.slice(-60);

  let activeChapter = 'lod';
  let lodValue = 18;
  let replayIndex = 34;
  let replaySpeed = 1;
  let replayPlaying = false;
  let replayTimer = null;
  let activeThemePreset = 'obsidian';
  let chapterLockUntil = 0;

  const indState = { zones: true, smartEma: true, reversals: true, rsi: true };

  function syncReplayPlayBtn() {
    const btn = document.getElementById('lp-replay-play');
    if (!btn) return;
    btn.textContent = replayPlaying ? 'Pause' : 'Play';
    btn.setAttribute('aria-pressed', replayPlaying ? 'true' : 'false');
  }

  function stopReplay() {
    if (replayTimer) {
      clearInterval(replayTimer);
      replayTimer = null;
    }
    if (replayPlaying) {
      replayPlaying = false;
      syncReplayPlayBtn();
    }
  }

  function drawLod() {
    const sized = sizeCanvas(document.getElementById('lp-lod-canvas'));
    if (!sized) return;
    const { ctx, w, h } = sized;
    const tier = getLodTier(lodValue);
    const { cfg, candles } = getSymbolData('NIFTY');
    const bars = candles.slice(-tier.bars);

    const labelEl = document.getElementById('lp-lod-label');
    const noteEl = document.getElementById('lp-lod-note');
    if (labelEl) labelEl.textContent = tier.name;
    if (noteEl) noteEl.textContent = tier.note;

    document.querySelectorAll('[data-lod-jump]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-lod-jump') === tier.id);
    });

    ctx.fillStyle = '#080d16';
    ctx.fillRect(0, 0, w, h);

    const padX = 16;
    const padY = 20;
    const svpW = tier.id === 'svp' ? 76 : 0;
    const plotW = w - padX * 2 - svpW;
    const plotH = h - padY * 2;
    let minP = Infinity;
    let maxP = -Infinity;
    for (const b of bars) {
      minP = Math.min(minP, b.low);
      maxP = Math.max(maxP, b.high);
    }
    const padP = (maxP - minP) * 0.1 || cfg.volatility;
    minP -= padP;
    maxP += padP;
    const yOf = (p) => padY + ((maxP - p) / (maxP - minP)) * plotH;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    for (let r = 0; r <= 4; r++) {
      const y = padY + (plotH * r) / 4;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
    }

    const step = plotW / bars.length;
    if (tier.id === 'svp') {
      const bins = 18;
      const hist = new Array(bins).fill(0);
      for (const b of bars) {
        const bi = Math.min(bins - 1, Math.max(0, Math.floor(((b.close - minP) / (maxP - minP)) * bins)));
        hist[bi] += b.volume;
      }
      const peak = Math.max(...hist, 1);
      const poc = hist.indexOf(peak);
      const bh = plotH / bins;
      for (let i = 0; i < bins; i++) {
        const len = (hist[i] / peak) * (svpW - 8);
        const y = padY + plotH - (i + 1) * bh + 1;
        ctx.fillStyle = i === poc ? 'rgba(234, 179, 8, 0.78)' : 'rgba(6, 182, 212, 0.34)';
        ctx.fillRect(w - padX - len, y, len, Math.max(2, bh - 2));
      }
    }

    bars.forEach((b, i) => {
      const cx = padX + step * (i + 0.5);
      const up = b.close >= b.open;
      const yO = yOf(b.open);
      const yC = yOf(b.close);
      const yH = yOf(b.high);
      const yL = yOf(b.low);

      if (tier.id === 'footprint' || tier.id === 'exochart') {
        const cw = Math.max(14, step * 0.78);
        const hw = cw / 2;
        if (tier.id === 'exochart') {
          ctx.fillStyle = up ? 'rgba(6, 182, 212, 0.08)' : 'rgba(234, 88, 12, 0.08)';
          ctx.fillRect(cx - hw, yH, cw, Math.max(6, yL - yH));
        }
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.beginPath();
        ctx.moveTo(cx, yH);
        ctx.lineTo(cx, yL);
        ctx.stroke();
        const rh = Math.max(9, (yL - yH) / b.levels.length);
        b.levels.forEach((lv, rIdx) => {
          const ly = yOf(lv.price) - rh / 2;
          const bw = Math.min(hw - 2, (lv.bid / 240) * (hw - 2));
          const aw = Math.min(hw - 2, (lv.ask / 240) * (hw - 2));
          ctx.fillStyle = 'rgba(234, 88, 12, 0.5)';
          ctx.fillRect(cx - bw - 1, ly + 1, bw, Math.max(4, rh - 2));
          ctx.fillStyle = 'rgba(6, 182, 212, 0.54)';
          ctx.fillRect(cx + 1, ly + 1, aw, Math.max(4, rh - 2));
          if (rIdx === b.pocIdx) {
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(cx - hw, ly + 1, cw, Math.max(4, rh - 2));
          }
          if (tier.id === 'exochart' && rh >= 12) {
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.fillStyle = '#f1f5f9';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(lv.bid), cx - 4, ly + rh / 2 + 0.5);
            ctx.textAlign = 'left';
            ctx.fillText(String(lv.ask), cx + 4, ly + rh / 2 + 0.5);
          }
        });
      } else {
        const bw = Math.max(2.5, step * 0.62);
        ctx.strokeStyle = up ? '#06b6d4' : '#ea580c';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, yH);
        ctx.lineTo(cx, yL);
        ctx.stroke();
        ctx.fillStyle = up ? '#06b6d4' : '#ea580c';
        ctx.fillRect(cx - bw / 2, Math.min(yO, yC), bw, Math.max(2, Math.abs(yC - yO)));
      }
    });
  }

  function drawIndicators() {
    const sized = sizeCanvas(document.getElementById('lp-ind-canvas'));
    if (!sized) return;
    const { ctx, w, h } = sized;
    const bars = getSymbolData('BANKNIFTY').renko.slice(-34);

    ctx.fillStyle = '#080d16';
    ctx.fillRect(0, 0, w, h);

    const padX = 16;
    const padTop = 18;
    const rsiH = indState.rsi ? 62 : 0;
    const gap = indState.rsi ? 10 : 0;
    const plotW = w - padX * 2;
    const plotH = h - padTop - 16 - rsiH - gap;

    let minP = Infinity;
    let maxP = -Infinity;
    for (const b of bars) {
      minP = Math.min(minP, b.low);
      maxP = Math.max(maxP, b.high);
    }
    const padP = (maxP - minP) * 0.14;
    minP -= padP;
    maxP += padP;
    const yOf = (p) => padTop + ((maxP - p) / (maxP - minP)) * plotH;
    const step = plotW / bars.length;

    if (indState.zones) {
      const supplyY = yOf(maxP - padP * 1.4);
      const demandY = yOf(minP + padP * 2.4);
      ctx.fillStyle = 'rgba(234, 88, 12, 0.13)';
      ctx.fillRect(padX + plotW * 0.18, supplyY - 10, plotW * 0.82, 20);
      ctx.strokeStyle = 'rgba(234, 88, 12, 0.42)';
      ctx.strokeRect(padX + plotW * 0.18, supplyY - 10, plotW * 0.82, 20);

      ctx.fillStyle = 'rgba(6, 182, 212, 0.13)';
      ctx.fillRect(padX + plotW * 0.08, demandY - 10, plotW * 0.92, 20);
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.42)';
      ctx.strokeRect(padX + plotW * 0.08, demandY - 10, plotW * 0.92, 20);
    }

    bars.forEach((b, i) => {
      const cx = padX + step * (i + 0.5);
      const bw = Math.max(4, step * 0.8);
      const top = Math.min(yOf(b.open), yOf(b.close));
      const bh = Math.max(3, Math.abs(yOf(b.close) - yOf(b.open)));
      ctx.fillStyle = b.up ? 'rgba(6, 182, 212, 0.88)' : 'rgba(234, 88, 12, 0.88)';
      drawRoundedRect(ctx, cx - bw / 2, top, bw, bh, 1.5);
      ctx.fill();

      if (indState.reversals && b.reversed) {
        ctx.fillStyle = b.up ? '#22d3ee' : '#fb923c';
        ctx.beginPath();
        if (b.up) {
          const ty = top + bh + 9;
          ctx.moveTo(cx, ty - 5);
          ctx.lineTo(cx - 4, ty + 2);
          ctx.lineTo(cx + 4, ty + 2);
        } else {
          const ty = top - 9;
          ctx.moveTo(cx, ty + 5);
          ctx.lineTo(cx - 4, ty - 2);
          ctx.lineTo(cx + 4, ty - 2);
        }
        ctx.closePath();
        ctx.fill();
      }
    });

    if (indState.smartEma) {
      const ema = computeEma(bars.map((b) => b.close), 6);
      ctx.lineWidth = 1.8;
      for (let i = 1; i < ema.length; i++) {
        ctx.strokeStyle = ema[i] >= ema[i - 1] ? '#eab308' : '#f97316';
        ctx.beginPath();
        ctx.moveTo(padX + step * (i - 0.5), yOf(ema[i - 1]));
        ctx.lineTo(padX + step * (i + 0.5), yOf(ema[i]));
        ctx.stroke();
      }
    }

    if (indState.rsi) {
      const top = padTop + plotH + gap;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.beginPath();
      ctx.moveTo(padX, top);
      ctx.lineTo(w - padX, top);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.beginPath();
      ctx.moveTo(padX, top + rsiH * 0.28);
      ctx.lineTo(w - padX, top + rsiH * 0.28);
      ctx.moveTo(padX, top + rsiH * 0.72);
      ctx.lineTo(w - padX, top + rsiH * 0.72);
      ctx.stroke();
      ctx.restore();

      const rsi = computeRsi(bars.map((b) => b.close), 8);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      rsi.forEach((v, i) => {
        const x = padX + step * (i + 0.5);
        const y = top + ((100 - v) / 100) * rsiH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.font = '500 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'left';
      ctx.fillText(`RSI (8) · ${rsi[rsi.length - 1].toFixed(1)}`, padX + 4, top + 12);
    }

    const activeCount = Object.values(indState).filter(Boolean).length;
    const countEl = document.getElementById('lp-ind-count');
    if (countEl) countEl.textContent = `${activeCount} active on preview · 32 included in terminal`;
  }

  function drawReplay() {
    const sized = sizeCanvas(document.getElementById('lp-replay-canvas'));
    if (!sized) return;
    const { ctx, w, h } = sized;
    const visible = replaySeries.slice(0, replayIndex);

    const statusEl = document.getElementById('lp-replay-status');
    const scrubEl = document.getElementById('lp-replay-scrub');
    const cur = visible[visible.length - 1];
    if (statusEl && cur) {
      statusEl.textContent = `Bar ${replayIndex} / ${replaySeries.length} · ${cur.label} · ${formatNum(cur.close, 2)}`;
    }
    if (scrubEl && Number(scrubEl.value) !== replayIndex) {
      scrubEl.value = String(replayIndex);
    }

    ctx.fillStyle = '#080d16';
    ctx.fillRect(0, 0, w, h);

    const padX = 16;
    const padY = 20;
    const plotW = w - padX * 2;
    const plotH = h - padY * 2;
    let minP = Infinity;
    let maxP = -Infinity;
    for (const b of replaySeries) {
      minP = Math.min(minP, b.low);
      maxP = Math.max(maxP, b.high);
    }
    const padP = (maxP - minP) * 0.1;
    minP -= padP;
    maxP += padP;
    const yOf = (p) => padY + ((maxP - p) / (maxP - minP)) * plotH;
    const step = plotW / replaySeries.length;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    for (let r = 0; r <= 4; r++) {
      const y = padY + (plotH * r) / 4;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
    }

    const cutX = padX + step * replayIndex;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fillRect(cutX, padY, Math.max(0, w - padX - cutX), plotH);

    visible.forEach((b, i) => {
      const cx = padX + step * (i + 0.5);
      const bw = Math.max(2.5, step * 0.6);
      const up = b.close >= b.open;
      ctx.strokeStyle = up ? '#06b6d4' : '#ea580c';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(cx, yOf(b.high));
      ctx.lineTo(cx, yOf(b.low));
      ctx.stroke();
      ctx.fillStyle = up ? '#06b6d4' : '#ea580c';
      ctx.fillRect(cx - bw / 2, Math.min(yOf(b.open), yOf(b.close)), bw, Math.max(2, Math.abs(yOf(b.close) - yOf(b.open))));
    });

    ctx.save();
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cutX, padY);
    ctx.lineTo(cutX, padY + plotH);
    ctx.stroke();
    ctx.restore();
  }

  function startReplay() {
    if (replayTimer) clearInterval(replayTimer);
    if (replayIndex >= replaySeries.length) replayIndex = 12;
    replayPlaying = true;
    syncReplayPlayBtn();
    const delay = replaySpeed === 4 ? 140 : replaySpeed === 2 ? 280 : 520;
    replayTimer = setInterval(() => {
      if (!isActive() || activeChapter !== 'replay' || document.hidden || replayIndex >= replaySeries.length) {
        stopReplay();
        return;
      }
      replayIndex += 1;
      drawReplay();
    }, delay);
  }

  function drawTheme() {
    const preset = THEME_PRESETS[activeThemePreset] || THEME_PRESETS.obsidian;
    const frame = document.getElementById('lp-theme-frame');
    if (frame) {
      frame.style.setProperty('--prev-bg', preset.bg);
      frame.style.setProperty('--prev-surface', preset.surface);
      frame.style.setProperty('--prev-border', preset.border);
      frame.style.setProperty('--prev-text', preset.text);
      frame.style.setProperty('--prev-muted', preset.muted);
      frame.style.setProperty('--prev-accent', preset.accent);
    }
    const labelEl = document.getElementById('lp-theme-active-name');
    if (labelEl) labelEl.textContent = `${preset.name} · ${preset.mode}`;

    const sized = sizeCanvas(document.getElementById('lp-theme-canvas'));
    if (!sized) return;
    const { ctx, w, h } = sized;
    const bars = getSymbolData('XAUUSD').candles.slice(-28);

    ctx.fillStyle = preset.bg;
    ctx.fillRect(0, 0, w, h);

    const padX = 12;
    const padY = 14;
    const plotW = w - padX * 2;
    const plotH = h - padY * 2;
    let minP = Infinity;
    let maxP = -Infinity;
    for (const b of bars) {
      minP = Math.min(minP, b.low);
      maxP = Math.max(maxP, b.high);
    }
    const padP = (maxP - minP) * 0.12;
    minP -= padP;
    maxP += padP;
    const yOf = (p) => padY + ((maxP - p) / (maxP - minP)) * plotH;
    const step = plotW / bars.length;

    ctx.strokeStyle = preset.grid;
    for (let r = 0; r <= 3; r++) {
      const y = padY + (plotH * r) / 3;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
    }

    const ema = computeEma(bars.map((b) => b.close), 8);
    ctx.strokeStyle = preset.accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ema.forEach((v, i) => {
      const x = padX + step * (i + 0.5);
      const y = yOf(v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    bars.forEach((b, i) => {
      const cx = padX + step * (i + 0.5);
      const bw = Math.max(3, step * 0.62);
      const up = b.close >= b.open;
      ctx.strokeStyle = up ? preset.up : preset.down;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, yOf(b.high));
      ctx.lineTo(cx, yOf(b.low));
      ctx.stroke();
      ctx.fillStyle = up ? preset.up : preset.down;
      ctx.fillRect(cx - bw / 2, Math.min(yOf(b.open), yOf(b.close)), bw, Math.max(2, Math.abs(yOf(b.close) - yOf(b.open))));
    });
  }

  function drawActive() {
    if (!isActive()) return;
    if (activeChapter === 'lod') drawLod();
    else if (activeChapter === 'indicators') drawIndicators();
    else if (activeChapter === 'replay') drawReplay();
    else if (activeChapter === 'themes') drawTheme();
  }

  function setActiveChapter(id, { fromClick = false } = {}) {
    if (!id) return;
    if (fromClick) chapterLockUntil = performance.now() + 900;
    if (activeChapter === id && !fromClick) return;
    if (activeChapter === 'replay' && id !== 'replay') stopReplay();
    activeChapter = id;

    document.querySelectorAll('[data-chapter]').forEach((btn) => {
      const match = btn.getAttribute('data-chapter') === id;
      btn.classList.toggle('is-active', match);
      btn.setAttribute('aria-pressed', match ? 'true' : 'false');
    });

    document.querySelectorAll('[data-stage-panel]').forEach((panel) => {
      panel.classList.toggle('hidden', panel.getAttribute('data-stage-panel') !== id);
    });

    requestAnimationFrame(() => drawActive());
  }

  function mount() {
    document.querySelectorAll('[data-chapter]').forEach((btn) => {
      btn.addEventListener('click', () => setActiveChapter(btn.getAttribute('data-chapter'), { fromClick: true }));
    });

    const lodSlider = document.getElementById('lp-lod-slider');
    lodSlider?.addEventListener('input', () => {
      lodValue = Number(lodSlider.value);
      drawLod();
    });

    const lodTargets = { candles: 14, svp: 45, footprint: 72, exochart: 94 };
    document.querySelectorAll('[data-lod-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-lod-jump');
        if (key in lodTargets) {
          lodValue = lodTargets[key];
          if (lodSlider) lodSlider.value = String(lodValue);
          drawLod();
        }
      });
    });

    document.querySelectorAll('[data-ind-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-ind-toggle');
        if (!key || !(key in indState)) return;
        indState[key] = !indState[key];
        btn.classList.toggle('is-active', indState[key]);
        btn.setAttribute('aria-pressed', indState[key] ? 'true' : 'false');
        drawIndicators();
      });
    });

    document.getElementById('lp-replay-play')?.addEventListener('click', () => {
      if (replayPlaying) stopReplay();
      else startReplay();
    });
    document.getElementById('lp-replay-back')?.addEventListener('click', () => {
      stopReplay();
      replayIndex = Math.max(8, replayIndex - 1);
      drawReplay();
    });
    document.getElementById('lp-replay-fwd')?.addEventListener('click', () => {
      stopReplay();
      replayIndex = Math.min(replaySeries.length, replayIndex + 1);
      drawReplay();
    });
    document.getElementById('lp-replay-reset')?.addEventListener('click', () => {
      stopReplay();
      replayIndex = 24;
      drawReplay();
    });
    document.getElementById('lp-replay-speed')?.addEventListener('click', (e) => {
      replaySpeed = replaySpeed === 1 ? 2 : replaySpeed === 2 ? 4 : 1;
      e.currentTarget.textContent = `${replaySpeed}x`;
      if (replayPlaying) startReplay();
    });
    document.getElementById('lp-replay-scrub')?.addEventListener('input', (e) => {
      stopReplay();
      replayIndex = Math.min(replaySeries.length, Math.max(8, Number(e.currentTarget.value)));
      drawReplay();
    });

    document.querySelectorAll('[data-theme-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-theme-preset');
        if (!key || !(key in THEME_PRESETS)) return;
        activeThemePreset = key;
        document.querySelectorAll('[data-theme-preset]').forEach((b) => {
          const active = b.getAttribute('data-theme-preset') === key;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        drawTheme();
      });
    });

    if (typeof IntersectionObserver !== 'undefined') {
      const chapterObserver = new IntersectionObserver(
        (entries) => {
          if (!isActive() || window.innerWidth < 960 || performance.now() < chapterLockUntil) return;
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const id = entry.target.getAttribute('data-chapter');
              if (id) setActiveChapter(id);
              break;
            }
          }
        },
        { rootMargin: '-34% 0px -48% 0px', threshold: 0.1 }
      );
      document.querySelectorAll('[data-chapter]').forEach((btn) => chapterObserver.observe(btn));
    }
  }

  return { stageEl, mount, drawActive, stopReplay };
}
