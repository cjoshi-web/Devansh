/**
 * Devansh Interactive 3D Market Chart Engine (Three.js PBR).
 *
 * Reusable across both the public landing preview and the live trading terminal.
 * Features:
 * - Sculpted beveled 3D candlesticks & Renko bricks via InstancedMesh
 * - Sculpted 3D market terrain ribbon surface with smooth vertex gradients
 * - Brushed metallic wicks, matte translucent 3D volume skyline lane
 * - Brushed-gold CatmullRom EMA trend tube & translucent slow-EMA ribbon
 * - Composite 4-part brushed-gold Last-Price Beacon (laser wire, turned collar, diamond, aura)
 * - Architectural beveled plinth with procedural grid & crisp back price-axis canvas wall
 * - Exploded Z-depth layer separation slider (damped via THREE.MathUtils.damp)
 * - 4 smooth damped camera presets (hero, front, iso, fly) + optional gentle auto-orbit
 * - Throttled raycasting on invisible proxy bars for instant hover inspection
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  applyStudioEnvironment,
  attachContextLossHandlers,
  createContactShadowTexture,
  createSafeRenderLoop,
  createSoftGlowTexture,
  createStudioRenderer,
  getTheme3DPalette,
  prefersReducedMotion,
} from '../../core/webgl3d.js';

const MAX_BARS = 84;
const STAGE_WIDTH = 16.4;
const STAGE_HEIGHT = 6.2;
const FLOOR_Y = -0.18;
const PLOT_BASE_Y = 0.28;
const PLOT_TOP_Y = PLOT_BASE_Y + STAGE_HEIGHT;
const MOTE_COUNT = 72;

// Pre-allocated math helpers — zero GC inside the render loop
const _dummy = new THREE.Object3D();
const _vec3 = new THREE.Vector3();
const _color = new THREE.Color();
const _upColor = new THREE.Color();
const _downColor = new THREE.Color();
const _upEmissive = new THREE.Color();
const _downEmissive = new THREE.Color();
const _accentColor = new THREE.Color();
const _hoverColor = new THREE.Color();
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _projVec = new THREE.Vector3();
const _axisProjVec = new THREE.Vector3();
const _priceProjVec = new THREE.Vector3();

const CAMERA_PRESETS = {
  latest: { pos: new THREE.Vector3(8.0, 4.5, 8.6), target: new THREE.Vector3(5.4, 3.2, 0) },
  hero: { pos: new THREE.Vector3(6.8, 5.2, 13.8), target: new THREE.Vector3(0.4, 3.1, 0) },
  front: { pos: new THREE.Vector3(0.0, 3.5, 16.2), target: new THREE.Vector3(0.0, 3.2, 0) },
  iso: { pos: new THREE.Vector3(10.8, 9.6, 11.4), target: new THREE.Vector3(0.2, 2.7, -0.2) },
  fly: { pos: new THREE.Vector3(9.4, 2.1, 7.6), target: new THREE.Vector3(2.8, 3.4, 0) },
};

function easeOutBack(t) {
  const c1 = 1.42;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function computeEma(values, period) {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

function formatPriceTick(value, decimals = 2) {
  if (!Number.isFinite(value)) return '';
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Creates a rounded, subtly beveled unit bar geometry (width 1, height 1, depth 1)
 * centered at the origin so candles and Renko bricks catch crisp studio highlights.
 */
