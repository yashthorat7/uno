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
});
