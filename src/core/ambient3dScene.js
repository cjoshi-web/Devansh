/**
 * Ambient 3D Obsidian-Gold Spatial Backdrop for the Devansh Landing Hero.
 *
 * Renders a restrained, luxury architectural 3D scene behind the hero content:
 * - Slowly undulating 3D market-wave terrain ribbon (obsidian surface + fine gold mesh)
 * - Interlocking 3-ring brushed-gold orbital gyroscope framing the golden money tree
 * - Instanced brushed-gold octahedral prisms & floating dust motes with mouse/scroll parallax
 *
 * Strictly obeys software-WebGL pacing, RoomEnvironment IBL, and prefers-reduced-motion.
 */
import * as THREE from 'three';
import {
  applyStudioEnvironment,
  attachContextLossHandlers,
  createSafeRenderLoop,
  createSoftGlowTexture,
  createStudioRenderer,
  prefersReducedMotion,
} from './webgl3d.js';

const PRISM_COUNT = 22;
const DUST_COUNT = 90;
const BG_HEX = '#070b12';

// Pre-allocated math helpers — zero GC inside animation loop
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export function createAmbient3DScene(canvas, hostEl) {
  if (!canvas || !hostEl) return null;

  const { renderer, isSoftwareGl } = createStudioRenderer(canvas, {
    alpha: false,
    exposure: 1.08,
  });
  const reducedMotion = prefersReducedMotion();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_HEX);
  scene.fog = new THREE.FogExp2(BG_HEX, 0.048);

  const envTarget = applyStudioEnvironment(renderer, scene, 0.8);

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 80);
  camera.position.set(0, 2.2, 11.2);
  camera.lookAt(0, 0.4, 0);

  // Warm key + cool hemisphere fill + crisp golden rim
  const hemi = new THREE.HemisphereLight('#8fb8f0', '#120d06', 0.7);
  scene.add(hemi);

  const key = new THREE.DirectionalLight('#ffefc8', 1.85);
  key.position.set(8, 12, 9);
  scene.add(key);

  const rim = new THREE.DirectionalLight('#eab308', 1.15);
  rim.position.set(-10, 6, -8);
  scene.add(rim);

  // 1. Undulating 3D Architectural Market Wave Terrain
  const segX = 48;
  const segZ = 22;
  const waveGeo = new THREE.PlaneGeometry(34, 16, segX, segZ);
  waveGeo.rotateX(-Math.PI * 0.5);
  const waveBaseY = new Float32Array(waveGeo.attributes.position.count);
  const waveBaseX = new Float32Array(waveGeo.attributes.position.count);
  const waveBaseZ = new Float32Array(waveGeo.attributes.position.count);
  for (let i = 0; i < waveGeo.attributes.position.count; i++) {
    waveBaseX[i] = waveGeo.attributes.position.getX(i);
    waveBaseY[i] = waveGeo.attributes.position.getY(i);
    waveBaseZ[i] = waveGeo.attributes.position.getZ(i);
  }

  const waveSolidMat = new THREE.MeshStandardMaterial({
    color: '#0a101c',
    roughness: 0.72,
    metalness: 0.25,
    flatShading: false,
  });
  const waveSolid = new THREE.Mesh(waveGeo, waveSolidMat);
  waveSolid.position.set(0, -3.15, -2.5);
  scene.add(waveSolid);

  const waveWireMat = new THREE.MeshBasicMaterial({
    color: '#d4a11c',
    wireframe: true,
    transparent: true,
    opacity: 0.16,
  });
  const waveWire = new THREE.Mesh(waveGeo, waveWireMat);
  waveWire.position.set(0, -3.12, -2.5);
  scene.add(waveWire);

  // Secondary elevated cyan market-pulse contour line gliding across the wave
  const ribbonPts = [];
  for (let i = 0; i <= 40; i++) {
    const x = -14 + (i / 40) * 28;
    ribbonPts.push(new THREE.Vector3(x, -1.5, -1.8));
  }
  const ribbonGeo = new THREE.BufferGeometry().setFromPoints(ribbonPts);
  const ribbonMat = new THREE.LineBasicMaterial({
    color: '#06b6d4',
    transparent: true,
    opacity: 0.26,
  });
  const ribbonLine = new THREE.Line(ribbonGeo, ribbonMat);
  scene.add(ribbonLine);

  // 2. Composite 3-Ring Brushed-Gold Orbital Gyroscope (frames the Golden Money Tree)
  const gyroGroup = new THREE.Group();
  gyroGroup.position.set(3.25, 0.55, -2.2);
  scene.add(gyroGroup);

  const goldRingMat = new THREE.MeshPhysicalMaterial({
    color: '#f3c64f',
    metalness: 0.96,
    roughness: 0.16,
    clearcoat: 0.7,
    emissive: '#a16207',
    emissiveIntensity: 0.18,
  });
  const fineRingMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    metalness: 0.9,
    roughness: 0.24,
    transparent: true,
    opacity: 0.55,
  });
  const tealRingMat = new THREE.MeshStandardMaterial({
    color: '#22d3ee',
    metalness: 0.78,
    roughness: 0.28,
    transparent: true,
    opacity: 0.28,
  });

  const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.024, 14, 96), goldRingMat);
  const ringMid = new THREE.Mesh(new THREE.TorusGeometry(2.92, 0.015, 12, 84), fineRingMat);
  const ringInner = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.012, 10, 72), tealRingMat);
  ringOuter.rotation.set(0.55, 0.35, 0);
  ringMid.rotation.set(-0.7, 0.6, 0.4);
  ringInner.rotation.set(1.1, -0.4, 0.2);

  // 4 cardinal metallic ticks on outer ring
  const tickGeo = new THREE.OctahedronGeometry(0.095, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const tick = new THREE.Mesh(tickGeo, goldRingMat);
    tick.position.set(Math.cos(a) * 3.55, Math.sin(a) * 3.55, 0);
    ringOuter.add(tick);
  }
  gyroGroup.add(ringOuter, ringMid, ringInner);

  // 3. Instanced Floating Metallic Prisms (gold & soft teal accents)
  const prismGeo = new THREE.OctahedronGeometry(0.14, 0);
  const prismMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    metalness: 0.9,
    roughness: 0.2,
    clearcoat: 0.5,
  });
  const prismInst = new THREE.InstancedMesh(prismGeo, prismMat, PRISM_COUNT);
  prismInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  prismInst.frustumCulled = false;

  const prismMeta = [];
  for (let i = 0; i < PRISM_COUNT; i++) {
    const side = i % 3 === 0 ? -1 : 1;
    const x = side * (1.8 + Math.random() * 8.2) + (Math.random() - 0.5) * 2.5;
    const y = -1.6 + Math.random() * 6.2;
    const z = -6.5 + Math.random() * 7.5;
    const scale = 0.48 + Math.random() * 1.15;
    prismMeta.push({
      x,
      y,
      z,
      scale,
      phase: Math.random() * Math.PI * 2,
      speed: 0.35 + Math.random() * 0.65,
      rotSpeed: (Math.random() - 0.5) * 0.9,
    });
    _color.set(i % 5 === 0 ? '#22d3ee' : i % 2 === 0 ? '#facc15' : '#eab308');
    prismInst.setColorAt(i, _color);
  }
  if (prismInst.instanceColor) prismInst.instanceColor.needsUpdate = true;
  scene.add(prismInst);

  // 4. Soft Golden Dust Motes
  const glowTex = createSoftGlowTexture(64);
  const dustPos = new Float32Array(DUST_COUNT * 3);
  const dustPhases = new Float32Array(DUST_COUNT);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 24;
    dustPos[i * 3 + 1] = -2.4 + Math.random() * 8.8;
    dustPos[i * 3 + 2] = -7 + Math.random() * 9.5;
    dustPhases[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: glowTex,
    color: '#fde047',
    size: 0.19,
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);

  // Pointer & scroll parallax state
  let targetPtrX = 0;
  let targetPtrY = 0;
  let ptrX = 0;
  let ptrY = 0;
  let scrollRatio = 0;
  let elapsed = 0;
  let disposed = false;

  const handlePointerMove = (e) => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    targetPtrX = (e.clientX / w - 0.5) * 2;
    targetPtrY = (e.clientY / h - 0.5) * 2;
  };
  window.addEventListener('pointermove', handlePointerMove, { passive: true });

  function updateWave(t) {
    const pos = waveGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = waveBaseX[i];
      const bz = waveBaseZ[i];
      const ridge =
        Math.sin(bx * 0.28 + t * 0.55) * 0.52 +
        Math.cos(bz * 0.42 - t * 0.38) * 0.38 +
        Math.sin((bx + bz) * 0.22 + t * 0.3) * 0.28 +
        bx * 0.038;
      pos.setY(i, waveBaseY[i] + ridge);
    }
    pos.needsUpdate = true;
    waveGeo.computeVertexNormals();

    const rPos = ribbonGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const x = rPos.getX(i);
      const y =
        -1.55 +
        Math.sin(x * 0.36 + t * 0.85) * 0.48 +
        Math.cos(x * 0.18 - t * 0.42) * 0.26 +
        x * 0.045;
      rPos.setY(i, y);
    }
    rPos.needsUpdate = true;
  }

  function resize() {
    if (disposed || !hostEl) return;
    const rect = hostEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w <= 1 || h <= 1) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    // Center the gyroscope softly when hero stacks into 1 column on narrow screens
    const isStacked = w < 1024;
    gyroGroup.position.x = isStacked ? 0 : 3.25;
    gyroGroup.position.y = isStacked ? -0.35 : 0.6;
    gyroGroup.scale.setScalar(isStacked ? 0.76 : 1);
  }

  const loop = createSafeRenderLoop(renderer, (dt) => {
    if (disposed) return;
    elapsed += dt;

    ptrX = THREE.MathUtils.damp(ptrX, targetPtrX, 3.2, dt);
    ptrY = THREE.MathUtils.damp(ptrY, targetPtrY, 3.2, dt);

    if (!reducedMotion) {
      updateWave(elapsed);

      ringOuter.rotation.z += dt * 0.095;
      ringOuter.rotation.y += dt * 0.04;
      ringMid.rotation.x += dt * 0.075;
      ringMid.rotation.z -= dt * 0.065;
      ringInner.rotation.y -= dt * 0.13;
      ringInner.rotation.x += dt * 0.05;

      for (let i = 0; i < PRISM_COUNT; i++) {
        const m = prismMeta[i];
        const bob = Math.sin(elapsed * m.speed + m.phase) * 0.36;
        _dummy.position.set(m.x, m.y + bob, m.z);
        _dummy.rotation.set(elapsed * m.rotSpeed + m.phase, elapsed * m.rotSpeed * 1.3, 0);
        _dummy.scale.setScalar(m.scale);
        _dummy.updateMatrix();
        prismInst.setMatrixAt(i, _dummy.matrix);
      }
      prismInst.instanceMatrix.needsUpdate = true;

      const dAttr = dustGeo.attributes.position;
      for (let i = 0; i < DUST_COUNT; i++) {
        let x = dAttr.getX(i) + dt * 0.18;
        let y = dAttr.getY(i) + Math.sin(elapsed * 0.6 + dustPhases[i]) * dt * 0.08;
        if (x > 12) x = -12;
        if (y > 6.5) y = -2.2;
        dAttr.setXY(i, x, y);
      }
      dAttr.needsUpdate = true;
    }

    // Damped camera parallax from mouse + scroll depth
    const camX = ptrX * 0.95;
    const camY = 2.2 - ptrY * 0.55 - scrollRatio * 1.15;
    const camZ = 11.2 + scrollRatio * 2.2;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, camX, 3.4, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, camY, 3.4, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, camZ, 3.4, dt);
    camera.lookAt(ptrX * 0.25, 0.35 - scrollRatio * 0.5, -1.2);

    renderer.render(scene, camera);
  });

  const detachContext = attachContextLossHandlers(canvas, {
    onLost: () => loop.stop(),
    onRestored: () => {
      resize();
      loop.start();
    },
  });

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(hostEl);
  } else {
    window.addEventListener('resize', resize, { passive: true });
  }

  // Initial pose
  updateWave(0);
  for (let i = 0; i < PRISM_COUNT; i++) {
    const m = prismMeta[i];
    _dummy.position.set(m.x, m.y, m.z);
    _dummy.rotation.set(m.phase, m.phase * 0.7, 0);
    _dummy.scale.setScalar(m.scale);
    _dummy.updateMatrix();
    prismInst.setMatrixAt(i, _dummy.matrix);
  }
  prismInst.instanceMatrix.needsUpdate = true;
  resize();

  if (!isSoftwareGl) {
    try {
      renderer.compile(scene, camera);
    } catch {
      // Ignore pre-warm error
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

  function setScrollRatio(r) {
    scrollRatio = THREE.MathUtils.clamp(Number(r) || 0, 0, 1.5);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    loop.dispose();
    detachContext();
    resizeObserver?.disconnect();
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('resize', resize);
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    glowTex.dispose();
    envTarget?.dispose();
    renderer.dispose();
  }

  return { start, stop, setScrollRatio, resize, dispose };
}
