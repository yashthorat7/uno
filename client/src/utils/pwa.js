import { isStandalonePwa } from '@/utils/fullscreen.js';
import { readStorage, writeStorage } from '@/utils/storage.js';

const PWA_KEY = 'pwa';
const DAY_MS = 24 * 60 * 60 * 1000;
export const DISMISS_COOLDOWNS_MS = [3 * DAY_MS, 14 * DAY_MS, 30 * DAY_MS];
export const SW_UPDATE_INTERVAL_MS = 30 * 60 * 1000;

const listeners = new Set();

let initialized = false;
let cleanupFns = [];
let deferredPrompt = null;
let isPrompting = false;
let dismissedInSession = false;
let installed = false;
let relatedInstalled = false;
let isHomeIdle = false;
let pendingUpdateReload = false;
let reloading = false;
let hadController = false;
let lastUpdateCheckAt = 0;

let snapshot = computeSnapshot();

export function isInstallCooldownActive(record, now = Date.now()) {
  if (!record || !record.dismissedAt || !record.dismissCount) return false;
  const idx = Math.min(Math.max(0, record.dismissCount - 1), DISMISS_COOLDOWNS_MS.length - 1);
  return now - record.dismissedAt < DISMISS_COOLDOWNS_MS[idx];
}

function readPwaRecord() {
  const raw = readStorage(PWA_KEY, null);
  return raw && typeof raw === 'object' ? raw : {};
}

function computeSnapshot() {
  const standalone = isStandalonePwa();
  const canShowPrompt = Boolean(
    deferredPrompt &&
      !standalone &&
      !installed &&
      !relatedInstalled &&
      !dismissedInSession &&
      !isInstallCooldownActive(readPwaRecord())
  );
  return {
    canShowPrompt,
    isPrompting,
    isStandalone: standalone
  };
}

function emitChange() {
  const next = computeSnapshot();
  if (
    next.canShowPrompt === snapshot.canShowPrompt &&
    next.isPrompting === snapshot.isPrompting &&
    next.isStandalone === snapshot.isStandalone
  ) {
    return;
  }
  snapshot = next;
  for (const fn of listeners) fn();
}

function recordDismissal() {
  dismissedInSession = true;
  const prev = readPwaRecord();
  const nextCount = (Number(prev.dismissCount) || 0) + 1;
  writeStorage(PWA_KEY, {
    ...prev,
    dismissCount: nextCount,
    dismissedAt: Date.now()
  });
}

function tryPendingReload() {
  if (!pendingUpdateReload || !isHomeIdle || reloading) return;
  reloading = true;
  window.location.reload();
}

export async function checkForSwUpdate({ force = false } = {}) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  if (navigator.onLine === false) return false;
  const now = Date.now();
  if (!force && now - lastUpdateCheckAt < SW_UPDATE_INTERVAL_MS) return false;
  lastUpdateCheckAt = now;
  try {
    const reg = await navigator.serviceWorker.getRegistration?.();
    if (!reg) return false;
    await reg.update();
    return true;
  } catch {
    return false;
  }
}

export function initPwa({ enableSwUpdates = Boolean(import.meta.env?.PROD) } = {}) {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const onBeforeInstallPrompt = (e) => {
    e.preventDefault();
    if (isStandalonePwa() || relatedInstalled) return;
    deferredPrompt = e;
    const prev = readPwaRecord();
    if (prev.installedAt) {
      writeStorage(PWA_KEY, { ...prev, installedAt: 0 });
    }
    emitChange();
  };

  const onAppInstalled = () => {
    deferredPrompt = null;
    installed = true;
    const prev = readPwaRecord();
    writeStorage(PWA_KEY, { ...prev, installedAt: Date.now(), dismissCount: 0, dismissedAt: 0 });
    emitChange();
  };

  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onAppInstalled);
  cleanupFns.push(() => {
    window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.removeEventListener('appinstalled', onAppInstalled);
  });

  const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
  if (standaloneQuery?.addEventListener) {
    const onDisplayChange = () => emitChange();
    standaloneQuery.addEventListener('change', onDisplayChange);
    cleanupFns.push(() => standaloneQuery.removeEventListener('change', onDisplayChange));
  }

  if (typeof navigator !== 'undefined' && typeof navigator.getInstalledRelatedApps === 'function') {
    navigator
      .getInstalledRelatedApps()
      .then((apps) => {
        if (Array.isArray(apps) && apps.length > 0) {
          relatedInstalled = true;
          deferredPrompt = null;
          emitChange();
        }
      })
      .catch(() => {});
  }

  if (enableSwUpdates && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    hadController = Boolean(navigator.serviceWorker.controller);

    const onControllerChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      pendingUpdateReload = true;
      tryPendingReload();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void checkForSwUpdate();
    };

    const onOnline = () => {
      void checkForSwUpdate();
    };

    navigator.serviceWorker.addEventListener?.('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkForSwUpdate();
    }, SW_UPDATE_INTERVAL_MS);

    cleanupFns.push(() => {
      navigator.serviceWorker.removeEventListener?.('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    });
  }

  emitChange();
}

export function disposePwa() {
  for (const fn of cleanupFns) fn();
  cleanupFns = [];
  initialized = false;
  deferredPrompt = null;
  isPrompting = false;
  dismissedInSession = false;
  installed = false;
  relatedInstalled = false;
  isHomeIdle = false;
  pendingUpdateReload = false;
  reloading = false;
  hadController = false;
  lastUpdateCheckAt = 0;
  snapshot = computeSnapshot();
}

export function subscribePwa(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPwaSnapshot() {
  return snapshot;
}

export function setPwaIdleHome(idle) {
  isHomeIdle = Boolean(idle);
  tryPendingReload();
}

export async function triggerPwaInstall() {
  if (!deferredPrompt || isPrompting) return { outcome: 'unavailable' };
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  isPrompting = true;
  emitChange();

  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice?.outcome === 'accepted') {
      installed = true;
      const prev = readPwaRecord();
      writeStorage(PWA_KEY, { ...prev, installedAt: Date.now(), dismissCount: 0, dismissedAt: 0 });
    } else {
      recordDismissal();
    }
    return choice || { outcome: 'dismissed' };
  } catch {
    recordDismissal();
    return { outcome: 'dismissed' };
  } finally {
    isPrompting = false;
    emitChange();
  }
}

export function dismissPwaPrompt() {
  recordDismissal();
  emitChange();
}
