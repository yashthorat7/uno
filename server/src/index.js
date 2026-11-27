import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { registerAuthRoutes } from './auth.js';
import { config } from './config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clientDistDir = resolve(__dirname, '../../client/dist');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(compression());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true });
});

registerAuthRoutes(app);

if (process.env.NODE_ENV === 'production' && existsSync(clientDistDir)) {
  app.use(
    '/assets',
    express.static(resolve(clientDistDir, 'assets'), {
      immutable: true,
      maxAge: '365d'
    })
  );
  app.use(express.static(clientDistDir));
  app.get('*', (_req, res) => {
    res.sendFile(resolve(clientDistDir, 'index.html'));
  });
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  transports: ['websocket']
});

io.on('connection', () => {});

httpServer.listen(config.port);
