/**
 * Global 3D Motion Choreography Engine (Zero Three.js dependency for tiny main bundle).
 *
 * Powers:
 * - Cached WebGL capability probe (used before lazy-loading Three.js chunks)
 * - Damped 3D spring-tilt cards with dynamic golden specular glare (auto-sleeps when idle)
 * - Multi-layer 3D depth parallax for the Golden Money Tree stages (landing & login)
 * - Scroll-linked 3D perspective pitch on the landing hero & live preview frame
 * - Smooth roll-up numeric counters for landing highlights
 * - 3D view entrance helper for Landing <-> Login <-> Terminal transitions
 */

let cachedWebGL = null;

export function hasWebGLSupport() {
  if (cachedWebGL !== null) return cachedWebGL;
  if (typeof document === 'undefined') {
    cachedWebGL = false;
    return false;
  }
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    cachedWebGL = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cachedWebGL = false;
  }
  return cachedWebGL;
}

export function isMotionReduced() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function isFinePointer() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

/**
 * Triggers a crisp 3D depth entrance on a top-level view container.
 */
export function triggerViewEntrance(el) {
  if (!el || isMotionReduced()) return;
  el.classList.remove('is-view-3d-enter');
  // Force reflow so rapid switches replay cleanly
  void el.offsetWidth;
  el.classList.add('is-view-3d-enter');
  const onEnd = () => {
    el.classList.remove('is-view-3d-enter');
    el.removeEventListener('animationend', onEnd);
  };
  el.addEventListener('animationend', onEnd, { once: true });
}

// Shared auto-sleeping tilt manager
const activeTilts = new Set();
let tiltRaf = 0;

function damp(current, target, factor) {
  return current + (target - current) * factor;
}

function stepTilts() {
  tiltRaf = 0;
  let keepGoing = false;
  for (const state of activeTilts) {
    const disabled = state.el.classList.contains('is-tilt-disabled');
    const tx = disabled ? 0 : state.tx;
    const ty = disabled ? 0 : state.ty;
    const tz = disabled ? 0 : state.tz;

    state.rx = damp(state.rx, tx, 0.14);
    state.ry = damp(state.ry, ty, 0.14);
    state.z = damp(state.z, tz, 0.14);
    state.gx = damp(state.gx, state.tgx, 0.16);
    state.gy = damp(state.gy, state.tgy, 0.16);
    state.glare = damp(state.glare, disabled ? 0 : state.tGlare, 0.14);

    state.el.style.setProperty('--rx', `${state.rx.toFixed(3)}deg`);
    state.el.style.setProperty('--ry', `${state.ry.toFixed(3)}deg`);
    state.el.style.setProperty('--tz', `${state.z.toFixed(2)}px`);
    state.el.style.setProperty('--gx', `${state.gx.toFixed(1)}%`);
    state.el.style.setProperty('--gy', `${state.gy.toFixed(1)}%`);
    state.el.style.setProperty('--glare', state.glare.toFixed(3));

    const settled =
      Math.abs(state.rx - tx) < 0.02 &&
      Math.abs(state.ry - ty) < 0.02 &&
      Math.abs(state.z - tz) < 0.05 &&
      Math.abs(state.glare - (disabled ? 0 : state.tGlare)) < 0.005;

    if (!settled || (state.hovered && !disabled)) {
      keepGoing = true;
    } else if (!state.hovered || disabled) {
      activeTilts.delete(state);
      if (Math.abs(state.rx) < 0.02 && Math.abs(state.ry) < 0.02) {
        state.el.style.removeProperty('--rx');
        state.el.style.removeProperty('--ry');
        state.el.style.removeProperty('--tz');
        state.el.style.setProperty('--glare', '0');
      }
    }
  }
  if (keepGoing) {
    tiltRaf = requestAnimationFrame(stepTilts);
  }
}

function wakeTilts(state) {
  activeTilts.add(state);
  if (!tiltRaf) {
    tiltRaf = requestAnimationFrame(stepTilts);
  }
}

export function attachTilt3D(el, { maxDeg = 5.5, liftPx = 10, glareMax = 0.22 } = {}) {
  if (!el || el.dataset.tiltBound === '1' || isMotionReduced() || !isFinePointer()) return;
  el.dataset.tiltBound = '1';
  el.classList.add('m3d-tilt');

  const state = {
    el,
    hovered: false,
    rx: 0,
    ry: 0,
    z: 0,
    gx: 50,
    gy: 30,
    glare: 0,
    tx: 0,
    ty: 0,
    tz: 0,
    tgx: 50,
    tgy: 30,
    tGlare: 0,
  };

  el.addEventListener('pointerenter', () => {
    if (el.classList.contains('is-tilt-disabled')) return;
    state.hovered = true;
    state.tz = liftPx;
    state.tGlare = glareMax;
    wakeTilts(state);
  });

  el.addEventListener(
    'pointermove',
    (e) => {
      if (el.classList.contains('is-tilt-disabled')) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(-0.5, Math.min(0.5, (e.clientX - rect.left) / rect.width - 0.5));
      const ny = Math.max(-0.5, Math.min(0.5, (e.clientY - rect.top) / rect.height - 0.5));
      state.hovered = true;
      state.tx = -ny * maxDeg * 2;
      state.ty = nx * maxDeg * 2;
      state.tz = liftPx;
      state.tgx = (nx + 0.5) * 100;
      state.tgy = (ny + 0.5) * 100;
      state.tGlare = glareMax;
      wakeTilts(state);
    },
    { passive: true }
  );

  const reset = () => {
    state.hovered = false;
    state.tx = 0;
    state.ty = 0;
    state.tz = 0;
    state.tGlare = 0;
    wakeTilts(state);
  };
  el.addEventListener('pointerleave', reset);
  el.addEventListener('pointercancel', reset);
}

