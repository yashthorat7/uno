import {
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  MISTAKE_MODES,
  SEATING_MODES,
  TURN_TIMEOUTS,
  sanitizeAvatarConfig,
  shuffleCards
} from '@uno/shared';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeName(name) {
  const clean = String(name || '')
    .trim()
    .slice(0, LIMITS.NAME_MAX_LEN);
  return clean || 'Player';
}

function sanitizeLiveSettings(raw = {}, current = DEFAULT_ROOM_SETTINGS) {
  const mistakeMode = Object.values(MISTAKE_MODES).includes(raw.mistakeMode)
    ? raw.mistakeMode
    : current.mistakeMode;
  const startingCards = clampInt(
    raw.startingCards ?? current.startingCards,
    LIMITS.MIN_STARTING_CARDS,
    LIMITS.MAX_STARTING_CARDS,
    current.startingCards
  );
  const turnTimeout = TURN_TIMEOUTS.includes(Number(raw.turnTimeout))
    ? Number(raw.turnTimeout)
    : current.turnTimeout;

  return {
    ...current,
    mistakeMode,
    startingCards,
    turnTimeout,
    stackDraw: raw.stackDraw !== undefined ? Boolean(raw.stackDraw) : current.stackDraw,
    drawUntilPlayable:
      raw.drawUntilPlayable !== undefined
        ? Boolean(raw.drawUntilPlayable)
        : current.drawUntilPlayable
  };
}

