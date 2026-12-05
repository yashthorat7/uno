import { afterEach, describe, expect, it, vi } from 'vitest';

function setupPwaEnv({ standalone = false, hasController = false, onLine = true } = {}) {
  const store = new Map();
  const winListeners = new Map();
  const docListeners = new Map();
  const swListeners = new Map();
  const reload = vi.fn();
  const update = vi.fn().mockResolvedValue(undefined);
  const reg = { update };

  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };

  const addTo = (map) => (type, fn) => {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
  };
  const removeFrom = (map) => (type, fn) => map.get(type)?.delete(fn);
  const emitTo = (map, type, event = {}) => {
    for (const fn of map.get(type) || []) fn(event);
  };

  const swObj = {
    controller: hasController ? {} : null,
    getRegistration: vi.fn().mockResolvedValue(reg),
    addEventListener: addTo(swListeners),
    removeEventListener: removeFrom(swListeners)
  };

  vi.stubGlobal('window', {
    localStorage,
    location: { reload },
    matchMedia: (q) => ({
      matches: q === '(display-mode: standalone)' ? standalone : false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }),
    addEventListener: addTo(winListeners),
    removeEventListener: removeFrom(winListeners),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis)
  });

  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener: addTo(docListeners),
    removeEventListener: removeFrom(docListeners)
  });

  vi.stubGlobal('navigator', {
    onLine,
    standalone: false,
    serviceWorker: swObj
  });

  return {
    store,
    reload,
    update,
    emitWindow: (type, ev) => emitTo(winListeners, type, ev),
    emitDoc: (type, ev) => emitTo(docListeners, type, ev),
    emitSw: (type, ev) => emitTo(swListeners, type, ev)
  };
}

describe('pwa background & smart install prompt', () => {
  afterEach(async () => {
    try {
      const mod = await import('../client/src/utils/pwa.js');
      mod.disposePwa();
    } catch {
      /* ignore */
    }
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('shows install prompt only when beforeinstallprompt is available and never in standalone', async () => {
    const env = setupPwaEnv({ standalone: false });
    const pwa = await import('../client/src/utils/pwa.js');
    pwa.initPwa({ enableSwUpdates: false });

    expect(pwa.getPwaSnapshot().canShowPrompt).toBe(false);

    const preventDefault = vi.fn();
    const prompt = vi.fn().mockResolvedValue(undefined);
    env.emitWindow('beforeinstallprompt', {
      preventDefault,
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' })
    });

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(pwa.getPwaSnapshot().canShowPrompt).toBe(true);

    const choice = await pwa.triggerPwaInstall();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(choice).toEqual({ outcome: 'accepted' });
    expect(pwa.getPwaSnapshot().canShowPrompt).toBe(false);
  });

  it('never enables prompt in standalone mode or after appinstalled', async () => {
    const standaloneEnv = setupPwaEnv({ standalone: true });
    let pwa = await import('../client/src/utils/pwa.js');
    pwa.initPwa({ enableSwUpdates: false });

    standaloneEnv.emitWindow('beforeinstallprompt', {
      preventDefault: vi.fn(),
      prompt: vi.fn(),
      userChoice: Promise.resolve({ outcome: 'dismissed' })
    });
    expect(pwa.getPwaSnapshot().canShowPrompt).toBe(false);
    expect(pwa.getPwaSnapshot().isStandalone).toBe(true);

    pwa.disposePwa();
    vi.resetModules();

    const browserEnv = setupPwaEnv({ standalone: false });
    pwa = await import('../client/src/utils/pwa.js');
    pwa.initPwa({ enableSwUpdates: false });
    browserEnv.emitWindow('beforeinstallprompt', {
      preventDefault: vi.fn(),
      prompt: vi.fn(),
      userChoice: Promise.resolve({ outcome: 'dismissed' })
    });
    expect(pwa.getPwaSnapshot().canShowPrompt).toBe(true);
    browserEnv.emitWindow('appinstalled');
    expect(pwa.getPwaSnapshot().canShowPrompt).toBe(false);
  });

  it('enforces progressive dismiss cooldowns across reloads', async () => {
    const env = setupPwaEnv({ standalone: false });
    const pwa = await import('../client/src/utils/pwa.js');
    pwa.initPwa({ enableSwUpdates: false });

    env.emitWindow('beforeinstallprompt', {
      preventDefault: vi.fn(),
      prompt: vi.fn(),
      userChoice: Promise.resolve({ outcome: 'dismissed' })
    });
    expect(pwa.getPwaSnapshot().canShowPrompt).toBe(true);

    pwa.dismissPwaPrompt();
    expect(pwa.getPwaSnapshot().canShowPrompt).toBe(false);

    const saved = JSON.parse(env.store.get('uno:v1:pwa'));
    expect(saved.dismissCount).toBe(1);
    expect(pwa.isInstallCooldownActive(saved, saved.dismissedAt + 1000)).toBe(true);
    expect(
      pwa.isInstallCooldownActive(saved, saved.dismissedAt + pwa.DISMISS_COOLDOWNS_MS[0] + 1)
    ).toBe(false);
    expect(
      pwa.isInstallCooldownActive(
        { dismissCount: 2, dismissedAt: 1000 },
        1000 + pwa.DISMISS_COOLDOWNS_MS[0] + 1
      )
    ).toBe(true);
    expect(
      pwa.isInstallCooldownActive(
        { dismissCount: 2, dismissedAt: 1000 },
        1000 + pwa.DISMISS_COOLDOWNS_MS[1] + 1
      )
    ).toBe(false);
  });

  it('defers SW update reload until idle on Home and ignores initial controller claim', async () => {
    const env = setupPwaEnv({ hasController: false });
    let pwa = await import('../client/src/utils/pwa.js');
    pwa.initPwa({ enableSwUpdates: true });
    pwa.setPwaIdleHome(true);

    env.emitSw('controllerchange');
    expect(env.reload).not.toHaveBeenCalled();

    pwa.disposePwa();
    vi.resetModules();

    const env2 = setupPwaEnv({ hasController: true });
    pwa = await import('../client/src/utils/pwa.js');
    pwa.initPwa({ enableSwUpdates: true });
    pwa.setPwaIdleHome(false);

    env2.emitSw('controllerchange');
    expect(env2.reload).not.toHaveBeenCalled();

    pwa.setPwaIdleHome(true);
    expect(env2.reload).toHaveBeenCalledTimes(1);
  });

  it('throttles background service worker update checks on visibility and online events', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000_000);
    const env = setupPwaEnv({ hasController: true });
    const pwa = await import('../client/src/utils/pwa.js');
    pwa.initPwa({ enableSwUpdates: true });

    env.emitDoc('visibilitychange');
    await Promise.resolve();
    expect(env.update).toHaveBeenCalledTimes(1);

    env.emitWindow('online');
    await Promise.resolve();
    expect(env.update).toHaveBeenCalledTimes(1);

    vi.setSystemTime(10_000_000 + pwa.SW_UPDATE_INTERVAL_MS + 100);
    env.emitWindow('online');
    await Promise.resolve();
    expect(env.update).toHaveBeenCalledTimes(2);
  });
});
