import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS, MISTAKE_MODES, SEATING_MODES } from '@uno/shared';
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

  it('recovers from bounce with hasDrawn=true, pendingDraw bounce, and uno_penalty interrupting post-draw', () => {
    vi.useFakeTimers();
    const makeRunnerHarness = (settings, hand, top, { hasDrawn = false, pendingDraw = 0 } = {}) => {
      let turnSeat = 'bot_1';
      let curHasDrawn = hasDrawn;
      let curPending = pendingDraw;
      let turnSeq = 1;
      const curHand = [...hand];
      const calls = [];
      const fakeMatch = {
        isOver: () => false,
        getDirection: () => 1,
        getTurnSeq: () => turnSeq,
        hasDrawn: () => curHasDrawn,
        getActivePlayerIds: () => ['h1', 'bot_1'],
        getTurnSeatId: () => turnSeat,
        getHand: () => curHand,
        getTopCard: () => top,
        getActiveColor: () => top.color,
        getPendingDraw: () => curPending,
        getUnoVulnerableId: () => null,
        playCards: (_id, payload) => {
          calls.push({ type: 'play', payload });
          const card = curHand.find((c) => c.id === payload.cardIds[0]);
          const legal = card && (card.color === top.color || card.value === top.value || card.color === 'wild');
          if (!legal) {
            if (curPending > 0) {
              curPending = 0;
              curHasDrawn = settings.skipAfterDrawPenalty === false;
              if (settings.skipAfterDrawPenalty !== false) {
                turnSeat = 'h1';
                turnSeq++;
              }
            }
            return { status: 'bounce', kind: 'bounce', turnSeatId: turnSeat, hasDrawn: curHasDrawn, pendingDraw: curPending, over: false };
          }
          turnSeat = 'h1';
          turnSeq++;
          curHasDrawn = false;
          curPending = 0;
          return { status: 'ok', kind: 'play', turnSeatId: turnSeat, over: false };
        },
        draw: () => {
          calls.push({ type: 'draw' });
          if (curPending > 0) {
            curPending = 0;
            curHasDrawn = settings.skipAfterDrawPenalty === false;
            if (settings.skipAfterDrawPenalty !== false) {
              turnSeat = 'h1';
              turnSeq++;
            }
          } else {
            curHasDrawn = true;
          }
          return { kind: 'draw', turnSeatId: turnSeat, hasDrawn: curHasDrawn, pendingDraw: curPending, over: false };
        },
        pass: () => {
          calls.push({ type: 'pass' });
          curHasDrawn = false;
          turnSeat = 'h1';
          turnSeq++;
          return { kind: 'pass', turnSeatId: turnSeat, hasDrawn: false, over: false };
        },
        callUno: () => {
          calls.push({ type: 'uno' });
          return null;
        },
        catchUno: () => null
      };
      const room = {
        seats: [
          { id: 'h1', name: 'Host', isBot: false },
          { id: 'bot_1', name: 'Fox', isBot: true }
        ],
        settings,
        match: fakeMatch
      };
      const runner = attachBotRunner(room, {
        emitDelta: (_r, res) => runner.onAction(res),
        emitUno: () => {}
      });
      return { runner, calls, getTurnSeat: () => turnSeat, getHasDrawn: () => curHasDrawn };
    };

    // case 1: hasDrawn === true with NO playable cards must pass (never draw again)
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const c1 = makeRunnerHarness(
      { mistakeMode: MISTAKE_MODES.FREE_FORM, unoRule: true },
      [{ id: 1, color: 'blue', value: '9' }, { id: 2, color: 'green', value: '3' }, { id: 3, color: 'yellow', value: '7' }],
      { id: 0, color: 'red', value: '6' },
      { hasDrawn: true }
    );
    c1.runner.start();
    vi.advanceTimersByTime(5000);
    expect(c1.calls.some((c) => c.type === 'draw')).toBe(false);
    expect(c1.calls.some((c) => c.type === 'pass')).toBe(true);
    expect(c1.getTurnSeat()).toBe('h1');
    c1.runner.dispose();

    // case 2: hasDrawn === true WITH playable card must NOT blunder (allowMistake: false)
    const c2 = makeRunnerHarness(
      { mistakeMode: MISTAKE_MODES.FREE_FORM, unoRule: true },
      [{ id: 1, color: 'red', value: '5' }, { id: 2, color: 'blue', value: '9' }, { id: 3, color: 'green', value: '4' }],
      { id: 0, color: 'red', value: '6' },
      { hasDrawn: true }
    );
    c2.runner.start();
    vi.advanceTimersByTime(5000);
    expect(c2.calls[0]?.type).toBe('play');
    expect(c2.calls[0]?.payload.cardIds).toEqual([1]);
    expect(c2.getTurnSeat()).toBe('h1');
    c2.runner.dispose();

    // case 3: pendingDraw > 0 with skipAfterDrawPenalty: false transitions to post-draw and passes
    const c3 = makeRunnerHarness(
      { mistakeMode: MISTAKE_MODES.FREE_FORM, skipAfterDrawPenalty: false, stackPlus2: true },
      [{ id: 1, color: 'blue', value: '9' }, { id: 2, color: 'green', value: '4' }],
      { id: 0, color: 'red', value: '+2' },
      { pendingDraw: 2 }
    );
    c3.runner.start();
    vi.advanceTimersByTime(10_000);
    expect(c3.calls.some((c) => c.type === 'draw')).toBe(true);
    expect(c3.calls.some((c) => c.type === 'pass')).toBe(true);
    expect(c3.getTurnSeat()).toBe('h1');
    c3.runner.dispose();

    // case 4: pendingDraw > 0 with skipAfterDrawPenalty: true draws and advances turn immediately
    const c4 = makeRunnerHarness(
      { mistakeMode: MISTAKE_MODES.FREE_FORM, skipAfterDrawPenalty: true, stackPlus2: true },
      [{ id: 1, color: 'blue', value: '9' }, { id: 2, color: 'green', value: '4' }],
      { id: 0, color: 'red', value: '+2' },
      { pendingDraw: 2 }
    );
    c4.runner.start();
    vi.advanceTimersByTime(6000);
    expect(c4.calls).toEqual([{ type: 'draw' }]);
    expect(c4.getTurnSeat()).toBe('h1');
    c4.runner.dispose();

    // case 5: uno_penalty interrupting post-draw reschedules cleanly and finishes turn
    const c5 = makeRunnerHarness(
      { mistakeMode: MISTAKE_MODES.FREE_FORM, unoRule: true },
      [{ id: 1, color: 'blue', value: '9' }, { id: 2, color: 'green', value: '4' }],
      { id: 0, color: 'red', value: '6' },
      { hasDrawn: true }
    );
    c5.runner.start();
    c5.runner.onAction({ kind: 'uno_penalty', turnSeatId: 'bot_1', hasDrawn: true });
    vi.advanceTimersByTime(6000);
    expect(c5.getTurnSeat()).toBe('h1');
    c5.runner.dispose();

    vi.restoreAllMocks();
  });

  it('completes simulated multi-bot matches across rule modes with zero stuck turns', () => {
    vi.useFakeTimers();
    const modes = [
      { mistakeMode: MISTAKE_MODES.FREE_FORM, skipAfterDrawPenalty: false, unoRule: true },
      { mistakeMode: MISTAKE_MODES.FULL_FREEDOM, skipAfterDrawPenalty: false, unoRule: true },
      { mistakeMode: MISTAKE_MODES.STRICT, skipAfterDrawPenalty: true, unoRule: true }
    ];

    for (const cfg of modes) {
      const seats = [
        { id: 'bot_1', name: 'Fox', isBot: true, slot: 0, avatarConfig: {} },
        { id: 'bot_2', name: 'Bear', isBot: true, slot: 1, avatarConfig: {} },
        { id: 'bot_3', name: 'Owl', isBot: true, slot: 2, avatarConfig: {} },
        { id: 'bot_4', name: 'Cat', isBot: true, slot: 3, avatarConfig: {} }
      ];
      const match = createUnoMatch(seats, {
        ...cfg,
        startingCards: 5,
        turnTimeout: 0
      });
      const room = { seats, settings: cfg, match };
      const runner = attachBotRunner(room, {
        emitDelta: (_r, res) => runner.onAction(res),
        emitUno: () => {}
      });
      runner.start();

      for (let tick = 0; tick < 600 && !match.isOver(); tick++) {
        vi.advanceTimersByTime(2500);
      }

      expect(match.isOver()).toBe(true);
      runner.dispose();
      match.dispose();
    }
  });

  it('supports mid-game player reclaim, blocks kicked players, keeps Leave non-sticky, and disposes last bot runner', () => {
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

    const s1 = makeSocket('sock_p1', 'p1');
    const s2 = makeSocket('sock_p2', 'p2');
    const s3 = makeSocket('sock_p3', 'p3');
    onConnection(s1);
    onConnection(s2);
    onConnection(s3);

    s1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 3, replaceLeftWithBot: true },
      profile: { name: 'Alpha' }
    });
    const [room] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Beta' } });
    s3.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Gamma' } });
    s2.trigger(EVENTS.ROOM_SET_READY);
    s3.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);

    // force direction === -1 and p1 active turn check
    const p1Seat = room.seats.find((s) => s.id === 'p1');
    const savedSlot = p1Seat.slot;
    const savedHand = room.match.getHand('p1').map((c) => c.id);

    // p1 leaves mid-game -> replaced with bot, replacedPlayerId hidden from serialized room
    s1.trigger(EVENTS.ROOM_LEAVE);
    const botSeat = room.seats.find((s) => s.isBot);
    expect(botSeat).toBeTruthy();
    expect(botSeat.replacedPlayerId).toBe('p1');
    const nextHostId = room.hostId;
    expect(nextHostId).not.toBe('p1');
    const serialized = rm.serializeRoom(room);
    expect(serialized.seats.some((s) => 'replacedPlayerId' in s)).toBe(false);

    // Leave does NOT auto-rejoin via findActiveRoom
    expect(rm.findActiveRoom({ playerId: 'p1' })).toBeNull();

    // inspectJoinTarget reports joinable: true for exited player
    expect(rm.inspectJoinTarget({ playerId: 'p1' }, room.code).joinable).toBe(true);

    // reclaim mid-game -> restores p1, no ghost bot, host does not steal back, botRunner disposed (last bot)
    roomEvents.length = 0;
    const s1b = makeSocket('sock_p1b', 'p1');
    onConnection(s1b);
    let joinAck = null;
    s1b.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Alpha' } }, (ack) => {
      joinAck = ack;
    });
    expect(joinAck?.ok).toBe(true);
    expect(room.seats.some((s) => s.isBot)).toBe(false);
    expect(room.seats.find((s) => s.id === 'p1')?.slot).toBe(savedSlot);
    expect(room.match.getHand('p1').map((c) => c.id)).toEqual(savedHand);
    expect(room.hostId).toBe(nextHostId);
    expect(room.botRunner).toBeNull();

    // ALL connected seats received fresh GAME_SNAPSHOT on reclaim
    expect(roomEvents.some((e) => e.target === 'sock_p1b' && e.ev === EVENTS.GAME_SNAPSHOT)).toBe(true);
    expect(roomEvents.some((e) => e.target === 'sock_p2' && e.ev === EVENTS.GAME_SNAPSHOT)).toBe(true);
    expect(roomEvents.some((e) => e.target === 'sock_p3' && e.ev === EVENTS.GAME_SNAPSHOT)).toBe(true);

    // repeat exit + reclaim cycle works cleanly
    s1b.trigger(EVENTS.ROOM_LEAVE);
    expect(room.seats.some((s) => s.isBot)).toBe(true);
    expect(room.botRunner).toBeTruthy();

    const s1c = makeSocket('sock_p1c', 'p1');
    onConnection(s1c);
    s1c.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Alpha' } });
    expect(room.seats.some((s) => s.isBot)).toBe(false);
    expect(room.botRunner).toBeNull();

    // kicked player stays blocked from reclaiming
    s1c.trigger(EVENTS.ROOM_LEAVE);
    rm.markPlayerKicked(room, 'p1');
    expect(rm.inspectJoinTarget({ playerId: 'p1' }, room.code).joinable).toBe(false);
    const s1d = makeSocket('sock_p1d', 'p1');
    onConnection(s1d);
    let kickedAck = null;
    s1d.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Alpha' } }, (ack) => {
      kickedAck = ack;
    });
    expect(kickedAck?.ok).toBe(false);
    expect(kickedAck?.error).toBe('Kicked from room');

    // cleanup
    s2.trigger(EVENTS.ROOM_LEAVE);
    s3.trigger(EVENTS.ROOM_LEAVE);
  });
});
