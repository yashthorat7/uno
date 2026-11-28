import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMITS, MISTAKE_MODES } from '@uno/shared';
import { createVoteManager } from '../server/src/voteManager.js';

function makeRoom(mistakeMode = MISTAKE_MODES.FREE_FORM) {
  const activeIds = ['p1', 'p2', 'p3'];
  return {
    code: 'ABCDE',
    status: 'playing',
    settings: { mistakeMode },
    seats: [
      { id: 'p1', name: 'One' },
      { id: 'p2', name: 'Two' },
      { id: 'p3', name: 'Three' }
    ],
    match: {
      getActivePlayerIds: () => activeIds
    }
  };
}

describe('voteManager', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('passes kick on strict >50% majority and rejects self-kick', () => {
    const onVoteState = vi.fn();
    const onKickPassed = vi.fn();
    const vm = createVoteManager({ onVoteState, onKickPassed });
    const room = makeRoom();

    expect(vm.startVote(room, 'p1', 'p1').error).toBe('Cannot kick self');
    expect(vm.startVote(room, 'p1', 'p3').ok).toBe(true);
    expect(onVoteState).toHaveBeenLastCalledWith(
      'ABCDE',
      expect.objectContaining({ targetId: 'p3', yesIds: ['p1'], totalActive: 3 })
    );

    vm.castVote(room, 'p3', true);
    expect(onKickPassed).not.toHaveBeenCalled();

    vm.castVote(room, 'p2', true);
    expect(onKickPassed).toHaveBeenCalledWith('ABCDE', 'p3');
    expect(vm.getActiveVote('ABCDE')).toBeNull();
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
