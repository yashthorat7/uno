import { afterEach, describe, expect, it, vi } from 'vitest';

function setupTabGlobals() {
  const channelListeners = new Set();
  const storageListeners = new Set();

  class FakeBroadcastChannel {
    addEventListener(type, fn) {
      if (type === 'message') channelListeners.add(fn);
    }
    removeEventListener(type, fn) {
      if (type === 'message') channelListeners.delete(fn);
    }
    postMessage() {}
  }

  const setItem = vi.fn();
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
  vi.stubGlobal('window', {
    localStorage: { setItem },
    addEventListener(type, fn) {
      if (type === 'storage') storageListeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'storage') storageListeners.delete(fn);
    }
  });

  return { channelListeners, storageListeners, setItem };
}

describe('tabLock single-tab enforcement', () => {
  afterEach(() => {
    vi.doUnmock('@uno/shared');
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('notifies earlier tab via BroadcastChannel and storage event when SINGLE_TAB_LOCK is true', async () => {
    const { channelListeners, storageListeners } = setupTabGlobals();
    vi.doMock('@uno/shared', async (importOriginal) => {
      const actual = await importOriginal();
      return { ...actual, SINGLE_TAB_LOCK: true };
    });

    const { claimActiveTab } = await import('../client/src/utils/tabLock.js');
    const onDisplaced = vi.fn();
    const cleanup = claimActiveTab(onDisplaced);

    for (const fn of channelListeners) {
      fn({ data: { type: 'claim', id: 'other_tab_1' } });
    }
    expect(onDisplaced).toHaveBeenCalledTimes(1);

    for (const fn of storageListeners) {
      fn({
        key: 'uno:v1:activeTab',
        newValue: JSON.stringify({ id: 'other_tab_2', ts: Date.now() })
      });
    }
    expect(onDisplaced).toHaveBeenCalledTimes(2);

    cleanup();
  });

  it('does not displace tabs when SINGLE_TAB_LOCK is false', async () => {
    const { channelListeners, storageListeners, setItem } = setupTabGlobals();
    vi.doMock('@uno/shared', async (importOriginal) => {
      const actual = await importOriginal();
      return { ...actual, SINGLE_TAB_LOCK: false };
    });

    const { claimActiveTab, reclaimActiveTab } = await import('../client/src/utils/tabLock.js');
    const onDisplaced = vi.fn();
    const cleanup = claimActiveTab(onDisplaced);
    reclaimActiveTab();

    expect(channelListeners.size).toBe(0);
    expect(storageListeners.size).toBe(0);
    expect(setItem).not.toHaveBeenCalled();
    expect(onDisplaced).not.toHaveBeenCalled();

    cleanup();
  });
});
