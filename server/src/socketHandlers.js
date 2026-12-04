import { randomUUID } from 'node:crypto';
import { EVENTS, FACE_EMOTES, LIMITS, SINGLE_TAB_LOCK, normalizeRoomCode } from '@uno/shared';
import { createRoomCoordinator } from './roomCoordinator.js';
import * as defaultRoomStore from './roomStore.js';
import { createTelemetry, extractClientMeta } from './telemetry.js';
import { createUnoMatch } from './unoEngine.js';
import { createVoiceRoomRegistry } from './voice.js';

const FACE_BY_ID = new Map(FACE_EMOTES.map((f) => [f.id, f]));
const defaultTelemetry = createTelemetry();

export function registerSocketHandlers(
  io,
  roomManager,
  voteManager,
  voiceRegistry = createVoiceRoomRegistry(),
  coordinator = null,
  telemetry = defaultTelemetry,
  roomStore = defaultRoomStore
) {
  const activeCoordinator =
    coordinator ||
    createRoomCoordinator({
      io,
      roomManager,
      voiceRegistry,
      getVoteManager: () => voteManager,
      telemetry,
      roomStore
    });
  const activeSocketsByClient = new Map();
  const socketMetaMap = new WeakMap();

  roomManager.setOnRoomExpired?.((room) => {
    activeCoordinator.handleRoomExpired?.(room);
  });
  roomManager.setOnRoomReset?.((room, info) => {
    activeCoordinator.handleRoomReset?.(room, info);
  });

  function getSocketMeta(socket) {
    return socketMetaMap.get(socket) || extractClientMeta(socket);
  }

  function startRoomMatch(room) {
    room.matchId = randomUUID();
    room.matchStartedAt = Date.now();
    room.matchLoggedEnded = false;
    room.match = createUnoMatch(room.seats, room.settings, {
      onTurnTimeout: (timeoutRes) => activeCoordinator.emitDelta(room, timeoutRes)
    });
  }

  function logMatchStartAsync(room, creatorId, creatorMeta) {
    const creatorSeat = room.seats.find((s) => s.id === creatorId) || room.seats[0];
    const nowIso = new Date().toISOString();
    const participants = room.seats.map((s) => {
      const m = room.seatMeta?.get(s.id) || {};
      return {
        clientId: s.id,
        playerName: s.name,
        nameVersion: s.nameVersion || 1,
        ipAddress: m.ipAddress || null,
        deviceType: m.deviceType || 'unknown',
        os: m.os || 'unknown',
        browser: m.browser || 'unknown',
        joinedAt: nowIso
      };
    });
    const matchId = room.matchId;
    const roomCode = room.code;
    const totalPlayers = room.seats.length;
    telemetry.runSafe(() =>
      telemetry.recordMatchStart({
        matchId,
        roomCode,
        mode: 'multiplayer',
        creator: {
          clientId: creatorSeat?.id || creatorId,
          playerName: creatorSeat?.name || null,
          nameVersion: creatorSeat?.nameVersion ?? 1,
          ipAddress: creatorMeta?.ipAddress || null
        },
        participants,
        totalPlayers,
        meta: creatorMeta
      })
    );
  }

  function logDepartureAsync(dep, clientId, meta) {
    if (!dep?.room) return;
    telemetry.runSafe(() =>
      telemetry.logAppEvent({
        eventType: 'room_leave',
        clientId: dep.playerId || clientId,
        playerName: dep.removed?.name || null,
        nameVersion: dep.removed?.nameVersion ?? null,
        meta,
        roomCode: dep.room.code,
        matchId: dep.room.matchId || null
      })
    );
  }

  function rejectOrEmitPlay(socket, room, playerId, payload) {
    const res = room.match.playCards(playerId, payload);
    if (res.status === 'rejected') {
      socket.emit(EVENTS.GAME_REJECTED, {
        hand: room.match.getHand(playerId),
        unoCalled: room.match.isUnoCalled(playerId)
      });
      return;
    }
    activeCoordinator.emitDelta(room, res);
  }

  io.on('connection', (socket) => {
    const clientId = String(socket.handshake.auth?.clientId || socket.id).slice(0, 48);
    const clientMeta = extractClientMeta(socket);
    socketMetaMap.set(socket, clientMeta);

    if (SINGLE_TAB_LOCK) {
      const prevSocket = activeSocketsByClient.get(clientId);
      if (prevSocket && prevSocket.id !== socket.id) {
        const disc = roomManager.disconnectPlayer(prevSocket.id);
        if (disc) {
          prevSocket.leave(disc.room.code);
          activeCoordinator.syncVoiceLeave(disc.room.code, disc.playerId);
          activeCoordinator.broadcastRoomState(disc.room);
        }
        prevSocket.emit(EVENTS.TAB_REPLACED);
        prevSocket.disconnect(true);
      }
      activeSocketsByClient.set(clientId, socket);
    }

    socket.emit(EVENTS.ROOM_RECENT, {
      rooms: roomManager.getRecentRooms?.(LIMITS.RECENT_ROOMS_LIMIT) || []
    });

    socket.on(EVENTS.ROOM_CREATE, ({ settings, profile } = {}) => {
      const prev = roomManager.leaveRoom(socket.id, { keepEmptyLobby: true });
      if (prev) {
        socket.leave(prev.room.code);
        activeCoordinator.finalizeDeparture(prev);
        logDepartureAsync(prev, clientId, getSocketMeta(socket));
      }
      for (const old of roomManager.leaveRoomByPlayerId?.(clientId, { keepEmptyLobby: true }) || []) {
        activeCoordinator.finalizeDeparture(old);
        logDepartureAsync(old, clientId, getSocketMeta(socket));
      }

      const room = roomManager.createRoom(socket.id, { id: clientId, ...profile }, settings);
      const meta = getSocketMeta(socket);
      if (!room.seatMeta) room.seatMeta = new Map();
      room.seatMeta.set(clientId, meta);
      socket.join(room.code);
      activeCoordinator.broadcastRoomState(room);
      activeCoordinator.persistRoomCreated?.(room, meta);
      activeCoordinator.broadcastRecentRooms?.();

      const hostSeat = room.seats.find((s) => s.id === clientId);
      telemetry.runSafe(async () => {
        await telemetry.recordNameVersion({
          clientId,
          playerName: hostSeat?.name,
          nameVersion: hostSeat?.nameVersion ?? 1,
          meta
        });
        await telemetry.logAppEvent({
          eventType: 'room_create',
          clientId,
          playerName: hostSeat?.name,
          nameVersion: hostSeat?.nameVersion ?? 1,
          meta,
          roomCode: room.code,
          details: { roomSize: room.settings.roomSize }
        });
      });
    });

    socket.on(EVENTS.ROOM_JOIN, ({ code, profile } = {}, ack) => {
      const cleanCode = normalizeRoomCode(code);
      const current = roomManager.getRoomBySocket(socket.id);
      if (current && current.room.code !== cleanCode) {
        const prev = roomManager.leaveRoom(socket.id, { keepEmptyLobby: true });
        if (prev) {
          socket.leave(prev.room.code);
          activeCoordinator.finalizeDeparture(prev);
          logDepartureAsync(prev, clientId, getSocketMeta(socket));
        }
      }

      const res = roomManager.joinRoom(socket.id, { id: clientId, ...profile }, cleanCode);
      if (res.error) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        else socket.emit(EVENTS.ROOM_ERROR, { message: res.error });
        return;
      }

      for (const old of roomManager.leaveRoomByPlayerId?.(clientId, {
        excludeCode: res.room.code,
        keepEmptyLobby: true
      }) || []) {
        activeCoordinator.finalizeDeparture(old);
        logDepartureAsync(old, clientId, getSocketMeta(socket));
      }
      const meta = getSocketMeta(socket);
      if (!res.room.seatMeta) res.room.seatMeta = new Map();
      res.room.seatMeta.set(clientId, meta);
      socket.join(res.room.code);
      activeCoordinator.broadcastRoomState(res.room);
      activeCoordinator.syncActiveMatchToSocket(socket, res.room, clientId);
      if (typeof ack === 'function') {
        ack({ ok: true, code: res.room.code, status: res.room.status });
      }
      activeCoordinator.persistRoomTouch?.(res.room);
      activeCoordinator.broadcastRecentRooms?.();

      const seat = res.room.seats.find((s) => s.id === clientId);
      const eventType = res.reconnected ? 'room_rejoin' : 'room_join';
      telemetry.runSafe(async () => {
        await telemetry.recordNameVersion({
          clientId,
          playerName: seat?.name || profile?.name,
          nameVersion: seat?.nameVersion ?? profile?.nameVersion ?? 1,
          meta
        });
        await telemetry.logAppEvent({
          eventType,
          clientId,
          playerName: seat?.name || profile?.name || null,
          nameVersion: seat?.nameVersion ?? profile?.nameVersion ?? 1,
          meta,
          roomCode: res.room.code,
          matchId: res.room.matchId || null
        });
        if (res.room.status === 'playing' && res.room.matchId) {
          await telemetry.recordMatchParticipant({
            matchId: res.room.matchId,
            participant: {
              clientId,
              playerName: seat?.name || profile?.name || 'Player',
              nameVersion: seat?.nameVersion ?? profile?.nameVersion ?? 1,
              ...meta,
              joinedAt: new Date().toISOString()
            }
          });
        }
      });
    });

    socket.on(EVENTS.ROOM_ACTIVE_CHECK, (payload, ack) => {
      if (typeof ack !== 'function') return;
      const room = roomManager.findActiveRoom?.({
        code: payload?.code,
        playerId: clientId,
        hostKey: payload?.hostKey
      });
      ack(room ? { exists: true, code: room.code, status: room.status } : { exists: false });
    });

    socket.on(EVENTS.ROOM_RECENT, (arg1, arg2) => {
      const ack = typeof arg1 === 'function' ? arg1 : typeof arg2 === 'function' ? arg2 : null;
      const payload = { rooms: roomManager.getRecentRooms?.(LIMITS.RECENT_ROOMS_LIMIT) || [] };
      if (ack) ack(payload);
      else socket.emit(EVENTS.ROOM_RECENT, payload);
    });

    socket.on(EVENTS.ROOM_LEAVE, () => {
      const res = roomManager.leaveRoom(socket.id, { keepEmptyLobby: true });
      if (!res) return;
      socket.leave(res.room.code);
      activeCoordinator.finalizeDeparture(res);
      logDepartureAsync(res, clientId, getSocketMeta(socket));
    });

    socket.on(EVENTS.ROOM_UPDATE_SETTINGS, (patch) => {
      const room = roomManager.updateSettings(socket.id, patch);
      if (!room) return;
      if (!room.settings?.voiceCall) {
        voiceRegistry.clearRoom(room.code);
        io.to(room.code).emit(EVENTS.VOICE_PEERS, { peers: [] });
      }
      activeCoordinator.broadcastRoomState(room);
      activeCoordinator.persistRoomTouch?.(room, { settings: room.settings });
      activeCoordinator.broadcastRecentRooms?.();
    });

    socket.on(EVENTS.ROOM_UPDATE_PROFILE, (profile) => {
      const room = roomManager.updateProfile(socket.id, profile || {});
      if (!room) return;
      activeCoordinator.broadcastRoomState(room);
      if (profile?.name !== undefined) {
        const seat = room.seats.find((s) => s.id === clientId);
        const meta = getSocketMeta(socket);
        if (seat) {
          telemetry.runSafe(() =>
            telemetry.recordNameVersion({
              clientId,
              playerName: seat.name,
              nameVersion: seat.nameVersion ?? 1,
              meta
            })
          );
        }
      }
    });

    socket.on(EVENTS.ROOM_REORDER_SEATS, (payload) => {
      const room = roomManager.reorderSeats(socket.id, payload || {});
      if (room) activeCoordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_KICK, ({ targetId } = {}) => {
      const res = roomManager.kickPlayer(socket.id, targetId);
      if (!res) return;
      const { room, target, empty, reset, expired } = res;
      activeCoordinator.notifyAndDetachSocket(room.code, target.socketId, target.id);
      if (empty) {
        if (!reset && !expired) activeCoordinator.cleanupRoomResources(room);
      } else {
        activeCoordinator.handlePlayerRemoval(room, target.id, 'kicked');
        activeCoordinator.persistRoomTouch?.(room);
        activeCoordinator.broadcastRecentRooms?.();
      }
      telemetry.runSafe(() =>
        telemetry.logAppEvent({
          eventType: 'player_kick',
          clientId: target.id,
          playerName: target.name,
          nameVersion: target.nameVersion ?? 1,
          roomCode: room.code,
          matchId: room.matchId || null,
          details: { byClientId: clientId, source: 'host' }
        })
      );
    });

    socket.on(EVENTS.ROOM_SET_READY, () => {
      const room = roomManager.toggleReady(socket.id);
      if (room) activeCoordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_START, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      const { room, playerId } = found;
      const meta = getSocketMeta(socket);

      if (room.status === 'playing' && room.match?.isOver() && room.hostId === playerId) {
        room.match.dispose();
        startRoomMatch(room);
        roomManager.touchRoomActivity?.(room.code);
        activeCoordinator.sendSnapshots(room);
        activeCoordinator.persistRoomTouch?.(room);
        activeCoordinator.broadcastRecentRooms?.();
        logMatchStartAsync(room, playerId, meta);
        return;
      }

      const res = roomManager.startMatch(socket.id);
      if (res.error) {
        socket.emit(EVENTS.ROOM_ERROR, { message: res.error });
        return;
      }

      startRoomMatch(room);
      activeCoordinator.sendSnapshots(room);
      activeCoordinator.broadcastRoomState(room);
      activeCoordinator.persistRoomTouch?.(room);
      activeCoordinator.broadcastRecentRooms?.();
      logMatchStartAsync(room, playerId, meta);
    });

    socket.on(EVENTS.GAME_SYNC, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      const { room, playerId } = found;
      socket.emit(EVENTS.ROOM_STATE, roomManager.serializeRoom(room));
      activeCoordinator.syncActiveMatchToSocket(socket, room, playerId);
    });

    socket.on(EVENTS.GAME_PLAY, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (found?.room.match) {
        roomManager.touchRoomActivity?.(found.room.code);
        rejectOrEmitPlay(socket, found.room, found.playerId, payload);
      }
    });

    socket.on(EVENTS.GAME_PICK_WILD, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (found?.room.match) {
        roomManager.touchRoomActivity?.(found.room.code);
        rejectOrEmitPlay(socket, found.room, found.playerId, payload);
      }
    });

    socket.on(EVENTS.GAME_DRAW, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      roomManager.touchRoomActivity?.(found.room.code);
      const res = found.room.match.draw(found.playerId);
      if (res) activeCoordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_PASS, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      roomManager.touchRoomActivity?.(found.room.code);
      const res = found.room.match.pass(found.playerId);
      if (res) activeCoordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_CALL_UNO, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      roomManager.touchRoomActivity?.(found.room.code);
      const res = found.room.match.callUno(found.playerId);
      if (!res) return;
      if (res.kind === 'uno') {
        io.to(found.room.code).emit(EVENTS.GAME_UNO_BANNER, {
          playerId: res.playerId,
          playerName: res.playerName,
          unoVulnerableId: res.unoVulnerableId ?? null,
          postTurnUnoId: res.postTurnUnoId ?? null
        });
        return;
      }
      if (res.unoBanner) {
        io.to(found.room.code).emit(EVENTS.GAME_UNO_BANNER, res.unoBanner);
      }
      activeCoordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_CATCH_UNO, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      roomManager.touchRoomActivity?.(found.room.code);
      const res = found.room.match.catchUno(found.playerId);
      if (res) activeCoordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.VOTE_START, ({ targetId, kind } = {}) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      voteManager.startVote(
        found.room,
        found.playerId,
        targetId,
        kind === 'penalty' ? 'penalty' : 'kick'
      );
    });

    socket.on(EVENTS.VOTE_CAST, ({ approve } = {}) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      voteManager.castVote(found.room, found.playerId, Boolean(approve));
    });

    socket.on(EVENTS.AVATAR_LOOK, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      const yaw = Number(payload?.yaw);
      const pitch = Number(payload?.pitch);
      if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
      socket.to(found.room.code).volatile.emit(EVENTS.AVATAR_LOOK, {
        playerId: found.playerId,
        yaw: Math.max(-1.4, Math.min(1.4, yaw)),
        pitch: Math.max(-1.1, Math.min(1.1, pitch))
      });
    });

    socket.on(EVENTS.AVATAR_EMOTE, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || payload?.type !== 'face') return;
      const face = FACE_BY_ID.get(payload.id);
      if (!face) return;
      socket.to(found.room.code).emit(EVENTS.AVATAR_EMOTE, {
        playerId: found.playerId,
        type: 'face',
        id: face.id,
        glyph: face.glyph
      });
    });

    socket.on(EVENTS.VOICE_JOIN, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.settings?.voiceCall) return;
      const peers = voiceRegistry.join(found.room.code, found.playerId);
      io.to(found.room.code).emit(EVENTS.VOICE_PEERS, { peers });
    });

    socket.on(EVENTS.VOICE_LEAVE, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      activeCoordinator.syncVoiceLeave(found.room.code, found.playerId);
    });

    socket.on(EVENTS.VOICE_SIGNAL, ({ targetId, description, candidate } = {}) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.settings?.voiceCall) return;
      const target = String(targetId || '').trim();
      if (!target || target === found.playerId) return;
      const targetSeat = found.room.seats.find((s) => s.id === target);
      if (!targetSeat?.socketId) return;
      if (!description && candidate === undefined) return;
      io.to(targetSeat.socketId).emit(EVENTS.VOICE_SIGNAL, {
        senderId: found.playerId,
        ...(description ? { description } : {}),
        ...(candidate !== undefined ? { candidate } : {})
      });
    });

    socket.on('disconnect', () => {
      if (SINGLE_TAB_LOCK && activeSocketsByClient.get(clientId) === socket) {
        activeSocketsByClient.delete(clientId);
      }
      const disc = roomManager.disconnectPlayer(socket.id);
      if (disc) {
        activeCoordinator.syncVoiceLeave(disc.room.code, disc.playerId);
        activeCoordinator.broadcastRoomState(disc.room);
      }
    });
  });
}
