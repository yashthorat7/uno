import { describe, expect, it } from 'vitest';
import { createPasscodeLimiter, registerAuthRoutes, verifyPasscode } from '../server/src/auth.js';

function createMockApp() {
  const routes = new Map();
  const makeRes = () => {
    const out = { statusCode: 200, body: null, headers: {} };
    return {
      out,
      set(name, value) {
        out.headers[name.toLowerCase()] = value;
        return this;
      },
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(payload) {
        out.body = payload;
        return this;
      }
    };
  };
  return {
    post(path, handler) {
      routes.set(`POST ${path}`, handler);
    },
    get(path, ...handlers) {
      routes.set(`GET ${path}`, handlers[handlers.length - 1]);
    },
    invokePost(path, { body = {}, ip = '1.2.3.4' } = {}) {
      const res = makeRes();
      const handler = routes.get(`POST ${path}`);
      handler({ body, ip, socket: { remoteAddress: ip } }, res);
      return res.out;
    },
    invokeGet(path, { ip = '1.2.3.4' } = {}) {
      const res = makeRes();
      const handler = routes.get(`GET ${path}`);
      handler({ ip, socket: { remoteAddress: ip } }, res);
      return res.out;
    }
  };
}

describe('passcode rate limiter', () => {
  it('applies progressive backoff (10s, 20s, 30s, 15m, 20m) per IP and resets on success', () => {
    let now = 1_000_000;
    const limiter = createPasscodeLimiter({ now: () => now });

    for (let i = 0; i < 3; i++) {
      expect(limiter.check('1.1.1.1').allowed).toBe(true);
      limiter.recordFailure('1.1.1.1');
    }

    const expectedDelays = [10_000, 20_000, 30_000, 15 * 60_000, 20 * 60_000, 20 * 60_000];
    for (const delay of expectedDelays) {
      expect(limiter.check('1.1.1.1').allowed).toBe(true);
      limiter.recordFailure('1.1.1.1');

      const blocked = limiter.check('1.1.1.1');
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterMs).toBe(delay);
      expect(limiter.check('2.2.2.2').allowed).toBe(true);

      now += delay - 1;
      expect(limiter.check('1.1.1.1').allowed).toBe(false);
      now += 1;
      expect(limiter.check('1.1.1.1').allowed).toBe(true);
    }

    limiter.recordFailure('1.1.1.1');
    expect(limiter.check('1.1.1.1').allowed).toBe(false);
    limiter.recordSuccess('1.1.1.1');
    expect(limiter.check('1.1.1.1').allowed).toBe(true);
  });

  it('skips passcode verification during active IP timeout on /api/passcode', () => {
    let now = 5_000_000;
    let verifyCalls = 0;
    const limiter = createPasscodeLimiter({ now: () => now });
    const app = createMockApp();
    registerAuthRoutes(app, {
      limiter,
      verify: (candidate) => {
        verifyCalls += 1;
        return candidate === 'TESTCODE';
      }
    });

    for (let i = 0; i < 4; i++) {
      const res = app.invokePost('/api/passcode', { body: { passcode: 'WRONG123' } });
      expect(res.statusCode).toBe(401);
      expect(res.body).toEqual({ ok: false });
    }
    expect(verifyCalls).toBe(4);
    expect(app.invokeGet('/api/passcode/status').body).toEqual({
      ok: true,
      blocked: true,
      retryAfterMs: 10_000
    });

    const lockedEvenIfCorrect = app.invokePost('/api/passcode', { body: { passcode: 'TESTCODE' } });
    expect(lockedEvenIfCorrect.statusCode).toBe(429);
    expect(lockedEvenIfCorrect.body).toEqual({ ok: false });
    expect(lockedEvenIfCorrect.headers['retry-after']).toBe('10');
    expect(verifyCalls).toBe(4);

    const otherIp = app.invokePost('/api/passcode', {
      body: { passcode: 'WRONG123' },
      ip: '::ffff:9.9.9.9'
    });
    expect(otherIp.statusCode).toBe(401);
    expect(verifyCalls).toBe(5);

    now += 10_000;
    expect(app.invokeGet('/api/passcode/status').body).toEqual({
      ok: true,
      blocked: false,
      retryAfterMs: 0
    });
    const unlocked = app.invokePost('/api/passcode', { body: { passcode: 'TESTCODE' } });
    expect(unlocked.statusCode).toBe(200);
    expect(unlocked.body.ok).toBe(true);
    expect(typeof unlocked.body.token).toBe('string');
    expect(verifyCalls).toBe(6);
  });

  it('matches family passcode regardless of letter casing', () => {
    expect(verifyPasscode('biriyani', 'biriyani')).toBe(true);
    expect(verifyPasscode('BIRIYANI', 'biriyani')).toBe(true);
    expect(verifyPasscode('BiRiYaNi', 'BIRIYANI')).toBe(true);
    expect(verifyPasscode('  biriyani ', 'Biriyani')).toBe(true);
    expect(verifyPasscode('wrong', 'biriyani')).toBe(false);
  });

  it('invalidates previously signed tokens when family passcode changes', async () => {
    const prevPasscode = process.env.FAMILY_PASSCODE;
    const prevSecret = process.env.SESSION_SECRET;
    process.env.FAMILY_PASSCODE = 'biriyani';
    process.env.SESSION_SECRET = 'test-secret-for-auth-tests';
    try {
      const { signToken, verifyToken } = await import('../server/src/auth.js');
      const token = signToken();
      expect(verifyToken(token)).toBe(true);

      process.env.FAMILY_PASSCODE = 'samosa';
      expect(verifyToken(token)).toBe(false);

      const rotatedToken = signToken();
      expect(verifyToken(rotatedToken)).toBe(true);
    } finally {
      if (prevPasscode === undefined) delete process.env.FAMILY_PASSCODE;
      else process.env.FAMILY_PASSCODE = prevPasscode;
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  });

  it('rejects stale tokens on socket middleware and AUTH_CHECK', async () => {
    const prevPasscode = process.env.FAMILY_PASSCODE;
    const prevSecret = process.env.SESSION_SECRET;
    process.env.FAMILY_PASSCODE = 'biriyani';
    process.env.SESSION_SECRET = 'test-secret-for-auth-tests';
    try {
      const { signToken } = await import('../server/src/auth.js');
      const { registerSocketHandlers } = await import('../server/src/socketHandlers.js');
      const { createRoomManager } = await import('../server/src/roomManager.js');
      const { createVoiceRoomRegistry } = await import('../server/src/voice.js');
      const { createVoteManager } = await import('../server/src/voteManager.js');
      const { EVENTS } = await import('@uno/shared');

      let onConnection = null;
      const io = {
        on(event, handler) {
          if (event === 'connection') onConnection = handler;
        },
        to() {
          return { emit() {} };
        }
      };

      const roomManager = createRoomManager();
      const voiceRegistry = createVoiceRoomRegistry();
      const voteManager = createVoteManager({
        onVoteState() {},
        onKickPassed() {},
        onPenaltyPassed() {}
      });
      registerSocketHandlers(io, roomManager, voteManager, voiceRegistry);

      const token = signToken();
      const emitted = [];
      const handlers = new Map();
      const middlewares = [];
      let disconnected = false;
      const socket = {
        id: 'sock-1',
        handshake: { auth: { clientId: 'client-1', token } },
        rooms: new Set(['sock-1']),
        join() {},
        use(fn) {
          middlewares.push(fn);
        },
        on(ev, fn) {
          handlers.set(ev, fn);
        },
        emit(ev, payload) {
          emitted.push([ev, payload]);
        },
        disconnect() {
          disconnected = true;
        }
      };

      onConnection(socket);

      let ackResult = null;
      handlers.get(EVENTS.AUTH_CHECK)?.((res) => {
        ackResult = res;
      });
      expect(ackResult).toEqual({ ok: true, passcodeLength: 'biriyani'.length });
      expect(disconnected).toBe(false);

      let mwErr = null;
      middlewares[0]?.(['any'], (err) => {
        mwErr = err ?? null;
      });
      expect(mwErr).toBeNull();

      process.env.FAMILY_PASSCODE = 'paneer';
      let staleAck = null;
      handlers.get(EVENTS.AUTH_CHECK)?.((res) => {
        staleAck = res;
      });
      expect(staleAck).toEqual({ ok: false, passcodeLength: 'paneer'.length });
      expect(emitted.some(([ev]) => ev === EVENTS.AUTH_INVALID)).toBe(true);
      expect(disconnected).toBe(true);

      let blockedErr = null;
      middlewares[0]?.([EVENTS.ROOM_JOIN, {}], (err) => {
        blockedErr = err ?? null;
      });
      expect(blockedErr?.message).toBe('unauthorized');
    } finally {
      if (prevPasscode === undefined) delete process.env.FAMILY_PASSCODE;
      else process.env.FAMILY_PASSCODE = prevPasscode;
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  });
});
