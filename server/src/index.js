import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { EVENTS } from '@uno/shared';
import { registerAuthRoutes, socketAuthMiddleware } from './auth.js';
import { config } from './config.js';
import { createRoomManager } from './roomManager.js';
import { registerSocketHandlers } from './socketHandlers.js';
import { createVoiceRoomRegistry, registerVoiceRoutes } from './voice.js';
import { createVoteManager } from './voteManager.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clientDistDir = resolve(__dirname, '../../client/dist');

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(compression());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, passcodeLength: config.familyPasscode.length });
});

registerAuthRoutes(app);

if (process.env.NODE_ENV === 'production' && existsSync(clientDistDir)) {
  app.use(
    '/assets',
    express.static(resolve(clientDistDir, 'assets'), {
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    })
  );
  app.use(
    '/icons',
    express.static(resolve(clientDistDir, 'icons'), {
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    })
  );
  app.use(
    express.static(clientDistDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      }
    })
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(resolve(clientDistDir, 'index.html'));
  });
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  transports: ['websocket']
});

io.use(socketAuthMiddleware);

const roomManager = createRoomManager();
const voiceRegistry = createVoiceRoomRegistry();
registerVoiceRoutes(app);
const voteManager = createVoteManager({
  onVoteState: (code, vote) => {
    io.to(code).emit(EVENTS.VOTE_STATE, vote);
  },
  onPenaltyPassed: (code, targetId) => {
    const room = roomManager.rooms.get(code);
    if (!room?.match) return;
    const res = room.match.applyPenalty(targetId);
    if (!res) return;
    const base = { ...res };
    delete base.affectedIds;
    for (const seat of room.seats) {
      const payload =
        seat.id === targetId
          ? {
              ...base,
              hand: room.match.getHand(seat.id),
              unoCalled: room.match.isUnoCalled(seat.id)
            }
          : base;
      io.to(seat.socketId).emit(EVENTS.GAME_DELTA, payload);
    }
  },
  onKickPassed: (code, targetId) => {
    const room = roomManager.rooms.get(code);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === targetId);
    const { empty } = roomManager.removePlayerFromRoom(room, targetId);
    const matchUpdate = room.match ? room.match.removePlayer(targetId) : null;

    if (seat?.socketId) {
      const targetSocket = io.sockets.sockets.get(seat.socketId);
      targetSocket?.leave(code);
      targetSocket?.emit(EVENTS.PLAYER_KICKED, { playerId: targetId, self: true });
    }

    if (empty) {
      room.match?.dispose();
      voteManager.clearRoom(code);
      voiceRegistry.clearRoom(code);
      io.emit(EVENTS.ROOMS_ACTIVE, roomManager.getActiveRooms());
      return;
    }

    const voicePeers = voiceRegistry.leave(code, targetId);
    if (voicePeers) {
      io.to(code).emit(EVENTS.VOICE_PEERS, { peers: voicePeers });
    }
    io.to(code).emit(EVENTS.PLAYER_KICKED, { playerId: targetId });
    io.to(code).emit(EVENTS.ROOM_STATE, roomManager.serializeRoom(room));
    if (matchUpdate && room.match) {
      io.to(code).emit(EVENTS.GAME_DELTA, { kind: 'sync', ...matchUpdate });
    }
    io.emit(EVENTS.ROOMS_ACTIVE, roomManager.getActiveRooms());
  }
});

registerSocketHandlers(io, roomManager, voteManager, voiceRegistry);

httpServer.listen(config.port);
