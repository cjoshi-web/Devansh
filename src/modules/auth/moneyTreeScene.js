/**
 * Gentle Breeze & Falling Money Animation for the Login Page Clay Money Tree.
 * Renders curled clay-styled Indian rupee notes, spinning brushed-gold coins,
 * soft breeze wisps, and floating warm golden motes on a retina canvas.
 * Pauses automatically when hidden, off-view, or when reduced motion is preferred.
 */

const NOTE_PALETTES = [
  // Muted sage-olive (₹500 clay tone)
  {
    base: '#9aa68f',
    light: '#c7d1ba',
    dark: '#5b6652',
    band: '#b5c1a8',
    border: '#717d67',
    ink: '#353d2e',
  },
  // Warm saffron-amber (₹200 clay tone)
  {
    base: '#d99243',
    light: '#f3be72',
    dark: '#89511b',
    band: '#e9ac5d',
    border: '#b57028',
    ink: '#4d2a0a',
  },
  // Antique champagne-gold clay tone
  {
    base: '#c4aa82',
    light: '#ead7b4',
    dark: '#796444',
    band: '#d7c099',
    border: '#9c835d',
    ink: '#473923',
  },
];

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function createMoneyTreeScene(canvas) {
  if (!canvas) {
    return { start: () => {}, stop: () => {}, destroy: () => {} };
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { start: () => {}, stop: () => {}, destroy: () => {} };
  }

  const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = null;
  let running = false;
  let lastTime = 0;
  let elapsed = 0;
  let seeded = false;

  const notes = [];
  const coins = [];
  const motes = [];
  const wisps = [];

  function getCounts() {
    const isCompact = width < 480 || height < 420;
    return {
      notes: isCompact ? 7 : 12,
      coins: isCompact ? 9 : 15,
      motes: isCompact ? 12 : 22,
      wisps: isCompact ? 2 : 3,
    };
  }

  function resize() {
    const host = canvas.parentElement;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const nextW = Math.round(rect.width);
    const nextH = Math.round(rect.height);
    if (nextW <= 0 || nextH <= 0) return;

    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (nextW !== width || nextH !== height) {
      width = nextW;
      height = nextH;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      syncParticleCounts();
    }
  }

  /**
   * Compute an approximate bounding rect of the rendered 3:4 clay tree image
   * inside the stage (matching object-fit: contain; object-position: center 46%).
   */
  function getTreeBounds() {
    const imgRatio = 3 / 4;
    const boxRatio = width / Math.max(1, height);
    let drawW;
    let drawH;
    if (boxRatio > imgRatio) {
      drawH = height;
      drawW = drawH * imgRatio;
    } else {
      drawW = width;
      drawH = drawW / imgRatio;
    }
    const left = (width - drawW) * 0.5;
    const top = (height - drawH) * 0.46;
    return { left, top, drawW, drawH };
  }

  function spawnCanopyPoint() {
    const { left, top, drawW, drawH } = getTreeBounds();
    const angle = rand(0, Math.PI * 2);
    const radius = Math.sqrt(Math.random());
    // Canopy sits roughly centered horizontally, upper-middle vertically
    const nx = 0.5 + Math.cos(angle) * radius * 0.36;
    const ny = 0.40 + Math.sin(angle) * radius * 0.14;
    return {
      x: left + nx * drawW,
      y: top + ny * drawH,
      endY: Math.min(height * 0.94, top + drawH * rand(0.84, 0.96)),
    };
  }

  function createNote(prewarm = false) {
    const depth = rand(0.62, 1.08);
    const { x, y, endY } = spawnCanopyPoint();
    const scaleRef = clamp(Math.min(width, height) / 560, 0.72, 1.12);
    const note = {
      x,
      y,
      startY: y,
      endY,
      depth,
      w: rand(22, 30) * depth * scaleRef,
      h: rand(12, 16) * depth * scaleRef,
      vy: rand(13, 24) * (0.7 + depth * 0.35),
      swayAmp: rand(10, 22) * depth,
      swayFreq: rand(0.9, 1.65),
      swayPhase: rand(0, Math.PI * 2),
      rot: rand(-0.6, 0.6),
      rotSpeed: rand(-0.55, 0.55),
      tiltPhase: rand(0, Math.PI * 2),
      tiltSpeed: rand(1.1, 2.05),
      curl: rand(2.6, 5.2) * depth * scaleRef,
      windFactor: rand(0.65, 1.15),
      maxAlpha: rand(0.56, 0.9) * clamp(depth, 0.68, 1),
      palette: pick(NOTE_PALETTES),
      age: 0,
      fadeIn: rand(0.7, 1.35),
    };

    if (prewarm) {
      const progress = rand(0.05, 0.92);
      const travel = Math.max(40, note.endY - note.startY);
      const simTime = (travel * progress) / note.vy;
      note.y += travel * progress;
      note.x += simTime * 11 * note.windFactor + Math.sin(simTime * note.swayFreq + note.swayPhase) * note.swayAmp;
      note.age = simTime;
      note.rot += simTime * note.rotSpeed;
    }
    return note;
  }

  function createCoin(prewarm = false) {
    const depth = rand(0.6, 1.12);
    const { x, y, endY } = spawnCanopyPoint();
    const scaleRef = clamp(Math.min(width, height) / 560, 0.72, 1.15);
    const coin = {
      x,
      y,
      startY: y,
      endY,
      depth,
      r: rand(5.2, 8.6) * depth * scaleRef,
      vy: rand(20, 36) * (0.72 + depth * 0.35),
      swayAmp: rand(4, 11) * depth,
      swayFreq: rand(0.85, 1.5),
      swayPhase: rand(0, Math.PI * 2),
      spinPhase: rand(0, Math.PI * 2),
      spinSpeed: rand(1.8, 3.4),
      tilt: rand(-0.35, 0.35),
      windFactor: rand(0.42, 0.82),
      maxAlpha: rand(0.6, 0.95) * clamp(depth, 0.68, 1),
      age: 0,
      fadeIn: rand(0.55, 1.1),
    };

    if (prewarm) {
      const progress = rand(0.05, 0.92);
      const travel = Math.max(40, coin.endY - coin.startY);
      const simTime = (travel * progress) / coin.vy;
      coin.y += travel * progress;
      coin.x += simTime * 8 * coin.windFactor + Math.sin(simTime * coin.swayFreq + coin.swayPhase) * coin.swayAmp;
      coin.age = simTime;
    }
    return coin;
  }

  function createMote(prewarm = false) {
    const { left, top, drawW, drawH } = getTreeBounds();
    return {
      x: prewarm ? rand(0, width) : left - rand(10, 40) + rand(0, drawW * 0.8),
      y: top + rand(0.14, 0.88) * drawH,
      r: rand(0.9, 2.2),
      vx: rand(6, 16),
      vy: rand(-6, 5),
      twinklePhase: rand(0, Math.PI * 2),
      twinkleSpeed: rand(1.2, 2.8),
      alpha: rand(0.16, 0.44),
    };
  }

  function createWisp(index, total) {
    const band = (index + 0.5) / total;
    return {
      x: rand(-width * 0.3, width * 0.7),
      y: height * (0.24 + band * 0.46),
      len: rand(width * 0.24, width * 0.42),
      amp: rand(6, 14),
      speed: rand(22, 38),
      phase: rand(0, Math.PI * 2),
      alpha: rand(0.035, 0.075),
      width: rand(1, 1.8),
    };
  }

  function syncParticleCounts() {
    if (width <= 0 || height <= 0) return;
    const target = getCounts();
    const shouldPrewarm = !seeded;
    while (notes.length < target.notes) notes.push(createNote(shouldPrewarm));
    while (notes.length > target.notes) notes.pop();
    while (coins.length < target.coins) coins.push(createCoin(shouldPrewarm));
    while (coins.length > target.coins) coins.pop();
    while (motes.length < target.motes) motes.push(createMote(true));
    while (motes.length > target.motes) motes.pop();
    if (wisps.length !== target.wisps) {
      wisps.length = 0;
      for (let i = 0; i < target.wisps; i++) {
        wisps.push(createWisp(i, target.wisps));
      }
    }
    seeded = true;
  }

  function computeLifeAlpha(p) {
    const fadeInFactor = clamp(p.age / p.fadeIn, 0, 1);
    const remaining = p.endY - p.y;
    const fadeOutDist = Math.max(48, (p.endY - p.startY) * 0.24);
    const fadeOutFactor = clamp(remaining / fadeOutDist, 0, 1);
    return p.maxAlpha * fadeInFactor * fadeOutFactor;
  }

  function drawWisp(w) {
    const grad = ctx.createLinearGradient(w.x, w.y, w.x + w.len, w.y);
    grad.addColorStop(0, 'rgba(250, 224, 150, 0)');
    grad.addColorStop(0.45, `rgba(250, 224, 150, ${w.alpha})`);
    grad.addColorStop(0.75, `rgba(234, 179, 8, ${w.alpha * 0.85})`);
    grad.addColorStop(1, 'rgba(250, 224, 150, 0)');

    ctx.save();
    ctx.strokeStyle = grad;
    ctx.lineWidth = w.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = w.x + t * w.len;
      const py = w.y + Math.sin(t * Math.PI * 1.6 + w.phase + elapsed * 0.8) * w.amp * Math.sin(t * Math.PI);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawNote(n) {
    const alpha = computeLifeAlpha(n);
    if (alpha <= 0.01) return;

    const tilt = Math.cos(elapsed * n.tiltSpeed + n.tiltPhase);
    const scaleY = 0.34 + 0.66 * Math.abs(tilt);
    const hw = n.w * 0.5;
    const hh = n.h * 0.5;
    const curl = n.curl * Math.sin(elapsed * n.tiltSpeed * 0.8 + n.tiltPhase);
    const pal = n.palette;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(n.x, n.y);
    ctx.rotate(n.rot + Math.sin(elapsed * n.swayFreq + n.swayPhase) * 0.28);
    ctx.scale(1, scaleY);

    // Soft warm drop shadow for tactile clay depth
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;

    // Gently curled clay banknote silhouette
    const bodyGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    bodyGrad.addColorStop(0, tilt >= 0 ? pal.light : pal.base);
    bodyGrad.addColorStop(0.52, pal.base);
    bodyGrad.addColorStop(1, pal.dark);

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + curl * 0.35);
    ctx.quadraticCurveTo(0, -hh - curl, hw, -hh + curl * 0.35);
    ctx.lineTo(hw, hh + curl * 0.35);
    ctx.quadraticCurveTo(0, hh - curl, -hw, hh + curl * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.stroke();

    // Inner framed clay recess & golden tint glint
    const iw = hw * 0.72;
    const ih = hh * 0.56;
    ctx.strokeStyle = pal.band;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(-iw, -ih);
    ctx.quadraticCurveTo(0, -ih - curl * 0.55, iw, -ih);
    ctx.lineTo(iw, ih);
    ctx.quadraticCurveTo(0, ih - curl * 0.55, -iw, ih);
    ctx.closePath();
    ctx.stroke();

    // Embossed ₹ glyph when facing viewer
    if (Math.abs(tilt) > 0.28) {
      ctx.fillStyle = pal.ink;
      ctx.font = `700 ${Math.max(7, Math.round(n.h * 0.62))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('₹', 0, -curl * 0.3 + 0.5);
    }

    ctx.restore();
  }

  function drawCoin(c) {
    const alpha = computeLifeAlpha(c);
    if (alpha <= 0.01) return;

    const spin = Math.cos(elapsed * c.spinSpeed + c.spinPhase);
    const scaleX = Math.max(0.16, Math.abs(spin));
    const isEdgeGlint = Math.abs(spin) < 0.26;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.rotate(c.tilt);

    ctx.shadowColor = isEdgeGlint ? 'rgba(250, 224, 150, 0.55)' : 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = isEdgeGlint ? 8 : 4;
    ctx.shadowOffsetY = 1.5;

    ctx.scale(scaleX, 1);

    // Metallic brushed-gold radial face
    const grad = ctx.createRadialGradient(-c.r * 0.32, -c.r * 0.32, c.r * 0.1, 0, 0, c.r);
    if (isEdgeGlint) {
      grad.addColorStop(0, '#fff7d6');
      grad.addColorStop(0.5, '#facc15');
      grad.addColorStop(1, '#a16207');
    } else {
      grad.addColorStop(0, '#fae196');
      grad.addColorStop(0.55, '#d9ab47');
      grad.addColorStop(1, '#855f18');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, c.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#6f4e12';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Inner embossed rim
    ctx.strokeStyle = 'rgba(255, 243, 196, 0.55)';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.arc(0, 0, c.r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    // Embossed ₹ stamp on larger front-facing coins
    if (scaleX > 0.48 && c.r >= 5.5) {
      ctx.fillStyle = '#5c400e';
      ctx.font = `700 ${Math.max(6, Math.round(c.r * 1.05))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('₹', 0, 0.5);
    }

    ctx.restore();
  }

  function drawMote(m) {
    const twinkle = 0.55 + 0.45 * Math.sin(elapsed * m.twinkleSpeed + m.twinklePhase);
    ctx.fillStyle = `rgba(253, 224, 130, ${(m.alpha * twinkle).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fill();
  }

  function step(now) {
    if (!running) return;
    rafId = requestAnimationFrame(step);

    if (document.hidden || reducedMotionMq.matches) {
      lastTime = now;
      return;
    }

    if (width <= 0 || height <= 0) {
      resize();
      lastTime = now;
      return;
    }

    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
    lastTime = now;
    elapsed += dt;

    ctx.clearRect(0, 0, width, height);

    // Calm, gently breathing breeze drifting left -> right (matching tree lean)
    const wind = 10.5 + Math.sin(elapsed * 0.48) * 6.5 + Math.sin(elapsed * 1.18) * 2.8;

    for (let i = 0; i < wisps.length; i++) {
      const w = wisps[i];
      w.x += (w.speed + wind * 0.75) * dt;
      if (w.x > width + 40) {
        w.x = -w.len - rand(20, 120);
        w.y = height * rand(0.22, 0.74);
      }
      drawWisp(w);
    }

    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.x += (m.vx + wind * 0.4) * dt;
      m.y += (m.vy + Math.sin(elapsed * 0.9 + m.twinklePhase) * 3) * dt;
      if (m.x > width + 16) m.x = -12;
      if (m.y < height * 0.1) m.y = height * 0.84;
      if (m.y > height * 0.9) m.y = height * 0.16;
      drawMote(m);
    }

    // Update & draw coins first, then curled notes
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      c.age += dt;
      c.y += c.vy * dt;
      c.x += (wind * c.windFactor + Math.cos(elapsed * c.swayFreq + c.swayPhase) * c.swayAmp) * dt;
      if (c.y >= c.endY || c.x > width + 36 || c.x < -36) {
        coins[i] = createCoin(false);
      } else {
        drawCoin(c);
      }
    }

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      n.age += dt;
      n.y += n.vy * dt;
      n.x += (wind * n.windFactor + Math.cos(elapsed * n.swayFreq + n.swayPhase) * n.swayAmp) * dt;
      n.rot += n.rotSpeed * dt * 0.35;
      if (n.y >= n.endY || n.x > width + 48 || n.x < -48) {
        notes[i] = createNote(false);
      } else {
        drawNote(n);
      }
    }
  }

  function start() {
    if (reducedMotionMq.matches) {
      stop();
      return;
    }
    resize();
    if (running) return;
    running = true;
    lastTime = 0;
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    running = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (width > 0 && height > 0) {
      ctx.clearRect(0, 0, width, height);
    }
  }

  const handleVisibility = () => {
    if (!document.hidden && running) {
      lastTime = 0;
    }
  };

  const handleMotionChange = () => {
    if (reducedMotionMq.matches) {
      stop();
    }
  };

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(canvas.parentElement);
  }
  document.addEventListener('visibilitychange', handleVisibility);
  reducedMotionMq.addEventListener?.('change', handleMotionChange);

  function destroy() {
    stop();
    resizeObserver?.disconnect();
    document.removeEventListener('visibilitychange', handleVisibility);
    reducedMotionMq.removeEventListener?.('change', handleMotionChange);
  }

  return { start, stop, destroy };
}
