import { LIMITS } from '@uno/shared';

export function createVoteManager({ onVoteState, onKickPassed }) {
  const votes = new Map();
  const cooldowns = new Map();

  function getCooldownMap(code) {
    let map = cooldowns.get(code);
    if (!map) {
      map = new Map();
      cooldowns.set(code, map);
    }
    return map;
  }

  function serializeVote(vote) {
    if (!vote) return null;
    return {
      targetId: vote.targetId,
      targetName: vote.targetName,
      yesIds: [...vote.yesIds],
      noIds: [...vote.noIds],
      totalActive: vote.totalActive,
      expiresAt: vote.expiresAt
    };
  }

  function clearVote(code, applyCooldown = false) {
    const vote = votes.get(code);
    if (!vote) return;
    clearTimeout(vote.timer);
    if (applyCooldown) {
      getCooldownMap(code).set(vote.targetId, Date.now() + LIMITS.VOTE_COOLDOWN_MS);
    }
    votes.delete(code);
  }

  function clearRoom(code) {
    clearVote(code, false);
    cooldowns.delete(code);
  }

  function startVote(room, initiatorId, targetId) {
    if (!room || room.status !== 'playing' || !room.match) return { error: 'Not in match' };
    if (initiatorId === targetId) return { error: 'Cannot kick self' };
    if (votes.has(room.code)) return { error: 'Vote already active' };

    const activeIds = room.match.getActivePlayerIds();
    if (!activeIds.includes(initiatorId) || !activeIds.includes(targetId)) {
      return { error: 'Player not active' };
    }

    const cdUntil = getCooldownMap(room.code).get(targetId) || 0;
    if (Date.now() < cdUntil) return { error: 'Target on cooldown' };

    const target = room.seats.find((s) => s.id === targetId);
    const totalActive = activeIds.length;
    const needed = Math.floor(totalActive * LIMITS.VOTE_THRESHOLD) + 1;

    const vote = {
      targetId,
      targetName: target?.name || 'Player',
      yesIds: new Set([initiatorId]),
      noIds: new Set(),
      totalActive,
      needed,
      expiresAt: Date.now() + LIMITS.VOTE_WINDOW_MS,
      timer: setTimeout(() => {
        clearVote(room.code, true);
        onVoteState(room.code, null);
      }, LIMITS.VOTE_WINDOW_MS)
    };

    votes.set(room.code, vote);

    if (vote.yesIds.size >= vote.needed) {
      clearVote(room.code, false);
      onVoteState(room.code, null);
      onKickPassed(room.code, targetId);
      return { ok: true };
    }

    onVoteState(room.code, serializeVote(vote));
    return { ok: true };
  }

  function castVote(room, voterId, approve) {
    if (!room) return;
    const vote = votes.get(room.code);
    if (!vote) return;

    const activeIds = room.match ? room.match.getActivePlayerIds() : [];
    if (!activeIds.includes(voterId) || voterId === vote.targetId) return;

    if (approve) {
      vote.yesIds.add(voterId);
      vote.noIds.delete(voterId);
    } else {
      vote.noIds.add(voterId);
      vote.yesIds.delete(voterId);
    }

    if (vote.yesIds.size >= vote.needed) {
      const kickedId = vote.targetId;
      clearVote(room.code, false);
      onVoteState(room.code, null);
      onKickPassed(room.code, kickedId);
      return;
    }

    const maxPossibleYes = vote.totalActive - vote.noIds.size;
    if (maxPossibleYes < vote.needed) {
      clearVote(room.code, true);
      onVoteState(room.code, null);
      return;
    }

    onVoteState(room.code, serializeVote(vote));
  }

  return {
    startVote,
    castVote,
    clearRoom,
    getActiveVote: (code) => serializeVote(votes.get(code))
  };
}
