import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS, LIMITS, MISTAKE_MODES, SEATING_MODES } from '@uno/shared';
import { createRoomManager } from '../server/src/roomManager.js';
import { createRoomStore } from '../server/src/roomStore.js';
import { createUnoMatch } from '../server/src/unoEngine.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import { createVoiceRoomRegistry } from '../server/src/voice.js';
import { createVoteManager } from '../server/src/voteManager.js';

describe('roomManager', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('updates live settings, clamps roomSize above joined count, and allows seatingMode and voiceCall toggles', () => {
    const rm = createRoomManager();
    const room = rm.createRoom(
      's1',
      { id: 'u1', name: 'Host' },
      { roomSize: 6, seatingMode: SEATING_MODES.MANUAL, voiceCall: false }
    );

    expect(room.code).toHaveLength(5);
    expect(room.settings.roomSize).toBe(6);
    expect(room.settings.seatingMode).toBe(SEATING_MODES.MANUAL);
    expect(room.settings.voiceCall).toBe(false);

    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.joinRoom('s3', { id: 'u3', name: 'Three' }, room.code);

    rm.updateSettings('s1', {
      roomSize: 2,
      seatingMode: SEATING_MODES.RANDOMIZED,
      mistakeMode: MISTAKE_MODES.STRICT,
      startingCards: 9,
      stackDraw: true,
      voiceCall: true
    });

    expect(room.settings.roomSize).toBe(3);
    expect(room.settings.seatingMode).toBe(SEATING_MODES.RANDOMIZED);
    expect(room.settings.mistakeMode).toBe(MISTAKE_MODES.STRICT);
    expect(room.settings.startingCards).toBe(9);
    expect(room.settings.stackDraw).toBe(true);
    expect(room.settings.voiceCall).toBe(true);

    const kicked = rm.kickPlayer('s1', 'u3');
    expect(kicked?.target.id).toBe('u3');
    expect(rm.joinRoom('s3_retry', { id: 'u3', name: 'Three' }, room.code).error).toBe(
      'Kicked from room'
    );
    rm.updateSettings('s1', { roomSize: 2 });
    expect(room.settings.roomSize).toBe(2);
  });

  it('supports manual reordering, ready gate, keeps host on disconnect, and transfers host on explicit leave', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const room = rm.createRoom(
      's1',
      { id: 'u1', name: 'Host' },
      { roomSize: 4, seatingMode: SEATING_MODES.MANUAL }
    );

    expect(rm.startMatch('s1').error).toBe('Need 2+ players');

    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.joinRoom('s3', { id: 'u3', name: 'Three' }, room.code);
    expect(rm.startMatch('s1').error).toBe('Players not ready');

    rm.reorderSeats('s1', { activeId: 'u3', overId: 'u2' });
    expect(room.seats.map((s) => s.id)).toEqual(['u1', 'u3', 'u2']);

    rm.toggleReady('s2');
    rm.toggleReady('s3');
    expect(rm.startMatch('s1').room.status).toBe('playing');

    const disc = rm.disconnectPlayer('s1');
    expect(disc.hostDeferred).toBe(true);
    vi.advanceTimersByTime(120_000);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.hostId).toBe('u1');
    expect(room.seats.find((s) => s.id === 'u3')?.isHost).toBe(false);
    expect(room.seats.find((s) => s.id === 'u2')?.isHost).toBe(false);

    const rejoined = rm.joinRoom('s1_back', { id: 'u1', name: 'Host' }, room.code);
    expect(rejoined.reconnected).toBe(true);
    expect(room.hostId).toBe('u1');

    const left = rm.leaveRoom('s1_back');
    expect(left.empty).toBe(false);
    expect(room.hostId).toBe('u3');
    expect(room.seats.find((s) => s.id === 'u3')?.isHost).toBe(true);
    expect(room.seats.find((s) => s.id === 'u1')).toBeUndefined();
  });

  it('retains lobby and host across disconnect and creator rejoin via hostKey', () => {
    const rm = createRoomManager();
    const room = rm.createRoom(
      's1',
      { id: 'u1', name: 'Host', hostKey: 'hk_secret' },
      { roomSize: 4 }
    );

    const disc = rm.disconnectPlayer('s1');
    expect(disc?.deferred).toBe(true);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.hostId).toBe('u1');

    const rejoined = rm.joinRoom('s1_new', { id: 'u1', name: 'Host' }, room.code);
    expect(rejoined.reconnected).toBe(true);
    expect(room.hostId).toBe('u1');
    expect(room.seats[0].isHost).toBe(true);

    rm.disconnectPlayer('s1_new');
    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);
    expect(room.hostId).toBe('u1');
    expect(room.seats.find((s) => s.id === 'u2')?.isHost).toBe(false);

    const hostBack = rm.joinRoom(
      's1_tab2',
      { id: 'u1_other_tab', name: 'Host', hostKey: 'hk_secret' },
      room.code
    );
    expect(hostBack.error).toBeUndefined();
    expect(room.hostId).toBe('u1_other_tab');
    expect(room.seats.find((s) => s.id === 'u1_other_tab')?.isHost).toBe(true);
    expect(room.seats.find((s) => s.id === 'u2')?.isHost).toBe(false);
  });

  it('allows host to kick in lobby only and blocks unilateral kicks during an active match', () => {
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });
    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.joinRoom('s3', { id: 'u3', name: 'Three' }, room.code);

    expect(rm.kickPlayer('s2', 'u3')).toBeNull();
    const kickedInLobby = rm.kickPlayer('s1', 'u3');
    expect(kickedInLobby?.target.id).toBe('u3');
    expect(room.seats.map((s) => s.id)).toEqual(['u1', 'u2']);

    rm.toggleReady('s2');
    expect(rm.startMatch('s1').room.status).toBe('playing');

    expect(rm.kickPlayer('s1', 'u2')).toBeNull();
    expect(rm.kickPlayer('s2', 'u1')).toBeNull();
  });

  it('keeps an empty lobby alive for 48 hours and grants host to the next joiner', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });

    rm.leaveRoom('s1');
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.seats).toEqual([]);
    expect(room.hostId).toBeNull();
    expect(room.creatorId).toBeNull();
    expect(room.hostKey).toBeNull();

    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(rm.rooms.has(room.code)).toBe(true);

    const joined = rm.joinRoom('s2', { id: 'u2', name: 'NewHost', hostKey: 'hk_2' }, room.code);
    expect(joined.error).toBeUndefined();
    expect(room.hostId).toBe('u2');
    expect(room.seats[0]).toMatchObject({ id: 'u2', isHost: true, ready: true });
    rm.dispose();
  });

  it('resets a ghost lobby to empty after 60s of zero connected players unless someone rejoins', () => {
    vi.useFakeTimers();
    const resets = [];
    const rm = createRoomManager({ onRoomReset: (r) => resets.push(r.code) });
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });

    rm.disconnectPlayer('s1');
    vi.advanceTimersByTime(59_000);
    expect(room.seats).toHaveLength(1);

    rm.joinRoom('s1_back', { id: 'u1', name: 'Host' }, room.code);
    vi.advanceTimersByTime(120_000);
    expect(room.seats).toHaveLength(1);
    expect(resets).toEqual([]);

    rm.disconnectPlayer('s1_back');
    vi.advanceTimersByTime(59_999);
    expect(room.seats).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.seats).toEqual([]);
    expect(room.hostId).toBeNull();
    expect(resets).toEqual([room.code]);
    rm.dispose();
  });

  it('keeps an unfinished match alive for 15m after all players disconnect, rejects outsiders, and allows rejoin', () => {
    vi.useFakeTimers();
    const resets = [];
    const rm = createRoomManager({ onRoomReset: (r) => resets.push(r.code) });
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 2 });
    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.toggleReady('s2');
    rm.startMatch('s1');

    rm.disconnectPlayer('s1');
    rm.disconnectPlayer('s2');

    const outsider = rm.joinRoom('s3', { id: 'u3', name: 'Stranger' }, room.code);
    expect(outsider.error).toBe('Match in progress');

    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(room.status).toBe('playing');

    const rejoin = rm.joinRoom('s2_back', { id: 'u2', name: 'Two' }, room.code);
    expect(rejoin.reconnected).toBe(true);
    expect(room.status).toBe('playing');

    rm.disconnectPlayer('s2_back');
    vi.advanceTimersByTime(15 * 60 * 1000 - 1);
    expect(room.status).toBe('playing');
    vi.advanceTimersByTime(1);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.status).toBe('lobby');
    expect(room.seats).toEqual([]);
    expect(resets).toEqual([room.code]);
    rm.dispose();
  });

  it('keeps lobby and host open indefinitely while guests remain connected after host disconnects', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });

    rm.disconnectPlayer('s1');
    vi.advanceTimersByTime(10_000);
    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);

    vi.advanceTimersByTime(600_000);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.hostId).toBe('u1');
    expect(room.seats.find((s) => s.id === 'u2')?.isHost).toBe(false);

    const hostBack = rm.joinRoom('s1_back', { id: 'u1', name: 'Host' }, room.code);
    expect(rejoinedCheck(hostBack)).toBe(true);
    expect(room.hostId).toBe('u1');
    expect(room.seats.find((s) => s.id === 'u1')?.isHost).toBe(true);
    rm.dispose();

    function rejoinedCheck(res) {
      return Boolean(res?.reconnected);
    }
  });

  it('resets lobby to empty 60s after last connected player leaves while another seat is offline', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });
    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);

    rm.disconnectPlayer('s1');
    vi.advanceTimersByTime(30_000);
    expect(rm.rooms.has(room.code)).toBe(true);

    rm.leaveRoom('s2');
    vi.advanceTimersByTime(59_999);
    expect(room.seats).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.seats).toEqual([]);
    expect(room.hostId).toBeNull();
    rm.dispose();
  });

  it('disposes match, votes, and voice state when an abandoned match resets to empty after 15m', () => {
    vi.useFakeTimers();
    let onConnection = null;
    const io = {
      on(event, fn) {
        if (event === 'connection') onConnection = fn;
      },
      to() {
        return { emit() {} };
      },
      emit() {}
    };
    const rm = createRoomManager();
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState() {},
      onKickPassed() {},
      onPenaltyPassed() {}
    });
    registerSocketHandlers(io, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      return {
        id,
        handshake: { auth: { clientId } },
        join() {},
        leave() {},
        use() {},
        on(ev, fn) {
          handlers.set(ev, fn);
        },
        emit() {},
        disconnect() {},
        trigger(ev, payload) {
          handlers.get(ev)?.(payload);
        }
      };
    };

    const s1 = makeSocket('sock-1', 'c1');
    const s2 = makeSocket('sock-2', 'c2');
    onConnection(s1);
    onConnection(s2);

    s1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 2, voiceCall: true },
      profile: { name: 'One' }
    });
    const [room] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Two' } });
    s2.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);
    s1.trigger(EVENTS.VOICE_JOIN);
    s2.trigger(EVENTS.VOICE_JOIN);
    expect(voiceRegistry.getPeers(room.code)).toEqual(['c1', 'c2']);

    const matchDisposeSpy = vi.spyOn(room.match, 'dispose');
    s1.trigger('disconnect');
    s2.trigger('disconnect');

    vi.advanceTimersByTime(15 * 60 * 1000);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.status).toBe('lobby');
    expect(room.seats).toEqual([]);
    expect(matchDisposeSpy).toHaveBeenCalledTimes(1);
    expect(voiceRegistry.getPeers(room.code)).toEqual([]);
    rm.dispose();
  });

  it('answers ROOM_ACTIVE_CHECK for host and guest in lobby or active match and clears on explicit leave', () => {
    vi.useFakeTimers();
    let onConnection = null;
    const roomEvents = [];
    const io = {
      sockets: { sockets: new Map() },
      on(event, fn) {
        if (event === 'connection') onConnection = fn;
      },
      to(target) {
        return {
          emit(ev, payload) {
            roomEvents.push({ target, ev, payload });
          }
        };
      },
      emit() {}
    };
    const rm = createRoomManager();
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState() {},
      onKickPassed() {},
      onPenaltyPassed() {}
    });
    registerSocketHandlers(io, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const sock = {
        id,
        handshake: { auth: { clientId } },
        join() {},
        leave() {},
        use() {},
        on(ev, fn) {
          handlers.set(ev, fn);
        },
        emit() {},
        disconnect() {},
        trigger(ev, payload, ack) {
          handlers.get(ev)?.(payload, ack);
        }
      };
      io.sockets.sockets.set(id, sock);
      return sock;
    };

    const s1 = makeSocket('sock-h', 'host1');
    const s2 = makeSocket('sock-g', 'guest1');
    onConnection(s1);
    onConnection(s2);

    s1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 4 },
      profile: { name: 'Host', hostKey: 'hk_1' }
    });
    const [roomA] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, { code: roomA.code, profile: { name: 'Guest' } });

    s1.trigger('disconnect');
    s2.trigger('disconnect');
    vi.advanceTimersByTime(10_000);

    const s1Reopen = makeSocket('sock-h2', 'host1');
    const s2Reopen = makeSocket('sock-g2', 'guest1');
    onConnection(s1Reopen);
    onConnection(s2Reopen);

    let hostActive = null;
    let guestActive = null;
    s1Reopen.trigger(EVENTS.ROOM_ACTIVE_CHECK, {}, (r) => {
      hostActive = r;
    });
    s2Reopen.trigger(EVENTS.ROOM_ACTIVE_CHECK, {}, (r) => {
      guestActive = r;
    });
    expect(hostActive).toEqual({ exists: true, code: roomA.code, status: 'lobby' });
    expect(guestActive).toEqual({ exists: true, code: roomA.code, status: 'lobby' });

    s1Reopen.trigger(EVENTS.ROOM_JOIN, { code: roomA.code, profile: { name: 'Host' } });
    s2Reopen.trigger(EVENTS.ROOM_JOIN, { code: roomA.code, profile: { name: 'Guest' } });
    expect(roomA.hostId).toBe('host1');

    s2Reopen.trigger(EVENTS.ROOM_SET_READY);
    s1Reopen.trigger(EVENTS.ROOM_START);

    s2Reopen.trigger('disconnect');
    vi.advanceTimersByTime(120_000);

    const s2GameBack = makeSocket('sock-g3', 'guest1');
    onConnection(s2GameBack);
    let gameActive = null;
    s2GameBack.trigger(EVENTS.ROOM_ACTIVE_CHECK, {}, (r) => {
      gameActive = r;
    });
    expect(gameActive).toEqual({ exists: true, code: roomA.code, status: 'playing' });
    s2GameBack.trigger(EVENTS.ROOM_JOIN, { code: roomA.code, profile: { name: 'Guest' } });
    expect(roomA.seats.find((s) => s.id === 'guest1')?.connected).toBe(true);

    s1Reopen.trigger(EVENTS.ROOM_LEAVE);
    expect(roomA.hostId).toBe('guest1');
    let afterHostExplicitLeave = null;
    s1Reopen.trigger(EVENTS.ROOM_ACTIVE_CHECK, {}, (r) => {
      afterHostExplicitLeave = r;
    });
    expect(afterHostExplicitLeave).toEqual({ exists: false });

    s2GameBack.trigger(EVENTS.ROOM_LEAVE);
    expect(rm.rooms.has(roomA.code)).toBe(true);
    expect(roomA.status).toBe('lobby');
    expect(roomA.seats).toEqual([]);
    expect(roomA.hostId).toBeNull();
    expect(roomEvents.some((e) => e.ev === EVENTS.ROOM_CLOSED)).toBe(false);
    rm.dispose();
  });

  it('keeps original host during active match across extended disconnect without promoting guests', () => {
    vi.useFakeTimers();
    let onConnection = null;
    const roomEvents = [];
    const io = {
      sockets: { sockets: new Map() },
      on(event, fn) {
        if (event === 'connection') onConnection = fn;
      },
      to(target) {
        return {
          emit(ev, payload) {
            roomEvents.push({ target, ev, payload });
          }
        };
      },
      emit() {}
    };
    const rm = createRoomManager();
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState() {},
      onKickPassed() {},
      onPenaltyPassed() {}
    });
    registerSocketHandlers(io, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const sock = {
        id,
        handshake: { auth: { clientId } },
        join() {},
        leave() {},
        use() {},
        on(ev, fn) {
          handlers.set(ev, fn);
        },
        emit() {},
        disconnect() {},
        trigger(ev, payload, ack) {
          handlers.get(ev)?.(payload, ack);
        }
      };
      io.sockets.sockets.set(id, sock);
      return sock;
    };

    const s1 = makeSocket('sock-h', 'host1');
    const s2 = makeSocket('sock-g', 'guest1');
    onConnection(s1);
    onConnection(s2);

    s1.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 4 }, profile: { name: 'Host' } });
    const [room] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Guest' } });
    s2.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);

    const handBefore = [...room.match.getHand('host1')];
    s1.trigger('disconnect');
    vi.advanceTimersByTime(600_000);

    expect(rm.rooms.has(room.code)).toBe(true);
    expect(room.hostId).toBe('host1');
    expect(room.seats.find((s) => s.id === 'guest1')?.isHost).toBe(false);
    expect(roomEvents.some((e) => e.ev === EVENTS.ROOM_CLOSED)).toBe(false);

    const s1Back = makeSocket('sock-h2', 'host1');
    onConnection(s1Back);
    s1Back.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Host' } });
    expect(room.hostId).toBe('host1');
    expect(room.match.getHand('host1')).toEqual(handBefore);
    room.match?.dispose();
  });

  it('keeps joined guest seat and hand intact when socket reconnects under SINGLE_TAB_LOCK', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const joinedSockets = new Set();
    const roomEvents = [];
    const io = {
      sockets: { sockets: new Map() },
      to: (target) => ({
        emit: (ev, payload) => roomEvents.push({ target, ev, payload }),
        volatile: { emit: () => {} }
      })
    };
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState: () => {},
      onKickPassed: () => {},
      onPenaltyPassed: () => {}
    });
    let onConnection;
    const fakeIo = { ...io, on: (ev, cb) => { if (ev === 'connection') onConnection = cb; } };
    registerSocketHandlers(fakeIo, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const s = {
        id,
        handshake: { auth: { clientId } },
        on: (ev, cb) => handlers.set(ev, cb),
        use: vi.fn(),
        emit: vi.fn(),
        join: () => joinedSockets.add(id),
        leave: () => joinedSockets.delete(id),
        disconnect: vi.fn(() => handlers.get('disconnect')?.()),
        trigger: (ev, data) => handlers.get(ev)?.(data)
      };
      io.sockets.sockets.set(id, s);
      return s;
    };

    const s1 = makeSocket('sock-h', 'host1');
    const s2 = makeSocket('sock-g1', 'guest1');
    onConnection(s1);
    onConnection(s2);

    s1.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 4 }, profile: { name: 'Host' } });
    const [room] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Guest' } });
    s2.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);

    const handBefore = [...room.match.getHand('guest1')];

    const s2Reconnect = makeSocket('sock-g2', 'guest1');
    onConnection(s2Reconnect);
    s2Reconnect.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Guest' } });

    expect(room.seats.find((s) => s.id === 'guest1')?.socketId).toBe('sock-g2');
    expect(room.match.getHand('guest1')).toEqual(handBefore);
    room.match?.dispose();
  });

  it('updates lobby player profile via ROOM_UPDATE_PROFILE and locks ready once set', () => {
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });
    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);

    const firstReady = rm.toggleReady('s2');
    expect(firstReady?.seats.find((s) => s.id === 'u2')?.ready).toBe(true);
    const secondReady = rm.toggleReady('s2');
    expect(secondReady).toBeNull();
    expect(room.seats.find((s) => s.id === 'u2')?.ready).toBe(true);

    const updated = rm.updateProfile('s2', {
      name: 'Fox',
      avatarConfig: { body: { s: 1, c: '#226CE0' } }
    });
    const u2 = updated?.seats.find((s) => s.id === 'u2');
    expect(u2?.name).toBe('Fox');
    expect(u2?.avatarConfig.body).toEqual({ s: 1, c: '#226CE0' });

    rm.startMatch('s1');
    expect(rm.updateProfile('s2', { name: 'Wolf' })).toBeNull();
    expect(room.seats.find((s) => s.id === 'u2')?.name).toBe('Fox');
  });

  it('expires rooms strictly after 48h while deferring active matches and hiding them from recent list', () => {
    vi.useFakeTimers();
    const expired = [];
    const rm = createRoomManager({ onRoomExpired: (r) => expired.push(r.code) });
    const idleRoom = rm.createRoom('s1', { id: 'u1', name: 'One' }, { roomSize: 4 });
    rm.leaveRoom('s1');

    const activeRoom = rm.createRoom('s2', { id: 'u2', name: 'Two' }, { roomSize: 2 });
    rm.joinRoom('s3', { id: 'u3', name: 'Three' }, activeRoom.code);
    rm.toggleReady('s3');
    rm.startMatch('s2');

    vi.advanceTimersByTime(LIMITS.ROOM_TTL_MS - 60_000);
    expect(rm.rooms.has(idleRoom.code)).toBe(true);
    expect(rm.rooms.has(activeRoom.code)).toBe(true);
    expect(rm.getRecentRooms(3).map((r) => r.code)).toHaveLength(2);

    vi.advanceTimersByTime(60_000);
    expect(rm.rooms.has(idleRoom.code)).toBe(false);
    expect(expired).toEqual([idleRoom.code]);
    expect(rm.rooms.has(activeRoom.code)).toBe(true);
    expect(rm.getRecentRooms(3)).toEqual([]);

    rm.leaveRoom('s2');
    rm.leaveRoom('s3');
    expect(rm.rooms.has(activeRoom.code)).toBe(false);
    expect(expired).toEqual([idleRoom.code, activeRoom.code]);
    rm.dispose();
  });

  it('resets a finished match to empty after 60s of disconnect and keeps creator prior rooms alive', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const firstRoom = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });
    rm.disconnectPlayer('s1');
    const secondRoom = rm.createRoom('s1_b', { id: 'u1', name: 'Host' }, { roomSize: 4 });
    expect(rm.rooms.has(firstRoom.code)).toBe(true);
    expect(rm.rooms.has(secondRoom.code)).toBe(true);

    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, secondRoom.code);
    rm.toggleReady('s2');
    rm.startMatch('s1_b');
    secondRoom.match = createUnoMatch(secondRoom.seats, secondRoom.settings, {
      startSeatId: 'u1',
      rng: () => 0
    });
    const hand = secondRoom.match.getHand('u1');
    hand.splice(1);
    const top = secondRoom.match.getTopCard();
    hand[0] = { id: 'win-card', color: top.color, value: top.value };
    secondRoom.match.playCards('u1', { cardIds: ['win-card'] });
    expect(secondRoom.match.isOver()).toBe(true);

    rm.disconnectPlayer('s1_b');
    rm.disconnectPlayer('s2');
    vi.advanceTimersByTime(60_000);
    expect(rm.rooms.has(secondRoom.code)).toBe(true);
    expect(secondRoom.status).toBe('lobby');
    expect(secondRoom.seats).toEqual([]);
    expect(secondRoom.match).toBeNull();
    rm.dispose();
  });

  it('sorts recent 3 rooms by lastActiveAt DESC and pushes/broadcasts ROOM_RECENT over sockets', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    let onConnection = null;
    const globalEmits = [];
    const io = {
      sockets: { sockets: new Map() },
      on(ev, cb) {
        if (eventCheck(ev)) onConnection = cb;
      },
      to() {
        return { emit() {}, volatile: { emit() {} } };
      },
      emit(ev, payload) {
        globalEmits.push({ ev, payload });
      }
    };
    function eventCheck(ev) {
      return ev === 'connection';
    }

    const rm = createRoomManager();
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState() {},
      onKickPassed() {},
      onPenaltyPassed() {}
    });
    registerSocketHandlers(io, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const socketEmits = [];
      const sock = {
        id,
        handshake: { auth: { clientId } },
        join() {},
        leave() {},
        on(ev, fn) {
          handlers.set(ev, fn);
        },
        emit(ev, payload) {
          socketEmits.push({ ev, payload });
        },
        disconnect() {},
        trigger(ev, a, b) {
          handlers.get(ev)?.(a, b);
        },
        socketEmits
      };
      io.sockets.sockets.set(id, sock);
      return sock;
    };

    const s1 = makeSocket('s1', 'c1');
    const s2 = makeSocket('s2', 'c2');
    const s3 = makeSocket('s3', 'c3');
    const s4 = makeSocket('s4', 'c4');
    const s5 = makeSocket('s5', 'c5');
    onConnection(s1);
    expect(s1.socketEmits[0]).toEqual({ ev: EVENTS.ROOM_RECENT, payload: { rooms: [] } });

    onConnection(s2);
    onConnection(s3);
    onConnection(s4);
    onConnection(s5);

    s1.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 4 }, profile: { name: 'One' } });
    vi.advanceTimersByTime(100);
    s2.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 5 }, profile: { name: 'Two' } });
    vi.advanceTimersByTime(100);
    s3.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 6 }, profile: { name: 'Three' } });
    vi.advanceTimersByTime(100);
    s4.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 3 }, profile: { name: 'Four' } });

    const [r1, r2, r3, r4] = [...rm.rooms.values()];
    expect(rm.getRecentRooms(3).map((r) => r.code)).toEqual([r4.code, r3.code, r2.code]);

    vi.advanceTimersByTime(100);
    s1.trigger(EVENTS.ROOM_LEAVE);
    expect(rm.getRecentRooms(3)[0]).toMatchObject({
      code: r1.code,
      status: 'empty',
      playerCount: 0,
      roomSize: 4
    });

    vi.advanceTimersByTime(100);
    s5.trigger(EVENTS.ROOM_JOIN, { code: r3.code, profile: { name: 'Five' } });
    s5.trigger(EVENTS.ROOM_SET_READY);
    s3.trigger(EVENTS.ROOM_START);

    let ackPayload = null;
    s4.trigger(EVENTS.ROOM_RECENT, (res) => {
      ackPayload = res;
    });
    expect(ackPayload.rooms.map((r) => [r.code, r.status, r.playerCount])).toEqual([
      [r3.code, 'playing', 2],
      [r1.code, 'empty', 0],
      [r4.code, 'lobby', 1]
    ]);
    expect(globalEmits.some((e) => e.ev === EVENTS.ROOM_RECENT)).toBe(true);
    rm.dispose();
  });

  it('persists, touches, sweeps, and hydrates 48h rooms via roomStore without altering expires_at', async () => {
    const now = Date.now();
    const rows = new Map();
    const fakeDb = {
      isDbEnabled: () => true,
      async query(sql, params = []) {
        if (sql.includes('INSERT INTO rooms')) {
          const [
            uAt,
            cAt,
            eAt,
            code,
            status,
            host,
            players,
            roomSize,
            gameMode,
            mistakeMode,
            startingCards,
            turnTimeout,
            voiceCall,
            seatingMode,
            unoRule,
            allowTwins,
            stackPlus2,
            stackPlus4,
            stackPlus4OnPlus2,
            skipAfterDraw,
            playDrawnCard,
            drawUntilPlayable,
            reverseAsSkip2p,
            restrictWild4,
            showTurnRing,
            hostId,
            playerIds
          ] = params;
          if (!rows.has(code)) {
            rows.set(code, {
              updated_at: uAt,
              created_at: cAt,
              expires_at: eAt,
              code,
              status,
              host,
              players,
              games: 0,
              room_size: roomSize,
              game_mode: gameMode,
              mistake_mode: mistakeMode,
              starting_cards: startingCards,
              turn_timeout: turnTimeout,
              voice_call: voiceCall,
              seating_mode: seatingMode,
              uno_rule: unoRule,
              allow_twins: allowTwins,
              stack_plus2: stackPlus2,
              stack_plus4: stackPlus4,
              stack_plus4_on_plus2: stackPlus4OnPlus2,
              skip_after_draw: skipAfterDraw,
              play_drawn_card: playDrawnCard,
              draw_until_playable: drawUntilPlayable,
              reverse_as_skip_2p: reverseAsSkip2p,
              restrict_wild4: restrictWild4,
              show_turn_ring: showTurnRing,
              host_id: hostId,
              player_ids: playerIds
            });
          }
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('UPDATE rooms')) {
          const [
            code,
            status,
            activeIso,
            incGames,
            host,
            hasRoom,
            players,
            hostId,
            playerIds,
            roomSize,
            gameMode,
            mistakeMode,
            startingCards,
            turnTimeout,
            voiceCall,
            seatingMode
          ] = params;
          const row = rows.get(code);
          if (!row) return { rows: [], rowCount: 0 };
          row.status = status;
          row.updated_at = activeIso || new Date().toISOString();
          row.games += incGames;
          if (host) row.host = host;
          if (hostId) row.host_id = hostId;
          if (hasRoom) {
            row.players = players;
            row.player_ids = playerIds;
          }
          if (roomSize !== null && roomSize !== undefined) row.room_size = roomSize;
          if (gameMode) row.game_mode = gameMode;
          if (mistakeMode) row.mistake_mode = mistakeMode;
          if (startingCards !== null && startingCards !== undefined) row.starting_cards = startingCards;
          if (turnTimeout !== null && turnTimeout !== undefined) row.turn_timeout = turnTimeout;
          if (voiceCall !== null && voiceCall !== undefined) row.voice_call = voiceCall;
          if (seatingMode) row.seating_mode = seatingMode;
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('DELETE FROM rooms WHERE code')) {
          const [code] = params;
          const deleted = rows.delete(code) ? 1 : 0;
          return { rows: [], rowCount: deleted };
        }
        if (sql.includes('DELETE FROM rooms')) {
          let deleted = 0;
          for (const [code, row] of rows) {
            if (Date.parse(row.expires_at) <= Date.now()) {
              rows.delete(code);
              deleted += 1;
            }
          }
          return { rows: [], rowCount: deleted };
        }
        if (sql.includes('FROM rooms')) {
          const active = [...rows.values()]
            .filter((r) => Date.parse(r.expires_at) > Date.now())
            .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
          return { rows: active, rowCount: active.length };
        }
        return { rows: [], rowCount: 0 };
      }
    };

    const store = createRoomStore({ db: fakeDb });
    const rm1 = createRoomManager();
    const created = rm1.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 6 });
    await store.saveRoom(created);
    const originalExpires = rows.get(created.code).expires_at;

    await store.touchRoom(created.code, 'empty', {
      lastActiveAt: now + 5000,
      settings: { ...created.settings, roomSize: 8 }
    });
    expect(rows.get(created.code).expires_at).toBe(originalExpires);
    expect(rows.get(created.code).status).toBe('empty');
    expect(rows.get(created.code).room_size).toBe(8);

    rows.set('EXP01', {
      code: 'EXP01',
      room_size: 4,
      updated_at: new Date(now - 5000).toISOString(),
      expires_at: new Date(now - 1000).toISOString()
    });

    const rm2 = createRoomManager();
    const count = await store.hydrateActiveRooms(rm2);
    expect(count).toBe(1);
    expect(rows.has('EXP01')).toBe(false);
    expect(rm2.rooms.has(created.code)).toBe(true);
    expect(rm2.rooms.get(created.code).seats).toEqual([]);
    expect(rm2.getRecentRooms(3)[0]).toMatchObject({
      code: created.code,
      status: 'empty',
      playerCount: 0,
      roomSize: 8
    });

    await store.deleteRoom(created.code);
    expect(rows.has(created.code)).toBe(false);

    const hangingDb = {
      isDbEnabled: () => true,
      query: () => new Promise(() => {})
    };
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const timedOutCount = await createRoomStore({ db: hangingDb }).hydrateActiveRooms(rm2, {
      timeoutMs: 10
    });
    expect(timedOutCount).toBe(0);
    stderrSpy.mockRestore();

    rm1.dispose();
    rm2.dispose();
  });

  it('acknowledges ROOM_JOIN attempts without emitting ROOM_ERROR when ack is provided', () => {
    let onConnection = null;
    const io = {
      sockets: { sockets: new Map() },
      on(ev, cb) {
        if (ev === 'connection') onConnection = cb;
      },
      to() {
        return { emit() {}, volatile: { emit() {} } };
      },
      emit() {}
    };
    const rm = createRoomManager();
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState() {},
      onKickPassed() {},
      onPenaltyPassed() {}
    });
    registerSocketHandlers(io, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const socketEmits = [];
      const sock = {
        id,
        handshake: { auth: { clientId } },
        join() {},
        leave() {},
        on(ev, fn) {
          handlers.set(ev, fn);
        },
        emit(ev, payload) {
          socketEmits.push({ ev, payload });
        },
        disconnect() {},
        trigger(ev, a, b) {
          handlers.get(ev)?.(a, b);
        },
        socketEmits
      };
      io.sockets.sockets.set(id, sock);
      return sock;
    };

    const s1 = makeSocket('s1', 'c1');
    const s2 = makeSocket('s2', 'c2');
    const s3 = makeSocket('s3', 'c3');
    onConnection(s1);
    onConnection(s2);
    onConnection(s3);

    s1.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 2 }, profile: { name: 'One' } });
    const [room] = rm.rooms.values();
    let ackJoin = null;
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Two' } }, (res) => {
      ackJoin = res;
    });
    expect(ackJoin).toEqual({ ok: true, code: room.code, status: 'lobby' });

    s2.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);

    let ackOutsider = null;
    s3.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Outsider' } }, (res) => {
      ackOutsider = res;
    });
    expect(ackOutsider).toEqual({ ok: false, error: 'Match in progress' });
    expect(s3.socketEmits.some((e) => e.ev === EVENTS.ROOM_ERROR)).toBe(false);

    s2.trigger('disconnect');
    const s2Back = makeSocket('s2b', 'c2');
    onConnection(s2Back);
    let ackRejoin = null;
    s2Back.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Two' } }, (res) => {
      ackRejoin = res;
    });
    expect(ackRejoin).toEqual({ ok: true, code: room.code, status: 'playing' });
    rm.dispose();
  });

  it('allows host to toggle voiceCall off and on repeatedly in the lobby', () => {
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { voiceCall: true });
    expect(room.settings.voiceCall).toBe(true);

    rm.updateSettings('s1', { voiceCall: false });
    expect(room.settings.voiceCall).toBe(false);

    rm.updateSettings('s1', { voiceCall: true });
    expect(room.settings.voiceCall).toBe(true);

    rm.updateSettings('s1', { voiceCall: false });
    expect(room.settings.voiceCall).toBe(false);
    rm.dispose();
  });

  it('clears and restores voice peers when host toggles voiceCall in lobby via sockets', () => {
    const rm = createRoomManager();
    let onConnection = null;
    const roomEmits = [];
    const io = {
      sockets: { sockets: new Map() },
      on(ev, fn) {
        if (ev === 'connection') onConnection = fn;
      },
      to(code) {
        return {
          emit(ev, payload) {
            roomEmits.push({ code, ev, payload });
          }
        };
      }
    };
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState() {},
      onKickPassed() {},
      onPenaltyPassed() {}
    });
    registerSocketHandlers(io, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const sock = {
        id,
        handshake: { auth: { clientId } },
        join() {},
        leave() {},
        on(ev, fn) {
          handlers.set(ev, fn);
        },
        emit() {},
        disconnect() {},
        trigger(ev, a, b) {
          handlers.get(ev)?.(a, b);
        }
      };
      io.sockets.sockets.set(id, sock);
      return sock;
    };

    const s1 = makeSocket('s1', 'c1');
    const s2 = makeSocket('s2', 'c2');
    onConnection(s1);
    onConnection(s2);

    s1.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 4, voiceCall: false }, profile: { name: 'Host' } });
    const [room] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Guest' } });

    s1.trigger(EVENTS.VOICE_JOIN);
    expect(voiceRegistry.getPeers(room.code)).toEqual([]);

    s1.trigger(EVENTS.ROOM_UPDATE_SETTINGS, { voiceCall: true });
    expect(room.settings.voiceCall).toBe(true);
    s1.trigger(EVENTS.VOICE_JOIN);
    s2.trigger(EVENTS.VOICE_JOIN);
    expect(voiceRegistry.getPeers(room.code)).toEqual(['c1', 'c2']);

    s1.trigger(EVENTS.ROOM_UPDATE_SETTINGS, { voiceCall: false });
    expect(room.settings.voiceCall).toBe(false);
    expect(voiceRegistry.getPeers(room.code)).toEqual([]);
    expect(roomEmits.some((e) => e.ev === EVENTS.VOICE_PEERS && e.payload.peers.length === 0)).toBe(true);

    s1.trigger(EVENTS.ROOM_UPDATE_SETTINGS, { voiceCall: true });
    expect(room.settings.voiceCall).toBe(true);
    s1.trigger(EVENTS.VOICE_JOIN);
    expect(voiceRegistry.getPeers(room.code)).toEqual(['c1']);
    rm.dispose();
  });

  it('returns finished match to lobby on host returnToLobby and resets non-host ready flags', () => {
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });
    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.toggleReady('s2');
    rm.startMatch('s1');
    room.match = {
      over: false,
      isOver() {
        return this.over;
      },
      dispose: vi.fn()
    };

    expect(rm.returnToLobby('s2').error).toBe('Host only');

    // host can also reset an in-progress match back to lobby
    const midRes = rm.returnToLobby('s1');
    expect(midRes.error).toBeUndefined();
    expect(midRes.wasOver).toBe(false);
    expect(room.status).toBe('lobby');
    expect(rm.returnToLobby('s1').error).toBe('Not in match');
    rm.toggleReady('s2');
    rm.startMatch('s1');
    room.match = {
      over: true,
      isOver() {
        return this.over;
      },
      dispose: vi.fn()
    };

    const prevMatch = room.match;
    const res = rm.returnToLobby('s1');
    expect(res.error).toBeUndefined();
    expect(prevMatch.dispose).toHaveBeenCalledTimes(1);
    expect(room.status).toBe('lobby');
    expect(room.match).toBeNull();
    expect(room.seats.find((s) => s.id === 'u1')?.ready).toBe(true);
    expect(room.seats.find((s) => s.id === 'u2')?.ready).toBe(false);
    expect(rm.startMatch('s1').error).toBe('Players not ready');

    rm.updateSettings('s1', { startingCards: 10 });
    expect(room.settings.startingCards).toBe(10);
    rm.toggleReady('s2');
    expect(rm.startMatch('s1').room.status).toBe('playing');
    rm.dispose();
  });

  it('inspects target rooms in ROOM_ACTIVE_CHECK, preserves current room on failed ROOM_JOIN, and transfers host on switch or code leave', () => {
    const rm = createRoomManager();
    const vm = createVoteManager({
      emitRoomState: () => {},
      onKickPassed: () => {},
      onPenaltyVotePassed: () => {}
    });
    const voiceRegistry = createVoiceRoomRegistry();

    let onConnection = null;
    const io = {
      sockets: { sockets: new Map() },
      to: () => ({ emit: () => {}, volatile: { emit: () => {} } }),
      emit: () => {},
      on: (ev, cb) => {
        if (ev === 'connection') onConnection = cb;
      }
    };

    registerSocketHandlers(io, rm, vm, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const joined = new Set();
      const sock = {
        id,
        handshake: { auth: { clientId }, headers: {}, address: '127.0.0.1' },
        rooms: joined,
        on: (ev, cb) => handlers.set(ev, cb),
        emit: () => {},
        join: (code) => joined.add(code),
        leave: (code) => joined.delete(code),
        disconnect: () => {},
        trigger: (ev, a, b) => handlers.get(ev)?.(a, b)
      };
      io.sockets.sockets.set(id, sock);
      return sock;
    };

    const s1 = makeSocket('s1', 'c1');
    const s2 = makeSocket('s2', 'c2');
    const s3 = makeSocket('s3', 'c3');
    onConnection(s1);
    onConnection(s2);
    onConnection(s3);

    s1.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 4 }, profile: { name: 'HostA' } });
    const roomA = [...rm.rooms.values()][0];
    s2.trigger(EVENTS.ROOM_JOIN, { code: roomA.code, profile: { name: 'GuestB' } });

    s3.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 2 }, profile: { name: 'HostC' } });
    const roomB = [...rm.rooms.values()].find((r) => r.code !== roomA.code);

    const s4 = makeSocket('s4', 'c4');
    onConnection(s4);
    s4.trigger(EVENTS.ROOM_JOIN, { code: roomB.code, profile: { name: 'GuestD' } });

    let checkRes = null;
    s1.trigger(
      EVENTS.ROOM_ACTIVE_CHECK,
      { code: roomA.code, targetCode: roomB.code },
      (res) => (checkRes = res)
    );
    expect(checkRes).toEqual({
      exists: true,
      code: roomA.code,
      status: 'lobby',
      isHost: true,
      target: { code: roomB.code, exists: true, status: 'lobby', joinable: false, error: 'Room full' }
    });

    let joinFail = null;
    s1.trigger(EVENTS.ROOM_JOIN, { code: roomB.code, profile: { name: 'HostA' } }, (res) => {
      joinFail = res;
    });
    expect(joinFail).toEqual({ ok: false, error: 'Room full' });
    expect(rm.getRoomBySocket('s1')?.room.code).toBe(roomA.code);
    expect(roomA.hostId).toBe('c1');

    const s5 = makeSocket('s5', 'c5');
    onConnection(s5);
    s5.trigger(EVENTS.ROOM_CREATE, { settings: { roomSize: 4 }, profile: { name: 'HostE' } });
    const roomC = [...rm.rooms.values()].find((r) => r.code !== roomA.code && r.code !== roomB.code);

    let checkOk = null;
    s1.trigger(
      EVENTS.ROOM_ACTIVE_CHECK,
      { code: roomA.code, targetCode: roomC.code },
      (res) => (checkOk = res)
    );
    expect(checkOk).toEqual({
      exists: true,
      code: roomA.code,
      status: 'lobby',
      isHost: true,
      target: { code: roomC.code, exists: true, status: 'lobby', joinable: true, error: null }
    });

    let joinOk = null;
    s1.trigger(EVENTS.ROOM_JOIN, { code: roomC.code, profile: { name: 'HostA' } }, (res) => {
      joinOk = res;
    });
    expect(joinOk).toEqual({ ok: true, code: roomC.code, status: 'lobby' });
    expect(rm.getRoomBySocket('s1')?.room.code).toBe(roomC.code);
    expect(s1.rooms.has(roomA.code)).toBe(false);
    expect(s1.rooms.has(roomC.code)).toBe(true);
    expect(roomA.seats.some((s) => s.id === 'c1')).toBe(false);
    expect(roomA.hostId).toBe('c2');

    // disconnected player can leave their previous room cleanly by code from a fresh socket
    s2.trigger('disconnect');
    expect(roomA.seats.some((s) => s.id === 'c2' && s.connected === false)).toBe(true);
    const s2Fresh = makeSocket('s2_fresh', 'c2');
    onConnection(s2Fresh);
    s2Fresh.trigger(EVENTS.ROOM_LEAVE, { code: roomA.code });
    expect(roomA.seats).toEqual([]);
    rm.dispose();
  });
});