/**
 * Multi-layer 3D depth parallax for the Golden Money Tree stages (landing hero & login).
 */
export function createTreeParallax3D(hostEl) {
  if (!hostEl) return { start: () => {}, stop: () => {} };

  let running = false;
  let rafId = 0;
  let hovering = false;
  let tx = 0;
  let ty = 0;
  let cx = 0;
  let cy = 0;
  let t = 0;
  let last = 0;

  const onMove = (e) => {
    const rect = hostEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    hovering = true;
    tx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
    ty = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
  };

  const onLeave = () => {
    hovering = false;
  };

  if (isFinePointer()) {
    hostEl.addEventListener('pointermove', onMove, { passive: true });
    hostEl.addEventListener('pointerleave', onLeave, { passive: true });
  }

  function step(now) {
    if (!running) return;
    rafId = requestAnimationFrame(step);
    if (document.hidden || isMotionReduced()) {
      last = now;
      return;
    }
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
    last = now;
    t += dt;

    if (!hovering) {
      // Gentle calm autonomous figure-8 3D parallax float
      tx = Math.sin(t * 0.45) * 0.34;
      ty = Math.sin(t * 0.9) * 0.16;
    }

    const alpha = 1 - Math.exp(-4.2 * dt);
    cx += (tx - cx) * alpha;
    cy += (ty - cy) * alpha;

    hostEl.style.setProperty('--mx', cx.toFixed(4));
    hostEl.style.setProperty('--my', cy.toFixed(4));
  }

  function start() {
    if (running || isMotionReduced()) return;
    running = true;
    last = 0;
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  return { start, stop };
}

/**
 * Updates scroll-linked 3D perspective depth on the landing hero & live preview frame.
 */
export function updateLandingScrollDepth() {
  if (isMotionReduced()) return 0;
  const y = window.scrollY || window.pageYOffset || 0;
  const vh = Math.max(1, window.innerHeight || 800);
  const heroRatio = Math.max(0, Math.min(1.2, y / (vh * 0.85)));

  const heroSplit = document.querySelector('.lp-hero-split');
  if (heroSplit) {
    heroSplit.style.setProperty('--hero-scroll', heroRatio.toFixed(4));
  }

  const previewFrame = document.querySelector('.lp-preview-frame');
  if (previewFrame && window.innerWidth >= 768) {
    const rect = previewFrame.getBoundingClientRect();
    const enterPoint = vh * 0.96;
    const flatPoint = vh * 0.28;
    const pitch = Math.max(0, Math.min(1, (rect.top - flatPoint) / Math.max(1, enterPoint - flatPoint)));
    previewFrame.style.setProperty('--preview-pitch', pitch.toFixed(4));
  } else if (previewFrame) {
    previewFrame.style.setProperty('--preview-pitch', '0');
  }

  return heroRatio;
}

/**
 * Smooth roll-up numeric counters for landing highlight figures (19, 32, 4, 15).
 */
export function initHighlightCounters() {
  const nums = document.querySelectorAll('.lp-highlight-num');
  if (!nums.length || isMotionReduced() || typeof IntersectionObserver === 'undefined') return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        observer.unobserve(el);
        const raw = (el.textContent || '').trim();
        const match = raw.match(/^(\d+)(.*)$/);
        if (!match) continue;
        const target = Number(match[1]);
        const suffix = match[2] || '';
        const start = performance.now();
        const duration = 820;
        const tick = (now) => {
          const p = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = `${Math.round(target * eased)}${suffix}`;
          if (p < 1) requestAnimationFrame(tick);
          else el.textContent = raw;
        };
        requestAnimationFrame(tick);
      }
    },
    { threshold: 0.4 }
  );

  nums.forEach((el) => observer.observe(el));
}

/**
 * Initializes global 3D interactive tilt & polish across landing, login, and terminal.
 */
export function initGlobalMotion3D() {
  if (isMotionReduced()) return;

  // Landing cards & stages (subtle, refined architectural tilt)
  document.querySelectorAll('.lp-tile').forEach((el) => attachTilt3D(el, { maxDeg: 4.2, liftPx: 10, glareMax: 0.2 }));
  document.querySelectorAll('.lp-highlight-item').forEach((el) => attachTilt3D(el, { maxDeg: 6, liftPx: 8, glareMax: 0.16 }));
  document.querySelectorAll('.lp-cta-logo-wrap, .lg-brand-logo-wrap').forEach((el) =>
    attachTilt3D(el, { maxDeg: 11, liftPx: 14, glareMax: 0.28 })
  );
  attachTilt3D(document.getElementById('lp-why-stage'), { maxDeg: 2.6, liftPx: 8, glareMax: 0.14 });
  attachTilt3D(document.querySelector('.lp-preview-frame'), { maxDeg: 1.8, liftPx: 6, glareMax: 0.12 });
  attachTilt3D(document.querySelector('.lp-table-wrap'), { maxDeg: 1.6, liftPx: 6, glareMax: 0.1 });
}
