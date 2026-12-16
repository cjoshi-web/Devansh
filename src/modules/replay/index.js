/**
 * TradingView-Style Bar Replay (Backtesting) Controller & Cut-Line Primitive
 */

import { ICONS } from '../../core/icons.js';

const SPEED_OPTIONS = [
  { label: '0.1x', ms: 3000 },
  { label: '0.2x', ms: 2000 },
  { label: '0.3x', ms: 1400 },
  { label: '0.4x', ms: 1100 },
  { label: '0.5x', ms: 900 },
  { label: '1x', ms: 460 },
  { label: '2x', ms: 230 },
  { label: '5x', ms: 105 },
  { label: '10x', ms: 48 },
];

function formatReplayDate(unixSec) {
  if (!Number.isFinite(unixSec)) return '—';
  const d = new Date(unixSec * 1000);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

class ReplayCutPrimitive {
  constructor() {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
    this._hoverX = null;
    this._hoverLabel = '';
    this._active = false;
  }

  attached({ chart, series, requestUpdate }) {
    this._chart = chart;
    this._series = series;
    this._requestUpdate = requestUpdate;
  }

  detached() {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
  }

  setHover(active, x = null, label = '') {
    this._active = Boolean(active);
    this._hoverX = x;
    this._hoverLabel = label;
    if (typeof this._requestUpdate === 'function') {
      this._requestUpdate();
    }
  }

  paneViews() {
    if (!this._active || this._hoverX == null) return [];
    const x = this._hoverX;
    const label = this._hoverLabel;

    return [
      {
        zOrder: () => 'top',
        renderer: () => ({
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const W = mediaSize?.width || 1200;
              const H = mediaSize?.height || 700;
              const clampedX = Math.max(0, Math.min(W, x));

              ctx.save();
              // Dim future region to the right of cut cursor
              ctx.fillStyle = 'rgba(41, 98, 255, 0.11)';
              ctx.fillRect(clampedX, 0, Math.max(0, W - clampedX), H);

              // Vertical blue dashed cut line
              ctx.setLineDash([5, 4]);
              ctx.strokeStyle = '#2962ff';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(clampedX, 0);
              ctx.lineTo(clampedX, H);
              ctx.stroke();
              ctx.setLineDash([]);

              // Top badge
              const text = label ? `Replay from ${label}` : 'Click to start Replay here';
              ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
              const tw = ctx.measureText(text).width + 18;
              const bx = Math.max(8, Math.min(W - tw - 8, clampedX - tw / 2));
              const by = 14;
              ctx.beginPath();
              if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, tw, 24, 999);
              else ctx.rect(bx, by, tw, 24);
              ctx.fillStyle = '#2962ff';
              ctx.fill();

              ctx.fillStyle = '#ffffff';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(text, bx + tw / 2, by + 12.5);

              ctx.restore();
            });
          },
        }),
      },
    ];
  }
}

