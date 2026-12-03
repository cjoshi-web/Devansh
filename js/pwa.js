/**
 * Devansh Progressive Web App (PWA) Manager
 *
 * Handles Service Worker registration, PWA install prompt detection,
 * topbar install button, floating install banner, and iOS Safari home-screen instructions.
 */

let deferredInstallPrompt = null;

export function initPWA() {
  // 1. Register Service Worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          reg.update().catch(() => {});
          // Check for service worker updates periodically
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (newWorker) {
              newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  console.log('[Devansh PWA] New update available.');
                }
              });
            }
          });
        })
        .catch((err) => {
          console.warn('[Devansh PWA] Service Worker registration failed:', err);
        });
    });
  }

  // 2. Check if already installed / standalone mode
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true ||
    document.referrer.includes('android-app://');

  if (isStandalone) {
    console.log('[Devansh PWA] Running in standalone web app mode.');
    return;
  }

  // 3. Detect iOS Safari
  const userAgent = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(userAgent) && !window.MSStream;
  const isSafari = /safari/.test(userAgent) && !/chrome|crios|crmo/.test(userAgent);

  const installBtn = document.getElementById('btn-pwa-install');

  // 4. Listen for Chromium/Android/Edge beforeinstallprompt event
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;

    if (installBtn) {
      installBtn.classList.remove('hidden');
    }

    // Show install banner after 3 seconds if not previously dismissed in this session
    if (!sessionStorage.getItem('devansh_pwa_banner_dismissed')) {
      setTimeout(() => {
        showInstallBanner();
      }, 3000);
    }
  });

  // 5. If iOS Safari, enable install button with guided instructions
  if (isIOS && isSafari && installBtn) {
    installBtn.classList.remove('hidden');
    if (!sessionStorage.getItem('devansh_pwa_banner_dismissed')) {
      setTimeout(() => {
        showInstallBanner(true);
      }, 3000);
    }
  }

  // Handle topbar install button click
  if (installBtn) {
    installBtn.addEventListener('click', () => {
      triggerInstallFlow(isIOS);
    });
  }

  // 6. Listen for appinstalled event
  window.addEventListener('appinstalled', () => {
    console.log('[Devansh PWA] Installed successfully!');
    deferredInstallPrompt = null;
    if (installBtn) {
      installBtn.classList.add('hidden');
    }
    const banner = document.getElementById('pwa-install-banner');
    if (banner) {
      banner.remove();
    }
    showToast('Devansh App installed to Home Screen!');
  });
}

export function triggerInstallFlow(isIOS = false) {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice.then((choiceResult) => {
      if (choiceResult.outcome === 'accepted') {
        console.log('[Devansh PWA] User accepted the install prompt');
        deferredInstallPrompt = null;
        const installBtn = document.getElementById('btn-pwa-install');
        if (installBtn) installBtn.classList.add('hidden');
        const banner = document.getElementById('pwa-install-banner');
        if (banner) banner.remove();
      }
    });
  } else if (isIOS) {
    showIOSInstallModal();
  } else {
    showIOSInstallModal();
  }
}

function showInstallBanner(isIOS = false) {
  if (document.getElementById('pwa-install-banner')) return;

  const banner = document.createElement('aside');
  banner.id = 'pwa-install-banner';
  banner.className = 'pwa-install-banner';
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-label', 'Install Devansh App');

  banner.innerHTML = `
    <img src="/devansh-logo.jpg" alt="Devansh Icon" class="pwa-banner-icon" />
    <div class="pwa-banner-info">
      <div class="pwa-banner-title">Install Devansh App</div>
      <div class="pwa-banner-desc">Fast, full-screen web app on your home screen with real-time charts & offline access.</div>
      <div class="pwa-banner-actions">
        <button id="pwa-banner-install-btn" type="button" class="pwa-banner-btn pwa-banner-btn-primary">
          Install Now
        </button>
        <button id="pwa-banner-dismiss-btn" type="button" class="pwa-banner-btn pwa-banner-btn-secondary">
          Maybe Later
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(banner);

  document.getElementById('pwa-banner-install-btn')?.addEventListener('click', () => {
    banner.remove();
    triggerInstallFlow(isIOS);
  });

  document.getElementById('pwa-banner-dismiss-btn')?.addEventListener('click', () => {
    sessionStorage.setItem('devansh_pwa_banner_dismissed', '1');
    banner.remove();
  });
}

function showIOSInstallModal() {
  const existing = document.getElementById('pwa-ios-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'pwa-ios-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card" style="max-width: 380px; text-align: center; padding: 24px;">
      <img src="/devansh-logo.jpg" alt="Devansh Icon" style="width: 56px; height: 56px; border-radius: 12px; margin: 0 auto 14px; box-shadow: 0 4px 16px rgba(234, 179, 8, 0.4); border: 2px solid #eab308; display: block;" />
      <h3 style="font-size: 17px; font-weight: 700; color: var(--tv-text); margin-bottom: 8px;">Install Devansh on Device</h3>
      <p style="font-size: 13px; color: var(--tv-text-muted); line-height: 1.5; margin-bottom: 16px; text-align: left;">
        <strong>To install as a mobile Web App:</strong><br />
        1. Tap the <strong>Share</strong> button <span style="display:inline-block; vertical-align:middle; font-size:16px;">⎋</span> in your browser toolbar.<br />
        2. Scroll down and tap <strong>Add to Home Screen</strong> <span style="display:inline-block; vertical-align:middle; font-size:16px;">➕</span>.<br />
        3. Tap <strong>Add</strong> in the top-right corner.
      </p>
      <button id="pwa-ios-close-btn" type="button" class="tv-btn tv-btn-accent" style="width: 100%; justify-content: center; padding: 8px 16px; font-weight: 600;">
        Got it!
      </button>
    </div>
  `;

  document.body.appendChild(modal);

  document.getElementById('pwa-ios-close-btn')?.addEventListener('click', () => {
    modal.remove();
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

function showToast(msg) {
  const toast = document.createElement('div');
  toast.className = 'devansh-toast';
  toast.textContent = msg;
  toast.style.cssText = `
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    background: #0b0e14;
    color: #eab308;
    border: 1px solid rgba(234, 179, 8, 0.5);
    padding: 8px 18px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    box-shadow: 0 4px 20px rgba(0,0,0,0.5);
    z-index: 99999;
  `;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}
