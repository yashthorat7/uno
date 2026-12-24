import { EVENTS, LIMITS } from '@uno/shared';
import { attachBotRunner } from './botRunner.js';
import * as defaultRoomStore from './roomStore.js';
import { getRoomPublicStatus } from './roomStore.js';
import * as defaultTelemetry from './telemetry.js';

export function createRoomCoordinator({
  io,
  roomManager,
  voiceRegistry,
  getVoteManager,
  telemetry = defaultTelemetry,
  roomStore = defaultRoomStore
}) {
  function broadcastRoomState(room) {
    io.to(room.code).emit(EVENTS.ROOM_STATE, roomManager.serializeRoom(room));
  }

  function broadcastRecentRooms() {
    io.emit?.(EVENTS.ROOM_RECENT, {
      rooms: roomManager.getRecentRooms(LIMITS.RECENT_ROOMS_LIMIT)
    });
  }

  function persistRoomCreated(room) {
    if (!room?.code) return;
    telemetry.runSafe(() => roomStore.saveRoom(room));
  }

  function persistRoomTouch(room, { incrementGames = false, settings = null } = {}) {
    if (!room?.code) return;
    const status = getRoomPublicStatus(room);
    telemetry.runSafe(() =>
      roomStore.touchRoom(room.code, status, {
        incrementGames,
        settings,
        lastActiveAt: room.lastActiveAt,
        room
      })
    );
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

    if (result.winnerRank && result.actorId && room.matchId && !result.over) {
      const actorSeat = room.seats.find((s) => s.id === result.actorId);
      if (!actorSeat?.isBot) {
        const winnerId = result.actorId;
        const rank = result.winnerRank;
        const mId = room.matchId;
        telemetry.runSafe(() =>
          telemetry.recordPlayerMatchFinish?.({
            matchId: mId,
            playerId: winnerId,
            outcome: rank === 1 ? 'won' : 'lost',
            rank,
            won: rank === 1
          })
        );
      }
    }

    if (result.over && result.podium?.length) {
      room.botRunner?.dispose?.();
      room.botRunner = null;
      io.to(room.code).emit(EVENTS.GAME_OVER, { podium: result.podium });
      getVoteManager?.()?.clearRoom(room.code);
      roomManager.touchRoomActivity?.(room.code);
      roomManager.rescheduleIdleReset?.(room);
      if (room.matchId && !room.matchLoggedEnded) {
        room.matchLoggedEnded = true;
        const matchId = room.matchId;
        const durationSeconds = room.matchStartedAt
          ? Math.max(0, Math.round((Date.now() - room.matchStartedAt) / 1000))
          : null;
        const botIds = new Set(room.seats.filter((s) => s.isBot).map((s) => s.id));
        const winners = result.podium
          .filter((p) => p?.id && p?.name && !botIds.has(p.id))
          .map((p) => ({ id: p.id, name: p.name, rank: p.rank }));
        const actorMeta =
          result.actorId && !botIds.has(result.actorId)
            ? room.seatMeta?.get(result.actorId) || {}
            : {};
        telemetry.runSafe(() =>
          telemetry.recordMatchEnd({
            matchId,
            status: 'finished',
            durationSeconds,
            endReason: 'podium',
            winners,
            actor:
              result.actorId && !botIds.has(result.actorId)
                ? { id: result.actorId, name: result.actorName || winners[0]?.name || null }
                : null,
            meta: actorMeta
          })
        );
      }
      broadcastRecentRooms();
    } else {
      room.botRunner?.onAction?.(result);
    }
  }

  function syncVoiceLeave(code, playerId) {
    const peers = voiceRegistry.leave(code, playerId);
    if (!peers) return;
    const payload = voiceRegistry.getPeersWithEpochs?.(code) || { peers };
    io.to(code).emit(EVENTS.VOICE_PEERS, payload);
  }

  function cleanupRoomResources(room, { prevMatch = null, endReason = 'room_expired' } = {}) {
    if (room?.matchId && !room.matchLoggedEnded) {
      room.matchLoggedEnded = true;
      const matchId = room.matchId;
      const endAt =
        endReason === 'match_abandoned' && room.lastConnectedAt ? room.lastConnectedAt : Date.now();
      const durationSeconds = room.matchStartedAt
        ? Math.max(0, Math.round((endAt - room.matchStartedAt) / 1000))
        : null;
      telemetry.runSafe(() =>
        telemetry.recordMatchEnd({
          matchId,
          status: 'abandoned',
          durationSeconds,
          endReason
        })
      );
    }
    room?.botRunner?.dispose?.();
    if (room) room.botRunner = null;
    (prevMatch || room?.match)?.dispose?.();
    getVoteManager?.()?.clearRoom(room.code);
    voiceRegistry.clearRoom(room.code);
  }

  function handleRoomReset(room, { reason = 'empty', hadMatch = false, prevMatch = null } = {}) {
    if (hadMatch || prevMatch || room?.matchId) {
      cleanupRoomResources(room, {
        prevMatch,
        endReason: reason === 'match_finished' ? 'podium' : reason
      });
    } else {
      room?.botRunner?.dispose?.();
      if (room) room.botRunner = null;
      getVoteManager?.()?.clearRoom(room.code);
      voiceRegistry.clearRoom(room.code);
    }
    persistRoomTouch(room);
    broadcastRecentRooms();
  }

  function handleRoomExpired(room) {
    cleanupRoomResources(room, { endReason: 'room_ttl_expired' });
    telemetry.runSafe(() => roomStore.deleteExpiredRooms());
    broadcastRecentRooms();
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
    telemetry.runSafe(() => roomStore.deleteRoom?.(code));
    broadcastRecentRooms();
  }

  function handlePlayerRemoval(room, playerId, reason = 'left', { replacedWithBot = null } = {}) {
    syncVoiceLeave(room.code, playerId);
    const alreadyWon = Boolean(room.match?.isWinner?.(playerId));
    const wasOver = Boolean(room.match?.isOver?.());
    if (
      room.matchId &&
      !room.matchLoggedEnded &&
      !alreadyWon &&
      !wasOver &&
      (reason === 'left' || reason === 'kicked')
    ) {
      const mId = room.matchId;
      telemetry.runSafe(() =>
        telemetry.recordPlayerMatchFinish?.({
          matchId: mId,
          playerId,
          outcome: reason
        })
      );
    }
    if (replacedWithBot && room.match) {
      room.match.renamePlayer?.(playerId, replacedWithBot.id);
      if (reason === 'kicked') {
        io.to(room.code).emit(EVENTS.PLAYER_KICKED, { playerId });
      }
      broadcastRoomState(room);
      sendSnapshots(room);
      if (!room.botRunner) {
        room.botRunner = attachBotRunner(room, {
          emitDelta,
          emitUno: (r, banner) => io.to(r.code).emit(EVENTS.GAME_UNO_BANNER, banner)
        });
        room.botRunner?.start?.();
      } else {
        room.botRunner.onAction?.({
          kind: 'sync',
          turnSeatId: room.match.getTurnSeatId(),
          direction: room.match.getDirection?.(),
          over: room.match.isOver?.()
        });
      }
      return;
    }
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
    if (res.empty) {
      if (!res.reset && !res.expired) {
        if (!res.retained) cleanupRoomResources(res.room);
        else syncVoiceLeave(res.room.code, res.playerId);
      }
      return;
    }
    handlePlayerRemoval(res.room, res.playerId, 'left', {
      replacedWithBot: res.replacedWithBot || null
    });
    persistRoomTouch(res.room);
    broadcastRecentRooms();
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
    roomManager.markPlayerKicked?.(room, targetId);
    const seat = room.seats.find((s) => s.id === targetId);
    const socketId = seat?.socketId;
    const targetName = seat?.name || null;
    const nameVersion = seat?.nameVersion ?? 1;
    const targetMeta = room.seatMeta?.get(targetId) || {};
    const matchId = room.matchId || null;
    const { empty, reset, expired, replacedWithBot } = roomManager.removePlayerFromRoom(
      room,
      targetId
    );
    notifyAndDetachSocket(code, socketId, targetId);
    if (empty) {
      if (!reset && !expired) cleanupRoomResources(room);
    } else {
      handlePlayerRemoval(room, targetId, 'kicked', { replacedWithBot });
      persistRoomTouch(room);
      broadcastRecentRooms();
    }
    telemetry.runSafe(() =>
      telemetry.recordPlayerEvent?.({
        eventType: 'player_kick',
        clientId: targetId,
        playerName: targetName,
        nameVersion,
        meta: targetMeta,
        roomCode: code,
        matchId,
        details: { source: 'vote' },
        skipStats: true
      })
    );
  }

  return {
    broadcastRoomState,
    broadcastRecentRooms,
    persistRoomCreated,
    persistRoomTouch,
    sendSnapshots,
    syncActiveMatchToSocket,
    emitDelta,
    syncVoiceLeave,
    cleanupRoomResources,
    handleRoomReset,
    handleRoomExpired,
    closeRoom,
    finalizeDeparture,
    notifyAndDetachSocket,
    handlePlayerRemoval,
    applyVotePenalty,
    handleKickPassed
  };
}