export function createRoomManager() {
  const rooms = new Map();
  const socketIndex = new Map();

  function generateCode() {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < LIMITS.ROOM_CODE_LEN; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return `R${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  function serializeRoom(room) {
    return {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      settings: room.settings,
      seats: room.seats.map((s) => ({
        id: s.id,
        name: s.name,
        ready: s.ready,
        isHost: s.isHost,
        avatarConfig: s.avatarConfig
      }))
    };
  }

  function getActiveRooms() {
    const list = [];
    for (const room of rooms.values()) {
      if (room.status !== 'lobby') continue;
      if (room.seats.length >= room.settings.roomSize) continue;
      const host = room.seats.find((s) => s.id === room.hostId) || room.seats[0];
      list.push({
        code: room.code,
        hostName: host?.name || 'Host',
        playerCount: room.seats.length,
        roomSize: room.settings.roomSize,
        seatingMode: room.settings.seatingMode
      });
    }
    return list;
  }

  function getRoomBySocket(socketId) {
    const ref = socketIndex.get(socketId);
    if (!ref) return null;
    const room = rooms.get(ref.code);
    if (!room) return null;
    return { room, playerId: ref.playerId };
  }

  function createRoom(socketId, playerInfo, rawSettings = {}) {
    const code = generateCode();
    const roomSize = clampInt(
      rawSettings.roomSize ?? DEFAULT_ROOM_SETTINGS.roomSize,
      LIMITS.MIN_PLAYERS,
      LIMITS.MAX_PLAYERS,
      DEFAULT_ROOM_SETTINGS.roomSize
    );
    const seatingMode = Object.values(SEATING_MODES).includes(rawSettings.seatingMode)
      ? rawSettings.seatingMode
      : DEFAULT_ROOM_SETTINGS.seatingMode;

    const settings = sanitizeLiveSettings(rawSettings, {
      ...DEFAULT_ROOM_SETTINGS,
      roomSize,
      seatingMode
    });

    const playerId = playerInfo.id || socketId;
    const hostSeat = {
      id: playerId,
      socketId,
      name: sanitizeName(playerInfo.name),
      ready: true,
      isHost: true,
      avatarConfig: sanitizeAvatarConfig(playerInfo.avatarConfig)
    };

    const room = {
      code,
      hostId: playerId,
      status: 'lobby',
      settings,
      seats: [hostSeat],
      match: null
    };

    rooms.set(code, room);
    socketIndex.set(socketId, { code, playerId });
    return room;
  }

  function joinRoom(socketId, playerInfo, rawCode) {
    const code = String(rawCode || '')
      .trim()
      .toUpperCase();
    const room = rooms.get(code);
    if (!room) return { error: 'Room not found' };

    const playerId = playerInfo.id || socketId;
    const existing = room.seats.find((s) => s.id === playerId);
    if (existing) {
      socketIndex.delete(existing.socketId);
      existing.socketId = socketId;
      existing.name = sanitizeName(playerInfo.name);
      existing.avatarConfig = sanitizeAvatarConfig(playerInfo.avatarConfig);
      socketIndex.set(socketId, { code, playerId });
      return { room, reconnected: true };
    }

    if (room.status !== 'lobby') return { error: 'Match in progress' };
    if (room.seats.length >= room.settings.roomSize) return { error: 'Room full' };

    room.seats.push({
      id: playerId,
      socketId,
      name: sanitizeName(playerInfo.name),
      ready: false,
      isHost: false,
      avatarConfig: sanitizeAvatarConfig(playerInfo.avatarConfig)
    });

    socketIndex.set(socketId, { code, playerId });
    return { room, reconnected: false };
  }

  function removePlayerFromRoom(room, playerId) {
    const idx = room.seats.findIndex((s) => s.id === playerId);
    if (idx < 0) return { empty: room.seats.length === 0 };
    const [removed] = room.seats.splice(idx, 1);
    if (removed?.socketId) socketIndex.delete(removed.socketId);

    if (room.seats.length === 0) {
      rooms.delete(room.code);
      return { empty: true, removed };
    }

    if (room.hostId === playerId) {
      room.hostId = room.seats[0].id;
      room.seats[0].isHost = true;
      room.seats[0].ready = true;
    }

    return { empty: false, removed };
  }

  function leaveRoom(socketId) {
    const ref = socketIndex.get(socketId);
    if (!ref) return null;
    socketIndex.delete(socketId);
    const room = rooms.get(ref.code);
    if (!room) return null;
    const res = removePlayerFromRoom(room, ref.playerId);
    return { room, playerId: ref.playerId, ...res };
  }

  function updateSettings(socketId, patch) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;
    room.settings = sanitizeLiveSettings(patch, room.settings);
    return room;
  }

  function reorderSeats(socketId, { activeId, overId }) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;
    if (room.settings.seatingMode !== SEATING_MODES.MANUAL) return null;

    const oldIdx = room.seats.findIndex((s) => s.id === activeId);
    const newIdx = room.seats.findIndex((s) => s.id === overId);
    if (oldIdx < 0 || newIdx < 0 || oldIdx === newIdx) return null;
    const [moved] = room.seats.splice(oldIdx, 1);
    room.seats.splice(newIdx, 0, moved);
    return room;
  }

  function toggleReady(socketId) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.status !== 'lobby') return null;
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat || seat.isHost) return null;
    seat.ready = !seat.ready;
    return room;
  }

  function startMatch(socketId) {
    const found = getRoomBySocket(socketId);
    if (!found) return { error: 'Not in room' };
    const { room, playerId } = found;
    if (room.hostId !== playerId) return { error: 'Host only' };
    if (room.status !== 'lobby') return { error: 'Already started' };
    if (room.seats.length < LIMITS.MIN_PLAYERS) return { error: 'Need 2+ players' };
    if (!room.seats.every((s) => s.isHost || s.ready)) return { error: 'Players not ready' };

    if (room.settings.seatingMode === SEATING_MODES.RANDOMIZED) {
      shuffleCards(room.seats);
    }
    room.status = 'playing';
    return { room };
  }

  function returnToLobby(room) {
    room.status = 'lobby';
    room.match = null;
    for (const s of room.seats) {
      s.ready = s.isHost;
    }
    return room;
  }

  return {
    rooms,
    serializeRoom,
    getActiveRooms,
    getRoomBySocket,
    createRoom,
    joinRoom,
    leaveRoom,
    removePlayerFromRoom,
    updateSettings,
    reorderSeats,
    toggleReady,
    startMatch,
    returnToLobby
  };
}
