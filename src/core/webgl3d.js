/**
 * Shared Three.js / WebGL2 Helpers for Devansh 3D Scenes.
 *
 * Provides:
 * - Software-WebGL renderer detection (used strictly for rendering cost)
 * - Studio PBR WebGLRenderer setup (SRGBColorSpace + ACESFilmicToneMapping)
 * - Procedural RoomEnvironment IBL reflection map via PMREMGenerator
 * - Frame-rate-safe animation loop with GPU fenceSync pacing on software WebGL
 * - WebGL context loss/restore guard & live theme palette reader
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let cachedSoftwareGl = null;
let cachedWebGLSupport = null;

export function hasWebGLSupport() {
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  if (typeof document === 'undefined') {
    cachedWebGLSupport = false;
    return false;
  }
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    cachedWebGLSupport = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cachedWebGLSupport = false;
  }
  return cachedWebGLSupport;
}

export function detectSoftwareGl() {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') {
    cachedSoftwareGl = true;
    return true;
  }
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    cachedSoftwareGl = true;
  }
  return cachedSoftwareGl;
}

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function createStudioRenderer(canvas, { alpha = false, preserveDrawingBuffer = false, exposure = 1.12 } = {}) {
  const isSoftwareGl = detectSoftwareGl();
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isSoftwareGl,
    alpha,
    powerPreference: 'high-performance',
    preserveDrawingBuffer,
  });

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  return { renderer, isSoftwareGl };
}

export function applyStudioEnvironment(renderer, scene, intensity = 0.85) {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTarget = pmremGenerator.fromScene(room, 0.04);
  room.dispose();
  pmremGenerator.dispose();

  scene.environment = envTarget.texture;
  if ('environmentIntensity' in scene) {
    scene.environmentIntensity = intensity;
  }
  return envTarget;
}

/**
 * Creates a continuous loop controller.
 * Uses rAF on hardware GPUs and WebGL2 fenceSync + 80ms cooldown on software WebGL
 * so the main thread and UI overlays stay responsive.
 */
export function createSafeRenderLoop(renderer, onFrame) {
  const isSoftwareGl = detectSoftwareGl();
  let running = false;
  let rafId = 0;
  let timerId = 0;
  let lastNow = 0;

  function clearScheduled() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (timerId) {
      window.clearTimeout(timerId);
      timerId = 0;
    }
  }

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (gl && typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (!running) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
      return;
    }
    timerId = window.setTimeout(cb, 96);
  }

  function tick() {
    if (!running) return;
    if (document.hidden) {
      lastNow = 0;
      return;
    }
    const now = performance.now();
    const dt = lastNow ? Math.min((now - lastNow) / 1000, 0.08) : 0.016;
    lastNow = now;

    onFrame(dt, now * 0.001);

    if (!running) return;
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }
  }

  function start() {
    if (running) return;
    running = true;
    lastNow = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    clearScheduled();
  }

  function renderOnce() {
    onFrame(0.016, performance.now() * 0.001);
  }

  const onVisibility = () => {
    if (!running) return;
    if (document.hidden) {
      clearScheduled();
      lastNow = 0;
    } else {
      lastNow = 0;
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  function dispose() {
    stop();
    document.removeEventListener('visibilitychange', onVisibility);
  }

  return {
    start,
    stop,
    renderOnce,
    dispose,
    isRunning: () => running,
  };
}

export function attachContextLossHandlers(canvas, { onLost, onRestored } = {}) {
  if (!canvas) return () => {};
  const handleLost = (e) => {
    e.preventDefault();
    onLost?.();
  };
  const handleRestored = () => {
    onRestored?.();
  };
  canvas.addEventListener('webglcontextlost', handleLost, false);
  canvas.addEventListener('webglcontextrestored', handleRestored, false);
  return () => {
    canvas.removeEventListener('webglcontextlost', handleLost, false);
    canvas.removeEventListener('webglcontextrestored', handleRestored, false);
  };
}

/**
 * Generates a soft circular radial sprite texture for glowing dust motes.
 */
export function createSoftGlowTexture(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255, 250, 224, 1)');
    grad.addColorStop(0.28, 'rgba(250, 204, 21, 0.72)');
    grad.addColorStop(0.62, 'rgba(234, 179, 8, 0.18)');
    grad.addColorStop(1, 'rgba(234, 179, 8, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a procedural radial contact shadow texture to ground 3D plinths.
 */
export function createContactShadowTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, size * 0.08, half, half, half);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function readCssVar(style, name, fallback) {
  const val = style?.getPropertyValue(name)?.trim();
  return val || fallback;
}

function isColorLight(hexOrCss) {
  const c = new THREE.Color();
  try {
    c.set(hexOrCss);
  } catch {
    return false;
  }
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return lum > 0.42;
}

/**
 * Reads the active Devansh color theme (supports all 15 terminal themes + Obsidian Gold landing).
 */
export function getTheme3DPalette(mode = 'landing', appearanceOverride = null) {
  if (mode === 'landing' || typeof window === 'undefined') {
    return {
      isLight: false,
      bg: '#060a12',
      fog: '#060a12',
      plinth: '#0d1422',
      plinthTrim: '#eab308',
      grid: 'rgba(148, 163, 184, 0.16)',
      gridMajor: 'rgba(234, 179, 8, 0.24)',
      text: '#94a3b8',
      textStrong: '#f1f5f9',
      up: '#06b6d4',
      down: '#ea580c',
      accent: '#eab308',
      wick: '#cbd5e1',
    };
  }

  const rootStyle = window.getComputedStyle(document.documentElement);
  const bg = readCssVar(rootStyle, '--tv-bg', '#080c14');
  const surface = readCssVar(rootStyle, '--tv-surface', '#0d1320');
  const accent = readCssVar(rootStyle, '--tv-accent', '#eab308');
  const up = appearanceOverride?.upColor || readCssVar(rootStyle, '--tv-up', '#06b6d4');
  const down = appearanceOverride?.downColor || readCssVar(rootStyle, '--tv-down', '#ea580c');
  const text = readCssVar(rootStyle, '--tv-text-muted', '#94a3b8');
  const textStrong = readCssVar(rootStyle, '--tv-text', '#e2e8f0');
  const isLight = isColorLight(bg);

  return {
    isLight,
    bg,
    fog: bg,
    plinth: isLight ? '#e8eef6' : surface,
    plinthTrim: accent,
    grid: isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.14)',
    gridMajor: isLight ? 'rgba(180, 83, 9, 0.22)' : 'rgba(234, 179, 8, 0.22)',
    text,
    textStrong,
    up,
    down,
    accent,
    wick: isLight ? '#475569' : '#cbd5e1',
  };
}
