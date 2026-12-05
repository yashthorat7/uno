import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Server } from '../server/node_modules/socket.io/dist/index.js';
import { io as ioClient } from '../client/node_modules/socket.io-client/build/esm/index.js';
import { EVENTS } from '@uno/shared';
import { createRoomCoordinator } from '../server/src/roomCoordinator.js';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import { createVoiceRoomRegistry } from '../server/src/voice.js';
import { createVoteManager } from '../server/src/voteManager.js';

function waitForEvent(socket, event, predicate = () => true, timeoutMs = 4000) {
  const caller = new Error(`timed out waiting for ${event}`);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(caller);
    }, timeoutMs);
    function onEvent(payload) {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, onEvent);
      resolve(payload);
    }
    socket.on(event, onEvent);
  });
}

function connectPlayer(url, clientId) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(url, {
      auth: { clientId },
      transports: ['websocket'],
      forceNew: true
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

describe('5-player multiplayer simulation', () => {
  let httpServer;
  let ioServer;
  let roomManager;
  let baseUrl;
  const sockets = [];

  beforeAll(async () => {
    httpServer = createServer();
    ioServer = new Server(httpServer, { cors: { origin: '*' } });
    roomManager = createRoomManager();
    const voteManager = createVoteManager(ioServer, roomManager);
    const voiceRegistry = createVoiceRoomRegistry();
    const coordinator = createRoomCoordinator({
      io: ioServer,
      roomManager,
      voiceRegistry,
      getVoteManager: () => voteManager
    });
    registerSocketHandlers(ioServer, roomManager, voteManager, voiceRegistry, coordinator);

    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const { port } = httpServer.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    for (const s of sockets) {
      if (s.connected) s.disconnect();
    }
    await new Promise((resolve) => ioServer.close(resolve));
    if (httpServer.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
  });

  it('runs a full 5-player multiplayer lifecycle covering reconnect, stacking, UNO/Caught, and host-only Again', async () => {
    const ids = ['u_p1', 'u_p2', 'u_p3', 'u_p4', 'u_p5'];
    const names = ['Fox', 'Bear', 'Owl', 'Wolf', 'Lynx'];
    const clients = [];

    for (let i = 0; i < 5; i++) {
      const s = await connectPlayer(baseUrl, ids[i]);
      sockets.push(s);
      clients.push({
        id: ids[i],
        name: names[i],
        socket: s,
        roomState: null,
        gameState: null,
        unoBanners: [],
        deltas: []
      });
      const c = clients[i];
      s.on(EVENTS.ROOM_STATE, (r) => {
        c.roomState = r;
      });
      s.on(EVENTS.GAME_SNAPSHOT, (g) => {
        c.gameState = g;
      });
      s.on(EVENTS.GAME_UNO_BANNER, (b) => {
        c.unoBanners.push(b);
      });
      s.on(EVENTS.GAME_DELTA, (d) => {
        c.deltas.push(d);
      });
    }

    const host = clients[0];
    const lobbyCreated = waitForEvent(host.socket, EVENTS.ROOM_STATE, (r) => r.seats.length === 1);
    host.socket.emit(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 5, startingCards: 7, mistakeMode: 'free-form', stackDraw: true },
      profile: { name: host.name }
    });
    const createdRoom = await lobbyCreated;
    const roomCode = createdRoom.code;
    expect(createdRoom.hostId).toBe(host.id);

    for (let i = 1; i < 5; i++) {
      const joined = waitForEvent(
        host.socket,
        EVENTS.ROOM_STATE,
        (r) => r.seats.length === i + 1
      );
      clients[i].socket.emit(EVENTS.ROOM_JOIN, {
        code: roomCode,
        profile: { name: clients[i].name }
      });
      await joined;
    }
    expect(host.roomState.seats).toHaveLength(5);

    // Accidental tab close by host in lobby -> reconnect & ROOM_ACTIVE_CHECK preserves host
    host.socket.disconnect();
    await new Promise((r) => setTimeout(r, 40));
    host.socket = await connectPlayer(baseUrl, host.id);
    sockets.push(host.socket);
    host.socket.on(EVENTS.ROOM_STATE, (r) => {
      host.roomState = r;
    });
    host.socket.on(EVENTS.GAME_SNAPSHOT, (g) => {
      host.gameState = g;
    });
    host.socket.on(EVENTS.GAME_UNO_BANNER, (b) => {
      host.unoBanners.push(b);
    });
    host.socket.on(EVENTS.GAME_DELTA, (d) => {
      host.deltas.push(d);
    });

    const activeLobby = await new Promise((resolve) => {
      host.socket.emit(EVENTS.ROOM_ACTIVE_CHECK, { code: roomCode }, resolve);
    });
    expect(activeLobby).toEqual({ exists: true, code: roomCode, status: 'lobby' });

    const rejoinedLobby = waitForEvent(
      host.socket,
      EVENTS.ROOM_STATE,
      (r) => r.code === roomCode && r.seats.find((s) => s.id === host.id)?.connected
    );
    host.socket.emit(EVENTS.ROOM_JOIN, { code: roomCode, profile: { name: host.name } });
    const lobbyAfterRejoin = await rejoinedLobby;
    expect(lobbyAfterRejoin.hostId).toBe(host.id);

    // Test lobby profile edit (name + clothes) broadcasts to all 5 players
    const profileUpdated = waitForEvent(
      host.socket,
      EVENTS.ROOM_STATE,
      (r) => r.seats.find((s) => s.id === clients[1].id)?.name === 'Mango'
    );
    clients[1].socket.emit(EVENTS.ROOM_UPDATE_PROFILE, {
      name: 'Mango',
      avatarConfig: { body: { s: 5, c: '#1F355E' } }
    });
    const updatedLobby = await profileUpdated;
    expect(updatedLobby.seats.find((s) => s.id === clients[1].id)?.avatarConfig.body).toEqual({
      s: 5,
      c: '#1F355E'
    });

    // Non-host players mark ready (one-way lock), then host starts 5-player match
    for (let i = 1; i < 5; i++) {
      const readyP = waitForEvent(
        host.socket,
        EVENTS.ROOM_STATE,
        (r) => r.seats.find((s) => s.id === clients[i].id)?.ready === true
      );
      clients[i].socket.emit(EVENTS.ROOM_SET_READY);
      await readyP;
      clients[i].socket.emit(EVENTS.ROOM_SET_READY);
    }
    await new Promise((r) => setTimeout(r, 30));
    expect(host.roomState.seats.filter((s) => !s.isHost).every((s) => s.ready)).toBe(true);

    const startedPromises = clients.map((c) => waitForEvent(c.socket, EVENTS.GAME_SNAPSHOT));
    host.socket.emit(EVENTS.ROOM_START);
    await Promise.all(startedPromises);

    for (const c of clients) {
      expect(c.gameState.hand).toHaveLength(7);
      expect(c.gameState.opponents).toHaveLength(4);
      expect(c.gameState.circleRotation).toBeGreaterThanOrEqual(0);
      expect(c.gameState.circleRotation).toBeLessThan(Math.PI * 2);
      expect(c.gameState.circleRotation).toBe(clients[0].gameState.circleRotation);
    }

    // Accidental disconnect by p3 mid-game -> ROOM_ACTIVE_CHECK & seamless rejoin
    const p3 = clients[2];
    const p3HandBefore = [...p3.gameState.hand];
    p3.socket.disconnect();
    await new Promise((r) => setTimeout(r, 40));
    p3.socket = await connectPlayer(baseUrl, p3.id);
    sockets.push(p3.socket);
    p3.socket.on(EVENTS.ROOM_STATE, (r) => {
      p3.roomState = r;
    });
    p3.socket.on(EVENTS.GAME_SNAPSHOT, (g) => {
      p3.gameState = g;
    });
    p3.socket.on(EVENTS.GAME_UNO_BANNER, (b) => {
      p3.unoBanners.push(b);
    });
    p3.socket.on(EVENTS.GAME_DELTA, (d) => {
      p3.deltas.push(d);
    });

    const activeMatch = await new Promise((resolve) => {
      p3.socket.emit(EVENTS.ROOM_ACTIVE_CHECK, { code: roomCode }, resolve);
    });
    expect(activeMatch).toEqual({ exists: true, code: roomCode, status: 'playing' });

    const p3RejoinedGame = waitForEvent(p3.socket, EVENTS.GAME_SNAPSHOT);
    p3.socket.emit(EVENTS.ROOM_JOIN, { code: roomCode, profile: { name: p3.name } });
    const p3Game = await p3RejoinedGame;
    expect(p3Game.hand.map((c) => c.id)).toEqual(p3HandBefore.map((c) => c.id));

    // Verify UNO is rejected when holding 7 cards
    const unoCountBefore = host.unoBanners.length;
    host.socket.emit(EVENTS.GAME_CALL_UNO);
    await new Promise((r) => setTimeout(r, 50));
    expect(host.unoBanners.length).toBe(unoCountBefore);

    // Test +4 stack + invalid twin bounce reveals thrown cards in history
    const foundRoom = roomManager.getRoomBySocket(host.socket.id).room;
    const matchState = foundRoom.match;
    const snap = matchState.getSnapshotFor(host.id);
    const curId = snap.turnSeatId;
    const curClient = clients.find((c) => c.id === curId);
    const activeOrder = matchState.getActivePlayerIds();
    const curIdx = activeOrder.indexOf(curId);
    const stepDir = snap.direction === -1 ? -1 : 1;
    const nextId = activeOrder[(curIdx + stepDir + activeOrder.length) % activeOrder.length];
    const nextClient = clients.find((c) => c.id === nextId);

    // Give current player a wild4 and next player a twin pair of red 5s (non-stackable)
    const wild4 = { id: 9001, color: 'wild', value: 'wild4' };
    const twinA = { id: 9002, color: 'red', value: '5' };
    const twinB = { id: 9003, color: 'red', value: '5' };
    const curHand = matchState.getHand(curClient.id);
    curHand.splice(0, curHand.length, wild4, { id: 9004, color: 'blue', value: '2' });
    const nextHand = matchState.getHand(nextClient.id);
    nextHand.splice(0, nextHand.length, twinA, twinB, { id: 9005, color: 'green', value: '9' });

    const wild4Delta = waitForEvent(
      nextClient.socket,
      EVENTS.GAME_DELTA,
      (d) => d.pendingDraw === 4 && d.turnSeatId === nextClient.id
    );
    curClient.socket.emit(EVENTS.GAME_PLAY, { cardIds: [9001], wildColor: 'red' });
    await wild4Delta;

    const bounceDeltaP = waitForEvent(
      host.socket,
      EVENTS.GAME_DELTA,
      (d) => d.kind === 'bounce'
    );
    nextClient.socket.emit(EVENTS.GAME_PLAY, { cardIds: [9002, 9003] });
    const bounceDelta = await bounceDeltaP;
    expect(bounceDelta.historyEntry.action).toBe('wrong');
    expect(bounceDelta.historyEntry.penalty).toBe('+6');
    expect(bounceDelta.historyEntry.twinCount).toBe(2);
    expect(bounceDelta.cards.map((c) => c.id)).toEqual([9002, 9003]);

    // Test UNO call at 2 cards + repeat UNO + Caught + False UNO (+4 + 2 = 6)
    const afterBounceTurnId = bounceDelta.turnSeatId;
    const unoPlayer = clients.find((c) => c.id === afterBounceTurnId);
    const unoPlayerHand = matchState.getHand(unoPlayer.id);
    const activeColorNow = matchState.getSnapshotFor(host.id).activeColor;
    unoPlayerHand.splice(
      0,
      unoPlayerHand.length,
      { id: 9101, color: activeColorNow, value: '7' },
      { id: 9102, color: activeColorNow, value: '8' }
    );

    const bannerAll = clients.map((c) =>
      waitForEvent(c.socket, EVENTS.GAME_UNO_BANNER, (b) => b.playerId === unoPlayer.id)
    );
    unoPlayer.socket.emit(EVENTS.GAME_CALL_UNO);
    const banners = await Promise.all(bannerAll);
    expect(banners.every((b) => b.playerId === unoPlayer.id)).toBe(true);

    // Play 1 card -> 1 card left, then test another player forgetting UNO & getting Caught
    const unoOrder = matchState.getActivePlayerIds();
    const unoDir = matchState.getSnapshotFor(host.id).direction === -1 ? -1 : 1;
    const pAfterUnoId =
      unoOrder[(unoOrder.indexOf(unoPlayer.id) + unoDir + unoOrder.length) % unoOrder.length];
    const pAfterUno = clients.find((c) => c.id === pAfterUnoId);
    const pAfterUnoHand = matchState.getHand(pAfterUno.id);
    pAfterUnoHand.splice(
      0,
      pAfterUnoHand.length,
      { id: 9201, color: activeColorNow, value: '3' },
      { id: 9202, color: 'yellow', value: '4' }
    );

    const play1 = waitForEvent(
      pAfterUno.socket,
      EVENTS.GAME_DELTA,
      (d) => d.turnSeatId === pAfterUno.id
    );
    unoPlayer.socket.emit(EVENTS.GAME_PLAY, { cardIds: [9101] });
    await play1;

    const forgotUnoPlay = waitForEvent(
      host.socket,
      EVENTS.GAME_DELTA,
      (d) => d.unoVulnerableId === pAfterUno.id
    );
    pAfterUno.socket.emit(EVENTS.GAME_PLAY, { cardIds: [9201] });
    await forgotUnoPlay;

    const caughtDeltaP = waitForEvent(
      host.socket,
      EVENTS.GAME_DELTA,
      (d) => d.kind === 'uno_penalty' && d.historyEntry?.action === 'caught' && d.actorId === pAfterUno.id
    );
    const catcher = unoPlayer.id === pAfterUno.id ? host : unoPlayer;
    catcher.socket.emit(EVENTS.GAME_CATCH_UNO);
    const caughtDelta = await caughtDeltaP;
    expect(caughtDelta.actorId).toBe(pAfterUno.id);
    expect(caughtDelta.catcherId).toBe(catcher.id);
    expect(matchState.getHand(pAfterUno.id)).toHaveLength(3);

    // Finish match for 4 players so match becomes over and test host-only Again
    let curTurnId = matchState.getTurnSeatId();
    for (const c of clients) {
      if (c.id === curTurnId) continue;
      const h = matchState.getHand(c.id);
      h.splice(0, h.length, { id: 9300 + clients.indexOf(c), color: 'wild', value: 'wild' });
    }
    let firstWinner = null;
    for (let step = 0; step < 4; step++) {
      const actor = clients.find((c) => c.id === curTurnId);
      const h = matchState.getHand(actor.id);
      h.splice(0, h.length, { id: 9400 + step, color: 'wild', value: 'wild' });
      const nextDelta = waitForEvent(
        host.socket,
        EVENTS.GAME_DELTA,
        (d) => d.historyEntry?.playerId === actor.id
      );
      actor.socket.emit(EVENTS.GAME_PLAY, { cardIds: [9400 + step], wildColor: 'red' });
      const d = await nextDelta;
      if (step === 0) {
        firstWinner = actor;
        const emoteRecipient = clients.find((c) => c.id !== firstWinner.id);
        const emoteP = waitForEvent(
          emoteRecipient.socket,
          EVENTS.AVATAR_EMOTE,
          (e) => e.playerId === firstWinner.id && e.id === 'laugh'
        );
        firstWinner.socket.emit(EVENTS.AVATAR_EMOTE, { type: 'face', id: 'laugh', glyph: '😂' });
        await emoteP;
      }
      if (d.over) {
        expect(d.podium).toHaveLength(5);
        break;
      }
      curTurnId = d.turnSeatId;
    }
    expect(foundRoom.match.isOver()).toBe(true);

    const nonHost = clients[1];
    nonHost.socket.emit(EVENTS.ROOM_RETURN_LOBBY);
    nonHost.socket.emit(EVENTS.ROOM_START);
    await new Promise((r) => setTimeout(r, 60));
    expect(foundRoom.status).toBe('playing');
    expect(foundRoom.match.isOver()).toBe(true);

    const lobbyReturns = clients.map((c) =>
      waitForEvent(c.socket, EVENTS.ROOM_STATE, (r) => r.status === 'lobby')
    );
    host.socket.emit(EVENTS.ROOM_RETURN_LOBBY);
    const returnedStates = await Promise.all(lobbyReturns);
    expect(foundRoom.status).toBe('lobby');
    expect(foundRoom.match).toBeNull();
    for (const r of returnedStates) {
      expect(r.seats.find((s) => s.id === host.id)?.ready).toBe(true);
      for (const s of r.seats.filter((seat) => seat.id !== host.id)) {
        expect(s.ready).toBe(false);
      }
    }

    const notReadyErr = waitForEvent(
      host.socket,
      EVENTS.ROOM_ERROR,
      (e) => e.message === 'Players not ready'
    );
    host.socket.emit(EVENTS.ROOM_START);
    await notReadyErr;

    const settingsUpdated = waitForEvent(
      nonHost.socket,
      EVENTS.ROOM_STATE,
      (r) => r.settings?.startingCards === 5 && r.settings?.voiceCall === true
    );
    host.socket.emit(EVENTS.ROOM_UPDATE_SETTINGS, { startingCards: 5, voiceCall: true });
    await settingsUpdated;

    for (const c of clients.filter((cl) => cl.id !== host.id)) {
      c.socket.emit(EVENTS.ROOM_SET_READY);
    }
    await waitForEvent(
      host.socket,
      EVENTS.ROOM_STATE,
      (r) => r.seats.every((s) => s.isHost || s.ready)
    );

    const restarted = waitForEvent(host.socket, EVENTS.GAME_SNAPSHOT, (g) => !g.over);
    host.socket.emit(EVENTS.ROOM_START);
    const newGame = await restarted;
    expect(foundRoom.status).toBe('playing');
    expect(newGame.hand).toHaveLength(5);
  });

  it('resets a disconnected lobby to empty after 60 seconds while keeping the 48h room alive', () => {
    vi.useFakeTimers();
    const resets = [];
    const rm = createRoomManager({
      onRoomReset: (room) => resets.push(room.code)
    });
    const room = rm.createRoom('s1', { id: 'u1', name: 'Host' }, { roomSize: 5 });
    rm.disconnectPlayer('s1');
    expect(rm.rooms.get(room.code)).toBeTruthy();

    vi.advanceTimersByTime(59_500);
    expect(room.seats).toHaveLength(1);

    vi.advanceTimersByTime(600);
    expect(rm.rooms.get(room.code)).toBeTruthy();
    expect(room.seats).toEqual([]);
    expect(room.hostId).toBeNull();
    expect(resets).toEqual([room.code]);
    rm.dispose();
    vi.useRealTimers();
  });
});
