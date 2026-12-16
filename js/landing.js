/**
 * Interactive Landing Page, Scroll Animations & Static Login Gate
 *
 * Strictly hides and defers terminal bootstrap until the user signs in.
 * Default static credentials: admin / admin (stored in localStorage).
 */

import { ICONS } from './icons.js';

export const AUTH_STORAGE_KEY = 'devansh_auth_session_v1';

const DEFAULT_USERNAME = 'admin';
const DEFAULT_PASSWORD = 'admin';
const GUEST_THEME_COLOR = '#070b12';

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Deterministic PRNG for crisp, repeatable illustrative preview charts
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYMBOLS = {
  NIFTY: {
    code: 'NIFTY 50',
    exchange: 'NSE',
    timeframe: '30m',
    base: 24420,
    volatility: 26,
    drift: 4.8,
    brick: 24,
    decimals: 2,
    seed: 1019,
  },
  BANKNIFTY: {
    code: 'BANKNIFTY',
    exchange: 'NSE',
    timeframe: '30m',
    base: 52180,
    volatility: 62,
    drift: 9.2,
    brick: 55,
    decimals: 2,
    seed: 2047,
  },
  XAUUSD: {
    code: 'XAUUSD',
    exchange: 'COMEX',
    timeframe: '15m',
    base: 2678.5,
    volatility: 3.4,
    drift: 0.45,
    brick: 3.2,
    decimals: 2,
    seed: 3083,
  },
  BTCUSD: {
    code: 'BTCUSD',
    exchange: 'CRYPTO',
    timeframe: '15m',
    base: 93840,
    volatility: 185,
    drift: 28,
    brick: 160,
    decimals: 1,
    seed: 4099,
  },
};

const THEME_PRESETS = {
  obsidian: {
    name: 'Obsidian Gold',
    mode: 'Dark',
    bg: '#070b12',
    surface: '#0d1320',
    border: 'rgba(148, 163, 184, 0.16)',
    grid: 'rgba(148, 163, 184, 0.08)',
    text: '#e2e8f0',
    muted: '#94a3b8',
    accent: '#eab308',
    up: '#06b6d4',
    down: '#ea580c',
  },
  daylight: {
    name: 'Daylight Pro',
    mode: 'Light',
    bg: '#f8fafc',
    surface: '#ffffff',
    border: 'rgba(15, 23, 42, 0.12)',
    grid: 'rgba(15, 23, 42, 0.06)',
    text: '#0f172a',
    muted: '#475569',
    accent: '#b45309',
    up: '#0d9488',
    down: '#dc2626',
  },
  midnight: {
    name: 'Midnight Terminal',
    mode: 'Dark',
    bg: '#050914',
    surface: '#0a1226',
    border: 'rgba(99, 149, 255, 0.18)',
    grid: 'rgba(99, 149, 255, 0.08)',
    text: '#dbeafe',
    muted: '#8da2c7',
    accent: '#38bdf8',
    up: '#22c55e',
    down: '#f43f5e',
  },
  oled: {
    name: 'OLED Pure Black',
    mode: 'Dark',
    bg: '#000000',
    surface: '#09090b',
    border: 'rgba(255, 255, 255, 0.14)',
    grid: 'rgba(255, 255, 255, 0.07)',
    text: '#f4f4f5',
    muted: '#a1a1aa',
    accent: '#eab308',
    up: '#10b981',
    down: '#ef4444',
  },
};

function generateOhlcSeries(cfg, count = 64) {
  const rand = mulberry32(cfg.seed);
  const bars = [];
  let price = cfg.base;
  let trend = 1;
  const startMinutes = 9 * 60 + 15;
  const stepMin = cfg.timeframe === '15m' ? 15 : 30;

  for (let i = 0; i < count; i++) {
    if (i % 13 === 7) trend = rand() > 0.36 ? 1 : -1;
    const wave = Math.sin(i * 0.24) * cfg.volatility * 0.48;
    const shock = (rand() - 0.47) * cfg.volatility * 1.65;
    const delta = cfg.drift * 0.42 * trend + wave + shock;
    const open = price;
    const close = open + delta;
    const wickUp = rand() * cfg.volatility * 0.72;
    const wickDn = rand() * cfg.volatility * 0.72;
    const high = Math.max(open, close) + wickUp;
    const low = Math.min(open, close) - wickDn;
    const volume = Math.round((0.45 + rand() * 1.45 + Math.abs(delta) / cfg.volatility) * 1200);
    const totalMin = startMinutes + i * stepMin;
    const dayOffset = Math.floor(totalMin / (24 * 60));
    const hh = String(Math.floor((totalMin % (24 * 60)) / 60)).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');

    // Deterministic micro bid/ask levels for footprint/exochart
    const levels = [];
    const rows = 5;
    const span = Math.max(high - low, cfg.volatility * 0.5);
    let maxVol = -1;
    let pocIdx = 2;
    for (let r = 0; r < rows; r++) {
      const bid = Math.round((20 + rand() * 190) * (close < open ? 1.28 : 0.88));
      const ask = Math.round((20 + rand() * 190) * (close >= open ? 1.32 : 0.85));
      const lv = bid + ask;
      if (lv > maxVol) {
        maxVol = lv;
        pocIdx = r;
      }
      levels.push({
        price: low + (span * (r + 0.5)) / rows,
        bid,
        ask,
      });
    }

    bars.push({
      index: i,
      label: dayOffset > 0 ? `D${dayOffset + 1} ${hh}:${mm}` : `${hh}:${mm}`,
      shortLabel: `${hh}:${mm}`,
      open,
      high,
      low,
      close,
      volume,
      levels,
      pocIdx,
    });
    price = close;
  }
  return bars;
}

