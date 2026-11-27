import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';

function sha256(value) {
  return createHash('sha256').update(String(value)).digest();
}

function hmacKey() {
  return `${config.sessionSecret}:${config.familyPasscode}`;
}

export function verifyPasscode(candidate) {
  if (!config.familyPasscode) return false;
  return timingSafeEqual(sha256(candidate ?? ''), sha256(config.familyPasscode));
}

export function signToken() {
  const payload = `v1.${Date.now()}`;
  const sig = createHmac('sha256', hmacKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token) {
  if (!config.familyPasscode || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = createHmac('sha256', hmacKey()).update(payload).digest('base64url');
  const actualBuf = Buffer.from(parts[2]);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function socketAuthMiddleware(socket, next) {
  const token = socket.handshake.auth?.token;
  if (!verifyToken(token)) {
    next(new Error('unauthorized'));
    return;
  }
  next();
}

export function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!verifyToken(token)) {
    res.status(401).json({ ok: false });
    return;
  }
  next();
}

export function registerAuthRoutes(app) {
  app.post('/api/passcode', (req, res) => {
    const passcode = String(req.body?.passcode ?? '').trim();
    if (!verifyPasscode(passcode)) {
      res.status(401).json({ ok: false });
      return;
    }
    res.status(200).json({ ok: true, token: signToken() });
  });

  app.get('/api/auth/verify', requireAuth, (_req, res) => {
    res.status(200).json({ ok: true });
  });
}
