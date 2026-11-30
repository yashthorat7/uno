import { afterEach, describe, expect, it, vi } from 'vitest';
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
});
