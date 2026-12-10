export function getActivePlayerIds(seatOrder, winners) {
  return seatOrder.filter((id) => !winners.includes(id));
}

export function nextActiveSeat(seatOrder, winners, fromId, steps = 1, dir = 1) {
  const active = getActivePlayerIds(seatOrder, winners);
  if (active.length === 0) return fromId;
  if (active.length === 1) return active[0];
  let idx = seatOrder.indexOf(fromId);
  if (idx < 0) idx = 0;
  let remaining = steps;
  let guard = 0;
  while (remaining > 0 && guard < seatOrder.length * 4) {
    idx = (idx + dir + seatOrder.length) % seatOrder.length;
    if (!winners.includes(seatOrder[idx])) remaining--;
    guard++;
  }
  return seatOrder[idx];
}

export function resolveNextTurnOnRemoval(seatOrder, winners, removedId, dir = 1) {
  const next = nextActiveSeat(seatOrder, winners, removedId, 1, dir);
  if (next && next !== removedId && !winners.includes(next)) return next;
  const remaining = seatOrder.filter((id) => id !== removedId && !winners.includes(id));
  return remaining[0] || null;
}
