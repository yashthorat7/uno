import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS, MISTAKE_MODES, SEATING_MODES } from '@uno/shared';
import { createRoomManager } from '../server/src/roomManager.js';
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

  it('deletes an empty lobby after 20 seconds unless someone rejoins in time', () => {
    vi.useFakeTimers();
    const expired = [];
    const rm = createRoomManager({ onRoomExpired: (room) => expired.push(room.code) });
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });

    rm.leaveRoom('s1', { keepEmptyLobby: true });
    expect(rm.rooms.has(room.code)).toBe(true);

    vi.advanceTimersByTime(19_000);
    expect(rm.rooms.has(room.code)).toBe(true);

    rm.joinRoom('s1_back', { id: 'u1', name: 'Host' }, room.code);
    vi.advanceTimersByTime(65_000);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(expired).toEqual([]);

    rm.leaveRoom('s1_back', { keepEmptyLobby: true });
    vi.advanceTimersByTime(19_999);
    expect(rm.rooms.has(room.code)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(rm.rooms.has(room.code)).toBe(false);
    expect(expired).toEqual([room.code]);
  });

  it('deletes a room 20 seconds after all players disconnect and ignores failed joins', () => {
    vi.useFakeTimers();
    const expired = [];
    const rm = createRoomManager({ onRoomExpired: (room) => expired.push(room.code) });
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 2 });
    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.toggleReady('s2');
    rm.startMatch('s1');

    rm.disconnectPlayer('s1');
    vi.advanceTimersByTime(15_000);
    expect(rm.rooms.has(room.code)).toBe(true);

    rm.disconnectPlayer('s2');
    vi.advanceTimersByTime(10_000);
    expect(rm.rooms.has(room.code)).toBe(true);

    const outsider = rm.joinRoom('s3', { id: 'u3', name: 'Stranger' }, room.code);
    expect(outsider.error).toBe('Match in progress');

    vi.advanceTimersByTime(9_999);
    expect(rm.rooms.has(room.code)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(rm.rooms.has(room.code)).toBe(false);
    expect(expired).toEqual([room.code]);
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
    expect(hostBack.reconnected).toBe(true);
    expect(room.hostId).toBe('u1');
    expect(room.seats.find((s) => s.id === 'u1')?.isHost).toBe(true);
  });

  it('deletes lobby 20 seconds after last connected player leaves while another seat is offline', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });
    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);

    rm.disconnectPlayer('s1');
    vi.advanceTimersByTime(30_000);
    expect(rm.rooms.has(room.code)).toBe(true);

    rm.leaveRoom('s2', { keepEmptyLobby: true });
    vi.advanceTimersByTime(19_999);
    expect(rm.rooms.has(room.code)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(rm.rooms.has(room.code)).toBe(false);
  });

  it('disposes match, votes, and voice state when an empty room expires via socket handlers', () => {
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
        handshake: { auth: { clientId, token: 'test' } },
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

    vi.advanceTimersByTime(20_000);
    expect(rm.rooms.has(room.code)).toBe(false);
    expect(matchDisposeSpy).toHaveBeenCalledTimes(1);
    expect(voiceRegistry.getPeers(room.code)).toEqual([]);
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
        handshake: { auth: { clientId, token: 'test' } },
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
    expect(rm.rooms.has(roomA.code)).toBe(false);
    expect(roomEvents.some((e) => e.ev === EVENTS.ROOM_CLOSED)).toBe(false);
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
        handshake: { auth: { clientId, token: 'test' } },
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
});
