import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPeerHealthMonitor } from '../client/src/net/voice/peerHealth.js';
import { createPeerMesh } from '../client/src/net/voice/peerMesh.js';

function createNetworkSimulator({ playerIds, withMicIds = new Set(), dropRule = null }) {
  const nodes = new Map();
  let nextStreamId = 1;

  class MockMediaStream {
    constructor(tracks = []) {
      this.id = `stream_${nextStreamId++}`;
      this._tracks = tracks;
    }
    getTracks() {
      return this._tracks;
    }
    getAudioTracks() {
      return this._tracks.filter((t) => t.kind === 'audio');
    }
  }

  class MockAudioElement {
    constructor() {
      this.autoplay = false;
      this.playsInline = false;
      this.volume = 1;
      this.muted = false;
      this.paused = false;
      this.srcObject = null;
      this.style = {};
    }
    setAttribute() {}
    remove() {}
    async play() {
      this.paused = false;
    }
  }

  vi.stubGlobal('MediaStream', MockMediaStream);
  vi.stubGlobal('document', {
    body: { appendChild: vi.fn() },
    createElement: () => new MockAudioElement(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    hidden: false
  });

  class SimPeerConnection {
    constructor(ownerId, peerId) {
      this.ownerId = ownerId;
      this.peerId = peerId;
      this.signalingState = 'stable';
      this.iceConnectionState = 'new';
      this.connectionState = 'new';
      this.localDescription = null;
      this.remoteDescription = null;
      this.transceivers = [];
      this.closed = false;
      this._iceGen = 1;
    }

    _ensureTransceiver(direction = 'sendrecv', track = null) {
      if (this.transceivers.length === 0) {
        const sender = {
          track,
          replaceTrack: async (next) => {
            sender.track = next;
          },
          setStreams: () => {},
          getParameters: () => ({ encodings: [{}] }),
          setParameters: async () => {}
        };
        const receiver = {
          track: { kind: 'audio', id: `rx_${this.ownerId}_${this.peerId}` }
        };
        this.transceivers.push({
          direction,
          currentDirection: direction,
          sender,
          receiver
        });
      } else {
        this.transceivers[0].direction = direction;
        if (track) this.transceivers[0].sender.track = track;
      }
      return this.transceivers[0];
    }

    addTrack(track) {
      const t = this._ensureTransceiver('sendrecv', track);
      queueMicrotask(() => this.onnegotiationneeded?.());
      return t.sender;
    }

    addTransceiver(kind, opts) {
      const t = this._ensureTransceiver(opts?.direction || 'recvonly', null);
      queueMicrotask(() => this.onnegotiationneeded?.());
      return t;
    }

    getTransceivers() {
      return this.transceivers;
    }

    async createOffer(opts = {}) {
      if (opts.iceRestart) this._iceGen += 1;
      if (this.transceivers.length === 0) this._ensureTransceiver('recvonly', null);
      const t = this.transceivers[0];
      return {
        type: 'offer',
        sdp: `v=0\r\nm=audio 9\r\na=rtpmap:111 opus/48000/2\r\na=dir:${t.direction}\r\na=ice:${this._iceGen}`
      };
    }

    async createAnswer() {
      const t = this._ensureTransceiver(
        this.transceivers[0]?.direction || 'recvonly',
        this.transceivers[0]?.sender.track || null
      );
      return {
        type: 'answer',
        sdp: `v=0\r\nm=audio 9\r\na=rtpmap:111 opus/48000/2\r\na=dir:${t.direction}\r\na=ice:${this._iceGen}`
      };
    }

    async setLocalDescription(desc) {
      if (desc?.type === 'rollback') {
        this.signalingState = 'stable';
        this.localDescription = null;
        this.onsignalingstatechange?.();
        return;
      }
      this.localDescription = desc;
      this.signalingState = desc.type === 'offer' ? 'have-local-offer' : 'stable';
      this.onsignalingstatechange?.();
      queueMicrotask(() => {
        if (!this.closed) {
          this.onicecandidate?.({
            candidate: { candidate: `cand:${this.ownerId}:${this._iceGen}` }
          });
        }
      });
    }

    async setRemoteDescription(desc) {
      this.remoteDescription = desc;
      const remoteDirMatch = desc.sdp?.match(/a=dir:(\w+)/);
      const remoteDir = remoteDirMatch?.[1] || 'sendrecv';
      const localHasTrack = Boolean(this.transceivers[0]?.sender.track);
      const t = this._ensureTransceiver(
        localHasTrack ? 'sendrecv' : 'recvonly',
        this.transceivers[0]?.sender.track || null
      );

      const remoteSends = remoteDir === 'sendrecv' || remoteDir === 'sendonly';
      const localSends =
        Boolean(t.sender.track) && (t.direction === 'sendrecv' || t.direction === 'sendonly');
      if (localSends && remoteSends) t.currentDirection = 'sendrecv';
      else if (localSends) t.currentDirection = 'sendonly';
      else if (remoteSends) t.currentDirection = 'recvonly';
      else t.currentDirection = 'inactive';

      this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
      this.onsignalingstatechange?.();

      if (
        !this._deliveredTrack &&
        (remoteSends || desc.type === 'answer' || desc.type === 'offer')
      ) {
        this._deliveredTrack = true;
        const remoteStream = new MockMediaStream([t.receiver.track]);
        queueMicrotask(() => {
          if (!this.closed) {
            this.ontrack?.({ track: t.receiver.track, streams: [remoteStream] });
          }
        });
      }
    }

    async addIceCandidate() {
      if (!this.remoteDescription) throw new Error('missing remoteDescription');
      this.iceConnectionState = 'connected';
      this.connectionState = 'connected';
      this.oniceconnectionstatechange?.();
      this.onconnectionstatechange?.();
    }

    restartIce() {
      this._iceGen += 1;
      queueMicrotask(() => this.onnegotiationneeded?.());
    }

    close() {
      this.closed = true;
      this.iceConnectionState = 'closed';
      this.connectionState = 'closed';
    }
  }

  let activeOwner = null;
  vi.stubGlobal(
    'RTCPeerConnection',
    class {
      constructor() {
        return new SimPeerConnection(activeOwner, '?');
      }
    }
  );

  for (const id of playerIds) {
    const track = withMicIds.has(id)
      ? { kind: 'audio', readyState: 'live', enabled: true, stop: vi.fn() }
      : null;
    const stream = track ? new MockMediaStream([track]) : null;
    let currentTrack = track;
    let currentStream = stream;

    let meshRef;
    let healthRef;

    const emitSignal = (targetId, payload) => {
      if (dropRule && dropRule({ from: id, to: targetId, payload })) return;
      const target = nodes.get(targetId);
      if (!target) return;
      queueMicrotask(() => {
        activeOwner = targetId;
        void target.mesh.handleSignal({ senderId: id, ...payload });
      });
    };

    // patch micStream getters dynamically per node invocation via wrapper
    meshRef = createPeerMesh({
      emitSignal,
      getIceConfig: () => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }),
      getSessionIds: () => ({ activeRoomCode: 'ROOM10', myPlayerId: id }),
      isPeerHostMuted: () => false
    });

    const originalSync = meshRef.syncPeers;
    meshRef.syncPeers = (peers, epochs) => {
      activeOwner = id;
      return originalSync(peers, epochs);
    };
    const originalHandle = meshRef.handleSignal;
    meshRef.handleSignal = (msg) => {
      activeOwner = id;
      return originalHandle(msg);
    };
    const originalRebuild = meshRef.rebuildPeer;
    meshRef.rebuildPeer = (peerId) => {
      activeOwner = id;
      return originalRebuild(peerId);
    };
    const originalRestart = meshRef.restartPeerIce;
    meshRef.restartPeerIce = (peerId) => {
      activeOwner = id;
      return originalRestart(peerId);
    };

    const heartbeats = [];
    const resets = [];
    healthRef = createPeerHealthMonitor({
      mesh: meshRef,
      getLocalAudioTrack: () => currentTrack,
      getLocalStream: () => currentStream,
      isHostMutedSelf: () => false,
      onEmitHeartbeat: (hb) => heartbeats.push(hb),
      onEmitReset: (targetId) => {
        resets.push(targetId);
        const target = nodes.get(targetId);
        if (target) target.mesh.rebuildPeer(id);
      },
      onEnsureAudioPlaying: () => {},
      onStatesChange: () => {}
    });

    nodes.set(id, {
      id,
      mesh: meshRef,
      health: healthRef,
      heartbeats,
      resets,
      grantMic: async () => {
        currentTrack = { kind: 'audio', readyState: 'live', enabled: true, stop: vi.fn() };
        currentStream = new MockMediaStream([currentTrack]);
        activeOwner = id;
        await meshRef.attachLocalTrackToPeers(currentTrack, currentStream);
      }
    });
  }

  return { nodes };
}