function generateRenkoBricks(bars, brickSize, targetCount = 46) {
  const bricks = [];
  if (!bars.length) return bricks;
  let anchor = Math.round(bars[0].open / brickSize) * brickSize;
  let dir = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const samples = [b.open, b.low, b.high, b.close];
    for (const px of samples) {
      while (px >= anchor + (dir === -1 ? brickSize * 2 : brickSize)) {
        const open = dir === -1 ? anchor + brickSize : anchor;
        const close = open + brickSize;
        bricks.push({
          open,
          close,
          high: close + brickSize * 0.12,
          low: open - brickSize * (dir === -1 ? 0.35 : 0.14),
          up: true,
          reversed: dir === -1,
          shortLabel: b.shortLabel,
          label: b.label,
        });
        anchor = close;
        dir = 1;
      }
      while (px <= anchor - (dir === 1 ? brickSize * 2 : brickSize)) {
        const open = dir === 1 ? anchor - brickSize : anchor;
        const close = open - brickSize;
        bricks.push({
          open,
          close,
          high: open + brickSize * (dir === 1 ? 0.35 : 0.14),
          low: close - brickSize * 0.12,
          up: false,
          reversed: dir === 1,
          shortLabel: b.shortLabel,
          label: b.label,
        });
        anchor = close;
        dir = -1;
      }
    }
  }

  return bricks.slice(-targetCount);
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

function computeRsi(values, period = 10) {
  const out = [];
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 0; i < values.length; i++) {
    if (i === 0) {
      out.push(50);
      continue;
    }
    const diff = values[i] - values[i - 1];
    const gain = Math.max(diff, 0);
    const loss = Math.max(-diff, 0);
    if (i <= period) {
      avgGain += gain / period;
      avgLoss += loss / period;
      out.push(50);
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      out.push(100 - 100 / (1 + rs));
    }
  }
  return out;
}

function formatNum(val, decimals = 2) {
  if (!Number.isFinite(val)) return '—';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function sizeCanvas(canvas) {
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const w = Math.floor(rect.width);
  const h = Math.floor(rect.height);
  if (w < 10 || h < 10) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// Precompute deterministic series cache
const SERIES_CACHE = {};
function getSymbolData(key) {
  if (!SERIES_CACHE[key]) {
    const cfg = SYMBOLS[key] || SYMBOLS.NIFTY;
    const candles = generateOhlcSeries(cfg, 68);
    const renko = generateRenkoBricks(generateOhlcSeries({ ...cfg, volatility: cfg.volatility * 1.12 }, 150), cfg.brick, 44);
    SERIES_CACHE[key] = { cfg, candles, renko };
  }
  return SERIES_CACHE[key];
}

// =========================================================================
// Auth Session Helpers
// =========================================================================
export function getAuthSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.user === 'string' && parsed.user.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore malformed or blocked storage
  }
  return null;
}

export function isAuthenticated() {
  return Boolean(getAuthSession());
}

