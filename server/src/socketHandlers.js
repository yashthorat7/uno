import { DANCE_EMOTES, EVENTS, FACE_EMOTES } from '@uno/shared';
import { verifyToken } from './auth.js';
import { config } from './config.js';
import { createUnoMatch } from './unoEngine.js';
import { createVoiceRoomRegistry } from './voice.js';

const VALID_FACES = new Set(FACE_EMOTES.map((f) => f.id));
const VALID_DANCES = new Set(DANCE_EMOTES.map((d) => d.id));

export function registerSocketHandlers(
  io,
  roomManager,
  voteManager,
  voiceRegistry = createVoiceRoomRegistry()
) {
  const activeSocketsByClient = new Map();

  function broadcastActiveRooms() {
    io.emit?.(EVENTS.ROOMS_ACTIVE, roomManager.getActiveRooms());
  }

  function broadcastRoomState(room) {
    io.to(room.code).emit(EVENTS.ROOM_STATE, roomManager.serializeRoom(room));
  }

  function sendSnapshots(room) {
    if (!room.match) return;
    for (const seat of room.seats) {
      if (!seat.socketId) continue;
      io.to(seat.socketId).emit(EVENTS.GAME_SNAPSHOT, room.match.getSnapshotFor(seat.id));
    }
  }

  function emitDelta(room, result) {
    if (!result || !room.match) return;
    const affectedSet = new Set(result.affectedIds || []);
    const base = { ...result };
    delete base.affectedIds;

    for (const seat of room.seats) {
      if (!seat.socketId) continue;
      const payload = affectedSet.has(seat.id)
        ? {
            ...base,
            hand: room.match.getHand(seat.id),
            unoCalled: room.match.isUnoCalled(seat.id)
          }
        : base;
      io.to(seat.socketId).emit(EVENTS.GAME_DELTA, payload);
    }

    if (result.kind === 'play' && result.card?.color === 'wild') {
      io.to(room.code).emit(EVENTS.GAME_WILD_CALL, {
        playerId: result.actorId,
        playerName: result.actorName,
        color: result.activeColor
      });
    }

    if (result.over && result.podium?.length) {
      io.to(room.code).emit(EVENTS.GAME_OVER, { podium: result.podium });
      voteManager.clearRoom(room.code);
    }
  }

  function syncVoiceLeave(code, playerId) {
    const peers = voiceRegistry.leave(code, playerId);
    if (peers) io.to(code).emit(EVENTS.VOICE_PEERS, { peers });
  }

  function cleanupRoomResources(room) {
    room.match?.dispose();
    voteManager.clearRoom(room.code);
    voiceRegistry.clearRoom(room.code);
  }

  function finalizeDeparture(res) {
    if (!res) return;
    if (res.empty) {
      if (!res.retained) {
        cleanupRoomResources(res.room);
      } else {
        syncVoiceLeave(res.room.code, res.playerId);
      }
      broadcastActiveRooms();
      return;
    }
    handlePlayerRemoval(res.room, res.playerId, 'left');
  }

  roomManager.setOnRoomExpired?.((room) => {
    cleanupRoomResources(room);
    broadcastActiveRooms();
  });

  function handlePlayerRemoval(room, playerId, reason) {
    syncVoiceLeave(room.code, playerId);
    const matchUpdate = room.match ? room.match.removePlayer(playerId) : null;
    if (reason === 'kicked') {
      io.to(room.code).emit(EVENTS.PLAYER_KICKED, { playerId });
    }
    broadcastRoomState(room);
    if (matchUpdate && room.match) {
      emitDelta(room, { kind: 'sync', ...matchUpdate, affectedIds: [] });
    }
    broadcastActiveRooms();
  }

  io.on('connection', (socket) => {
    const clientId = String(socket.handshake.auth?.clientId || socket.id).slice(0, 48);
    const prevSocket = activeSocketsByClient.get(clientId);
    if (prevSocket && prevSocket.id !== socket.id) {
      const prevRoom = roomManager.leaveRoom(prevSocket.id, { keepEmptyLobby: true });
      if (prevRoom) {
        prevSocket.leave(prevRoom.room.code);
        finalizeDeparture(prevRoom);
      }
      prevSocket.emit(EVENTS.TAB_REPLACED);
      prevSocket.disconnect(true);
    }
    activeSocketsByClient.set(clientId, socket);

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

    socket.emit(EVENTS.ROOMS_ACTIVE, roomManager.getActiveRooms());

    socket.on(EVENTS.ROOMS_LIST, () => {
      socket.emit(EVENTS.ROOMS_ACTIVE, roomManager.getActiveRooms());
    });

    socket.on(EVENTS.ROOM_CREATE, ({ settings, profile } = {}) => {
      const prev = roomManager.leaveRoom(socket.id);
      if (prev) {
        socket.leave(prev.room.code);
        finalizeDeparture(prev);
      }

      const room = roomManager.createRoom(socket.id, { id: clientId, ...profile }, settings);
      socket.join(room.code);
      broadcastRoomState(room);
      broadcastActiveRooms();
    });

    socket.on(EVENTS.ROOM_JOIN, ({ code, profile } = {}) => {
      const cleanCode = String(code || '')
        .trim()
        .toUpperCase();
      const current = roomManager.getRoomBySocket(socket.id);
      if (current && current.room.code !== cleanCode) {
        const prev = roomManager.leaveRoom(socket.id, { keepEmptyLobby: true });
        if (prev) {
          socket.leave(prev.room.code);
          finalizeDeparture(prev);
        }
      }

      const res = roomManager.joinRoom(socket.id, { id: clientId, ...profile }, cleanCode);
      if (res.error) {
        socket.emit(EVENTS.ROOM_ERROR, { message: res.error });
        return;
      }

      socket.join(res.room.code);
      broadcastRoomState(res.room);
      broadcastActiveRooms();
      if (res.room.status === 'playing' && res.room.match) {
        socket.emit(EVENTS.GAME_SNAPSHOT, res.room.match.getSnapshotFor(clientId));
        const activeVote = voteManager.getActiveVote(res.room.code);
        if (activeVote) socket.emit(EVENTS.VOTE_STATE, activeVote);
      }
    });

    socket.on(EVENTS.ROOM_LEAVE, () => {
      const res = roomManager.leaveRoom(socket.id, { keepEmptyLobby: true });
      if (!res) return;
      socket.leave(res.room.code);
      finalizeDeparture(res);
    });

    socket.on(EVENTS.ROOM_UPDATE_SETTINGS, (patch) => {
      const room = roomManager.updateSettings(socket.id, patch);
      if (!room) return;
      if (!room.settings?.voiceCall) {
        voiceRegistry.clearRoom(room.code);
        io.to(room.code).emit(EVENTS.VOICE_PEERS, { peers: [] });
      }
      broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_REORDER_SEATS, (payload) => {
      const room = roomManager.reorderSeats(socket.id, payload || {});
      if (room) broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_KICK, ({ targetId } = {}) => {
      const res = roomManager.kickPlayer(socket.id, targetId);
      if (!res) return;
      const { room, target, empty } = res;
      if (target.socketId) {
        const targetSocket = io.sockets.sockets.get(target.socketId);
        targetSocket?.leave(room.code);
        targetSocket?.emit(EVENTS.PLAYER_KICKED, { playerId: target.id, self: true });
      }
      syncVoiceLeave(room.code, target.id);
      const matchUpdate = room.match ? room.match.removePlayer(target.id) : null;
      if (empty) {
        room.match?.dispose();
        voteManager.clearRoom(room.code);
        voiceRegistry.clearRoom(room.code);
        broadcastActiveRooms();
        return;
      }
      io.to(room.code).emit(EVENTS.PLAYER_KICKED, { playerId: target.id });
      broadcastRoomState(room);
      if (matchUpdate && room.match) {
        emitDelta(room, { kind: 'sync', ...matchUpdate, affectedIds: [] });
      }
      broadcastActiveRooms();
    });

    socket.on(EVENTS.ROOM_SET_READY, () => {
      const room = roomManager.toggleReady(socket.id);
      if (room) broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_START, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      const { room, playerId } = found;

      if (room.status === 'playing' && room.match?.isOver() && room.hostId === playerId) {
        room.match.dispose();
        room.match = createUnoMatch(room.seats, room.settings, {
          onTurnTimeout: (timeoutRes) => emitDelta(room, timeoutRes)
        });
        sendSnapshots(room);
        return;
      }

      const res = roomManager.startMatch(socket.id);
      if (res.error) {
        socket.emit(EVENTS.ROOM_ERROR, { message: res.error });
        return;
      }

      room.match = createUnoMatch(room.seats, room.settings, {
        onTurnTimeout: (timeoutRes) => emitDelta(room, timeoutRes)
      });
      sendSnapshots(room);
      broadcastRoomState(room);
      broadcastActiveRooms();
    });

    socket.on(EVENTS.GAME_SYNC, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      const { room, playerId } = found;
      socket.emit(EVENTS.ROOM_STATE, roomManager.serializeRoom(room));
      if (room.status === 'playing' && room.match) {
        socket.emit(EVENTS.GAME_SNAPSHOT, room.match.getSnapshotFor(playerId));
        const activeVote = voteManager.getActiveVote(room.code);
        if (activeVote) socket.emit(EVENTS.VOTE_STATE, activeVote);
      }
    });

    socket.on(EVENTS.GAME_PLAY, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.match) return;
      const res = found.room.match.playCards(found.playerId, payload);
      if (res.status === 'rejected') {
        socket.emit(EVENTS.GAME_REJECTED, {
          hand: found.room.match.getHand(found.playerId),
          unoCalled: found.room.match.isUnoCalled(found.playerId)
        });
        return;
      }
      emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_PICK_WILD, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.match) return;
      const res = found.room.match.playCards(found.playerId, payload);
      if (res.status === 'rejected') {
        socket.emit(EVENTS.GAME_REJECTED, {
          hand: found.room.match.getHand(found.playerId),
          unoCalled: found.room.match.isUnoCalled(found.playerId)
        });
        return;
      }
      emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_DRAW, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.match) return;
      const res = found.room.match.draw(found.playerId);
      if (res) emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_PASS, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.match) return;
      const res = found.room.match.pass(found.playerId);
      if (res) emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_CALL_UNO, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.match) return;
      const res = found.room.match.callUno(found.playerId);
      if (!res) return;
      if (res.kind === 'uno') {
        io.to(found.room.code).emit(EVENTS.GAME_UNO_BANNER, {
          playerId: res.playerId,
          playerName: res.playerName
        });
        return;
      }
      emitDelta(found.room, res);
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
      if (!found) return;
      const type = payload?.type;
      const id = payload?.id;
      if (type === 'face' && VALID_FACES.has(id)) {
        const face = FACE_EMOTES.find((f) => f.id === id);
        socket.to(found.room.code).emit(EVENTS.AVATAR_EMOTE, {
          playerId: found.playerId,
          type: 'face',
          id: face.id,
          glyph: face.glyph
        });
      } else if (type === 'dance' && VALID_DANCES.has(id)) {
        socket.to(found.room.code).emit(EVENTS.AVATAR_EMOTE, {
          playerId: found.playerId,
          type: 'dance',
          id
        });
      }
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
      syncVoiceLeave(found.room.code, found.playerId);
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
      if (activeSocketsByClient.get(clientId) === socket) {
        activeSocketsByClient.delete(clientId);
      }
      roomManager.disconnectPlayer(socket.id, finalizeDeparture);
    });
  });
}
