import { afterEach, describe, expect, it, vi } from 'vitest';

describe('tabLock single-tab enforcement', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('notifies earlier tab via BroadcastChannel and storage event when a new tab claims', async () => {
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

    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
    vi.stubGlobal('window', {
      localStorage: { setItem: vi.fn() },
      addEventListener(type, fn) {
        if (type === 'storage') storageListeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === 'storage') storageListeners.delete(fn);
      }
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
});
