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
const EMPTY_ROOM_TTL_MS = 20_000;
const LOBBY_DISCONNECT_GRACE_MS = 2 * 60_000;
const GAME_DISCONNECT_GRACE_MS = 30_000;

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

function sanitizeLiveSettings(
  raw = {},
  current = DEFAULT_ROOM_SETTINGS,
  minRoomSize = LIMITS.MIN_PLAYERS
) {
  const roomSize =
    raw.roomSize !== undefined
      ? clampInt(
          raw.roomSize,
          Math.max(LIMITS.MIN_PLAYERS, minRoomSize),
          LIMITS.MAX_PLAYERS,
          current.roomSize
        )
      : current.roomSize;
  const seatingMode = Object.values(SEATING_MODES).includes(raw.seatingMode)
    ? raw.seatingMode
    : current.seatingMode;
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
  const voiceCall = raw.voiceCall !== undefined ? Boolean(raw.voiceCall) : current.voiceCall;

  return {
    ...current,
    roomSize,
    seatingMode,
    mistakeMode,
    startingCards,
    turnTimeout,
    stackDraw: true,
    drawUntilPlayable: false,
    voiceCall
  };
}

export function createRoomManager({ onRoomExpired: initialOnRoomExpired } = {}) {
  const rooms = new Map();
  const socketIndex = new Map();
  let onRoomExpired = typeof initialOnRoomExpired === 'function' ? initialOnRoomExpired : null;

  function setOnRoomExpired(fn) {
    onRoomExpired = typeof fn === 'function' ? fn : null;
  }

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
    // rooms are secret; never expose codes to non-members
    return [];
  }

  function getRoomBySocket(socketId) {
    const ref = socketIndex.get(socketId);
    if (!ref) return null;
    const room = rooms.get(ref.code);
    if (!room) return null;
    return { room, playerId: ref.playerId };
  }

  function hasConnectedPlayers(room) {
    return room.seats.some((s) => s.connected !== false);
  }

  function clearEmptyTimer(room) {
    if (room.emptyTimer) {
      clearTimeout(room.emptyTimer);
      room.emptyTimer = null;
    }
  }

  function clearDisconnectTimer(room, playerId) {
    const t = room.disconnectTimers?.get(playerId);
    if (t) {
      clearTimeout(t);
      room.disconnectTimers.delete(playerId);
    }
  }

  function disposeRoom(room) {
    clearEmptyTimer(room);
    if (room.disconnectTimers) {
      for (const t of room.disconnectTimers.values()) clearTimeout(t);
      room.disconnectTimers.clear();
    }
    for (const s of room.seats) {
      if (s.socketId) socketIndex.delete(s.socketId);
    }
    room.seats.length = 0;
    rooms.delete(room.code);
  }

  function expireRoom(room) {
    disposeRoom(room);
    onRoomExpired?.(room);
  }

  function scheduleEmptyRoomCleanup(room) {
    if (room.emptyTimer || !rooms.has(room.code)) return;
    room.emptyTimer = setTimeout(() => {
      room.emptyTimer = null;
      if (!rooms.has(room.code) || hasConnectedPlayers(room)) return;
      expireRoom(room);
    }, EMPTY_ROOM_TTL_MS);
    room.emptyTimer.unref?.();
  }

  function createRoom(socketId, playerInfo, rawSettings = {}) {
    const playerId = playerInfo.id || socketId;
    for (const oldRoom of [...rooms.values()]) {
      if (
        oldRoom.status === 'lobby' &&
        oldRoom.creatorId === playerId &&
        !hasConnectedPlayers(oldRoom)
      ) {
        expireRoom(oldRoom);
      }
    }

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
      seatingMode,
      voiceCall: Boolean(rawSettings.voiceCall)
    });

    const hostKey =
      String(playerInfo.hostKey || '')
        .trim()
        .slice(0, 64) || null;
    const hostSeat = {
      id: playerId,
      socketId,
      connected: true,
      name: sanitizeName(playerInfo.name),
      ready: true,
      isHost: true,
      avatarConfig: sanitizeAvatarConfig(playerInfo.avatarConfig)
    };

    const room = {
      code,
      hostId: playerId,
      creatorId: playerId,
      hostKey,
      status: 'lobby',
      settings,
      seats: [hostSeat],
      match: null,
      emptyTimer: null,
      disconnectTimers: new Map()
    };

    rooms.set(code, room);
    socketIndex.set(socketId, { code, playerId });
    return room;
  }

  function restoreCreatorAsHost(room, playerId) {
    room.hostId = playerId;
    room.creatorId = playerId;
    for (const s of room.seats) {
      s.isHost = s.id === playerId;
      if (s.isHost) s.ready = true;
    }
  }

  function joinRoom(socketId, playerInfo, rawCode) {
    const code = String(rawCode || '')
      .trim()
      .toUpperCase();
    const room = rooms.get(code);
    if (!room) return { error: 'Room not found' };

    const playerId = playerInfo.id || socketId;
    const hostKey =
      String(playerInfo.hostKey || '')
        .trim()
        .slice(0, 64) || null;

    let existing = room.seats.find((s) => s.id === playerId);
    if (!existing && hostKey && room.hostKey && hostKey === room.hostKey) {
      const creatorSeat = room.seats.find((s) => s.id === room.creatorId);
      if (creatorSeat && creatorSeat.connected === false) {
        clearDisconnectTimer(room, creatorSeat.id);
        if (creatorSeat.socketId) socketIndex.delete(creatorSeat.socketId);
        const oldCreatorId = creatorSeat.id;
        creatorSeat.id = playerId;
        room.creatorId = playerId;
        if (room.hostId === oldCreatorId) room.hostId = playerId;
        room.match?.renamePlayer?.(oldCreatorId, playerId);
        existing = creatorSeat;
      }
    }

    if (existing) {
      clearEmptyTimer(room);
      clearDisconnectTimer(room, existing.id);
      if (existing.socketId) socketIndex.delete(existing.socketId);
      existing.socketId = socketId;
      existing.connected = true;
      existing.name = sanitizeName(playerInfo.name);
      existing.avatarConfig = sanitizeAvatarConfig(playerInfo.avatarConfig);
      if (
        room.status === 'lobby' &&
        existing.id === room.creatorId &&
        room.hostId !== existing.id
      ) {
        restoreCreatorAsHost(room, existing.id);
      }
      socketIndex.set(socketId, { code, playerId: existing.id });
      return { room, reconnected: true };
    }

    if (room.status !== 'lobby') return { error: 'Match in progress' };
    if (room.seats.length >= room.settings.roomSize) return { error: 'Room full' };

    clearEmptyTimer(room);

    const creatorPresent = room.seats.some((s) => s.id === room.creatorId);
    const isReturningCreator =
      playerId === room.creatorId ||
      Boolean(hostKey && room.hostKey && hostKey === room.hostKey && !creatorPresent);

    const nextSeat = {
      id: playerId,
      socketId,
      connected: true,
      name: sanitizeName(playerInfo.name),
      ready: isReturningCreator,
      isHost: isReturningCreator,
      avatarConfig: sanitizeAvatarConfig(playerInfo.avatarConfig)
    };

    if (isReturningCreator) {
      room.seats.unshift(nextSeat);
      restoreCreatorAsHost(room, playerId);
    } else {
      if (room.seats.length === 0) {
        nextSeat.isHost = true;
        nextSeat.ready = true;
        room.hostId = playerId;
      }
      room.seats.push(nextSeat);
    }

    socketIndex.set(socketId, { code, playerId });
    return { room, reconnected: false };
  }

  function removePlayerFromRoom(room, playerId, { keepEmptyLobby = false } = {}) {
    clearDisconnectTimer(room, playerId);
    const idx = room.seats.findIndex((s) => s.id === playerId);
    if (idx < 0) return { empty: room.seats.length === 0, retained: false };
    const [removed] = room.seats.splice(idx, 1);
    if (removed?.socketId) socketIndex.delete(removed.socketId);

    if (room.seats.length === 0) {
      if (keepEmptyLobby && room.status === 'lobby') {
        scheduleEmptyRoomCleanup(room);
        return { empty: true, retained: true, removed };
      }
      disposeRoom(room);
      return { empty: true, retained: false, removed };
    }

    if (room.hostId === playerId) {
      const nextHost = room.seats.find((s) => s.connected !== false) || room.seats[0];
      room.hostId = nextHost.id;
      nextHost.isHost = true;
      nextHost.ready = true;
    }

    if (!hasConnectedPlayers(room)) {
      scheduleEmptyRoomCleanup(room);
    }

    return { empty: false, retained: false, removed };
  }

  function leaveRoom(socketId, options = {}) {
    const ref = socketIndex.get(socketId);
    if (!ref) return null;
    socketIndex.delete(socketId);
    const room = rooms.get(ref.code);
    if (!room) return null;
    const res = removePlayerFromRoom(room, ref.playerId, options);
    return { room, playerId: ref.playerId, ...res };
  }

  function disconnectPlayer(socketId, onExpired) {
    const ref = socketIndex.get(socketId);
    if (!ref) return null;
    socketIndex.delete(socketId);
    const room = rooms.get(ref.code);
    if (!room) return null;
    const seat = room.seats.find((s) => s.id === ref.playerId && s.socketId === socketId);
    if (!seat) return null;

    seat.socketId = null;
    seat.connected = false;
    clearDisconnectTimer(room, ref.playerId);

    if (!hasConnectedPlayers(room)) {
      scheduleEmptyRoomCleanup(room);
    }

    const graceMs = room.status === 'lobby' ? LOBBY_DISCONNECT_GRACE_MS : GAME_DISCONNECT_GRACE_MS;
    const timer = setTimeout(() => {
      room.disconnectTimers.delete(ref.playerId);
      if (!rooms.has(room.code)) return;
      const curSeat = room.seats.find((s) => s.id === ref.playerId);
      if (!curSeat || curSeat.connected !== false) return;
      const res = removePlayerFromRoom(room, ref.playerId, {
        keepEmptyLobby: room.status === 'lobby'
      });
      onExpired?.({ room, playerId: ref.playerId, ...res });
    }, graceMs);
    timer.unref?.();
    room.disconnectTimers.set(ref.playerId, timer);

    return { room, playerId: ref.playerId, deferred: true };
  }

  function updateSettings(socketId, patch) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;
    room.settings = sanitizeLiveSettings(patch, room.settings, room.seats.length);
    return room;
  }

  function kickPlayer(socketId, targetId) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;
    if (!targetId || targetId === playerId) return null;
    const target = room.seats.find((s) => s.id === targetId);
    if (!target) return null;
    const res = removePlayerFromRoom(room, targetId);
    return { room, target, ...res };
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
    setOnRoomExpired,
    serializeRoom,
    getActiveRooms,
    getRoomBySocket,
    createRoom,
    joinRoom,
    leaveRoom,
    disconnectPlayer,
    removePlayerFromRoom,
    updateSettings,
    kickPlayer,
    reorderSeats,
    toggleReady,
    startMatch,
    returnToLobby
  };
}
