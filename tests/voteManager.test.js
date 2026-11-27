import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '@uno/shared';
import { createVoteManager } from '../server/src/voteManager.js';

function makeRoom() {
  const activeIds = ['p1', 'p2', 'p3'];
  return {
    code: 'ABCDE',
    status: 'playing',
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
});
