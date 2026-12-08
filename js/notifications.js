/**
 * Devansh Indicator Push Notifications & Audio Alerts Manager
 *
 * Manages Web Notifications permission requests, Service Worker mobile PWA push alerts,
 * audio chimes, and live signal transition detection for every active indicator.
 */

const STORAGE_NOTIF_PREFS_KEY = 'devansh_notif_prefs_v1';
const lastSignalByInstance = new Map(); // `${symbol}::${instanceKey}` -> { barTime, signalType }

function loadNotificationPrefs() {
  const defaults = { globalEnabled: true, soundEnabled: true };
  try {
    const raw = localStorage.getItem(STORAGE_NOTIF_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      globalEnabled: parsed?.globalEnabled !== false,
      soundEnabled: parsed?.soundEnabled !== false,
    };
  } catch {
    return defaults;
  }
}

export function getNotificationPrefs() {
  return loadNotificationPrefs();
}

export function saveNotificationPrefs(partial = {}) {
  const next = { ...loadNotificationPrefs(), ...partial };
  try {
    localStorage.setItem(STORAGE_NOTIF_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function getNotificationPermissionState() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function initNotificationsManager() {
  if (typeof window === 'undefined') return;
  // Ready for user gesture permission trigger
}

async function dispatchSystemNotification(titleText, bodyText, tag = 'devansh-indicator-alert') {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return false;
  }
  const options = {
    body: bodyText,
    icon: '/devansh-logo.jpg',
    badge: '/devansh-logo.jpg',
    tag,
    renotify: true,
    vibrate: [180, 90, 180],
  };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 900)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(titleText, options);
        return true;
      }
    }
  } catch {
    // Fall back to Notification constructor if available
  }
  try {
    new Notification(titleText, options);
    return true;
  } catch {
    return false;
  }
}

export async function requestNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    showNotificationToast('Push notifications are not supported on this browser — in-app & audio alerts remain active.');
    return false;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      showNotificationToast('Push Notifications enabled! Alerts will now notify your device.');
      await dispatchSystemNotification(
        'Devansh Push Alerts Active',
        'Mobile & desktop indicator alerts are now enabled on this device.',
        'devansh-push-enabled'
      );
      return true;
    }
    showNotificationToast(
      perm === 'denied'
        ? 'Notifications blocked in browser settings. Enable site notifications to receive device push alerts.'
        : 'Notification permission dismissed.'
    );
    return false;
  } catch {
    showNotificationToast('Could not request browser notification permission.');
    return false;
  }
}

export async function sendTestPushNotification(symbolName = 'Devansh') {
  const prefs = loadNotificationPrefs();
  if (prefs.soundEnabled) playAlertChime();
  const msg = `${symbolName}: Test indicator push notification is working cleanly.`;
  showNotificationToast(msg);
  const delivered = await dispatchSystemNotification(
    `${symbolName} Test Alert`,
    msg,
    'devansh-test-alert'
  );
  if (!delivered && getNotificationPermissionState() !== 'granted') {
    showNotificationToast('In-app banner & audio tested! Tap "Enable Push Notifications" above for OS/lock-screen alerts.');
  }
  return delivered;
}

function classifySignal(valInfo) {
  if (!valInfo) return null;
  if (valInfo.alignmentText === 'BUY' || valInfo.text === 'BUY' || valInfo.allPass === true || valInfo.direction === 1) {
    return 'BUY';
  }
  if (valInfo.alignmentText === 'SELL' || valInfo.text === 'SELL' || valInfo.allPass === false || valInfo.direction === -1) {
    return 'SELL';
  }
  if (valInfo.direction === 0 && (valInfo.text === 'FLAT' || valInfo.text === 'EXIT' || valInfo.alignmentText === 'EXIT')) {
    return 'EXIT';
  }
  return null;
}

function matchesNotifyFilter(signalType, notifyOn = 'all') {
  if (!signalType) return false;
  if (notifyOn === 'entries') return signalType === 'BUY' || signalType === 'SELL';
  if (notifyOn === 'exits') return signalType === 'EXIT';
  return true;
}

export function checkAndSendIndicatorAlerts(activeIndicators, indicatorManager, bar, symbolName) {
  if (!bar || !bar.time || !Array.isArray(activeIndicators) || activeIndicators.length === 0) return;

  const prefs = loadNotificationPrefs();
  if (!prefs.globalEnabled) return;

  for (const instance of activeIndicators) {
    if (!instance.visible) continue;
    const instanceKey = instance.instanceId || instance.id;
    const valInfo = indicatorManager?.getLegendValue(instanceKey, bar.time);
    if (!valInfo) continue;

    const alertSettings = instance.params?.alerts || { enabled: true, notifyOn: 'all' };
    if (alertSettings.enabled === false) continue;

    const signalType = classifySignal(valInfo);
    const stateKey = `${symbolName}::${instanceKey}`;
    const prev = lastSignalByInstance.get(stateKey);

    // First observation on load/symbol change establishes baseline without spamming old bars
    if (!prev) {
      lastSignalByInstance.set(stateKey, { barTime: bar.time, signalType });
      continue;
    }

    // Only fire when signal transitions cleanly into a new state (or new candle triggers fresh signal)
    const transitioned = signalType && signalType !== prev.signalType;
    lastSignalByInstance.set(stateKey, { barTime: bar.time, signalType });

    if (!transitioned) continue;
    if (!matchesNotifyFilter(signalType, alertSettings.notifyOn || 'all')) continue;

    const defName = instance.id.replace(/_/g, ' ').toUpperCase();
    const priceStr = Number.isFinite(bar.close) ? bar.close.toFixed(2) : '';
    const message = `${symbolName}: ${defName} triggered ${signalType}${priceStr ? ` @ ${priceStr}` : ''}`;
    triggerDeviceNotification(message, `${symbolName} ${signalType} Alert`, prefs);
  }
}

function playAlertChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const audioCtx = new AudioCtx();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, audioCtx.currentTime);
    osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.14, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.38);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.38);
  } catch {
    // Ignore autoplay restrictions
  }
}

function triggerDeviceNotification(bodyText, titleText = 'Devansh Indicator Alert', prefs = loadNotificationPrefs()) {
  if (prefs.soundEnabled) {
    playAlertChime();
  }
  dispatchSystemNotification(titleText, bodyText, 'devansh-indicator-alert');
  showNotificationToast(bodyText);
}

export function showNotificationToast(msg) {
  if (typeof document === 'undefined') return;
  const existing = document.querySelectorAll('.devansh-notif-toast');
  if (existing.length > 2) existing[0].remove();

  const toast = document.createElement('div');
  toast.className = 'devansh-notif-toast';
  toast.textContent = msg;
  toast.style.cssText = `
    position: fixed;
    top: 70px;
    right: 20px;
    max-width: min(360px, calc(100vw - 32px));
    background: #0b0e14;
    color: #38bdf8;
    border: 1px solid rgba(56, 189, 248, 0.5);
    padding: 10px 16px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 600;
    box-shadow: 0 6px 24px rgba(0,0,0,0.6);
    z-index: 99999;
    line-height: 1.4;
  `;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 200ms ease';
    setTimeout(() => toast.remove(), 220);
  }, 4200);
}

