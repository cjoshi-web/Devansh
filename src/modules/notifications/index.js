/**
 * Devansh Indicator Push Notifications & Background Alert Sync Manager
 *
 * Manages 100% first-party:
 *   1. Native Web Push (VAPID) + Service Worker background push when app is CLOSED
 *   2. Smart embedded-iframe detection + live Browser Permissions watcher
 *   3. In-app toast banners & synthesized Web Audio chimes
 */

const STORAGE_NOTIF_PREFS_KEY = 'devansh_notif_prefs_v2';
const STORAGE_DEVICE_ID_KEY = 'devansh_push_device_id_v1';
const lastSignalByInstance = new Map(); // `${symbol}::${instanceKey}` -> { barTime, signalType }
const permListeners = new Set();

let latestAlertConfig = null;
let syncTimer = null;
let bgSubscribed = false;

function getOrCreateDeviceId() {
  try {
    let id = localStorage.getItem(STORAGE_DEVICE_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(STORAGE_DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'dev_default';
  }
}

function loadNotificationPrefs() {
  const defaults = { globalEnabled: false, soundEnabled: false };
  try {
    const raw = localStorage.getItem(STORAGE_NOTIF_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      globalEnabled: parsed?.globalEnabled === true,
      soundEnabled: parsed?.soundEnabled === true,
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
  if (latestAlertConfig) {
    scheduleBackgroundSync();
  }
  return next;
}

export function isEmbeddedIframe() {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function getNotificationPermissionState() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const rawPerm = Notification.permission;
  if (rawPerm !== 'granted' && isEmbeddedIframe()) {
    return 'iframe_restricted';
  }
  return rawPerm;
}

export async function getPushDiagnostics() {
  const perm = getNotificationPermissionState();
  let subActive = bgSubscribed;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((r) => setTimeout(() => r(null), 600)),
      ]);
      if (reg?.pushManager) {
        const sub = await reg.pushManager.getSubscription();
        subActive = Boolean(sub);
        bgSubscribed = subActive;
      }
    } catch {
      // Ignore probe error
    }
  }

  return {
    perm,
    isIframe: isEmbeddedIframe(),
    webPushActive: perm === 'granted' && subActive,
    backgroundReady: perm === 'granted' && subActive,
  };
}

export function subscribePermissionChanges(cb) {
  if (typeof cb !== 'function') return () => {};
  permListeners.add(cb);
  return () => permListeners.delete(cb);
}

function notifyPermListeners() {
  for (const cb of permListeners) {
    try {
      cb(getNotificationPermissionState());
    } catch {
      // Ignore listener failure
    }
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getServiceWorkerReg() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    await navigator.serviceWorker.register('/sw.js').catch(() => {});
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
  } catch {
    return null;
  }
}

export async function ensureBackgroundPushSubscribed(forceResubscribe = false) {
  const deviceId = getOrCreateDeviceId();

  let subscription = null;
  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted' &&
    'PushManager' in window
  ) {
    try {
      const reg = await getServiceWorkerReg();
      if (reg?.pushManager) {
        subscription = await reg.pushManager.getSubscription();
        if (!subscription || forceResubscribe) {
          const keyRes = await fetch('/api/push/vapid-public-key');
          if (keyRes.ok) {
            const { publicKey } = await keyRes.json();
            if (publicKey) {
              if (subscription && forceResubscribe) {
                await subscription.unsubscribe().catch(() => {});
              }
              subscription = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(publicKey),
              });
            }
          }
        }
      }
    } catch (err) {
      console.warn('[Push] WebPush subscription failed:', err);
    }
  }

  bgSubscribed = Boolean(subscription);
  if (!subscription) {
    return { ok: false, webPush: false };
  }

  try {
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: deviceId,
        subscription: subscription.toJSON(),
        config: latestAlertConfig || undefined,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      return { ok: true, webPush: Boolean(json.hasWebPush) };
    }
  } catch {
    // Ignore transient network errors
  }
  return { ok: Boolean(subscription), webPush: Boolean(subscription) };
}

