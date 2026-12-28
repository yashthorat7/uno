import { randomUUID } from 'node:crypto';
import { EVENTS, FACE_EMOTES, LIMITS, SINGLE_TAB_LOCK, normalizeRoomCode } from '@uno/shared';
import { attachBotRunner } from './botRunner.js';
import { createRoomCoordinator } from './roomCoordinator.js';
import * as defaultRoomStore from './roomStore.js';
import { createTelemetry, extractClientMeta } from './telemetry.js';
import { createUnoMatch } from './unoEngine.js';
import {
  createRoomVoiceModeStore,
  isLivekitConfigured,
  mintVoiceToken,
  setLivekitParticipantMuted
} from './livekit.js';
import { createVoiceRoomRegistry } from './voice.js';

const FACE_BY_ID = new Map(FACE_EMOTES.map((f) => [f.id, f]));
const defaultTelemetry = createTelemetry();
const VOICE_PAIR_GRACE_MS = 12_000;
const VOICE_PAIR_RESET_COOLDOWN_MS = 15_000;
const MAX_SDP_BYTES = 65536;

function isValidVoiceDescription(desc) {
  return Boolean(
    desc &&
    typeof desc === 'object' &&
    (desc.type === 'offer' || desc.type === 'answer') &&
    typeof desc.sdp === 'string' &&
    desc.sdp.length > 0 &&
    desc.sdp.length <= MAX_SDP_BYTES
  );
}

