import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLivekitBridge } from '../client/src/net/voice/livekitBridge.js';

const FakeRoomEvent = {
  TrackSubscribed: 'trackSubscribed',
  TrackUnsubscribed: 'trackUnsubscribed',
  ParticipantConnected: 'participantConnected',
  ParticipantDisconnected: 'participantDisconnected',
  TrackMuted: 'trackMuted',
  TrackUnmuted: 'trackUnmuted',
  ConnectionStateChanged: 'connectionStateChanged',
  Disconnected: 'disconnected',
  MediaDevicesError: 'mediaDevicesError'
};

function createFakeRoomFactory({ connectImpl = async () => {}, setMicImpl = async () => {} } = {}) {
  const instances = [];

  class FakeRoom {
    constructor(options) {
      this.options = options;
      this.state = 'disconnected';
      this.handlers = new Map();
      this.remoteParticipants = new Map();
      this.disconnected = false;
      this.localParticipant = {
        audioTrackPublications: new Map(),
        setMicrophoneEnabled: vi.fn(setMicImpl)
      };
      instances.push(this);
    }
    on(event, fn) {
      if (!this.handlers.has(event)) this.handlers.set(event, new Set());
      this.handlers.get(event).add(fn);
    }
    emit(event, ...args) {
      for (const fn of this.handlers.get(event) || []) {
        fn(...args);
      }
    }
    removeAllListeners() {
      this.handlers.clear();
    }
    async connect(url, token) {
      this.url = url;
      this.token = token;
      this.state = 'connecting';
      await connectImpl(this, url, token);
      this.state = 'connected';
    }
    async disconnect() {
      this.disconnected = true;
      this.state = 'disconnected';
    }
  }

  return { FakeRoom, instances };
}

function createFakeAudioEl() {
  return {
    autoplay: false,
    playsInline: false,
    volume: 1,
    muted: false,
    paused: false,
    srcObject: null,
    style: {},
    setAttribute: vi.fn(),
    remove: vi.fn(),
    play: vi.fn(async () => {})
  };
}