function scheduleBackgroundSync() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    const prefs = loadNotificationPrefs();
    const canSyncWebPush =
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted';

    if (!canSyncWebPush && !bgSubscribed) return;

    if (canSyncWebPush && !bgSubscribed) {
      await ensureBackgroundPushSubscribed(false);
      return;
    }

    try {
      await fetch('/api/push/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: getOrCreateDeviceId(),
          config: {
            ...(latestAlertConfig || {}),
            globalEnabled: prefs.globalEnabled === true,
          },
        }),
      });
    } catch {
      // Ignore sync error
    }
  }, 850);
}

export function syncBackgroundAlertsConfig(config) {
  if (!config || typeof config !== 'object') return;
  const prefs = loadNotificationPrefs();
  latestAlertConfig = {
    ...config,
    globalEnabled: prefs.globalEnabled === true,
  };
  scheduleBackgroundSync();
}

export function initNotificationsManager() {
  if (typeof window === 'undefined') return;

  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    navigator.permissions
      .query({ name: 'notifications' })
      .then((permStatus) => {
        permStatus.onchange = async () => {
          if (Notification.permission === 'granted') {
            await ensureBackgroundPushSubscribed(false);
          }
          notifyPermListeners();
        };
      })
      .catch(() => {});
  }

  const prefs = loadNotificationPrefs();
  if (prefs.globalEnabled === true && 'Notification' in window && Notification.permission === 'granted') {
    ensureBackgroundPushSubscribed(false);
  }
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
    const reg = await getServiceWorkerReg();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(titleText, options);
      return true;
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
    showNotificationToast('Browser Push notifications are not supported on this browser — in-app & audio alerts remain active.');
    return false;
  }

  if (isEmbeddedIframe() && Notification.permission !== 'granted') {
    showNotificationToast('Preview iframe blocks push — click "Open Standalone App" to enable OS lock-screen alerts.');
    notifyPermListeners();
    return false;
  }

  try {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      const subRes = await ensureBackgroundPushSubscribed(false);
      notifyPermListeners();
      showNotificationToast(
        subRes.webPush
          ? 'Background Push Active! Alerts will deliver even when the app is closed.'
          : 'Push Notifications enabled on this device.'
      );
      await dispatchSystemNotification(
        'Devansh Push Alerts Active',
        'Background indicator alerts are now enabled even when the app is closed.',
        'devansh-push-enabled'
      );
      return true;
    }
    notifyPermListeners();
    showNotificationToast(
      perm === 'denied'
        ? 'Site notifications are blocked in your browser. Click the lock icon near the URL bar -> Notifications -> Allow.'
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

  let serverDelivered = false;
  if (bgSubscribed || getNotificationPermissionState() === 'granted') {
    try {
      await ensureBackgroundPushSubscribed(false);
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: getOrCreateDeviceId(), symbolName }),
      });
      if (res.ok) {
        const json = await res.json();
        serverDelivered = Boolean(json.ok);
      }
    } catch {
      // Fallback to local test
    }
  }

  if (serverDelivered) {
    showNotificationToast(`${symbolName}: Background server push sent! It works even when the app is closed.`);
    return true;
  }

  const msg = `${symbolName}: In-app & audio alert tested!`;
  showNotificationToast(msg);
  const localDelivered = await dispatchSystemNotification(
    `${symbolName} Test Alert`,
    msg,
    'devansh-test-alert'
  );
  if (!localDelivered && getNotificationPermissionState() !== 'granted') {
    const state = getNotificationPermissionState();
    showNotificationToast(
      state === 'iframe_restricted'
        ? 'In-app banner & audio tested! Open Standalone App in its own tab for closed-app OS alerts.'
        : 'In-app banner & audio tested! Enable Background Push Notifications for closed-app OS alerts.'
    );
  }
  return localDelivered;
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

    const alertSettings = instance.params?.alerts || { enabled: false, notifyOn: 'all' };
    if (alertSettings.enabled !== true) continue;

    const signalType = classifySignal(valInfo);
    const stateKey = `${symbolName}::${instanceKey}`;
    const prev = lastSignalByInstance.get(stateKey);

    if (!prev) {
      lastSignalByInstance.set(stateKey, { barTime: bar.time, signalType });
      continue;
    }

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