function saveAuthSession(user) {
  try {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ user, loggedInAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearAuthSession() {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

let activeGateApi = null;

export function performLogout() {
  if (activeGateApi) {
    activeGateApi.logout();
    return;
  }
  clearAuthSession();
  document.documentElement.classList.add('is-guest');
  document.body.classList.add('is-guest');
  window.location.reload();
}

// =========================================================================
// Main Auth Gate & Landing Controller
// =========================================================================
export function initAuthGate({ onAuthenticated, onLoggedOut } = {}) {
  const htmlEl = document.documentElement;
  const bodyEl = document.body;
  const landingEl = document.getElementById('landing-view');
  const loginEl = document.getElementById('login-view');
  const appEl = document.getElementById('app');
  const metaThemeEl = document.getElementById('meta-theme-color');

  if (!landingEl || !loginEl || !appEl) {
    // Fallback if markup is absent
    onAuthenticated?.({ user: DEFAULT_USERNAME });
    return { logout: () => {} };
  }

  let currentView = 'landing';
  let landingInitialized = false;
  let scrollRaf = 0;
  let heroAnimRaf = 0;
  let replayTimer = null;
  let replayPlaying = false;
  let revealObserver = null;
  let chapterObserver = null;
  let resizeObserver = null;
  let chapterLockUntil = 0;

  // Interactive preview states
  const heroState = {
    symbol: 'NIFTY',
    mode: 'renko',
    smartEma: true,
    ema200: true,
    cpr: false,
    hoverIdx: -1,
    progress: REDUCED_MOTION ? 1 : 0,
  };

  let activeChapter = 'lod';
  let lodValue = 18;
  const indState = {
    zones: true,
    smartEma: true,
    reversals: true,
    rsi: true,
  };
  const replaySeries = getSymbolData('NIFTY').candles.slice(-60);
  let replayIndex = 34;
  let replaySpeed = 1;
  let activeThemePreset = 'obsidian';

  // Mobile nav drawer
  const navToggleBtn = document.getElementById('lp-nav-toggle');
  const mobileDrawer = document.getElementById('lp-mobile-drawer');
  const headerEl = document.getElementById('lp-header');
  const progressEl = document.getElementById('lp-scroll-progress');

  function setDrawerOpen(open) {
    if (!mobileDrawer || !navToggleBtn) return;
    mobileDrawer.classList.toggle('is-open', open);
    mobileDrawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    navToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    navToggleBtn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  }

  function stopBackgroundTimers() {
    if (replayTimer) {
      clearInterval(replayTimer);
      replayTimer = null;
    }
    if (replayPlaying) {
      replayPlaying = false;
      syncReplayPlayBtn();
    }
    if (heroAnimRaf) {
      cancelAnimationFrame(heroAnimRaf);
      heroAnimRaf = 0;
    }
  }

  function showView(view, { updateHash = true, scrollTop = true } = {}) {
    currentView = view;
    setDrawerOpen(false);

    if (view === 'terminal') {
      stopBackgroundTimers();
      htmlEl.classList.remove('is-guest', 'is-login-open');
      bodyEl.classList.remove('is-guest', 'is-login-open');
      landingEl.classList.add('hidden');
      loginEl.classList.add('hidden');
      appEl.classList.remove('hidden');
      if (updateHash && (window.location.hash === '#login' || window.location.hash.startsWith('#lp-'))) {
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch {
          // Ignore history restriction
        }
      }
      return;
    }

    htmlEl.classList.add('is-guest');
    bodyEl.classList.add('is-guest');
    appEl.classList.add('hidden');
    if (metaThemeEl) metaThemeEl.setAttribute('content', GUEST_THEME_COLOR);

    if (view === 'login') {
      stopBackgroundTimers();
      htmlEl.classList.add('is-login-open');
      bodyEl.classList.add('is-login-open');
      landingEl.classList.add('hidden');
      loginEl.classList.remove('hidden');
      clearLoginError();
      if (updateHash && window.location.hash !== '#login') {
        try {
          window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#login`);
        } catch {
          // Ignore
        }
      }
      if (scrollTop) window.scrollTo(0, 0);
      const userInput = document.getElementById('login-username');
      requestAnimationFrame(() => userInput?.focus({ preventScroll: true }));
      return;
    }

    // Landing view
    htmlEl.classList.remove('is-login-open');
    bodyEl.classList.remove('is-login-open');
    loginEl.classList.add('hidden');
    landingEl.classList.remove('hidden');
    if (updateHash && window.location.hash === '#login') {
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        // Ignore
      }
    }
    if (scrollTop) window.scrollTo(0, 0);

    ensureLandingInteractive();
    requestAnimationFrame(() => {
      updateScrollChrome();
      triggerHeroEntrance();
      drawActiveWhyCanvas();
    });
  }

  function logout() {
    clearAuthSession();
    stopBackgroundTimers();
    onLoggedOut?.();
    showView('landing', { updateHash: true, scrollTop: true });
  }

  // =========================================================================
  // Login Form Handling
  // =========================================================================
  const loginForm = document.getElementById('login-form');
  const usernameInput = document.getElementById('login-username');
  const passwordInput = document.getElementById('login-password');
  const loginErrorEl = document.getElementById('login-error');
  const fillDefaultBtn = document.getElementById('btn-fill-default');
  const togglePassBtn = document.getElementById('btn-toggle-password');
  const togglePassIcon = document.getElementById('icon-toggle-password');

  if (togglePassIcon) {
    togglePassIcon.innerHTML = ICONS.eye;
  }

  function clearLoginError() {
    if (!loginErrorEl) return;
    loginErrorEl.textContent = '';
    loginErrorEl.classList.add('hidden');
  }

  function showLoginError(message) {
    if (!loginErrorEl) return;
    loginErrorEl.textContent = message;
    loginErrorEl.classList.remove('hidden');
  }

  usernameInput?.addEventListener('input', clearLoginError);
  passwordInput?.addEventListener('input', clearLoginError);

  togglePassBtn?.addEventListener('click', () => {
    if (!passwordInput) return;
    const isHidden = passwordInput.type === 'password';
    passwordInput.type = isHidden ? 'text' : 'password';
    togglePassBtn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
    togglePassBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    if (togglePassIcon) {
      togglePassIcon.innerHTML = isHidden ? ICONS.eyeOff : ICONS.eye;
    }
    passwordInput.focus({ preventScroll: true });
  });

  fillDefaultBtn?.addEventListener('click', () => {
    if (usernameInput) usernameInput.value = DEFAULT_USERNAME;
    if (passwordInput) passwordInput.value = DEFAULT_PASSWORD;
    clearLoginError();
    loginForm?.querySelector('button[type="submit"]')?.focus({ preventScroll: true });
  });

  loginForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const rawUser = usernameInput ? usernameInput.value.trim() : '';
    const rawPass = passwordInput ? passwordInput.value : '';

    if (!rawUser || !rawPass) {
      showLoginError('Enter both username and password to continue.');
      (!rawUser ? usernameInput : passwordInput)?.focus({ preventScroll: true });
      return;
    }

    if (rawUser.toLowerCase() !== DEFAULT_USERNAME || rawPass !== DEFAULT_PASSWORD) {
      showLoginError('Incorrect username or password. Default access is admin / admin.');
      passwordInput?.focus({ preventScroll: true });
      passwordInput?.select?.();
      return;
    }

    clearLoginError();
    saveAuthSession(DEFAULT_USERNAME);
    showView('terminal', { updateHash: true, scrollTop: false });
    onAuthenticated?.({ user: DEFAULT_USERNAME });
  });

  // View switch triggers
  document.querySelectorAll('[data-open-login]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      showView('login');
    });
  });

  document.querySelectorAll('[data-open-landing]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      showView('landing');
    });
  });

  // Mobile menu button & nav links
  navToggleBtn?.addEventListener('click', () => {
    const isOpen = mobileDrawer?.classList.contains('is-open');
    setDrawerOpen(!isOpen);
  });

  document.querySelectorAll('.lp-nav-link, .lp-drawer-link, .lp-footer-link').forEach((link) => {
    link.addEventListener('click', () => {
      setDrawerOpen(false);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (!bodyEl.classList.contains('is-guest')) return;
    if (e.key === 'Escape') {
      if (mobileDrawer?.classList.contains('is-open')) {
        setDrawerOpen(false);
        return;
      }
      if (currentView === 'login') {
        showView('landing', { updateHash: true, scrollTop: false });
      }
    }
  });

  window.addEventListener('hashchange', () => {
    if (isAuthenticated()) return;
    if (window.location.hash === '#login' && currentView !== 'login') {
      showView('login', { updateHash: false });
    } else if (window.location.hash !== '#login' && currentView === 'login') {
      showView('landing', { updateHash: false, scrollTop: false });
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && replayPlaying) {
      stopBackgroundTimers();
    }
  });

  // =========================================================================
  // Scroll Chrome & Reveals
  // =========================================================================
  function updateScrollChrome() {
    scrollRaf = 0;
    if (currentView !== 'landing') return;
    const y = window.scrollY || window.pageYOffset || 0;
    if (headerEl) {
      headerEl.classList.toggle('is-scrolled', y > 18);
    }
    if (progressEl) {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, y / maxScroll));
      progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
  }

  window.addEventListener(
    'scroll',
    () => {
      if (currentView !== 'landing' || scrollRaf) return;
      scrollRaf = requestAnimationFrame(updateScrollChrome);
    },
    { passive: true }
  );

  // =========================================================================
  // Hero Interactive Chart Renderer
  // =========================================================================
  const heroCanvas = document.getElementById('lp-hero-canvas');
  const heroMetaEl = document.getElementById('lp-hero-meta');
  const heroPriceEl = document.getElementById('lp-hero-price');
  const heroOhlcEl = document.getElementById('lp-hero-ohlc');

  function getHeroBars() {
    const { cfg, candles, renko } = getSymbolData(heroState.symbol);
    if (heroState.mode === 'renko') return { cfg, bars: renko, isRenko: true };
    if (heroState.mode === 'footprint') return { cfg, bars: candles.slice(-14), isRenko: false };
    if (heroState.mode === 'svp') return { cfg, bars: candles.slice(-36), isRenko: false };
    return { cfg, bars: candles.slice(-46), isRenko: false };
  }

  function updateHeroReadout(cfg, bars, idx) {
    if (!bars.length) return;
    const active = idx >= 0 && idx < bars.length ? bars[idx] : bars[bars.length - 1];
    const first = bars[0];
    const diff = active.close - first.open;
    const pct = (diff / first.open) * 100;
    const sign = diff >= 0 ? '+' : '';

    if (heroMetaEl) {
      const modeNames = {
        renko: `Renko · ${cfg.brick}`,
        candles: 'Candlesticks',
        footprint: 'Volume Footprint',
        svp: 'Session Volume Profile',
      };
      heroMetaEl.textContent = `${cfg.exchange} · ${cfg.timeframe} · ${modeNames[heroState.mode] || 'Renko'}`;
    }

    if (heroPriceEl) {
      heroPriceEl.textContent = `${formatNum(active.close, cfg.decimals)}  ${sign}${formatNum(diff, cfg.decimals)} (${sign}${pct.toFixed(2)}%)`;
      heroPriceEl.classList.toggle('is-up', diff >= 0);
      heroPriceEl.classList.toggle('is-down', diff < 0);
    }

    if (heroOhlcEl) {
      heroOhlcEl.textContent = `O ${formatNum(active.open, cfg.decimals)}   H ${formatNum(active.high, cfg.decimals)}   L ${formatNum(active.low, cfg.decimals)}   C ${formatNum(active.close, cfg.decimals)}`;
    }
  }

  function drawHeroChart() {
    const sized = sizeCanvas(heroCanvas);
    if (!sized) return;
    const { ctx, w, h } = sized;
    const { cfg, bars, isRenko } = getHeroBars();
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
    const svpReserve = heroState.mode === 'svp' ? Math.min(115, plotW * 0.24) : 0;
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
      if (heroState.ema200) {
        minP = Math.min(minP, emaSlow[i] - bandWidth);
        maxP = Math.max(maxP, emaSlow[i] + bandWidth);
      }
    }
    const padP = (maxP - minP) * 0.11 || cfg.volatility;
    minP -= padP;
    maxP += padP;
    const priceToY = (p) => padTop + ((maxP - p) / (maxP - minP)) * plotH;

    // Subtle horizontal gridlines + price axis
    const gridRows = 5;
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (let r = 0; r <= gridRows; r++) {
      const y = padTop + (plotH * r) / gridRows;
      const p = maxP - ((maxP - minP) * r) / gridRows;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.075)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();

      ctx.fillStyle = '#7c8ba1';
      ctx.fillText(formatNum(p, cfg.decimals > 1 && w < 440 ? 0 : cfg.decimals), w - padRight + 8, y);
    }

    // Right axis divider
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(w - padRight + 0.5, 0);
    ctx.lineTo(w - padRight + 0.5, h);
    ctx.stroke();

    // Bottom axis divider
    ctx.beginPath();
    ctx.moveTo(0, h - padBottom + 0.5);
    ctx.lineTo(w, h - padBottom + 0.5);
    ctx.stroke();

    const stepX = seriesW / bars.length;
    const barCenterX = (i) => padLeft + stepX * (i + 0.5);
    const revealCount = Math.max(2, Math.ceil(bars.length * heroState.progress));

    // CPR pivot lines
    if (heroState.cpr) {
      const pivot = (maxP * 0.45 + minP * 0.55);
      const halfSpread = (maxP - minP) * 0.045;
      const cprLevels = [
        { p: pivot + halfSpread, label: 'TC' },
        { p: pivot, label: 'P' },
        { p: pivot - halfSpread, label: 'BC' },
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

    // EMA 200 soft band
    if (heroState.ema200) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < revealCount; i++) {
        const x = barCenterX(i);
        const y = priceToY(emaSlow[i] + bandWidth);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = revealCount - 1; i >= 0; i--) {
        const x = barCenterX(i);
        const y = priceToY(emaSlow[i] - bandWidth);
        ctx.lineTo(x, y);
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

    // Volume histogram on candles/svp
    if (heroState.mode === 'candles' || heroState.mode === 'svp') {
      const maxVol = Math.max(...bars.map((b) => b.volume || 1));
      const volH = plotH * 0.16;
      for (let i = 0; i < revealCount; i++) {
        const b = bars[i];
        const up = b.close >= b.open;
        const vh = ((b.volume || 0) / maxVol) * volH;
        const bw = Math.max(2, stepX * 0.56);
        ctx.fillStyle = up ? 'rgba(6, 182, 212, 0.18)' : 'rgba(234, 88, 12, 0.18)';
        ctx.fillRect(barCenterX(i) - bw / 2, padTop + plotH - vh, bw, vh);
      }
    }

    // Session Volume Profile on right side of plot
    if (heroState.mode === 'svp') {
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
        const len = (hist[i] / peak) * (svpReserve - 6) * heroState.progress;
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

    // Draw series bars
    for (let i = 0; i < revealCount; i++) {
      const b = bars[i];
      const cx = barCenterX(i);
      const up = b.close >= b.open;
      const color = up ? palette.up : palette.down;
      const yO = priceToY(b.open);
      const yC = priceToY(b.close);
      const yH = priceToY(b.high);
      const yL = priceToY(b.low);

      if (heroState.mode === 'footprint') {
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
          const maxSide = 240;
          const bidW = Math.min(halfW - 2, (lv.bid / maxSide) * (halfW - 2));
          const askW = Math.min(halfW - 2, (lv.ask / maxSide) * (halfW - 2));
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
        const top = Math.min(yO, yC);
        const bh = Math.max(2, Math.abs(yC - yO));
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx, yH);
        ctx.lineTo(cx, yL);
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.fillRect(cx - bw / 2, top, bw, bh);
      }
    }

    // Smart EMA dual-tone line
    if (heroState.smartEma) {
      ctx.lineWidth = 1.8;
      for (let i = 1; i < revealCount; i++) {
        ctx.strokeStyle = emaFast[i] >= emaFast[i - 1] ? '#22d3ee' : '#fb923c';
        ctx.beginPath();
        ctx.moveTo(barCenterX(i - 1), priceToY(emaFast[i - 1]));
        ctx.lineTo(barCenterX(i), priceToY(emaFast[i]));
        ctx.stroke();
      }
    }

    // Bottom time ticks
    const tickCount = w < 480 ? 4 : w < 820 ? 5 : 7;
    ctx.fillStyle = '#7c8ba1';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (let t = 0; t < tickCount; t++) {
      const idx = Math.min(bars.length - 1, Math.round((t * (bars.length - 1)) / Math.max(1, tickCount - 1)));
      const x = barCenterX(idx);
      ctx.fillText(bars[idx].shortLabel, x, h - padBottom / 2 + 1);
    }

    // Live-close dashed gold line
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
    ctx.fillText(
      formatNum(lastBar.close, cfg.decimals > 1 && w < 440 ? 0 : cfg.decimals),
      w - padRight + 8,
      lastY + 0.5
    );

    // Interactive hover crosshair
    if (heroState.hoverIdx >= 0 && heroState.hoverIdx < revealCount) {
      const hb = bars[heroState.hoverIdx];
      const hx = barCenterX(heroState.hoverIdx);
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
      ctx.fillText(
        formatNum(hb.close, cfg.decimals > 1 && w < 440 ? 0 : cfg.decimals),
        w - padRight + 8,
        hy + 0.5
      );

      const labelW = 54;
      const lx = Math.min(w - padRight - labelW, Math.max(padLeft, hx - labelW / 2));
      ctx.fillStyle = '#1e293b';
      drawRoundedRect(ctx, lx, h - padBottom + 4, labelW, 19, 3);
      ctx.fill();
      ctx.fillStyle = '#f1f5f9';
      ctx.textAlign = 'center';
      ctx.fillText(hb.shortLabel, lx + labelW / 2, h - padBottom + 14);
    }

    updateHeroReadout(cfg, bars, heroState.hoverIdx);
  }

  function triggerHeroEntrance() {
    if (heroAnimRaf) cancelAnimationFrame(heroAnimRaf);
    if (REDUCED_MOTION) {
      heroState.progress = 1;
      drawHeroChart();
      return;
    }
    const start = performance.now();
    const duration = 560;
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      heroState.progress = 1 - Math.pow(1 - t, 3);
      drawHeroChart();
      if (t < 1 && currentView === 'landing') {
        heroAnimRaf = requestAnimationFrame(step);
      } else {
        heroAnimRaf = 0;
      }
    };
    heroAnimRaf = requestAnimationFrame(step);
  }

  // =========================================================================
  // Section 2: Interactive Mechanism Canvases (LOD, Indicators, Replay, Theme)
  // =========================================================================
  function getLodTier(val) {
    if (val < 30) return { id: 'candles', name: 'Candlesticks', bars: 44, note: 'Macro session view · 44 bars visible' };
    if (val < 60) return { id: 'svp', name: 'Session Volume Profile', bars: 28, note: 'Mid zoom · 28 bars + POC histogram' };
    if (val < 85) return { id: 'footprint', name: 'Volume Footprint', bars: 12, note: 'Intraday zoom · 12 bars + bid/ask split' };
    return { id: 'exochart', name: 'Exochart', bars: 6, note: 'Micro zoom · 6 wide bars + POC & imbalances' };
  }

  function drawLodCanvas() {
    const canvas = document.getElementById('lp-lod-canvas');
    const sized = sizeCanvas(canvas);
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
      const target = btn.getAttribute('data-lod-jump');
      btn.classList.toggle('is-active', target === tier.id);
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

    // Grid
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

  function drawIndCanvas() {
    const canvas = document.getElementById('lp-ind-canvas');
    const sized = sizeCanvas(canvas);
    if (!sized) return;
    const { ctx, w, h } = sized;
    const { renko } = getSymbolData('BANKNIFTY');
    const bars = renko.slice(-34);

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

    // Renko Supply / Demand zones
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

    // Renko bricks
    bars.forEach((b, i) => {
      const cx = padX + step * (i + 0.5);
      const bw = Math.max(4, step * 0.8);
      const top = Math.min(yOf(b.open), yOf(b.close));
      const bh = Math.max(3, Math.abs(yOf(b.close) - yOf(b.open)));
      ctx.fillStyle = b.up ? 'rgba(6, 182, 212, 0.88)' : 'rgba(234, 88, 12, 0.88)';
      drawRoundedRect(ctx, cx - bw / 2, top, bw, bh, 1.5);
      ctx.fill();

      // Reversal markers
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

    // Smart EMA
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

    // Synced RSI sub-pane
    if (indState.rsi) {
      const top = padTop + plotH + gap;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.beginPath();
      ctx.moveTo(padX, top);
      ctx.lineTo(w - padX, top);
      ctx.stroke();

      const y70 = top + rsiH * 0.28;
      const y30 = top + rsiH * 0.72;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.beginPath();
      ctx.moveTo(padX, y70);
      ctx.lineTo(w - padX, y70);
      ctx.moveTo(padX, y30);
      ctx.lineTo(w - padX, y30);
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

  function syncReplayPlayBtn() {
    const btn = document.getElementById('lp-replay-play');
    if (!btn) return;
    btn.textContent = replayPlaying ? 'Pause' : 'Play';
    btn.setAttribute('aria-pressed', replayPlaying ? 'true' : 'false');
  }

  function drawReplayCanvas() {
    const canvas = document.getElementById('lp-replay-canvas');
    const sized = sizeCanvas(canvas);
    if (!sized) return;
    const { ctx, w, h } = sized;
    const bars = replaySeries;
    const visible = bars.slice(0, replayIndex);

    const statusEl = document.getElementById('lp-replay-status');
    const scrubEl = document.getElementById('lp-replay-scrub');
    const cur = visible[visible.length - 1];
    if (statusEl && cur) {
      statusEl.textContent = `Bar ${replayIndex} / ${bars.length} · ${cur.label} · ${formatNum(cur.close, 2)}`;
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
    for (const b of bars) {
      minP = Math.min(minP, b.low);
      maxP = Math.max(maxP, b.high);
    }
    const padP = (maxP - minP) * 0.1;
    minP -= padP;
    maxP += padP;
    const yOf = (p) => padY + ((maxP - p) / (maxP - minP)) * plotH;
    const step = plotW / bars.length;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    for (let r = 0; r <= 4; r++) {
      const y = padY + (plotH * r) / 4;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
    }

    // Future hidden region subtly shaded
    const cutX = padX + step * replayIndex;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fillRect(cutX, padY, Math.max(0, w - padX - cutX), plotH);

    // Visible candles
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

    // Cut line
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

  function startReplayPlayback() {
    if (replayTimer) clearInterval(replayTimer);
    if (replayIndex >= replaySeries.length) replayIndex = 12;
    replayPlaying = true;
    syncReplayPlayBtn();
    const delay = replaySpeed === 4 ? 140 : replaySpeed === 2 ? 280 : 520;
    replayTimer = setInterval(() => {
      if (currentView !== 'landing' || activeChapter !== 'replay' || document.hidden) {
        stopBackgroundTimers();
        return;
      }
      if (replayIndex >= replaySeries.length) {
        stopBackgroundTimers();
        return;
      }
      replayIndex += 1;
      drawReplayCanvas();
    }, delay);
  }

  function drawThemeCanvas() {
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

    const canvas = document.getElementById('lp-theme-canvas');
    const sized = sizeCanvas(canvas);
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

  function drawActiveWhyCanvas() {
    if (currentView !== 'landing') return;
    if (activeChapter === 'lod') drawLodCanvas();
    else if (activeChapter === 'indicators') drawIndCanvas();
    else if (activeChapter === 'replay') drawReplayCanvas();
    else if (activeChapter === 'themes') drawThemeCanvas();
  }

  function setActiveChapter(id, { fromClick = false } = {}) {
    if (!id) return;
    if (fromClick) chapterLockUntil = performance.now() + 900;
    if (activeChapter === id && !fromClick) return;
    if (activeChapter === 'replay' && id !== 'replay') {
      stopBackgroundTimers();
    }
    activeChapter = id;

    document.querySelectorAll('[data-chapter]').forEach((btn) => {
      const match = btn.getAttribute('data-chapter') === id;
      btn.classList.toggle('is-active', match);
      btn.setAttribute('aria-pressed', match ? 'true' : 'false');
    });

    document.querySelectorAll('[data-stage-panel]').forEach((panel) => {
      const match = panel.getAttribute('data-stage-panel') === id;
      panel.classList.toggle('hidden', !match);
    });

    requestAnimationFrame(() => drawActiveWhyCanvas());
  }

  // =========================================================================
  // One-Time Wiring of Interactive Landing Controls
  // =========================================================================
  function ensureLandingInteractive() {
    if (landingInitialized) return;
    landingInitialized = true;

    // Hero mode switcher
    document.querySelectorAll('[data-hero-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-hero-mode');
        if (!mode || heroState.mode === mode) return;
        heroState.mode = mode;
        heroState.hoverIdx = -1;
        document.querySelectorAll('[data-hero-mode]').forEach((b) => {
          const active = b.getAttribute('data-hero-mode') === mode;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        triggerHeroEntrance();
      });
    });

    // Hero symbol switcher
    const symSelect = document.getElementById('lp-hero-symbol');
    symSelect?.addEventListener('change', () => {
      heroState.symbol = symSelect.value;
      heroState.hoverIdx = -1;
      triggerHeroEntrance();
    });

    // Hero overlay toggles
    document.querySelectorAll('[data-hero-overlay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-hero-overlay');
        if (!key || !(key in heroState)) return;
        heroState[key] = !heroState[key];
        btn.classList.toggle('is-active', heroState[key]);
        btn.setAttribute('aria-pressed', heroState[key] ? 'true' : 'false');
        drawHeroChart();
      });
    });

    // Hero crosshair pointer interaction
    if (heroCanvas) {
      const updateHover = (clientX) => {
        const rect = heroCanvas.getBoundingClientRect();
        const padLeft = rect.width < 520 ? 10 : 18;
        const padRight = rect.width < 520 ? 58 : 74;
        const plotW = Math.max(40, rect.width - padLeft - padRight);
        const svpReserve = heroState.mode === 'svp' ? Math.min(115, plotW * 0.24) : 0;
        const seriesW = plotW - svpReserve - 8;
        const relX = clientX - rect.left - padLeft;
        const { bars } = getHeroBars();
        if (relX < 0 || relX > seriesW || !bars.length) {
          if (heroState.hoverIdx !== -1) {
            heroState.hoverIdx = -1;
            drawHeroChart();
          }
          return;
        }
        const idx = Math.min(bars.length - 1, Math.max(0, Math.floor((relX / seriesW) * bars.length)));
        if (idx !== heroState.hoverIdx) {
          heroState.hoverIdx = idx;
          drawHeroChart();
        }
      };

      heroCanvas.addEventListener('pointermove', (e) => updateHover(e.clientX));
      heroCanvas.addEventListener('pointerdown', (e) => updateHover(e.clientX));
      heroCanvas.addEventListener('pointerleave', () => {
        if (heroState.hoverIdx !== -1) {
          heroState.hoverIdx = -1;
          drawHeroChart();
        }
      });
    }

    // Why chapters
    document.querySelectorAll('[data-chapter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setActiveChapter(btn.getAttribute('data-chapter'), { fromClick: true });
      });
    });

    // Auto-LOD slider & jump buttons
    const lodSlider = document.getElementById('lp-lod-slider');
    lodSlider?.addEventListener('input', () => {
      lodValue = Number(lodSlider.value);
      drawLodCanvas();
    });
    const lodTargets = { candles: 14, svp: 45, footprint: 72, exochart: 94 };
    document.querySelectorAll('[data-lod-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-lod-jump');
        if (key in lodTargets) {
          lodValue = lodTargets[key];
          if (lodSlider) lodSlider.value = String(lodValue);
          drawLodCanvas();
        }
      });
    });

    // Indicator explorer toggles
    document.querySelectorAll('[data-ind-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-ind-toggle');
        if (!key || !(key in indState)) return;
        indState[key] = !indState[key];
        btn.classList.toggle('is-active', indState[key]);
        btn.setAttribute('aria-pressed', indState[key] ? 'true' : 'false');
        drawIndCanvas();
      });
    });

    // Mini Bar Replay controls
    document.getElementById('lp-replay-play')?.addEventListener('click', () => {
      if (replayPlaying) {
        stopBackgroundTimers();
      } else {
        startReplayPlayback();
      }
    });
    document.getElementById('lp-replay-back')?.addEventListener('click', () => {
      stopBackgroundTimers();
      replayIndex = Math.max(8, replayIndex - 1);
      drawReplayCanvas();
    });
    document.getElementById('lp-replay-fwd')?.addEventListener('click', () => {
      stopBackgroundTimers();
      replayIndex = Math.min(replaySeries.length, replayIndex + 1);
      drawReplayCanvas();
    });
    document.getElementById('lp-replay-reset')?.addEventListener('click', () => {
      stopBackgroundTimers();
      replayIndex = 24;
      drawReplayCanvas();
    });
    document.getElementById('lp-replay-speed')?.addEventListener('click', (e) => {
      replaySpeed = replaySpeed === 1 ? 2 : replaySpeed === 2 ? 4 : 1;
      e.currentTarget.textContent = `${replaySpeed}x`;
      if (replayPlaying) startReplayPlayback();
    });
    document.getElementById('lp-replay-scrub')?.addEventListener('input', (e) => {
      stopBackgroundTimers();
      replayIndex = Math.min(replaySeries.length, Math.max(8, Number(e.currentTarget.value)));
      drawReplayCanvas();
    });

    // Theme Studio swapper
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
        drawThemeCanvas();
      });
    });

    // Capabilities: 19 Chart Types filter
    document.querySelectorAll('[data-ct-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.getAttribute('data-ct-filter');
        document.querySelectorAll('[data-ct-filter]').forEach((b) => {
          const active = b.getAttribute('data-ct-filter') === filter;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        document.querySelectorAll('#lp-ct-list [data-ct-cat]').forEach((item) => {
          const show = filter === 'all' || item.getAttribute('data-ct-cat') === filter;
          item.classList.toggle('hidden', !show);
        });
      });
    });

    // Capabilities: 32 Indicators filter
    document.querySelectorAll('[data-ind-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.getAttribute('data-ind-filter');
        document.querySelectorAll('[data-ind-filter]').forEach((b) => {
          const active = b.getAttribute('data-ind-filter') === filter;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        document.querySelectorAll('#lp-ind-list [data-ind-cat]').forEach((item) => {
          const show = item.getAttribute('data-ind-cat') === filter;
          item.classList.toggle('hidden', !show);
        });
      });
    });

    // Capabilities: Multi-chart split layout preview
    const layoutGrid = document.getElementById('lp-layout-preview');
    document.querySelectorAll('[data-lp-layout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const layout = btn.getAttribute('data-lp-layout');
        if (!layout || !layoutGrid) return;
        layoutGrid.setAttribute('data-layout', layout);
        document.querySelectorAll('[data-lp-layout]').forEach((b) => {
          const active = b.getAttribute('data-lp-layout') === layout;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      });
    });

    // Scroll-reveal observer (compositor-only opacity + transform)
    const revealEls = document.querySelectorAll('[data-reveal]');
    if (REDUCED_MOTION || typeof IntersectionObserver === 'undefined') {
      revealEls.forEach((el) => el.classList.add('is-revealed'));
    } else {
      revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-revealed');
              revealObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -36px 0px' }
      );
      revealEls.forEach((el) => revealObserver.observe(el));
    }

    // Gentle scroll-linked chapter activation on wide screens
    if (typeof IntersectionObserver !== 'undefined') {
      chapterObserver = new IntersectionObserver(
        (entries) => {
          if (currentView !== 'landing' || window.innerWidth < 960) return;
          if (performance.now() < chapterLockUntil) return;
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

    // ResizeObserver keeps canvases crisp across rotation/resizes
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (currentView !== 'landing') return;
        drawHeroChart();
        drawActiveWhyCanvas();
        updateScrollChrome();
      });
      if (heroCanvas) resizeObserver.observe(heroCanvas);
      const stageEl = document.getElementById('lp-why-stage');
      if (stageEl) resizeObserver.observe(stageEl);
    } else {
      window.addEventListener('resize', () => {
        if (currentView !== 'landing') return;
        drawHeroChart();
        drawActiveWhyCanvas();
      });
    }
  }

  activeGateApi = { logout };

  // Initial route based on auth state
  const existing = getAuthSession();
  if (existing) {
    showView('terminal', { updateHash: false, scrollTop: false });
    onAuthenticated?.(existing);
  } else if (window.location.hash === '#login') {
    showView('login', { updateHash: false, scrollTop: true });
  } else {
    showView('landing', { updateHash: false, scrollTop: true });
  }

  return activeGateApi;
}
