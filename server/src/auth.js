import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';

function sha256(value) {
  return createHash('sha256').update(String(value)).digest();
}

function hmacKey() {
  return `${config.sessionSecret}:${config.familyPasscode}`;
}

export function verifyPasscode(candidate, expected = config.familyPasscode) {
  const target = String(expected || '')
    .trim()
    .toUpperCase();
  if (!target) return false;
  const normalized = String(candidate ?? '')
    .trim()
    .toUpperCase();
  return timingSafeEqual(sha256(normalized), sha256(target));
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

const DEFAULT_DELAYS_MS = [10_000, 20_000, 30_000, 15 * 60_000, 20 * 60_000];
const MAX_TRACKED_IPS = 2000;
const STALE_TTL_MS = 60 * 60_000;

export function createPasscodeLimiter({
  now = Date.now,
  freeAttempts = 3,
  delaysMs = DEFAULT_DELAYS_MS
} = {}) {
  const attempts = new Map();

  function prune(t) {
    if (attempts.size <= MAX_TRACKED_IPS) return;
    for (const [key, entry] of attempts) {
      if (t >= entry.blockedUntil && t - entry.lastSeen > STALE_TTL_MS) {
        attempts.delete(key);
      }
    }
    if (attempts.size > MAX_TRACKED_IPS) {
      const oldestKey = attempts.keys().next().value;
      if (oldestKey !== undefined) attempts.delete(oldestKey);
    }
  }

  return {
    check(ip) {
      const t = now();
      const entry = attempts.get(ip);
      if (!entry) return { allowed: true, retryAfterMs: 0 };
      if (t < entry.blockedUntil) {
        return { allowed: false, retryAfterMs: entry.blockedUntil - t };
      }
      return { allowed: true, retryAfterMs: 0 };
    },

    recordFailure(ip) {
      const t = now();
      const prev = attempts.get(ip);
      const failures = (prev?.failures || 0) + 1;
      let blockedUntil = 0;
      if (failures > freeAttempts) {
        const idx = Math.min(failures - freeAttempts - 1, delaysMs.length - 1);
        blockedUntil = t + delaysMs[idx];
      }
      attempts.delete(ip);
      attempts.set(ip, { failures, blockedUntil, lastSeen: t });
      prune(t);
      return { failures, blockedUntil };
    },

    recordSuccess(ip) {
      attempts.delete(ip);
    }
  };
}

function getClientIp(req) {
  const raw = req.ip || req.socket?.remoteAddress || 'unknown';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

export function registerAuthRoutes(
  app,
  { limiter = createPasscodeLimiter(), verify = verifyPasscode } = {}
) {
  app.get('/api/passcode/status', (req, res) => {
    const ip = getClientIp(req);
    const status = limiter.check(ip);
    res.status(200).json({
      ok: true,
      blocked: !status.allowed,
      retryAfterMs: status.retryAfterMs
    });
  });

  app.post('/api/passcode', (req, res) => {
    const ip = getClientIp(req);
    const status = limiter.check(ip);
    if (!status.allowed) {
      res.set?.('Retry-After', String(Math.max(1, Math.ceil(status.retryAfterMs / 1000))));
      res.status(429).json({ ok: false });
      return;
    }

    const passcode = String(req.body?.passcode ?? '').trim();
    if (!verify(passcode)) {
      const { blockedUntil } = limiter.recordFailure(ip);
      if (blockedUntil > 0) {
        const retryAfterMs = Math.max(0, blockedUntil - Date.now());
        if (retryAfterMs > 0) {
          res.set?.('Retry-After', String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
        }
      }
      res.status(401).json({ ok: false });
      return;
    }

    limiter.recordSuccess(ip);
    res.status(200).json({ ok: true, token: signToken() });
  });

  app.get('/api/auth/verify', requireAuth, (_req, res) => {
    res.status(200).json({ ok: true });
  });
}
