import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';
import { EVENTS } from '@uno/shared';
import { io as createClientSocket } from '../client/node_modules/socket.io-client/build/esm/index.js';
import { Server } from '../server/node_modules/socket.io/dist/index.js';
import { createRoomCoordinator } from '../server/src/roomCoordinator.js';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import { createVoiceRoomRegistry, registerVoiceRoutes } from '../server/src/voice.js';
import { createVoteManager } from '../server/src/voteManager.js';

const require = createRequire(import.meta.url);
const express = require('../server/node_modules/express/index.js');

function waitForEvent(socket, event, predicate = () => true, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${event}`));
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

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res) => resolve(res));
  });
}

describe('live Express + Socket.IO 10-player voice integration', () => {
  const cleanups = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      await fn();
    }
  });

  it('handles 10 concurrent WebSocket clients, /api/voice/ice, lobby->game host mute, signals, and reconnect epochs', async () => {
    const app = express();
    registerVoiceRoutes(app);
    const httpServer = createServer(app);
    const io = new Server(httpServer, { transports: ['websocket'] });
    const roomManager = createRoomManager();
    const voiceRegistry = createVoiceRoomRegistry();
    let voteManager = null;
    const coordinator = createRoomCoordinator({
      io,
      roomManager,
      voiceRegistry,
      getVoteManager: () => voteManager
    });
    voteManager = createVoteManager({
      onVoteState: (code, vote) => io.to(code).emit(EVENTS.VOTE_STATE, vote),
      onPenaltyPassed: coordinator.applyVotePenalty,
      onKickPassed: coordinator.handleKickPassed
    });
    registerSocketHandlers(io, roomManager, voteManager, voiceRegistry, coordinator);

    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    cleanups.push(async () => {
      roomManager.dispose();
      await new Promise((r) => io.close(r));
    });

    // verify live /api/voice/ice headers and TURN/STUN config
    const iceRes = await fetch(`${baseUrl}/api/voice/ice`);
    expect(iceRes.status).toBe(200);
    expect(iceRes.headers.get('cache-control')).toBe('no-store');
    const iceData = await iceRes.json();
    expect(iceData.ok).toBe(true);
    expect(Array.isArray(iceData.iceServers)).toBe(true);
    expect(iceData.iceServers.some((s) => String(s.urls).startsWith('stun:'))).toBe(true);

    // connect 10 concurrent WebSocket players
    const clients = [];
    for (let i = 1; i <= 10; i += 1) {
      const id = `u_${String(i).padStart(2, '0')}`;
      const sock = createClientSocket(baseUrl, {
        transports: ['websocket'],
        auth: { clientId: id },
        forceNew: true
      });
      cleanups.push(async () => {
        sock.disconnect();
      });
      await waitForEvent(sock, 'connect');
      clients.push({ id, sock });
    }

    // host creates 10-player room with voice enabled
    const createdState = waitForEvent(clients[0].sock, EVENTS.ROOM_STATE);
    clients[0].sock.emit(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 10, voiceCall: true },
      profile: { name: 'Host' }
    });
    const room = await createdState;
    expect(room.code).toHaveLength(5);

    // players 2..10 join concurrently over real WebSockets
    const joinResults = await Promise.all(
      clients.slice(1).map((c, idx) =>
        emitAck(c.sock, EVENTS.ROOM_JOIN, {
          code: room.code,
          profile: { name: `P${idx + 2}` }
        })
      )
    );
    expect(joinResults.every((r) => r?.ok)).toBe(true);

    // all 10 join voice room concurrently
    const voiceAcks = await Promise.all(
      clients.map((c) => emitAck(c.sock, EVENTS.VOICE_JOIN, { roomCode: room.code }))
    );
    expect(voiceAcks.every((a) => a?.ok)).toBe(true);
    const fullPeersAck = await emitAck(clients[0].sock, EVENTS.VOICE_JOIN, { roomCode: room.code });
    expect(fullPeersAck.peers).toHaveLength(10);

    // host mutes u_04 in lobby -> carries into active match
    const hostMuteState = waitForEvent(
      clients[3].sock,
      EVENTS.ROOM_STATE,
      (r) => r.seats?.find((s) => s.id === 'u_04')?.hostMuted === true
    );
    clients[0].sock.emit(EVENTS.VOICE_HOST_MUTE, { targetId: 'u_04', muted: true });
    await hostMuteState;

    // ready up & start match -> u_04 remains hostMuted in game
    for (const c of clients.slice(1)) {
      c.sock.emit(EVENTS.ROOM_SET_READY);
    }
    const gameStartState = waitForEvent(
      clients[3].sock,
      EVENTS.ROOM_STATE,
      (r) => r.status === 'playing'
    );
    await new Promise((r) => setTimeout(r, 40));
    clients[0].sock.emit(EVENTS.ROOM_START);
    const started = await gameStartState;
    expect(started.seats.find((s) => s.id === 'u_04')?.hostMuted).toBe(true);

    // relay 9 signals from u_01 -> u_02..u_10 with acks
    const sigPromises = clients.slice(1).map((target) => {
      const rx = waitForEvent(
        target.sock,
        EVENTS.VOICE_SIGNAL,
        (s) => s.senderId === 'u_01' && s.description?.type === 'offer'
      );
      const tx = emitAck(clients[0].sock, EVENTS.VOICE_SIGNAL, {
        targetId: target.id,
        description: { type: 'offer', sdp: 'v=0\r\nm=audio 9' }
      });
      return Promise.all([rx, tx]);
    });
    const sigResults = await Promise.all(sigPromises);
    expect(sigResults.every(([_rx, ack]) => ack?.ok)).toBe(true);

    // u_05 drops and reconnects -> epoch bumps cleanly for all peers
    const prevEpoch = fullPeersAck.epochs.u_05;
    clients[4].sock.disconnect();
    await waitForEvent(
      clients[0].sock,
      EVENTS.VOICE_PEERS,
      (p) => Array.isArray(p.peers) && !p.peers.includes('u_05')
    );

    const reconnectedSock = createClientSocket(baseUrl, {
      transports: ['websocket'],
      auth: { clientId: 'u_05' },
      forceNew: true
    });
    cleanups.push(async () => {
      reconnectedSock.disconnect();
    });
    await waitForEvent(reconnectedSock, 'connect');
    const rejoinRes = await emitAck(reconnectedSock, EVENTS.ROOM_JOIN, {
      code: room.code,
      profile: { name: 'P5' }
    });
    expect(rejoinRes.ok).toBe(true);
    const peersUpdated = waitForEvent(
      clients[0].sock,
      EVENTS.VOICE_PEERS,
      (p) => p.epochs?.u_05 > prevEpoch
    );
    const voiceRejoinAck = await emitAck(reconnectedSock, EVENTS.VOICE_JOIN, { roomCode: room.code });
    expect(voiceRejoinAck.ok).toBe(true);
    const updated = await peersUpdated;
    expect(updated.peers).toHaveLength(10);
    expect(updated.epochs.u_05).toBeGreaterThan(prevEpoch);
  });
});
