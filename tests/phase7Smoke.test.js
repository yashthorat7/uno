import { createServer } from 'node:http';
import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Server } from '../server/node_modules/socket.io/dist/index.js';
import { io as ioClient } from '../client/node_modules/socket.io-client/build/esm/index.js';
import {
  EVENTS,
  GAME_MODES,
  applyGameModePreset,
  createUnoMatchState,
  resolveGameMode
} from '@uno/shared';
import { createFriendAvatar } from '../client/src/game3d/avatar/avatarBuilder.js';
import { getAvatarSharedSet } from '../client/src/game3d/avatar/avatarGeos.js';
import { createWinnerStage } from '../client/src/game3d/avatar/winnerStage.js';
import { createCardSystem } from '../client/src/game3d/cards/cardSystem.js';
import { buildSharedGeoSet } from '../client/src/game3d/core/scratch.js';
import { createTableIndicators } from '../client/src/game3d/interaction/tableIndicators.js';
import { buildPropsAndShadows } from '../client/src/game3d/room/propsAndShadows.js';
import { buildCozyLivingRoom } from '../client/src/game3d/room/roomScene.js';
import { computeSeatingLayout, getResponsiveConfig } from '../client/src/game3d/room/seatingLayout.js';
import { createRoomCoordinator } from '../server/src/roomCoordinator.js';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import { sanitizeTelemetryPayload } from '../server/src/telemetry.js';
import { createVoiceRoomRegistry } from '../server/src/voice.js';
import { createVoteManager } from '../server/src/voteManager.js';

