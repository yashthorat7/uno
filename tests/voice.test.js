import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS, LIMITS } from '@uno/shared';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import {
  createVoiceRoomRegistry,
  getIcePayload,
  getIceServers,
  hasTurnServer,
  resetIceCache
} from '../server/src/voice.js';
import { createVoteManager } from '../server/src/voteManager.js';

describe('voice room registry & server monitor', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetIceCache();
  });

  it('tracks joined peers with epochs, bumps epoch on socket change, and prunes disconnected seats', () => {
    const registry = createVoiceRoomRegistry();

    expect(registry.join('ABCD1', 'u_b', { socketId: 's1', now: 1000 })).toEqual(['u_b']);
    expect(registry.join('ABCD1', 'u_a', { socketId: 's2', now: 1000 })).toEqual(['u_a', 'u_b']);
    const first = registry.getPeersWithEpochs('ABCD1');
    expect(first.peers).toEqual(['u_a', 'u_b']);
    const epochA1 = first.epochs.u_a;

    // same socketId does not churn epoch
    registry.join('ABCD1', 'u_a', { socketId: 's2', now: 2000 });
    expect(registry.getPeersWithEpochs('ABCD1').epochs.u_a).toBe(epochA1);

    // new socketId (reconnect) bumps epoch cleanly and clears pairGens for that player only
    registry.join('ABCD1', 'u_c', { socketId: 's3', now: 1000 });
    expect(registry.bumpPairGen('ABCD1', 'u_a', 'u_b')).toBe(1);
    expect(registry.bumpPairGen('ABCD1', 'u_b', 'u_c')).toBe(1);
    registry.join('ABCD1', 'u_a', { socketId: 's2_new', now: 3000 });
    expect(registry.getPeersWithEpochs('ABCD1').epochs.u_a).toBeGreaterThan(epochA1);
    expect(registry.getPairGen('ABCD1', 'u_a', 'u_b')).toBe(0);
    expect(registry.getPairGen('ABCD1', 'u_b', 'u_c')).toBe(1);
    registry.leave('ABCD1', 'u_c');

    // stale active heartbeat cannot clear host_muted
    registry.setHostMuted('ABCD1', 'u_b', true);
    registry.recordHeartbeat('ABCD1', 'u_b', { hasMic: true, muted: false, micState: 'active' }, 3100);
    expect(registry.getRoomVoiceState('ABCD1').states.u_b.micState).toBe('host_muted');
    registry.setHostMuted('ABCD1', 'u_b', false);
    expect(registry.getRoomVoiceState('ABCD1').states.u_b.micState).toBe('active');

    // 4s audit detects missing peer connection in heartbeats and prunes absent seats
    registry.recordHeartbeat('ABCD1', 'u_a', { connectedPeerIds: [] }, 7500);
    registry.recordHeartbeat('ABCD1', 'u_b', { connectedPeerIds: ['u_a'] }, 7500);
    const audit1 = registry.auditRoom('ABCD1', new Set(['u_a', 'u_b']), 7500, 4000);
    expect(audit1.pruned).toBe(false);
    expect(audit1.missingPairs).toEqual([['u_a', 'u_b']]);

    const audit2 = registry.auditRoom('ABCD1', new Set(['u_a']), 8000, 4000);
    expect(audit2.pruned).toBe(true);
    expect(audit2.peers).toEqual(['u_a']);

    expect(registry.leave('ABCD1', 'u_x')).toBeNull();
    expect(registry.leave('ABCD1', 'u_a')).toEqual([]);
    expect(registry.getPeers('ABCD1')).toEqual([]);

    registry.join('ABCD2', 'u_c');
    registry.clearRoom('ABCD2');
    expect(registry.getPeers('ABCD2')).toEqual([]);
  });

  it('always includes free STUN ICE servers and reports hasTurn accurately', async () => {
    const servers = await getIceServers();
    expect(servers.length).toBeGreaterThanOrEqual(2);
    expect(servers.some((s) => String(s.urls).startsWith('stun:'))).toBe(true);
    expect(hasTurnServer([{ urls: 'stun:stun.l.google.com:19302' }])).toBe(false);
    expect(hasTurnServer([{ urls: 'turns:global.relay.metered.ca:443?transport=tcp' }])).toBe(true);
    const payload = await getIcePayload();
    expect(Array.isArray(payload.iceServers)).toBe(true);
    expect(typeof payload.hasTurn).toBe('boolean');
  });

  it('enforces host mute from lobby into match and runs 4s server voice monitor', () => {
    vi.useFakeTimers();
    vi.stubEnv('LIVEKIT_URL', '');
    vi.stubEnv('LIVEKIT_API_KEY', '');
    vi.stubEnv('LIVEKIT_API_SECRET', '');
    const rm = createRoomManager();
    const sockets = new Map();
    const roomEvents = [];
    const io = {
      sockets: { sockets },
      to: (target) => ({
        emit: (ev, payload) => {
          roomEvents.push({ target, ev, payload });
          const direct = sockets.get(target);
          if (direct) direct.received.push({ ev, payload });
        },
        volatile: { emit: () => {} }
      })
    };
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState: () => {},
      onKickPassed: () => {},
      onPenaltyPassed: () => {}
    });

    let onConnection;
    const fakeIo = {
      ...io,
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
      return s;
    };

    const s1 = makeSocket('sock1', 'u1');
    const s2 = makeSocket('sock2', 'u2');
    const s3 = makeSocket('sock3', 'u3');
    onConnection(s1);
    onConnection(s2);
    onConnection(s3);

    s1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 10, voiceCall: true },
      profile: { name: 'Host' }
    });
    const [room] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'P2' } });
    s3.trigger(EVENTS.ROOM_JOIN, { code: room.code, profile: { name: 'P3' } });

    // non-host cannot host-mute
    s2.trigger(EVENTS.VOICE_HOST_MUTE, { targetId: 'u3', muted: true });
    expect(room.seats.find((s) => s.id === 'u3')?.hostMuted).toBeUndefined();

    // host mutes u3 in lobby -> carries into active match
    s1.trigger(EVENTS.VOICE_HOST_MUTE, { targetId: 'u3', muted: true });
    expect(room.seats.find((s) => s.id === 'u3')?.hostMuted).toBe(true);
    s2.trigger(EVENTS.ROOM_SET_READY);
    s3.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);
    expect(room.status).toBe('playing');
    expect(room.seats.find((s) => s.id === 'u3')?.hostMuted).toBe(true);

    // VOICE_JOIN ack + VOICE_STATE broadcast + VOICE_SIGNAL offline ack
    const joinAcks = [];
    s1.trigger(EVENTS.VOICE_JOIN, {}, (res) => joinAcks.push(res));
    s2.trigger(EVENTS.VOICE_JOIN, {}, (res) => joinAcks.push(res));
    s3.trigger(EVENTS.VOICE_JOIN, {}, (res) => joinAcks.push(res));
    expect(joinAcks[0]?.ok).toBe(true);
    expect(joinAcks[2]?.peers).toEqual(['u1', 'u2', 'u3']);
    expect(roomEvents.some((e) => e.target === room.code && e.ev === EVENTS.VOICE_STATE)).toBe(true);

    const sigAcks = [];
    s1.trigger(
      EVENTS.VOICE_SIGNAL,
      { targetId: 'u_offline', description: { type: 'offer', sdp: 'v=0' } },
      (res) => sigAcks.push(res)
    );
    expect(sigAcks[0]).toEqual({ ok: false, reason: 'peer_offline' });

    const resetAcks = [];
    s1.trigger(EVENTS.VOICE_RESET, { targetId: 'u_offline' }, (res) => resetAcks.push(res));
    expect(resetAcks[0]).toEqual({ ok: false });
    s1.trigger(EVENTS.VOICE_RESET, { targetId: 'u2', relayOnly: true }, (res) => resetAcks.push(res));
    const directReset = s2.received
      .filter((m) => m.ev === EVENTS.VOICE_RESET && m.payload.senderId === 'u1')
      .at(-1);
    expect(resetAcks[1]).toEqual({ ok: true, pairGen: directReset?.payload.pairGen });
    expect(directReset?.payload.relayOnly).toBe(true);

    // 12s grace: no reset before grace expires, then server emits audit reset to offerer (u1) only
    vi.advanceTimersByTime(LIMITS.VOICE_MONITOR_MS + 100);
    s1.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: ['u2'], hasMic: true });
    s2.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: ['u1', 'u3'], hasMic: true });
    s3.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: ['u2'], hasMic: true });
    vi.advanceTimersByTime(LIMITS.VOICE_MONITOR_MS);
    expect(s1.received.some((m) => m.ev === EVENTS.VOICE_RESET)).toBe(false);
    expect(s3.received.some((m) => m.ev === EVENTS.VOICE_RESET)).toBe(false);

    vi.advanceTimersByTime(LIMITS.VOICE_MONITOR_MS);
    s1.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: ['u2'], hasMic: true });
    s2.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: ['u1', 'u3'], hasMic: true });
    s3.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: ['u2'], hasMic: true });
    vi.advanceTimersByTime(LIMITS.VOICE_MONITOR_MS);

    const auditReset1 = s1.received.find(
      (m) => m.ev === EVENTS.VOICE_RESET && m.payload.senderId === 'u3' && m.payload.reason === 'audit'
    );
    expect(auditReset1).toBeTruthy();
    expect(typeof auditReset1.payload.pairGen).toBe('number');
    expect(auditReset1.payload.pairGen).toBeGreaterThanOrEqual(1);
    expect(Boolean(auditReset1.payload.relayOnly)).toBe(false);
    expect(
      s3.received.some((m) => m.ev === EVENTS.VOICE_RESET && m.payload.senderId === 'u1')
    ).toBe(false);

    // second missing-pair audit past cooldown bumps pairGen and escalates relayOnly: true
    vi.advanceTimersByTime(16_000);
    s1.trigger(EVENTS.VOICE_HEARTBEAT, {
      connectedPeerIds: ['u2'],
      hasMic: true,
      micState: 'active',
      txActive: true
    });
    s3.trigger(EVENTS.VOICE_HEARTBEAT, {
      connectedPeerIds: ['u2'],
      hasMic: true,
      micState: 'no_input',
      micError: 'no_input',
      txActive: false
    });
    vi.advanceTimersByTime(LIMITS.VOICE_MONITOR_MS);

    const auditReset2 = s1.received
      .filter((m) => m.ev === EVENTS.VOICE_RESET && m.payload.senderId === 'u3')
      .at(-1);
    expect(auditReset2.payload.pairGen).toBeGreaterThan(auditReset1.payload.pairGen);
    expect(auditReset2.payload.relayOnly).toBe(true);

    // third missing-pair audit falls back to direct/stun
    vi.advanceTimersByTime(16_000);
    s1.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: ['u2'], hasMic: true, micState: 'active' });
    s3.trigger(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds: ['u2'], hasMic: true, micState: 'no_input' });
    vi.advanceTimersByTime(LIMITS.VOICE_MONITOR_MS);

    const auditReset3 = s1.received
      .filter((m) => m.ev === EVENTS.VOICE_RESET && m.payload.senderId === 'u3')
      .at(-1);
    expect(auditReset3.payload.pairGen).toBeGreaterThan(auditReset2.payload.pairGen);
    expect(Boolean(auditReset3.payload.relayOnly)).toBe(false);

    const latestVoiceState = roomEvents
      .filter((e) => e.target === room.code && e.ev === EVENTS.VOICE_STATE)
      .at(-1);
    expect(latestVoiceState?.payload?.states?.u3?.micState).toBe('no_input');

    room.match?.dispose();
    s1.trigger(EVENTS.ROOM_LEAVE);
    s2.trigger(EVENTS.ROOM_LEAVE);
    s3.trigger(EVENTS.ROOM_LEAVE);
  });
});