function createBeveledBarGeometry(bevel = 0.08) {
  const half = 0.5 - bevel;
  const r = 0.09;
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  const depth = Math.max(0.2, 1 - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.72,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.rotateX(Math.PI * 0.5);
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates crisp procedural architectural grid texture for the floor plinth.
 */
function buildFloorGridTexture(palette, maxAnisotropy) {
  const w = 1024;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const cols = 16;
    const rows = 6;
    ctx.lineWidth = 1;
    for (let i = 0; i <= cols; i++) {
      const x = (i / cols) * w;
      ctx.strokeStyle = i % 4 === 0 ? palette.gridMajor : palette.grid;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      const y = (r / rows) * h;
      ctx.strokeStyle = r === 3 ? palette.gridMajor : palette.grid;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Fine corner crosshair ticks
    ctx.fillStyle = palette.gridMajor;
    for (let i = 0; i <= cols; i += 4) {
      for (let r = 0; r <= rows; r += 3) {
        const x = (i / cols) * w;
        const y = (r / rows) * h;
        ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Computes evenly spaced bar indices and formatted labels (with day change markers)
 * shared by both the back vertical grid lines and the front-edge 3D time rail.
 */
function sampleTimeTicks(bars, desired = 7) {
  const n = bars.length;
  if (!n) return [];
  const count = Math.min(desired, n);
  const ticks = [];
  let prevDay = '';
  for (let i = 0; i < count; i++) {
    const idx = count === 1 ? 0 : Math.round((i * (n - 1)) / (count - 1));
    const b = bars[idx];
    const frac = (idx + 0.5) / n;
    const text = b.shortLabel || b.label || '';
    const day = b.dayLabel || '';
    const showDay = Boolean(day && (i === 0 || day !== prevDay));
    if (day) prevDay = day;
    ticks.push({ idx, frac, text, day: showDay ? day : '' });
  }
  return ticks;
}

/**
 * Generates crisp procedural back-wall price scale & horizontal/vertical reference lines.
 */
function paintPriceWallCanvas(canvas, minP, maxP, decimals, palette, ticks = []) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  const steps = 5;
  const padTop = 34;
  const padBottom = 34;
  const plotH = h - padTop - padBottom;
  const rightMargin = 168;
  const leftMargin = 32;
  const plotW = w - leftMargin - rightMargin;

  // Vertical time grid guides aligned with the front-edge 3D time rail
  for (const tk of ticks) {
    const x = leftMargin + tk.frac * plotW;
    ctx.strokeStyle = tk.day ? palette.gridMajor : palette.grid;
    ctx.lineWidth = tk.day ? 1.5 : 1;
    ctx.setLineDash(tk.day ? [6, 6] : []);
    ctx.beginPath();
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, padTop + plotH);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Horizontal price guide lines & crisp right-side price ticks
  ctx.font = '700 25px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = padTop + t * plotH;
    const price = maxP - t * (maxP - minP);

    ctx.strokeStyle = i === steps ? palette.gridMajor : palette.grid;
    ctx.lineWidth = i === 0 || i === steps ? 1.8 : 1.1;
    ctx.setLineDash(i === 0 || i === steps ? [] : [8, 8]);
    ctx.beginPath();
    ctx.moveTo(leftMargin, y);
    ctx.lineTo(w - rightMargin, y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = palette.textStrong;
    ctx.textAlign = 'left';
    ctx.fillText(formatPriceTick(price, decimals), w - rightMargin + 16, y);
  }
}

/**
 * Paints the crisp angled front-edge 3D time-axis rail directly facing the viewer.
 */
function paintFrontTimeCanvas(canvas, ticks, palette) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  // Clean high-contrast architectural strip background
  ctx.fillStyle = palette.isLight ? 'rgba(241, 245, 249, 0.94)' : 'rgba(8, 13, 22, 0.94)';
  ctx.fillRect(0, 0, w, h);

  // Fine brushed-gold top edge hairline
  ctx.fillStyle = palette.plinthTrim;
  ctx.globalAlpha = palette.isLight ? 0.55 : 0.72;
  ctx.fillRect(0, 0, w, 4);
  ctx.globalAlpha = 1;

  // Bottom hairline
  ctx.fillStyle = palette.grid;
  ctx.fillRect(0, h - 2, w, 2);

  if (!ticks.length) return;

  const padX = 76;
  const spanW = w - padX * 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const tk of ticks) {
    if (!tk.text) continue;
    const x = Math.max(88, Math.min(w - 88, padX + tk.frac * spanW));

    // Tick notch pointing directly to the bar column
    ctx.fillStyle = tk.day ? palette.accent : palette.text;
    ctx.fillRect(x - 1.5, 4, 3, tk.day ? 20 : 14);

    if (tk.day) {
      ctx.font = '700 32px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = palette.textStrong;
      ctx.fillText(tk.text, x, h * 0.48);

      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = palette.accent;
      ctx.fillText(tk.day, x, h * 0.8);
    } else {
      ctx.font = '600 32px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = palette.textStrong;
      ctx.fillText(tk.text, x, h * 0.54);
    }
  }
}

/**
 * Paints the live right-edge Last-Price Beacon badge.
 */
function paintBeaconTagCanvas(canvas, priceText, palette) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  const r = 14;
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(18, h * 0.5);
  ctx.lineTo(38, 6);
  ctx.lineTo(w - r - 4, 6);
  ctx.quadraticCurveTo(w - 4, 6, w - 4, 6 + r);
  ctx.lineTo(w - 4, h - 6 - r);
  ctx.quadraticCurveTo(w - 4, h - 6, w - r - 4, h - 6);
  ctx.lineTo(38, h - 6);
  ctx.closePath();
  ctx.fill();

  ctx.font = '700 40px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = palette.isLight ? '#ffffff' : '#070b12';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(priceText, (w + 30) * 0.5, h * 0.52);
}

export function createChart3DScene(hostEl, {
  themeMode = 'landing',
  initialStyle = 'candles',
  initialPreset = 'hero',
  autoOrbit = true,
  onHoverBar = null,
  onContextLost = null,
  onContextRestored = null,
} = {}) {
  if (!hostEl) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'c3d-canvas';
  canvas.setAttribute('aria-label', 'Interactive 3D market chart canvas. Drag to rotate, scroll to zoom.');
  hostEl.innerHTML = '';
  hostEl.appendChild(canvas);

  const { renderer, isSoftwareGl } = createStudioRenderer(canvas, { alpha: false, exposure: 1.1 });
  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 1);
  const reducedMotion = prefersReducedMotion();

  const scene = new THREE.Scene();
  const envTarget = applyStudioEnvironment(renderer, scene, 0.85);

  const camera = new THREE.PerspectiveCamera(39, 16 / 9, 0.1, 140);
  const startPreset = CAMERA_PRESETS[initialPreset] || CAMERA_PRESETS.hero;
  camera.position.copy(startPreset.pos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(startPreset.target);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.068;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.panSpeed = 1.05;
  controls.rotateSpeed = 0.68;
  controls.zoomSpeed = 1.08;
  // Terminal overlay is viewport-locked (scrollY === 0), so zoom-to-cursor tracks
  // both pinch midpoint on mobile and mouse cursor on desktop accurately.
  controls.zoomToCursor = themeMode === 'terminal';
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };
  controls.minDistance = 2.6;
  controls.maxDistance = 36.0;
  controls.minPolarAngle = 0.16;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minAzimuthAngle = -Math.PI * 0.72;
  controls.maxAzimuthAngle = Math.PI * 0.72;
  controls.autoRotate = false;
  controls.update();

  // State
  let palette = getTheme3DPalette(themeMode);
  let appearanceOverride = null;
  let style = initialStyle; // 'candles' | 'renko' | 'terrain'
  let showTrend = true;
  let showVolume = true;
  let showLevels = false;
  let orbitEnabled = autoOrbit && !isSoftwareGl && !reducedMotion;
  let panMode = false;
  let viewportW = 1280;
  let viewportH = 720;
  let viewportAspect = 16 / 9;
  let explodeTarget = 0;
  let explodeCurrent = 0;
  let currentPreset = CAMERA_PRESETS[initialPreset] ? initialPreset : 'hero';
  let camTransition = null;
  let userInteracted = false;

  let bars = [];
  let decimals = 2;
  let minP = 0;
  let maxP = 100;
  let maxVol = 1;
  let lastDataKey = '';
  let lastTotalCount = 0;
  let lastBarStamp = '';
  let precomputedRenko = false;
  let newBarPop = 1;
  let newBarCount = 0;
  let entranceClock = 0;
  let entranceActive = false;
  let hoveredIdx = -1;
  let lastRaycastMs = 0;
  let elapsedTotal = 0;
  let disposed = false;

  // Normalized per-bar layout metrics (reused across frames for zero GC)
  const layout = [];

  // 3-Point Studio Lighting Rig (warm key, cool hemisphere fill, golden rim)
  const hemiLight = new THREE.HemisphereLight('#a9c8f5', '#16110a', 0.95);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff2d6', 2.15);
  keyLight.position.set(11, 18, 12);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    const d = 12.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#facc15', 0.95);
  rimLight.position.set(-12, 9, -10);
  scene.add(rimLight);

  // Subtle ambient bounce light from front-left
  const fillLight = new THREE.DirectionalLight('#7dd3fc', 0.35);
  fillLight.position.set(-10, 4, 10);
  scene.add(fillLight);

  // Grounding & Architectural Plinth Group
  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  const shadowTex = createContactShadowTexture(256);
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(STAGE_WIDTH + 6.5, 9.2),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = FLOOR_Y - 0.16;
  stageGroup.add(contactShadow);

  const plinthGeo = new THREE.BoxGeometry(STAGE_WIDTH + 1.8, 0.3, 4.6);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: palette.plinth,
    roughness: 0.36,
    metalness: 0.28,
  });
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.set(0, FLOOR_Y, -0.35);
  plinthMesh.receiveShadow = !isSoftwareGl;
  stageGroup.add(plinthMesh);

  // Brushed-gold hairline inlay bezel along front & top rim of plinth
  const trimGeo = new THREE.BoxGeometry(STAGE_WIDTH + 1.86, 0.036, 4.66);
  const trimMat = new THREE.MeshStandardMaterial({
    color: palette.plinthTrim,
    roughness: 0.22,
    metalness: 0.92,
    emissive: palette.plinthTrim,
    emissiveIntensity: 0.12,
  });
  const trimMesh = new THREE.Mesh(trimGeo, trimMat);
  trimMesh.position.set(0, FLOOR_Y + 0.155, -0.35);
  stageGroup.add(trimMesh);

  let floorGridTex = buildFloorGridTexture(palette, maxAnisotropy);
  const floorGridMat = new THREE.MeshBasicMaterial({
    map: floorGridTex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const floorGridMesh = new THREE.Mesh(new THREE.PlaneGeometry(STAGE_WIDTH + 1.2, 4.1), floorGridMat);
  floorGridMesh.rotation.x = -Math.PI * 0.5;
  floorGridMesh.position.set(0, FLOOR_Y + 0.18, -0.35);
  stageGroup.add(floorGridMesh);

  // Back Vertical Price-Scale Wall
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 1600;
  wallCanvas.height = 680;
  const wallTex = new THREE.CanvasTexture(wallCanvas);
  wallTex.colorSpace = THREE.SRGBColorSpace;
  wallTex.anisotropy = maxAnisotropy;
  const wallMat = new THREE.MeshBasicMaterial({
    map: wallTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wallMesh = new THREE.Mesh(new THREE.PlaneGeometry(STAGE_WIDTH + 2.2, STAGE_HEIGHT + 0.9), wallMat);
  wallMesh.position.set(0.72, PLOT_BASE_Y + STAGE_HEIGHT * 0.5, -1.75);
  stageGroup.add(wallMesh);

  // Front-Edge Angled 3D Time-Axis Rail (always unobstructed facing viewer)
  const frontTimeCanvas = document.createElement('canvas');
  frontTimeCanvas.width = 2048;
  frontTimeCanvas.height = 136;
  const frontTimeTex = new THREE.CanvasTexture(frontTimeCanvas);
  frontTimeTex.colorSpace = THREE.SRGBColorSpace;
  frontTimeTex.anisotropy = maxAnisotropy;
  const frontTimeMat = new THREE.MeshBasicMaterial({
    map: frontTimeTex,
    transparent: true,
    opacity: 0.98,
    side: THREE.DoubleSide,
  });
  const frontTimeMesh = new THREE.Mesh(new THREE.PlaneGeometry(STAGE_WIDTH + 1.5, 0.92), frontTimeMat);
  frontTimeMesh.rotation.x = -Math.PI * 0.30;
  frontTimeMesh.position.set(0, FLOOR_Y + 0.04, 2.24);
  stageGroup.add(frontTimeMesh);

  // Depth Layer Groups (separated along Z by exploded-depth slider)
  const volumeLayer = new THREE.Group();
  const levelsLayer = new THREE.Group();
  const ribbonLayer = new THREE.Group();
  const candlesLayer = new THREE.Group();
  const trendLayer = new THREE.Group();
  scene.add(volumeLayer, levelsLayer, ribbonLayer, candlesLayer, trendLayer);

  // Sculpted Instanced Candle Bodies (Physical lacquered enamel)
  const bodyGeo = createBeveledBarGeometry(0.085);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.26,
    metalness: 0.22,
    clearcoat: 0.58,
    clearcoatRoughness: 0.2,
  });
  const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX_BARS);
  bodyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bodyInst.castShadow = !isSoftwareGl;
  bodyInst.receiveShadow = !isSoftwareGl;
  bodyInst.frustumCulled = false;
  bodyInst.count = 0;
  candlesLayer.add(bodyInst);

  // Brushed Metallic Wicks
  const wickGeo = new THREE.CylinderGeometry(0.036, 0.036, 1, 8);
  const wickMat = new THREE.MeshStandardMaterial({
    color: palette.wick,
    roughness: 0.24,
    metalness: 0.78,
  });
  const wickInst = new THREE.InstancedMesh(wickGeo, wickMat, MAX_BARS);
  wickInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wickInst.castShadow = !isSoftwareGl;
  wickInst.frustumCulled = false;
  wickInst.count = 0;
  candlesLayer.add(wickInst);

  // Matte Translucent Volume Skyline (roughness delta >= 0.32 vs glossy candles/metallic wicks)
  const volGeo = new THREE.BoxGeometry(1, 1, 0.52);
  const volMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.62,
    metalness: 0.06,
    transparent: true,
    opacity: 0.46,
  });
  const volInst = new THREE.InstancedMesh(volGeo, volMat, MAX_BARS);
  volInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  volInst.frustumCulled = false;
  volInst.count = 0;
  volumeLayer.add(volInst);

  // Invisible simplified proxy boxes for ultra-fast pointer raycasting
  const proxyGeo = new THREE.BoxGeometry(1, 1, 1.35);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxyInst = new THREE.InstancedMesh(proxyGeo, proxyMat, MAX_BARS);
  proxyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  proxyInst.frustumCulled = false;
  proxyInst.count = 0;
  candlesLayer.add(proxyInst);

  // Hover Selection Pillar & Highlight Ring
  const hoverGroup = new THREE.Group();
  hoverGroup.visible = false;
  const hoverPillar = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, STAGE_HEIGHT + 0.35, 0.85),
    new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    })
  );
  hoverPillar.position.y = PLOT_BASE_Y + STAGE_HEIGHT * 0.5;
  const hoverBaseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.18, 0.28, 24),
    new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  hoverBaseRing.rotation.x = -Math.PI * 0.5;
  hoverBaseRing.position.y = FLOOR_Y + 0.2;
  hoverGroup.add(hoverPillar, hoverBaseRing);
  candlesLayer.add(hoverGroup);

  // Subtle Horizontal Hover Crosshair Line (tracks hovered bar close across stage)
  const hoverPriceLine = new THREE.Mesh(
    new THREE.BoxGeometry(STAGE_WIDTH + 0.6, 0.016, 0.016),
    new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  hoverPriceLine.position.x = 0.2;
  hoverPriceLine.visible = false;
  candlesLayer.add(hoverPriceLine);

  // Composite 4-Part Brushed-Gold Last-Price Beacon (Group)
  const beaconGroup = new THREE.Group();
  beaconGroup.visible = false;
  const beaconGoldMat = new THREE.MeshPhysicalMaterial({
    color: palette.accent,
    metalness: 0.94,
    roughness: 0.16,
    clearcoat: 0.6,
    emissive: palette.accent,
    emissiveIntensity: 0.35,
  });
  const beaconWire = new THREE.Mesh(
    new THREE.BoxGeometry(STAGE_WIDTH + 0.6, 0.022, 0.022),
    new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: 0.52,
    })
  );
  beaconWire.position.x = 0.2;
  const collarPoints = [
    new THREE.Vector2(0.08, -0.07),
    new THREE.Vector2(0.15, -0.05),
    new THREE.Vector2(0.17, 0),
    new THREE.Vector2(0.15, 0.05),
    new THREE.Vector2(0.08, 0.07),
  ];
  const beaconCollar = new THREE.Mesh(new THREE.LatheGeometry(collarPoints, 20), beaconGoldMat);
  beaconCollar.rotation.z = Math.PI * 0.5;
  beaconCollar.position.x = STAGE_WIDTH * 0.5 + 0.55;
  const beaconDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), beaconGoldMat);
  beaconDiamond.position.x = STAGE_WIDTH * 0.5 + 0.55;
  const glowTex = createSoftGlowTexture(64);
  const beaconHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: palette.accent,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  beaconHalo.scale.set(1.15, 1.15, 1);
  beaconHalo.position.x = STAGE_WIDTH * 0.5 + 0.55;

  const beaconTagCanvas = document.createElement('canvas');
  beaconTagCanvas.width = 340;
  beaconTagCanvas.height = 84;
  const beaconTagTex = new THREE.CanvasTexture(beaconTagCanvas);
  beaconTagTex.colorSpace = THREE.SRGBColorSpace;
  beaconTagTex.anisotropy = maxAnisotropy;
  const beaconTagMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 0.52),
    new THREE.MeshBasicMaterial({
      map: beaconTagTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  beaconTagMesh.position.set(STAGE_WIDTH * 0.5 + 1.85, 0, 0.06);

  beaconGroup.add(beaconWire, beaconCollar, beaconDiamond, beaconHalo, beaconTagMesh);
  candlesLayer.add(beaconGroup);

  // Dynamic meshes rebuilt on data/style update
  let trendTubeMesh = null;
  let slowRibbonMesh = null;
  let terrainTopMesh = null;
  let terrainSkirtMesh = null;
  let levelsGroup = null;

  // Ambient floating golden dust motes
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  const motePhases = new Float32Array(MOTE_COUNT);
  for (let i = 0; i < MOTE_COUNT; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * (STAGE_WIDTH + 6);
    motePositions[i * 3 + 1] = PLOT_BASE_Y + Math.random() * (STAGE_HEIGHT + 2.4);
    motePositions[i * 3 + 2] = (Math.random() - 0.5) * 8.5;
    motePhases[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    map: glowTex,
    color: palette.accent,
    size: 0.24,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const motesPoints = new THREE.Points(moteGeo, moteMat);
  motesPoints.frustumCulled = false;
  scene.add(motesPoints);

  function disposeMesh(mesh) {
    if (!mesh) return;
    mesh.parent?.remove(mesh);
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
    else mesh.material?.dispose();
  }

  function syncFogDensity() {
    if (!scene.fog) return;
    const base = palette.isLight ? 0.018 : 0.024;
    const scale = viewportAspect < 1 ? THREE.MathUtils.clamp(viewportAspect * 0.78, 0.42, 0.85) : 1;
    scene.fog.density = base * scale;
  }

  function applyPalette() {
    palette = getTheme3DPalette(themeMode, appearanceOverride);
    scene.background = new THREE.Color(palette.bg);
    scene.fog = new THREE.FogExp2(palette.fog, palette.isLight ? 0.018 : 0.024);
    syncFogDensity();

    _upColor.set(palette.up);
    _downColor.set(palette.down);
    _accentColor.set(palette.accent);
    _hoverColor.set(palette.accent);
    _upEmissive.copy(_upColor).multiplyScalar(0.18);
    _downEmissive.copy(_downColor).multiplyScalar(0.18);

    plinthMat.color.set(palette.plinth);
    plinthMat.roughness = palette.isLight ? 0.52 : 0.36;
    plinthMat.metalness = palette.isLight ? 0.08 : 0.28;
    trimMat.color.set(palette.plinthTrim);
    trimMat.emissive.set(palette.plinthTrim);
    trimMat.emissiveIntensity = palette.isLight ? 0.04 : 0.14;
    wickMat.color.set(palette.wick);
    hoverPillar.material.color.set(palette.accent);
    hoverBaseRing.material.color.set(palette.accent);
    hoverPriceLine.material.color.set(palette.accent);
    beaconGoldMat.color.set(palette.accent);
    beaconGoldMat.emissive.set(palette.accent);
    beaconWire.material.color.set(palette.accent);
    beaconHalo.material.color.set(palette.accent);
    moteMat.color.set(palette.accent);
    moteMat.opacity = palette.isLight ? 0.18 : 0.42;
    moteMat.blending = palette.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
    contactShadow.material.opacity = palette.isLight ? 0.24 : 0.56;

    hemiLight.color.set(palette.isLight ? '#ffffff' : '#a9c8f5');
    hemiLight.groundColor.set(palette.isLight ? '#cbd5e1' : '#16110a');
    hemiLight.intensity = palette.isLight ? 1.25 : 0.92;
    keyLight.intensity = palette.isLight ? 1.85 : 2.15;
    rimLight.intensity = palette.isLight ? 0.55 : 0.95;

    const nextGrid = buildFloorGridTexture(palette, maxAnisotropy);
    floorGridMat.map = nextGrid;
    floorGridMat.needsUpdate = true;
    floorGridTex.dispose();
    floorGridTex = nextGrid;

    if (trendTubeMesh) {
      trendTubeMesh.material.color.set(palette.accent);
      trendTubeMesh.material.emissive.set(palette.accent);
    }
    if (slowRibbonMesh) {
      slowRibbonMesh.material.color.set(palette.accent);
    }
    if (bars.length > 0) {
      repaintWall();
      rebuildTerrainIfNeeded();
      updateInstanceColors();
    }
  }

  function priceToY(p) {
    const span = Math.max(1e-6, maxP - minP);
    return PLOT_BASE_Y + ((p - minP) / span) * STAGE_HEIGHT;
  }

  function repaintWall() {
    if (!bars.length) return;
    const ticks = sampleTimeTicks(bars, 7);
    paintPriceWallCanvas(wallCanvas, minP, maxP, decimals, palette, ticks);
    wallTex.needsUpdate = true;
    paintFrontTimeCanvas(frontTimeCanvas, ticks, palette);
    frontTimeTex.needsUpdate = true;
    const lastClose = bars[bars.length - 1]?.close;
    if (Number.isFinite(lastClose)) {
      paintBeaconTagCanvas(beaconTagCanvas, formatPriceTick(lastClose, decimals), palette);
      beaconTagTex.needsUpdate = true;
    }
  }

  function rebuildTrendAndLevels() {
    disposeMesh(trendTubeMesh);
    disposeMesh(slowRibbonMesh);
    trendTubeMesh = null;
    slowRibbonMesh = null;

    if (levelsGroup) {
      levelsGroup.traverse((c) => {
        if (c.isMesh) {
          c.geometry?.dispose();
          c.material?.dispose();
        }
      });
      levelsLayer.remove(levelsGroup);
      levelsGroup = null;
    }

    if (bars.length < 3) return;

    const closes = bars.map((b) => b.close);
    const emaFast = computeEma(closes, Math.min(8, Math.max(3, Math.floor(bars.length * 0.14))));
    const emaSlow = computeEma(closes, Math.min(21, Math.max(6, Math.floor(bars.length * 0.34))));

    // Brushed-gold Fast EMA Tube
    const pts = layout.map((item, i) => new THREE.Vector3(item.x, priceToY(emaFast[i]), 0));
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, Math.min(180, bars.length * 4), 0.058, 10, false);
    const tubeMat = new THREE.MeshPhysicalMaterial({
      color: palette.accent,
      metalness: 0.92,
      roughness: 0.18,
      clearcoat: 0.65,
      emissive: palette.accent,
      emissiveIntensity: 0.18,
    });
    trendTubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    trendTubeMesh.visible = showTrend;
    trendLayer.add(trendTubeMesh);

    // Translucent Slow EMA Ribbon Band
    const ribbonVerts = new Float32Array(bars.length * 2 * 3);
    const ribbonIndices = [];
    const bandHalf = (maxP - minP) * 0.055;
    for (let i = 0; i < bars.length; i++) {
      const x = layout[i].x;
      const yTop = priceToY(emaSlow[i] + bandHalf);
      const yBot = priceToY(emaSlow[i] - bandHalf);
      ribbonVerts[i * 6] = x;
      ribbonVerts[i * 6 + 1] = yTop;
      ribbonVerts[i * 6 + 2] = 0;
      ribbonVerts[i * 6 + 3] = x;
      ribbonVerts[i * 6 + 4] = yBot;
      ribbonVerts[i * 6 + 5] = 0;
      if (i < bars.length - 1) {
        const a = i * 2;
        ribbonIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(ribbonVerts, 3));
    rGeo.setIndex(ribbonIndices);
    rGeo.computeVertexNormals();
    const rMat = new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: palette.isLight ? 0.16 : 0.11,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    slowRibbonMesh = new THREE.Mesh(rGeo, rMat);
    slowRibbonMesh.visible = showTrend;
    ribbonLayer.add(slowRibbonMesh);

    // Key Price Levels (High / Pivot / Low planes)
    levelsGroup = new THREE.Group();
    const pivot = (maxP + minP) * 0.5;
    const spread = (maxP - minP) * 0.18;
    const levels = [
      { p: pivot + spread, opacity: 0.08, wireOp: 0.38 },
      { p: pivot, opacity: 0.12, wireOp: 0.58 },
      { p: pivot - spread, opacity: 0.08, wireOp: 0.38 },
    ];
    for (const lv of levels) {
      const y = priceToY(lv.p);
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(STAGE_WIDTH, 1.3),
        new THREE.MeshBasicMaterial({
          color: palette.accent,
          transparent: true,
          opacity: lv.opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.y = y;
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(STAGE_WIDTH, 0.014, 0.014),
        new THREE.MeshBasicMaterial({
          color: palette.accent,
          transparent: true,
          opacity: lv.wireOp,
        })
      );
      edge.position.set(0, y, 0.65);
      levelsGroup.add(plane, edge);
    }
    levelsGroup.visible = showLevels;
    levelsLayer.add(levelsGroup);
  }

  function rebuildTerrainIfNeeded() {
    disposeMesh(terrainTopMesh);
    disposeMesh(terrainSkirtMesh);
    terrainTopMesh = null;
    terrainSkirtMesh = null;

    if (style !== 'terrain' || bars.length < 3) return;

    const n = bars.length;
    const depthHalf = 0.72;
    const cols = 3; // front, crest, back
    const verts = new Float32Array(n * cols * 3);
    const colors = new Float32Array(n * cols * 3);
    const indices = [];

    for (let i = 0; i < n; i++) {
      const b = bars[i];
      const x = layout[i].x;
      const yClose = priceToY(b.close);
      const yEdge = Math.max(PLOT_BASE_Y + 0.12, yClose - (b.high - b.low) / Math.max(1e-6, maxP - minP) * STAGE_HEIGHT * 0.25);
      const t = (b.close - minP) / Math.max(1e-6, maxP - minP);
      const up = b.close >= b.open;
      _color.copy(up ? _upColor : _downColor).lerp(_accentColor, Math.max(0, t - 0.55) * 0.65);

      const row = [
        [x, yEdge, depthHalf],
        [x, yClose, 0],
        [x, yEdge, -depthHalf],
      ];
      for (let c = 0; c < cols; c++) {
        const idx = (i * cols + c) * 3;
        verts[idx] = row[c][0];
        verts[idx + 1] = row[c][1];
        verts[idx + 2] = row[c][2];
        const shade = c === 1 ? 1.15 : 0.78;
        colors[idx] = Math.min(1, _color.r * shade);
        colors[idx + 1] = Math.min(1, _color.g * shade);
        colors[idx + 2] = Math.min(1, _color.b * shade);
      }

      if (i < n - 1) {
        const a = i * cols;
        const next = (i + 1) * cols;
        indices.push(a, next, a + 1, a + 1, next, next + 1);
        indices.push(a + 1, next + 1, a + 2, a + 2, next + 1, next + 2);
      }
    }

    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    topGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    topGeo.setIndex(indices);
    topGeo.computeVertexNormals();
    const topMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.34,
      clearcoat: 0.62,
      clearcoatRoughness: 0.18,
      side: THREE.DoubleSide,
    });
    terrainTopMesh = new THREE.Mesh(topGeo, topMat);
    candlesLayer.add(terrainTopMesh);

    // Translucent front vertical curtain skirt grounded to floor
    const sVerts = new Float32Array(n * 2 * 3);
    const sColors = new Float32Array(n * 2 * 3);
    const sIdx = [];
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      const x = layout[i].x;
      const yTop = verts[(i * cols) * 3 + 1];
      const up = b.close >= b.open;
      _color.copy(up ? _upColor : _downColor);

      sVerts[i * 6] = x;
      sVerts[i * 6 + 1] = yTop;
      sVerts[i * 6 + 2] = depthHalf;
      sVerts[i * 6 + 3] = x;
      sVerts[i * 6 + 4] = FLOOR_Y + 0.19;
      sVerts[i * 6 + 5] = depthHalf;

      sColors[i * 6] = _color.r;
      sColors[i * 6 + 1] = _color.g;
      sColors[i * 6 + 2] = _color.b;
      sColors[i * 6 + 3] = _color.r * 0.16;
      sColors[i * 6 + 4] = _color.g * 0.16;
      sColors[i * 6 + 5] = _color.b * 0.16;

      if (i < n - 1) {
        const a = i * 2;
        sIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sVerts, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(sColors, 3));
    sGeo.setIndex(sIdx);
    sGeo.computeVertexNormals();
    const sMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: palette.isLight ? 0.34 : 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    terrainSkirtMesh = new THREE.Mesh(sGeo, sMat);
    candlesLayer.add(terrainSkirtMesh);
  }

  function updateInstanceColors() {
    const n = layout.length;
    for (let i = 0; i < n; i++) {
      const item = layout[i];
      const isHovered = i === hoveredIdx;
      const isLatest = i === n - 1;
      _color.copy(item.up ? _upColor : _downColor);
      if (isHovered) {
        _color.lerp(_hoverColor, 0.55);
      } else if (isLatest) {
        _color.lerp(_accentColor, 0.14);
      }
      bodyInst.setColorAt(i, _color);

      _color.copy(item.up ? _upColor : _downColor);
      if (isHovered) _color.lerp(_hoverColor, 0.45);
      volInst.setColorAt(i, _color);
    }
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    if (volInst.instanceColor) volInst.instanceColor.needsUpdate = true;
  }

  function updateInstanceTransforms(progressGlobal = 1, pulse = 0) {
    const n = layout.length;
    const isTerrain = style === 'terrain';
    const isRenko = style === 'renko';

    bodyInst.visible = !isTerrain && n > 0;
    wickInst.visible = !isTerrain && !isRenko && n > 0;
    volInst.visible = showVolume && n > 0;

    for (let i = 0; i < n; i++) {
      const item = layout[i];
      const delay = (i / Math.max(1, n - 1)) * 0.42;
      const localT = progressGlobal >= 1 ? 1 : THREE.MathUtils.clamp((progressGlobal - delay) / 0.58, 0.001, 1);
      const isFreshBar = progressGlobal >= 1 && newBarPop < 1 && i >= n - newBarCount;
      const ease = localT < 1 ? easeOutBack(localT) : isFreshBar ? easeOutBack(newBarPop) : 1;
      const volEase = localT < 1 ? easeOutCubic(localT) : isFreshBar ? easeOutCubic(newBarPop) : 1;
      const isLatest = i === n - 1 && progressGlobal >= 1 && !reducedMotion;
      const isHovered = i === hoveredIdx;
      const breathe = isLatest && newBarPop >= 1 ? 1 + Math.sin(pulse * 2.6) * 0.035 : 1;
      const hoverScale = isHovered ? 1.14 : 1;

      if (!isTerrain) {
        const bw = item.barW * (isRenko ? 0.92 : 0.72) * hoverScale;
        const bd = Math.min(0.68, Math.max(0.24, bw * 1.15)) * hoverScale;
        const bh = Math.max(0.055, item.bodyH * Math.max(0.02, ease) * breathe);
        const by = localT < 1
          ? THREE.MathUtils.lerp(FLOOR_Y + 0.22 + bh * 0.5, item.bodyMidY, Math.min(1, ease))
          : item.bodyMidY;

        _dummy.position.set(item.x, by, 0);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(bw, bh, bd);
        _dummy.updateMatrix();
        bodyInst.setMatrixAt(i, _dummy.matrix);

        if (!isRenko) {
          const wh = Math.max(0.04, item.wickH * Math.min(1, ease));
          const wy = localT < 1
            ? THREE.MathUtils.lerp(FLOOR_Y + 0.22 + wh * 0.5, item.wickMidY, Math.min(1, ease))
            : item.wickMidY;
          _dummy.position.set(item.x, wy, 0);
          _dummy.scale.set(1, wh, 1);
          _dummy.updateMatrix();
          wickInst.setMatrixAt(i, _dummy.matrix);
        }
      }

      if (showVolume) {
        const vh = Math.max(0.03, item.volH * volEase);
        const vw = item.barW * 0.66;
        _dummy.position.set(item.x, FLOOR_Y + 0.19 + vh * 0.5, 0);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(vw, vh, 1);
        _dummy.updateMatrix();
        volInst.setMatrixAt(i, _dummy.matrix);
      }

      // Proxy picking box spans full column height for effortless hover
      _dummy.position.set(item.x, PLOT_BASE_Y + STAGE_HEIGHT * 0.5, 0);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(item.stepX, STAGE_HEIGHT + 0.5, 1.35);
      _dummy.updateMatrix();
      proxyInst.setMatrixAt(i, _dummy.matrix);
    }

    bodyInst.count = isTerrain ? 0 : n;
    wickInst.count = !isTerrain && !isRenko ? n : 0;
    volInst.count = showVolume ? n : 0;
    proxyInst.count = n;

    if (!isTerrain) {
      bodyInst.instanceMatrix.needsUpdate = true;
      if (!isRenko) wickInst.instanceMatrix.needsUpdate = true;
    }
    if (showVolume) {
      volInst.instanceMatrix.needsUpdate = true;
    }
    proxyInst.instanceMatrix.needsUpdate = true;

    if (terrainTopMesh) {
      const sy = progressGlobal >= 1 ? 1 : Math.max(0.01, easeOutCubic(progressGlobal));
      terrainTopMesh.scale.set(1, sy, 1);
      terrainTopMesh.position.y = (1 - sy) * (FLOOR_Y + 0.2);
    }
    if (terrainSkirtMesh) {
      const sy = progressGlobal >= 1 ? 1 : Math.max(0.01, easeOutCubic(progressGlobal));
      terrainSkirtMesh.scale.set(1, sy, 1);
      terrainSkirtMesh.position.y = (1 - sy) * (FLOOR_Y + 0.2);
    }
    if (trendTubeMesh) {
      const sy = progressGlobal >= 1 ? 1 : Math.max(0.01, easeOutCubic(progressGlobal));
      trendTubeMesh.scale.set(1, sy, 1);
    }

    if (n > 0) {
      const lastItem = layout[n - 1];
      beaconGroup.visible = true;
      beaconGroup.position.y = THREE.MathUtils.lerp(FLOOR_Y + 0.3, lastItem.closeY, easeOutCubic(Math.min(1, progressGlobal)));
    } else {
      beaconGroup.visible = false;
    }
  }

  function convertToRenkoIfNeeded(raw) {
    if (!raw.length) return [];
    // If bars already look like Renko bricks (uniform |close-open|), keep them directly
    if (raw.length >= 6) {
      const firstBody = Math.abs(raw[0].close - raw[0].open);
      let uniform = firstBody > 0;
      for (let i = 1; i < Math.min(8, raw.length); i++) {
        if (Math.abs(Math.abs(raw[i].close - raw[i].open) - firstBody) > firstBody * 0.08) {
          uniform = false;
          break;
        }
      }
      if (uniform) return raw.slice(-MAX_BARS);
    }

    let rangeSum = 0;
    for (const b of raw) rangeSum += Math.max(1e-6, b.high - b.low);
    const brickSize = Math.max((rangeSum / raw.length) * 0.72, 1e-4);
    const bricks = [];
    let anchor = Math.round(raw[0].open / brickSize) * brickSize;
    let dir = 0;
    for (const b of raw) {
      for (const px of [b.open, b.low, b.high, b.close]) {
        let guard = 0;
        while (px >= anchor + (dir === -1 ? brickSize * 2 : brickSize) && guard++ < 40) {
          const open = dir === -1 ? anchor + brickSize : anchor;
          const close = open + brickSize;
          bricks.push({
            ...b,
            open,
            close,
            high: Math.max(open, close),
            low: Math.min(open, close),
            boxSize: brickSize,
          });
          anchor = close;
          dir = 1;
        }
        guard = 0;
        while (px <= anchor - (dir === 1 ? brickSize * 2 : brickSize) && guard++ < 40) {
          const open = dir === 1 ? anchor - brickSize : anchor;
          const close = open - brickSize;
          bricks.push({
            ...b,
            open,
            close,
            high: Math.max(open, close),
            low: Math.min(open, close),
            boxSize: brickSize,
          });
          anchor = close;
          dir = -1;
        }
      }
    }
    return bricks.length >= 4 ? bricks.slice(-MAX_BARS) : raw.slice(-MAX_BARS);
  }

  let sourceBars = [];

  function rebuildData(animate = true) {
    const picked = style === 'renko' && !precomputedRenko
      ? convertToRenkoIfNeeded(sourceBars)
      : sourceBars.slice(-MAX_BARS);
    bars = picked.filter(
      (b) =>
        b &&
        Number.isFinite(Number(b.open)) &&
        Number.isFinite(Number(b.high)) &&
        Number.isFinite(Number(b.low)) &&
        Number.isFinite(Number(b.close))
    ).map((b) => {
      const open = Number(b.open);
      const close = Number(b.close);
      const isRenko = style === 'renko';
      return {
        ...b,
        open,
        high: isRenko ? Math.max(open, close) : Number(b.high),
        low: isRenko ? Math.min(open, close) : Number(b.low),
        close,
        volume: Number(b.volume) || 0,
      };
    });

    layout.length = 0;
    hoveredIdx = -1;
    hoverGroup.visible = false;
    hoverPriceLine.visible = false;

    if (!bars.length) {
      bodyInst.count = 0;
      wickInst.count = 0;
      volInst.count = 0;
      proxyInst.count = 0;
      proxyInst.boundingSphere = null;
      proxyInst.boundingBox = null;
      beaconGroup.visible = false;
      disposeMesh(trendTubeMesh);
      disposeMesh(slowRibbonMesh);
      disposeMesh(terrainTopMesh);
      disposeMesh(terrainSkirtMesh);
      trendTubeMesh = slowRibbonMesh = terrainTopMesh = terrainSkirtMesh = null;
      return;
    }

    minP = Infinity;
    maxP = -Infinity;
    maxVol = 0;
    for (const b of bars) {
      if (b.low < minP) minP = b.low;
      if (b.high > maxP) maxP = b.high;
      if (b.volume > maxVol) maxVol = b.volume;
    }
    const pad = (maxP - minP) * 0.12 || Math.abs(maxP || 1) * 0.01;
    minP -= pad;
    maxP += pad;
    if (maxVol <= 0) {
      // Synthesize gentle proportional volume height when feed omits volume (e.g. indices)
      for (const b of bars) {
        const range = Math.abs(b.high - b.low);
        if (range > maxVol) maxVol = range;
      }
      maxVol = Math.max(maxVol, 1e-4);
    }

    const n = bars.length;
    const stepX = STAGE_WIDTH / Math.max(1, n);
    const barW = Math.min(0.56, Math.max(0.11, stepX * 0.88));
    const maxVolH = STAGE_HEIGHT * 0.34;

    for (let i = 0; i < n; i++) {
      const b = bars[i];
      const x = -STAGE_WIDTH * 0.5 + stepX * (i + 0.5);
      const yO = priceToY(b.open);
      const yC = priceToY(b.close);
      const yH = priceToY(b.high);
      const yL = priceToY(b.low);
      const rawV = b.volume > 0 ? b.volume : Math.abs(b.high - b.low);
      const volH = (rawV / maxVol) * maxVolH;

      layout.push({
        x,
        stepX,
        barW,
        up: b.close >= b.open,
        bodyH: Math.max(0.055, Math.abs(yC - yO)),
        bodyMidY: (yO + yC) * 0.5,
        wickH: Math.max(0.05, Math.abs(yH - yL)),
        wickMidY: (yH + yL) * 0.5,
        closeY: yC,
        volH,
      });
    }

    repaintWall();
    rebuildTrendAndLevels();
    rebuildTerrainIfNeeded();
    updateInstanceColors();

    if (animate && !reducedMotion) {
      entranceClock = 0;
      entranceActive = true;
      updateInstanceTransforms(0.02, elapsedTotal);
    } else {
      entranceClock = 1;
      entranceActive = false;
      updateInstanceTransforms(1, elapsedTotal);
    }
    // Recompute InstancedMesh picking bounds whenever bar layout changes;
    // Three.js caches an empty (radius -1) sphere if raycast/compile ran at count = 0.
    proxyInst.computeBoundingSphere();
    proxyInst.boundingBox = null;

    if (currentPreset === 'latest' && !userInteracted && animate && layout.length > 0) {
      setCameraPreset('latest', true);
    }
  }

  function setData(nextBars, opts = {}) {
    sourceBars = Array.isArray(nextBars) ? nextBars : [];
    if (Number.isFinite(opts.decimals)) decimals = opts.decimals;
    if (opts.appearance) appearanceOverride = opts.appearance;
    precomputedRenko = Boolean(opts.precomputedRenko);

    const key = opts.key || `${sourceBars.length}`;
    const sameStream = key === lastDataKey && lastDataKey !== '';
    const shouldAnimate = opts.animate !== undefined ? opts.animate : !sameStream;

    const totalCount = Number.isFinite(opts.totalCount) ? opts.totalCount : sourceBars.length;
    const latest = sourceBars[sourceBars.length - 1];
    const barStamp = latest ? `${latest.realTime ?? latest.time ?? latest.shortLabel ?? ''}` : '';

    if (sameStream && !shouldAnimate && !reducedMotion && sourceBars.length > 0) {
      const diff = totalCount - lastTotalCount;
      if (diff > 0) {
        newBarCount = Math.min(3, diff);
        newBarPop = 0.02;
      } else if (barStamp && barStamp !== lastBarStamp) {
        newBarCount = 1;
        newBarPop = 0.02;
      }
    } else {
      newBarPop = 1;
      newBarCount = 0;
    }

    lastDataKey = key;
    lastTotalCount = totalCount;
    lastBarStamp = barStamp;

    if (opts.style && opts.style !== style) {
      style = opts.style;
    }
    rebuildData(shouldAnimate);
    if (sameStream && !shouldAnimate && lastPointer.active && !isDragging && !disposed) {
      inspectAtClientPoint(lastPointer.x, lastPointer.y, true);
    }
    if (!loop.isRunning() && !disposed) {
      loop.renderOnce();
    }
  }

  function setStyle(nextStyle) {
    if (!['candles', 'renko', 'terrain'].includes(nextStyle) || nextStyle === style) return;
    style = nextStyle;
    rebuildData(true);
    if (!loop.isRunning() && !disposed) loop.renderOnce();
  }

  function setOverlays({ trend, volume, levels } = {}) {
    if (typeof trend === 'boolean') {
      showTrend = trend;
      if (trendTubeMesh) trendTubeMesh.visible = showTrend;
      if (slowRibbonMesh) slowRibbonMesh.visible = showTrend;
    }
    if (typeof volume === 'boolean') {
      showVolume = volume;
      volInst.visible = showVolume && layout.length > 0;
      if (showVolume && layout.length > 0) updateInstanceTransforms(entranceActive ? entranceClock : 1, elapsedTotal);
    }
    if (typeof levels === 'boolean') {
      showLevels = levels;
      if (levelsGroup) levelsGroup.visible = showLevels;
    }
    if (!loop.isRunning() && !disposed) loop.renderOnce();
  }

  function setExplode(value01) {
    explodeTarget = THREE.MathUtils.clamp(Number(value01) || 0, 0, 1);
    if (reducedMotion || isSoftwareGl) {
      explodeCurrent = explodeTarget;
      applyLayerDepths();
      if (!loop.isRunning() && !disposed) loop.renderOnce();
    }
  }

  function getResponsiveFov(aspect) {
    return aspect < 0.96 ? THREE.MathUtils.clamp(39 + (0.96 - aspect) * 32, 39, 54) : 39;
  }

  function getResolvedPreset(name) {
    const key = CAMERA_PRESETS[name] ? name : 'hero';
    const base = CAMERA_PRESETS[key];
    const aspect = Math.max(0.38, viewportAspect || 16 / 9);
    const isPortrait = aspect < 0.92;
    const lastItem = layout.length > 0 ? layout[layout.length - 1] : null;
    const focusY = lastItem
      ? THREE.MathUtils.clamp(lastItem.closeY, PLOT_BASE_Y + 0.9, PLOT_TOP_Y - 0.9)
      : 3.2;

    if (key === 'latest') {
      const lastX = lastItem ? lastItem.x : STAGE_WIDTH * 0.46;
      if (isPortrait) {
        const fovRad = THREE.MathUtils.degToRad(getResponsiveFov(aspect) * 0.5);
        const dist = THREE.MathUtils.clamp(3.9 / (Math.tan(fovRad) * aspect), 10.6, 15.6);
        const visibleHalfW = dist * Math.tan(fovRad) * aspect;
        const tx = THREE.MathUtils.clamp(lastX - visibleHalfW * 0.42, -STAGE_WIDTH * 0.35, STAGE_WIDTH * 0.4);
        return {
          target: new THREE.Vector3(tx, focusY, 0),
          pos: new THREE.Vector3(tx + 1.15, focusY + 1.1, dist),
        };
      }
      const tx = THREE.MathUtils.clamp(lastX - 2.1, -STAGE_WIDTH * 0.35, STAGE_WIDTH * 0.38);
      return {
        target: new THREE.Vector3(tx, focusY, 0),
        pos: new THREE.Vector3(tx + 2.6, focusY + 1.35, 8.6),
      };
    }

    if (!isPortrait) {
      return {
        pos: base.pos.clone(),
        target: base.target.clone(),
      };
    }

    if (key === 'front') {
      const fovRad = THREE.MathUtils.degToRad(getResponsiveFov(aspect) * 0.5);
      const fitZ = THREE.MathUtils.clamp(17.8 / (2 * Math.tan(fovRad) * aspect), 16.5, 38.0);
      return {
        target: new THREE.Vector3(0.4, 3.2, 0),
        pos: new THREE.Vector3(0.4, 3.6, fitZ),
      };
    }

    if (key === 'hero') {
      const scale = THREE.MathUtils.clamp(1.0 / aspect, 1.0, 1.72);
      return {
        target: new THREE.Vector3(3.1, 3.1, 0),
        pos: new THREE.Vector3(6.3, 3.1 + 2.4 * Math.min(scale, 1.35), 11.2 * scale),
      };
    }

    if (key === 'fly') {
      const scale = THREE.MathUtils.clamp(0.95 / aspect, 1.0, 1.5);
      return {
        target: new THREE.Vector3(4.6, focusY, 0),
        pos: new THREE.Vector3(4.6 + 4.4 * scale, focusY - 0.4, 7.6 * scale),
      };
    }

    // iso
    const isoScale = THREE.MathUtils.clamp(0.95 / aspect, 1.0, 1.55);
    const offset = base.pos.clone().sub(base.target).multiplyScalar(isoScale);
    const target = new THREE.Vector3(1.8, base.target.y, base.target.z);
    return { target, pos: target.clone().add(offset) };
  }

  function applyPresetImmediate(name) {
    const pose = getResolvedPreset(name);
    camera.position.copy(pose.pos);
    controls.target.copy(pose.target);
    controls.update();
    camTransition = null;
  }

  function setCameraPreset(name, instant = false) {
    const key = CAMERA_PRESETS[name] ? name : 'hero';
    currentPreset = key;
    userInteracted = false;
    clearHover();
    if (instant || reducedMotion) {
      applyPresetImmediate(key);
      if (!loop.isRunning() && !disposed) loop.renderOnce();
      return;
    }
    camTransition = getResolvedPreset(key);
  }

  function setAutoOrbit(enabled) {
    orbitEnabled = Boolean(enabled) && !isSoftwareGl && !reducedMotion;
    if (orbitEnabled) userInteracted = false;
  }

  function setPanMode(enabled) {
    panMode = Boolean(enabled);
    controls.touches.ONE = panMode ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    controls.mouseButtons.LEFT = panMode ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    canvas.classList.toggle('is-pan-mode', panMode);
  }

  function clampControlsTarget() {
    const minX = -STAGE_WIDTH * 0.56;
    const maxX = STAGE_WIDTH * 0.58;
    const minY = FLOOR_Y + 0.3;
    const maxY = PLOT_TOP_Y + 1.2;
    const minZ = -3.4;
    const maxZ = 3.4;
    const nx = THREE.MathUtils.clamp(controls.target.x, minX, maxX);
    const ny = THREE.MathUtils.clamp(controls.target.y, minY, maxY);
    const nz = THREE.MathUtils.clamp(controls.target.z, minZ, maxZ);
    const dx = nx - controls.target.x;
    const dy = ny - controls.target.y;
    const dz = nz - controls.target.z;
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      controls.target.set(nx, ny, nz);
      camera.position.x += dx;
      camera.position.y += dy;
      camera.position.z += dz;
    }
  }

  function refreshTheme(nextAppearance = null) {
    if (nextAppearance) appearanceOverride = nextAppearance;
    applyPalette();
    if (!loop.isRunning() && !disposed) loop.renderOnce();
  }

  function applyLayerDepths() {
    const e = explodeCurrent;
    volumeLayer.position.z = THREE.MathUtils.lerp(-0.92, -2.55, e);
    levelsLayer.position.z = THREE.MathUtils.lerp(0.0, -0.85, e);
    ribbonLayer.position.z = THREE.MathUtils.lerp(-0.46, -1.65, e);
    candlesLayer.position.z = 0;
    trendLayer.position.z = THREE.MathUtils.lerp(0.48, 1.48, e);
    wallMesh.position.z = THREE.MathUtils.lerp(-1.82, -3.55, e);

    // Subtle width stretch on floor plinth when exploded so everything remains grounded
    const depthScale = THREE.MathUtils.lerp(1, 1.55, e);
    plinthMesh.scale.z = depthScale;
    trimMesh.scale.z = depthScale;
    floorGridMesh.scale.y = depthScale;
    const shiftZ = THREE.MathUtils.lerp(-0.35, -0.78, e);
    plinthMesh.position.z = shiftZ;
    trimMesh.position.z = shiftZ;
    floorGridMesh.position.z = shiftZ;
    frontTimeMesh.position.z = shiftZ + 2.3 * depthScale + 0.30;
  }

  function resize() {
    if (disposed || !hostEl) return;
    const rect = hostEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w <= 1 || h <= 1) return;
    const aspect = w / h;
    const orientationChanged = Math.abs(aspect - viewportAspect) > 0.08;
    viewportW = w;
    viewportH = h;
    viewportAspect = aspect;
    camera.aspect = aspect;
    camera.fov = getResponsiveFov(aspect);
    camera.updateProjectionMatrix();
    controls.maxDistance = aspect < 0.92 ? 48.0 : 36.0;
    syncFogDensity();
    const maxDpr = w <= 768 ? 1.75 : 2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(w, h, false);
    if (!userInteracted && !camTransition && orientationChanged) {
      applyPresetImmediate(currentPreset);
    }
  }

  // Throttled pointer raycasting for hover inspection (plus touch tap-to-inspect)
  let isDragging = false;
  let downX = 0;
  let downY = 0;
  const activeTouchIds = new Set();
  let wasMultiTouch = false;
  const lastPointer = { x: 0, y: 0, active: false };

  function buildScreenCoords(item, rect, pointerX, pointerY) {
    _projVec.set(item.x, item.closeY, 0).project(camera);
    if (_projVec.z > 1) return null;
    _axisProjVec.set(item.x, FLOOR_Y + 0.05, frontTimeMesh.position.z).project(camera);
    _priceProjVec.set(STAGE_WIDTH * 0.5 + 0.55, item.closeY, 0).project(camera);
    const x = ((_projVec.x + 1) * 0.5) * rect.width;
    const y = ((-_projVec.y + 1) * 0.5) * rect.height;
    const axisVisible = _axisProjVec.z <= 1;
    const priceVisible = _priceProjVec.z <= 1;
    return {
      x,
      y,
      pointerX: Number.isFinite(pointerX) ? pointerX : x,
      pointerY: Number.isFinite(pointerY) ? pointerY : y,
      axisX: axisVisible ? ((_axisProjVec.x + 1) * 0.5) * rect.width : NaN,
      axisY: axisVisible ? ((-_axisProjVec.y + 1) * 0.5) * rect.height : NaN,
      priceAxisX: priceVisible ? ((_priceProjVec.x + 1) * 0.5) * rect.width : NaN,
      priceAxisY: priceVisible ? ((-_priceProjVec.y + 1) * 0.5) * rect.height : NaN,
    };
  }

  function clearHover() {
    if (hoveredIdx === -1) return;
    hoveredIdx = -1;
    hoverGroup.visible = false;
    hoverPriceLine.visible = false;
    updateInstanceColors();
    updateInstanceTransforms(entranceActive ? entranceClock : 1, elapsedTotal);
    onHoverBar?.(null, -1, null);
    if (!loop.isRunning() && !disposed) loop.renderOnce();
  }

  function inspectAtClientPoint(clientX, clientY, allowSameIndexUpdate = false) {
    if (!layout.length) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    _pointer.x = (localX / rect.width) * 2 - 1;
    _pointer.y = -(localY / rect.height) * 2 + 1;

    if (proxyInst.count > 0 && (!proxyInst.boundingSphere || proxyInst.boundingSphere.radius <= 0)) {
      proxyInst.computeBoundingSphere();
    }
    camera.updateMatrixWorld();
    proxyInst.updateMatrixWorld();
    _raycaster.setFromCamera(_pointer, camera);
    const hits = _raycaster.intersectObject(proxyInst, false);
    const nextIdx = hits.length > 0 && typeof hits[0].instanceId === 'number' ? hits[0].instanceId : -1;

    if (nextIdx !== hoveredIdx) {
      hoveredIdx = nextIdx;
      updateInstanceColors();
      updateInstanceTransforms(entranceActive ? entranceClock : 1, elapsedTotal);
      if (hoveredIdx >= 0 && hoveredIdx < layout.length) {
        const item = layout[hoveredIdx];
        hoverGroup.visible = true;
        hoverGroup.position.x = item.x;
        hoverPillar.scale.x = Math.max(0.7, item.stepX * 2.8);
        hoverPriceLine.visible = true;
        hoverPriceLine.position.y = item.closeY;
        hoverPriceLine.material.color.set(item.up ? palette.up : palette.down);
        onHoverBar?.(bars[hoveredIdx], hoveredIdx, buildScreenCoords(item, rect, localX, localY));
      } else {
        hoverGroup.visible = false;
        hoverPriceLine.visible = false;
        onHoverBar?.(null, -1, null);
      }
      if (!loop.isRunning() && !disposed) loop.renderOnce();
    } else if (allowSameIndexUpdate && hoveredIdx >= 0 && hoveredIdx < layout.length) {
      const item = layout[hoveredIdx];
      onHoverBar?.(bars[hoveredIdx], hoveredIdx, buildScreenCoords(item, rect, localX, localY));
    }
  }

  // Cancel scripted camera transition and hide floating hover card when user grabs OrbitControls
  const handleControlsStart = () => {
    camTransition = null;
    userInteracted = true;
    clearHover();
  };
  controls.addEventListener('start', handleControlsStart);

  const handlePointerDown = (e) => {
    if (e.pointerType === 'touch') {
      activeTouchIds.add(e.pointerId);
      if (activeTouchIds.size > 1) {
        wasMultiTouch = true;
        isDragging = true;
        clearHover();
      }
    }
    downX = e.clientX;
    downY = e.clientY;
    if (activeTouchIds.size <= 1) isDragging = false;
  };

  const handlePointerMove = (e) => {
    if (e.buttons === 0 && e.pointerType !== 'touch') {
      isDragging = false;
    }
    if (e.pointerType === 'touch') {
      if (Math.abs(e.clientX - downX) > 6 || Math.abs(e.clientY - downY) > 6) {
        isDragging = true;
        clearHover();
      }
      return;
    }
    if (e.buttons !== 0 && (Math.abs(e.clientX - downX) > 4 || Math.abs(e.clientY - downY) > 4)) {
      isDragging = true;
      lastPointer.active = false;
      clearHover();
      return;
    }
    if (!layout.length || isDragging) return;
    lastPointer.x = e.clientX;
    lastPointer.y = e.clientY;
    lastPointer.active = true;
    const now = performance.now();
    if (now - lastRaycastMs < 24) return;
    lastRaycastMs = now;
    inspectAtClientPoint(e.clientX, e.clientY, true);
  };

  const handlePointerLeave = () => {
    isDragging = false;
    lastPointer.active = false;
    clearHover();
  };

  const handleWindowPointerEnd = (e) => {
    if (e && e.pointerType === 'touch') {
      activeTouchIds.delete(e.pointerId);
      if (activeTouchIds.size === 0) wasMultiTouch = false;
    }
    isDragging = false;
  };

  const handlePointerUp = (e) => {
    const moved = Math.abs(e.clientX - downX) > 7 || Math.abs(e.clientY - downY) > 7;
    if (e.pointerType === 'touch') {
      activeTouchIds.delete(e.pointerId);
      const shouldInspect = !wasMultiTouch && !isDragging && !moved && activeTouchIds.size === 0;
      if (activeTouchIds.size === 0) wasMultiTouch = false;
      isDragging = false;
      if (shouldInspect) {
        inspectAtClientPoint(e.clientX, e.clientY, true);
      }
      return;
    }
    isDragging = false;
  };

  const handleDoubleClick = () => {
    setCameraPreset(currentPreset || 'hero');
  };

  canvas.addEventListener('pointerdown', handlePointerDown, { passive: true });
  canvas.addEventListener('pointermove', handlePointerMove, { passive: true });
  canvas.addEventListener('pointerup', handlePointerUp, { passive: true });
  canvas.addEventListener('pointerleave', handlePointerLeave, { passive: true });
  canvas.addEventListener('dblclick', handleDoubleClick, { passive: true });
  window.addEventListener('pointerup', handleWindowPointerEnd, { passive: true });
  window.addEventListener('pointercancel', handleWindowPointerEnd, { passive: true });

  const loop = createSafeRenderLoop(renderer, (dt) => {
    if (disposed) return;
    elapsedTotal += dt;

    // 1. Cascading 3D rise entrance & live new-bar pop-in
    if (entranceActive) {
      entranceClock = Math.min(1, entranceClock + dt * 1.18);
      updateInstanceTransforms(entranceClock, elapsedTotal);
      if (entranceClock >= 1) entranceActive = false;
    } else if (newBarPop < 1 && layout.length > 0) {
      newBarPop = Math.min(1, newBarPop + dt * 2.6);
      updateInstanceTransforms(1, elapsedTotal);
      if (newBarPop >= 1) newBarCount = 0;
    } else if (layout.length > 0 && !reducedMotion && style !== 'terrain') {
      // Gentle live breathing on latest candle + gold beacon rotation
      const lastIdx = layout.length - 1;
      const item = layout[lastIdx];
      const isRenko = style === 'renko';
      const hoverScale = lastIdx === hoveredIdx ? 1.14 : 1;
      const breathe = 1 + Math.sin(elapsedTotal * 2.4) * 0.032;
      const bw = item.barW * (isRenko ? 0.92 : 0.72) * hoverScale;
      const bd = Math.min(0.68, Math.max(0.24, bw * 1.15)) * hoverScale;
      _dummy.position.set(item.x, item.bodyMidY, 0);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(bw, Math.max(0.055, item.bodyH * breathe), bd);
      _dummy.updateMatrix();
      bodyInst.setMatrixAt(lastIdx, _dummy.matrix);
      bodyInst.instanceMatrix.needsUpdate = true;
    }

    // 2. Brushed-gold beacon diamond spin & subtle halo luster
    if (beaconGroup.visible && !reducedMotion) {
      beaconDiamond.rotation.y += dt * 1.4;
      beaconDiamond.rotation.x = Math.sin(elapsedTotal * 1.1) * 0.25;
      beaconHalo.material.opacity = 0.42 + Math.sin(elapsedTotal * 2.2) * 0.16;
    }

    // 3. Smooth damped exploded Z-depth layers
    if (Math.abs(explodeTarget - explodeCurrent) > 0.0008) {
      explodeCurrent = THREE.MathUtils.damp(explodeCurrent, explodeTarget, 6.5, dt);
      applyLayerDepths();
    }

    // 4. Floating golden dust motes
    if (!reducedMotion) {
      const posAttr = moteGeo.attributes.position;
      for (let i = 0; i < MOTE_COUNT; i++) {
        const phase = motePhases[i];
        let x = posAttr.getX(i) + dt * 0.16;
        let y = posAttr.getY(i) + Math.sin(elapsedTotal * 0.7 + phase) * dt * 0.09;
        if (x > STAGE_WIDTH * 0.5 + 3) x = -STAGE_WIDTH * 0.5 - 3;
        if (y > PLOT_TOP_Y + 2.4) y = PLOT_BASE_Y;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;
    }

    // 5. Damped camera preset transitions
    if (camTransition) {
      const lambda = 5.4;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, camTransition.pos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, camTransition.pos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, camTransition.pos.z, lambda, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, camTransition.target.x, lambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, camTransition.target.y, lambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, camTransition.target.z, lambda, dt);
      if (
        camera.position.distanceToSquared(camTransition.pos) < 0.0015 &&
        controls.target.distanceToSquared(camTransition.target) < 0.0015
      ) {
        camera.position.copy(camTransition.pos);
        controls.target.copy(camTransition.target);
        camTransition = null;
      }
    } else if (orbitEnabled && !userInteracted && hoveredIdx === -1) {
      // Gentle sinusoidal scenic sway around the resolved preset (keeps chart always facing viewer!)
      const preset = getResolvedPreset(currentPreset);
      const swayScale = viewportAspect < 0.92 ? 0.35 : 1;
      const swayX = Math.sin(elapsedTotal * 0.24) * 2.1 * swayScale;
      const swayY = Math.cos(elapsedTotal * 0.19) * 0.45 * swayScale;
      _vec3.set(preset.pos.x + swayX, preset.pos.y + swayY, preset.pos.z);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _vec3.x, 1.8, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _vec3.y, 1.8, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _vec3.z, 1.8, dt);
    }

    controls.update();
    clampControlsTarget();
    renderer.render(scene, camera);
  });

  const detachContext = attachContextLossHandlers(canvas, {
    onLost: () => {
      loop.stop();
      onContextLost?.();
    },
    onRestored: () => {
      applyPalette();
      resize();
      loop.start();
      onContextRestored?.();
    },
  });

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(hostEl);
  } else {
    window.addEventListener('resize', resize, { passive: true });
  }

  // Initial setup
  applyPalette();
  applyLayerDepths();
  resize();
  if (!isSoftwareGl) {
    try {
      renderer.compile(scene, camera);
    } catch {
      // Ignore pre-warm failure
    }
  }

  function start() {
    if (disposed) return;
    resize();
    if (reducedMotion) {
      loop.renderOnce();
    } else {
      loop.start();
    }
  }

  function stop() {
    loop.stop();
  }

  function replayEntrance() {
    if (!bars.length || reducedMotion) return;
    entranceClock = 0;
    entranceActive = true;
    updateInstanceTransforms(0.02, elapsedTotal);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    loop.dispose();
    detachContext();
    resizeObserver?.disconnect();
    window.removeEventListener('resize', resize);
    controls.removeEventListener('start', handleControlsStart);
    canvas.removeEventListener('pointerdown', handlePointerDown);
    canvas.removeEventListener('pointermove', handlePointerMove);
    canvas.removeEventListener('pointerup', handlePointerUp);
    canvas.removeEventListener('pointerleave', handlePointerLeave);
    canvas.removeEventListener('dblclick', handleDoubleClick);
    window.removeEventListener('pointerup', handleWindowPointerEnd);
    window.removeEventListener('pointercancel', handleWindowPointerEnd);
    controls.dispose();

    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    trendTubeMesh = slowRibbonMesh = terrainTopMesh = terrainSkirtMesh = levelsGroup = null;
    floorGridTex.dispose();
    wallTex.dispose();
    frontTimeTex.dispose();
    beaconTagTex.dispose();
    shadowTex.dispose();
    glowTex.dispose();
    envTarget?.dispose();
    renderer.dispose();
    canvas.remove();
  }

  return {
    setData,
    setStyle,
    setOverlays,
    setExplode,
    setCameraPreset,
    setAutoOrbit,
    setPanMode,
    refreshTheme,
    replayEntrance,
    resize,
    start,
    stop,
    dispose,
    isSoftwareGl,
  };
}
