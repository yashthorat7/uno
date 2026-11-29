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
import { createRoomCoordinator } from './roomCoordinator.js';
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
registerVoiceRoutes(app);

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
    '/svg',
    express.static(resolve(clientDistDir, 'svg'), {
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
  transports: ['websocket'],
  pingTimeout: 60000,
  pingInterval: 25000
});

io.use(socketAuthMiddleware);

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

httpServer.listen(config.port);
