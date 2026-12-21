import { sanitizeAvatarConfig } from './avatarSchema.js';
import { LIMITS } from './constants.js';
import {
  applyGameModePreset,
  clampInt,
  resolveGameMode,
  sanitizeRoomSettings
} from './rules/ruleSchema.js';

export { applyGameModePreset, clampInt, resolveGameMode, sanitizeRoomSettings };

export function normalizeRoomCode(raw, maxLen = LIMITS.ROOM_CODE_LEN) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, maxLen);
}

export function sanitizePlayerName(name, fallback = 'Player') {
  const clean = String(name || '')
    .trim()
    .slice(0, LIMITS.NAME_MAX_LEN);
  return clean || fallback;
}

export function findFirstFreeSlot(seats = [], roomSize = 10) {
  const taken = new Set(
    seats.map((s) => (Number.isInteger(s?.slot) ? s.slot : -1)).filter((n) => n >= 0)
  );
  for (let i = 0; i < roomSize; i += 1) {
    if (!taken.has(i)) return i;
  }
  return seats.length;
}

export function findRandomFreeSlot(seats = [], roomSize = 10, rng = Math.random) {
  const taken = new Set(
    seats.map((s) => (Number.isInteger(s?.slot) ? s.slot : -1)).filter((n) => n >= 0)
  );
  const free = [];
  for (let i = 0; i < roomSize; i += 1) {
    if (!taken.has(i)) free.push(i);
  }
  if (free.length === 0) return seats.length;
  return free[Math.floor(rng() * free.length)];
}

export function normalizeSeatSlots(seats = [], roomSize = 10) {
  const used = new Set();
  const deferred = [];
  for (const seat of seats) {
    if (
      Number.isInteger(seat.slot) &&
      seat.slot >= 0 &&
      seat.slot < roomSize &&
      !used.has(seat.slot)
    ) {
      used.add(seat.slot);
    } else {
      deferred.push(seat);
    }
  }
  let cursor = 0;
  for (const seat of deferred) {
    while (used.has(cursor)) cursor += 1;
    seat.slot = cursor;
    used.add(cursor);
  }
  seats.sort((a, b) => a.slot - b.slot);
  return seats;
}

export function reorderSeatList(seats = [], roomSize = 10, { activeId, overId, toSlot } = {}) {
  if (!activeId) return null;
  const movingIdx = seats.findIndex((s) => s.id === activeId);
  if (movingIdx < 0) return null;

  const movingSlot = Number.isInteger(seats[movingIdx].slot) ? seats[movingIdx].slot : movingIdx;
  let targetSlot = null;

  if (overId !== undefined && overId !== null) {
    const overIdx = seats.findIndex((s) => s.id === overId);
    if (overIdx < 0) return null;
    targetSlot = Number.isInteger(seats[overIdx].slot) ? seats[overIdx].slot : overIdx;
  } else if (Number.isInteger(toSlot) && toSlot >= 0 && toSlot < roomSize) {
    targetSlot = toSlot;
  }

  if (targetSlot === null || targetSlot === movingSlot) return null;

  const next = seats.map((s, idx) => ({
    ...s,
    slot: Number.isInteger(s.slot) ? s.slot : idx
  }));
  const occupant = next.find((s) => s.slot === targetSlot);
  if (occupant) occupant.slot = movingSlot;
  next[movingIdx].slot = targetSlot;
  next.sort((a, b) => a.slot - b.slot);
  return next;
}

export function shuffleSeatList(seats = [], roomSize = 10, rng = Math.random) {
  const totalSlots = Math.max(roomSize, seats.length);
  if (!Array.isArray(seats) || seats.length === 0 || totalSlots < 2) return null;
  const slots = Array.from({ length: totalSlots }, (_, i) => i);
  for (let i = slots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const prevSlots = seats.map((s, idx) => (Number.isInteger(s.slot) ? s.slot : idx));
  const next = seats.map((s, idx) => ({
    ...s,
    slot: slots[idx]
  }));
  if (next.every((s, idx) => s.slot === prevSlots[idx])) {
    if (next.length >= 2) {
      [next[0].slot, next[1].slot] = [next[1].slot, next[0].slot];
    } else {
      next[0].slot = (prevSlots[0] + 1) % totalSlots;
    }
  }
  next.sort((a, b) => a.slot - b.slot);
  return next;
}

export function buildSeatSlots(seats = [], roomSize = 10) {
  const slots = Array.from({ length: roomSize }, () => null);
  const deferred = [];
  for (const seat of seats) {
    if (
      seat &&
      Number.isInteger(seat.slot) &&
      seat.slot >= 0 &&
      seat.slot < roomSize &&
      !slots[seat.slot]
    ) {
      slots[seat.slot] = seat;
    } else if (seat) {
      deferred.push(seat);
    }
  }
  let cursor = 0;
  for (const seat of deferred) {
    while (cursor < roomSize && slots[cursor]) cursor += 1;
    if (cursor < roomSize) slots[cursor] = seat;
  }
  return slots;
}

export function createSeat({
  id,
  socketId = null,
  name,
  nameVersion = 1,
  avatarConfig,
  slot = 0,
  isHost = false,
  isBot = false,
  ready = isHost,
  connected = true,
  hostMuted = false
}) {
  return {
    id,
    socketId,
    connected,
    slot: Number.isInteger(slot) && slot >= 0 ? slot : 0,
    name: sanitizePlayerName(name),
    nameVersion: clampInt(nameVersion, 1, 1_000_000, 1),
    ready: Boolean(ready),
    isHost: Boolean(isHost),
    ...(hostMuted ? { hostMuted: true } : {}),
    isBot: Boolean(isBot),
    avatarConfig: sanitizeAvatarConfig(avatarConfig)
  };
}

export function serializeSeat(seat) {
  return {
    id: seat.id,
    slot: Number.isInteger(seat.slot) ? seat.slot : 0,
    name: seat.name,
    ready: seat.ready,
    isHost: seat.isHost,
    connected: seat.connected !== false,
    ...(seat.hostMuted ? { hostMuted: true } : {}),
    isBot: Boolean(seat.isBot),
    avatarConfig: seat.avatarConfig
  };
}

export function findNextHostSeat(seats) {
  return seats.find((s) => !s.isBot && s.connected !== false) || seats.find((s) => s.connected !== false) || seats[0] || null;
}