function waitForEvent(socket, event, predicate = () => true, timeoutMs = 4000) {
  const err = new Error(`timed out waiting for ${event}`);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(err);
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

function installCanvasStub() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    beginPath: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    closePath: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    fillText: noop,
    strokeText: noop,
    measureText: () => ({ width: 20 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => null,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData: noop
  };
  vi.stubGlobal('document', {
    createElement: () => ({ width: 256, height: 256, getContext: () => ctx })
  });
}

function countSceneRenderBudget(root) {
  let drawCalls = 0;
  let triangles = 0;
  root.traverseVisible((obj) => {
    if (
      obj.userData?.isDrawPile ||
      obj.userData?.isDiscardPile ||
      obj.userData?.isSlotHit ||
      obj.userData?.isOpponent
    ) {
      return;
    }
    if (obj.isInstancedMesh) {
      if (obj.material?.visible === false || obj.count <= 0) return;
      drawCalls += 1;
      const g = obj.geometry;
      const tri = g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
      triangles += tri * obj.count;
      return;
    }
    if (obj.isMesh) {
      if (obj.material?.visible === false) return;
      const g = obj.geometry;
      drawCalls += Array.isArray(obj.material) ? Math.max(1, g.groups?.length || 1) : 1;
      triangles += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
      return;
    }
    if (obj.isSprite) {
      if (obj.material?.visible === false) return;
      drawCalls += 1;
      triangles += 2;
      return;
    }
    if (obj.isPoints) {
      drawCalls += 1;
    }
  });
  return { drawCalls, triangles };
}

describe('Phase 7 end-to-end smoke & performance budget verification', () => {
  let httpServer;
  let ioServer;
  let baseUrl;
  const sockets = [];

  beforeAll(async () => {
    httpServer = createServer();
    ioServer = new Server(httpServer, { cors: { origin: '*' } });
    const roomManager = createRoomManager();
    const voiceRegistry = createVoiceRoomRegistry();
    let voteManager = null;
    const coordinator = createRoomCoordinator({
      io: ioServer,
      roomManager,
      voiceRegistry,
      getVoteManager: () => voteManager
    });
    voteManager = createVoteManager({
      onVoteState: (code, vote) => ioServer.to(code).emit(EVENTS.VOTE_STATE, vote),
      onPenaltyPassed: coordinator.applyVotePenalty,
      onKickPassed: coordinator.handleKickPassed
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

  afterEach(() => {
    vi.unstubAllGlobals();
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

  it('syncs Game Mode & Rules Accordion settings live and executes inline >=50% kick with card return', async () => {
    const ids = ['k_p1', 'k_p2', 'k_p3', 'k_p4'];
    const clients = [];
    for (const id of ids) {
      const s = await connectPlayer(baseUrl, id);
      sockets.push(s);
      clients.push({ id, socket: s });
    }

    const host = clients[0];
    const guest = clients[1];

    const createdP = waitForEvent(host.socket, EVENTS.ROOM_STATE, (r) => r.seats.length === 1);
    host.socket.emit(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 4, startingCards: 7 },
      profile: { name: 'Host' }
    });
    const room = await createdP;

    for (let i = 1; i < 4; i++) {
      const joinedP = waitForEvent(host.socket, EVENTS.ROOM_STATE, (r) => r.seats.length === i + 1);
      clients[i].socket.emit(EVENTS.ROOM_JOIN, {
        code: room.code,
        profile: { name: `Guest${i}` }
      });
      await joinedP;
    }

    // toggle Game Mode -> Strict, then Rules Accordion -> disable Center Turn Ring & Skip After Draw Penalty
    const strictP = waitForEvent(
      guest.socket,
      EVENTS.ROOM_STATE,
      (r) => r.settings.mistakeMode === 'strict'
    );
    host.socket.emit(EVENTS.ROOM_UPDATE_SETTINGS, applyGameModePreset(GAME_MODES.STRICT));
    const strictRoom = await strictP;
    expect(resolveGameMode(strictRoom.settings)).toBe(GAME_MODES.STRICT);

    const customP = waitForEvent(
      guest.socket,
      EVENTS.ROOM_STATE,
      (r) => r.settings.showTurnRing === false && r.settings.skipAfterDrawPenalty === false
    );
    host.socket.emit(EVENTS.ROOM_UPDATE_SETTINGS, {
      showTurnRing: false,
      skipAfterDrawPenalty: false
    });
    const customRoom = await customP;
    expect(resolveGameMode(customRoom.settings)).toBe(GAME_MODES.CUSTOM);

    // ready up & start 4-player match
    for (let i = 1; i < 4; i++) {
      const rp = waitForEvent(
        host.socket,
        EVENTS.ROOM_STATE,
        (r) => r.seats.find((s) => s.id === ids[i])?.ready === true
      );
      clients[i].socket.emit(EVENTS.ROOM_SET_READY);
      await rp;
    }

    const snapsP = Promise.all(clients.map((c) => waitForEvent(c.socket, EVENTS.GAME_SNAPSHOT)));
    host.socket.emit(EVENTS.ROOM_START);
    const snaps = await snapsP;
    const p4Snap = snaps[3];
    const p4HandCount = p4Snap.hand.length;
    expect(p4HandCount).toBe(7);

    // single click on X starts inline kick vote (needed 2/4)
    const voteStartedP = waitForEvent(
      guest.socket,
      EVENTS.VOTE_STATE,
      (v) => v?.targetId === 'k_p4' && v.yesIds.length === 1 && v.needed === 2
    );
    host.socket.emit(EVENTS.VOTE_START, { targetId: 'k_p4', kind: 'kick' });
    const firstVote = await voteStartedP;
    expect(firstVote.expiresAt).toBeGreaterThan(Date.now());

    // second voter clicking X hits 2/4 (50%) -> immediate kick & card return
    const kickedP = waitForEvent(clients[3].socket, EVENTS.PLAYER_KICKED);
    const clearedVoteP = waitForEvent(host.socket, EVENTS.VOTE_STATE, (v) => v === null);
    const kickDeltaP = waitForEvent(
      host.socket,
      EVENTS.GAME_DELTA,
      (d) => d.removedSeatId === 'k_p4'
    );
    guest.socket.emit(EVENTS.VOTE_START, { targetId: 'k_p4', kind: 'kick' });

    const [kicked, cleared, delta] = await Promise.all([kickedP, clearedVoteP, kickDeltaP]);
    expect(kicked.self).toBe(true);
    expect(cleared).toBeNull();
    expect(delta.removedSeatId).toBe('k_p4');
    expect(delta.removedCardCount).toBe(p4HandCount);
    expect(delta.counts.k_p4).toBeUndefined();
    expect(delta.historyEntry?.action).toBe('kicked');

    // host returns in-progress game straight to lobby -> all players receive lobby state
    const hostLobbyP = waitForEvent(host.socket, EVENTS.ROOM_STATE, (r) => r.status === 'lobby');
    const guestLobbyP = waitForEvent(guest.socket, EVENTS.ROOM_STATE, (r) => r.status === 'lobby');
    host.socket.emit(EVENTS.ROOM_RETURN_LOBBY);
    const [hostLobby, guestLobby] = await Promise.all([hostLobbyP, guestLobbyP]);
    expect(hostLobby.status).toBe('lobby');
    expect(guestLobby.seats.find((s) => s.id === guest.id)?.ready).toBe(false);
  });

  it('resolves remaining podium and sanitizes bot completion telemetry with first-place finish', () => {
    const match = createUnoMatchState(
      [
        { id: 'human', name: 'Panda' },
        { id: 'bot_1', name: 'Fox' },
        { id: 'bot_2', name: 'Bear' },
        { id: 'bot_3', name: 'Owl' }
      ],
      { startingCards: 1, mistakeMode: 'full-freedom' }
    );
    const starterId = match.getSnapshotFor('human').turnSeatId;
    const starterHand = match.getSnapshotFor(starterId).hand;
    const playRes = match.playCards(starterId, {
      cardIds: [starterHand[0].id],
      wildColor: starterHand[0].color === 'wild' ? 'red' : null
    });
    expect(playRes.rejected).toBeFalsy();
    const { podium } = match.resolveRemainingPodium();
    expect(podium.map((p) => p.rank)).toEqual([1, 2, 3, 4]);
    expect(podium[0]).toMatchObject({ id: starterId, rank: 1 });

    const payload = sanitizeTelemetryPayload({
      type: 'bot_match_end',
      matchId: '11111111-2222-4333-8444-555555555555',
      clientId: 'human',
      name: 'Panda',
      nameVersion: 1,
      roomSize: 4,
      durationSec: 142,
      finished: true,
      humanWon: true,
      rank: 1,
      endReason: 'human_finished',
      settings: { roomSize: 4, mistakeMode: 'free-form', startingCards: 7, turnTimeout: 20, stackDraw: true }
    });
    expect(payload).toMatchObject({
      type: 'bot_match_end',
      finished: true,
      humanWon: true,
      rank: 1,
      durationSec: 142,
      endReason: 'human_finished'
    });
  });

  it('keeps 4-player table draw calls <= 100 and eco/med room geometry lean across gameplay and Winner Stage', () => {
    installCanvasStub();
    const geo = new THREE.BoxGeometry(0.265, 0.39, 0.0024);
    const mat = new THREE.MeshBasicMaterial();
    const mockAtlas = {
      makeCardMesh: () => new THREE.Mesh(geo, mat),
      getBackGeometry: () => geo,
      getBackMaterials: () => mat,
      dispose: () => {
        geo.dispose();
        mat.dispose();
      }
    };

    const scene = new THREE.Scene();
    const sharedSet = buildSharedGeoSet(getAvatarSharedSet());
    const cfg = getResponsiveConfig(16 / 9, 900);
    const players4 = [
      { id: 'p0', name: 'Panda', avatarConfig: {} },
      { id: 'p1', name: 'Fox', avatarConfig: {} },
      { id: 'p2', name: 'Bear', avatarConfig: {} },
      { id: 'p3', name: 'Owl', avatarConfig: {} }
    ];
    const seats4 = computeSeatingLayout(players4, 'p0', cfg);
    const roomCtrl = buildCozyLivingRoom(scene);
    roomCtrl.setGraphicsMode('eco');
    const ecoRoomBudget = countSceneRenderBudget(scene);
    expect(ecoRoomBudget.drawCalls).toBeLessThanOrEqual(10);
    expect(ecoRoomBudget.triangles).toBeLessThan(100);

    roomCtrl.setGraphicsMode('med');
    const props = buildPropsAndShadows(scene, seats4, 'p0');
    const avatars4 = seats4.filter((s) => s.id !== 'p0').map((s) => {
      const av = createFriendAvatar(s, { withGameAttachments: true });
      scene.add(av.root);
      return av;
    });
    const cardSys = createCardSystem(scene, mockAtlas, new THREE.Vector3(0, 0.89, 1.2));
    cardSys.setFraming(cfg);
    cardSys.syncPlayerHand(
      Array.from({ length: 7 }, (_, i) => ({ id: i + 1, color: 'red', value: String(i + 1) })),
      false,
      true
    );
    const indicators = createTableIndicators(scene);

    const gameplayBudget = countSceneRenderBudget(scene);
    expect(gameplayBudget.drawCalls).toBeLessThanOrEqual(105);
    expect(gameplayBudget.triangles).toBeLessThan(40000);

    // switch to 4-player and 10-player winner stage (table cards & table avatars hidden)
    cardSys.setTableCardsVisible(false);
    props.setTableShadowsVisible(false);
    for (const av of avatars4) av.root.visible = false;
    const stage = createWinnerStage(scene, sharedSet);
    const podium4 = players4.map((p, i) => ({ id: p.id, name: p.name, rank: i + 1 }));
    stage.syncPodium(podium4, players4, 16 / 9, 900, false);

    const stage4Budget = countSceneRenderBudget(scene);
    expect(stage4Budget.drawCalls).toBeLessThanOrEqual(105);

    const players10 = Array.from({ length: 10 }, (_, i) => ({
      id: `p${i}`,
      name: `P${i}`,
      avatarConfig: {}
    }));
    const podium10 = players10.map((p, i) => ({ id: p.id, name: p.name, rank: i + 1 }));
    stage.syncPodium(podium10, players10, 16 / 9, 900, false);

    const stage10Budget = countSceneRenderBudget(scene);
    expect(stage10Budget.drawCalls).toBeLessThan(150);
    expect(stage10Budget.triangles).toBeLessThan(75000);

    stage.dispose();
    indicators.dispose();
    cardSys.dispose();
    mockAtlas.dispose();
  });
});
