import { afterEach, describe, expect, it, vi } from 'vitest';
import { MISTAKE_MODES } from '@uno/shared';

function setupStorageGlobals(initial = {}) {
  const store = new Map(Object.entries(initial));
  const memStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };

  vi.stubGlobal('window', {
    localStorage: memStorage,
    sessionStorage: memStorage
  });

  return store;
}

describe('profile & settings persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('persists graphics, sfx, gyro, and roomPrefs across store reloads', async () => {
    const raw = setupStorageGlobals();
    const { useProfileStore } = await import('../client/src/store/useProfileStore.js');

    useProfileStore.getState().updateSettings({ graphics: 'high', sfx: false, gyro: true });
    useProfileStore.getState().updateRoomPrefs({
      roomSize: 6,
      startingCards: 9,
      turnTimeout: 30,
      mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
      voiceCall: true
    });

    vi.resetModules();
    const { useProfileStore: reloaded } = await import('../client/src/store/useProfileStore.js');
    const state = reloaded.getState();

    expect(raw.has('uno:v1:profile')).toBe(true);
    expect(state.settings).toEqual({ graphics: 'high', sfx: false, gyro: true });
    expect(state.roomPrefs).toMatchObject({
      roomSize: 6,
      startingCards: 9,
      turnTimeout: 30,
      mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
      voiceCall: true
    });
  });

  it('persists host live lobby setting updates to roomPrefs', async () => {
    setupStorageGlobals();
    const { useProfileStore } = await import('../client/src/store/useProfileStore.js');
    const { useRoomStore } = await import('../client/src/store/useRoomStore.js');

    useRoomStore.setState({
      myId: 'p1',
      seats: [{ id: 'p1', slot: 0 }],
      currentRoom: {
        code: 'ABCDE',
        hostId: 'p1',
        settings: { roomSize: 4, startingCards: 7, turnTimeout: 0, voiceCall: false }
      }
    });

    useRoomStore.getState().updateLiveSettings({ startingCards: 10, turnTimeout: 30, voiceCall: true });

    expect(useProfileStore.getState().roomPrefs).toMatchObject({
      startingCards: 10,
      turnTimeout: 30,
      voiceCall: true
    });
  });
});
