import { describe, expect, it, vi } from 'vitest';
import {
  CACHE_VERSION,
  CACHE_VERSION_KEY,
  runOneTimeStorageReset
} from '../client/src/utils/storageReset.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: vi.fn((k) => (map.has(k) ? map.get(k) : null)),
    setItem: vi.fn((k, v) => map.set(k, String(v))),
    removeItem: vi.fn((k) => map.delete(k)),
    clear: vi.fn(() => map.clear())
  };
}

function flushMicrotasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('one-time storage reset', () => {
  it('clears storage, sets version key, deletes caches, and unregisters service workers once', async () => {
    const localStorage = createMemoryStorage({ 'uno:v1:profile': '{"name":"Old"}' });
    const sessionStorage = createMemoryStorage({ 'uno:pendingRoom': 'ABCDE' });
    const deleted = [];
    const caches = {
      keys: vi.fn().mockResolvedValue(['workbox-precache', 'runtime-v1']),
      delete: vi.fn(async (k) => {
        deleted.push(k);
        return true;
      })
    };
    const unregisterA = vi.fn().mockResolvedValue(true);
    const unregisterB = vi.fn().mockResolvedValue(true);
    const serviceWorker = {
      getRegistrations: vi
        .fn()
        .mockResolvedValue([{ unregister: unregisterA }, { unregister: unregisterB }])
    };

    const ran = runOneTimeStorageReset({
      window: { localStorage, sessionStorage, caches, navigator: { serviceWorker } }
    });

    expect(ran).toBe(true);
    expect(localStorage.clear).toHaveBeenCalledTimes(1);
    expect(sessionStorage.clear).toHaveBeenCalledTimes(1);
    expect(localStorage.map.get('uno:v1:profile')).toBeUndefined();
    expect(sessionStorage.map.get('uno:pendingRoom')).toBeUndefined();
    expect(localStorage.map.get(CACHE_VERSION_KEY)).toBe(CACHE_VERSION);

    await flushMicrotasks();
    expect(caches.keys).toHaveBeenCalledTimes(1);
    expect(deleted).toEqual(['workbox-precache', 'runtime-v1']);
    expect(serviceWorker.getRegistrations).toHaveBeenCalledTimes(1);
    expect(unregisterA).toHaveBeenCalledTimes(1);
    expect(unregisterB).toHaveBeenCalledTimes(1);
  });

  it('does nothing when version key already matches', () => {
    const localStorage = createMemoryStorage({
      [CACHE_VERSION_KEY]: CACHE_VERSION,
      'uno:v1:profile': '{"name":"Keep"}'
    });
    const sessionStorage = createMemoryStorage({ 'uno:pendingRoom': 'KEEP1' });
    const caches = { keys: vi.fn(), delete: vi.fn() };
    const serviceWorker = { getRegistrations: vi.fn() };

    const ran = runOneTimeStorageReset({
      window: { localStorage, sessionStorage, caches, navigator: { serviceWorker } }
    });

    expect(ran).toBe(false);
    expect(localStorage.clear).not.toHaveBeenCalled();
    expect(sessionStorage.clear).not.toHaveBeenCalled();
    expect(localStorage.map.get('uno:v1:profile')).toBe('{"name":"Keep"}');
    expect(sessionStorage.map.get('uno:pendingRoom')).toBe('KEEP1');
    expect(caches.keys).not.toHaveBeenCalled();
    expect(serviceWorker.getRegistrations).not.toHaveBeenCalled();
  });

  it('returns false without clearing caches when localStorage throws', () => {
    const localStorage = {
      getItem: vi.fn(() => {
        throw new Error('blocked');
      }),
      setItem: vi.fn(),
      clear: vi.fn()
    };
    const caches = { keys: vi.fn(), delete: vi.fn() };
    const serviceWorker = { getRegistrations: vi.fn() };

    const ran = runOneTimeStorageReset({
      window: { localStorage, caches, navigator: { serviceWorker } }
    });

    expect(ran).toBe(false);
    expect(localStorage.clear).not.toHaveBeenCalled();
    expect(caches.keys).not.toHaveBeenCalled();
    expect(serviceWorker.getRegistrations).not.toHaveBeenCalled();
  });
});
