import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS, SEATING_MODES } from '@uno/shared';
import { attachBotRunner } from '../server/src/botRunner.js';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import { createUnoMatch } from '../server/src/unoEngine.js';
import { createVoiceRoomRegistry } from '../server/src/voice.js';
import { createVoteManager } from '../server/src/voteManager.js';

describe('mixed lobby bots, always-on host drag, and voice/vote isolation', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('adds/removes bots as host, allows reorder without manual mode, ignores bots in hasConnectedPlayers, and replaces a bot on human join', () => {
    const rm = createRoomManager();
    const room = rm.createRoom(
      'sock_h',
      { id: 'h1', name: 'Host' },
      { roomSize: 3, seatingMode: SEATING_MODES.RANDOM }
    );
    expect(room.seats).toHaveLength(1);

    // non-host cannot add bots
    expect(rm.addBotSeat('sock_other', { slot: 1 })).toBeNull();

    // host adds 2 bots to fill the 3-seat lobby
    expect(rm.addBotSeat('sock_h', { slot: 2 })).toBe(room);
    const botA = room.seats.find((s) => s.isBot);
    expect(botA.slot).toBe(2);
    expect(botA.ready).toBe(true);

    expect(rm.addBotSeat('sock_h', { slot: 1 })).toBe(room);
    const botB = room.seats.find((s) => s.isBot && s.id !== botA.id);
    expect(botB.slot).toBe(1);
    expect(room.seats).toHaveLength(3);

    // host can always drag/reorder seats even when seatingMode is RANDOM
    const moved = rm.reorderSeats('sock_h', { activeId: botB.id, toSlot: 0 });
    expect(moved).toBe(room);
    expect(room.seats.find((s) => s.id === botB.id)?.slot).toBe(0);

    // human joining a lobby full only because of bots auto-replaces one bot cleanly
    const check = rm.inspectJoinTarget({ playerId: 'h2' }, room.code);
    expect(check.joinable).toBe(true);
    const joined = rm.joinRoom('sock_h2', { id: 'h2', name: 'Player2' }, room.code);
    expect(joined.error).toBeUndefined();
    expect(room.seats).toHaveLength(3);
    expect(room.seats.filter((s) => s.isBot)).toHaveLength(1);

    // removing remaining bot leaves only humans
    const lastBot = room.seats.find((s) => s.isBot);
    expect(rm.removeBotSeat('sock_h', lastBot.id)).toBe(room);
    expect(room.seats.filter((s) => s.isBot)).toHaveLength(0);

    // room with only disconnected humans + a bot is treated as empty (starts expiry clock)
    rm.addBotSeat('sock_h', { slot: 2 });
    rm.disconnectPlayer('sock_h');
    rm.disconnectPlayer('sock_h2');
    expect(room.lastConnectedAt).not.toBeNull();
  });

  it('drives bot turns in a mixed match and disposes timers cleanly on stop', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const room = rm.createRoom(
      'sock_h',
      { id: 'h1', name: 'Host' },
      { roomSize: 2, unoRule: true }
    );
    expect(rm.addBotSeat('sock_h', { slot: 1 })).toBe(room);
    const botSeat = room.seats.find((s) => s.isBot);
    expect(botSeat).toBeTruthy();

    const started = rm.startMatch('sock_h');
    expect(started?.error).toBeUndefined();
    room.match = createUnoMatch(room.seats, room.settings);
    expect(room.match).toBeTruthy();

    const deltas = [];
    const runner = attachBotRunner(room, {
      emitDelta: (_r, res) => deltas.push(res),
      emitUno: () => {}
    });
    expect(runner).toBeTruthy();

    // advance to bot turn if human starts
    runner.start();
    if (room.match.getTurnSeatId() === 'h1') {
      const drawRes = room.match.draw('h1');
      runner.onAction(drawRes);
      if (room.match.getTurnSeatId() === 'h1') {
        const passRes = room.match.pass('h1');
        runner.onAction(passRes);
      }
    }
    expect(room.match.getTurnSeatId()).toBe(botSeat.id);

    vi.advanceTimersByTime(4000);
    expect(deltas.length).toBeGreaterThanOrEqual(1);

    // disposing cancels all pending bot timers immediately
    const countBeforeStop = deltas.length;
    runner.dispose();
    vi.advanceTimersByTime(10_000);
    expect(deltas.length).toBe(countBeforeStop);
    room.match.dispose();
  });

  it('excludes bots from vote-kick quorum and blocks kick-voting a bot', () => {
    const states = [];
    const kicked = [];
    const vm = createVoteManager({
      onVoteState: (_code, state) => states.push(state),
      onKickPassed: (_code, targetId) => kicked.push(targetId),
      onPenaltyPassed: () => {}
    });
    const room = {
      code: 'MIXED1',
      status: 'playing',
      settings: {},
      seats: [
        { id: 'h1', name: 'H1', isBot: false, connected: true },
        { id: 'h2', name: 'H2', isBot: false, connected: true },
        { id: 'h3', name: 'H3', isBot: false, connected: true },
        { id: 'bot_1', name: 'Fox', isBot: true, connected: true }
      ],
      match: {
        getActivePlayerIds: () => ['h1', 'h2', 'h3', 'bot_1']
      }
    };

    // cannot kick a bot
    expect(vm.startVote(room, 'h1', 'bot_1', 'kick').error).toBe('Cannot kick bot');

    // quorum counts only the 3 humans -> needed is floor(3*0.5)+1 = 2
    const started = vm.startVote(room, 'h1', 'h3', 'kick');
    expect(started.ok).toBe(true);
    expect(states.at(-1)?.totalActive).toBe(3);
    expect(states.at(-1)?.needed).toBe(2);

    vm.castVote(room, 'h2', true, 'h3', 'kick');
    expect(kicked).toEqual(['h3']);
    vm.clearRoom(room.code);
  });

  it('isolates bot seats from voice:peers and VOICE_STATE on socket handlers', () => {
    const rm = createRoomManager();
    const sockets = new Map();
    const roomEvents = [];
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState: () => {},
      onKickPassed: () => {},
      onPenaltyPassed: () => {}
    });
    let onConnection;
    const io = {
      sockets: { sockets },
      on: (ev, cb) => {
        if (ev === 'connection') onConnection = cb;
      },
      to: (target) => ({
        emit: (ev, payload) => roomEvents.push({ target, ev, payload }),
        volatile: { emit: () => {} }
      })
    };
    registerSocketHandlers(io, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const s = {
        id,
        handshake: { auth: { clientId } },
        on: (ev, cb) => handlers.set(ev, cb),
        emit: vi.fn(),
        join: vi.fn(),
        leave: vi.fn(),
        disconnect: vi.fn(),
        trigger: (ev, data, ack) => handlers.get(ev)?.(data, ack)
      };
      sockets.set(id, s);
      return s;
    };

    const s1 = makeSocket('sock_1', 'h1');
    onConnection(s1);
    s1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 4, voiceCall: true },
      profile: { name: 'Host' }
    });
    const [room] = rm.rooms.values();
    s1.trigger(EVENTS.ROOM_ADD_BOT, { slot: 1 });
    const bot = room.seats.find((s) => s.isBot);
    expect(bot).toBeTruthy();

    let joinRes;
    s1.trigger(EVENTS.VOICE_JOIN, {}, (res) => {
      joinRes = res;
    });
    expect(joinRes?.peers).toEqual(['h1']);
    expect(joinRes?.peers).not.toContain(bot.id);

    const latestVoiceState = roomEvents.filter((e) => e.ev === EVENTS.VOICE_STATE).at(-1);
    expect(Object.keys(latestVoiceState?.payload?.states || {})).toEqual(['h1']);

    s1.trigger(EVENTS.ROOM_LEAVE);
  });

  it('reschedules bot turns after bounce, uno_penalty, and removedSeatId', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const room = rm.createRoom(
      'sock_h',
      { id: 'h1', name: 'Host' },
      { roomSize: 2, unoRule: true }
    );
    rm.addBotSeat('sock_h', { slot: 1 });
    const botSeat = room.seats.find((s) => s.isBot);
    rm.startMatch('sock_h');
    room.match = createUnoMatch(room.seats, room.settings, { startSeatId: botSeat.id });

    // simulate bounce, uno_penalty, and removedSeatId without calling runner.start()
    for (const evt of [
      { kind: 'bounce', turnSeatId: botSeat.id },
      { kind: 'uno_penalty', turnSeatId: botSeat.id },
      { removedSeatId: 'ghost', turnSeatId: botSeat.id }
    ]) {
      room.match.dispose();
      room.match = createUnoMatch(room.seats, room.settings, { startSeatId: botSeat.id });
      const deltas = [];
      const runner = attachBotRunner(room, {
        emitDelta: (_r, res) => deltas.push(res),
        emitUno: () => {}
      });
      runner.onAction(evt);
      vi.advanceTimersByTime(4000);
      expect(deltas.length).toBeGreaterThanOrEqual(1);
      runner.dispose();
    }

    room.match.dispose();
  });

  it('rescues an unscheduled bot turn via the 4.5s tallyer without double-throwing', () => {
    vi.useFakeTimers();
    let turnSeat = 'h1';
    const playCards = vi.fn(() => {
      turnSeat = 'h1';
      return { status: 'ok', kind: 'play', turnSeatId: 'h1', over: false };
    });
    const fakeMatch = {
      isOver: () => false,
      getDirection: () => 1,
      getActivePlayerIds: () => ['h1', 'bot_1'],
      getTurnSeatId: () => turnSeat,
      getHand: () => [{ id: 1, color: 'red', value: '3' }],
      getTopCard: () => ({ id: 0, color: 'red', value: '2' }),
      getActiveColor: () => 'red',
      getPendingDraw: () => 0,
      getUnoVulnerableId: () => null,
      playCards,
      draw: vi.fn(),
      pass: vi.fn(),
      callUno: vi.fn(),
      catchUno: vi.fn()
    };
    const room = {
      seats: [
        { id: 'h1', name: 'Host', isBot: false },
        { id: 'bot_1', name: 'Fox', isBot: true }
      ],
      settings: { unoRule: true },
      match: fakeMatch
    };

    const runner = attachBotRunner(room, {
      emitDelta: () => {},
      emitUno: () => {}
    });
    runner.start();

    // flip turn to bot without notifying onAction; tallyer should rescue at 4.5s
    turnSeat = 'bot_1';
    vi.advanceTimersByTime(4400);
    expect(playCards).not.toHaveBeenCalled();

    // tallyer schedules once, then normal pace runs once (no double-throw)
    vi.advanceTimersByTime(5000);
    expect(playCards).toHaveBeenCalledTimes(1);

    // verify dispose stops tallyer permanently
    turnSeat = 'bot_1';
    runner.dispose();
    vi.advanceTimersByTime(15_000);
    expect(playCards).toHaveBeenCalledTimes(1);
  });

  it('replaces an exiting player with a bot when replaceLeftWithBot is true and avoids zombie rooms', () => {
    vi.useFakeTimers();
    const rm = createRoomManager();
    const sockets = new Map();
    const roomEvents = [];
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState: () => {},
      onKickPassed: () => {},
      onPenaltyPassed: () => {}
    });
    let onConnection;
    const io = {
      sockets: { sockets },
      on: (ev, cb) => {
        if (ev === 'connection') onConnection = cb;
      },
      to: (target) => ({
        emit: (ev, payload) => roomEvents.push({ target, ev, payload }),
        volatile: { emit: () => {} }
      })
    };
    registerSocketHandlers(io, rm, voteManager, voiceRegistry);

    const makeSocket = (id, clientId) => {
      const handlers = new Map();
      const s = {
        id,
        handshake: { auth: { clientId } },
        on: (ev, cb) => handlers.set(ev, cb),
        emit: vi.fn(),
        join: vi.fn(),
        leave: vi.fn(),
        disconnect: vi.fn(),
        trigger: (ev, data, ack) => handlers.get(ev)?.(data, ack)
      };
      sockets.set(id, s);
      return s;
    };

    // replaceLeftWithBot: false keeps normal remove-player behavior
    const sOff1 = makeSocket('sock_off1', 'off1');
    const sOff2 = makeSocket('sock_off2', 'off2');
    onConnection(sOff1);
    onConnection(sOff2);
    sOff1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 2, replaceLeftWithBot: false },
      profile: { name: 'OffHost' }
    });
    const offRoom = [...rm.rooms.values()][0];
    sOff2.trigger(EVENTS.ROOM_JOIN, { code: offRoom.code, profile: { name: 'OffGuest' } });
    sOff2.trigger(EVENTS.ROOM_SET_READY);
    sOff1.trigger(EVENTS.ROOM_START);
    sOff2.trigger(EVENTS.ROOM_LEAVE);
    expect(offRoom.seats.some((s) => s.isBot)).toBe(false);
    sOff1.trigger(EVENTS.ROOM_LEAVE);

    // replaceLeftWithBot: true converts exiting host on their turn into a bot
    const s1 = makeSocket('sock_r1', 'p1');
    const s2 = makeSocket('sock_r2', 'p2');
    onConnection(s1);
    onConnection(s2);
    s1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 2, replaceLeftWithBot: true },
      profile: { name: 'Alpha', avatarConfig: { skin: '#f1c27d', shirt: '#ff0000' } }
    });
    const room = [...rm.rooms.values()].find((r) => r.code !== offRoom.code);
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Beta' } });
    s2.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);

    // force p1 to have the active turn before leaving
    const p1Seat = room.seats.find((s) => s.id === 'p1');
    const savedSlot = p1Seat.slot;
    const savedAvatar = { ...p1Seat.avatarConfig };
    const savedHand = room.match.getHand('p1').map((c) => c.id);
    if (room.match.getTurnSeatId() !== 'p1') {
      const d = room.match.draw('p2');
      if (room.match.getTurnSeatId() === 'p2' && d) room.match.pass('p2');
    }
    expect(room.match.getTurnSeatId()).toBe('p1');
    expect(room.botRunner).toBeNull();

    roomEvents.length = 0;
    s1.trigger(EVENTS.ROOM_LEAVE);

    const botSeat = room.seats.find((s) => s.isBot);
    expect(botSeat).toBeTruthy();
    expect(botSeat.id).not.toBe('p1');
    expect(botSeat.id.startsWith('bot_')).toBe(true);
    expect(botSeat.slot).toBe(savedSlot);
    expect(botSeat.name).toBe('Alpha');
    expect(botSeat.avatarConfig).toEqual(savedAvatar);
    expect(room.match.getHand(botSeat.id).map((c) => c.id)).toEqual(savedHand);
    expect(room.hostId).toBe('p2');
    expect(room.match.getTurnSeatId()).toBe(botSeat.id);
    expect(room.botRunner).toBeTruthy();

    // remaining human receives fresh snapshot with takeover bot id
    expect(roomEvents.some((e) => e.target === 'sock_r2' && e.ev === EVENTS.GAME_SNAPSHOT)).toBe(
      true
    );

    // takeover bot actually plays its turn automatically
    roomEvents.length = 0;
    vi.advanceTimersByTime(5000);
    expect(roomEvents.some((e) => e.ev === EVENTS.GAME_DELTA)).toBe(true);

    // last human leaves -> room resets empty, no zombie all-bot match remains
    s2.trigger(EVENTS.ROOM_LEAVE);
    expect(room.seats).toHaveLength(0);
    expect(room.match).toBeNull();
    expect(room.botRunner).toBeNull();
  });
});