export function createReplayController({
  replayBarEl,
  replayBtnEl,
  getActivePane,
  onApplyReplayIndex,
  onRestoreLive,
}) {
  const cutPrimitive = new ReplayCutPrimitive();
  let attachedSeries = null;
  let boundContainer = null;

  let isActive = false;
  let isSelectingCut = false;
  let isPlaying = false;
  let speedIdx = 1; // 1x default
  let replayIndex = 0; // Index inside activePane.fullRawCandles
  let playTimer = null;
  let cutPointerDown = null;
  let lastTouchCutTime = 0;
  let replayScrollLocked = false;

  function setReplayScrollEnabled(enabled) {
    const pane = getActivePane?.();
    const chart = pane?.chart;
    if (!chart) return;
    if (enabled && !replayScrollLocked) return;
    if (!enabled && replayScrollLocked) return;
    replayScrollLocked = !enabled;
    chart.applyOptions({
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: enabled,
        horzTouchDrag: enabled,
        vertTouchDrag: enabled,
      },
    });
  }

  // Cache DOM refs inside #replay-bar
  function buildReplayBarDOM() {
    if (!replayBarEl) return;
    replayBarEl.innerHTML = '';

    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'replay-btn replay-jump-btn';
    jumpBtn.title = 'Jump to Bar (Select cut point on chart)';
    jumpBtn.innerHTML = `${ICONS.scissors}<span>Select Bar</span>`;
    jumpBtn.addEventListener('click', () => enterCutSelection());

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'replay-btn replay-icon-btn';
    backBtn.title = 'Step Back (Left Arrow)';
    backBtn.innerHTML = ICONS.stepBack;
    backBtn.addEventListener('click', () => stepBack());

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.id = 'replay-play-btn';
    playBtn.className = 'replay-btn replay-play-btn';
    playBtn.title = 'Play / Pause (Space)';
    playBtn.innerHTML = ICONS.play;
    playBtn.addEventListener('click', () => togglePlay());

    const fwdBtn = document.createElement('button');
    fwdBtn.type = 'button';
    fwdBtn.className = 'replay-btn replay-icon-btn';
    fwdBtn.title = 'Step Forward (Right Arrow)';
    fwdBtn.innerHTML = ICONS.stepForward;
    fwdBtn.addEventListener('click', () => stepForward());

    const speedBtn = document.createElement('button');
    speedBtn.type = 'button';
    speedBtn.id = 'replay-speed-btn';
    speedBtn.className = 'replay-btn replay-speed-btn';
    speedBtn.title = 'Replay Speed';
    speedBtn.textContent = SPEED_OPTIONS[speedIdx].label;
    speedBtn.addEventListener('click', () => {
      speedIdx = (speedIdx + 1) % SPEED_OPTIONS.length;
      speedBtn.textContent = SPEED_OPTIONS[speedIdx].label;
      if (isPlaying) {
        stopTimer();
        startTimer();
      }
    });

    const scrubber = document.createElement('input');
    scrubber.type = 'range';
    scrubber.id = 'replay-scrubber';
    scrubber.className = 'replay-scrubber';
    scrubber.min = '10';
    scrubber.max = '100';
    scrubber.value = '50';
    scrubber.setAttribute('aria-label', 'Replay bar position');
    scrubber.addEventListener('input', () => {
      if (isPlaying) pause();
      const pane = getActivePane?.();
      const total = pane?.fullRawCandles?.length || 0;
      if (total < 15) return;
      replayIndex = Math.max(12, Math.min(total - 1, Number(scrubber.value)));
      applyCurrentCut();
    });

    const infoSpan = document.createElement('span');
    infoSpan.id = 'replay-info-label';
    infoSpan.className = 'replay-info-label';
    infoSpan.textContent = 'Select a bar to begin';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'replay-btn replay-exit-btn';
    closeBtn.title = 'Exit Bar Replay';
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', () => exitReplay());

    replayBarEl.appendChild(jumpBtn);
    replayBarEl.appendChild(backBtn);
    replayBarEl.appendChild(playBtn);
    replayBarEl.appendChild(fwdBtn);
    replayBarEl.appendChild(speedBtn);
    replayBarEl.appendChild(scrubber);
    replayBarEl.appendChild(infoSpan);
    replayBarEl.appendChild(closeBtn);
  }

  function updateBarUI() {
    if (!replayBarEl) return;
    replayBtnEl?.classList.toggle('active', isActive || isSelectingCut);

    if (!isActive && !isSelectingCut) {
      replayBarEl.classList.add('hidden');
      return;
    }
    replayBarEl.classList.remove('hidden');

    const playBtn = document.getElementById('replay-play-btn');
    if (playBtn) {
      playBtn.innerHTML = isPlaying ? ICONS.pause : ICONS.play;
      playBtn.classList.toggle('is-playing', isPlaying);
    }

    const pane = getActivePane?.();
    const total = pane?.fullRawCandles?.length || 0;
    const scrubber = document.getElementById('replay-scrubber');
    const infoEl = document.getElementById('replay-info-label');
    const jumpBtn = replayBarEl.querySelector('.replay-jump-btn');
    jumpBtn?.classList.toggle('active', isSelectingCut);

    if (isSelectingCut) {
      if (infoEl) infoEl.textContent = 'Tap or click any bar to cut';
      if (scrubber && total > 15) {
        scrubber.min = '12';
        scrubber.max = String(total - 1);
        scrubber.value = String(Math.min(total - 1, Math.max(12, replayIndex || Math.floor(total * 0.6))));
      }
      return;
    }

    if (scrubber && total > 15) {
      scrubber.min = '12';
      scrubber.max = String(total - 1);
      scrubber.value = String(replayIndex);
    }

    const curCandle = pane?.fullRawCandles?.[replayIndex];
    const dateStr = curCandle ? formatReplayDate(curCandle.time) : '—';
    if (infoEl) {
      infoEl.textContent = `${dateStr} · ${replayIndex + 1}/${total}`;
    }
  }

  function attachCutPrimitive() {
    const pane = getActivePane?.();
    if (!pane || !pane.mainSeries) return;
    if (attachedSeries && attachedSeries !== pane.mainSeries) {
      try {
        attachedSeries.detachPrimitive(cutPrimitive);
      } catch {
        // Ignore
      }
    }
    try {
      pane.mainSeries.attachPrimitive(cutPrimitive);
      attachedSeries = pane.mainSeries;
    } catch {
      // Ignore
    }

    if (boundContainer !== pane.containerEl) {
      if (boundContainer) {
        boundContainer.removeEventListener('pointerdown', onContainerDown, { capture: true });
        boundContainer.removeEventListener('pointermove', onContainerMove);
        boundContainer.removeEventListener('pointerup', onContainerUp, { capture: true });
        boundContainer.removeEventListener('click', onContainerClick, { capture: true });
      }
      boundContainer = pane.containerEl;
      if (boundContainer) {
        boundContainer.addEventListener('pointerdown', onContainerDown, { capture: true });
        boundContainer.addEventListener('pointermove', onContainerMove);
        boundContainer.addEventListener('pointerup', onContainerUp, { capture: true });
        boundContainer.addEventListener('click', onContainerClick, { capture: true });
      }
    }
  }

  function onContainerMove(e) {
    if (!isSelectingCut) return;
    const pane = getActivePane?.();
    if (!pane?.chart || !pane?.containerEl) return;
    const rect = pane.containerEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const logical = pane.chart.timeScale().coordinateToLogical(x);
    let label = '';
    if (logical != null && pane.renderedBars?.length) {
      const idx = Math.max(0, Math.min(pane.renderedBars.length - 1, Math.round(logical)));
      const b = pane.renderedBars[idx];
      const rt = b ? pane.realTimeMap?.get(b.time) ?? b.realTime ?? b.time : null;
      if (Number.isFinite(rt)) label = formatReplayDate(rt);
    }
    cutPrimitive.setHover(true, x, label);
  }

  function finishCutSelectionAtX(x) {
    const pane = getActivePane?.();
    if (!pane?.chart || !pane?.containerEl || !pane?.fullRawCandles?.length) return;
    const logical = pane.chart.timeScale().coordinateToLogical(x);
    if (logical == null || !pane.renderedBars?.length) return;

    const idx = Math.max(0, Math.min(pane.renderedBars.length - 1, Math.round(logical)));
    const clickedBar = pane.renderedBars[idx];
    const targetTime =
      pane.realTimeMap?.get(clickedBar.time) ?? clickedBar.realTime ?? clickedBar.time;

    const full = pane.fullRawCandles;
    let foundIdx = full.findIndex((c) => c.time >= targetTime);
    if (foundIdx < 0) foundIdx = full.length - 1;
    replayIndex = Math.max(Math.min(14, full.length - 1), Math.min(full.length - 1, foundIdx));

    isSelectingCut = false;
    isActive = true;
    cutPointerDown = null;
    cutPrimitive.setHover(false);
    if (boundContainer) {
      boundContainer.style.cursor = '';
      boundContainer.style.touchAction = '';
    }
    setReplayScrollEnabled(true);
    applyCurrentCut();
  }

  function onContainerDown(e) {
    if (!isSelectingCut) return;
    cutPointerDown = { x: e.clientX, y: e.clientY, pointerType: e.pointerType };
    onContainerMove(e);
  }

  function onContainerUp(e) {
    if (!isSelectingCut || !cutPointerDown) return;
    const dist = Math.hypot(e.clientX - cutPointerDown.x, e.clientY - cutPointerDown.y);
    const pType = e.pointerType || cutPointerDown.pointerType;
    cutPointerDown = null;
    if (pType !== 'mouse' && dist < 18) {
      const pane = getActivePane?.();
      if (!pane?.containerEl) return;
      e.stopPropagation();
      e.preventDefault();
      lastTouchCutTime = Date.now();
      const rect = pane.containerEl.getBoundingClientRect();
      finishCutSelectionAtX(e.clientX - rect.left);
    }
  }

  function onContainerClick(e) {
    if (Date.now() - lastTouchCutTime < 450) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (!isSelectingCut) return;
    const pane = getActivePane?.();
    if (!pane?.chart || !pane?.containerEl || !pane?.fullRawCandles?.length) return;
    e.stopPropagation();
    e.preventDefault();

    const rect = pane.containerEl.getBoundingClientRect();
    finishCutSelectionAtX(e.clientX - rect.left);
  }

  function enterCutSelection() {
    const pane = getActivePane?.();
    if (!pane?.fullRawCandles || pane.fullRawCandles.length < 20) return;
    pause();
    if (isActive) {
      // Temporarily show full dataset so user can pick any historical or future bar
      onRestoreLive?.(pane);
    }
    isSelectingCut = true;
    isActive = true;
    attachCutPrimitive();
    if (boundContainer) {
      boundContainer.style.cursor = 'col-resize';
      boundContainer.style.touchAction = 'none';
    }
    setReplayScrollEnabled(false);
    updateBarUI();
  }

  function applyCurrentCut() {
    const pane = getActivePane?.();
    if (!pane?.fullRawCandles?.length) return;
    onApplyReplayIndex?.(pane, replayIndex);
    updateBarUI();
  }

  function stepForward() {
    const pane = getActivePane?.();
    const full = pane?.fullRawCandles;
    if (!full || !isActive || isSelectingCut) return;
    if (replayIndex >= full.length - 1) {
      pause();
      return;
    }

    const isBox =
      pane.chartType === 'renko' ||
      pane.chartType === 'point_and_figure' ||
      pane.chartType === 'line_break' ||
      pane.chartType === 'kagi';
    if (!isBox) {
      replayIndex = Math.min(full.length - 1, replayIndex + 1);
      applyCurrentCut();
      return;
    }

    // On Renko / P&F / Line Break / Kagi, step raw candles until a new brick forms (max 20 candles per tick)
    const prevLast = pane.renderedBars.at(-1);
    const prevCount = pane.renderedBars.length;
    const prevKey = prevLast ? `${prevLast.time}:${prevLast.close}:${prevLast.high}:${prevLast.low}` : '';
    let steps = 0;
    while (replayIndex < full.length - 1 && steps < 20) {
      replayIndex++;
      steps++;
      onApplyReplayIndex?.(pane, replayIndex);
      const nextLast = pane.renderedBars.at(-1);
      const nextKey = nextLast ? `${nextLast.time}:${nextLast.close}:${nextLast.high}:${nextLast.low}` : '';
      if (pane.renderedBars.length !== prevCount || nextKey !== prevKey) {
        break;
      }
    }
    updateBarUI();
  }

  function stepBack() {
    const pane = getActivePane?.();
    const full = pane?.fullRawCandles;
    if (!full || !isActive || isSelectingCut) return;
    if (replayIndex <= 12) return;

    const isBox =
      pane.chartType === 'renko' ||
      pane.chartType === 'point_and_figure' ||
      pane.chartType === 'line_break' ||
      pane.chartType === 'kagi';
    if (!isBox) {
      replayIndex = Math.max(12, replayIndex - 1);
      applyCurrentCut();
      return;
    }

    const prevLast = pane.renderedBars.at(-1);
    const prevCount = pane.renderedBars.length;
    const prevKey = prevLast ? `${prevLast.time}:${prevLast.close}:${prevLast.high}:${prevLast.low}` : '';
    let steps = 0;
    while (replayIndex > 12 && steps < 20) {
      replayIndex--;
      steps++;
      onApplyReplayIndex?.(pane, replayIndex);
      const nextLast = pane.renderedBars.at(-1);
      const nextKey = nextLast ? `${nextLast.time}:${nextLast.close}:${nextLast.high}:${nextLast.low}` : '';
      if (pane.renderedBars.length !== prevCount || nextKey !== prevKey) {
        break;
      }
    }
    updateBarUI();
  }

  function startTimer() {
    stopTimer();
    const delay = SPEED_OPTIONS[speedIdx]?.ms || 460;
    playTimer = setInterval(() => {
      const pane = getActivePane?.();
      if (!pane || replayIndex >= (pane.fullRawCandles?.length || 0) - 1) {
        pause();
        return;
      }
      stepForward();
    }, delay);
  }

  function stopTimer() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
  }

  function play() {
    if (!isActive || isSelectingCut) return;
    const pane = getActivePane?.();
    if (!pane || replayIndex >= (pane.fullRawCandles?.length || 0) - 1) return;
    isPlaying = true;
    startTimer();
    updateBarUI();
  }

  function pause() {
    isPlaying = false;
    stopTimer();
    updateBarUI();
  }

  function togglePlay() {
    if (isPlaying) pause();
    else play();
  }

  function exitReplay() {
    pause();
    isSelectingCut = false;
    isActive = false;
    cutPointerDown = null;
    cutPrimitive.setHover(false);
    if (boundContainer) {
      boundContainer.style.cursor = '';
      boundContainer.style.touchAction = '';
    }
    setReplayScrollEnabled(true);
    const pane = getActivePane?.();
    if (pane) onRestoreLive?.(pane);
    updateBarUI();
  }

  function toggleReplayMode() {
    if (isActive || isSelectingCut) {
      exitReplay();
    } else {
      enterCutSelection();
    }
  }

  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.altKey && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      toggleReplayMode();
      return;
    }
    if (!isActive) return;
    if (e.key === ' ' && !isSelectingCut) {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight' && !isSelectingCut) {
      e.preventDefault();
      stepForward();
    } else if (e.key === 'ArrowLeft' && !isSelectingCut) {
      e.preventDefault();
      stepBack();
    } else if (e.key === 'Escape' && isSelectingCut) {
      exitReplay();
    }
  });

  buildReplayBarDOM();

  return {
    attachCutPrimitive,
    toggleReplayMode,
    exitReplay,
    isReplayActive: () => isActive,
    isSelectingCut: () => isSelectingCut,
    getReplayIndex: () => replayIndex,
    onDataReloaded() {
      if (isActive || isSelectingCut) {
        exitReplay();
      }
    },
  };
}
