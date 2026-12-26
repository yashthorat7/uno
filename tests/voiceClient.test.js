import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVENTS } from '@uno/shared';

const { handlers, emitted, emitAckHooks, mockSocket, mockLivekitRoom } = vi.hoisted(() => {
  const handlersMap = new Map();
  const emittedList = [];
  const ackHooks = { onEmit: null };
  const sock = {
    on(event, fn) {
      if (!handlersMap.has(event)) handlersMap.set(event, new Set());
      handlersMap.get(event).add(fn);
    },
    off(event, fn) {
      handlersMap.get(event)?.delete(fn);
    },
    async trigger(event, payload) {
      await Promise.all(Array.from(handlersMap.get(event) || []).map((fn) => fn(payload)));
    }
  };
  const lkRoom = {
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
    state: 'disconnected',
    remoteParticipants: new Map(),
    localParticipant: {
      audioTrackPublications: new Map(),
      setMicrophoneEnabled: vi.fn(async () => {})
    }
  };
  return {
    handlers: handlersMap,
    emitted: emittedList,
    emitAckHooks: ackHooks,
    mockSocket: sock,
    mockLivekitRoom: lkRoom
  };
});

vi.mock('../client/src/net/voice/livekitBridge.js', () => ({
  createLivekitBridge: () => ({
    connect: mockLivekitRoom.connect,
    disconnect: mockLivekitRoom.disconnect,
    setMuted: vi.fn(async () => ({ ok: true, error: null })),
    retryMic: vi.fn(async () => ({ ok: true, error: null })),
    syncSuppression: vi.fn(),
    syncHostMuted: vi.fn(),
    reconnectPeer: vi.fn(() => true),
    getPeersMap: () => new Map(),
    isActive: () => true
  })
}));

vi.mock('@/net/api.js', () => ({
  fetchIceServers: vi.fn(async () => [{ urls: 'stun:stun.l.google.com:19302' }])
}));

vi.mock('@/net/socket.js', () => ({
  getSocket: () => mockSocket,
  emitSocket: (event, payload, ack) => {
    emitted.push({ event, payload, ack });
    if (emitAckHooks.onEmit) emitAckHooks.onEmit(event, payload, ack);
    if (event === EVENTS.VOICE_TOKEN && !emitAckHooks.onEmit) {
      ack?.({ ok: true, mode: 'p2p' });
    }
    return true;
  }
}));

import {
  joinVoiceRoom,
  leaveVoiceRoom,
  reconnectPeer,
  retryVoiceMic,
  runVoiceHealthCheckNow,
  setVoiceMuted
} from '../client/src/net/voiceClient.js';
import { useRoomStore } from '../client/src/store/useRoomStore.js';

function createFakePeerClass() {
  const instances = [];
  class FakePeerConnection {
    constructor(config) {
      this.config = config;
      this.signalingState = 'stable';
      this.iceConnectionState = 'new';
      this.remoteDescription = null;
      this.localDescription = null;
      this.addedCandidates = [];
      this.senders = [];
      this.transceivers = [];
      this.closed = false;
      instances.push(this);
    }
    addTrack(track) {
      this.senders.push({ track });
      queueMicrotask(() => this.onnegotiationneeded?.());
    }
    addTransceiver(kind, opts) {
      const t = {
        direction: opts?.direction || 'sendrecv',
        sender: { track: null },
        receiver: { track: { kind } }
      };
      this.transceivers.push(t);
      queueMicrotask(() => this.onnegotiationneeded?.());
      return t;
    }
    getTransceivers() {
      return this.transceivers;
    }
    async setLocalDescription(desc) {
      if (desc?.type === 'rollback') {
        this.signalingState = 'stable';
        this.localDescription = null;
        return;
      }
      this.localDescription = desc || {
        type: this.remoteDescription?.type === 'offer' ? 'answer' : 'offer',
        sdp: 'fake-sdp'
      };
      this.signalingState = this.localDescription.type === 'offer' ? 'have-local-offer' : 'stable';
    }
    async setRemoteDescription(desc) {
      this.remoteDescription = desc;
      this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
    }
    async addIceCandidate(candidate) {
      if (!this.remoteDescription) throw new Error('remoteDescription is null');
      this.addedCandidates.push(candidate);
    }
    close() {
      this.closed = true;
    }
  }
  return { FakePeerConnection, instances };
}

