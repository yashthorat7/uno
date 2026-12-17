import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS } from '@uno/shared';

function setupSplitStorages(initialLocal = {}, initialSession = {}) {
  const localMap = new Map(Object.entries(initialLocal));
  const sessionMap = new Map(Object.entries(initialSession));

  const makeApi = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  });

  vi.stubGlobal('window', {
    localStorage: makeApi(localMap),
    sessionStorage: makeApi(sessionMap),
    location: { pathname: '/', search: '' },
    history: { pushState() {}, replaceState() {} }
  });

  return { localMap, sessionMap };
}

describe('client identity and active room check', () => {
  afterEach(() => {
    vi.doUnmock('@/net/socket.js');
    vi.doUnmock('@uno/shared');
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('persists clientId across tab closes in localStorage when SINGLE_TAB_LOCK is true', async () => {
    const { localMap, sessionMap } = setupSplitStorages();

    const mod1 = await import('../client/src/utils/storage.js');
    const id1 = mod1.getClientId();
    expect(id1).toMatch(/^u_/);
    expect(localMap.has('uno:v1:clientId')).toBe(true);

    // closing a tab wipes sessionStorage but preserves localStorage
    sessionMap.clear();
    vi.resetModules();

    const mod2 = await import('../client/src/utils/storage.js');
    expect(mod2.getClientId()).toBe(id1);
  });

  it('migrates legacy sessionStorage uno:tabId into localStorage once', async () => {
    const { localMap } = setupSplitStorages({}, { 'uno:tabId': 'u_legacy_123' });
    const { getClientId } = await import('../client/src/utils/storage.js');

    expect(getClientId()).toBe('u_legacy_123');
    expect(localMap.get('uno:v1:clientId')).toBe(JSON.stringify('u_legacy_123'));
  });

  it('clears lastRoom on explicit leaveRoom for host and resolves checkActiveRoom via socket', async () => {
    const { localMap } = setupSplitStorages({
      'uno:v1:profile': JSON.stringify({
        isFirstUser: false,
        name: 'Host',
        avatarVersion: 2
      }),
      'uno:v1:lastRoom': JSON.stringify({ code: 'ABCDE', hostKey: 'hk_1', isHost: true })
    });

    const emitted = [];
    const fakeSocket = {
      connected: true,
      active: true,
      emit: vi.fn((ev, payload, ack) => {
        emitted.push({ ev, payload });
        if (ev === EVENTS.ROOM_ACTIVE_CHECK) {
          ack?.({ exists: true, code: 'ABCDE', status: 'playing' });
        }
      }),
      once: vi.fn(),
      off: vi.fn()
    };

    vi.doMock('@/net/socket.js', () => ({
      connectSocket: () => fakeSocket,
      emitSocket: (ev, payload) => {
        emitted.push({ ev, payload });
        return true;
      },
      getSocket: () => fakeSocket
    }));

    const { useRoomStore } = await import('../client/src/store/useRoomStore.js');
    const active = await useRoomStore.getState().checkActiveRoom();
    expect(active).toEqual({ exists: true, code: 'ABCDE', status: 'playing' });
    expect(emitted[0]).toEqual({
      ev: EVENTS.ROOM_ACTIVE_CHECK,
      payload: { code: 'ABCDE', hostKey: 'hk_1' }
    });

    useRoomStore.getState().setRoomState({
      code: 'ABCDE',
      hostId: useRoomStore.getState().myId,
      status: 'playing',
      settings: { roomSize: 4 },
      seats: [{ id: useRoomStore.getState().myId, slot: 0, isHost: true }]
    });
    expect(localMap.has('uno:v1:lastRoom')).toBe(true);

    useRoomStore.getState().leaveRoom();
    expect(emitted.some((e) => e.ev === EVENTS.ROOM_LEAVE)).toBe(true);
    expect(localMap.has('uno:v1:lastRoom')).toBe(false);
    expect(useRoomStore.getState().currentRoom).toBeNull();
  });

  it('prefetches recentRooms, avoids stale overwrites, and supports silent joinRecentRoom acks with hostKey', async () => {
    const { localMap } = setupSplitStorages({
      'uno:v1:profile': JSON.stringify({
        isFirstUser: false,
        name: 'Fox',
        nameVersion: 2,
        avatarVersion: 2
      })
    });

    const emitted = [];
    const fakeSocket = {
      connected: true,
      active: true,
      emit: vi.fn((ev, payload, ack) => {
        emitted.push({ ev, payload });
        if (ev === EVENTS.ROOM_JOIN && payload?.code === 'PLAY1') {
          ack?.({ ok: false, error: 'Match in progress' });
          return;
        }
        if (ev === EVENTS.ROOM_JOIN && payload?.code === 'EMPT1') {
          ack?.({ ok: true, code: 'EMPT1', status: 'lobby' });
        }
      }),
      once: vi.fn(),
      off: vi.fn()
    };

    vi.doMock('@/net/socket.js', () => ({
      connectSocket: () => fakeSocket,
      emitSocket: (ev, payload) => {
        emitted.push({ ev, payload });
        return true;
      },
      getSocket: () => fakeSocket
    }));

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          rooms: [
            { code: 'EMPT1', status: 'empty', playerCount: 0, roomSize: 4 },
            { code: 'LOBB1', status: 'lobby', playerCount: 2, roomSize: 4 },
            { code: 'PLAY1', status: 'playing', playerCount: 3, roomSize: 4 },
            { code: 'XTRA4', status: 'lobby', playerCount: 1, roomSize: 4 }
          ]
        })
      }))
    );

    const { useRoomStore } = await import('../client/src/store/useRoomStore.js');
    const fetched = await useRoomStore.getState().fetchRecentRooms();
    expect(fetched.map((r) => r.code)).toEqual(['EMPT1', 'LOBB1', 'PLAY1']);
    expect(useRoomStore.getState().recentRooms.map((r) => r.code)).toEqual([
      'EMPT1',
      'LOBB1',
      'PLAY1'
    ]);

    const rejected = await useRoomStore.getState().joinRecentRoom('PLAY1', { name: 'Fox' });
    expect(rejected).toEqual({ ok: false, error: 'Match in progress' });
    expect(useRoomStore.getState().roomError).toBeNull();

    const accepted = await useRoomStore.getState().joinRecentRoom('EMPT1', { name: 'Fox' });
    expect(accepted).toEqual({ ok: true, code: 'EMPT1', status: 'lobby' });
    const joinCall = emitted.find((e) => e.ev === EVENTS.ROOM_JOIN && e.payload?.code === 'EMPT1');
    expect(joinCall?.payload?.profile?.hostKey).toMatch(/^hk_/);
    expect(joinCall?.payload?.profile?.nameVersion).toBe(2);

    useRoomStore.getState().setRoomState({
      code: 'EMPT1',
      hostId: useRoomStore.getState().myId,
      status: 'lobby',
      settings: { roomSize: 4 },
      seats: [{ id: useRoomStore.getState().myId, slot: 0, isHost: true }]
    });
    const savedLast = JSON.parse(localMap.get('uno:v1:lastRoom'));
    expect(savedLast).toEqual({
      code: 'EMPT1',
      hostKey: joinCall.payload.profile.hostKey,
      isHost: true
    });
  });

  it('passes targetCode in checkActiveRoom and supports leaveRoom by code when disconnected', async () => {
    const { localMap } = setupSplitStorages({
      'uno:v1:profile': JSON.stringify({
        isFirstUser: false,
        name: 'Fox',
        avatarVersion: 2
      }),
      'uno:v1:lastRoom': JSON.stringify({ code: 'OLD11', hostKey: 'hk_old', isHost: true })
    });

    const emitted = [];
    const fakeSocket = {
      connected: true,
      active: true,
      emit: vi.fn((ev, payload, ack) => {
        emitted.push({ ev, payload });
        if (ev === EVENTS.ROOM_ACTIVE_CHECK) {
          ack?.({
            exists: true,
            code: 'OLD11',
            status: 'playing',
            isHost: true,
            target: { code: 'NEW22', exists: true, status: 'lobby', joinable: true, error: null }
          });
        }
      }),
      once: vi.fn(),
      off: vi.fn()
    };

    vi.doMock('@/net/socket.js', () => ({
      connectSocket: () => fakeSocket,
      emitSocket: (ev, payload) => {
        emitted.push({ ev, payload });
        return true;
      },
      getSocket: () => fakeSocket
    }));

    const { useRoomStore } = await import('../client/src/store/useRoomStore.js');
    const active = await useRoomStore.getState().checkActiveRoom('new22');
    expect(active).toEqual({
      exists: true,
      code: 'OLD11',
      status: 'playing',
      isHost: true,
      target: { code: 'NEW22', exists: true, status: 'lobby', joinable: true, error: null }
    });
    expect(emitted[0]).toEqual({
      ev: EVENTS.ROOM_ACTIVE_CHECK,
      payload: { code: 'OLD11', hostKey: 'hk_old', targetCode: 'NEW22' }
    });

    useRoomStore.getState().leaveRoom({ code: 'OLD11' });
    expect(emitted.some((e) => e.ev === EVENTS.ROOM_LEAVE && e.payload?.code === 'OLD11')).toBe(
      true
    );
    expect(localMap.has('uno:v1:lastRoom')).toBe(false);
  });
});
