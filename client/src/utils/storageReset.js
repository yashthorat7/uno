export const CACHE_VERSION_KEY = 'uno:cache_v';
export const CACHE_VERSION = '1';

export function runOneTimeStorageReset(env = globalThis) {
  const win = env?.window ?? env;
  if (!win) return false;

  const ls = win.localStorage;
  try {
    if (!ls || ls.getItem(CACHE_VERSION_KEY) === CACHE_VERSION) return false;
  } catch {
    return false;
  }

  try {
    ls.clear();
  } catch {
    return false;
  }

  try {
    win.sessionStorage?.clear();
  } catch {
    /* unavailable storage */
  }

  try {
    ls.setItem(CACHE_VERSION_KEY, CACHE_VERSION);
  } catch {
    return false;
  }

  try {
    const caches = win.caches;
    if (caches?.keys && caches?.delete) {
      Promise.resolve(caches.keys())
        .then((keys) => Promise.all((keys || []).map((k) => caches.delete(k))))
        .catch(() => {});
    }
  } catch {
    /* unavailable caches */
  }

  try {
    const sw = win.navigator?.serviceWorker ?? env?.navigator?.serviceWorker;
    if (sw?.getRegistrations) {
      Promise.resolve(sw.getRegistrations())
        .then((regs) => Promise.all((regs || []).map((r) => r?.unregister?.())))
        .catch(() => {});
    }
  } catch {
    /* unavailable service worker */
  }

  return true;
}
