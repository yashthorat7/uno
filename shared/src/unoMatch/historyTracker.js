import { LIMITS } from '../constants.js';

export function getHistoryLimit(playerCount) {
  const n = Math.max(2, Math.min(LIMITS.MAX_PLAYERS, Number(playerCount) || 2));
  return Math.round(4.5 + 0.75 * n);
}

export function createHistoryTracker(seatOrder, firstCard) {
  const list = [
    {
      id: `h_open_${Date.now()}`,
      player: 'Table',
      playerId: null,
      turnSeq: 0,
      action: 'open',
      color: firstCard.color,
      value: firstCard.value
    }
  ];

  function add(player, action, color, value, extra = {}) {
    const entry = {
      id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      player,
      action,
      color,
      value,
      ...extra
    };
    list.unshift(entry);
    const maxHistory = getHistoryLimit(seatOrder.length);
    if (list.length > maxHistory) list.length = maxHistory;
    return entry;
  }

  function renamePlayer(oldId, newId) {
    for (const entry of list) {
      if (entry.playerId === oldId) entry.playerId = newId;
      if (entry.catcherId === oldId) entry.catcherId = newId;
    }
  }

  return { list, add, renamePlayer };
}
