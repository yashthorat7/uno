import { EVENTS } from '@uno/shared';

export function createRoomCoordinator({ io, roomManager, voiceRegistry, getVoteManager }) {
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

  function syncActiveMatchToSocket(socket, room, playerId) {
    if (room.status !== 'playing' || !room.match) return;
    socket.emit(EVENTS.GAME_SNAPSHOT, room.match.getSnapshotFor(playerId));
    const activeVote = getVoteManager?.()?.getActiveVote(room.code);
    if (activeVote) socket.emit(EVENTS.VOTE_STATE, activeVote);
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
      getVoteManager?.()?.clearRoom(room.code);
    }
  }

  function syncVoiceLeave(code, playerId) {
    const peers = voiceRegistry.leave(code, playerId);
    if (peers) io.to(code).emit(EVENTS.VOICE_PEERS, { peers });
  }

  function cleanupRoomResources(room) {
    room.match?.dispose();
    getVoteManager?.()?.clearRoom(room.code);
    voiceRegistry.clearRoom(room.code);
  }

  function closeRoom(room, reason = 'Host left the room') {
    if (!room) return;
    const code = room.code;
    io.to(code).emit(EVENTS.ROOM_CLOSED, { code, reason });
    for (const seat of room.seats) {
      if (!seat.socketId) continue;
      io.sockets?.sockets?.get(seat.socketId)?.leave(code);
    }
    roomManager.disposeRoom(room);
    cleanupRoomResources(room);
  }

  function handlePlayerRemoval(room, playerId, reason = 'left') {
    syncVoiceLeave(room.code, playerId);
    const matchUpdate = room.match ? room.match.removePlayer(playerId, reason) : null;
    if (reason === 'kicked') {
      io.to(room.code).emit(EVENTS.PLAYER_KICKED, { playerId });
    }
    broadcastRoomState(room);
    if (matchUpdate && room.match) {
      emitDelta(room, { kind: 'sync', ...matchUpdate, affectedIds: [] });
    }
  }

  function finalizeDeparture(res) {
    if (!res) return;
    if (res.hostDeferred) {
      syncVoiceLeave(res.room.code, res.playerId);
      broadcastRoomState(res.room);
      return;
    }
    if (res.empty) {
      if (!res.retained) cleanupRoomResources(res.room);
      else syncVoiceLeave(res.room.code, res.playerId);
      return;
    }
    handlePlayerRemoval(res.room, res.playerId, 'left');
  }

  function notifyAndDetachSocket(roomCode, socketId, playerId) {
    if (!socketId) return;
    const targetSocket = io.sockets?.sockets?.get(socketId);
    targetSocket?.leave(roomCode);
    targetSocket?.emit(EVENTS.PLAYER_KICKED, { playerId, self: true });
  }

  function applyVotePenalty(code, targetId) {
    const room = roomManager.rooms.get(code);
    if (!room?.match) return;
    const res = room.match.applyPenalty(targetId, 'penalty', {
      historyExtra: { reason: 'table_vote' }
    });
    if (res) emitDelta(room, res);
  }

  function handleKickPassed(code, targetId) {
    const room = roomManager.rooms.get(code);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === targetId);
    const { empty } = roomManager.removePlayerFromRoom(room, targetId);
    notifyAndDetachSocket(code, seat?.socketId, targetId);
    if (empty) {
      cleanupRoomResources(room);
      return;
    }
    handlePlayerRemoval(room, targetId, 'kicked');
  }

  return {
    broadcastRoomState,
    sendSnapshots,
    syncActiveMatchToSocket,
    emitDelta,
    syncVoiceLeave,
    cleanupRoomResources,
    closeRoom,
    finalizeDeparture,
    notifyAndDetachSocket,
    handlePlayerRemoval,
    applyVotePenalty,
    handleKickPassed
  };
}