function isValidVoiceCandidate(candidate) {
  if (candidate === null) return true;
  return Boolean(
    candidate && typeof candidate === 'object' && typeof candidate.candidate === 'string'
  );
}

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
  const pairResetCooldown = new Map();
  const pairResetAttempts = new Map();
  const lastVoiceStateEmitAt = new Map();
  const voiceModeStore = createRoomVoiceModeStore();
  let voiceMonitorTimer = null;

  function getRoomVoiceMode(code) {
    if (!isLivekitConfigured() || voiceModeStore.isFallback(code)) return 'p2p';
    return 'livekit';
  }

  function sanitizeFallbackReason(raw) {
    const trimmed = typeof raw === 'string' ? raw.trim().slice(0, 32) : '';
    return trimmed || 'client_fallback';
  }

  function emitVoicePeers(code) {
    const payload = voiceRegistry.getPeersWithEpochs?.(code) || {
      peers: voiceRegistry.getPeers(code)
    };
    io.to(code).emit(EVENTS.VOICE_PEERS, payload);
    return payload;
  }

  function getVoiceStateThrottleMs(code) {
    const peerCount = voiceRegistry.getPeers(code).length;
    return Math.max(1200, Math.min(3500, peerCount * 180));
  }

  function emitVoiceState(code, now = Date.now()) {
    const state = voiceRegistry.getRoomVoiceState?.(code) || { states: {} };
    voiceRegistry.consumeRoomStateChanged?.(code);
    lastVoiceStateEmitAt.set(code, now);
    io.to(code).emit(EVENTS.VOICE_STATE, state);
    return state;
  }

  function clearVoiceTracking(code) {
    lastVoiceStateEmitAt.delete(code);
    voiceModeStore.clear(code);
    const prefix = `${code}:`;
    for (const k of Array.from(pairResetCooldown.keys())) {
      if (k.startsWith(prefix)) pairResetCooldown.delete(k);
    }
    for (const k of Array.from(pairResetAttempts.keys())) {
      if (k.startsWith(prefix)) pairResetAttempts.delete(k);
    }
  }

  function runVoiceMonitorTick() {
    if (typeof voiceRegistry.auditRoom !== 'function') return;
    const now = Date.now();
    let hasVoiceRooms = false;
    for (const room of roomManager.rooms.values()) {
      if (!room.settings?.voiceCall) continue;
      if (voiceRegistry.getPeers(room.code).length === 0) continue;
      hasVoiceRooms = true;
      const activeSeatIds = new Set(
        room.seats.filter((s) => !s.isBot && s.connected !== false && s.socketId).map((s) => s.id)
      );
      const { pruned, missingPairs, peers, epochs } = voiceRegistry.auditRoom(
        room.code,
        activeSeatIds,
        now,
        VOICE_PAIR_GRACE_MS
      );
      if (pruned) {
        io.to(room.code).emit(EVENTS.VOICE_PEERS, { peers, epochs });
        emitVoiceState(room.code, now);
      } else if (
        voiceRegistry.isRoomStateDirty?.(room.code) &&
        now - (lastVoiceStateEmitAt.get(room.code) || 0) >= getVoiceStateThrottleMs(room.code)
      ) {
        emitVoiceState(room.code, now);
      }
      // skip p2p pair resets while room uses livekit sfu
      if (getRoomVoiceMode(room.code) === 'livekit') continue;
      const activeMissingKeys = new Set();
      const seatById = new Map(room.seats.map((s) => [s.id, s]));
      for (const [idA, idB] of missingPairs) {
        const seatA = seatById.get(idA);
        const seatB = seatById.get(idB);
        if (!seatA?.socketId || !seatB?.socketId) continue;
        const [offererId, answererId] = idA < idB ? [idA, idB] : [idB, idA];
        const pairKey = `${room.code}:${offererId}:${answererId}`;
        activeMissingKeys.add(pairKey);
        const lastReset = pairResetCooldown.get(pairKey) || 0;
        if (now - lastReset < VOICE_PAIR_RESET_COOLDOWN_MS) continue;
        pairResetCooldown.set(pairKey, now);
        const attempts = (pairResetAttempts.get(pairKey) || 0) + 1;
        pairResetAttempts.set(pairKey, attempts);
        const pairGen = voiceRegistry.bumpPairGen?.(room.code, offererId, answererId) ?? 0;
        const relayOnly = attempts % 2 === 0;
        const offererSeat = seatById.get(offererId);
        const answererSeat = seatById.get(answererId);
        io.to(offererSeat.socketId).emit(EVENTS.VOICE_PEERS, { peers, epochs });
        io.to(answererSeat.socketId).emit(EVENTS.VOICE_PEERS, { peers, epochs });
        // reset only the offerer to avoid double-teardown offer glare
        io.to(offererSeat.socketId).emit(EVENTS.VOICE_RESET, {
          senderId: answererId,
          reason: 'audit',
          pairGen,
          ...(relayOnly ? { relayOnly: true } : {})
        });
      }
      const roomPrefix = `${room.code}:`;
      for (const k of Array.from(pairResetAttempts.keys())) {
        if (k.startsWith(roomPrefix) && !activeMissingKeys.has(k)) {
          pairResetAttempts.delete(k);
        }
      }
    }
    for (const [k, ts] of pairResetCooldown) {
      if (now - ts > VOICE_PAIR_RESET_COOLDOWN_MS * 4) pairResetCooldown.delete(k);
    }
    if (!hasVoiceRooms && voiceMonitorTimer) {
      clearInterval(voiceMonitorTimer);
      voiceMonitorTimer = null;
      pairResetCooldown.clear();
      pairResetAttempts.clear();
      lastVoiceStateEmitAt.clear();
    }
  }

  function ensureVoiceMonitor() {
    if (voiceMonitorTimer || typeof voiceRegistry.auditRoom !== 'function') return;
    voiceMonitorTimer = setInterval(runVoiceMonitorTick, LIMITS.VOICE_MONITOR_MS);
    voiceMonitorTimer.unref?.();
  }

  io.httpServer?.once?.('close', () => {
    if (voiceMonitorTimer) {
      clearInterval(voiceMonitorTimer);
      voiceMonitorTimer = null;
    }
  });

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
    room.botRunner?.dispose?.();
    room.botRunner = null;
    room.matchId = randomUUID();
    room.matchStartedAt = Date.now();
    room.matchLoggedEnded = false;
    room.match = createUnoMatch(room.seats, room.settings, {
      onTurnTimeout: (timeoutRes) => activeCoordinator.emitDelta(room, timeoutRes)
    });
    room.botRunner = attachBotRunner(room, {
      emitDelta: (r, res) => activeCoordinator.emitDelta(r, res),
      emitUno: (r, banner) => io.to(r.code).emit(EVENTS.GAME_UNO_BANNER, banner)
    });
  }

  function logMatchStartAsync(room, starterId, starterMeta) {
    const starterSeat = room.seats.find((s) => s.id === starterId) || room.seats[0];
    const participants = room.seats
      .filter((s) => !s.isBot)
      .map((s) => ({
        id: s.id,
        name: s.name,
        v: s.nameVersion || 1,
        meta: room.seatMeta?.get(s.id) || {}
      }));
    const matchId = room.matchId;
    const roomCode = room.code;
    const totalPlayers = room.seats.length;
    telemetry.runSafe(() =>
      telemetry.recordMatchStart({
        matchId,
        roomCode,
        mode: 'multiplayer',
        participants,
        totalPlayers,
        settings: room.settings,
        starter: { id: starterSeat?.id || starterId, name: starterSeat?.name || null },
        meta: starterMeta || room.seatMeta?.get(starterId) || {}
      })
    );
  }

  function logDepartureAsync(dep, clientId, meta) {
    if (!dep?.room) return;
    telemetry.runSafe(() =>
      telemetry.recordPlayerEvent?.({
        eventType: 'room_leave',
        clientId: dep.playerId || clientId,
        playerName: dep.removed?.name || null,
        nameVersion: dep.removed?.nameVersion ?? 1,
        meta,
        roomCode: dep.room.code,
        matchId: dep.room.matchId || null,
        skipStats: true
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
      const meta = getSocketMeta(socket);
      const prev = roomManager.leaveRoom(socket.id);
      if (prev) {
        socket.leave(prev.room.code);
        activeCoordinator.finalizeDeparture(prev);
        logDepartureAsync(prev, clientId, meta);
      }
      for (const old of roomManager.leaveRoomByPlayerId?.(clientId) || []) {
        activeCoordinator.finalizeDeparture(old);
        logDepartureAsync(old, clientId, meta);
      }

      const room = roomManager.createRoom(socket.id, { id: clientId, ...profile }, settings);
      if (!room.seatMeta) room.seatMeta = new Map();
      room.seatMeta.set(clientId, meta);
      socket.join(room.code);
      activeCoordinator.broadcastRoomState(room);
      activeCoordinator.persistRoomCreated?.(room);
      activeCoordinator.broadcastRecentRooms?.();

      const hostSeat = room.seats.find((s) => s.id === clientId);
      telemetry.runSafe(() =>
        telemetry.recordPlayerEvent({
          eventType: 'room_create',
          clientId,
          playerName: hostSeat?.name,
          nameVersion: hostSeat?.nameVersion ?? 1,
          meta,
          roomCode: room.code,
          details: {
            roomSize: room.settings.roomSize,
            mistakeMode: room.settings.mistakeMode,
            voiceCall: Boolean(room.settings.voiceCall)
          }
        })
      );
    });

    socket.on(EVENTS.ROOM_JOIN, ({ code, profile } = {}, ack) => {
      const meta = getSocketMeta(socket);
      const cleanCode = normalizeRoomCode(code);

      const res = roomManager.joinRoom(socket.id, { id: clientId, ...profile }, cleanCode);
      if (res.error) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        else socket.emit(EVENTS.ROOM_ERROR, { message: res.error });
        return;
      }

      for (const old of roomManager.leaveRoomByPlayerId?.(clientId, {
        excludeCode: res.room.code
      }) || []) {
        if (old.removed?.socketId === socket.id || socket.rooms?.has?.(old.room.code)) {
          socket.leave(old.room.code);
        }
        activeCoordinator.finalizeDeparture(old);
        logDepartureAsync(old, clientId, meta);
      }
      if (!res.room.seatMeta) res.room.seatMeta = new Map();
      res.room.seatMeta.set(clientId, meta);
      if (res.renamedFrom) {
        activeCoordinator.syncVoiceLeave(res.room.code, res.renamedFrom);
      }
      socket.join(res.room.code);
      if (res.reclaimedBot) {
        res.room.botRunner?.onPlayerReclaimed?.(res.renamedFrom, clientId);
        if (!res.room.seats.some((s) => s.isBot)) {
          res.room.botRunner?.dispose?.();
          res.room.botRunner = null;
        }
      }
      activeCoordinator.broadcastRoomState(res.room);
      if (res.room.settings?.voiceCall) {
        const vp = voiceRegistry.getPeersWithEpochs?.(res.room.code);
        if (vp?.peers?.length) socket.emit(EVENTS.VOICE_PEERS, vp);
      }
      if (res.reclaimedBot) {
        activeCoordinator.sendSnapshots(res.room);
        const activeVote = voteManager?.getActiveVote?.(res.room.code);
        if (activeVote) socket.emit(EVENTS.VOTE_STATE, activeVote);
      } else {
        activeCoordinator.syncActiveMatchToSocket(socket, res.room, clientId);
      }
      if (typeof ack === 'function') {
        ack({ ok: true, code: res.room.code, status: res.room.status });
      }
      activeCoordinator.persistRoomTouch?.(res.room);
      activeCoordinator.broadcastRecentRooms?.();

      const seat = res.room.seats.find((s) => s.id === clientId);
      const eventType = res.reconnected ? 'room_rejoin' : 'room_join';
      telemetry.runSafe(async () => {
        await telemetry.recordPlayerEvent({
          eventType,
          clientId,
          playerName: seat?.name || profile?.name,
          nameVersion: seat?.nameVersion ?? profile?.nameVersion ?? 1,
          meta,
          page: res.room.status === 'playing' ? '/game' : '/lobby',
          roomCode: res.room.code,
          matchId: res.room.matchId || null
        });
        if (res.room.status === 'playing' && res.room.matchId) {
          await telemetry.recordMatchParticipant({
            matchId: res.room.matchId,
            participant: {
              id: clientId,
              name: seat?.name || profile?.name || 'Player',
              v: seat?.nameVersion ?? profile?.nameVersion ?? 1,
              meta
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
      const targetCode = normalizeRoomCode(payload?.targetCode);
      const target =
        targetCode && (!room || room.code !== targetCode)
          ? roomManager.inspectJoinTarget?.(
              { playerId: clientId, hostKey: payload?.hostKey },
              targetCode
            )
          : null;
      ack(
        room
          ? {
              exists: true,
              code: room.code,
              status: room.status,
              ...(targetCode ? { isHost: room.hostId === clientId } : {}),
              ...(target ? { target } : {})
            }
          : {
              exists: false,
              ...(target ? { target } : {})
            }
      );
    });

    socket.on(EVENTS.ROOM_RECENT, (arg1, arg2) => {
      const ack = typeof arg1 === 'function' ? arg1 : typeof arg2 === 'function' ? arg2 : null;
      const payload = { rooms: roomManager.getRecentRooms?.(LIMITS.RECENT_ROOMS_LIMIT) || [] };
      if (ack) ack(payload);
      else socket.emit(EVENTS.ROOM_RECENT, payload);
    });

    socket.on(EVENTS.ROOM_LEAVE, (payload) => {
      const res = roomManager.leaveRoom(socket.id);
      if (res) {
        socket.leave(res.room.code);
        activeCoordinator.finalizeDeparture(res);
        logDepartureAsync(res, clientId, getSocketMeta(socket));
        return;
      }
      const cleanCode = normalizeRoomCode(payload?.code);
      if (!cleanCode) return;
      const meta = getSocketMeta(socket);
      for (const old of roomManager.leaveRoomByPlayerId?.(clientId, { onlyCode: cleanCode }) ||
        []) {
        activeCoordinator.finalizeDeparture(old);
        logDepartureAsync(old, clientId, meta);
      }
    });

    socket.on(EVENTS.ROOM_UPDATE_SETTINGS, (patch) => {
      const room = roomManager.updateSettings(socket.id, patch);
      if (!room) return;
      if (!room.settings?.voiceCall) {
        voiceRegistry.clearRoom(room.code);
        clearVoiceTracking(room.code);
        io.to(room.code).emit(EVENTS.VOICE_PEERS, { peers: [], epochs: {} });
        io.to(room.code).emit(EVENTS.VOICE_STATE, { states: {} });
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
            telemetry.recordPlayerEvent({
              eventType: 'name_change',
              clientId,
              playerName: seat.name,
              nameVersion: seat.nameVersion ?? 1,
              meta,
              page: '/lobby',
              roomCode: room.code
            })
          );
        }
      }
    });

    socket.on(EVENTS.ROOM_REORDER_SEATS, (payload) => {
      const room = roomManager.reorderSeats(socket.id, payload || {});
      if (room) activeCoordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_ADD_BOT, (payload) => {
      const room = roomManager.addBotSeat?.(socket.id, payload || {});
      if (!room) return;
      activeCoordinator.broadcastRoomState(room);
      activeCoordinator.persistRoomTouch?.(room);
      activeCoordinator.broadcastRecentRooms?.();
    });

    socket.on(EVENTS.ROOM_REMOVE_BOT, ({ botId } = {}) => {
      const room = roomManager.removeBotSeat?.(socket.id, botId);
      if (!room) return;
      activeCoordinator.broadcastRoomState(room);
      activeCoordinator.persistRoomTouch?.(room);
      activeCoordinator.broadcastRecentRooms?.();
    });

    socket.on(EVENTS.ROOM_SHUFFLE_SEATS, () => {
      const room = roomManager.shuffleSeats(socket.id);
      if (room) activeCoordinator.broadcastRoomState(room);
    });

    socket.on(EVENTS.ROOM_KICK, ({ targetId } = {}) => {
      const res = roomManager.kickPlayer(socket.id, targetId);
      if (!res) return;
      const { room, target, empty, reset, expired } = res;
      const targetMeta = room.seatMeta?.get(target.id) || {};
      const matchId = room.matchId || null;
      activeCoordinator.notifyAndDetachSocket(room.code, target.socketId, target.id);
      if (empty) {
        if (!reset && !expired) activeCoordinator.cleanupRoomResources(room);
      } else {
        activeCoordinator.handlePlayerRemoval(room, target.id, 'kicked');
        activeCoordinator.persistRoomTouch?.(room);
        activeCoordinator.broadcastRecentRooms?.();
      }
      if (matchId && empty) {
        telemetry.runSafe(() =>
          telemetry.recordPlayerMatchFinish?.({
            matchId,
            playerId: target.id,
            outcome: 'kicked'
          })
        );
      }
      telemetry.runSafe(() =>
        telemetry.recordPlayerEvent?.({
          eventType: 'player_kick',
          clientId: target.id,
          playerName: target.name,
          nameVersion: target.nameVersion ?? 1,
          meta: targetMeta,
          roomCode: room.code,
          matchId,
          details: { source: 'host', byClientId: clientId },
          skipStats: true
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

      const res = roomManager.startMatch(socket.id);
      if (res.error) {
        socket.emit(EVENTS.ROOM_ERROR, { message: res.error });
        return;
      }

      startRoomMatch(room);
      activeCoordinator.sendSnapshots(room);
      activeCoordinator.broadcastRoomState(room);
      room.botRunner?.start?.();
      activeCoordinator.persistRoomTouch?.(room);
      activeCoordinator.broadcastRecentRooms?.();
      logMatchStartAsync(room, playerId, meta);
    });

    socket.on(EVENTS.ROOM_RETURN_LOBBY, () => {
      const res = roomManager.returnToLobby(socket.id);
      if (res.error || !res.room) return;
      const { room, prevMatchId, wasOver, wasLoggedEnded, matchStartedAt } = res;
      room.botRunner?.dispose?.();
      room.botRunner = null;
      if (prevMatchId && !wasOver && !wasLoggedEnded) {
        const durationSeconds = matchStartedAt
          ? Math.max(0, Math.round((Date.now() - matchStartedAt) / 1000))
          : null;
        telemetry.runSafe(() =>
          telemetry.recordMatchEnd({
            matchId: prevMatchId,
            status: 'abandoned',
            durationSeconds,
            endReason: 'host_lobby'
          })
        );
      }
      voteManager?.clearRoom?.(room.code);
      activeCoordinator.broadcastRoomState(room);
      activeCoordinator.persistRoomTouch?.(room);
      activeCoordinator.broadcastRecentRooms?.();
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
        telemetry.touchMatchActivity?.(found.room.matchId);
        rejectOrEmitPlay(socket, found.room, found.playerId, payload);
      }
    });

    socket.on(EVENTS.GAME_PICK_WILD, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (found?.room.match) {
        roomManager.touchRoomActivity?.(found.room.code);
        telemetry.touchMatchActivity?.(found.room.matchId);
        rejectOrEmitPlay(socket, found.room, found.playerId, payload);
      }
    });

    socket.on(EVENTS.GAME_DRAW, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      roomManager.touchRoomActivity?.(found.room.code);
      telemetry.touchMatchActivity?.(found.room.matchId);
      const res = found.room.match.draw(found.playerId);
      if (res) activeCoordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_PASS, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      roomManager.touchRoomActivity?.(found.room.code);
      telemetry.touchMatchActivity?.(found.room.matchId);
      const res = found.room.match.pass(found.playerId);
      if (res) activeCoordinator.emitDelta(found.room, res);
    });

    socket.on(EVENTS.GAME_CALL_UNO, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found?.room.match) return;
      roomManager.touchRoomActivity?.(found.room.code);
      telemetry.touchMatchActivity?.(found.room.matchId);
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
      telemetry.touchMatchActivity?.(found.room.matchId);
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

    socket.on(EVENTS.VOTE_CAST, ({ approve, targetId, kind } = {}) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      voteManager.castVote(
        found.room,
        found.playerId,
        Boolean(approve),
        targetId || null,
        kind || null
      );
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

    socket.on(EVENTS.VOICE_TOKEN, async (_payload, ack) => {
      const reply = typeof ack === 'function' ? ack : null;
      const found = roomManager.getRoomBySocket(socket.id);
      const seat = found?.room.seats.find((s) => s.id === found.playerId);
      if (!found || !found.room.settings?.voiceCall || seat?.isBot) {
        reply?.({ ok: false, reason: 'inactive' });
        return;
      }
      const code = found.room.code;
      if (getRoomVoiceMode(code) === 'p2p') {
        reply?.({ ok: true, mode: 'p2p' });
        return;
      }
      try {
        const { url, token } = await mintVoiceToken({
          roomCode: code,
          playerId: found.playerId,
          name: seat?.name,
          hostMuted: Boolean(seat?.hostMuted)
        });
        if (getRoomVoiceMode(code) === 'p2p') {
          reply?.({ ok: true, mode: 'p2p' });
          return;
        }
        reply?.({ ok: true, mode: 'livekit', url, token });
      } catch {
        if (voiceModeStore.markFallback(code)) {
          io.to(code).emit(EVENTS.VOICE_MODE, { mode: 'p2p', reason: 'token_error' });
        }
        reply?.({ ok: true, mode: 'p2p', reason: 'token_error' });
      }
    });

    socket.on(EVENTS.VOICE_FALLBACK, ({ reason } = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : null;
      const found = roomManager.getRoomBySocket(socket.id);
      const seat = found?.room.seats.find((s) => s.id === found.playerId);
      if (!found || !found.room.settings?.voiceCall || seat?.isBot) {
        reply?.({ ok: false, reason: 'inactive' });
        return;
      }
      const code = found.room.code;
      const cleanReason = sanitizeFallbackReason(reason);
      if (voiceModeStore.markFallback(code)) {
        io.to(code).emit(EVENTS.VOICE_MODE, { mode: 'p2p', reason: cleanReason });
      }
      reply?.({ ok: true, mode: 'p2p' });
    });

    socket.on(EVENTS.VOICE_JOIN, (_payload, ack) => {
      const found = roomManager.getRoomBySocket(socket.id);
      const seat = found?.room.seats.find((s) => s.id === found.playerId);
      if (!found || !found.room.settings?.voiceCall || seat?.isBot) {
        if (typeof ack === 'function') ack({ ok: false });
        return;
      }
      voiceRegistry.join(found.room.code, found.playerId, { socketId: socket.id });
      const payload = emitVoicePeers(found.room.code);
      emitVoiceState(found.room.code);
      ensureVoiceMonitor();
      if (typeof ack === 'function') ack({ ok: true, ...payload });
    });

    socket.on(EVENTS.VOICE_LEAVE, () => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found) return;
      activeCoordinator.syncVoiceLeave(found.room.code, found.playerId);
      emitVoiceState(found.room.code);
    });

    socket.on(EVENTS.VOICE_HEARTBEAT, (payload) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.settings?.voiceCall) return;
      const ok = voiceRegistry.recordHeartbeat?.(found.room.code, found.playerId, payload);
      if (!ok || !voiceRegistry.isRoomStateDirty?.(found.room.code)) return;
      const now = Date.now();
      if (now - (lastVoiceStateEmitAt.get(found.room.code) || 0) >= getVoiceStateThrottleMs(found.room.code)) {
        emitVoiceState(found.room.code, now);
      }
    });

    socket.on(EVENTS.VOICE_RESET, ({ targetId, relayOnly } = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : null;
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.settings?.voiceCall) {
        reply?.({ ok: false });
        return;
      }
      const target = String(targetId || '').trim();
      if (!target || target === found.playerId) {
        reply?.({ ok: false });
        return;
      }
      const peers = voiceRegistry.getPeers(found.room.code);
      if (!peers.includes(target)) {
        reply?.({ ok: false });
        return;
      }
      const targetSeat = found.room.seats.find((s) => s.id === target);
      if (!targetSeat?.socketId || targetSeat.isBot || targetSeat.connected === false) {
        reply?.({ ok: false });
        return;
      }
      const pairGen = voiceRegistry.bumpPairGen?.(found.room.code, found.playerId, target) ?? 0;
      io.to(targetSeat.socketId).emit(EVENTS.VOICE_RESET, {
        senderId: found.playerId,
        pairGen,
        relayOnly: Boolean(relayOnly)
      });
      reply?.({ ok: true, pairGen });
    });

    socket.on(EVENTS.VOICE_HOST_MUTE, ({ targetId, muted } = {}) => {
      const room = roomManager.setHostMuted?.(socket.id, targetId, muted);
      if (!room) return;
      voiceRegistry.setHostMuted?.(room.code, targetId, muted);
      if (getRoomVoiceMode(room.code) === 'livekit') {
        void setLivekitParticipantMuted({
          roomCode: room.code,
          playerId: targetId,
          muted: Boolean(muted)
        });
      }
      activeCoordinator.broadcastRoomState(room);
      emitVoiceState(room.code);
    });

    socket.on(EVENTS.VOICE_SIGNAL, ({ targetId, description, candidate, pairGen } = {}, ack) => {
      const found = roomManager.getRoomBySocket(socket.id);
      if (!found || !found.room.settings?.voiceCall) {
        if (typeof ack === 'function') ack({ ok: false, reason: 'inactive' });
        return;
      }
      const target = String(targetId || '').trim();
      if (!target || target === found.playerId) {
        if (typeof ack === 'function') ack({ ok: false, reason: 'invalid_target' });
        return;
      }
      const targetSeat = found.room.seats.find((s) => s.id === target);
      if (!targetSeat?.socketId || targetSeat.isBot || targetSeat.connected === false) {
        if (typeof ack === 'function') ack({ ok: false, reason: 'peer_offline' });
        return;
      }
      const hasDesc = description !== undefined && isValidVoiceDescription(description);
      const hasCand = candidate !== undefined && isValidVoiceCandidate(candidate);
      if (!hasDesc && !hasCand) {
        if (typeof ack === 'function') ack({ ok: false, reason: 'invalid_signal' });
        return;
      }
      io.to(targetSeat.socketId).emit(EVENTS.VOICE_SIGNAL, {
        senderId: found.playerId,
        ...(hasDesc ? { description } : {}),
        ...(hasCand ? { candidate } : {}),
        ...(typeof pairGen === 'number' && Number.isFinite(pairGen) ? { pairGen } : {})
      });
      if (typeof ack === 'function') ack({ ok: true });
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