describe('voiceClient P2P WebRTC', () => {
  let pcControl;
  let stopMock;

  beforeEach(() => {
    emitted.length = 0;
    emitAckHooks.onEmit = null;
    handlers.clear();
    useRoomStore.getState().clearCurrentRoom();
    pcControl = createFakePeerClass();
    stopMock = vi.fn();
    vi.stubGlobal('RTCPeerConnection', pcControl.FakePeerConnection);
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ kind: 'audio', readyState: 'live', enabled: true, stop: stopMock }],
          getAudioTracks: () => [
            { kind: 'audio', readyState: 'live', enabled: true, stop: stopMock }
          ]
        }))
      }
    });
  });

  afterEach(async () => {
    await leaveVoiceRoom({ immediate: true });
    vi.unstubAllGlobals();
  });

  it('coalesces StrictMode double-mount onto a single mic stream and stops it on leave', async () => {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    useRoomStore.getState().setVoiceState({ muted: false });
    const p1 = joinVoiceRoom({ roomCode: 'ABCD1', playerId: 'u_a' });
    await leaveVoiceRoom();
    const p2 = joinVoiceRoom({ roomCode: 'ABCD1', playerId: 'u_a' });
    await Promise.all([p1, p2]);

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
    expect(stopMock).toHaveBeenCalledTimes(0);
    expect(emitted.filter((e) => e.event === EVENTS.VOICE_JOIN)).toHaveLength(1);
    expect(useRoomStore.getState().voice.connected).toBe(true);
    expect(useRoomStore.getState().voice.muted).toBe(false);

    await leaveVoiceRoom({ immediate: true });
    expect(stopMock).toHaveBeenCalledTimes(1);
  });

  it('queues ICE candidates received before setRemoteDescription and flushes them after', async () => {
    await joinVoiceRoom({ roomCode: 'ABCD1', playerId: 'u_z' });
    mockSocket.trigger(EVENTS.VOICE_PEERS, { peers: ['u_a', 'u_z'] });

    expect(pcControl.instances).toHaveLength(1);
    const pc = pcControl.instances[0];

    await mockSocket.trigger(EVENTS.VOICE_SIGNAL, {
      senderId: 'u_a',
      candidate: { candidate: 'candidate:early', sdpMid: '0' }
    });
    expect(pc.addedCandidates).toHaveLength(0);

    await mockSocket.trigger(EVENTS.VOICE_SIGNAL, {
      senderId: 'u_a',
      description: { type: 'offer', sdp: 'remote-offer' }
    });

    expect(pc.addedCandidates).toEqual([{ candidate: 'candidate:early', sdpMid: '0' }]);
    const answers = emitted.filter(
      (e) => e.event === EVENTS.VOICE_SIGNAL && e.payload?.description?.type === 'answer'
    );
    expect(answers).toHaveLength(1);
  });

  it('stops acquired mic stream if left mid-flight and allows rejoining afterwards', async () => {
    let resolveMic;
    navigator.mediaDevices.getUserMedia = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveMic = resolve;
        })
    );

    useRoomStore.getState().setVoiceState({ muted: false });
    const pendingJoin = joinVoiceRoom({ roomCode: 'ABCD1', playerId: 'u_a' });
    await leaveVoiceRoom();
    resolveMic({
      getTracks: () => [{ kind: 'audio', readyState: 'live', enabled: true, stop: stopMock }],
      getAudioTracks: () => [{ kind: 'audio', readyState: 'live', enabled: true, stop: stopMock }]
    });
    await pendingJoin;

    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(useRoomStore.getState().voice.connected).toBe(false);

    navigator.mediaDevices.getUserMedia = vi.fn(async () => ({
      getTracks: () => [{ kind: 'audio', readyState: 'live', enabled: true, stop: stopMock }],
      getAudioTracks: () => [{ kind: 'audio', readyState: 'live', enabled: true, stop: stopMock }]
    }));
    await joinVoiceRoom({ roomCode: 'ABCD1', playerId: 'u_a' });
    expect(useRoomStore.getState().voice.connected).toBe(true);
  });

  it('requests plain { audio: true, video: false } mic constraints without contentHint tuning', async () => {
    const track = {
      kind: 'audio',
      readyState: 'live',
      enabled: true,
      contentHint: '',
      stop: stopMock
    };
    navigator.mediaDevices.getUserMedia = vi.fn(async () => ({
      getTracks: () => [track],
      getAudioTracks: () => [track]
    }));

    useRoomStore.getState().setVoiceState({ muted: false });
    await joinVoiceRoom({ roomCode: 'ABCD2', playerId: 'u_a' });
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: true,
      video: false
    });
    expect(track.contentHint).toBe('');
  });

  it('stores hubStates from VOICE_STATE, handles VOICE_RESET pairGen/relayOnly, and supports reconnectPeer', async () => {
    await joinVoiceRoom({ roomCode: 'ABCD7', playerId: 'u_a' });
    await mockSocket.trigger(EVENTS.VOICE_STATE, {
      states: {
        u_b: {
          micState: 'no_input',
          micError: 'no_input',
          muted: false,
          hasMic: true,
          txActive: false,
          rxFrom: [],
          peerStates: { u_a: 'connected' },
          transport: 'direct',
          updatedAt: 1000
        }
      }
    });
    expect(useRoomStore.getState().voice.hubStates.u_b?.micState).toBe('no_input');

    await mockSocket.trigger(EVENTS.VOICE_PEERS, {
      peers: ['u_a', 'u_b'],
      epochs: { u_a: 1, u_b: 1 }
    });
    expect(pcControl.instances).toHaveLength(1);
    const initialPc = pcControl.instances[0];

    await mockSocket.trigger(EVENTS.VOICE_RESET, {
      senderId: 'u_b',
      reason: 'audit',
      pairGen: 3,
      relayOnly: false
    });
    expect(pcControl.instances.length).toBeGreaterThan(1);
    const rebuiltPc = pcControl.instances.at(-1);
    expect(rebuiltPc).not.toBe(initialPc);

    // stale pairGen reset must be ignored
    const countBeforeStale = pcControl.instances.length;
    await mockSocket.trigger(EVENTS.VOICE_RESET, {
      senderId: 'u_b',
      reason: 'audit',
      pairGen: 2
    });
    expect(pcControl.instances.length).toBe(countBeforeStale);

    expect(reconnectPeer('u_b')).toBe(true);
    expect(
      emitted.some((e) => e.event === EVENTS.VOICE_RESET && e.payload?.targetId === 'u_b')
    ).toBe(true);
  });

  it('connects to voice peers immediately even while mic permission prompt is still pending', async () => {
    let resolveMic;
    navigator.mediaDevices.getUserMedia = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveMic = resolve;
        })
    );

    useRoomStore.getState().setVoiceState({ muted: false });
    const joinPromise = joinVoiceRoom({ roomCode: 'ABCD4', playerId: 'u_a' });
    await new Promise((r) => setTimeout(r, 10));

    // already joined voice room & listening before user answers mic prompt
    expect(emitted.some((e) => e.event === EVENTS.VOICE_JOIN)).toBe(true);
    expect(useRoomStore.getState().voice.connected).toBe(true);

    await mockSocket.trigger(EVENTS.VOICE_PEERS, {
      peers: ['u_a', 'u_b'],
      epochs: { u_a: 1, u_b: 1 }
    });
    expect(pcControl.instances).toHaveLength(1);
    const pc = pcControl.instances[0];
    expect(pc.transceivers[0]?.direction).toBe('recvonly');

    const replaceTrack = vi.fn(async () => {});
    pc.transceivers[0].sender = { track: null, replaceTrack };
    pc.signalingState = 'stable';

    const lateTrack = { kind: 'audio', readyState: 'live', enabled: true, stop: stopMock };
    resolveMic({
      getTracks: () => [lateTrack],
      getAudioTracks: () => [lateTrack]
    });
    await joinPromise;

    expect(pc.transceivers[0].direction).toBe('sendrecv');
    expect(replaceTrack).toHaveBeenCalledWith(lateTrack);
    expect(useRoomStore.getState().voice.muted).toBe(false);
  });

  it('enforces host mute over local mic and blocks unmuting until host unmutes', async () => {
    vi.stubGlobal('window', {
      location: { pathname: '/lobby', search: '' },
      history: { pushState() {}, replaceState() {} }
    });
    useRoomStore.getState().setMyId('u_a');
    const sharedTrack = { kind: 'audio', readyState: 'live', enabled: true, stop: stopMock };
    navigator.mediaDevices.getUserMedia = vi.fn(async () => ({
      getTracks: () => [sharedTrack],
      getAudioTracks: () => [sharedTrack]
    }));

    useRoomStore.getState().setVoiceState({ muted: false });
    await joinVoiceRoom({ roomCode: 'ABCD5', playerId: 'u_a' });
    expect(sharedTrack.enabled).toBe(true);

    useRoomStore.getState().setRoomState({
      code: 'ABCD5',
      hostId: 'u_host',
      status: 'lobby',
      settings: { roomSize: 4, voiceCall: true },
      seats: [
        { id: 'u_host', slot: 0, isHost: true },
        { id: 'u_a', slot: 1, hostMuted: true }
      ]
    });

    expect(useRoomStore.getState().voice.hostMutedIds).toEqual({ u_a: true });
    expect(sharedTrack.enabled).toBe(false);

    // local toggleMute cannot unmute while host-muted
    useRoomStore.getState().toggleMute();
    expect(sharedTrack.enabled).toBe(false);

    // host unmutes -> mic restores cleanly
    useRoomStore.getState().setRoomState({
      code: 'ABCD5',
      hostId: 'u_host',
      status: 'playing',
      settings: { roomSize: 4, voiceCall: true },
      seats: [
        { id: 'u_host', slot: 0, isHost: true },
        { id: 'u_a', slot: 1, hostMuted: false }
      ]
    });
    expect(useRoomStore.getState().voice.hostMutedIds).toEqual({});
    expect(sharedTrack.enabled).toBe(true);
  });

  it('surfaces micError on permission denial or missing device and renegotiates on retryVoiceMic', async () => {
    const deniedErr = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    navigator.mediaDevices.getUserMedia = vi.fn(async () => {
      throw deniedErr;
    });

    useRoomStore.getState().setVoiceState({ muted: false });
    await joinVoiceRoom({ roomCode: 'ABCD3', playerId: 'u_a' });
    expect(useRoomStore.getState().voice.connected).toBe(true);
    expect(useRoomStore.getState().voice.muted).toBe(true);
    expect(useRoomStore.getState().voice.micError).toBe('denied');
    expect(useRoomStore.getState().voice.micPromptDismissed).toBe(false);
    // does not double-prompt getUserMedia on NotAllowedError
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);

    useRoomStore.getState().dismissMicPrompt();
    expect(useRoomStore.getState().voice.micPromptDismissed).toBe(true);

    // peer connects as recvonly while local user has no mic
    mockSocket.trigger(EVENTS.VOICE_PEERS, { peers: ['u_a', 'u_z'] });
    expect(pcControl.instances).toHaveLength(1);
    const pc = pcControl.instances[0];
    expect(pc.transceivers).toHaveLength(1);
    expect(pc.transceivers[0].direction).toBe('recvonly');
    const replaceTrackMock = vi.fn(async () => {});
    pc.transceivers[0].sender = { track: null, replaceTrack: replaceTrackMock };

    // tapping unmute re-opens prompt when still blocked
    const notFoundErr = Object.assign(new Error('No device'), { name: 'NotFoundError' });
    navigator.mediaDevices.getUserMedia = vi.fn(async () => {
      throw notFoundErr;
    });
    expect(await setVoiceMuted(false)).toBe(false);
    expect(useRoomStore.getState().voice.micError).toBe('not_found');
    expect(useRoomStore.getState().voice.micPromptDismissed).toBe(false);

    // granting mic on retry clears error, attaches track, and sends renegotiation offer
    const liveTrack = { kind: 'audio', readyState: 'live', enabled: true, stop: stopMock };
    navigator.mediaDevices.getUserMedia = vi.fn(async () => ({
      getTracks: () => [liveTrack],
      getAudioTracks: () => [liveTrack]
    }));
    pc.signalingState = 'stable';
    const offersBefore = emitted.filter(
      (e) => e.event === EVENTS.VOICE_SIGNAL && e.payload?.description?.type === 'offer'
    ).length;

    expect(await retryVoiceMic()).toBe(true);
    expect(useRoomStore.getState().voice.muted).toBe(false);
    expect(useRoomStore.getState().voice.micError).toBeNull();
    expect(pc.transceivers[0].direction).toBe('sendrecv');
    expect(replaceTrackMock).toHaveBeenCalledWith(liveTrack);
    const offersAfter = emitted.filter(
      (e) => e.event === EVENTS.VOICE_SIGNAL && e.payload?.description?.type === 'offer'
    ).length;
    expect(offersAfter).toBeGreaterThan(offersBefore);

    // unexpected track end attempts silent recovery and flags unavailable if device stays lost
    vi.useFakeTimers();
    try {
      navigator.mediaDevices.getUserMedia = vi.fn(async () => {
        throw Object.assign(new Error('Device busy'), { name: 'NotReadableError' });
      });
      liveTrack.onended?.();
      await vi.advanceTimersByTimeAsync(2000);
      expect(useRoomStore.getState().voice.muted).toBe(true);
      expect(useRoomStore.getState().voice.micError).toBe('unavailable');
      expect(useRoomStore.getState().voice.micPromptDismissed).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('re-emits VOICE_JOIN on socket:room_joined and silently recovers ended mic when replacement succeeds', async () => {
    const t1 = { kind: 'audio', readyState: 'live', enabled: true, stop: stopMock };
    const t2 = { kind: 'audio', readyState: 'live', enabled: true, stop: stopMock };
    let call = 0;
    navigator.mediaDevices.getUserMedia = vi.fn(async () => {
      call += 1;
      const t = call === 1 ? t1 : t2;
      return { getTracks: () => [t], getAudioTracks: () => [t] };
    });

    useRoomStore.getState().setVoiceState({ muted: false });
    await joinVoiceRoom({ roomCode: 'ABCD6', playerId: 'u_a' });
    const joinsBefore = emitted.filter((e) => e.event === EVENTS.VOICE_JOIN).length;
    expect(joinsBefore).toBe(1);

    const { eventBus } = await import('@/utils/eventBus.js');
    eventBus.emit('socket:room_joined', { code: 'ABCD6' });
    const joinsAfter = emitted.filter((e) => e.event === EVENTS.VOICE_JOIN).length;
    expect(joinsAfter).toBe(2);

    // mic track drops (e.g. Bluetooth swap) -> recovers silently with t2 without error modal
    t1.readyState = 'ended';
    t1.onended?.();
    await new Promise((r) => setTimeout(r, 15));
    expect(useRoomStore.getState().voice.muted).toBe(false);
    expect(useRoomStore.getState().voice.micError).toBeNull();
  });

  it('tracks normalized voice levels and clears suppressed speakers immediately', async () => {
    const { getVoiceLevel, setVoiceLevelForTest, clearPeerSpeaking } =
      await import('../client/src/net/voice/audioVad.js');
    useRoomStore.setState({
      myId: 'u_a',
      voice: {
        ...useRoomStore.getState().voice,
        muted: false,
        speakerMuted: false,
        mutedPeers: {},
        hostMutedIds: {}
      }
    });

    setVoiceLevelForTest('u_a', 0.65);
    setVoiceLevelForTest('u_b', 1.4);
    expect(getVoiceLevel('u_a')).toBeCloseTo(0.65, 3);
    expect(getVoiceLevel('u_b')).toBe(1);

    useRoomStore.getState().setVoiceState({ muted: true });
    expect(getVoiceLevel('u_a')).toBe(0);
    expect(getVoiceLevel('u_b')).toBe(1);

    useRoomStore.getState().setVoiceState({ muted: false, mutedPeers: { u_b: true } });
    expect(getVoiceLevel('u_b')).toBe(0);

    useRoomStore.getState().setVoiceState({ mutedPeers: {}, speakerMuted: true });
    expect(getVoiceLevel('u_b')).toBe(0);

    useRoomStore.getState().setVoiceState({ speakerMuted: false });
    clearPeerSpeaking('u_a');
    clearPeerSpeaking('u_b');
    expect(getVoiceLevel('u_a')).toBe(0);
    expect(getVoiceLevel('u_b')).toBe(0);
  });

  it('emits VOICE_JOIN immediately without waiting for fetchIceServers()', async () => {
    const { fetchIceServers } = await import('@/net/api.js');
    let resolveIce;
    fetchIceServers.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveIce = resolve;
        })
    );

    const joinPromise = joinVoiceRoom({ roomCode: 'FAST1', playerId: 'u_a' });
    expect(emitted.some((e) => e.event === EVENTS.VOICE_JOIN)).toBe(true);
    expect(useRoomStore.getState().voice.connected).toBe(true);

    resolveIce([{ urls: 'stun:stun.l.google.com:19302' }]);
    await joinPromise;
  });

  it('escalates connected rxStalled peers from ICE restart to TURN relayOnly rebuild', async () => {
    vi.useFakeTimers();
    try {
      const { createPeerHealthMonitor } = await import('../client/src/net/voice/peerHealth.js');
      const restartPeerIce = vi.fn();
      const rebuildPeer = vi.fn();
      const onEmitReset = vi.fn();
      const onEnsureAudioPlaying = vi.fn();
      const pc = {
        iceConnectionState: 'connected',
        connectionState: 'connected',
        getTransceivers: () => [],
        getStats: vi.fn(async () => new Map([['in', { type: 'inbound-rtp', kind: 'audio', bytesReceived: 0 }]]))
      };
      const entry = { pc, hasRemoteTrack: true, recoveryAttempts: 0, lastRecoveryAt: 0 };
      const mesh = {
        peers: new Map([['u_b', entry]]),
        hasTurnConfigured: () => true,
        restartPeerIce,
        rebuildPeer
      };

      const monitor = createPeerHealthMonitor({
        mesh,
        getLocalAudioTrack: () => null,
        getLocalStream: () => null,
        isHostMutedSelf: () => false,
        shouldExpectAudioFromPeer: () => true,
        onEmitHeartbeat: () => {},
        onEmitReset,
        onEnsureAudioPlaying,
        onStatesChange: () => {}
      });

      const flush = async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      };

      // tick 1 & 2 -> sample zero bytesReceived, trigger ICE restart on stall
      monitor.runCheck();
      await flush();
      monitor.runCheck();
      await flush();
      monitor.runCheck();
      expect(onEnsureAudioPlaying).toHaveBeenCalled();
      expect(restartPeerIce).toHaveBeenCalledWith('u_b');

      // tick 3 past 8s cooldown -> persistent stall escalates to TURN relayOnly rebuild + VOICE_RESET
      vi.advanceTimersByTime(8500);
      await flush();
      monitor.runCheck();
      await flush();
      monitor.runCheck();
      expect(rebuildPeer).toHaveBeenCalledWith('u_b', { force: true, relayOnly: true });
      expect(onEmitReset).toHaveBeenCalledWith('u_b', { relayOnly: true });

      monitor.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves relay policy on background TURN refresh and avoids answerer glare on upgrade', async () => {
    const { fetchIceServers } = await import('@/net/api.js');
    let resolveIce;
    fetchIceServers.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveIce = resolve;
        })
    );

    const joinPromise = joinVoiceRoom({ roomCode: 'ICE01', playerId: 'u_z' });
    await mockSocket.trigger(EVENTS.VOICE_PEERS, {
      peers: ['u_a', 'u_z'],
      epochs: { u_a: 1, u_z: 1 }
    });
    const ansPc = pcControl.instances.at(-1);
    const ansConfigs = [];
    ansPc.setConfiguration = vi.fn((cfg) => ansConfigs.push(cfg));
    ansPc.restartIce = vi.fn();
    ansPc.signalingState = 'stable';
    ansPc.createOffer = vi.fn(async () => ({ type: 'offer', sdp: 'v=0' }));

    resolveIce([
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'turns:relay.example.com:443?transport=tcp', username: 'u', credential: 'c' }
    ]);
    await joinPromise;
    await new Promise((r) => setTimeout(r, 10));

    expect(ansConfigs.at(-1)?.iceServers?.some((s) => String(s.urls).startsWith('turns:'))).toBe(
      true
    );
    expect(ansPc.createOffer).not.toHaveBeenCalled();
    expect(ansPc.restartIce).not.toHaveBeenCalled();

    await leaveVoiceRoom({ immediate: true });

    vi.useFakeTimers();
    try {
      fetchIceServers.mockResolvedValueOnce([
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'turns:relay.example.com:443?transport=tcp', username: 'u', credential: 'c' }
      ]);
      await joinVoiceRoom({ roomCode: 'ICE02', playerId: 'u_a' });
      await vi.advanceTimersByTimeAsync(0);
      await mockSocket.trigger(EVENTS.VOICE_PEERS, {
        peers: ['u_a', 'u_b'],
        epochs: { u_a: 1, u_b: 1 }
      });
      expect(reconnectPeer('u_b')).toBe(true);
      const relayPc = pcControl.instances.at(-1);
      relayPc.iceConnectionState = 'connected';
      relayPc.connectionState = 'connected';
      const relayConfigs = [];
      relayPc.setConfiguration = vi.fn((cfg) => relayConfigs.push(cfg));
      relayPc.restartIce = vi.fn();

      fetchIceServers.mockResolvedValueOnce([
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'turns:relay2.example.com:443?transport=tcp', username: 'u2', credential: 'c2' }
      ]);
      await vi.advanceTimersByTimeAsync(8 * 60_000);

      expect(relayConfigs.at(-1)?.iceTransportPolicy).toBe('relay');
      expect(
        relayConfigs.at(-1)?.iceServers?.some((s) => String(s.urls).includes('relay2.example.com'))
      ).toBe(true);
      expect(relayPc.restartIce).not.toHaveBeenCalled();
    } finally {
      await leaveVoiceRoom({ immediate: true });
      vi.useRealTimers();
    }
  });

  it('holds rebuilt offer and ICE candidates until VOICE_RESET ack stamps pairGen and toggles relayOnly', async () => {
    const { fetchIceServers } = await import('@/net/api.js');
    fetchIceServers.mockResolvedValueOnce([
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'turns:relay.example.com:443?transport=tcp', username: 'u', credential: 'c' }
    ]);

    await joinVoiceRoom({ roomCode: 'RST01', playerId: 'u_a' });
    await Promise.resolve();
    await Promise.resolve();

    await mockSocket.trigger(EVENTS.VOICE_PEERS, {
      peers: ['u_a', 'u_b'],
      epochs: { u_a: 1, u_b: 1 }
    });
    await mockSocket.trigger(EVENTS.VOICE_RESET, {
      senderId: 'u_b',
      reason: 'audit',
      pairGen: 3,
      relayOnly: false
    });

    emitted.length = 0;
    let resetAck = null;
    emitAckHooks.onEmit = (event, payload, ack) => {
      if (event === EVENTS.VOICE_RESET) resetAck = ack;
    };

    expect(reconnectPeer('u_b')).toBe(true);
    const relayPc = pcControl.instances.at(-1);
    expect(relayPc.config?.iceTransportPolicy).toBe('relay');
    relayPc.onicecandidate?.({ candidate: { candidate: 'cand:rebuilt', sdpMid: '0' } });
    await new Promise((r) => setTimeout(r, 10));

    // nothing leaks with stale pairGen while waiting for reset ack
    expect(emitted.filter((e) => e.event === EVENTS.VOICE_SIGNAL)).toHaveLength(0);
    expect(typeof resetAck).toBe('function');

    resetAck({ ok: true, pairGen: 4 });
    const flushed = emitted.filter((e) => e.event === EVENTS.VOICE_SIGNAL);
    expect(flushed.some((e) => e.payload?.description?.type === 'offer')).toBe(true);
    expect(flushed.some((e) => e.payload?.candidate?.candidate === 'cand:rebuilt')).toBe(true);
    expect(flushed.every((e) => e.payload?.pairGen === 4)).toBe(true);

    // second reconnect from relayOnly flips back to direct/STUN
    emitted.length = 0;
    resetAck = null;
    expect(reconnectPeer('u_b')).toBe(true);
    const directPc = pcControl.instances.at(-1);
    expect(directPc.config?.iceTransportPolicy).toBeUndefined();
    const secondReset = emitted.find((e) => e.event === EVENTS.VOICE_RESET);
    expect(secondReset?.payload?.relayOnly).toBeUndefined();
    resetAck?.({ ok: true, pairGen: 5 });
  });

  it('clears peerStats and rxRecoveryAt on entry swap and guards counter resets', async () => {
    vi.useFakeTimers();
    try {
      const { createPeerHealthMonitor } = await import('../client/src/net/voice/peerHealth.js');
      const restartPeerIce = vi.fn();
      const rebuildPeer = vi.fn();
      const statsEvents = [];
      const flush = async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      };

      const oldEntry = {
        recoveryAttempts: 0,
        lastRecoveryAt: 0,
        pc: {
          iceConnectionState: 'connected',
          connectionState: 'connected',
          getTransceivers: () => [],
          getStats: vi.fn(
            async () =>
              new Map([
                ['in', { type: 'inbound-rtp', kind: 'audio', bytesReceived: 5000 }],
                ['out', { type: 'outbound-rtp', kind: 'audio', bytesSent: 4000 }]
              ])
          )
        }
      };

      let newRx = 50;
      let newTx = 40;
      const newEntry = {
        recoveryAttempts: 0,
        lastRecoveryAt: 0,
        pc: {
          iceConnectionState: 'connected',
          connectionState: 'connected',
          getTransceivers: () => [],
          getStats: vi.fn(
            async () =>
              new Map([
                ['in', { type: 'inbound-rtp', kind: 'audio', bytesReceived: newRx }],
                ['out', { type: 'outbound-rtp', kind: 'audio', bytesSent: newTx }]
              ])
          )
        }
      };

      const mesh = {
        peers: new Map([['u_b', oldEntry]]),
        hasTurnConfigured: () => true,
        attachLocalTrackToPeers: vi.fn(),
        restartPeerIce,
        rebuildPeer
      };

      const monitor = createPeerHealthMonitor({
        mesh,
        getLocalAudioTrack: () => ({ kind: 'audio' }),
        getLocalStream: () => ({}),
        isHostMutedSelf: () => false,
        isMutedSelf: () => false,
        shouldExpectAudioFromPeer: () => true,
        onEmitHeartbeat: () => {},
        onEmitReset: () => {},
        onEnsureAudioPlaying: () => {},
        onStatesChange: () => {},
        onStatsUpdate: (peerId, parsed) => statsEvents.push({ peerId, ...parsed })
      });

      // stall old PC (5000 active -> 0 delta x2) so rxRecoveryAt gets populated
      monitor.runCheck();
      await flush();
      monitor.runCheck();
      await flush();
      monitor.runCheck();
      await flush();
      monitor.runCheck();
      await flush();
      expect(restartPeerIce).toHaveBeenCalledTimes(1);

      // swap to rebuilt PC with much lower counters -> clean baseline, no false txActive:false
      restartPeerIce.mockClear();
      statsEvents.length = 0;
      mesh.peers.set('u_b', newEntry);
      monitor.runCheck();
      await flush();
      expect(statsEvents.at(-1)).toMatchObject({
        peerId: 'u_b',
        rxActive: true,
        txActive: true,
        rxStalled: false,
        zeroRxTicks: 0
      });
      expect(restartPeerIce).not.toHaveBeenCalled();
      expect(rebuildPeer).not.toHaveBeenCalled();

      // counter reset on same entry resets zeroRxTicks instead of stalling from stale count
      newRx = 0;
      newTx = 0;
      monitor.runCheck();
      await flush();
      expect(statsEvents.at(-1)).toMatchObject({
        peerId: 'u_b',
        rxActive: false,
        zeroRxTicks: 1,
        rxStalled: false
      });

      // second zero-rx tick triggers immediately because old rxRecoveryAt was cleared on swap
      monitor.runCheck();
      await flush();
      monitor.runCheck();
      expect(restartPeerIce).toHaveBeenCalledTimes(1);

      monitor.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips rxStalled recovery when peer hub state is missing or no_input', async () => {
    const flush = async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    };

    await joinVoiceRoom({ roomCode: 'HUB01', playerId: 'u_a' });
    await mockSocket.trigger(EVENTS.VOICE_PEERS, {
      peers: ['u_a', 'u_b'],
      epochs: { u_a: 1, u_b: 1 }
    });
    const pc = pcControl.instances[0];
    pc.iceConnectionState = 'connected';
    pc.connectionState = 'connected';
    pc.getStats = vi.fn(
      async () => new Map([['in', { type: 'inbound-rtp', kind: 'audio', bytesReceived: 0 }]])
    );
    pc.restartIce = vi.fn();
    await flush();
    emitted.length = 0;

    const runThree = async () => {
      for (let i = 0; i < 3; i += 1) {
        runVoiceHealthCheckNow();
        await flush();
      }
    };

    await runThree();
    expect(pc.restartIce).not.toHaveBeenCalled();

    useRoomStore.getState().setVoiceState({
      hubStates: { u_b: { micState: 'no_input', muted: false } }
    });
    await runThree();
    expect(pc.restartIce).not.toHaveBeenCalled();
    expect(emitted.some((e) => e.event === EVENTS.VOICE_RESET)).toBe(false);

    useRoomStore.getState().setVoiceState({
      hubStates: { u_b: { micState: 'active', muted: false } }
    });
    await runThree();
    expect(emitted.some((e) => e.event === EVENTS.VOICE_RESET && e.payload?.targetId === 'u_b')).toBe(
      true
    );
    expect(pc.closed).toBe(true);
  });

  it('switches cleanly into P2P mode and emits VOICE_JOIN when server emits VOICE_MODE p2p', async () => {
    emitAckHooks.onEmit = (event, _payload, ack) => {
      if (event === EVENTS.VOICE_TOKEN) {
        ack?.({ ok: true, mode: 'livekit', url: 'wss://lk.example.com', token: 'fake-token' });
      }
    };

    await joinVoiceRoom({ roomCode: 'MODE1', playerId: 'u_a' });
    expect(useRoomStore.getState().voice.voiceMode).toBe('livekit');
    expect(mockLivekitRoom.connect).toHaveBeenCalledWith({
      url: 'wss://lk.example.com',
      token: 'fake-token',
      initialMuted: true
    });
    expect(emitted.some((e) => e.event === EVENTS.VOICE_JOIN)).toBe(false);

    emitAckHooks.onEmit = null;
    await mockSocket.trigger(EVENTS.VOICE_MODE, { mode: 'p2p', reason: 'token_error' });
    await new Promise((r) => setTimeout(r, 10));

    expect(mockLivekitRoom.disconnect).toHaveBeenCalled();
    expect(useRoomStore.getState().voice.voiceMode).toBe('p2p');
    expect(emitted.some((e) => e.event === EVENTS.VOICE_JOIN)).toBe(true);
  });
});
