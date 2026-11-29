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
const HOST_REJOIN_GRACE_MS = 60_000;
const LOBBY_DISCONNECT_GRACE_MS = 5 * 60_000;
const GAME_DISCONNECT_GRACE_MS = 5 * 60_000;

function sanitizeHostKey(raw) {
  return (
    String(raw || '')
      .trim()
      .slice(0, 64) || null
  );
}

export function createRoomManager({
  onRoomExpired: initialOnRoomExpired,
  onHostTimeout: initialOnHostTimeout
} = {}) {
  const rooms = new Map();
  const socketIndex = new Map();
  let onRoomExpired = typeof initialOnRoomExpired === 'function' ? initialOnRoomExpired : null;
  let onHostTimeout = typeof initialOnHostTimeout === 'function' ? initialOnHostTimeout : null;

  function setOnRoomExpired(fn) {
    onRoomExpired = typeof fn === 'function' ? fn : null;
  }

  function setOnHostTimeout(fn) {
    onHostTimeout = typeof fn === 'function' ? fn : null;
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

  function clearHostGraceTimer(room) {
    if (room.hostGraceTimer) {
      clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = null;
    }
  }

  function clearDisconnectTimer(room, playerId) {
    const timer = room.disconnectTimers?.get(playerId);
    if (timer) {
      clearTimeout(timer);
      room.disconnectTimers.delete(playerId);
    }
  }

  function disposeRoom(room) {
    clearEmptyTimer(room);
    clearHostGraceTimer(room);
    if (room.disconnectTimers) {
      for (const t of room.disconnectTimers.values()) clearTimeout(t);
      room.disconnectTimers.clear();
    }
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

  function scheduleHostGrace(room) {
    if (room.hostGraceTimer || !rooms.has(room.code)) return;
    room.hostGraceTimer = setTimeout(() => {
      room.hostGraceTimer = null;
      if (!rooms.has(room.code)) return;
      const hostSeat = room.seats.find((s) => s.id === room.hostId || s.id === room.creatorId);
      if (hostSeat && hostSeat.connected !== false) return;
      if (onHostTimeout) onHostTimeout(room);
      else expireRoom(room);
    }, HOST_REJOIN_GRACE_MS);
    room.hostGraceTimer.unref?.();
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

  function findOtherHostedRooms(playerId, hostKey, excludeCode = null) {
    const out = [];
    for (const room of rooms.values()) {
      if (excludeCode && room.code === excludeCode) continue;
      if (isHostMatch(room, playerId, hostKey)) out.push(room);
    }
    return out;
  }

  function restoreCreatorAsHost(room, playerId) {
    room.hostId = playerId;
    room.creatorId = playerId;
    for (const s of room.seats) {
      s.isHost = s.id === playerId;
      if (s.isHost) s.ready = true;
    }
  }

  function promoteNextHost(room) {
    if (!room) return null;
    const nextHost = findNextHostSeat(room.seats);
    if (!nextHost || nextHost.connected === false) return null;
    restoreCreatorAsHost(room, nextHost.id);
    return nextHost;
  }

  function createRoom(socketId, playerInfo, rawSettings = {}) {
    const playerId = playerInfo.id || socketId;
    const hostKey = sanitizeHostKey(playerInfo.hostKey);
    for (const oldRoom of findOtherHostedRooms(playerId, hostKey)) {
      expireRoom(oldRoom);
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
      emptyTimer: null,
      hostGraceTimer: null,
      disconnectTimers: new Map()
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
    if (!existing && room.status === 'lobby' && hostKey && room.hostKey && hostKey === room.hostKey) {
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
      existing.name = sanitizePlayerName(playerInfo.name);
      existing.avatarConfig = sanitizeAvatarConfig(playerInfo.avatarConfig);
      if (existing.id === room.creatorId || existing.id === room.hostId) {
        clearHostGraceTimer(room);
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
      clearHostGraceTimer(room);
      room.seats.push(nextSeat);
      restoreCreatorAsHost(room, playerId);
    } else {
      if (room.seats.length === 0) {
        nextSeat.isHost = true;
        nextSeat.ready = true;
        room.hostId = playerId;
      }
      room.seats.push(nextSeat);
    }
    normalizeSeatSlots(room.seats, room.settings.roomSize);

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
      const nextHost = findNextHostSeat(room.seats);
      if (nextHost) {
        room.hostId = nextHost.id;
        nextHost.isHost = true;
        nextHost.ready = true;
      }
    }

    if (!hasConnectedPlayers(room)) {
      scheduleEmptyRoomCleanup(room);
    }

    return { empty: false, retained: false, removed };
  }

  function leaveHostWithGrace(room, playerId) {
    clearDisconnectTimer(room, playerId);
    const seat = room.seats.find((s) => s.id === playerId);
    if (seat) {
      if (seat.socketId) socketIndex.delete(seat.socketId);
      seat.socketId = null;
      seat.connected = false;
    }
    scheduleHostGrace(room);
    if (!hasConnectedPlayers(room)) {
      scheduleEmptyRoomCleanup(room);
    }
    return {
      room,
      playerId,
      hostDeferred: true,
      empty: !hasConnectedPlayers(room),
      retained: true
    };
  }

  function leaveRoom(socketId, options = {}) {
    const ref = socketIndex.get(socketId);
    if (!ref) return null;
    socketIndex.delete(socketId);
    const room = rooms.get(ref.code);
    if (!room) return null;
    if (!options.forceRemove && (room.hostId === ref.playerId || room.creatorId === ref.playerId)) {
      return leaveHostWithGrace(room, ref.playerId);
    }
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

    if (room.hostId === ref.playerId || room.creatorId === ref.playerId) {
      scheduleHostGrace(room);
      return { room, playerId: ref.playerId, deferred: true, hostDeferred: true };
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
    room.settings = sanitizeRoomSettings(patch, room.settings, room.seats.length);
    normalizeSeatSlots(room.seats, room.settings.roomSize);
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
    setOnHostTimeout,
    serializeRoom,
    getRoomBySocket,
    findHostedRoom,
    findOtherHostedRooms,
    disposeRoom,
    createRoom,
    joinRoom,
    leaveRoom,
    disconnectPlayer,
    removePlayerFromRoom,
    promoteNextHost,
    updateSettings,
    kickPlayer,
    reorderSeats,
    toggleReady,
    startMatch
  };
}
