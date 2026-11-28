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

  it('supports manual reordering, ready gate, and host migration', () => {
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

    const left = rm.leaveRoom('s1');
    expect(left.empty).toBe(false);
    expect(room.hostId).toBe('u3');
    expect(room.seats[0].isHost).toBe(true);
  });

  it('retains lobby and host across disconnect grace and creator rejoin', () => {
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

    const leftEmpty = rm.leaveRoom('s1_new', { keepEmptyLobby: true });
    expect(leftEmpty.empty).toBe(true);
    expect(leftEmpty.retained).toBe(true);
    expect(rm.rooms.has(room.code)).toBe(true);

    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);
    expect(room.hostId).toBe('u2');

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

  it('deletes an empty lobby after 20 seconds unless someone joins in time', () => {
    vi.useFakeTimers();
    const expired = [];
    const rm = createRoomManager({ onRoomExpired: (room) => expired.push(room.code) });
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });

    rm.leaveRoom('s1', { keepEmptyLobby: true });
    expect(rm.rooms.has(room.code)).toBe(true);

    vi.advanceTimersByTime(19_000);
    expect(rm.rooms.has(room.code)).toBe(true);

    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);
    vi.advanceTimersByTime(25_000);
    expect(rm.rooms.has(room.code)).toBe(true);
    expect(expired).toEqual([]);

    rm.leaveRoom('s2', { keepEmptyLobby: true });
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

    // u1's 30s grace fires at +15s after s2 left; room must still delete 20s after s2 left
    vi.advanceTimersByTime(9_999);
    expect(rm.rooms.has(room.code)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(rm.rooms.has(room.code)).toBe(false);
    expect(expired).toEqual([room.code]);
  });

  it('keeps offline host grace running when a guest rescues an empty lobby before 20 seconds', () => {
    vi.useFakeTimers();
    const expiredPlayers = [];
    const rm = createRoomManager();
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 4 });

    rm.disconnectPlayer('s1', (res) => expiredPlayers.push(res.playerId));
    vi.advanceTimersByTime(10_000);
    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);

    vi.advanceTimersByTime(25_000);
    expect(rm.rooms.has(room.code)).toBe(true);

    vi.advanceTimersByTime(90_000);
    expect(expiredPlayers).toEqual(['u1']);
    expect(room.hostId).toBe('u2');
    expect(room.seats.map((s) => s.id)).toEqual(['u2']);

    rm.leaveRoom('s2', { keepEmptyLobby: true });
    vi.advanceTimersByTime(20_000);
    expect(rm.rooms.has(room.code)).toBe(false);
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
});
