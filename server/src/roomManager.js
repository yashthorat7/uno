import { randomUUID } from 'node:crypto';
import {
  CUTE_ANIMAL_NAMES,
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  SEATING_MODES,
  clampInt,
  createRandomAvatarConfig,
  createSeat,
  findFirstFreeSlot,
  findNextHostSeat,
  findRandomFreeSlot,
  normalizeRoomCode,
  normalizeSeatSlots,
  reorderSeatList,
  sanitizeAvatarConfig,
  sanitizePlayerName,
  sanitizeRoomSettings,
  serializeSeat,
  shuffleSeatList
} from '@uno/shared';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LOBBY_GHOST_TTL_MS = 60_000;
const PLAYING_ABANDON_TTL_MS = 15 * 60 * 1000;
const EXPIRY_SWEEP_INTERVAL_MS = 60_000;

function sanitizeHostKey(raw) {
  return (
    String(raw || '')
      .trim()
      .slice(0, 64) || null
  );
}

function getRoomDisplayStatus(room) {
  if (!room || room.seats.length === 0) return 'empty';
  return room.status === 'playing' ? 'playing' : 'lobby';
}

function parseTimestampMs(raw, fallback) {
  if (Number.isFinite(raw)) return raw;
  const parsed = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function createRoomManager({
  onRoomExpired: initialOnRoomExpired,
  onRoomReset: initialOnRoomReset
} = {}) {
  const rooms = new Map();
  const socketIndex = new Map();
  let onRoomExpired = typeof initialOnRoomExpired === 'function' ? initialOnRoomExpired : null;
  let onRoomReset = typeof initialOnRoomReset === 'function' ? initialOnRoomReset : null;
  let sweepTimer = null;

  function setOnRoomExpired(fn) {
    onRoomExpired = typeof fn === 'function' ? fn : null;
  }

  function setOnRoomReset(fn) {
    onRoomReset = typeof fn === 'function' ? fn : null;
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
    return room.seats.some((s) => !s.isBot && s.connected !== false);
  }

  function pickUniqueBotName(seats) {
    const used = new Set(seats.map((s) => String(s.name || '').trim().toLowerCase()));
    const available = CUTE_ANIMAL_NAMES.filter((n) => !used.has(n.toLowerCase()));
    const pool = available.length > 0 ? available : CUTE_ANIMAL_NAMES;
    return pool[Math.floor(Math.random() * pool.length)] || 'Panda';
  }

  function clearGhostTimer(room) {
    if (room.ghostTimer) {
      clearTimeout(room.ghostTimer);
      room.ghostTimer = null;
    }
  }

  function stopSweepTimerIfEmpty() {
    if (rooms.size === 0 && sweepTimer) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }
  }

  function ensureSweepTimer() {
    if (sweepTimer || rooms.size === 0) return;
    sweepTimer = setInterval(() => {
      sweepExpiredRooms();
    }, EXPIRY_SWEEP_INTERVAL_MS);
    sweepTimer.unref?.();
  }

  function isRoomExpired(room, now = Date.now()) {
    return Number.isFinite(room?.expiresAt) && now >= room.expiresAt;
  }

  function canExpireNow(room, now = Date.now()) {
    if (!isRoomExpired(room, now)) return false;
    // keep active matches alive until players disconnect or finish
    if (room.status === 'playing' && hasConnectedPlayers(room)) return false;
    return true;
  }

  function disposeRoom(room) {
    clearGhostTimer(room);
    for (const seat of room.seats) {
      if (seat.socketId && socketIndex.get(seat.socketId)?.code === room.code) {
        socketIndex.delete(seat.socketId);
      }
    }
    room.seats.length = 0;
    rooms.delete(room.code);
    stopSweepTimerIfEmpty();
  }

  function expireRoom(room) {
    disposeRoom(room);
    onRoomExpired?.(room);
  }

  function sweepExpiredRooms(now = Date.now()) {
    let removed = 0;
    for (const room of [...rooms.values()]) {
      if (canExpireNow(room, now)) {
        expireRoom(room);
        removed += 1;
      }
    }
    return removed;
  }

  function resetRoomToEmpty(room, { reason = 'empty' } = {}) {
    clearGhostTimer(room);
    for (const seat of room.seats) {
      seat.replacedPlayerId = null;
      if (seat.socketId && socketIndex.get(seat.socketId)?.code === room.code) {
        socketIndex.delete(seat.socketId);
      }
    }
    if (isRoomExpired(room)) {
      expireRoom(room);
      return { expired: true, reset: false };
    }

    const hadMatch = Boolean(room.match || room.status === 'playing');
    const prevMatch = room.match || null;

    room.seats.length = 0;
    room.hostId = null;
    room.creatorId = null;
    room.hostKey = null;
    room.status = 'lobby';
    room.lastActiveAt = Date.now();

    if (onRoomReset) {
      onRoomReset(room, { reason, hadMatch, prevMatch });
    } else {
      prevMatch?.dispose?.();
    }

    room.match = null;
    room.matchId = null;
    room.matchStartedAt = null;
    room.matchLoggedEnded = false;
    room.lastConnectedAt = null;
    room.kickedIds?.clear?.();
    room.seatMeta?.clear?.();
    return { expired: false, reset: true };
  }

  function scheduleIdleReset(room) {
    if (!rooms.has(room.code) || hasConnectedPlayers(room) || room.seats.length === 0) return;
    clearGhostTimer(room);
    const isUnfinishedMatch = room.status === 'playing' && !room.match?.isOver?.();
    const delayMs = isUnfinishedMatch ? PLAYING_ABANDON_TTL_MS : LOBBY_GHOST_TTL_MS;
    const reason =
      room.status === 'playing'
        ? room.match?.isOver?.()
          ? 'match_finished'
          : 'match_abandoned'
        : 'ghost_lobby';

    room.ghostTimer = setTimeout(() => {
      room.ghostTimer = null;
      if (!rooms.has(room.code) || hasConnectedPlayers(room)) return;
      resetRoomToEmpty(room, { reason });
    }, delayMs);
    room.ghostTimer.unref?.();
  }

  function rescheduleIdleReset(room) {
    if (!room || hasConnectedPlayers(room) || room.seats.length === 0) return;
    scheduleIdleReset(room);
  }

  function touchRoomActivity(code, now = Date.now()) {
    const room = rooms.get(normalizeRoomCode(code));
    if (!room) return null;
    room.lastActiveAt = now;
    if (hasConnectedPlayers(room)) room.lastConnectedAt = null;
    return room;
  }

  function findActiveRoom({ playerId, code, hostKey } = {}) {
    sweepExpiredRooms();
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

  function inspectJoinTarget({ playerId, hostKey } = {}, rawCode) {
    const code = normalizeRoomCode(rawCode);
    if (!code || code.length !== LIMITS.ROOM_CODE_LEN) {
      return { code, exists: false, status: null, joinable: false, error: 'Room not found' };
    }
    const room = rooms.get(code);
    if (!room || canExpireNow(room)) {
      return { code, exists: false, status: null, joinable: false, error: 'Room not found' };
    }
    if (playerId && room.kickedIds?.has(playerId)) {
      return { code, exists: true, status: room.status, joinable: false, error: 'Kicked from room' };
    }
    const cleanHostKey = sanitizeHostKey(hostKey);
    const seated =
      (playerId && room.seats.some((s) => s.id === playerId)) ||
      (playerId &&
        room.status === 'playing' &&
        room.seats.some((s) => s.isBot && s.replacedPlayerId === playerId)) ||
      Boolean(
        cleanHostKey &&
          room.hostKey &&
          cleanHostKey === room.hostKey &&
          room.seats.some((s) => s.id === room.creatorId && s.connected === false)
      );
    if (seated) {
      return { code, exists: true, status: room.status, joinable: true, error: null };
    }
    if (room.status !== 'lobby') {
      return {
        code,
        exists: true,
        status: room.status,
        joinable: false,
        error: 'Match in progress'
      };
    }
    if (room.seats.length >= room.settings.roomSize && !room.seats.some((s) => s.isBot)) {
      return { code, exists: true, status: room.status, joinable: false, error: 'Room full' };
    }
    return { code, exists: true, status: room.status, joinable: true, error: null };
  }

  function restoreCreatorAsHost(room, playerId) {
    room.hostId = playerId;
    room.creatorId = playerId;
    for (const s of room.seats) {
      s.isHost = s.id === playerId;
      if (s.isHost) {
        s.ready = true;
        s.hostMuted = false;
      }
    }
  }

  function hydrateRoom(row = {}) {
    const code = normalizeRoomCode(row.code);
    if (!code || code.length !== LIMITS.ROOM_CODE_LEN || rooms.has(code)) return null;
    const now = Date.now();
    const expiresAt = parseTimestampMs(row.expires_at ?? row.expiresAt, now + LIMITS.ROOM_TTL_MS);
    if (expiresAt <= now) return null;

    const createdAt = parseTimestampMs(row.created_at ?? row.createdAt, expiresAt - LIMITS.ROOM_TTL_MS);
    const lastActiveAt = parseTimestampMs(
      row.updated_at ?? row.last_active_at ?? row.lastActiveAt,
      createdAt
    );
    const settings = sanitizeRoomSettings(row.settings || {}, DEFAULT_ROOM_SETTINGS);

    const room = {
      code,
      hostId: null,
      creatorId: null,
      hostKey: null,
      status: 'lobby',
      settings,
      seats: [],
      match: null,
      matchId: null,
      matchStartedAt: null,
      matchLoggedEnded: false,
      createdAt,
      lastActiveAt,
      lastConnectedAt: null,
      expiresAt,
      kickedIds: new Set(),
      ghostTimer: null
    };

    rooms.set(code, room);
    ensureSweepTimer();
    return room;
  }

  function createRoom(socketId, playerInfo, rawSettings = {}) {
    const playerId = playerInfo.id || socketId;
    const hostKey = sanitizeHostKey(playerInfo.hostKey);
    const code = generateCode();
    const settings = sanitizeRoomSettings(rawSettings, {
      ...DEFAULT_ROOM_SETTINGS,
      voiceCall: Boolean(rawSettings.voiceCall)
    });

    const hostSeat = createSeat({
      id: playerId,
      socketId,
      name: playerInfo.name,
      nameVersion: playerInfo.nameVersion,
      avatarConfig: playerInfo.avatarConfig,
      slot: 0,
      isHost: true,
      ready: true
    });

    const now = Date.now();
    const room = {
      code,
      hostId: playerId,
      creatorId: playerId,
      hostKey,
      status: 'lobby',
      settings,
      seats: [hostSeat],
      match: null,
      matchId: null,
      matchStartedAt: null,
      matchLoggedEnded: false,
      createdAt: now,
      lastActiveAt: now,
      lastConnectedAt: null,
      expiresAt: now + LIMITS.ROOM_TTL_MS,
      kickedIds: new Set(),
      ghostTimer: null
    };

    rooms.set(code, room);
    socketIndex.set(socketId, { code, playerId });
    ensureSweepTimer();
    return room;
  }

  function joinRoom(socketId, playerInfo, rawCode) {
    const code = normalizeRoomCode(rawCode);
    const room = rooms.get(code);
    if (!room) return { error: 'Room not found' };
    if (canExpireNow(room)) {
      expireRoom(room);
      return { error: 'Room not found' };
    }

    const playerId = playerInfo.id || socketId;
    const hostKey = sanitizeHostKey(playerInfo.hostKey);
    if (room.kickedIds?.has(playerId)) return { error: 'Kicked from room' };

    let existing = room.seats.find((s) => s.id === playerId);
    let renamedFrom = null;
    let reclaimedBot = false;
    if (!existing && hostKey && room.hostKey && hostKey === room.hostKey) {
      const creatorSeat = room.seats.find((s) => s.id === room.creatorId);
      if (creatorSeat && creatorSeat.connected === false) {
        if (creatorSeat.socketId) socketIndex.delete(creatorSeat.socketId);
        const oldCreatorId = creatorSeat.id;
        creatorSeat.id = playerId;
        room.creatorId = playerId;
        if (room.hostId === oldCreatorId) room.hostId = playerId;
        room.match?.renamePlayer?.(oldCreatorId, playerId);
        renamedFrom = oldCreatorId;
        existing = creatorSeat;
      }
    }
    if (!existing && room.status === 'playing') {
      const botSeat = room.seats.find((s) => s.isBot && s.replacedPlayerId === playerId);
      if (botSeat) {
        const oldBotId = botSeat.id;
        if (botSeat.socketId) socketIndex.delete(botSeat.socketId);
        room.match?.renamePlayer?.(oldBotId, playerId);
        botSeat.id = playerId;
        botSeat.socketId = socketId;
        botSeat.isBot = false;
        botSeat.isHost = false;
        botSeat.connected = true;
        botSeat.ready = true;
        botSeat.replacedPlayerId = null;
        renamedFrom = oldBotId;
        reclaimedBot = true;
        existing = botSeat;
      }
    }

    if (existing) {
      clearGhostTimer(room);
      room.lastConnectedAt = null;
      if (existing.socketId && existing.socketId !== socketId) socketIndex.delete(existing.socketId);
      existing.socketId = socketId;
      existing.connected = true;
      if (room.status === 'lobby') {
        if (playerInfo.name !== undefined) {
          existing.name = sanitizePlayerName(playerInfo.name, existing.name);
        }
        if (playerInfo.nameVersion !== undefined) {
          existing.nameVersion = clampInt(
            playerInfo.nameVersion,
            1,
            1_000_000,
            existing.nameVersion || 1
          );
        }
        if (playerInfo.avatarConfig !== undefined) {
          existing.avatarConfig = sanitizeAvatarConfig(playerInfo.avatarConfig);
        }
      }
      if (!reclaimedBot && (existing.id === room.creatorId || existing.id === room.hostId)) {
        restoreCreatorAsHost(room, existing.id);
      }
      room.lastActiveAt = Date.now();
      socketIndex.set(socketId, { code, playerId: existing.id });
      return {
        room,
        reconnected: true,
        ...(renamedFrom ? { renamedFrom } : {}),
        ...(reclaimedBot ? { reclaimedBot: true } : {})
      };
    }

    if (room.status !== 'lobby') return { error: 'Match in progress' };
    let replacedBotSlot = null;
    if (room.seats.length >= room.settings.roomSize) {
      const botIdx = room.seats.findIndex((s) => s.isBot);
      if (botIdx < 0) return { error: 'Room full' };
      const [replacedBot] = room.seats.splice(botIdx, 1);
      replacedBotSlot = Number.isInteger(replacedBot?.slot) ? replacedBot.slot : null;
    }

    clearGhostTimer(room);
    room.lastConnectedAt = null;

    const creatorPresent = room.seats.some((s) => s.id === room.creatorId);
    const isReturningCreator =
      playerId === room.creatorId ||
      Boolean(hostKey && room.hostKey && hostKey === room.hostKey && !creatorPresent);

    const assignedSlot =
      replacedBotSlot !== null
        ? replacedBotSlot
        : room.settings.seatingMode === SEATING_MODES.RANDOMIZED
          ? findRandomFreeSlot(room.seats, room.settings.roomSize)
          : findFirstFreeSlot(room.seats, room.settings.roomSize);
    const nextSeat = createSeat({
      id: playerId,
      socketId,
      name: playerInfo.name,
      nameVersion: playerInfo.nameVersion,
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

    room.lastActiveAt = Date.now();
    socketIndex.set(socketId, { code, playerId });
    return { room, reconnected: false };
  }

  function removePlayerFromRoom(room, playerId) {
    const idx = room.seats.findIndex((s) => s.id === playerId);
    if (idx < 0) return { empty: room.seats.length === 0, retained: false, reset: false };
    const seat = room.seats[idx];
    const hasOtherConnectedHuman = room.seats.some(
      (s) => s.id !== playerId && !s.isBot && s.connected !== false
    );
    const shouldReplaceWithBot =
      Boolean(room.settings?.replaceLeftWithBot) &&
      room.status === 'playing' &&
      Boolean(room.match) &&
      !room.match.isOver?.() &&
      !seat.isBot &&
      hasOtherConnectedHuman;

    if (shouldReplaceWithBot) {
      const removed = { ...seat };
      if (seat.socketId && socketIndex.get(seat.socketId)?.code === room.code) {
        socketIndex.delete(seat.socketId);
      }
      // fresh bot id prevents auto-rejoin redirects; replacedPlayerId enables explicit reclaim
      seat.replacedPlayerId = playerId;
      seat.id = `bot_${randomUUID().slice(0, 8)}`;
      seat.socketId = null;
      seat.isBot = true;
      seat.isHost = false;
      seat.connected = true;
      seat.ready = true;
      seat.hostMuted = false;

      if (room.hostId === playerId || room.creatorId === playerId) {
        const nextHost = findNextHostSeat(room.seats.filter((s) => !s.isBot));
        if (nextHost) {
          restoreCreatorAsHost(room, nextHost.id);
          room.hostKey = null;
        }
      }

      room.lastActiveAt = Date.now();
      return {
        empty: false,
        retained: false,
        reset: false,
        expired: false,
        removed,
        replacedWithBot: seat
      };
    }

    const [removed] = room.seats.splice(idx, 1);
    if (removed?.socketId && socketIndex.get(removed.socketId)?.code === room.code) {
      socketIndex.delete(removed.socketId);
    }

    if (room.seats.length === 0 || room.seats.every((s) => s.isBot)) {
      const outcome = resetRoomToEmpty(room, { reason: 'left' });
      return {
        empty: true,
        retained: !outcome.expired,
        reset: outcome.reset,
        expired: outcome.expired,
        removed
      };
    }

    if (room.hostId === playerId || room.creatorId === playerId) {
      const nextHost = findNextHostSeat(room.seats.filter((s) => !s.isBot));
      if (nextHost) {
        restoreCreatorAsHost(room, nextHost.id);
        room.hostKey = null;
      }
    }

    room.lastActiveAt = Date.now();
    if (!hasConnectedPlayers(room)) {
      room.lastConnectedAt = Date.now();
      scheduleIdleReset(room);
    }

    return { empty: false, retained: false, reset: false, expired: false, removed };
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

  function leaveRoomByPlayerId(playerId, { excludeCode = null, onlyCode = null } = {}) {
    if (!playerId) return [];
    const targetCode = normalizeRoomCode(onlyCode);
    const results = [];
    for (const room of [...rooms.values()]) {
      if (excludeCode && room.code === excludeCode) continue;
      if (targetCode && room.code !== targetCode) continue;
      if (!room.seats.some((s) => s.id === playerId)) continue;
      const res = removePlayerFromRoom(room, playerId);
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
      room.lastConnectedAt = Date.now();
      scheduleIdleReset(room);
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
    if (!room.settings.voiceCall) {
      for (const s of room.seats) s.hostMuted = false;
    }
    normalizeSeatSlots(room.seats, room.settings.roomSize);
    room.lastActiveAt = Date.now();
    return room;
  }

  function setHostMuted(socketId, targetId, muted) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || !room.settings?.voiceCall) return null;
    if (!targetId || targetId === playerId) return null;
    const seat = room.seats.find((s) => s.id === targetId);
    if (!seat || seat.isBot) return null;
    const nextMuted = Boolean(muted);
    if (Boolean(seat.hostMuted) === nextMuted) return room;
    seat.hostMuted = nextMuted;
    room.lastActiveAt = Date.now();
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
    if (profile?.nameVersion !== undefined) {
      seat.nameVersion = clampInt(profile.nameVersion, 1, 1_000_000, seat.nameVersion || 1);
    }
    if (profile?.avatarConfig !== undefined) {
      seat.avatarConfig = sanitizeAvatarConfig(profile.avatarConfig);
    }
    room.lastActiveAt = Date.now();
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
    if (!room.kickedIds) room.kickedIds = new Set();
    room.kickedIds.add(targetId);
    const res = removePlayerFromRoom(room, targetId);
    return { room, target, ...res };
  }

  function markPlayerKicked(room, targetId) {
    if (!room || !targetId) return;
    if (!room.kickedIds) room.kickedIds = new Set();
    room.kickedIds.add(targetId);
  }

  function addBotSeat(socketId, { slot } = {}) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;
    if (room.seats.length >= room.settings.roomSize) return null;

    const occupied = new Set(room.seats.map((s) => s.slot));
    const requestedSlot = Number.isInteger(slot) ? slot : null;
    const assignedSlot =
      requestedSlot !== null &&
      requestedSlot >= 0 &&
      requestedSlot < room.settings.roomSize &&
      !occupied.has(requestedSlot)
        ? requestedSlot
        : findFirstFreeSlot(room.seats, room.settings.roomSize);

    const botSeat = createSeat({
      id: `bot_${randomUUID().slice(0, 8)}`,
      socketId: null,
      name: pickUniqueBotName(room.seats),
      avatarConfig: createRandomAvatarConfig(),
      slot: assignedSlot,
      isHost: false,
      isBot: true,
      ready: true
    });
    room.seats.push(botSeat);
    normalizeSeatSlots(room.seats, room.settings.roomSize);
    room.lastActiveAt = Date.now();
    return room;
  }

  function removeBotSeat(socketId, botId) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;
    if (!botId) return null;
    const idx = room.seats.findIndex((s) => s.id === botId && s.isBot);
    if (idx < 0) return null;
    room.seats.splice(idx, 1);
    room.lastActiveAt = Date.now();
    return room;
  }

  function reorderSeats(socketId, { activeId, overId, toSlot } = {}) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;

    const nextSeats = reorderSeatList(room.seats, room.settings.roomSize, {
      activeId,
      overId,
      toSlot
    });
    if (!nextSeats) return null;
    room.seats = nextSeats;
    room.lastActiveAt = Date.now();
    return room;
  }

  function shuffleSeats(socketId) {
    const found = getRoomBySocket(socketId);
    if (!found) return null;
    const { room, playerId } = found;
    if (room.hostId !== playerId || room.status !== 'lobby') return null;

    const nextSeats = shuffleSeatList(room.seats, room.settings.roomSize);
    if (!nextSeats) return null;
    room.seats = nextSeats;
    room.lastActiveAt = Date.now();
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
    room.lastActiveAt = Date.now();
    return room;
  }

  function startMatch(socketId) {
    const found = getRoomBySocket(socketId);
    if (!found) return { error: 'Not in room' };
    const { room, playerId } = found;
    if (room.hostId !== playerId) return { error: 'Host only' };
    if (room.status !== 'lobby') return { error: 'Already started' };
    if (room.seats.length < LIMITS.MIN_PLAYERS) return { error: 'Need 2+ players' };
    if (!room.seats.some((s) => !s.isBot && s.connected !== false)) {
      return { error: 'Players not ready' };
    }
    if (!room.seats.every((s) => s.isBot || (s.connected !== false && (s.isHost || s.ready)))) {
      return { error: 'Players not ready' };
    }

    normalizeSeatSlots(room.seats, room.settings.roomSize);
    room.seats.forEach((s, i) => {
      s.slot = i;
    });
    room.status = 'playing';
    room.lastActiveAt = Date.now();
    room.lastConnectedAt = null;
    return { room };
  }

  function returnToLobby(socketId) {
    const found = getRoomBySocket(socketId);
    if (!found) return { error: 'Not in room' };
    const { room, playerId } = found;
    if (room.hostId !== playerId) return { error: 'Host only' };
    if (room.status !== 'playing') {
      return { error: 'Not in match' };
    }

    const prevMatch = room.match;
    const prevMatchId = room.matchId || null;
    const wasOver = Boolean(prevMatch?.isOver?.());
    const wasLoggedEnded = Boolean(room.matchLoggedEnded);
    const matchStartedAt = room.matchStartedAt || null;

    room.status = 'lobby';
    room.match = null;
    room.matchId = null;
    room.matchStartedAt = null;
    room.matchLoggedEnded = false;
    room.kickedIds?.clear?.();
    room.lastActiveAt = Date.now();
    room.lastConnectedAt = hasConnectedPlayers(room) ? null : Date.now();

    for (const seat of room.seats) {
      seat.isHost = seat.id === room.hostId;
      seat.ready = seat.isHost || Boolean(seat.isBot);
      seat.replacedPlayerId = null;
    }

    prevMatch?.dispose?.();
    return { room, prevMatchId, wasOver, wasLoggedEnded, matchStartedAt };
  }

  function getRecentRooms(limit = LIMITS.RECENT_ROOMS_LIMIT, now = Date.now()) {
    sweepExpiredRooms(now);
    const max = Math.max(0, clampInt(limit, 0, 20, LIMITS.RECENT_ROOMS_LIMIT));
    if (max === 0) return [];
    return [...rooms.values()]
      .filter((room) => !isRoomExpired(room, now))
      .sort(
        (a, b) =>
          b.lastActiveAt - a.lastActiveAt ||
          b.createdAt - a.createdAt ||
          a.code.localeCompare(b.code)
      )
      .slice(0, max)
      .map((room) => ({
        code: room.code,
        status: getRoomDisplayStatus(room),
        playerCount: room.seats.length,
        roomSize: room.settings.roomSize,
        lastActiveAt: room.lastActiveAt
      }));
  }

  function dispose() {
    for (const room of [...rooms.values()]) {
      disposeRoom(room);
    }
    stopSweepTimerIfEmpty();
  }

  return {
    rooms,
    setOnRoomExpired,
    setOnRoomReset,
    serializeRoom,
    getRoomBySocket,
    findActiveRoom,
    inspectJoinTarget,
    hydrateRoom,
    disposeRoom,
    resetRoomToEmpty,
    rescheduleIdleReset,
    touchRoomActivity,
    sweepExpiredRooms,
    getRecentRooms,
    createRoom,
    joinRoom,
    leaveRoom,
    leaveRoomByPlayerId,
    removePlayerFromRoom,
    disconnectPlayer,
    updateSettings,
    setHostMuted,
    updateProfile,
    kickPlayer,
    markPlayerKicked,
    addBotSeat,
    removeBotSeat,
    reorderSeats,
    shuffleSeats,
    toggleReady,
    startMatch,
    returnToLobby,
    dispose
  };
}
