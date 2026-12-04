import { sanitizeAvatarConfig } from './avatarSchema.js';
import {
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  MISTAKE_MODES,
  SEATING_MODES,
  TURN_TIMEOUTS
} from './constants.js';

export function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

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

export function sanitizeRoomSettings(
  raw = {},
  current = DEFAULT_ROOM_SETTINGS,
  minRoomSize = LIMITS.MIN_PLAYERS
) {
  const base = current || DEFAULT_ROOM_SETTINGS;
  const roomSize =
    raw.roomSize !== undefined
      ? clampInt(
          raw.roomSize,
          Math.max(LIMITS.MIN_PLAYERS, minRoomSize),
          LIMITS.MAX_PLAYERS,
          base.roomSize
        )
      : Math.max(LIMITS.MIN_PLAYERS, minRoomSize, base.roomSize);

  const seatingMode = Object.values(SEATING_MODES).includes(raw.seatingMode)
    ? raw.seatingMode
    : base.seatingMode;
  const mistakeMode = Object.values(MISTAKE_MODES).includes(raw.mistakeMode)
    ? raw.mistakeMode
    : base.mistakeMode;
  const startingCards = clampInt(
    raw.startingCards ?? base.startingCards,
    LIMITS.MIN_STARTING_CARDS,
    LIMITS.MAX_STARTING_CARDS,
    base.startingCards
  );
  const turnTimeout = TURN_TIMEOUTS.includes(Number(raw.turnTimeout))
    ? Number(raw.turnTimeout)
    : base.turnTimeout;
  const voiceCall = raw.voiceCall !== undefined ? Boolean(raw.voiceCall) : base.voiceCall;

  return {
    ...base,
    roomSize,
    seatingMode,
    mistakeMode,
    startingCards,
    turnTimeout,
    stackDraw: true,
    voiceCall
  };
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
  connected = true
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
    ...(isBot ? { isBot: true } : {}),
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
    avatarConfig: seat.avatarConfig
  };
}

export function findNextHostSeat(seats) {
  return seats.find((s) => s.connected !== false) || seats[0] || null;
}
