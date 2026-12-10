import { LIMITS } from '../constants.js';

const UNO_REPEAT_COOLDOWN_MS = 2000;

export function createUnoCallTracker({ enabled = true } = {}) {
  const unoCalledBy = new Set();
  const lastUnoAt = new Map();
  let postTurnUnoId = null;
  let unoVulnerableId = null;

  function clearPreCall(id) {
    unoCalledBy.delete(id);
    lastUnoAt.delete(id);
  }

  function clearWindowFor(id) {
    if (unoVulnerableId === id) unoVulnerableId = null;
    if (postTurnUnoId === id) postTurnUnoId = null;
  }

  function clearWindowExcept(id) {
    if (unoVulnerableId && unoVulnerableId !== id) unoVulnerableId = null;
    if (postTurnUnoId && postTurnUnoId !== id) postTurnUnoId = null;
  }

  function clearAllWindows() {
    postTurnUnoId = null;
    unoVulnerableId = null;
  }

  function consumeFailed(playerId, hand, pullCards) {
    if (!enabled || !unoCalledBy.has(playerId)) {
      clearPreCall(playerId);
      return [];
    }
    clearPreCall(playerId);
    if (!hand || hand.length <= 1) return [];
    const pen = pullCards(LIMITS.PENALTY_CARDS);
    hand.push(...pen);
    return pen;
  }

  function resolvePlayEnd(playerId, nextHand, pullCards) {
    if (!enabled) {
      clearPreCall(playerId);
      clearWindowFor(playerId);
      return { wasUnoCalled: false, failedPen: [] };
    }
    const wasUnoCalled = unoCalledBy.has(playerId);
    if (nextHand.length === 1) {
      if (!wasUnoCalled) {
        unoVulnerableId = playerId;
        postTurnUnoId = playerId;
      } else {
        unoVulnerableId = null;
        postTurnUnoId = null;
      }
      clearPreCall(playerId);
      return { wasUnoCalled, failedPen: [] };
    }
    const failedPen = nextHand.length > 1 ? consumeFailed(playerId, nextHand, pullCards) : [];
    clearPreCall(playerId);
    clearWindowFor(playerId);
    return { wasUnoCalled, failedPen };
  }

  function evaluateCall(playerId, hand, turnSeatId, isWinner, isOver) {
    if (!enabled || isOver || isWinner || !hand) return { action: 'ignore' };

    if (hand.length === 1) {
      if (postTurnUnoId === playerId && unoVulnerableId === playerId) {
        unoVulnerableId = null;
        postTurnUnoId = null;
        return { action: 'uno' };
      }
      return { action: 'ignore' };
    }

    if (hand.length === 2 && turnSeatId === playerId) {
      const now = Date.now();
      if (unoCalledBy.has(playerId)) {
        if (now - (lastUnoAt.get(playerId) || 0) < UNO_REPEAT_COOLDOWN_MS) {
          return { action: 'ignore' };
        }
      } else {
        unoCalledBy.add(playerId);
      }
      lastUnoAt.set(playerId, now);
      return { action: 'uno' };
    }

    // prevent double penalty if player already has pending pre-call this turn
    if (unoCalledBy.has(playerId) && turnSeatId === playerId) {
      return { action: 'ignore' };
    }

    return { action: 'false_penalty' };
  }

  function renamePlayer(oldId, newId) {
    if (unoCalledBy.has(oldId)) {
      const prevAt = lastUnoAt.get(oldId);
      clearPreCall(oldId);
      unoCalledBy.add(newId);
      if (prevAt) lastUnoAt.set(newId, prevAt);
    }
    if (postTurnUnoId === oldId) postTurnUnoId = newId;
    if (unoVulnerableId === oldId) unoVulnerableId = newId;
  }

  return {
    isEnabled: () => enabled,
    hasPreCall: (id) => unoCalledBy.has(id),
    isEligible(playerId, hand, turnSeatId, isWinner, isOver) {
      if (!enabled || isOver || isWinner || !hand) return false;
      if (hand.length === 2 && turnSeatId === playerId) return true;
      return hand.length === 1 && postTurnUnoId === playerId && unoVulnerableId === playerId;
    },
    getPostTurnUnoId: () => postTurnUnoId,
    getUnoVulnerableId: () => unoVulnerableId,
    clearPreCall,
    clearWindowFor,
    clearWindowExcept,
    clearAllWindows,
    clearVulnerable: () => {
      unoVulnerableId = null;
    },
    consumeFailed,
    resolvePlayEnd,
    evaluateCall,
    renamePlayer
  };
}
