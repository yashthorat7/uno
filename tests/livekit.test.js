import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccessToken, RoomServiceClient } from '../server/node_modules/livekit-server-sdk/dist/index.js';
import { EVENTS, LIMITS } from '@uno/shared';
import {
  createRoomVoiceModeStore,
  isLivekitConfigured,
  mintVoiceToken,
  setLivekitParticipantMuted
} from '../server/src/livekit.js';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import { createVoiceRoomRegistry } from '../server/src/voice.js';
import { createVoteManager } from '../server/src/voteManager.js';

const TEST_LIVEKIT_URL = 'wss://test.livekit.local';
const TEST_API_KEY = 'devkey_test_123456';
const TEST_API_SECRET = 'secret_test_value_abcdefghijklmnopqrstuvwxyz_012345';

function setLivekitEnv(enabled) {
  if (enabled) {
    process.env.LIVEKIT_URL = TEST_LIVEKIT_URL;
    process.env.LIVEKIT_API_KEY = TEST_API_KEY;
    process.env.LIVEKIT_API_SECRET = TEST_API_SECRET;
    return;
  }
  delete process.env.LIVEKIT_URL;
  delete process.env.LIVEKIT_API_KEY;
  delete process.env.LIVEKIT_API_SECRET;
}

function decodeJwtPayload(token) {
  const part = token.split('.')[1];
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

function createHarness() {
  const rm = createRoomManager();
  const sockets = new Map();
  const roomEvents = [];
  const voiceRegistry = createVoiceRoomRegistry();
  const voteManager = createVoteManager({
    onVoteState: () => {},
    onKickPassed: () => {},
    onPenaltyPassed: () => {}
  });
  let onConnection;
  const fakeIo = {
    sockets: { sockets },
    to: (target) => ({
      emit: (ev, payload) => {
        roomEvents.push({ target, ev, payload });
        const direct = sockets.get(target);
        if (direct) direct.received.push({ ev, payload });
      },
      volatile: { emit: () => {} }
    }),
    on: (ev, cb) => {
      if (ev === 'connection') onConnection = cb;
    }
  };
  registerSocketHandlers(fakeIo, rm, voteManager, voiceRegistry);
  const makeSocket = (id, clientId) => {
    const handlers = new Map();
    const s = {
      id,
      received: [],
      handshake: { auth: { clientId } },
      on: (ev, cb) => handlers.set(ev, cb),
      emit: vi.fn((ev, payload) => s.received.push({ ev, payload })),
      join: vi.fn(),
      leave: vi.fn(),
      disconnect: vi.fn(() => handlers.get('disconnect')?.()),
      trigger: (ev, data, ack) => handlers.get(ev)?.(data, ack)
    };
    sockets.set(id, s);
    onConnection(s);
    return s;
  };
  return { rm, roomEvents, voiceRegistry, makeSocket };
}

describe('livekit helper & room-wide fallback', () => {
  const prevEnv = {
    LIVEKIT_URL: process.env.LIVEKIT_URL,
    LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET
  };

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('detects configuration and mints decodable tokens with hostMuted permissions', async () => {
    setLivekitEnv(false);
    expect(isLivekitConfigured()).toBe(false);
    await expect(
      mintVoiceToken({ roomCode: 'RM01', playerId: 'u1', name: 'A' })
    ).rejects.toThrow('livekit_not_configured');

    setLivekitEnv(true);
    expect(isLivekitConfigured()).toBe(true);

    const open = await mintVoiceToken({
      roomCode: 'RM01',
      playerId: 'u1',
      name: 'Alice',
      hostMuted: false
    });
    expect(open.url).toBe(TEST_LIVEKIT_URL);
    const openClaims = decodeJwtPayload(open.token);
    expect(openClaims.sub).toBe('u1');
    expect(openClaims.name).toBe('Alice');
    expect(openClaims.video).toMatchObject({
      room: 'RM01',
      roomJoin: true,
      canPublish: true,
      canSubscribe: true
    });

    const muted = await mintVoiceToken({
      roomCode: 'RM01',
      playerId: 'u2',
      name: 'Bob',
      hostMuted: true
    });
    const mutedClaims = decodeJwtPayload(muted.token);
    expect(mutedClaims.sub).toBe('u2');
    expect(mutedClaims.video).toMatchObject({
      room: 'RM01',
      roomJoin: true,
      canPublish: false,
      canSubscribe: true
    });
  });

  it('swallows livekit mute api errors cleanly and tracks cooldown expiry', async () => {
    setLivekitEnv(false);
    expect(await setLivekitParticipantMuted({ roomCode: 'RM01', playerId: 'u1', muted: true })).toBe(
      false
    );

    setLivekitEnv(true);
    const spy = vi
      .spyOn(RoomServiceClient.prototype, 'updateParticipant')
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({});

    expect(await setLivekitParticipantMuted({ roomCode: 'RM01', playerId: 'u1', muted: true })).toBe(
      false
    );
    expect(
      await setLivekitParticipantMuted({ roomCode: 'RM01', playerId: 'u1', muted: false })
    ).toBe(true);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenLastCalledWith('RM01', 'u1', {
      permission: { canPublish: true, canSubscribe: true }
    });

    const store = createRoomVoiceModeStore(5000);
    expect(store.isFallback('R1', 1000)).toBe(false);
    expect(store.markFallback('R1', 1000)).toBe(true);
    expect(store.markFallback('R1', 2000)).toBe(false);
    expect(store.isFallback('R1', 6999)).toBe(true);
    expect(store.isFallback('R1', 7000)).toBe(false);
    expect(store.markFallback('R1', 7000)).toBe(true);
    store.clear('R1');
    expect(store.isFallback('R1', 7001)).toBe(false);
  });

  it('returns p2p when unconfigured and livekit token when configured, then falls back room-wide', async () => {
    vi.useFakeTimers();
    setLivekitEnv(false);
    const { rm, roomEvents, makeSocket } = createHarness();
    const s1 = makeSocket('sock1', 'u1');
    const s2 = makeSocket('sock2', 'u2');

    s1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 4, voiceCall: true },
      profile: { name: 'Host' }
    });
    const [room] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'Guest' } });

    const uncfgAck = await new Promise((resolve) => {
      s1.trigger(EVENTS.VOICE_TOKEN, {}, resolve);
    });
    expect(uncfgAck).toEqual({ ok: true, mode: 'p2p' });

    setLivekitEnv(true);
    const liveAck = await new Promise((resolve) => {
      s1.trigger(EVENTS.VOICE_TOKEN, {}, resolve);
    });
    expect(liveAck.ok).toBe(true);
    expect(liveAck.mode).toBe('livekit');
    expect(liveAck.url).toBe(TEST_LIVEKIT_URL);
    expect(decodeJwtPayload(liveAck.token).video.room).toBe(room.code);

    // livekit mode skips p2p missing-pair audit resets
    s1.trigger(EVENTS.VOICE_JOIN, {}, () => {});
    s2.trigger(EVENTS.VOICE_JOIN, {}, () => {});
    vi.advanceTimersByTime(LIMITS.VOICE_MONITOR_MS * 4);
    s1.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: [], hasMic: true });
    s2.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: [], hasMic: true });
    vi.advanceTimersByTime(LIMITS.VOICE_MONITOR_MS * 4);
    expect(s1.received.some((m) => m.ev === EVENTS.VOICE_RESET)).toBe(false);

    // host mute forwards best-effort to livekit api
    const muteSpy = vi
      .spyOn(RoomServiceClient.prototype, 'updateParticipant')
      .mockResolvedValue({});
    s1.trigger(EVENTS.VOICE_HOST_MUTE, { targetId: 'u2', muted: true });
    expect(muteSpy).toHaveBeenCalledWith(room.code, 'u2', {
      permission: { canPublish: false, canSubscribe: true }
    });

    // fallback switches entire room to p2p and holds cooldown
    const fbAcks = [];
    s2.trigger(EVENTS.VOICE_FALLBACK, { reason: '  sfu_timeout  ' }, (res) => fbAcks.push(res));
    s1.trigger(EVENTS.VOICE_FALLBACK, { reason: 'duplicate' }, (res) => fbAcks.push(res));
    expect(fbAcks).toEqual([
      { ok: true, mode: 'p2p' },
      { ok: true, mode: 'p2p' }
    ]);
    const modeEvents = roomEvents.filter((e) => e.target === room.code && e.ev === EVENTS.VOICE_MODE);
    expect(modeEvents).toEqual([
      { target: room.code, ev: EVENTS.VOICE_MODE, payload: { mode: 'p2p', reason: 'sfu_timeout' } }
    ]);

    const afterFbAck = await new Promise((resolve) => {
      s1.trigger(EVENTS.VOICE_TOKEN, {}, resolve);
    });
    expect(afterFbAck).toEqual({ ok: true, mode: 'p2p' });

    // disabling voice clears fallback cooldown
    s1.trigger(EVENTS.ROOM_UPDATE_SETTINGS, { voiceCall: false });
    s1.trigger(EVENTS.ROOM_UPDATE_SETTINGS, { voiceCall: true });
    const resetAck = await new Promise((resolve) => {
      s1.trigger(EVENTS.VOICE_TOKEN, {}, resolve);
    });
    expect(resetAck.mode).toBe('livekit');

    // after cooldown expires, livekit becomes primary again
    s2.trigger(EVENTS.VOICE_FALLBACK, { reason: 'quota' }, () => {});
    vi.advanceTimersByTime(5 * 60_000 + 1);
    const recoveredAck = await new Promise((resolve) => {
      s1.trigger(EVENTS.VOICE_TOKEN, {}, resolve);
    });
    expect(recoveredAck.mode).toBe('livekit');

    // token mint failure transitions whole room to p2p with token_error
    vi.spyOn(AccessToken.prototype, 'toJwt').mockRejectedValueOnce(new Error('sign failed'));
    const errAck = await new Promise((resolve) => {
      s1.trigger(EVENTS.VOICE_TOKEN, {}, resolve);
    });
    expect(errAck).toEqual({ ok: true, mode: 'p2p', reason: 'token_error' });
    expect(
      roomEvents.filter((e) => e.target === room.code && e.ev === EVENTS.VOICE_MODE).at(-1)
    ).toEqual({
      target: room.code,
      ev: EVENTS.VOICE_MODE,
      payload: { mode: 'p2p', reason: 'token_error' }
    });

    s1.trigger(EVENTS.ROOM_LEAVE);
    s2.trigger(EVENTS.ROOM_LEAVE);
  });
});
