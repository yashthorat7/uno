import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AVATAR_CATEGORIES,
  AVATAR_VERSION,
  MISTAKE_MODES,
  sanitizeAvatarConfig
} from '@uno/shared';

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
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36'
    });
    const raw = setupStorageGlobals();
    const { useProfileStore } = await import('../client/src/store/useProfileStore.js');

    expect(useProfileStore.getState().settings.gyro).toBe(false);

    useProfileStore.getState().updateSettings({ graphics: 'high', sfx: false, gyro: true });
    useProfileStore.getState().updateRoomPrefs({
      roomSize: 6,
      startingCards: 9,
      turnTimeout: 30,
      mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
      showTurnRing: false,
      skipAfterDrawPenalty: false,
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
      gameMode: 'custom',
      showTurnRing: false,
      skipAfterDrawPenalty: false,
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

  it('randomizes legacy or older avatarVersion profiles once and preserves current-version avatars', async () => {
    const legacyAvatar = sanitizeAvatarConfig({ head: { s: 1, c: '#1B1D26' }, top: { s: 1, c: '#EF4444' } });
    const raw = setupStorageGlobals({
      'uno:v1:profile': JSON.stringify({
        isFirstUser: false,
        name: 'Panda',
        avatarVersion: AVATAR_VERSION - 1,
        avatarConfig: { ...legacyAvatar, face: { s: 10, c: '#226CE0' } },
        settings: { gyro: false, sfx: true, graphics: 'high' }
      })
    });

    expect(AVATAR_VERSION).toBe(3);

    const { useProfileStore } = await import('../client/src/store/useProfileStore.js');
    const upgraded = useProfileStore.getState();

    expect(upgraded.name).toBe('Panda');
    expect(upgraded.avatarVersion).toBe(AVATAR_VERSION);
    expect([10, 12, 20, 21]).not.toContain(upgraded.avatarConfig.face.s);
    for (const cat of AVATAR_CATEGORIES) {
      expect(upgraded.avatarConfig[cat.id]).toBeDefined();
      expect(typeof upgraded.avatarConfig[cat.id].s).toBe('number');
      expect(typeof upgraded.avatarConfig[cat.id].c).toBe('string');
    }
    expect(JSON.parse(raw.get('uno:v1:profile')).avatarVersion).toBe(AVATAR_VERSION);

    const customAvatar = sanitizeAvatarConfig({ head: { s: 2, c: '#1B1D26' }, top: { s: 3, c: '#3B82F6' } });
    useProfileStore.getState().updateAvatar(customAvatar);
    const savedAvatar = useProfileStore.getState().avatarConfig;

    vi.resetModules();
    const { useProfileStore: reloaded } = await import('../client/src/store/useProfileStore.js');
    expect(reloaded.getState().avatarVersion).toBe(AVATAR_VERSION);
    expect(reloaded.getState().avatarConfig).toEqual(savedAvatar);
  });

  it('tracks monotonic nameVersion across name changes and forwards it in room actions', async () => {
    const fetchCalls = [];
    vi.stubGlobal('fetch', vi.fn((url, init) => {
      fetchCalls.push({ url, body: JSON.parse(init.body) });
      return Promise.resolve({ ok: true, status: 204 });
    }));
    const raw = setupStorageGlobals();
    const { useProfileStore } = await import('../client/src/store/useProfileStore.js');

    const initialName = useProfileStore.getState().name;
    expect(useProfileStore.getState().nameVersion).toBe(1);

    useProfileStore.getState().setName(`  ${initialName}  `);
    expect(useProfileStore.getState().nameVersion).toBe(1);
    expect(fetchCalls).toHaveLength(0);

    useProfileStore.getState().setName('  Tiger  ');
    expect(useProfileStore.getState().name).toBe('Tiger');
    expect(useProfileStore.getState().nameVersion).toBe(2);

    useProfileStore.getState().setName('Falcon');
    expect(useProfileStore.getState().name).toBe('Falcon');
    expect(useProfileStore.getState().nameVersion).toBe(3);

    expect(fetchCalls.map((c) => [c.body.type, c.body.name, c.body.nameVersion])).toEqual([
      ['name_change', 'Tiger', 2],
      ['name_change', 'Falcon', 3]
    ]);

    vi.resetModules();
    const { useProfileStore: reloaded } = await import('../client/src/store/useProfileStore.js');
    expect(reloaded.getState().name).toBe('Falcon');
    expect(reloaded.getState().nameVersion).toBe(3);
    expect(JSON.parse(raw.get('uno:v1:profile')).nameVersion).toBe(3);
  });
});
