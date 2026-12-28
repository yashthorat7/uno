import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ROOM_SETTINGS,
  GAME_MODES,
  LIMITS,
  MISTAKE_MODES,
  RULE_PRESETS,
  RULE_SECTIONS,
  SEATING_MODES,
  applyGameModePreset,
  clampInt,
  createSeat,
  createShoe,
  findNextHostSeat,
  getDeckCount,
  getHistoryLimit,
  hasTwinPair,
  isPlayLegalForSettings,
  isStackPlayable,
  normalizeRoomCode,
  pullCardsFromShoe,
  resolveGameMode,
  sanitizePlayerName,
  sanitizeRoomSettings,
  serializeSeat
} from '@uno/shared';
import { createBotMatch, stopBotMatch } from '../client/src/game/botMatch.js';
import { useGameStore } from '../client/src/store/useGameStore.js';
import { useRoomStore } from '../client/src/store/useRoomStore.js';
import { eventBus } from '../client/src/utils/eventBus.js';

describe('shared playerStatus, cards, and botMatch modules', () => {
  afterEach(() => {
    stopBotMatch();
    vi.useRealTimers();
  });

  it('normalizes room codes, player names, integer bounds, and room settings', () => {
    expect(clampInt('99', 2, 10, 4)).toBe(10);
    expect(clampInt('bad', 2, 10, 4)).toBe(4);
    expect(normalizeRoomCode(' a-b12!c99 ')).toBe('AB12C');
    expect(sanitizePlayerName('   ', 'Panda')).toBe('Panda');
    expect(sanitizePlayerName('  VeryLongPlayerNameHere  ')).toHaveLength(LIMITS.NAME_MAX_LEN);

    const sanitized = sanitizeRoomSettings(
      {
        roomSize: 2,
        seatingMode: SEATING_MODES.MANUAL,
        mistakeMode: MISTAKE_MODES.STRICT,
        turnTimeout: 999,
        startingCards: 20,
        voiceCall: false,
        replaceLeftWithBot: true
      },
      DEFAULT_ROOM_SETTINGS,
      4
    );
    expect(sanitized.roomSize).toBe(4);
    expect(sanitized.seatingMode).toBe(SEATING_MODES.MANUAL);
    expect(sanitized.mistakeMode).toBe(MISTAKE_MODES.STRICT);
    expect(sanitized.turnTimeout).toBe(DEFAULT_ROOM_SETTINGS.turnTimeout);
    expect(sanitized.startingCards).toBe(15);
    expect(sanitized.voiceCall).toBe(false);
    expect(DEFAULT_ROOM_SETTINGS.replaceLeftWithBot).toBe(false);
    expect(sanitized.replaceLeftWithBot).toBe(true);
    expect(sanitizeRoomSettings({ replaceLeftWithBot: 0 }, sanitized).replaceLeftWithBot).toBe(
      false
    );
  });

  it('creates public seats and picks next connected host reliably', () => {
    const host = createSeat({
      id: 'u1',
      socketId: 'sock1',
      name: '  Host  ',
      isHost: true,
      connected: false
    });
    const guest = createSeat({ id: 'u2', socketId: 'sock2', name: 'Guest' });

    const serialized = serializeSeat(host);
    expect(serialized).not.toHaveProperty('socketId');
    expect(serialized).toMatchObject({ id: 'u1', name: 'Host', isHost: true, ready: true });
    expect(findNextHostSeat([host, guest])?.id).toBe('u2');
    expect(findNextHostSeat([])).toBeNull();
  });

  it('recycles discard pile into shoe and checks stack/setting legality', () => {
    const top = { id: 99, color: 'red', value: '+2' };
    const discard = [
      { id: 1, color: 'blue', value: '4' },
      { id: 2, color: 'green', value: '7' },
      top
    ];
    const deck = [];
    const pulled = pullCardsFromShoe(deck, discard, 2);

    expect(pulled).toHaveLength(2);
    expect(discard).toEqual([top]);

    expect(getDeckCount(2, 5)).toBe(1);
    expect(getDeckCount(5, 15)).toBe(1);
    expect(getDeckCount(6, 7)).toBe(2);
    expect(getDeckCount(10, 15)).toBe(2);
    expect(createShoe(2, 5)).toHaveLength(108);
    expect(createShoe(6, 7)).toHaveLength(216);

    expect(
      isStackPlayable({ id: 3, color: 'blue', value: '+2' }, top, 2, { stackDraw: true })
    ).toBe(true);
    expect(
      isStackPlayable({ id: 4, color: 'wild', value: 'wild4' }, top, 2, { stackDraw: true })
    ).toBe(false);
    const wild4Top = { id: 98, color: 'wild', value: 'wild4' };
    expect(
      isStackPlayable({ id: 3, color: 'blue', value: '+2' }, wild4Top, 4, { stackDraw: true })
    ).toBe(false);
    expect(
      isStackPlayable({ id: 4, color: 'wild', value: 'wild4' }, wild4Top, 4, { stackDraw: true })
    ).toBe(true);
    expect(
      isPlayLegalForSettings({ id: 4, color: 'wild', value: 'wild4' }, top, 'red', 0, {
        stackDraw: true,
        mistakeMode: MISTAKE_MODES.FREE_FORM
      })
    ).toBe(true);
    expect(
      isPlayLegalForSettings({ id: 5, color: 'yellow', value: '9' }, top, 'red', 2, {
        stackDraw: true,
        mistakeMode: MISTAKE_MODES.STRICT
      })
    ).toBe(false);
    expect(
      isPlayLegalForSettings({ id: 5, color: 'yellow', value: '9' }, top, 'red', 2, {
        stackDraw: true,
        mistakeMode: MISTAKE_MODES.FULL_FREEDOM
      })
    ).toBe(true);
  });

  it('creates an offline bot match with 1-4s bot turn timing and clean timer disposal', () => {
    vi.useFakeTimers();
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const onSnapshot = vi.fn();
    const onDelta = vi.fn();
    createBotMatch({
      settings: { ...DEFAULT_ROOM_SETTINGS, roomSize: 3, turnTimeout: 0 },
      playerId: 'me',
      playerName: 'Me',
      playerAvatar: {},
      onSnapshot,
      onDelta,
      onRejected: vi.fn()
    });

    expect(onSnapshot).toHaveBeenCalledTimes(1);
    const [snap, seats] = onSnapshot.mock.calls[0];
    expect(snap.hand).toHaveLength(7);
    expect(seats).toHaveLength(3);
    expect(seats[0].id).toBe('me');

    const botTurnCalls = timeoutSpy.mock.calls.filter(
      ([, delay]) => typeof delay === 'number' && delay >= 1000 && delay <= 4000
    );
    expect(botTurnCalls.length).toBeGreaterThanOrEqual(1);

    vi.advanceTimersByTime(999);
    expect(onDelta).not.toHaveBeenCalled();

    vi.advanceTimersByTime(3001);
    expect(onDelta).toHaveBeenCalled();

    const postDrawCalls = timeoutSpy.mock.calls.filter(([, delay]) => typeof delay === 'number');
    expect(postDrawCalls.every(([, delay]) => delay >= 1000 && delay <= 5400)).toBe(true);

    randSpy.mockRestore();
    timeoutSpy.mockRestore();
    stopBotMatch();
  });

  it('emits game:draw and updates hand array cleanly on bot match draw and bounce', () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    const drawnEvents = [];
    const unsub = eventBus.on('game:draw', (p) => drawnEvents.push(p));

    useRoomStore.setState({ myId: 'me' });
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const bot = createBotMatch({
      settings: { ...DEFAULT_ROOM_SETTINGS, roomSize: 2, turnTimeout: 0 },
      playerId: 'me',
      playerName: 'Me',
      playerAvatar: {},
      onSnapshot: (snap, seats) => {
        useRoomStore.setState({
          currentRoom: {
            code: 'BOTS',
            hostId: 'me',
            status: 'playing',
            isBotMatch: true,
            settings: { ...DEFAULT_ROOM_SETTINGS, roomSize: 2, turnTimeout: 0 }
          },
          seats
        });
        useGameStore.getState().applySnapshot(snap);
      },
      onDelta: (delta) => useGameStore.getState().applyDelta(delta),
      onUno: (payload) => useGameStore.getState().markUnoCalled(payload),
      onRejected: vi.fn()
    });

    expect(useGameStore.getState().turnSeatId).toBe('me');
    const prevLen = useGameStore.getState().hand.length;
    const prevRef = useGameStore.getState().hand;
    bot.draw();
    const afterDraw = useGameStore.getState().hand;
    expect(afterDraw).not.toBe(prevRef);
    expect(afterDraw.length).toBe(prevLen + 1);
    expect(drawnEvents.some((e) => e.seatId === 'me' && e.cards.length === 1)).toBe(true);

    // wrong throw bounces and draws 2
    const st = useGameStore.getState();
    const wrongCard = st.hand.find(
      (c) => c.color !== 'wild' && c.color !== st.activeColor && c.value !== st.discardTop.value
    );
    if (wrongCard) {
      drawnEvents.length = 0;
      const beforeBounce = st.hand;
      bot.playCards({ cardIds: [wrongCard.id] });
      const afterBounce = useGameStore.getState().hand;
      expect(afterBounce).not.toBe(beforeBounce);
      expect(afterBounce.length).toBe(beforeBounce.length + 2);
      expect(drawnEvents.some((e) => e.seatId === 'me' && e.cards.length === 2)).toBe(true);
    }

    unsub();
    randSpy.mockRestore();
    stopBotMatch();
    useGameStore.getState().clearMatch();
  });

  it('catches human immediately after throwing to 1 card without UNO and caps store logs', () => {
    vi.useFakeTimers();
    const caughtEvents = [];
    const unsub = eventBus.on('game:caught', (p) => caughtEvents.push(p));
    useRoomStore.setState({ myId: 'me' });

    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const bot = createBotMatch({
      settings: {
        ...DEFAULT_ROOM_SETTINGS,
        roomSize: 2,
        startingCards: 3,
        mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
        turnTimeout: 0
      },
      playerId: 'me',
      playerName: 'Me',
      playerAvatar: {},
      onSnapshot: (snap, seats) => {
        useRoomStore.setState({
          currentRoom: {
            code: 'BOTS',
            hostId: 'me',
            status: 'playing',
            isBotMatch: true,
            settings: {
              ...DEFAULT_ROOM_SETTINGS,
              roomSize: 2,
              startingCards: 3,
              mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
              turnTimeout: 0
            }
          },
          seats
        });
        useGameStore.getState().applySnapshot(snap);
      },
      onDelta: (delta) => useGameStore.getState().applyDelta(delta),
      onUno: (payload) => useGameStore.getState().markUnoCalled(payload),
      onRejected: vi.fn()
    });

    while (useGameStore.getState().turnSeatId !== 'me') {
      vi.advanceTimersByTime(500);
    }

    const first = useGameStore.getState().hand[0];
    bot.playCards({ cardIds: [first.id], wildColor: 'red' });
    vi.advanceTimersByTime(10);
    expect(caughtEvents).toHaveLength(0);

    while (useGameStore.getState().turnSeatId !== 'me') {
      vi.advanceTimersByTime(500);
    }

    if (useGameStore.getState().hand.length === 2) {
      const second = useGameStore.getState().hand[0];
      bot.playCards({ cardIds: [second.id], wildColor: 'red' });
      expect(caughtEvents).toHaveLength(0);
      vi.advanceTimersByTime(2000);
      expect(caughtEvents).toHaveLength(1);
      expect(useGameStore.getState().hand.length).toBe(3);
    }
    vi.restoreAllMocks();

    expect(useGameStore.getState().history.length).toBeLessThanOrEqual(getHistoryLimit(2));

    unsub();
    stopBotMatch();
    useGameStore.getState().clearMatch();
  });

  it('guards twin merge and uno calls based on current hand cards', () => {
    expect(hasTwinPair([])).toBe(false);
    expect(hasTwinPair([{ id: 1, color: 'red', value: '5' }])).toBe(false);
    expect(
      hasTwinPair([
        { id: 1, color: 'red', value: 'skip' },
        { id: 2, color: 'blue', value: 'skip' }
      ])
    ).toBe(false);
    expect(
      hasTwinPair([
        { id: 1, color: 'red', value: 'skip' },
        { id: 2, color: 'red', value: 'skip' }
      ])
    ).toBe(true);
    expect(
      hasTwinPair([
        { id: 1, color: 'wild', value: 'wild' },
        { id: 2, color: 'wild', value: 'wild' }
      ])
    ).toBe(false);
    expect(
      hasTwinPair([
        { id: 1, color: 'wild', value: 'wild4' },
        { id: 2, color: 'wild', value: 'wild4' }
      ])
    ).toBe(false);
    expect(
      hasTwinPair([
        { id: 1, color: 'blue', value: '7' },
        { id: 2, color: 'blue', value: '7' }
      ])
    ).toBe(true);

    useGameStore.setState({
      over: false,
      mergeTwins: false,
      unoCalled: false,
      hand: [
        { id: 1, color: 'red', value: '3' },
        { id: 2, color: 'blue', value: '8' },
        { id: 3, color: 'green', value: '+2' }
      ]
    });
    useGameStore.getState().toggleMergeTwins();
    expect(useGameStore.getState().mergeTwins).toBe(false);

    useGameStore.setState({
      hand: [
        { id: 1, color: 'red', value: '3' },
        { id: 2, color: 'red', value: '3' }
      ]
    });
    useGameStore.getState().toggleMergeTwins();
    expect(useGameStore.getState().mergeTwins).toBe(true);

    // opponent play must not reset toggled mergeTwins
    useRoomStore.setState({ myId: 'me' });
    useGameStore.getState().applyDelta({
      kind: 'play',
      actorId: 'p2',
      turnSeatId: 'p3',
      postTurnUnoId: 'p2',
      card: { id: 99, color: 'red', value: '9' },
      activeColor: 'red',
      counts: { p2: 4, p3: 5 }
    });
    expect(useGameStore.getState().mergeTwins).toBe(true);

    useGameStore.getState().toggleMergeTwins();
    expect(useGameStore.getState().mergeTwins).toBe(false);

    // callUno fires at 2 cards on own turn OR at 1 card while postTurnUnoId === myId
    vi.useFakeTimers();
    const unoEvents = [];
    const unsubUno = eventBus.on('game:uno', (p) => unoEvents.push(p));
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    createBotMatch({
      settings: {
        ...DEFAULT_ROOM_SETTINGS,
        roomSize: 2,
        startingCards: 3,
        mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
        turnTimeout: 0
      },
      playerId: 'me',
      playerName: 'Me',
      playerAvatar: {},
      onSnapshot: (snap, seats) => {
        useRoomStore.setState({
          currentRoom: {
            code: 'BOTS',
            hostId: 'me',
            status: 'playing',
            isBotMatch: true,
            settings: {
              ...DEFAULT_ROOM_SETTINGS,
              roomSize: 2,
              startingCards: 3,
              mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
              turnTimeout: 0
            }
          },
          seats
        });
        useGameStore.getState().applySnapshot(snap);
      },
      onDelta: (delta) => useGameStore.getState().applyDelta(delta),
      onUno: (payload) => useGameStore.getState().markUnoCalled(payload),
      onRejected: vi.fn()
    });

    while (useGameStore.getState().turnSeatId !== 'me') {
      vi.advanceTimersByTime(500);
    }

    // 3 cards: disallowed
    useGameStore.getState().callUno();
    expect(unoEvents).toHaveLength(0);

    // play 1 card -> 2 cards on bot turn: disallowed until own turn
    const first = useGameStore.getState().hand[0];
    useGameStore.getState().playCard(first.id);
    if (first.color === 'wild') useGameStore.getState().pickWildColor('red');
    expect(useGameStore.getState().hand).toHaveLength(2);
    useGameStore.getState().callUno();
    expect(unoEvents).toHaveLength(0);

    // wait until own turn, skip pre-UNO and play down to 1 -> post-turn UNO succeeds & clears vulnerability
    while (useGameStore.getState().turnSeatId !== 'me') {
      vi.advanceTimersByTime(500);
    }
    const twoCards = useGameStore.getState().hand;
    if (twoCards.length === 2) {
      const second = twoCards[0];
      useGameStore.getState().playCard(second.id);
      if (second.color === 'wild') useGameStore.getState().pickWildColor('red');
      expect(useGameStore.getState().hand).toHaveLength(1);
      expect(useGameStore.getState().postTurnUnoId).toBe('me');
      expect(useGameStore.getState().unoVulnerableId).toBe('me');
      useGameStore.getState().callUno();
      expect(unoEvents).toHaveLength(1);
      expect(useGameStore.getState().unoVulnerableId).toBeNull();
      expect(useGameStore.getState().postTurnUnoId).toBeNull();
    }

    vi.restoreAllMocks();
    stopBotMatch();
    unsubUno();

    useGameStore.getState().clearMatch();
  });

  it('derives gameMode across presets and custom rules cleanly', () => {
    expect(RULE_SECTIONS.length).toBeGreaterThanOrEqual(4);
    expect(resolveGameMode(DEFAULT_ROOM_SETTINGS)).toBe(GAME_MODES.FREE_FORM);

    const strict = sanitizeRoomSettings({ gameMode: GAME_MODES.STRICT });
    expect(strict.gameMode).toBe(GAME_MODES.STRICT);
    expect(strict).toMatchObject(RULE_PRESETS[GAME_MODES.STRICT]);
    expect(strict.stackDraw).toBe(false);

    const customized = sanitizeRoomSettings({ stackPlus2: true }, strict);
    expect(customized.gameMode).toBe(GAME_MODES.CUSTOM);
    expect(customized.stackDraw).toBe(true);

    const reverted = sanitizeRoomSettings({ stackPlus2: false }, customized);
    expect(reverted.gameMode).toBe(GAME_MODES.STRICT);

    const forcedCustom = sanitizeRoomSettings({ gameMode: GAME_MODES.CUSTOM }, strict);
    expect(forcedCustom.gameMode).toBe(GAME_MODES.CUSTOM);
    const resizedCustom = sanitizeRoomSettings({ roomSize: 6 }, forcedCustom);
    expect(resizedCustom.gameMode).toBe(GAME_MODES.CUSTOM);
    expect(resizedCustom.roomSize).toBe(6);

    const backToFree = applyGameModePreset(GAME_MODES.FREE_FORM, resizedCustom);
    expect(backToFree.gameMode).toBe(GAME_MODES.FREE_FORM);
    expect(backToFree.stackDraw).toBe(true);
  });

  it('lists match_bots rules in catalog without affecting gameMode presets', () => {
    expect(DEFAULT_ROOM_SETTINGS.endOnFirstWinner).toBe(false);
    expect(DEFAULT_ROOM_SETTINGS.replaceLeftWithBot).toBe(false);

    const matchBots = RULE_SECTIONS.find((section) => section.id === 'match_bots');
    expect(matchBots).toBeDefined();
    expect(matchBots.title).toBe('Match & Bots');

    const endRule = matchBots.rules.find((rule) => rule.key === 'endOnFirstWinner');
    expect(endRule).toMatchObject({
      key: 'endOnFirstWinner',
      label: 'End on first winner',
      type: 'toggle',
      affectsMode: false
    });
    expect(endRule.multiplayerOnly).toBeFalsy();

    const replaceRule = matchBots.rules.find((rule) => rule.key === 'replaceLeftWithBot');
    expect(replaceRule).toMatchObject({
      key: 'replaceLeftWithBot',
      label: 'Replace leavers with bot',
      type: 'toggle',
      affectsMode: false,
      multiplayerOnly: true
    });

    const freeToggled = sanitizeRoomSettings(
      { endOnFirstWinner: true, replaceLeftWithBot: true },
      DEFAULT_ROOM_SETTINGS
    );
    expect(resolveGameMode(freeToggled)).toBe(GAME_MODES.FREE_FORM);
    expect(freeToggled.gameMode).toBe(GAME_MODES.FREE_FORM);

    const strictBase = sanitizeRoomSettings({ gameMode: GAME_MODES.STRICT });
    const strictToggled = sanitizeRoomSettings(
      { endOnFirstWinner: true, replaceLeftWithBot: true },
      strictBase
    );
    expect(resolveGameMode(strictToggled)).toBe(GAME_MODES.STRICT);
    expect(strictToggled.gameMode).toBe(GAME_MODES.STRICT);
  });
});
