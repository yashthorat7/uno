import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ROOM_SETTINGS,
  MISTAKE_MODES,
  canTwinMerge,
  createShoe,
  isLegalPlay
} from '@uno/shared';
import { createUnoMatch } from '../server/src/unoEngine.js';

const SEATS = [
  { id: 'p1', name: 'One', avatarConfig: {} },
  { id: 'p2', name: 'Two', avatarConfig: {} },
  { id: 'p3', name: 'Three', avatarConfig: {} }
];

describe('unoEngine & shoe rules', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('scales shoe decks so cards always have draw reserve', () => {
    expect(createShoe(5, 7)).toHaveLength(108);
    expect(createShoe(8, 10)).toHaveLength(216);
    expect(createShoe(10, 15)).toHaveLength(324);
  });

  it('filters hidden hands cleanly per player snapshot', () => {
    const match = createUnoMatch(SEATS, { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 0 }, {});
    const snap1 = match.getSnapshotFor('p1');
    const snap2 = match.getSnapshotFor('p2');

    expect(snap1.hand).toHaveLength(7);
    expect(snap2.hand).toHaveLength(7);
    expect(snap1).not.toHaveProperty('hands');
    expect(snap1.opponents).toHaveLength(2);
    expect(snap1.opponents.every((o) => !('hand' in o) && o.count === 7)).toBe(true);
    match.dispose();
  });

  it('penalizes +2 on illegal Free-Form play, logs wrong card, while Strict rejects', () => {
    const freeMatch = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FREE_FORM, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const snapFree = freeMatch.getSnapshotFor('p1');
    const illegalFree = snapFree.hand.find(
      (c) => !isLegalPlay(c, snapFree.discardTop, snapFree.activeColor)
    );
    if (illegalFree) {
      const res = freeMatch.playCards('p1', { cardIds: [illegalFree.id] });
      expect(res.status).toBe('bounce');
      expect(res.drawnCount).toBe(2);
      expect(res.card).toEqual(illegalFree);
      expect(res.historyEntry).toMatchObject({
        player: 'One',
        action: 'wrong',
        color: illegalFree.color,
        value: illegalFree.value,
        penalty: '+2'
      });
      expect(freeMatch.getHand('p1')).toHaveLength(9);
      expect(freeMatch.getSnapshotFor('p1').turnSeatId).toBe('p1');
    }
    freeMatch.dispose();

    const strictMatch = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.STRICT, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const snapStrict = strictMatch.getSnapshotFor('p1');
    const illegalStrict = snapStrict.hand.find(
      (c) => !isLegalPlay(c, snapStrict.discardTop, snapStrict.activeColor)
    );
    if (illegalStrict) {
      const res = strictMatch.playCards('p1', { cardIds: [illegalStrict.id] });
      expect(res.status).toBe('rejected');
      expect(strictMatch.getHand('p1')).toHaveLength(7);
    }
    strictMatch.dispose();
  });

  it('draws, passes turn, and enforces premature UNO penalty', () => {
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const drawRes = match.draw('p1');
    expect(drawRes.kind).toBe('draw');
    expect(match.getHand('p1')).toHaveLength(8);

    const passRes = match.pass('p1');
    expect(passRes.kind).toBe('pass');
    expect(passRes.turnSeatId).toBe('p2');

    const pen = match.callUno('p2');
    expect(pen.kind).toBe('uno_penalty');
    expect(match.getHand('p2')).toHaveLength(9);
    match.dispose();
  });

  it('auto-draws and advances turn on timeout', () => {
    vi.useFakeTimers();
    const onTurnTimeout = vi.fn();
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 15 },
      { onTurnTimeout, startSeatId: 'p1' }
    );

    vi.advanceTimersByTime(15000);
    expect(onTurnTimeout).toHaveBeenCalledTimes(1);
    const result = onTurnTimeout.mock.calls[0][0];
    expect(result.actorId).toBe('p1');
    expect(result.turnSeatId).toBe('p2');
    expect(match.getHand('p1')).toHaveLength(8);
    match.dispose();
  });

  it('validates twin-merge eligibility on identical non-wild cards', () => {
    expect(
      canTwinMerge({ id: 1, color: 'red', value: '5' }, { id: 2, color: 'red', value: '5' })
    ).toBe(true);
    expect(
      canTwinMerge({ id: 1, color: 'wild', value: 'wild' }, { id: 2, color: 'wild', value: 'wild' })
    ).toBe(false);
    expect(
      canTwinMerge({ id: 1, color: 'red', value: '5' }, { id: 1, color: 'red', value: '5' })
    ).toBe(false);
  });

  it('allows any play, unlimited draws, and table penalty in Full Freedom mode', () => {
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const snap = match.getSnapshotFor('p1');
    const anyCard = snap.hand.find((c) => c.color !== 'wild') || snap.hand[0];

    expect(match.draw('p1').kind).toBe('draw');
    expect(match.draw('p1').turnSeatId).toBe('p1');
    expect(match.getHand('p1')).toHaveLength(9);

    const playRes = match.playCards('p1', { cardIds: [anyCard.id], wildColor: 'red' });
    expect(playRes.status).toBe('ok');

    const penRes = match.applyPenalty('p1');
    expect(penRes.kind).toBe('uno_penalty');
    expect(penRes.drawnCount).toBe(2);
    match.dispose();
  });

  it('migrates player identity cleanly via renamePlayer without losing cards or turn', () => {
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const oldHand = match.getHand('p1');
    expect(match.renamePlayer('p1', 'p1_new')).toBe(true);
    expect(match.getHand('p1_new')).toEqual(oldHand);
    expect(match.getSnapshotFor('p1_new').turnSeatId).toBe('p1_new');
    match.dispose();
  });

  it('randomizes starting seat across all seated players', () => {
    const picked = new Set();
    for (const r of [0.05, 0.45, 0.85]) {
      const m = createUnoMatch(SEATS, { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 0 }, { rng: () => r });
      picked.add(m.getTurnSeatId());
      m.dispose();
    }
    expect(picked).toEqual(new Set(['p1', 'p2', 'p3']));
  });

  it('requires draw-pile resolution on +2/+4 stacks, disallows pass on stack, and handles UNO + Caught window', () => {
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, startingCards: 3, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const snap1 = match.getSnapshotFor('p1');
    const top = snap1.discardTop;

    // set up p1 with 2 cards: a wild4 and a matching card, and p2 with a wild4
    const p1Hand = match.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 901, color: 'wild', value: 'wild4' },
      { id: 902, color: top.color === 'wild' ? 'red' : top.color, value: '1' }
    );
    const p2Hand = match.getHand('p2');
    p2Hand.length = 0;
    p2Hand.push(
      { id: 903, color: 'wild', value: 'wild4' },
      { id: 904, color: 'blue', value: '2' }
    );
    const p3Hand = match.getHand('p3');
    p3Hand.length = 0;
    p3Hand.push(
      { id: 905, color: 'red', value: '7' },
      { id: 906, color: 'green', value: '8' }
    );

    // p1 plays wild4 to drop to 1 card WITHOUT calling UNO -> vulnerable, not auto-penalized
    const play1 = match.playCards('p1', { cardIds: [901], wildColor: 'red' });
    expect(play1.status).toBe('ok');
    expect(play1.pendingDraw).toBe(4);
    expect(play1.turnSeatId).toBe('p2');
    expect(match.getHand('p1')).toHaveLength(1);
    expect(match.getUnoVulnerableId()).toBe('p1');

    // p2 cannot pass while facing +4 stack
    expect(match.pass('p2')).toBeNull();

    // p1 calls UNO before p2 plays or catches -> p1 becomes safe
    const lateUno = match.callUno('p1');
    expect(lateUno?.kind).toBe('uno');
    expect(match.getUnoVulnerableId()).toBeNull();
    expect(match.catchUno('p2')).toBeNull();

    // p2 stacks wild4 -> pendingDraw becomes +8, p2 forgets UNO -> vulnerable!
    const play2 = match.playCards('p2', { cardIds: [903], wildColor: 'blue' });
    expect(play2.pendingDraw).toBe(8);
    expect(play2.turnSeatId).toBe('p3');
    expect(match.getHand('p2')).toHaveLength(1);
    expect(match.getUnoVulnerableId()).toBe('p2');

    // p3 clicks Caught before drawing/playing -> p2 gets +2 penalty
    const caught = match.catchUno('p3');
    expect(caught?.kind).toBe('uno_penalty');
    expect(caught?.actorId).toBe('p2');
    expect(caught?.drawnCount).toBe(2);
    expect(match.getHand('p2')).toHaveLength(3);
    expect(match.getUnoVulnerableId()).toBeNull();

    // p3 draws from draw pile to take the +8 stack -> turn advances cleanly without pass state
    const drewStack = match.draw('p3');
    expect(drewStack?.drawnCount).toBe(8);
    expect(drewStack?.pendingDraw).toBe(0);
    expect(drewStack?.hasDrawn).toBe(false);
    expect(drewStack?.turnSeatId).toBe('p1');
    expect(match.getHand('p3')).toHaveLength(10);

    match.dispose();
  });
});
