import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMITS, MISTAKE_MODES } from '@uno/shared';
import { createVoteManager } from '../server/src/voteManager.js';

function makeRoom(mistakeMode = MISTAKE_MODES.FREE_FORM, count = 3) {
  const activeIds = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  return {
    code: 'ABCDE',
    status: 'playing',
    settings: { mistakeMode },
    seats: activeIds.map((id, i) => ({ id, name: `P${i + 1}` })),
    match: {
      getActivePlayerIds: () => activeIds
    }
  };
}

describe('voteManager', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('passes kick at >= 50% majority (2/4, 2/3), resets 20s timer on new yes vote, supports multi-target & retract, and rejects self-kick', () => {
    vi.useFakeTimers();
    const onVoteState = vi.fn();
    const onKickPassed = vi.fn();
    const vm = createVoteManager({ onVoteState, onKickPassed });
    const room3 = makeRoom(MISTAKE_MODES.FREE_FORM, 3);

    expect(vm.startVote(room3, 'p1', 'p1').error).toBe('Cannot kick self');
    expect(vm.startVote(room3, 'p1', 'p3').ok).toBe(true);
    expect(onVoteState).toHaveBeenLastCalledWith(
      'ABCDE',
      expect.objectContaining({ targetId: 'p3', yesIds: ['p1'], totalActive: 3, needed: 2 })
    );

    // target cannot vote on own kick
    vm.castVote(room3, 'p3', true);
    expect(onKickPassed).not.toHaveBeenCalled();

    // retracting sole vote clears active vote without cooldown
    expect(vm.startVote(room3, 'p1', 'p3').retracted).toBe(true);
    expect(vm.getActiveVote('ABCDE')).toBeNull();
    expect(vm.startVote(room3, 'p1', 'p3').ok).toBe(true);

    // passing at 2/3
    vm.castVote(room3, 'p2', true);
    expect(onKickPassed).toHaveBeenCalledWith('ABCDE', 'p3');
    expect(vm.getActiveVote('ABCDE')).toBeNull();

    // 4-player: >= 50% needs 2/4; 6-player needs 3/6 and resets 20s timer on 2nd yes vote
    const room6 = makeRoom(MISTAKE_MODES.FREE_FORM, 6);
    expect(vm.startVote(room6, 'p1', 'p6').ok).toBe(true);
    const firstExp = vm.getActiveVote('ABCDE').expiresAt;

    vi.advanceTimersByTime(15000);
    // p2 clicks X on p6 -> joins vote and resets 20s timer
    expect(vm.startVote(room6, 'p2', 'p6').ok).toBe(true);
    const resetExp = vm.getActiveVote('ABCDE').expiresAt;
    expect(resetExp).toBe(firstExp + 15000);

    // p4 starts an independent concurrent kick vote on p5
    expect(vm.startVote(room6, 'p4', 'p5').ok).toBe(true);
    expect(vm.getActiveVote('ABCDE').votes).toHaveLength(2);

    // 10s later (25s after initial vote, 10s after reset), p6 vote is still alive
    vi.advanceTimersByTime(10000);
    expect(vm.getActiveVote('ABCDE').votes.some((v) => v.targetId === 'p6')).toBe(true);

    // p3 votes yes on p6 -> 3/6 (50%) kicks p6 immediately
    vm.castVote(room6, 'p3', true, 'p6', 'kick');
    expect(onKickPassed).toHaveBeenLastCalledWith('ABCDE', 'p6');
  });

  it('expires after 20s and enforces 60s target cooldown', () => {
    vi.useFakeTimers();
    const onVoteState = vi.fn();
    const vm = createVoteManager({ onVoteState, onKickPassed: vi.fn() });
    const room = makeRoom();

    expect(vm.startVote(room, 'p1', 'p3').ok).toBe(true);
    vi.advanceTimersByTime(LIMITS.VOTE_WINDOW_MS);
    expect(vm.getActiveVote('ABCDE')).toBeNull();

    expect(vm.startVote(room, 'p2', 'p3').error).toBe('Target on cooldown');
    vi.advanceTimersByTime(LIMITS.VOTE_COOLDOWN_MS);
    expect(vm.startVote(room, 'p2', 'p3').ok).toBe(true);
  });

  it('supports table penalty votes in Full Freedom mode', () => {
    const onPenaltyPassed = vi.fn();
    const vm = createVoteManager({
      onVoteState: vi.fn(),
      onKickPassed: vi.fn(),
      onPenaltyPassed
    });
    const freeRoom = makeRoom(MISTAKE_MODES.FREE_FORM);
    expect(vm.startVote(freeRoom, 'p1', 'p3', 'penalty').error).toBe('Penalty vote disabled');

    const freedomRoom = makeRoom(MISTAKE_MODES.FULL_FREEDOM);
    expect(vm.startVote(freedomRoom, 'p1', 'p3', 'penalty').ok).toBe(true);
    vm.castVote(freedomRoom, 'p2', true);
    expect(onPenaltyPassed).toHaveBeenCalledWith('ABCDE', 'p3');
  });
});
