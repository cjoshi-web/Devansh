/**
 * Landing Page Feature Module
 * Coordinates header scroll progress, mobile drawer, scroll reveals,
 * hero chart preview, mechanism showcase, and capabilities filters.
 */
import { createMoneyTreeScene } from '../../core/moneyTreeScene.js';
import { initCapabilities } from './capabilities.js';
import { createHeroPreview } from './heroPreview.js';
import { createShowcase } from './showcase.js';

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createLandingController() {
  const navToggleBtn = document.getElementById('lp-nav-toggle');
  const mobileDrawer = document.getElementById('lp-mobile-drawer');
  const headerEl = document.getElementById('lp-header');
  const progressEl = document.getElementById('lp-scroll-progress');

  const treeCanvas = document.getElementById('lp-tree-canvas');
  const treeImg = document.getElementById('lp-tree-img');
  const treeHost = document.getElementById('lp-hero-visual');

  let active = false;
  let mounted = false;
  let scrollRaf = 0;
  let heroTreeVisible = true;

  const isActive = () => active;
  const hero = createHeroPreview({ reducedMotion: REDUCED_MOTION, isActive });
  const showcase = createShowcase({ isActive });
  const moneyTree = createMoneyTreeScene(treeCanvas);

  function setDrawerOpen(open) {
    if (!mobileDrawer || !navToggleBtn) return;
    mobileDrawer.classList.toggle('is-open', open);
    mobileDrawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    navToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    navToggleBtn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  }

  function isDrawerOpen() {
    return Boolean(mobileDrawer?.classList.contains('is-open'));
  }

  function closeDrawer() {
    setDrawerOpen(false);
  }

  function updateScrollChrome() {
    scrollRaf = 0;
    if (!active) return;
    const y = window.scrollY || window.pageYOffset || 0;
    headerEl?.classList.toggle('is-scrolled', y > 18);
    if (progressEl) {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, y / maxScroll));
      progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
  }

  function mount() {
    if (mounted) return;
    mounted = true;

    navToggleBtn?.addEventListener('click', () => setDrawerOpen(!isDrawerOpen()));
    document.querySelectorAll('.lp-nav-link, .lp-drawer-link, .lp-footer-link').forEach((link) => {
      link.addEventListener('click', closeDrawer);
    });

    window.addEventListener(
      'scroll',
      () => {
        if (!active || scrollRaf) return;
        scrollRaf = requestAnimationFrame(updateScrollChrome);
      },
      { passive: true }
    );

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) showcase.stopReplay();
    });

    hero.mount();
    showcase.mount();
    initCapabilities();

    if (treeImg && treeHost) {
      treeImg.addEventListener('error', () => treeHost.classList.add('is-img-fallback'));
    }

    if (treeHost && typeof IntersectionObserver !== 'undefined') {
      const treeObserver = new IntersectionObserver(
        (entries) => {
          heroTreeVisible = Boolean(entries[0]?.isIntersecting);
          if (!active) return;
          if (heroTreeVisible) moneyTree.start();
          else moneyTree.stop();
        },
        { threshold: 0.05 }
      );
      treeObserver.observe(treeHost);
    }

    const revealEls = document.querySelectorAll('[data-reveal]');
    if (REDUCED_MOTION || typeof IntersectionObserver === 'undefined') {
      revealEls.forEach((el) => el.classList.add('is-revealed'));
    } else {
      const revealObserver = new IntersectionObserver(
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

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        if (!active) return;
        hero.draw();
        showcase.drawActive();
        updateScrollChrome();
      });
      if (hero.canvas) ro.observe(hero.canvas);
      if (showcase.stageEl) ro.observe(showcase.stageEl);
    } else {
      window.addEventListener('resize', () => {
        if (!active) return;
        hero.draw();
        showcase.drawActive();
      });
    }
  }

  function activate() {
    active = true;
    mount();
    requestAnimationFrame(() => {
      updateScrollChrome();
      hero.triggerEntrance();
      showcase.drawActive();
      if (heroTreeVisible) moneyTree.start();
    });
  }

  function deactivate() {
    active = false;
    closeDrawer();
    hero.stop();
    showcase.stopReplay();
    moneyTree.stop();
  }

  return { activate, deactivate, closeDrawer, isDrawerOpen };
}