describe('livekitBridge', () => {
  let createdEls;

  beforeEach(() => {
    createdEls = [];
    vi.stubGlobal('document', {
      body: { appendChild: vi.fn() },
      createElement: vi.fn(() => {
        const el = createFakeAudioEl();
        createdEls.push(el);
        return el;
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      hidden: false
    });
    vi.stubGlobal(
      'MediaStream',
      class FakeMediaStream {
        constructor(tracks = []) {
          this.tracks = tracks;
        }
        getAudioTracks() {
          return this.tracks;
        }
        getTracks() {
          return this.tracks;
        }
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('connects, plays remote audio, applies suppression, and updates participant state', async () => {
    const factory = createFakeRoomFactory();
    const stateChanges = [];
    const onFallback = vi.fn();
    let suppressedPeer = false;

    const bridge = createLivekitBridge({
      RoomClass: factory.FakeRoom,
      RoomEventMap: FakeRoomEvent,
      getSessionIds: () => ({ activeRoomCode: 'LK001', myPlayerId: 'u_a' }),
      isPeerSuppressed: () => suppressedPeer,
      isSelfHostMuted: () => false,
      isEffectiveMicMuted: () => false,
      onStateChange: (patch) => stateChanges.push(patch),
      onFallback
    });

    const ok = await bridge.connect({ url: 'wss://lk.example.com', token: 'tok', initialMuted: false });
    expect(ok).toBe(true);
    expect(bridge.isActive()).toBe(true);
    expect(onFallback).not.toHaveBeenCalled();

    const room = factory.instances[0];
    expect(room.options).toEqual({
      adaptiveStream: false,
      dynacast: false,
      stopLocalTrackOnUnpublish: true
    });
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);

    const peerPub = { kind: 'audio', isMuted: false, track: { kind: 'audio' } };
    const peer = {
      identity: 'u_b',
      audioTrackPublications: new Map([['pub1', peerPub]])
    };
    room.remoteParticipants.set('u_b', peer);
    room.emit(FakeRoomEvent.ParticipantConnected, peer);
    expect(stateChanges.at(-1)?.peerStates?.u_b).toBe('connected');
    expect(stateChanges.at(-1)?.hubStates?.u_b?.micState).toBe('active');

    suppressedPeer = true;
    const remoteTrack = {
      kind: 'audio',
      mediaStreamTrack: { kind: 'audio', id: 'trk1' }
    };
    room.emit(FakeRoomEvent.TrackSubscribed, remoteTrack, peerPub, peer);
    expect(createdEls).toHaveLength(1);
    expect(createdEls[0].muted).toBe(true);
    expect(createdEls[0].play).toHaveBeenCalled();
    expect(bridge.getPeersMap().has('u_b')).toBe(true);

    suppressedPeer = false;
    bridge.syncSuppression();
    expect(createdEls[0].muted).toBe(false);

    peerPub.isMuted = true;
    room.emit(FakeRoomEvent.TrackMuted, peerPub, peer);
    expect(stateChanges.at(-1)?.hubStates?.u_b?.micState).toBe('muted');

    room.emit(FakeRoomEvent.TrackUnsubscribed, remoteTrack, peerPub, peer);
    expect(bridge.getPeersMap().has('u_b')).toBe(false);
    expect(createdEls[0].remove).toHaveBeenCalled();

    room.remoteParticipants.delete('u_b');
    room.emit(FakeRoomEvent.ParticipantDisconnected, peer);
    expect(stateChanges.at(-1)?.peerStates?.u_b).toBeUndefined();

    bridge.disconnect();
  });

  it('triggers onFallback once on connect timeout or error', async () => {
    vi.useFakeTimers();
    const timeoutFactory = createFakeRoomFactory({
      connectImpl: () => new Promise(() => {})
    });
    const onTimeoutFallback = vi.fn();
    const timeoutBridge = createLivekitBridge({
      RoomClass: timeoutFactory.FakeRoom,
      RoomEventMap: FakeRoomEvent,
      getSessionIds: () => ({ activeRoomCode: 'LK002', myPlayerId: 'u_a' }),
      isPeerSuppressed: () => false,
      isSelfHostMuted: () => false,
      isEffectiveMicMuted: () => false,
      onStateChange: () => {},
      onFallback: onTimeoutFallback
    });

    const p = timeoutBridge.connect({ url: 'wss://lk.example.com', token: 'tok' });
    await vi.advanceTimersByTimeAsync(8000);
    expect(await p).toBe(false);
    expect(onTimeoutFallback).toHaveBeenCalledTimes(1);
    expect(onTimeoutFallback).toHaveBeenCalledWith('timeout');
    expect(timeoutFactory.instances[0].disconnected).toBe(true);

    const errFactory = createFakeRoomFactory({
      connectImpl: async () => {
        throw new Error('boom');
      }
    });
    const onErrFallback = vi.fn();
    const errBridge = createLivekitBridge({
      RoomClass: errFactory.FakeRoom,
      RoomEventMap: FakeRoomEvent,
      getSessionIds: () => ({ activeRoomCode: 'LK003', myPlayerId: 'u_a' }),
      isPeerSuppressed: () => false,
      isSelfHostMuted: () => false,
      isEffectiveMicMuted: () => false,
      onStateChange: () => {},
      onFallback: onErrFallback
    });

    expect(await errBridge.connect({ url: 'wss://lk.example.com', token: 'tok' })).toBe(false);
    expect(onErrFallback).toHaveBeenCalledTimes(1);
    expect(onErrFallback).toHaveBeenCalledWith('connect_error');
  });

  it('keeps receive-only session on MediaDevicesError or mic denial without falling back', async () => {
    const factory = createFakeRoomFactory({
      setMicImpl: async () => {
        throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
      }
    });
    const stateChanges = [];
    const onFallback = vi.fn();

    const bridge = createLivekitBridge({
      RoomClass: factory.FakeRoom,
      RoomEventMap: FakeRoomEvent,
      getSessionIds: () => ({ activeRoomCode: 'LK004', myPlayerId: 'u_a' }),
      isPeerSuppressed: () => false,
      isSelfHostMuted: () => false,
      isEffectiveMicMuted: () => false,
      onStateChange: (patch) => stateChanges.push(patch),
      onFallback
    });

    expect(await bridge.connect({ url: 'wss://lk.example.com', token: 'tok' })).toBe(true);
    expect(stateChanges.at(-1)).toMatchObject({ muted: true, micError: 'denied' });
    expect(onFallback).not.toHaveBeenCalled();

    factory.instances[0].emit(
      FakeRoomEvent.MediaDevicesError,
      Object.assign(new Error('No device'), { name: 'NotFoundError' })
    );
    expect(stateChanges.at(-1)).toMatchObject({ muted: true, micError: 'not_found' });
    expect(onFallback).not.toHaveBeenCalled();
    expect(bridge.isActive()).toBe(true);

    bridge.disconnect();
  });

  it('does not fall back on intentional disconnect and falls back on unexpected Disconnected', async () => {
    const factory = createFakeRoomFactory();
    const onFallback = vi.fn();
    const bridge = createLivekitBridge({
      RoomClass: factory.FakeRoom,
      RoomEventMap: FakeRoomEvent,
      getSessionIds: () => ({ activeRoomCode: 'LK005', myPlayerId: 'u_a' }),
      isPeerSuppressed: () => false,
      isSelfHostMuted: () => false,
      isEffectiveMicMuted: () => false,
      onStateChange: () => {},
      onFallback
    });

    await bridge.connect({ url: 'wss://lk.example.com', token: 'tok', initialMuted: true });
    const room1 = factory.instances[0];
    bridge.disconnect();
    room1.emit(FakeRoomEvent.Disconnected);
    expect(onFallback).not.toHaveBeenCalled();

    await bridge.connect({ url: 'wss://lk.example.com', token: 'tok', initialMuted: true });
    const room2 = factory.instances[1];
    room2.emit(FakeRoomEvent.ConnectionStateChanged, 'reconnecting');
    expect(onFallback).not.toHaveBeenCalled();
    room2.emit(FakeRoomEvent.Disconnected);
    expect(onFallback).toHaveBeenCalledTimes(1);
    expect(onFallback).toHaveBeenCalledWith('disconnected');
  });

  it('disables local mic when host mute activates', async () => {
    let hostMuted = false;
    const factory = createFakeRoomFactory();
    const bridge = createLivekitBridge({
      RoomClass: factory.FakeRoom,
      RoomEventMap: FakeRoomEvent,
      getSessionIds: () => ({ activeRoomCode: 'LK006', myPlayerId: 'u_a' }),
      isPeerSuppressed: () => false,
      isSelfHostMuted: () => hostMuted,
      isEffectiveMicMuted: () => hostMuted,
      onStateChange: () => {},
      onFallback: () => {}
    });

    await bridge.connect({ url: 'wss://lk.example.com', token: 'tok', initialMuted: false });
    const room = factory.instances[0];
    room.localParticipant.setMicrophoneEnabled.mockClear();

    hostMuted = true;
    bridge.syncHostMuted();
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(false);
    expect(await bridge.setMuted(false)).toEqual({ ok: false, error: 'host_muted' });

    bridge.disconnect();
  });
});
