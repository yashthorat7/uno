import { EVENTS, FACE_EMOTES, SINGLE_TAB_LOCK, normalizeRoomCode } from '@uno/shared';
import { verifyToken } from './auth.js';
import { config } from './config.js';
import { createRoomCoordinator } from './roomCoordinator.js';
import { createUnoMatch } from './unoEngine.js';
import { createVoiceRoomRegistry } from './voice.js';

const FACE_BY_ID = new Map(FACE_EMOTES.map((f) => [f.id, f]));

export function registerSocketHandlers(
  io,
  roomManager,
  voteManager,
  voiceRegistry = createVoiceRoomRegistry(),
  coordinator = createRoomCoordinator({
    io,
    roomManager,
    voiceRegistry,
    getVoteManager: () => voteManager
  })
) {
  const activeSocketsByClient = new Map();

  roomManager.setOnRoomExpired?.((room) => {
    coordinator.cleanupRoomResources(room);
  });

  function startRoomMatch(room) {
    room.match = createUnoMatch(room.seats, room.settings, {
      onTurnTimeout: (timeoutRes) => coordinator.emitDelta(room, timeoutRes)
    });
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
    coordinator.emitDelta(room, res);
  }

  io.on('connection', (socket) => {
    const clientId = String(socket.handshake.auth?.clientId || socket.id).slice(0, 48);
    if (SINGLE_TAB_LOCK) {
      const prevSocket = activeSocketsByClient.get(clientId);
      if (prevSocket && prevSocket.id !== socket.id) {
        const disc = roomManager.disconnectPlayer(prevSocket.id);
        if (disc) {
          prevSocket.leave(disc.room.code);
          coordinator.syncVoiceLeave(disc.room.code, disc.playerId);
          coordinator.broadcastRoomState(disc.room);
        }
        prevSocket.emit(EVENTS.TAB_REPLACED);
        prevSocket.disconnect(true);
      }
      activeSocketsByClient.set(clientId, socket);
    }

    socket.use((packet, next) => {
      if (packet?.[0] === EVENTS.AUTH_CHECK) {
        next();
        return;
      }
      if (!verifyToken(socket.handshake.auth?.token)) {
        socket.emit(EVENTS.AUTH_INVALID);
        socket.disconnect(true);
        next(new Error('unauthorized'));
        return;
      }
      next();
    });

    socket.on(EVENTS.AUTH_CHECK, (ack) => {
      const ok = verifyToken(socket.handshake.auth?.token);
      if (typeof ack === 'function') {
        ack({ ok, passcodeLength: config.familyPasscode.length });
      }
      if (!ok) {
        socket.emit(EVENTS.AUTH_INVALID);
        socket.disconnect(true);
      }
    });

    socket.on(EVENTS.ROOM_CREATE, ({ settings, profile } = {}) => {
      const prev = roomManager.leaveRoom(socket.id, { keepEmptyLobby: true });
      if (prev) {
        socket.leave(prev.room.code);
        coordinator.finalizeDeparture(prev);
      }
      for (const old of roomManager.leaveRoomByPlayerId?.(clientId, { keepEmptyLobby: true }) || []) {
        coordinator.finalizeDeparture(old);
      }

      const room = roomManager.createRoom(socket.id, { id: clientId, ...profile }, settings);
      socket.join(room.code);
      coordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_JOIN, ({ code, profile } = {}) => {
      const cleanCode = normalizeRoomCode(code);
      const current = roomManager.getRoomBySocket(socket.id);
      if (current && current.room.code !== cleanCode) {
        const prev = roomManager.leaveRoom(socket.id, { keepEmptyLobby: true });
        if (prev) {
          socket.leave(prev.room.code);
          coordinator.finalizeDeparture(prev);
        }
      }

      const res = roomManager.joinRoom(socket.id, { id: clientId, ...profile }, cleanCode);
      if (res.error) {
        socket.emit(EVENTS.ROOM_ERROR, { message: res.error });
        return;
      }

      for (const old of roomManager.leaveRoomByPlayerId?.(clientId, {
        excludeCode: res.room.code,
        keepEmptyLobby: true
      }) || []) {
        coordinator.finalizeDeparture(old);
      }
      socket.join(res.room.code);
      coordinator.broadcastRoomState(res.room);
      coordinator.syncActiveMatchToSocket(socket, res.room, clientId);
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

    socket.on(EVENTS.ROOM_HOST_CHECK, (payload, ack) => {
      if (typeof ack !== 'function') return;
      const room = roomManager.findHostedRoom?.({
        code: payload?.code,
        playerId: clientId,
        hostKey: payload?.hostKey
      });
      ack(room ? { exists: true, code: room.code, status: room.status } : { exists: false });
    });

    socket.on(EVENTS.ROOM_LEAVE, () => {
      const res = roomManager.leaveRoom(socket.id, { keepEmptyLobby: true });
      if (!res) return;
      socket.leave(res.room.code);
      coordinator.finalizeDeparture(res);
    });

    socket.on(EVENTS.ROOM_UPDATE_SETTINGS, (patch) => {
      const room = roomManager.updateSettings(socket.id, patch);
      if (!room) return;
      if (!room.settings?.voiceCall) {
        voiceRegistry.clearRoom(room.code);
        io.to(room.code).emit(EVENTS.VOICE_PEERS, { peers: [] });
      }
      coordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_UPDATE_PROFILE, (profile) => {
      const room = roomManager.updateProfile(socket.id, profile || {});
      if (room) coordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_REORDER_SEATS, (payload) => {
      const room = roomManager.reorderSeats(socket.id, payload || {});
      if (room) coordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_KICK, ({ targetId } = {}) => {
      const res = roomManager.kickPlayer(socket.id, targetId);
      if (!res) return;
      const { room, target, empty } = res;
      coordinator.notifyAndDetachSocket(room.code, target.socketId, target.id);
      if (empty) {
        coordinator.cleanupRoomResources(room);
        return;
      }
      coordinator.handlePlayerRemoval(room, target.id, 'kicked');
    });

    socket.on(EVENTS.ROOM_SET_READY, () => {
      const room = roomManager.toggleReady(socket.id);
      if (room) coordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_START, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      const { room, playerId } = found;

      if (room.status === 'playing' && room.match?.isOver() && room.hostId === playerId) {
        room.match.dispose();
        startRoomMatch(room);
        coordinator.sendSnapshots(room);
        return;
      }

      const res = roomManager.startMatch(socket.id);
      if (res.error) {
        socket.emit(EVENTS.ROOM_ERROR, { message: res.error });
        return;
      }

      startRoomMatch(room);
      coordinator.sendSnapshots(room);
      coordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.GAME_SYNC, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      const { room, playerId } = found;
      socket.emit(EVENTS.ROOM_STATE, roomManager.serializeRoom(room));
      coordinator.syncActiveMatchToSocket(socket, room, playerId);
    });

    socket.on(EVENTS.GAME_PLAY, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (found?.room.match) rejectOrEmitPlay(socket, found.room, found.playerId, payload);
    });

    socket.on(EVENTS.GAME_PICK_WILD, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (found?.room.match) rejectOrEmitPlay(socket, found.room, found.playerId, payload);
    });

    socket.on(EVENTS.GAME_DRAW, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      const res = found.room.match.draw(found.playerId);
      if (res) coordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_PASS, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      const res = found.room.match.pass(found.playerId);
      if (res) coordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_CALL_UNO, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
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
      coordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_CATCH_UNO, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      const res = found.room.match.catchUno(found.playerId);
      if (res) coordinator.emitDelta(found.room, res);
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
      coordinator.syncVoiceLeave(found.room.code, found.playerId);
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
        coordinator.syncVoiceLeave(disc.room.code, disc.playerId);
        coordinator.broadcastRoomState(disc.room);
      }
    });
  });
}
