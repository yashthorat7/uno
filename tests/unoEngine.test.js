import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ROOM_SETTINGS,
  MISTAKE_MODES,
  canTwinMerge,
  createShoe,
  getHistoryLimit,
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
    expect(createShoe(2, 5)).toHaveLength(108);
    expect(createShoe(5, 7)).toHaveLength(108);
    expect(createShoe(6, 7)).toHaveLength(216);
    expect(createShoe(8, 10)).toHaveLength(216);
    expect(createShoe(10, 15)).toHaveLength(216);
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

  it('draws, passes turn, and penalizes false UNO calls when hand size is not 2 or off-turn', () => {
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

    const falseUno = match.callUno('p2');
    expect(falseUno?.kind).toBe('uno_penalty');
    expect(falseUno?.drawnCount).toBe(2);
    expect(falseUno?.historyEntry?.reason).toBe('false_uno');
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

  it('validates twin-merge eligibility on identical non-wild cards including special cards', () => {
    expect(
      canTwinMerge({ id: 1, color: 'red', value: '5' }, { id: 2, color: 'red', value: '5' })
    ).toBe(true);
    expect(
      canTwinMerge({ id: 1, color: 'red', value: 'skip' }, { id: 2, color: 'red', value: 'skip' })
    ).toBe(true);
    expect(
      canTwinMerge(
        { id: 1, color: 'blue', value: 'reverse' },
        { id: 2, color: 'blue', value: 'reverse' }
      )
    ).toBe(true);
    expect(
      canTwinMerge({ id: 1, color: 'green', value: '+2' }, { id: 2, color: 'green', value: '+2' })
    ).toBe(true);
    expect(
      canTwinMerge({ id: 1, color: 'red', value: '+2' }, { id: 2, color: 'blue', value: '+2' })
    ).toBe(false);
    expect(
      canTwinMerge({ id: 1, color: 'wild', value: 'wild' }, { id: 2, color: 'wild', value: 'wild' })
    ).toBe(false);
    expect(
      canTwinMerge(
        { id: 1, color: 'wild', value: 'wild4' },
        { id: 2, color: 'wild', value: 'wild4' }
      )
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

    // p1 vulnerable without UNO call
    const play1 = match.playCards('p1', { cardIds: [901], wildColor: 'red' });
    expect(play1.status).toBe('ok');
    expect(play1.pendingDraw).toBe(4);
    expect(play1.turnSeatId).toBe('p2');
    expect(match.getHand('p1')).toHaveLength(1);
    expect(match.getUnoVulnerableId()).toBe('p1');

    // cannot pass while facing +4 stack
    expect(match.pass('p2')).toBeNull();

    // post-throw UNO at 1 card makes p1 safe before another player throws
    const lateUno = match.callUno('p1');
    expect(lateUno?.kind).toBe('uno');
    expect(match.getUnoVulnerableId()).toBeNull();
    expect(match.getPostTurnUnoId()).toBeNull();
    expect(match.catchUno('p2')).toBeNull();

    // p2 stacks +4 and forgets UNO
    const play2 = match.playCards('p2', { cardIds: [903], wildColor: 'blue' });
    expect(play2.pendingDraw).toBe(8);
    expect(play2.turnSeatId).toBe('p3');
    expect(match.getHand('p2')).toHaveLength(1);
    expect(match.getUnoVulnerableId()).toBe('p2');

    // p3 catches p2 for +2 penalty
    const caught = match.catchUno('p3');
    expect(caught?.kind).toBe('uno_penalty');
    expect(caught?.actorId).toBe('p2');
    expect(caught?.drawnCount).toBe(2);
    expect(match.getHand('p2')).toHaveLength(3);
    expect(match.getUnoVulnerableId()).toBeNull();

    // drawing +8 stack leaves turn on victim in Free-Form
    const drewStack = match.draw('p3');
    expect(drewStack?.drawnCount).toBe(8);
    expect(drewStack?.pendingDraw).toBe(0);
    expect(drewStack?.hasDrawn).toBe(true);
    expect(drewStack?.turnSeatId).toBe('p3');
    expect(match.getHand('p3')).toHaveLength(10);

    match.dispose();
  });

  it('rejects +2/wild4 cross-stacking and applies 2+pendingDraw bounce penalty in Free-Form', () => {
    const match = createUnoMatch(
      SEATS,
      {
        ...DEFAULT_ROOM_SETTINGS,
        mistakeMode: MISTAKE_MODES.FREE_FORM,
        skipAfterDrawPenalty: true,
        turnTimeout: 0
      },
      { startSeatId: 'p1' }
    );
    const top = match.getSnapshotFor('p1').discardTop;
    const activeColor = top.color === 'wild' ? 'red' : top.color;

    const p1Hand = match.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 801, color: activeColor, value: '+2' },
      { id: 802, color: 'blue', value: '5' }
    );
    const p2Hand = match.getHand('p2');
    p2Hand.length = 0;
    p2Hand.push(
      { id: 803, color: 'wild', value: 'wild4' },
      { id: 804, color: 'green', value: '4' }
    );

    const p1Play = match.playCards('p1', { cardIds: [801] });
    expect(p1Play.status).toBe('ok');
    expect(p1Play.pendingDraw).toBe(2);
    expect(p1Play.turnSeatId).toBe('p2');

    // wild4 on +2 bounces with +4 total
    const p2Bounce = match.playCards('p2', { cardIds: [803], wildColor: 'red' });
    expect(p2Bounce.status).toBe('bounce');
    expect(p2Bounce.drawnCount).toBe(4);
    expect(p2Bounce.pendingDraw).toBe(0);
    expect(p2Bounce.hasDrawn).toBe(false);
    expect(p2Bounce.turnSeatId).toBe('p3');
    expect(p2Bounce.card).toEqual({ id: 803, color: 'wild', value: 'wild4' });
    expect(p2Bounce.historyEntry).toMatchObject({
      action: 'wrong',
      color: 'wild',
      value: 'wild4',
      penalty: '+4'
    });
    expect(match.getHand('p2')).toHaveLength(6);

    const p3Hand = match.getHand('p3');
    p3Hand.length = 0;
    p3Hand.push(
      { id: 810, color: 'wild', value: 'wild4' },
      { id: 811, color: 'red', value: '1' }
    );
    const p1NextHand = match.getHand('p1');
    p1NextHand.length = 0;
    p1NextHand.push(
      { id: 812, color: 'blue', value: '5' },
      { id: 813, color: 'blue', value: '5' },
      { id: 814, color: 'green', value: '9' }
    );

    const p3Play = match.playCards('p3', { cardIds: [810], wildColor: 'blue' });
    expect(p3Play.status).toBe('ok');
    expect(p3Play.pendingDraw).toBe(4);
    expect(p3Play.turnSeatId).toBe('p1');

    // twin on +4 stack bounces both cards and logs revealed twin +6
    const p1Bounce = match.playCards('p1', { cardIds: [812, 813] });
    expect(p1Bounce.status).toBe('bounce');
    expect(p1Bounce.drawnCount).toBe(6);
    expect(p1Bounce.cards).toEqual([
      { id: 812, color: 'blue', value: '5' },
      { id: 813, color: 'blue', value: '5' }
    ]);
    expect(p1Bounce.historyEntry).toMatchObject({
      action: 'wrong',
      color: 'blue',
      value: '5',
      twinCount: 2,
      stackPenalty: 4,
      penalty: '+6'
    });
    match.dispose();
  });

  it('allows playing any legal card in hand after drawing 1 card', () => {
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const snap = match.getSnapshotFor('p1');
    const legalColor = snap.activeColor === 'wild' ? 'red' : snap.activeColor;
    const p1Hand = match.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 701, color: legalColor, value: '3' },
      { id: 702, color: legalColor, value: '9' }
    );

    const drawRes = match.draw('p1');
    expect(drawRes.kind).toBe('draw');
    expect(drawRes.hasDrawn).toBe(true);
    expect(drawRes.turnSeatId).toBe('p1');

    // play existing hand card, not drawn card
    const playRes = match.playCards('p1', { cardIds: [701] });
    expect(playRes.status).toBe('ok');
    expect(playRes.hasDrawn).toBe(false);
    expect(playRes.turnSeatId).toBe('p2');
    match.dispose();
  });

  it('aligns authoritative discardAngle to thrower seat angle +/- 1-5 deg and clones snapshot hand', () => {
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, turnTimeout: 0 },
      { startSeatId: 'p1', rng: () => 0.75 }
    );
    const snap0 = match.getSnapshotFor('p1');
    expect(snap0.discardAngle).toBe(0);
    expect(snap0.circleRotation).toBeCloseTo(0.75 * Math.PI * 2, 5);
    expect(snap0.discardVisuals).toHaveLength(1);
    expect(snap0.hand).not.toBe(match.getHand('p1'));

    const wrapDiff = (a, b) => {
      let d = a - b;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    };

    const minRad = (1 * Math.PI) / 180;
    const maxRad = (5 * Math.PI) / 180;
    const c1 = { id: 901, color: 'red', value: '5' };
    match.getHand('p1').push(c1);
    const r1 = match.playCards('p1', { cardIds: [c1.id] });
    expect(r1.status).toBe('ok');
    const p1Diff = wrapDiff(r1.discardAngle, snap0.circleRotation);
    expect(Math.abs(p1Diff)).toBeGreaterThanOrEqual(minRad - 1e-6);
    expect(Math.abs(p1Diff)).toBeLessThanOrEqual(maxRad + 1e-6);
    expect(Math.abs(r1.discardOx)).toBeLessThanOrEqual(0.018);
    expect(Math.abs(r1.discardOz)).toBeLessThanOrEqual(0.018);

    const c2 = { id: 902, color: 'blue', value: '6' };
    match.getHand('p2').push(c2);
    const r2 = match.playCards('p2', { cardIds: [c2.id] });
    expect(r2.status).toBe('ok');
    const p2SeatAngle = snap0.circleRotation - (1 / SEATS.length) * Math.PI * 2;
    const p2Diff = wrapDiff(r2.discardAngle, p2SeatAngle);
    expect(Math.abs(p2Diff)).toBeGreaterThanOrEqual(minRad - 1e-6);
    expect(Math.abs(p2Diff)).toBeLessThanOrEqual(maxRad + 1e-6);

    const snapAfter = match.getSnapshotFor('p1');
    expect(snapAfter.discardAngle).toBe(r2.discardAngle);
    expect(snapAfter.discardVisuals).toHaveLength(3);
    match.dispose();
  });

  it('reports removedSeatId, removedCardCount, and preserves fixed slots on removePlayer', () => {
    const seats6 = Array.from({ length: 6 }, (_, i) => ({
      id: `p${i + 1}`,
      name: `P${i + 1}`,
      avatarConfig: {}
    }));
    const match = createUnoMatch(seats6, { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 0 });
    const countBefore = match.getHand('p3').length;
    const rem = match.removePlayer('p3');
    expect(rem.removedSeatId).toBe('p3');
    expect(rem.removedCardCount).toBe(countBefore);
    expect(rem.removedSlot).toBe(2);
    expect(rem.totalSeats).toBe(6);

    const snap = match.getSnapshotFor('p1');
    expect(snap.totalSeats).toBe(6);
    expect(snap.mySlot).toBe(0);
    expect(snap.opponents.map((o) => [o.id, o.slot])).toEqual([
      ['p2', 1],
      ['p4', 3],
      ['p5', 4],
      ['p6', 5]
    ]);
    match.dispose();
  });

  it('scales stored history length as player count times 3', () => {
    expect(getHistoryLimit(2)).toBe(6);
    expect(getHistoryLimit(4)).toBe(12);
    expect(getHistoryLimit(10)).toBe(30);

    const seats2 = SEATS.slice(0, 2);
    const match2 = createUnoMatch(
      seats2,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    for (let i = 0; i < 10; i++) {
      const actor = match2.getTurnSeatId();
      match2.draw(actor);
      match2.pass(actor);
    }
    expect(match2.getSnapshotFor('p1').history).toHaveLength(6);
    match2.dispose();
  });

  it('penalizes false UNO at >2 cards, enforces failed UNO after draw+pass or draw+play, and catches missed UNO on skip', () => {
    const seats2 = SEATS.slice(0, 2);
    const match = createUnoMatch(
      seats2,
      { ...DEFAULT_ROOM_SETTINGS, startingCards: 4, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );

    const earlyUno = match.callUno('p1');
    expect(earlyUno?.kind).toBe('uno_penalty');
    expect(earlyUno?.historyEntry?.reason).toBe('false_uno');
    expect(match.getHand('p1')).toHaveLength(6);

    const matchPass = createUnoMatch(
      seats2,
      { ...DEFAULT_ROOM_SETTINGS, startingCards: 2, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const validPre = matchPass.callUno('p1');
    expect(validPre?.kind).toBe('uno');

    matchPass.draw('p1');
    const passPen = matchPass.pass('p1');
    expect(passPen?.kind).toBe('uno_penalty');
    expect(passPen?.drawnCount).toBe(2);
    expect(passPen?.historyEntry?.reason).toBe('failed_uno');
    expect(matchPass.getHand('p1')).toHaveLength(5);

    // 1 card -> draw to 2 -> must call UNO again before throwing
    const matchRedraw = createUnoMatch(
      seats2,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, startingCards: 2, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    expect(matchRedraw.callUno('p1')?.kind).toBe('uno');
    const p1First = matchRedraw.getHand('p1')[0];
    matchRedraw.playCards('p1', { cardIds: [p1First.id], wildColor: 'red' });
    expect(matchRedraw.getHand('p1')).toHaveLength(1);
    expect(matchRedraw.getUnoVulnerableId()).toBeNull();

    matchRedraw.pass('p2');
    matchRedraw.draw('p2');
    matchRedraw.pass('p2');

    matchRedraw.draw('p1');
    expect(matchRedraw.getHand('p1')).toHaveLength(2);
    expect(matchRedraw.isUnoCalled('p1')).toBe(false);
    const p1Redrawn = matchRedraw.getHand('p1')[1];
    matchRedraw.playCards('p1', { cardIds: [p1Redrawn.id], wildColor: 'red' });
    expect(matchRedraw.getUnoVulnerableId()).toBe('p1');

    // 2 cards with skip -> still must call UNO even though turn returns to self
    const matchSkip = createUnoMatch(
      seats2,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, startingCards: 2, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const p1SkipHand = matchSkip.getHand('p1');
    p1SkipHand[0].color = 'red';
    p1SkipHand[0].value = 'skip';
    const skipRes = matchSkip.playCards('p1', { cardIds: [p1SkipHand[0].id] });
    expect(skipRes.turnSeatId).toBe('p1');
    expect(matchSkip.getUnoVulnerableId()).toBe('p1');
    const caughtSkip = matchSkip.catchUno('p2');
    expect(caughtSkip?.kind).toBe('uno_penalty');
    expect(caughtSkip?.historyEntry?.catcherName).toBe('Two');
    expect(matchSkip.getHand('p1')).toHaveLength(3);

    const matchStackUno = createUnoMatch(
      seats2,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, startingCards: 2, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const p1Cards = matchStackUno.getHand('p1');
    const p1Play = p1Cards[0];
    p1Play.color = 'wild';
    p1Play.value = 'wild4';
    matchStackUno.playCards('p1', { cardIds: [p1Play.id], wildColor: 'red' });

    const preUnoP2 = matchStackUno.callUno('p2');
    expect(preUnoP2?.kind).toBe('uno');
    expect(matchStackUno.getHand('p2')).toHaveLength(2);

    const penRes = matchStackUno.draw('p2');
    expect(penRes?.kind).toBe('uno_penalty');
    expect(penRes?.drawnCount).toBe(6);
    expect(matchStackUno.getHand('p2')).toHaveLength(8);
    expect(penRes?.historyEntry?.reason).toBe('failed_uno');
    expect(penRes?.extraHistoryEntries?.[0]).toMatchObject({ action: 'drew', value: '+4' });

    match.dispose();
    matchPass.dispose();
    matchRedraw.dispose();
    matchSkip.dispose();
    matchStackUno.dispose();
  });

  it('logs playerId, turnSeq, unoSafe, winnerRank, non-stack victim draw, removal, and rename migration', () => {
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, stackDraw: false, startingCards: 3, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const top = match.getSnapshotFor('p1').discardTop;
    const activeColor = top.color === 'wild' ? 'red' : top.color;

    const p1Hand = match.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 951, color: activeColor, value: '+2' },
      { id: 952, color: activeColor, value: '4' }
    );

    expect(match.callUno('p1')?.kind).toBe('uno');
    const play1 = match.playCards('p1', { cardIds: [951] });
    expect(play1.status).toBe('ok');
    expect(play1.historyEntry).toMatchObject({
      playerId: 'p2',
      action: 'penalty',
      value: '+2',
      reason: 'card_draw',
      byPlayer: 'One'
    });
    expect(play1.extraHistoryEntries?.[0]).toMatchObject({
      playerId: 'p1',
      action: 'played',
      value: '+2',
      unoSafe: true
    });

    const p2Hand = match.getHand('p2');
    p2Hand.length = 0;
    p2Hand.push({ id: 953, color: activeColor, value: '9' });
    const winPlay = match.playCards('p2', { cardIds: [953] });
    expect(winPlay.winnerRank).toBe(1);
    expect(winPlay.historyEntry).toMatchObject({
      playerId: 'p2',
      action: 'played',
      value: '9',
      winnerRank: 1
    });

    const rem = match.removePlayer('p2', 'kicked');
    expect(rem.historyEntry).toMatchObject({
      playerId: 'p2',
      player: 'Two',
      action: 'kicked'
    });

    expect(match.renamePlayer('p1', 'p1_renamed')).toBe(true);
    const snap = match.getSnapshotFor('p1_renamed');
    expect(snap.history.some((h) => h.playerId === 'p1_renamed')).toBe(true);
    expect(snap.history.some((h) => h.playerId === 'p1')).toBe(false);

    match.dispose();
  });

  it('applies twin special card effects for skip, reverse, and +2', () => {
    const fourSeats = [
      ...SEATS,
      { id: 'p4', name: 'Four', slot: 3, isHost: false, ready: true, connected: true }
    ];
    const match = createUnoMatch(
      fourSeats,
      { ...DEFAULT_ROOM_SETTINGS, stackDraw: true, startingCards: 6, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const activeColor = match.getSnapshotFor('p1').activeColor;

    const p1Hand = match.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 961, color: activeColor, value: 'skip' },
      { id: 962, color: activeColor, value: 'skip' },
      { id: 963, color: activeColor, value: 'reverse' },
      { id: 964, color: activeColor, value: 'reverse' },
      { id: 965, color: activeColor, value: '+2' },
      { id: 966, color: activeColor, value: '+2' }
    );

    // twin skip skips two seats (p2 and p3 -> p4)
    const skipRes = match.playCards('p1', { cardIds: [961, 962] });
    expect(skipRes.status).toBe('ok');
    expect(skipRes.twinCount).toBe(2);
    expect(skipRes.turnSeatId).toBe('p4');

    const p4Hand = match.getHand('p4');
    p4Hand.length = 0;
    p4Hand.push(
      { id: 967, color: activeColor, value: 'reverse' },
      { id: 968, color: activeColor, value: 'reverse' }
    );

    // twin reverse flips direction twice (stays +1 -> p1)
    const revRes = match.playCards('p4', { cardIds: [967, 968] });
    expect(revRes.status).toBe('ok');
    expect(revRes.direction).toBe(1);
    expect(revRes.turnSeatId).toBe('p1');

    // twin +2 adds +4 to pendingDraw when stackDraw is enabled
    const plus2Res = match.playCards('p1', { cardIds: [965, 966] });
    expect(plus2Res.status).toBe('ok');
    expect(plus2Res.pendingDraw).toBe(4);
    expect(plus2Res.turnSeatId).toBe('p2');
    match.dispose();

    // twin +2 without stackDraw deals 4 cards to victim and skips them
    const noStack = createUnoMatch(
      fourSeats,
      { ...DEFAULT_ROOM_SETTINGS, stackDraw: false, startingCards: 4, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const nsColor = noStack.getSnapshotFor('p1').activeColor;
    const nsHand = noStack.getHand('p1');
    nsHand.length = 0;
    nsHand.push(
      { id: 971, color: nsColor, value: '+2' },
      { id: 972, color: nsColor, value: '+2' },
      { id: 973, color: nsColor, value: '1' }
    );
    const nsRes = noStack.playCards('p1', { cardIds: [971, 972] });
    expect(nsRes.status).toBe('ok');
    expect(nsRes.victimId).toBe('p2');
    expect(nsRes.victimDrawnCount).toBe(4);
    expect(nsRes.turnSeatId).toBe('p2');
    noStack.dispose();
  });

  it('allows repeat UNO call at 2 cards after cooldown and blocks after catch or play', () => {
    vi.useFakeTimers();
    const match = createUnoMatch(
      SEATS.slice(0, 2),
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, startingCards: 2, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );

    expect(match.callUno('p1')?.kind).toBe('uno');
    // rapid repeat is rate-limited
    expect(match.callUno('p1')).toBeNull();

    vi.advanceTimersByTime(2100);
    expect(match.callUno('p1')?.kind).toBe('uno');

    const card = match.getHand('p1')[0];
    match.playCards('p1', { cardIds: [card.id], wildColor: 'red' });
    expect(match.getHand('p1')).toHaveLength(1);
    expect(match.callUno('p1')).toBeNull();

    match.dispose();
    vi.useRealTimers();
  });

  it('keeps post-throw UNO and Caught active across draws, passes, timeouts, and stack draws until another card is thrown', () => {
    vi.useFakeTimers();
    const onTurnTimeout = vi.fn();
    const match = createUnoMatch(
      SEATS,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FREE_FORM, startingCards: 3, turnTimeout: 15 },
      { onTurnTimeout, startSeatId: 'p1' }
    );

    const startColor = match.getSnapshotFor('p1').activeColor;
    const altColor = startColor === 'red' ? 'blue' : 'red';

    const p1Hand = match.getHand('p1');
    const p2Hand = match.getHand('p2');
    const p3Hand = match.getHand('p3');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 981, color: startColor, value: '1' },
      { id: 982, color: startColor, value: '+2' }
    );
    p2Hand.length = 0;
    p2Hand.push(
      { id: 983, color: altColor, value: '4' },
      { id: 984, color: altColor, value: '5' }
    );
    p3Hand.length = 0;
    p3Hand.push(
      { id: 985, color: 'green', value: '6' },
      { id: 986, color: 'green', value: '7' },
      { id: 987, color: startColor, value: '8' }
    );

    // off-turn player calling UNO at 2 cards receives false_uno +2 penalty
    const offTurnUno = match.callUno('p2');
    expect(offTurnUno?.kind).toBe('uno_penalty');
    expect(offTurnUno?.historyEntry?.reason).toBe('false_uno');
    expect(match.getHand('p2')).toHaveLength(4);
    p2Hand.splice(2, 2);

    // p1 plays +2 down to 1 card without pre-throw UNO
    const play1 = match.playCards('p1', { cardIds: [982] });
    expect(play1.status).toBe('ok');
    expect(play1.turnSeatId).toBe('p2');
    expect(play1.pendingDraw).toBe(2);
    expect(play1.postTurnUnoId).toBe('p1');
    expect(play1.unoVulnerableId).toBe('p1');

    // p2 draws the +2 stack without throwing -> p1 stays UNO-callable and catchable
    const p2StackDraw = match.draw('p2');
    expect(p2StackDraw.drawnCount).toBe(2);
    expect(p2StackDraw.turnSeatId).toBe('p2');
    expect(match.getPostTurnUnoId()).toBe('p1');
    expect(match.getUnoVulnerableId()).toBe('p1');

    // p2 passes immediately after collecting +2 stack -> p1 stays UNO-callable and catchable
    expect(p2StackDraw.hasDrawn).toBe(true);
    expect(p2StackDraw.postTurnUnoId).toBe('p1');
    expect(p2StackDraw.unoVulnerableId).toBe('p1');
    const p2Pass = match.pass('p2');
    expect(p2Pass.turnSeatId).toBe('p3');
    expect(p2Pass.postTurnUnoId).toBe('p1');
    expect(p2Pass.unoVulnerableId).toBe('p1');

    match.draw('p3');
    match.pass('p3');

    // p1 draws 1 (now 2 cards) and passes -> p1 clears own 1-card vulnerability
    match.draw('p1');
    expect(match.getUnoVulnerableId()).toBeNull();
    expect(match.getPostTurnUnoId()).toBeNull();
    match.pass('p1');

    // p2 draws+passes, then p3 plays down to 1 card without UNO
    const p3Count = match.getHand('p3').length;
    p3Hand.splice(
      0,
      p3Count,
      { id: 988, color: startColor, value: '9' },
      { id: 989, color: startColor, value: '2' }
    );
    p2Hand.splice(
      0,
      p2Hand.length,
      { id: 990, color: altColor, value: '3' },
      { id: 995, color: 'yellow', value: '7' }
    );
    match.draw('p2');
    match.pass('p2');

    const p3Play = match.playCards('p3', { cardIds: [988] });
    expect(p3Play.postTurnUnoId).toBe('p3');
    expect(p3Play.unoVulnerableId).toBe('p3');

    // p1 times out -> no card thrown, so p3 stays UNO-callable and catchable
    vi.advanceTimersByTime(15000);
    expect(onTurnTimeout).toHaveBeenCalledTimes(1);
    expect(match.getPostTurnUnoId()).toBe('p3');
    expect(match.getUnoVulnerableId()).toBe('p3');

    // p2 bounces illegally -> still no card thrown into center pile, so p3 stays active
    const bounceRes = match.playCards('p2', { cardIds: [990] });
    expect(bounceRes.status).toBe('bounce');
    expect(match.getPostTurnUnoId()).toBe('p3');
    expect(match.getUnoVulnerableId()).toBe('p3');

    // p3 calls post-turn UNO -> becomes safe, cannot be caught or spammed again
    expect(match.callUno('p3')?.kind).toBe('uno');
    expect(match.getUnoVulnerableId()).toBeNull();
    expect(match.getPostTurnUnoId()).toBeNull();
    expect(match.catchUno('p1')).toBeNull();
    expect(match.callUno('p3')).toBeNull();

    // p2 plays a card to 1 without UNO, then p1 actually throws a card -> clears p2's window
    p2Hand.splice(
      0,
      p2Hand.length,
      { id: 996, color: startColor, value: '4' },
      { id: 997, color: altColor, value: '6' }
    );
    const p2Play = match.playCards('p2', { cardIds: [996] });
    expect(p2Play.status).toBe('ok');
    expect(p2Play.unoVulnerableId).toBe('p2');
    expect(p2Play.postTurnUnoId).toBe('p2');

    // p3 draws & passes, then p1 throws a card into the center pile -> clears p2's Caught window
    match.draw('p3');
    match.pass('p3');
    const p1PlayCard = { id: 998, color: startColor, value: '4' };
    match.getHand('p1').push(p1PlayCard);
    const p1Throw = match.playCards('p1', { cardIds: [p1PlayCard.id] });
    expect(p1Throw.status).toBe('ok');
    expect(match.getUnoVulnerableId()).toBeNull();
    expect(match.getPostTurnUnoId()).toBeNull();
    expect(match.catchUno('p3')).toBeNull();

    match.dispose();
  });

  it('adds +2 false UNO penalty on top of +4 stack when bouncing in Free-Form', () => {
    const match = createUnoMatch(
      SEATS.slice(0, 2),
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FREE_FORM, startingCards: 3, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const p1Hand = match.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 991, color: 'wild', value: 'wild4' },
      { id: 992, color: 'red', value: '3' }
    );
    const p2Hand = match.getHand('p2');
    p2Hand.length = 0;
    p2Hand.push(
      { id: 993, color: 'blue', value: '5' },
      { id: 994, color: 'green', value: '7' }
    );

    match.playCards('p1', { cardIds: [991], wildColor: 'red' });
    expect(match.callUno('p2')?.kind).toBe('uno');

    const bounceRes = match.playCards('p2', { cardIds: [993] });
    expect(bounceRes.status).toBe('bounce');
    expect(bounceRes.drawnCount).toBe(8);
    expect(match.getHand('p2')).toHaveLength(10);
    expect(bounceRes.historyEntry).toMatchObject({
      action: 'wrong',
      penalty: '+8',
      stackPenalty: 4,
      reason: 'failed_uno'
    });

    match.dispose();
  });

  it('enforces failed UNO +2 when calling UNO at 2 cards, drawing 1, and throwing 1 back to 2 cards', () => {
    const match = createUnoMatch(
      SEATS.slice(0, 2),
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, startingCards: 2, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    expect(match.callUno('p1')?.kind).toBe('uno');

    const drew = match.draw('p1');
    expect(drew?.kind).toBe('draw');
    expect(match.getHand('p1')).toHaveLength(3);
    expect(match.isUnoCalled('p1')).toBe(true);

    const drawnCard = match.getHand('p1')[2];
    const played = match.playCards('p1', { cardIds: [drawnCard.id], wildColor: 'red' });
    expect(played.status).toBe('ok');
    expect(played.failedUnoCount).toBe(2);
    expect(played.historyEntry).toMatchObject({
      action: 'penalty',
      value: '+2',
      reason: 'failed_uno'
    });
    expect(match.getHand('p1')).toHaveLength(4);
    match.dispose();
  });

  it('keeps turn on caster for 2-player skip/reverse twins and advances turn cleanly when active player is removed', () => {
    const seats2 = SEATS.slice(0, 2);
    const match2 = createUnoMatch(
      seats2,
      { ...DEFAULT_ROOM_SETTINGS, startingCards: 4, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );
    const activeColor = match2.getSnapshotFor('p1').activeColor;
    const p1Hand = match2.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 1001, color: activeColor, value: 'skip' },
      { id: 1002, color: activeColor, value: 'skip' },
      { id: 1003, color: activeColor, value: 'reverse' },
      { id: 1004, color: activeColor, value: 'reverse' },
      { id: 1005, color: activeColor, value: '3' }
    );
    const twinSkip2P = match2.playCards('p1', { cardIds: [1001, 1002] });
    expect(twinSkip2P.status).toBe('ok');
    expect(twinSkip2P.turnSeatId).toBe('p1');

    const twinRev2P = match2.playCards('p1', { cardIds: [1003, 1004] });
    expect(twinRev2P.status).toBe('ok');
    expect(twinRev2P.turnSeatId).toBe('p1');
    match2.dispose();

    const fourSeats = [
      ...SEATS,
      { id: 'p4', name: 'Four', avatarConfig: {} }
    ];
    const remMatch = createUnoMatch(
      fourSeats,
      { ...DEFAULT_ROOM_SETTINGS, turnTimeout: 0 },
      { startSeatId: 'p2' }
    );
    const rem = remMatch.removePlayer('p2', 'kicked');
    expect(rem.turnSeatId).toBe('p3');
    remMatch.dispose();
  });

  it('enforces custom rules: restrictWild4, skipAfterDrawPenalty=false, playDrawnCard=false, drawUntilPlayable, allowTwins=false, and unoRule=false', () => {
    const customMatch = createUnoMatch(
      SEATS,
      {
        ...DEFAULT_ROOM_SETTINGS,
        mistakeMode: MISTAKE_MODES.STRICT,
        restrictWild4: true,
        allowTwins: false,
        stackPlus2: true,
        stackPlus4: false,
        stackPlus4OnPlus2: true,
        skipAfterDrawPenalty: false,
        playDrawnCard: false,
        unoRule: false,
        startingCards: 3,
        turnTimeout: 0
      },
      { startSeatId: 'p1' }
    );
    const color = customMatch.getSnapshotFor('p1').activeColor;
    const alt = color === 'red' ? 'blue' : 'red';

    const p1Hand = customMatch.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push(
      { id: 1101, color, value: '5' },
      { id: 1102, color, value: '5' },
      { id: 1103, color: 'wild', value: 'wild4' }
    );
    // allowTwins=false rejects twin play
    expect(customMatch.playCards('p1', { cardIds: [1101, 1102] }).status).toBe('rejected');
    // restrictWild4=true rejects wild4 when holding matching activeColor
    expect(customMatch.playCards('p1', { cardIds: [1103], wildColor: alt }).status).toBe('rejected');
    // unoRule=false ignores UNO calls
    expect(customMatch.callUno('p1')).toBeNull();

    // playDrawnCard=false ends turn immediately on normal draw
    const d1 = customMatch.draw('p1');
    expect(d1?.kind).toBe('draw');
    expect(d1?.hasDrawn).toBe(false);
    expect(d1?.turnSeatId).toBe('p2');

    // stackPlus4OnPlus2=true allows wild4 on +2, while stackPlus4=false deals immediately and skipAfterDrawPenalty=false keeps p1 turn
    const p2Hand = customMatch.getHand('p2');
    p2Hand.length = 0;
    p2Hand.push({ id: 1104, color, value: '+2' }, { id: 1105, color: alt, value: '9' });
    const p2Play = customMatch.playCards('p2', { cardIds: [1104] });
    expect(p2Play.pendingDraw).toBe(2);
    expect(p2Play.turnSeatId).toBe('p3');

    const p3Hand = customMatch.getHand('p3');
    p3Hand.length = 0;
    p3Hand.push({ id: 1106, color: 'wild', value: 'wild4' }, { id: 1107, color: alt, value: '7' });
    // wild4 escalates +2 stack when stackPlus4OnPlus2=true; stackPlus4=false deals +6 immediately to p1 and skipAfterDrawPenalty=false keeps p1 turn
    const p3Play = customMatch.playCards('p3', { cardIds: [1106], wildColor: alt });
    expect(p3Play.pendingDraw).toBe(0);
    expect(p3Play.victimId).toBe('p1');
    expect(p3Play.victimDrawnCount).toBe(6);
    expect(p3Play.turnSeatId).toBe('p1');
    expect(p3Play.hasDrawn).toBe(true);
    expect(customMatch.getHand('p1')).toHaveLength(10);
    const p1SkipPass = customMatch.pass('p1');
    expect(p1SkipPass?.kind).toBe('pass');
    expect(p1SkipPass.turnSeatId).toBe('p2');
    customMatch.dispose();

    // stacked draw with skipAfterDrawPenalty=false lets victim keep turn after drawing pendingDraw
    const stackKeepMatch = createUnoMatch(
      SEATS,
      {
        ...DEFAULT_ROOM_SETTINGS,
        mistakeMode: MISTAKE_MODES.STRICT,
        stackPlus2: true,
        skipAfterDrawPenalty: false,
        startingCards: 3,
        turnTimeout: 0
      },
      { startSeatId: 'p1' }
    );
    const skColor = stackKeepMatch.getSnapshotFor('p1').activeColor;
    const skP1 = stackKeepMatch.getHand('p1');
    skP1.length = 0;
    skP1.push({ id: 1151, color: skColor, value: '+2' }, { id: 1152, color: skColor, value: '4' });
    stackKeepMatch.playCards('p1', { cardIds: [1151] });
    const skTake = stackKeepMatch.draw('p2');
    expect(skTake.drawnCount).toBe(2);
    expect(skTake.pendingDraw).toBe(0);
    expect(skTake.turnSeatId).toBe('p2');
    expect(skTake.hasDrawn).toBe(true);
    const skPass = stackKeepMatch.pass('p2');
    expect(skPass?.kind).toBe('pass');
    expect(skPass.turnSeatId).toBe('p3');
    stackKeepMatch.dispose();

    // drawUntilPlayable=true pulls until a legal card is found
    const dupMatch = createUnoMatch(
      SEATS.slice(0, 2),
      {
        ...DEFAULT_ROOM_SETTINGS,
        mistakeMode: MISTAKE_MODES.STRICT,
        drawUntilPlayable: true,
        playDrawnCard: true,
        startingCards: 2,
        turnTimeout: 0
      },
      { startSeatId: 'p1' }
    );
    const dupHand = dupMatch.getHand('p1');
    const top = dupMatch.getTopCard();
    const badColor = top.color === 'red' ? 'blue' : 'red';
    const badVal = top.value === '1' ? '2' : '1';
    dupHand.length = 0;
    dupHand.push({ id: 1201, color: badColor, value: badVal });
    const dupDraw = dupMatch.draw('p1');
    expect(dupDraw?.kind).toBe('draw');
    expect(dupDraw.drawnCount).toBeGreaterThanOrEqual(1);
    expect(dupDraw.turnSeatId).toBe('p1');
    dupMatch.dispose();
  });

  it('keeps winners on podium when leaving and places non-winner leavers last', () => {
    const fourSeats = [
      ...SEATS,
      { id: 'p4', name: 'Four', slot: 3, isHost: false, ready: true, connected: true }
    ];
    const match = createUnoMatch(
      fourSeats,
      { ...DEFAULT_ROOM_SETTINGS, mistakeMode: MISTAKE_MODES.FULL_FREEDOM, turnTimeout: 0 },
      { startSeatId: 'p1' }
    );

    // p2 leaves mid-game without winning
    const midLeave = match.removePlayer('p2', 'left');
    expect(midLeave.over).toBe(false);

    // p1 wins 1st, then leaves before p3 & p4 finish
    const p1Hand = match.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push({ id: 2001, color: match.getActiveColor(), value: '5' });
    const p1Win = match.playCards('p1', { cardIds: [2001] });
    expect(p1Win.winnerRank).toBe(1);
    expect(p1Win.over).toBe(false);

    const winnerEarlyLeave = match.removePlayer('p1', 'left');
    expect(winnerEarlyLeave.historyEntry).toBeNull();
    expect(match.isWinner('p1')).toBe(true);

    // p3 finishes 2nd, ending the match (p4 is 3rd active, p2 is last as leaver)
    const turnId = match.getTurnSeatId();
    const tHand = match.getHand(turnId);
    tHand.length = 0;
    tHand.push({ id: 2002, color: match.getActiveColor(), value: '6' });
    const endRes = match.playCards(turnId, { cardIds: [2002] });
    expect(endRes.over).toBe(true);
    expect(endRes.podium.map((p) => ({ id: p.id, rank: p.rank, left: Boolean(p.left) }))).toEqual([
      { id: 'p1', rank: 1, left: false },
      { id: turnId, rank: 2, left: false },
      { id: turnId === 'p3' ? 'p4' : 'p3', rank: 3, left: false },
      { id: 'p2', rank: 4, left: true }
    ]);

    // winner leaving at the winning board does not alter podium or log left
    const postOverLeave = match.removePlayer('p1', 'left');
    expect(postOverLeave.over).toBe(true);
    expect(postOverLeave.historyEntry).toBeNull();
    expect(postOverLeave.podium).toEqual(endRes.podium);
    match.dispose();
  });

  it('defaults endOnFirstWinner to false and ends 4-player match immediately on first winner', () => {
    expect(DEFAULT_ROOM_SETTINGS.endOnFirstWinner).toBe(false);

    const fourSeats = [
      ...SEATS,
      { id: 'p4', name: 'Four', slot: 3, isHost: false, ready: true, connected: true }
    ];
    const match = createUnoMatch(
      fourSeats,
      {
        ...DEFAULT_ROOM_SETTINGS,
        endOnFirstWinner: true,
        mistakeMode: MISTAKE_MODES.FULL_FREEDOM,
        turnTimeout: 0
      },
      { startSeatId: 'p1' }
    );

    const midLeave = match.removePlayer('p2', 'left');
    expect(midLeave.over).toBe(false);

    const p1Hand = match.getHand('p1');
    p1Hand.length = 0;
    p1Hand.push({ id: 3001, color: match.getActiveColor(), value: '7' });
    const winRes = match.playCards('p1', { cardIds: [3001] });

    expect(winRes.over).toBe(true);
    expect(winRes.winnerRank).toBe(1);
    expect(winRes.podium).toHaveLength(1);
    expect(winRes.podium[0]).toMatchObject({ id: 'p1', name: 'One', rank: 1 });
    expect(winRes.podium[0].left).toBeUndefined();
    match.dispose();
  });
});
