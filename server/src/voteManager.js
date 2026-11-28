import { LIMITS, MISTAKE_MODES } from '@uno/shared';

export function createVoteManager({ onVoteState, onKickPassed, onPenaltyPassed }) {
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
      kind: vote.kind,
      targetId: vote.targetId,
      targetName: vote.targetName,
      yesIds: [...vote.yesIds],
      noIds: [...vote.noIds],
      totalActive: vote.totalActive,
      needed: vote.needed,
      expiresAt: vote.expiresAt
    };
  }

  function clearVote(code, applyCooldown = false) {
    const vote = votes.get(code);
    if (!vote) return;
    clearTimeout(vote.timer);
    if (applyCooldown && vote.kind === 'kick') {
      getCooldownMap(code).set(vote.targetId, Date.now() + LIMITS.VOTE_COOLDOWN_MS);
    }
    votes.delete(code);
  }

  function clearRoom(code) {
    clearVote(code, false);
    cooldowns.delete(code);
  }

  function startVote(room, initiatorId, targetId, rawKind = 'kick') {
    if (!room || room.status !== 'playing' || !room.match) return { error: 'Not in match' };
    if (initiatorId === targetId) return { error: 'Cannot kick self' };
    if (votes.has(room.code)) return { error: 'Vote already active' };

    const kind = rawKind === 'penalty' ? 'penalty' : 'kick';
    if (kind === 'penalty' && room.settings?.mistakeMode !== MISTAKE_MODES.FULL_FREEDOM) {
      return { error: 'Penalty vote disabled' };
    }

    const activeIds = room.match.getActivePlayerIds();
    if (!activeIds.includes(initiatorId) || !activeIds.includes(targetId)) {
      return { error: 'Player not active' };
    }

    if (kind === 'kick') {
      const cdUntil = getCooldownMap(room.code).get(targetId) || 0;
      if (Date.now() < cdUntil) return { error: 'Target on cooldown' };
    }

    const target = room.seats.find((s) => s.id === targetId);
    const totalActive = activeIds.length;
    const basePool = kind === 'penalty' ? Math.max(1, totalActive - 1) : totalActive;
    const needed = Math.floor(basePool * LIMITS.VOTE_THRESHOLD) + 1;

    const vote = {
      kind,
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
      if (kind === 'penalty') onPenaltyPassed?.(room.code, targetId);
      else onKickPassed?.(room.code, targetId);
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
      const targetId = vote.targetId;
      const kind = vote.kind;
      clearVote(room.code, false);
      onVoteState(room.code, null);
      if (kind === 'penalty') onPenaltyPassed?.(room.code, targetId);
      else onKickPassed?.(room.code, targetId);
      return;
    }

    const votersPool = vote.kind === 'penalty' ? vote.totalActive - 1 : vote.totalActive;
    const maxPossibleYes = votersPool - vote.noIds.size;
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
