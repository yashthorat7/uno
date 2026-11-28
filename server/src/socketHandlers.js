import { DANCE_EMOTES, EVENTS, FACE_EMOTES } from '@uno/shared';
import { createUnoMatch } from './unoEngine.js';
import { clearVoiceRoom } from './voice.js';

const VALID_FACES = new Set(FACE_EMOTES.map((f) => f.id));
const VALID_DANCES = new Set(DANCE_EMOTES.map((d) => d.id));

export function registerSocketHandlers(io, roomManager, voteManager) {
  function broadcastActiveRooms() {
    io.emit(EVENTS.ROOMS_ACTIVE, roomManager.getActiveRooms());
  }

  function broadcastRoomState(room) {
    io.to(room.code).emit(EVENTS.ROOM_STATE, roomManager.serializeRoom(room));
  }

  function sendSnapshots(room) {
    if (!room.match) return;
    for (const seat of room.seats) {
      io.to(seat.socketId).emit(EVENTS.GAME_SNAPSHOT, room.match.getSnapshotFor(seat.id));
    }
  }

  function emitDelta(room, result) {
    if (!result || !room.match) return;
    const affectedSet = new Set(result.affectedIds || []);
    const base = { ...result };
    delete base.affectedIds;

    for (const seat of room.seats) {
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

  function handlePlayerRemoval(room, playerId, reason) {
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

    socket.emit(EVENTS.ROOMS_ACTIVE, roomManager.getActiveRooms());

    socket.on(EVENTS.ROOMS_LIST, () => {
      socket.emit(EVENTS.ROOMS_ACTIVE, roomManager.getActiveRooms());
    });

    socket.on(EVENTS.ROOM_CREATE, ({ settings, profile } = {}) => {
      const prev = roomManager.leaveRoom(socket.id);
      if (prev) {
        socket.leave(prev.room.code);
        if (prev.empty) {
          prev.room.match?.dispose();
          voteManager.clearRoom(prev.room.code);
          clearVoiceRoom(prev.room.code);
        } else {
          handlePlayerRemoval(prev.room, prev.playerId, 'left');
        }
      }

      const room = roomManager.createRoom(socket.id, { id: clientId, ...profile }, settings);
      socket.join(room.code);
      broadcastRoomState(room);
      broadcastActiveRooms();
    });

    socket.on(EVENTS.ROOM_JOIN, ({ code, profile } = {}) => {
      const prev = roomManager.leaveRoom(socket.id);
      if (prev) {
        socket.leave(prev.room.code);
        if (prev.empty) {
          prev.room.match?.dispose();
          voteManager.clearRoom(prev.room.code);
          clearVoiceRoom(prev.room.code);
        } else {
          handlePlayerRemoval(prev.room, prev.playerId, 'left');
        }
      }

      const res = roomManager.joinRoom(socket.id, { id: clientId, ...profile }, code);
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
      const res = roomManager.leaveRoom(socket.id);
      if (!res) return;
      socket.leave(res.room.code);
      if (res.empty) {
        res.room.match?.dispose();
        voteManager.clearRoom(res.room.code);
        clearVoiceRoom(res.room.code);
        broadcastActiveRooms();
        return;
      }
      handlePlayerRemoval(res.room, res.playerId, 'left');
    });

    socket.on(EVENTS.ROOM_UPDATE_SETTINGS, (patch) => {
      const room = roomManager.updateSettings(socket.id, patch);
      if (room) broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_REORDER_SEATS, (payload) => {
      const room = roomManager.reorderSeats(socket.id, payload || {});
      if (room) broadcastRoomState(room);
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
      broadcastRoomState(room);
      broadcastActiveRooms();
      sendSnapshots(room);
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

    socket.on('disconnect', () => {
      const res = roomManager.leaveRoom(socket.id);
      if (!res) return;
      if (res.empty) {
        res.room.match?.dispose();
        voteManager.clearRoom(res.room.code);
        clearVoiceRoom(res.room.code);
        broadcastActiveRooms();
        return;
      }
      handlePlayerRemoval(res.room, res.playerId, 'left');
    });
  });
}
