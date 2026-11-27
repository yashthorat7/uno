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

  it('doubles the shoe when players * startingCards > 75', () => {
    expect(createShoe(5, 7)).toHaveLength(108);
    expect(createShoe(8, 10)).toHaveLength(216);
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

  it('penalizes +2 on illegal Free-Form play while Strict rejects', () => {
    const freeMatch = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FREE_FORM, turnTimeout: 0 },
      {}
    );
    const snapFree = freeMatch.getSnapshotFor('p1');
    const illegalFree = snapFree.hand.find(
      (c) => !isLegalPlay(c, snapFree.discardTop, snapFree.activeColor)
    );
    if (illegalFree) {
      const res = freeMatch.playCards('p1', { cardIds: [illegalFree.id] });
      expect(res.status).toBe('bounce');
      expect(res.drawnCount).toBe(2);
      expect(freeMatch.getHand('p1')).toHaveLength(9);
      expect(freeMatch.getSnapshotFor('p1').turnSeatId).toBe('p1');
    }
    freeMatch.dispose();

    const strictMatch = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.STRICT, turnTimeout: 0 },
      {}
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
    const match = createUnoMatch(SEATS, { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 0 }, {});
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
      { onTurnTimeout }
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
});
