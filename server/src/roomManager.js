import {
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  SEATING_MODES,
  createSeat,
  findFirstFreeSlot,
  findNextHostSeat,
  normalizeRoomCode,
  normalizeSeatSlots,
  reorderSeatList,
  sanitizeAvatarConfig,
  sanitizePlayerName,
  sanitizeRoomSettings,
  serializeSeat,
  shuffleCards
} from '@uno/shared';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMPTY_ROOM_TTL_MS = 20_000;

function sanitizeHostKey(raw) {
  return (
    String(raw || '')
      .trim()
      .slice(0, 64) || null
  );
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
      seats: room.seats.map(serializeSeat)
    };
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

  function disposeRoom(room) {
    clearEmptyTimer(room);
    for (const seat of room.seats) {
      if (seat.socketId) socketIndex.delete(seat.socketId);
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

  function isHostMatch(room, playerId, rawHostKey) {
    const hostKey = sanitizeHostKey(rawHostKey);
    return (
      (Boolean(playerId) && (room.hostId === playerId || room.creatorId === playerId)) ||
      Boolean(hostKey && room.hostKey && room.hostKey === hostKey)
    );
  }

  function findHostedRoom({ code, playerId, hostKey } = {}) {
    const clean = normalizeRoomCode(code);
    if (clean) {
      const byCode = rooms.get(clean);
      if (byCode && isHostMatch(byCode, playerId, hostKey)) return byCode;
    }
    for (const room of rooms.values()) {
      if (isHostMatch(room, playerId, hostKey)) return room;
    }
    return null;
  }

  function findActiveRoom({ playerId, code, hostKey } = {}) {
    let lobbyMatch = null;
    for (const room of rooms.values()) {
      if (playerId && room.seats.some((s) => s.id === playerId)) {
        if (room.status === 'playing') return room;
        if (!lobbyMatch) lobbyMatch = room;
      }
    }
    if (lobbyMatch) return lobbyMatch;
    const clean = normalizeRoomCode(code);
    const cleanHostKey = sanitizeHostKey(hostKey);
    if (clean && cleanHostKey) {
      const byCode = rooms.get(clean);
      if (byCode && byCode.hostKey && byCode.hostKey === cleanHostKey) return byCode;
    }
    return null;
  }

  function restoreCreatorAsHost(room, playerId) {
    room.hostId = playerId;
    room.creatorId = playerId;
    for (const s of room.seats) {
      s.isHost = s.id === playerId;
      if (s.isHost) s.ready = true;
    }
  }

  function createRoom(socketId, playerInfo, rawSettings = {}) {
    const playerId = playerInfo.id || socketId;
    const hostKey = sanitizeHostKey(playerInfo.hostKey);
    for (const oldRoom of [...rooms.values()]) {
      if (
        oldRoom.status === 'lobby' &&
        (oldRoom.creatorId === playerId || (hostKey && oldRoom.hostKey === hostKey)) &&
        !hasConnectedPlayers(oldRoom)
      ) {
        expireRoom(oldRoom);
      }
    }

    const code = generateCode();
    const settings = sanitizeRoomSettings(rawSettings, {
      ...DEFAULT_ROOM_SETTINGS,
      voiceCall: Boolean(rawSettings.voiceCall)
    });

    const hostSeat = createSeat({
      id: playerId,
      socketId,
      name: playerInfo.name,
      avatarConfig: playerInfo.avatarConfig,
      slot: 0,
      isHost: true,
      ready: true
    });

    const room = {
      code,
      hostId: playerId,
      creatorId: playerId,
      hostKey,
      status: 'lobby',
      settings,
      seats: [hostSeat],
      match: null,
      emptyTimer: null
    };

    rooms.set(code, room);
    socketIndex.set(socketId, { code, playerId });
    return room;
  }

  function joinRoom(socketId, playerInfo, rawCode) {
    const code = normalizeRoomCode(rawCode);
    const room = rooms.get(code);
    if (!room) return { error: 'Room not found' };

    const playerId = playerInfo.id || socketId;
    const hostKey = sanitizeHostKey(playerInfo.hostKey);

    let existing = room.seats.find((s) => s.id === playerId);
    if (!existing && hostKey && room.hostKey && hostKey === room.hostKey) {
      const creatorSeat = room.seats.find((s) => s.id === room.creatorId);
      if (creatorSeat && creatorSeat.connected === false) {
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
      if (existing.socketId) socketIndex.delete(existing.socketId);
      existing.socketId = socketId;
      existing.connected = true;
      if (room.status === 'lobby') {
        if (playerInfo.name !== undefined) {
          existing.name = sanitizePlayerName(playerInfo.name, existing.name);
        }
        if (playerInfo.avatarConfig !== undefined) {
          existing.avatarConfig = sanitizeAvatarConfig(playerInfo.avatarConfig);
        }
      }
      if (existing.id === room.creatorId || existing.id === room.hostId) {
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

    const assignedSlot = findFirstFreeSlot(room.seats, room.settings.roomSize);
    const nextSeat = createSeat({
      id: playerId,
      socketId,
      name: playerInfo.name,
      avatarConfig: playerInfo.avatarConfig,
      slot: assignedSlot,
      isHost: isReturningCreator,
      ready: isReturningCreator
    });

    if (isReturningCreator) {
      room.seats.push(nextSeat);
      restoreCreatorAsHost(room, playerId);
    } else {
      if (room.seats.length === 0) {
        nextSeat.isHost = true;
        nextSeat.ready = true;
        room.hostId = playerId;
        room.creatorId = playerId;
        if (hostKey) room.hostKey = hostKey;
      }
      room.seats.push(nextSeat);
    }
    normalizeSeatSlots(room.seats, room.settings.roomSize);

    socketIndex.set(socketId, { code, playerId });
    return { room, reconnected: false };
  }

  function removePlayerFromRoom(room, playerId, { keepEmptyLobby = false } = {}) {
    const idx = room.seats.findIndex((s) => s.id === playerId);
    if (idx < 0) return { empty: room.seats.length === 0, retained: false };
    const [removed] = room.seats.splice(idx, 1);
    if (removed?.socketId) socketIndex.delete(removed.socketId);

    if (room.seats.length === 0) {
      if (keepEmptyLobby && room.status === 'lobby') {
        room.hostId = null;
        room.creatorId = null;
        room.hostKey = null;
        scheduleEmptyRoomCleanup(room);
        return { empty: true, retained: true, removed };
      }
      disposeRoom(room);
      return { empty: true, retained: false, removed };
    }

    if (room.hostId === playerId || room.creatorId === playerId) {
      const nextHost = findNextHostSeat(room.seats);
      if (nextHost) {
        restoreCreatorAsHost(room, nextHost.id);
        room.hostKey = null;
      }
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

  function leaveRoomByPlayerId(playerId, { excludeCode = null, keepEmptyLobby = false } = {}) {
    if (!playerId) return [];
    const results = [];
    for (const room of [...rooms.values()]) {
      if (excludeCode && room.code === excludeCode) continue;
      if (!room.seats.some((s) => s.id === playerId)) continue;
      const res = removePlayerFromRoom(room, playerId, { keepEmptyLobby });
      results.push({ room, playerId, ...res });
    }
    return results;
  }

  function disconnectPlayer(socketId) {
    const ref = socketIndex.get(socketId);
    if (!ref) return null;
    socketIndex.delete(socketId);
    const room = rooms.get(ref.code);
    if (!room) return null;
    const seat = room.seats.find((s) => s.id === ref.playerId && s.socketId === socketId);
    if (!seat) return null;

    seat.socketId = null;
    seat.connected = false;

    if (!hasConnectedPlayers(room)) {
      scheduleEmptyRoomCleanup(room);
    }

    return {
      room,
      playerId: ref.playerId,
      deferred: true,
      hostDeferred: room.hostId === ref.playerId || room.creatorId === ref.playerId
    };
  }

  function updateSettings(socketId, patch) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;
    room.settings = sanitizeRoomSettings(patch, room.settings, room.seats.length);
    normalizeSeatSlots(room.seats, room.settings.roomSize);
    return room;
  }

  function updateProfile(socketId, profile = {}) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.status !== 'lobby') return null;
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat) return null;
    if (profile?.name !== undefined) {
      seat.name = sanitizePlayerName(profile.name, seat.name);
    }
    if (profile?.avatarConfig !== undefined) {
      seat.avatarConfig = sanitizeAvatarConfig(profile.avatarConfig);
    }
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

  function reorderSeats(socketId, { activeId, overId, toSlot } = {}) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;
    if (room.settings.seatingMode !== SEATING_MODES.MANUAL) return null;

    const nextSeats = reorderSeatList(room.seats, room.settings.roomSize, {
      activeId,
      overId,
      toSlot
    });
    if (!nextSeats) return null;
    room.seats = nextSeats;
    return room;
  }

  function toggleReady(socketId) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.status !== 'lobby') return null;
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat || seat.isHost || seat.ready) return null;
    seat.ready = true;
    return room;
  }

  function startMatch(socketId) {
    const found = getRoomBySocket(socketId);
    if (!found) return { error: 'Not in room' };
    const { room, playerId } = found;
    if (room.hostId !== playerId) return { error: 'Host only' };
    if (room.status !== 'lobby') return { error: 'Already started' };
    if (room.seats.length < LIMITS.MIN_PLAYERS) return { error: 'Need 2+ players' };
    if (!room.seats.every((s) => s.connected !== false && (s.isHost || s.ready))) {
      return { error: 'Players not ready' };
    }

    if (room.settings.seatingMode === SEATING_MODES.RANDOMIZED) {
      shuffleCards(room.seats);
      room.seats.forEach((s, i) => {
        s.slot = i;
      });
    } else {
      normalizeSeatSlots(room.seats, room.settings.roomSize);
    }
    room.status = 'playing';
    return { room };
  }

  return {
    rooms,
    setOnRoomExpired,
    serializeRoom,
    getRoomBySocket,
    findHostedRoom,
    findActiveRoom,
    disposeRoom,
    createRoom,
    joinRoom,
    leaveRoom,
    leaveRoomByPlayerId,
    disconnectPlayer,
    removePlayerFromRoom,
    updateSettings,
    updateProfile,
    kickPlayer,
    reorderSeats,
    toggleReady,
    startMatch
  };
}
