import { afterEach, describe, expect, it, vi } from 'vitest';
import { MISTAKE_MODES, createUnoMatchState } from '@uno/shared';
import {
  createBotMemory,
  pickBotPlay,
  pickBotStackChoice,
  pickBotWildColor
} from '@/game/bots/botBrain.js';
import { createBotMatch, stopBotMatch } from '@/game/botMatch.js';

describe('botMatch +2/+4 stacking anticipation', () => {
  afterEach(() => {
    stopBotMatch();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('enables stackDraw by default and waits for anticipation before bot resolves pendingDraw', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    let snapshot = null;
    const deltas = [];

    const botMatch = createBotMatch({
      settings: {
        roomSize: 2,
        startingCards: 15,
        turnTimeout: 0,
        mistakeMode: 'full-freedom'
      },
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: (snap) => {
        snapshot = snap;
      },
      onDelta: (delta) => {
        deltas.push(delta);
      },
      onUno: () => {},
      onRejected: () => {}
    });

    while (snapshot.turnSeatId !== 'human' && deltas[deltas.length - 1]?.turnSeatId !== 'human') {
      vi.advanceTimersByTime(3000);
    }

    const latestHand = deltas[deltas.length - 1]?.hand || snapshot.hand;
    const drawCard = latestHand.find((c) => c.value === '+2' || c.value === 'wild4') || latestHand[0];
    const isPlusTwoOrFour = drawCard.value === '+2' || drawCard.value === 'wild4';

    botMatch.playCards({
      cardIds: [drawCard.id],
      wildColor: drawCard.color === 'wild' ? 'red' : null
    });

    const afterPlay = deltas[deltas.length - 1];
    expect(afterPlay.kind).toBe('play');
    expect(isPlusTwoOrFour).toBe(true);
    expect(afterPlay.pendingDraw).toBe(drawCard.value === '+2' ? 2 : 4);
    expect(afterPlay.victimId).toBeNull();
    expect(afterPlay.turnSeatId).toBe('bot_1');

    const countBeforeWait = deltas.length;
    vi.advanceTimersByTime(1500);
    expect(deltas.length).toBe(countBeforeWait);

    vi.advanceTimersByTime(2000);
    expect(deltas.length).toBeGreaterThan(countBeforeWait);
  });

  it('gives human a fair reaction window and lets bots sometimes forget Caught', () => {
    vi.useFakeTimers();
    // 0.99 > max catchChance (0.82), so bots miss catching
    vi.spyOn(Math, 'random').mockReturnValue(0.99);

    let snapshot = null;
    const deltas = [];

    const botMatch = createBotMatch({
      settings: {
        roomSize: 2,
        startingCards: 3,
        turnTimeout: 0,
        mistakeMode: 'full-freedom'
      },
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: (snap) => {
        snapshot = snap;
      },
      onDelta: (delta) => {
        deltas.push(delta);
      },
      onUno: () => {},
      onRejected: () => {}
    });

    while (snapshot.turnSeatId !== 'human' && deltas[deltas.length - 1]?.turnSeatId !== 'human') {
      vi.advanceTimersByTime(4000);
    }

    const latestHand = deltas[deltas.length - 1]?.hand || snapshot.hand;
    if (latestHand.length === 3) {
      botMatch.playCards({
        cardIds: [latestHand[0].id],
        wildColor: latestHand[0].color === 'wild' ? 'red' : null
      });
      while (deltas[deltas.length - 1]?.turnSeatId !== 'human') {
        vi.advanceTimersByTime(4000);
      }
    }

    const twoCardHand = deltas[deltas.length - 1]?.hand || snapshot.hand;
    if (twoCardHand.length === 2) {
      botMatch.playCards({
        cardIds: [twoCardHand[0].id],
        wildColor: twoCardHand[0].color === 'wild' ? 'red' : null
      });

      const afterPlay = deltas[deltas.length - 1];
      if (afterPlay.unoVulnerableId === 'human') {
        // advance 500ms: must not be caught immediately at 0ms
        vi.advanceTimersByTime(500);
        const caughtEarly = deltas.some((d) => d.historyEntry?.action === 'caught');
        expect(caughtEarly).toBe(false);
      }
    }
  });

  it('catches missed UNO after a realistic delay when a bot notices', () => {
    vi.useFakeTimers();
    // 0.1 < min catchChance (0.5), so bot notices after catchDelayMs (>950ms)
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    let snapshot = null;
    const deltas = [];

    const botMatch = createBotMatch({
      settings: {
        roomSize: 2,
        startingCards: 3,
        turnTimeout: 0,
        mistakeMode: 'full-freedom'
      },
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: (snap) => {
        snapshot = snap;
      },
      onDelta: (delta) => {
        deltas.push(delta);
      },
      onUno: () => {},
      onRejected: () => {}
    });

    while (snapshot.turnSeatId !== 'human' && deltas[deltas.length - 1]?.turnSeatId !== 'human') {
      vi.advanceTimersByTime(4000);
    }

    const hand3 = deltas[deltas.length - 1]?.hand || snapshot.hand;
    if (hand3.length === 3) {
      botMatch.playCards({
        cardIds: [hand3[0].id],
        wildColor: hand3[0].color === 'wild' ? 'red' : null
      });
      while (deltas[deltas.length - 1]?.turnSeatId !== 'human') {
        vi.advanceTimersByTime(4000);
      }
    }

    const hand2 = deltas[deltas.length - 1]?.hand || snapshot.hand;
    if (hand2.length === 2) {
      botMatch.playCards({
        cardIds: [hand2[0].id],
        wildColor: hand2[0].color === 'wild' ? 'red' : null
      });

      const afterPlay = deltas[deltas.length - 1];
      if (afterPlay.unoVulnerableId === 'human') {
        // not caught at 400ms
        vi.advanceTimersByTime(400);
        expect(deltas.some((d) => d.historyEntry?.action === 'caught')).toBe(false);

        // caught within ~1.2s
        vi.advanceTimersByTime(1000);
        const caughtDelta = deltas.find((d) => d.historyEntry?.action === 'caught');
        expect(caughtDelta).toBeTruthy();
        expect(caughtDelta.actorId).toBe('human');
      }
    }
  });

  it('bots avoid playing illegal bounce cards in full-freedom mode', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const deltas = [];
    createBotMatch({
      settings: {
        roomSize: 4,
        startingCards: 7,
        turnTimeout: 0,
        mistakeMode: 'full-freedom'
      },
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: () => {},
      onDelta: (delta) => {
        deltas.push(delta);
      },
      onUno: () => {},
      onRejected: () => {}
    });

    for (let i = 0; i < 8; i++) {
      vi.advanceTimersByTime(3000);
    }

    const botBounces = deltas.filter((d) => d.kind === 'bounce' && d.actorId !== 'human');
    expect(botBounces.length).toBe(0);
  });

  it('uses memory, threat awareness, stacking, and controlled free-form mistakes in botBrain', () => {
    const memory = createBotMemory();
    memory.noteDrawOrPass('p2', 'green');
    memory.noteDrawOrPass('p2', 'green');
    memory.notePlay('p2', 'red');

    // picks green over red when next opponent is weak on green and strong on red
    const wildPick = pickBotWildColor(
      [
        { id: 1, color: 'red', value: '3' },
        { id: 2, color: 'green', value: '3' }
      ],
      { nextWeak: memory.getWeak('p2'), nextStrong: memory.getStrong('p2') }
    );
    expect(wildPick).toBe('green');

    // avoids reversing into a 1-card previous opponent in a 4-player game
    const revChoice = pickBotPlay(
      [
        { id: 10, color: 'blue', value: 'reverse' },
        { id: 11, color: 'blue', value: '4' }
      ],
      { id: 9, color: 'blue', value: '2' },
      'blue',
      {
        activeCount: 4,
        nextCount: 5,
        prevCount: 1,
        settings: { mistakeMode: MISTAKE_MODES.STRICT, allowTwins: true },
        trait: { mistakeChance: 0, thinkBias: 'balanced' }
      }
    );
    expect(revChoice?.card.value).toBe('4');

    // twin +2 stacks when nextCount <= 3 and allowTwins is true
    const stackChoice = pickBotStackChoice(
      [
        { id: 20, color: 'red', value: '+2' },
        { id: 21, color: 'red', value: '+2' }
      ],
      { id: 19, color: 'blue', value: '+2' },
      2,
      { stackPlus2: true, allowTwins: true },
      { nextCount: 2, trait: { thinkBias: 'balanced' } }
    );
    expect(stackChoice?.ids).toEqual([20, 21]);

    // occasional realistic wrong card only in free-form when mistakeChance triggers
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    const mistakePlay = pickBotPlay(
      [
        { id: 30, color: 'red', value: '5' },
        { id: 31, color: 'blue', value: '9' },
        { id: 32, color: 'green', value: '4' }
      ],
      { id: 29, color: 'red', value: '6' },
      'red',
      {
        settings: { mistakeMode: MISTAKE_MODES.FREE_FORM },
        trait: { mistakeChance: 0.5 }
      }
    );
    expect(mistakePlay?.isMistake).toBe(true);
    expect(mistakePlay?.card.id).toBe(31);
  });

  it('auto-resolves 4-player bot podium when human wins 1st and logs finished telemetry even on instant exit', () => {
    vi.useFakeTimers();
    const fetchCalls = [];
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      localStorage: {
        getItem: () => null,
        setItem: vi.fn(),
        removeItem: vi.fn()
      }
    });
    vi.stubGlobal('navigator', { webdriver: false });
    vi.stubGlobal(
      'fetch',
      vi.fn((url, init) => {
        fetchCalls.push({ url, body: JSON.parse(init.body) });
        return Promise.resolve({ ok: true, status: 204 });
      })
    );

    const playHumanToFinish = (getSnap, getDeltas, bot) => {
      for (let step = 0; step < 60; step++) {
        const latest = getDeltas()[getDeltas().length - 1];
        const turnId = latest ? latest.turnSeatId : getSnap().turnSeatId;
        const hand = latest ? latest.hand : getSnap().hand;
        if (latest?.actorId === 'human' && latest?.winnerRank != null) return latest.winnerRank;
        if (latest?.over) return latest.podium?.find((p) => p.id === 'human')?.rank ?? null;
        if (!hand.length) return null;
        if (turnId === 'human') {
          if (hand.length === 2) bot.callUno();
          const card = hand.find((c) => c.color !== 'wild') || hand[0];
          bot.playCards({ cardIds: [card.id], wildColor: 'red' });
          const after = getDeltas()[getDeltas().length - 1];
          if (after?.actorId === 'human' && after?.winnerRank != null) return after.winnerRank;
        }
        vi.advanceTimersByTime(1000);
      }
      return null;
    };

    const testSettings = {
      roomSize: 4,
      startingCards: 3,
      turnTimeout: 0,
      mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
      allowTwins: false,
      stackDraw: false,
      skipAfterDrawPenalty: false,
      unoRule: false
    };

    // Case 1: human wins 1st and exits immediately before 850ms podium auto-resolve
    vi.spyOn(Math, 'random').mockReturnValue(0.15);
    let snap1 = null;
    const deltas1 = [];
    const bot1 = createBotMatch({
      settings: testSettings,
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: (s) => {
        snap1 = s;
      },
      onDelta: (delta) => deltas1.push(delta),
      onUno: () => {},
      onRejected: () => {}
    });

    const rank1 = playHumanToFinish(() => snap1, () => deltas1, bot1);
    expect(rank1).toBeGreaterThanOrEqual(1);
    expect(rank1).toBeLessThanOrEqual(3);
    stopBotMatch();
    const endImmediate = fetchCalls.find((c) => c.body.type === 'bot_match_end')?.body;
    expect(endImmediate).toMatchObject({
      finished: true,
      humanWon: rank1 === 1,
      rank: rank1,
      endReason: 'player_finished'
    });
    expect(endImmediate.durationSec).toBeGreaterThanOrEqual(1);

    // Case 2: waiting 850ms after human finishes auto-resolves full 4-player podium
    fetchCalls.length = 0;
    let snap2 = null;
    const deltas2 = [];
    const bot2 = createBotMatch({
      settings: testSettings,
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: (s) => {
        snap2 = s;
      },
      onDelta: (delta) => deltas2.push(delta),
      onUno: () => {},
      onRejected: () => {}
    });

    const rank2 = playHumanToFinish(() => snap2, () => deltas2, bot2);
    expect(rank2).toBeGreaterThanOrEqual(1);
    expect(rank2).toBeLessThanOrEqual(3);
    expect(deltas2[deltas2.length - 1].over).toBe(false);
    vi.advanceTimersByTime(850);
    const finalDelta = deltas2[deltas2.length - 1];
    expect(finalDelta.over).toBe(true);
    expect(finalDelta.podium).toHaveLength(4);
    expect(finalDelta.podium.find((p) => p.id === 'human')?.rank).toBe(rank2);
    const endPodium = fetchCalls.find((c) => c.body.type === 'bot_match_end')?.body;
    expect(endPodium).toMatchObject({
      finished: true,
      humanWon: rank2 === 1,
      rank: rank2,
      endReason: 'podium'
    });
    vi.unstubAllGlobals();
  });

  it('recovers after a free-form bot bounce and disposes tallyer cleanly', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.01);

    let snapshot = null;
    const deltas = [];
    const bot = createBotMatch({
      settings: {
        roomSize: 2,
        startingCards: 7,
        turnTimeout: 0,
        mistakeMode: MISTAKE_MODES.FREE_FORM
      },
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: (s) => {
        snapshot = s;
      },
      onDelta: (delta) => deltas.push(delta),
      onUno: () => {},
      onRejected: () => {}
    });

    // advance long enough for bots to take turns and bounce without stalling
    for (let i = 0; i < 12; i++) {
      const turnId = deltas[deltas.length - 1]?.turnSeatId ?? snapshot?.turnSeatId;
      if (turnId === 'human') {
        bot.draw();
        if (deltas[deltas.length - 1]?.turnSeatId === 'human') bot.pass();
      }
      vi.advanceTimersByTime(2500);
    }

    const botMoves = deltas.filter((d) => d.actorId === 'bot_1');
    expect(botMoves.length).toBeGreaterThanOrEqual(2);

    const countBeforeDispose = deltas.length;
    bot.dispose();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(15_000);
    expect(deltas.length).toBe(countBeforeDispose);
  });

  it('strictly blocks mistakes when allowMistake is false and handles FULL_FREEDOM draw-then-pass without looping', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const hand = [
      { id: 30, color: 'red', value: '5' },
      { id: 31, color: 'blue', value: '9' },
      { id: 32, color: 'green', value: '4' }
    ];
    const top = { id: 29, color: 'red', value: '6' };

    const safeFreeForm = pickBotPlay(hand, top, 'red', {
      allowMistake: false,
      settings: { mistakeMode: MISTAKE_MODES.FREE_FORM },
      trait: { mistakeChance: 1 }
    });
    expect(safeFreeForm?.isMistake).toBeFalsy();
    expect(safeFreeForm?.card.id).toBe(30);

    const safeStrict = pickBotPlay(
      [
        { id: 1, color: 'red', value: '9' },
        { id: 2, color: 'red', value: '2' }
      ],
      top,
      'red',
      {
        allowMistake: false,
        settings: { mistakeMode: MISTAKE_MODES.STRICT },
        trait: { mistakeChance: 1 }
      }
    );
    expect(safeStrict?.card.id).toBe(1);

    let snapshot = null;
    const deltas = [];
    const bot = createBotMatch({
      settings: {
        roomSize: 2,
        startingCards: 4,
        turnTimeout: 0,
        mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
        unoRule: false
      },
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: (s) => {
        snapshot = s;
      },
      onDelta: (d) => deltas.push(d),
      onUno: () => {},
      onRejected: () => {}
    });

    for (let i = 0; i < 40; i++) {
      const last = deltas[deltas.length - 1];
      if (last?.over) break;
      const turnId = last?.turnSeatId ?? snapshot?.turnSeatId;
      if (turnId === 'human') {
        const res = bot.draw();
        const afterDraw = deltas[deltas.length - 1];
        if (!afterDraw?.over && afterDraw?.turnSeatId === 'human') bot.pass();
        void res;
      }
      vi.advanceTimersByTime(3000);
    }

    let consecutiveBotDraws = 0;
    let maxConsecutiveBotDraws = 0;
    for (const d of deltas) {
      if (d.actorId === 'bot_1' && d.kind === 'draw' && d.pendingDraw === 0) {
        consecutiveBotDraws += 1;
        if (consecutiveBotDraws > maxConsecutiveBotDraws) {
          maxConsecutiveBotDraws = consecutiveBotDraws;
        }
      } else {
        consecutiveBotDraws = 0;
      }
    }
    expect(maxConsecutiveBotDraws).toBeLessThanOrEqual(1);
    bot.dispose();
  });

  it('exposes hasDrawn, getDirection, getTurnSeq and returns a turn-advance delta on empty-shoe draw', () => {
    const seats = [
      { id: 'p1', name: 'A', avatarConfig: {} },
      { id: 'p2', name: 'B', avatarConfig: {} }
    ];
    const match = createUnoMatchState(
      seats,
      { startingCards: 1, turnTimeout: 0, mistakeMode: MISTAKE_MODES.STRICT },
      { startSeatId: 'p1' }
    );
    expect(match.hasDrawn()).toBe(false);
    expect(match.getDirection()).toBe(1);
    expect(match.getTurnSeq()).toBe(1);

    const d = match.draw('p1');
    expect(d).toBeTruthy();
    if (match.getTurnSeatId() === 'p1') {
      expect(match.hasDrawn()).toBe(true);
      const p = match.pass('p1');
      expect(p?.kind).toBe('pass');
      expect(match.hasDrawn()).toBe(false);
      expect(match.getTurnSeq()).toBe(2);
    }
    match.dispose();
  });
});
