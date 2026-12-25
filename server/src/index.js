import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { EVENTS, LIMITS } from '@uno/shared';
import { config } from './config.js';
import { initDatabase } from './db.js';
import { injectOpenGraphOrigin } from './htmlMeta.js';
import { createRoomCoordinator } from './roomCoordinator.js';
import { createRoomManager } from './roomManager.js';
import { hydrateActiveRooms } from './roomStore.js';
import { registerSocketHandlers } from './socketHandlers.js';
import {
  extractClientMeta,
  handleClientTelemetry,
  reconcileStaleMatches,
  reconcileStaleMatchesOnBoot,
  runSafe,
  sanitizeTelemetryPayload
} from './telemetry.js';
import { createVoiceRoomRegistry, registerVoiceRoutes } from './voice.js';
import { createVoteManager } from './voteManager.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clientDistDir = resolve(__dirname, '../../client/dist');

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(compression());
app.use(express.json({ limit: '64kb' }));

try {
  await initDatabase();
  await reconcileStaleMatchesOnBoot();
} catch (err) {
  process.stderr.write(`[db] init failed: ${err?.message || err}\n`);
}

const roomManager = createRoomManager();

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true });
});

app.get('/api/rooms/recent', (_req, res) => {
  res.status(200).json({ rooms: roomManager.getRecentRooms(LIMITS.RECENT_ROOMS_LIMIT) });
});

let dbActivitySinceSweep = false;

app.post('/api/telemetry', express.text({ type: 'text/plain', limit: '16kb' }), (req, res) => {
  let raw = req.body;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      res.status(400).end();
      return;
    }
  }
  const payload = sanitizeTelemetryPayload(raw);
  if (!payload) {
    res.status(400).end();
    return;
  }
  dbActivitySinceSweep = true;
  const meta = extractClientMeta(req);
  res.status(204).end();
  void handleClientTelemetry(payload, meta);
});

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
      index: false,
      setHeaders: (res, filePath) => {
        if (
          filePath.endsWith('sw.js') ||
          filePath.endsWith('registerSW.js') ||
          filePath.endsWith('manifest.webmanifest') ||
          filePath.endsWith('index.html')
        ) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      }
    })
  );
  const indexHtmlPath = resolve(clientDistDir, 'index.html');
  const indexHtmlTemplate = existsSync(indexHtmlPath) ? readFileSync(indexHtmlPath, 'utf8') : '';
  app.get('*', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    if (indexHtmlTemplate) {
      res.type('html').send(injectOpenGraphOrigin(indexHtmlTemplate, req));
      return;
    }
    res.sendFile(indexHtmlPath);
  });
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  transports: ['websocket'],
  pingTimeout: 60000,
  pingInterval: 25000
});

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

await hydrateActiveRooms(roomManager);

// skip idle sweeps so neon postgres can auto-suspend
const staleSweepTimer = setInterval(() => {
  const activeMatchIds = [];
  for (const room of roomManager.rooms.values()) {
    if (room.status === 'playing' && room.matchId) activeMatchIds.push(room.matchId);
  }
  if (!dbActivitySinceSweep && activeMatchIds.length === 0) return;
  dbActivitySinceSweep = false;
  void runSafe(() =>
    reconcileStaleMatches({ maxIdleMs: 4 * 60 * 1000, activeMatchIds })
  );
}, 10 * 60 * 1000);
staleSweepTimer.unref?.();

httpServer.listen(config.port);
