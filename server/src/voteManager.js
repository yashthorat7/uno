import { LIMITS, MISTAKE_MODES } from '@uno/shared';

export function createVoteManager({ onVoteState, onKickPassed, onPenaltyPassed }) {
  const votesByRoom = new Map();
  const cooldowns = new Map();

  function getRoomVotes(code) {
    let map = votesByRoom.get(code);
    if (!map) {
      map = new Map();
      votesByRoom.set(code, map);
    }
    return map;
  }

  function getCooldownMap(code) {
    let map = cooldowns.get(code);
    if (!map) {
      map = new Map();
      cooldowns.set(code, map);
    }
    return map;
  }

  function voteKey(kind, targetId) {
    return `${kind}:${targetId}`;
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

  function serializeRoomVoteState(code) {
    const map = votesByRoom.get(code);
    if (!map || map.size === 0) return null;
    const list = [...map.values()].map(serializeVote);
    return {
      ...list[0],
      votes: list
    };
  }

  function emitRoomState(code) {
    onVoteState?.(code, serializeRoomVoteState(code));
  }

  function clearVoteEntry(code, key, applyCooldown = false) {
    const map = votesByRoom.get(code);
    if (!map) return;
    const vote = map.get(key);
    if (!vote) return;
    clearTimeout(vote.timer);
    if (applyCooldown && vote.kind === 'kick') {
      getCooldownMap(code).set(vote.targetId, Date.now() + LIMITS.VOTE_COOLDOWN_MS);
    }
    map.delete(key);
    if (map.size === 0) votesByRoom.delete(code);
  }

  function clearRoom(code) {
    const map = votesByRoom.get(code);
    if (map) {
      for (const vote of map.values()) clearTimeout(vote.timer);
      votesByRoom.delete(code);
    }
    cooldowns.delete(code);
  }

  function scheduleExpiry(code, key, vote) {
    clearTimeout(vote.timer);
    vote.expiresAt = Date.now() + LIMITS.VOTE_WINDOW_MS;
    vote.timer = setTimeout(() => {
      clearVoteEntry(code, key, true);
      emitRoomState(code);
    }, LIMITS.VOTE_WINDOW_MS);
  }

  function resolveVotePassed(code, key, kind, targetId) {
    clearVoteEntry(code, key, false);
    emitRoomState(code);
    if (kind === 'penalty') onPenaltyPassed?.(code, targetId);
    else onKickPassed?.(code, targetId);
  }

  function computeNeeded(kind, totalActive) {
    if (kind === 'penalty') {
      const basePool = Math.max(1, totalActive - 1);
      return Math.floor(basePool * LIMITS.VOTE_THRESHOLD) + 1;
    }
    // >= 50% of active players, requiring at least 2 votes so 1v1 cannot solo-kick
    return Math.max(2, Math.ceil(totalActive * LIMITS.VOTE_THRESHOLD));
  }

  function getHumanActiveIds(room, activeIds) {
    const botIds = new Set((room?.seats || []).filter((s) => s.isBot).map((s) => s.id));
    return activeIds.filter((id) => !botIds.has(id));
  }

  function startVote(room, initiatorId, targetId, rawKind = 'kick') {
    if (!room || room.status !== 'playing' || !room.match) return { error: 'Not in match' };
    if (initiatorId === targetId) return { error: 'Cannot kick self' };

    const kind = rawKind === 'penalty' ? 'penalty' : 'kick';
    if (kind === 'penalty' && room.settings?.mistakeMode !== MISTAKE_MODES.FULL_FREEDOM) {
      return { error: 'Penalty vote disabled' };
    }

    const initiator = room.seats.find((s) => s.id === initiatorId);
    if (initiator?.isBot) return { error: 'Cannot vote' };

    const activeIds = room.match.getActivePlayerIds();
    if (!activeIds.includes(initiatorId) || !activeIds.includes(targetId)) {
      return { error: 'Player not active' };
    }

    const target = room.seats.find((s) => s.id === targetId);
    if (kind === 'kick' && target?.isBot) return { error: 'Cannot kick bot' };

    const key = voteKey(kind, targetId);
    const roomVotes = getRoomVotes(room.code);
    const existing = roomVotes.get(key);
    if (existing) {
      if (kind === 'kick' && existing.yesIds.has(initiatorId)) {
        existing.yesIds.delete(initiatorId);
        if (existing.yesIds.size === 0) {
          clearVoteEntry(room.code, key, false);
          emitRoomState(room.code);
        } else {
          emitRoomState(room.code);
        }
        return { ok: true, retracted: true };
      }
      return castVote(room, initiatorId, true, targetId, kind);
    }

    if (kind === 'kick') {
      const cdUntil = getCooldownMap(room.code).get(targetId) || 0;
      if (Date.now() < cdUntil) return { error: 'Target on cooldown' };
    }

    const humanActiveIds = getHumanActiveIds(room, activeIds);
    const totalActive = kind === 'kick' ? humanActiveIds.length : activeIds.length;
    const needed = computeNeeded(kind, totalActive);

    const vote = {
      kind,
      targetId,
      targetName: target?.name || 'Player',
      yesIds: new Set([initiatorId]),
      noIds: new Set(),
      totalActive,
      needed,
      expiresAt: 0,
      timer: null
    };

    roomVotes.set(key, vote);

    if (vote.yesIds.size >= vote.needed) {
      resolveVotePassed(room.code, key, kind, targetId);
      return { ok: true };
    }

    scheduleExpiry(room.code, key, vote);
    emitRoomState(room.code);
    return { ok: true };
  }

  function findVoteEntry(code, targetId = null, rawKind = null) {
    const map = votesByRoom.get(code);
    if (!map || map.size === 0) return null;
    if (targetId) {
      const kind = rawKind === 'penalty' ? 'penalty' : 'kick';
      const key = voteKey(kind, targetId);
      const vote = map.get(key);
      return vote ? { key, vote } : null;
    }
    const first = map.entries().next().value;
    return first ? { key: first[0], vote: first[1] } : null;
  }

  function castVote(room, voterId, approve, targetId = null, rawKind = null) {
    if (!room) return { error: 'No room' };
    const found = findVoteEntry(room.code, targetId, rawKind);
    if (!found) return { error: 'No active vote' };
    const { key, vote } = found;

    const voter = room.seats.find((s) => s.id === voterId);
    if (voter?.isBot) return { error: 'Cannot vote' };

    const activeIds = room.match ? room.match.getActivePlayerIds() : [];
    if (!activeIds.includes(voterId) || voterId === vote.targetId) {
      return { error: 'Cannot vote' };
    }

    if (approve) {
      const isNewYes = !vote.yesIds.has(voterId);
      vote.yesIds.add(voterId);
      vote.noIds.delete(voterId);

      if (vote.yesIds.size >= vote.needed) {
        resolveVotePassed(room.code, key, vote.kind, vote.targetId);
        return { ok: true };
      }
      if (isNewYes) scheduleExpiry(room.code, key, vote);
    } else {
      vote.noIds.add(voterId);
      vote.yesIds.delete(voterId);
      const votersPool = vote.kind === 'penalty' ? vote.totalActive - 1 : vote.totalActive;
      if (votersPool - vote.noIds.size < vote.needed) {
        clearVoteEntry(room.code, key, true);
        emitRoomState(room.code);
        return { ok: true };
      }
    }

    emitRoomState(room.code);
    return { ok: true };
  }

  return {
    startVote,
    castVote,
    clearRoom,
    getActiveVote: (code) => serializeRoomVoteState(code)
  };
}