describe('10-player WebRTC full mesh & fault tolerance', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('converges all 45 pairs (90 endpoints) in a 10-player mesh with mixed late mics', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `p_${String(i + 1).padStart(2, '0')}`);
    // 5 start with mic, 5 start listen-only
    const { nodes } = createNetworkSimulator({
      playerIds: ids,
      withMicIds: new Set(ids.slice(0, 5))
    });

    const epochs = Object.fromEntries(ids.map((id) => [id, 1]));
    for (const node of nodes.values()) {
      node.mesh.syncPeers(ids, epochs);
    }

    // wait for staggered 25ms offers + SDP/ICE microtasks
    await new Promise((r) => setTimeout(r, 320));

    // first 5 nodes finish non-blocking mic attach right after join
    await Promise.all(ids.slice(0, 5).map((id) => nodes.get(id).grantMic()));
    await new Promise((r) => setTimeout(r, 80));

    for (const id of ids) {
      const node = nodes.get(id);
      expect(node.mesh.peers.size).toBe(9);
      for (const peerId of ids) {
        if (peerId === id) continue;
        const entry = node.mesh.peers.get(peerId);
        expect(entry.pc.iceConnectionState).toBe('connected');
        expect(entry.pc.connectionState).toBe('connected');
        expect(entry.hasRemoteTrack).toBe(true);
      }
    }

    // late mics arrive for the other 5 players -> all 90 endpoints converge sendrecv
    await Promise.all(ids.slice(5).map((id) => nodes.get(id).grantMic()));
    await new Promise((r) => setTimeout(r, 120));

    for (const id of ids) {
      const node = nodes.get(id);
      node.health.runCheck();
      const lastHb = node.heartbeats.at(-1);
      expect(lastHb.connectedPeerIds).toHaveLength(9);
      for (const entry of node.mesh.peers.values()) {
        expect(entry.pc.transceivers[0]?.currentDirection).toBe('sendrecv');
      }
    }

    for (const node of nodes.values()) {
      node.health.stop();
      node.mesh.closeAll();
    }
  });

  it('recovers a dropped initial offer, an epoch bump on reconnect, and repeated ICE failures via 4s monitor', async () => {
    let dropInitialOffer = true;
    const ids = ['p_1', 'p_2', 'p_3', 'p_4', 'p_5', 'p_6'];
    const { nodes } = createNetworkSimulator({
      playerIds: ids,
      withMicIds: new Set(ids),
      dropRule: ({ from, to, payload }) => {
        if (
          dropInitialOffer &&
          from === 'p_1' &&
          to === 'p_4' &&
          payload?.description?.type === 'offer'
        ) {
          dropInitialOffer = false;
          return true;
        }
        return false;
      }
    });

    const epochs = Object.fromEntries(ids.map((id) => [id, 1]));
    for (const node of nodes.values()) {
      node.mesh.syncPeers(ids, epochs);
    }

    // wait past OFFER_FALLBACK_MS (1500ms) + glare resend (250ms) -> p_4 & p_1 connect
    await new Promise((r) => setTimeout(r, 2000));

    expect(nodes.get('p_4').mesh.peers.get('p_1').pc.iceConnectionState).toBe('connected');
    expect(nodes.get('p_1').mesh.peers.get('p_4').pc.iceConnectionState).toBe('connected');

    // simulate p_4 reconnecting -> server bumps p_4 epoch to 2 while p_4 still holds old PCs
    const oldPcOnP4 = nodes.get('p_4').mesh.peers.get('p_2').pc;
    for (const id of ids) {
      if (id === 'p_4') continue;
      nodes.get(id).mesh.syncPeers(
        ids.filter((x) => x !== 'p_4'),
        epochs
      );
    }
    epochs.p_4 = 2;
    for (const node of nodes.values()) {
      node.mesh.syncPeers(ids, epochs);
    }
    await new Promise((r) => setTimeout(r, 180));

    expect(nodes.get('p_4').mesh.peers.get('p_2').pc).not.toBe(oldPcOnP4);
    expect(nodes.get('p_4').mesh.peers.get('p_2').pc.iceConnectionState).toBe('connected');
    expect(nodes.get('p_2').mesh.peers.get('p_4').pc.iceConnectionState).toBe('connected');

    // simulate 3 consecutive ICE failures on (p_2, p_6) -> escalates to full rebuild + VOICE_RESET
    const brokenEntry = nodes.get('p_2').mesh.peers.get('p_6');
    const brokenPc = brokenEntry.pc;
    brokenEntry.recoveryAttempts = 2;
    brokenPc.iceConnectionState = 'failed';
    brokenPc.connectionState = 'failed';
    brokenPc.oniceconnectionstatechange?.();

    await new Promise((r) => setTimeout(r, 120));
    expect(nodes.get('p_2').mesh.peers.get('p_6').pc).not.toBe(brokenPc);
    expect(nodes.get('p_2').mesh.peers.get('p_6').pc.iceConnectionState).toBe('connected');

    for (const node of nodes.values()) {
      node.health.stop();
      node.mesh.closeAll();
    }
  });

  it('keeps underlying handshake and 4s healing active while speaker or peer is muted, and resolves simultaneous glare', async () => {
    const ids = ['p_a', 'p_b', 'p_c'];
    let speakerMuted = true;
    const mutedPeers = { p_b: true };

    const { nodes } = createNetworkSimulator({
      playerIds: ids,
      withMicIds: new Set(ids)
    });

    const epochs = { p_a: 1, p_b: 1, p_c: 1 };
    for (const node of nodes.values()) {
      node.mesh.syncPeers(ids, epochs);
    }
    await new Promise((r) => setTimeout(r, 140));

    // simulate local speaker/peer suppression on p_a's audio elements
    for (const [peerId, entry] of nodes.get('p_a').mesh.peers) {
      if (entry.audioEl) {
        entry.audioEl.muted = Boolean(speakerMuted || mutedPeers[peerId]);
      }
    }

    // force p_a <-> p_b disconnect and heal via health monitor while muted
    const ab = nodes.get('p_a').mesh.peers.get('p_b');
    ab.pc.iceConnectionState = 'failed';
    ab.pc.connectionState = 'failed';
    ab.recoveryAttempts = 2;
    ab.pc.oniceconnectionstatechange?.();

    await new Promise((r) => setTimeout(r, 140));
    expect(nodes.get('p_a').mesh.peers.get('p_b').pc.iceConnectionState).toBe('connected');
    expect(nodes.get('p_a').mesh.peers.get('p_b').hasRemoteTrack).toBe(true);

    // simultaneous glare: both p_a and p_c send concurrent offers + early candidate
    const ac = nodes.get('p_a').mesh.peers.get('p_c');
    const ca = nodes.get('p_c').mesh.peers.get('p_a');
    await Promise.all([
      nodes.get('p_a').mesh.handleSignal({
        senderId: 'p_c',
        description: {
          type: 'offer',
          sdp: 'v=0\r\nm=audio 9\r\na=rtpmap:111 opus/48000/2\r\na=dir:sendrecv'
        }
      }),
      nodes.get('p_c').mesh.handleSignal({
        senderId: 'p_a',
        description: {
          type: 'offer',
          sdp: 'v=0\r\nm=audio 9\r\na=rtpmap:111 opus/48000/2\r\na=dir:sendrecv'
        }
      }),
      nodes.get('p_a').mesh.handleSignal({
        senderId: 'p_c',
        candidate: { candidate: 'cand:glare' }
      })
    ]);
    await new Promise((r) => setTimeout(r, 60));
    expect(ac.pc.signalingState).toBe('stable');
    expect(ca.pc.signalingState).toBe('stable');
    expect(ac.pc.iceConnectionState).toBe('connected');
    expect(ca.pc.iceConnectionState).toBe('connected');

    for (const node of nodes.values()) {
      node.health.stop();
      node.mesh.closeAll();
    }
  });

  it('marks listen-only connected peers as connected and recovers stuck have-local-offer on restart', async () => {
    const { derivePeerStatus } = await import('../client/src/net/voice/peerHealth.js');
    const listenOnlyEntry = {
      hasRemoteTrack: false,
      recoveryAttempts: 0,
      pc: { iceConnectionState: 'connected', connectionState: 'connected' }
    };
    expect(derivePeerStatus(listenOnlyEntry)).toBe('connected');

    const ids = ['p_a', 'p_b'];
    let dropFirstAnswer = true;
    const { nodes } = createNetworkSimulator({
      playerIds: ids,
      withMicIds: new Set(['p_a']),
      dropRule: ({ from, payload }) => {
        if (dropFirstAnswer && from === 'p_b' && payload?.description?.type === 'answer') {
          dropFirstAnswer = false;
          return true;
        }
        return false;
      }
    });
    const epochs = { p_a: 1, p_b: 1 };
    for (const node of nodes.values()) node.mesh.syncPeers(ids, epochs);
    await new Promise((r) => setTimeout(r, 80));

    expect(nodes.get('p_a').mesh.peers.get('p_b').pc.signalingState).toBe('have-local-offer');
    await nodes.get('p_a').mesh.restartPeerIce('p_b');
    await new Promise((r) => setTimeout(r, 80));

    expect(nodes.get('p_a').mesh.peers.get('p_b').pc.signalingState).toBe('stable');
    expect(nodes.get('p_a').mesh.peers.get('p_b').pc.iceConnectionState).toBe('connected');
    expect(nodes.get('p_b').mesh.peers.get('p_a').pc.iceConnectionState).toBe('connected');

    for (const node of nodes.values()) {
      node.health.stop();
      node.mesh.closeAll();
    }
  });

  it('coalesces simultaneous ice+dtls failed events and buffers candidates arriving before offer', async () => {
    const ids = ['p_a', 'p_b'];
    const { nodes } = createNetworkSimulator({
      playerIds: ids,
      withMicIds: new Set(ids)
    });
    // candidate arrives before offer or syncPeers -> must not spawn premature peer
    await nodes.get('p_b').mesh.handleSignal({
      senderId: 'p_a',
      candidate: { candidate: 'cand:early' }
    });
    expect(nodes.get('p_b').mesh.peers.size).toBe(0);

    const epochs = { p_a: 1, p_b: 1 };
    for (const node of nodes.values()) node.mesh.syncPeers(ids, epochs);
    await new Promise((r) => setTimeout(r, 100));

    const entry = nodes.get('p_a').mesh.peers.get('p_b');
    const origPc = entry.pc;
    entry.recoveryAttempts = 0;
    entry.lastRecoveryAt = 0;
    origPc.iceConnectionState = 'failed';
    origPc.connectionState = 'failed';
    origPc.oniceconnectionstatechange?.();
    origPc.onconnectionstatechange?.();

    expect(entry.recoveryAttempts).toBe(1);
    expect(nodes.get('p_a').mesh.peers.get('p_b').pc).toBe(origPc);

    for (const node of nodes.values()) {
      node.health.stop();
      node.mesh.closeAll();
    }
  });

  it('drops stale pairGen signals and escalates stuck peer to TURN relayOnly rebuild when TURN is configured', async () => {
    const configs = [];
    vi.stubGlobal(
      'RTCPeerConnection',
      class {
        constructor(config) {
          configs.push(config);
          this.config = config;
          this.signalingState = 'stable';
          this.iceConnectionState = 'new';
          this.connectionState = 'new';
          this.localDescription = null;
          this.remoteDescription = null;
          this.transceivers = [];
          this.closed = false;
        }
        addTrack() {}
        addTransceiver() {
          const t = { direction: 'recvonly', sender: { track: null }, receiver: { track: null } };
          this.transceivers.push(t);
          return t;
        }
        getTransceivers() {
          return this.transceivers;
        }
        async setLocalDescription(desc) {
          this.localDescription = desc || { type: 'answer', sdp: 'v=0' };
          this.signalingState = this.localDescription.type === 'offer' ? 'have-local-offer' : 'stable';
        }
        async setRemoteDescription(desc) {
          this.remoteDescription = desc;
          this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
        }
        async addIceCandidate() {}
        restartIce() {}
        close() {
          this.closed = true;
        }
      }
    );

    const emittedSignals = [];
    const emittedResets = [];
    const mesh = createPeerMesh({
      emitSignal: (targetId, payload) => emittedSignals.push({ targetId, payload }),
      getIceConfig: () => ({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'u', credential: 'c' }
        ]
      }),
      getSessionIds: () => ({ activeRoomCode: 'TURN1', myPlayerId: 'p_a' }),
      isPeerHostMuted: () => false
    });

    mesh.syncPeers(['p_a', 'p_b'], { p_a: 1, p_b: 1 });
    expect(mesh.setPeerPairGen('p_b', 4)).toBe(true);
    expect(mesh.setPeerPairGen('p_b', 3)).toBe(false);

    // stale pairGen signal is dropped before touching remoteDescription
    const entry = mesh.peers.get('p_b');
    await mesh.handleSignal({
      senderId: 'p_b',
      pairGen: 3,
      description: { type: 'offer', sdp: 'v=0\r\nm=audio 9' }
    });
    expect(entry.pc.remoteDescription).toBeNull();

    // newer pairGen signal is accepted
    await mesh.handleSignal({
      senderId: 'p_b',
      pairGen: 5,
      description: { type: 'offer', sdp: 'v=0\r\nm=audio 9' }
    });
    expect(entry.pc.remoteDescription).not.toBeNull();
    expect(mesh.getPeerPairGen('p_b')).toBe(5);

    const health = createPeerHealthMonitor({
      mesh,
      getLocalAudioTrack: () => null,
      getLocalStream: () => null,
      isHostMutedSelf: () => false,
      onEmitHeartbeat: () => {},
      onEmitReset: (targetId, opts) => emittedResets.push({ targetId, opts }),
      onEnsureAudioPlaying: () => {},
      onStatesChange: () => {}
    });

    // attempt 1 -> ICE restart, attempt 2 -> forced TURN relayOnly rebuild + VOICE_RESET
    entry.recoveryAttempts = 1;
    entry.lastRecoveryAt = 0;
    entry.pc.iceConnectionState = 'failed';
    entry.pc.connectionState = 'failed';
    health.runCheck();

    const rebuilt = mesh.peers.get('p_b');
    expect(rebuilt.isRelayOnly).toBe(true);
    expect(rebuilt.recoveryAttempts).toBe(2);
    expect(configs.at(-1)?.iceTransportPolicy).toBe('relay');
    expect(emittedResets.at(-1)).toEqual({ targetId: 'p_b', opts: { relayOnly: true } });

    // attempt 3 carries recoveryAttempts from attempt 2 and falls back to direct/STUN
    rebuilt.lastRecoveryAt = 0;
    rebuilt.pc.iceConnectionState = 'failed';
    rebuilt.pc.connectionState = 'failed';
    health.runCheck();

    const fallback = mesh.peers.get('p_b');
    expect(fallback.isRelayOnly).toBe(false);
    expect(fallback.recoveryAttempts).toBe(3);
    expect(configs.at(-1)?.iceTransportPolicy).toBeUndefined();
    expect(emittedResets.at(-1)).toEqual({ targetId: 'p_b', opts: { relayOnly: false } });

    // connected clears recoveryAttempts back to 0
    fallback.pc.iceConnectionState = 'connected';
    fallback.pc.connectionState = 'connected';
    fallback.pc.oniceconnectionstatechange?.();
    expect(fallback.recoveryAttempts).toBe(0);

    health.stop();
    mesh.closeAll();
  });

  it('holds and flushes rebuilt signals with acked pairGen so receiver accepts them without dropping', async () => {
    const emittedByA = [];
    const receiverPcList = [];
    const makePcClass = (list) =>
      class {
        constructor(config) {
          this.config = config;
          this.signalingState = 'stable';
          this.iceConnectionState = 'new';
          this.connectionState = 'new';
          this.localDescription = null;
          this.remoteDescription = null;
          this.addedCandidates = [];
          this.transceivers = [];
          list.push(this);
        }
        addTrack() {}
        addTransceiver() {
          const t = { direction: 'recvonly', sender: { track: null }, receiver: { track: null } };
          this.transceivers.push(t);
          return t;
        }
        getTransceivers() {
          return this.transceivers;
        }
        async createOffer() {
          return { type: 'offer', sdp: 'v=0\r\nm=audio 9' };
        }
        async createAnswer() {
          return { type: 'answer', sdp: 'v=0\r\nm=audio 9' };
        }
        async setLocalDescription(desc) {
          this.localDescription = desc;
          this.signalingState = desc.type === 'offer' ? 'have-local-offer' : 'stable';
        }
        async setRemoteDescription(desc) {
          this.remoteDescription = desc;
          this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
        }
        async addIceCandidate(c) {
          this.addedCandidates.push(c);
        }
        restartIce() {}
        close() {}
      };

    vi.stubGlobal('RTCPeerConnection', makePcClass(receiverPcList));

    const meshA = createPeerMesh({
      emitSignal: (targetId, payload) => emittedByA.push({ targetId, payload }),
      getIceConfig: () => ({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'turns:relay.example.com:443?transport=tcp', username: 'u', credential: 'c' }
        ]
      }),
      getSessionIds: () => ({ activeRoomCode: 'HOLD1', myPlayerId: 'p_a' }),
      isPeerHostMuted: () => false,
      onPeerRebuild: () => {}
    });
    const meshB = createPeerMesh({
      emitSignal: () => {},
      getIceConfig: () => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }),
      getSessionIds: () => ({ activeRoomCode: 'HOLD1', myPlayerId: 'p_b' }),
      isPeerHostMuted: () => false
    });

    meshA.syncPeers(['p_a', 'p_b'], { p_a: 1, p_b: 1 });
    meshB.syncPeers(['p_a', 'p_b'], { p_a: 1, p_b: 1 });
    meshA.setPeerPairGen('p_b', 3);
    meshB.setPeerPairGen('p_a', 4);

    // handleConnectionShift attempt 2 holds signals before rebuilding
    const entryA = meshA.peers.get('p_b');
    entryA.recoveryAttempts = 1;
    entryA.lastRecoveryAt = 0;
    entryA.pc.iceConnectionState = 'failed';
    entryA.pc.connectionState = 'failed';
    entryA.pc.oniceconnectionstatechange?.();

    const rebuiltA = meshA.peers.get('p_b');
    expect(rebuiltA.isRelayOnly).toBe(true);
    expect(rebuiltA.recoveryAttempts).toBe(2);

    rebuiltA.pc.onnegotiationneeded?.();
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    rebuiltA.pc.onicecandidate?.({ candidate: { candidate: 'cand:held', sdpMid: '0' } });
    expect(emittedByA).toHaveLength(0);

    // server acks new pairGen=4, flush stamps pairGen=4 onto buffered offer + candidate
    meshA.setPeerPairGen('p_b', 4);
    meshA.flushPeerSignals('p_b');
    expect(emittedByA).toHaveLength(2);
    expect(emittedByA.every((e) => e.payload.pairGen === 4)).toBe(true);

    for (const msg of emittedByA) {
      await meshB.handleSignal({ senderId: 'p_a', ...msg.payload });
    }
    const entryB = meshB.peers.get('p_a');
    expect(entryB.pc.remoteDescription?.type).toBe('offer');
    expect(entryB.pc.addedCandidates).toEqual([{ candidate: 'cand:held', sdpMid: '0' }]);

    meshA.closeAll();
    meshB.closeAll();
  });

  it('restartPeerIce with offererOnly avoids answerer offers and preserves in-flight local offers', async () => {
    const rollbackCalls = [];
    vi.stubGlobal(
      'RTCPeerConnection',
      class {
        constructor() {
          this.signalingState = 'stable';
          this.iceConnectionState = 'new';
          this.connectionState = 'new';
          this.localDescription = null;
          this.remoteDescription = null;
          this.transceivers = [];
        }
        addTrack() {}
        addTransceiver() {
          const t = { direction: 'recvonly', sender: { track: null }, receiver: { track: null } };
          this.transceivers.push(t);
          return t;
        }
        getTransceivers() {
          return this.transceivers;
        }
        async createOffer() {
          return { type: 'offer', sdp: 'v=0' };
        }
        async setLocalDescription(desc) {
          if (desc?.type === 'rollback') rollbackCalls.push(desc);
          this.localDescription = desc;
          this.signalingState = desc?.type === 'offer' ? 'have-local-offer' : 'stable';
        }
        restartIce() {}
        close() {}
      }
    );

    const ansSignals = [];
    const ansMesh = createPeerMesh({
      emitSignal: (targetId, payload) => ansSignals.push({ targetId, payload }),
      getIceConfig: () => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }),
      getSessionIds: () => ({ activeRoomCode: 'GLR1', myPlayerId: 'p_z' }),
      isPeerHostMuted: () => false
    });
    ansMesh.syncPeers(['p_a', 'p_z'], { p_a: 1, p_z: 1 });
    const ansEntry = ansMesh.peers.get('p_a');
    await ansMesh.restartPeerIce('p_a', { offererOnly: true });
    expect(ansSignals).toHaveLength(0);
    expect(ansEntry.needsIceRestart).toBe(false);

    const offSignals = [];
    const offMesh = createPeerMesh({
      emitSignal: (targetId, payload) => offSignals.push({ targetId, payload }),
      getIceConfig: () => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }),
      getSessionIds: () => ({ activeRoomCode: 'GLR1', myPlayerId: 'p_a' }),
      isPeerHostMuted: () => false
    });
    offMesh.syncPeers(['p_a', 'p_z'], { p_a: 1, p_z: 1 });
    const offEntry = offMesh.peers.get('p_z');
    offEntry.pc.signalingState = 'have-local-offer';
    offEntry.pc.localDescription = { type: 'offer', sdp: 'v=0' };
    await offMesh.restartPeerIce('p_z', { offererOnly: true });
    expect(rollbackCalls).toHaveLength(0);
    expect(offEntry.pc.signalingState).toBe('have-local-offer');
    expect(offEntry.needsIceRestart).toBe(true);
    expect(offSignals).toHaveLength(0);

    ansMesh.closeAll();
    offMesh.closeAll();
  });
});
