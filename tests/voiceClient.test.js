import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVENTS } from '@uno/shared';

const { handlers, emitted, mockSocket } = vi.hoisted(() => {
  const handlersMap = new Map();
  const emittedList = [];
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
  return { handlers: handlersMap, emitted: emittedList, mockSocket: sock };
});

vi.mock('@/net/api.js', () => ({
  fetchIceServers: vi.fn(async () => [{ urls: 'stun:stun.l.google.com:19302' }])
}));

vi.mock('@/net/socket.js', () => ({
  getSocket: () => mockSocket,
  emitSocket: (event, payload) => {
    emitted.push({ event, payload });
    return true;
  }
}));

import { tuneOpusSdp } from '../client/src/net/voice/peerMesh.js';
import {
  joinVoiceRoom,
  leaveVoiceRoom,
  retryVoiceMic,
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

  it('requests noise cancellation + mono speech hint on mic and injects Opus DTX + mono tuning in SDP', async () => {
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

    await joinVoiceRoom({ roomCode: 'ABCD2', playerId: 'u_a' });
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: true },
        channelCount: { ideal: 1 },
        sampleRate: { ideal: 48000 }
      },
      video: false
    });
    expect(track.contentHint).toBe('speech');

    const rawOffer = {
      type: 'offer',
      sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 useinbandfec=1\r\n'
    };
    const tuned = tuneOpusSdp(rawOffer);
    expect(tuned.sdp).toContain('minptime=10');
    expect(tuned.sdp).toContain('useinbandfec=1');
    expect(tuned.sdp).toContain('usedtx=1');
    expect(tuned.sdp).toContain('stereo=0');
    expect(tuned.sdp).toContain('sprop-stereo=0');
    expect(tuned.sdp).toContain('maxaveragebitrate=32000');
  });

  it('surfaces micError on permission denial or missing device and renegotiates on retryVoiceMic', async () => {
    const deniedErr = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    navigator.mediaDevices.getUserMedia = vi.fn(async () => {
      throw deniedErr;
    });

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

    // unexpected track end flags unavailable mic
    liveTrack.onended?.();
    expect(useRoomStore.getState().voice.muted).toBe(true);
    expect(useRoomStore.getState().voice.micError).toBe('unavailable');
    expect(useRoomStore.getState().voice.micPromptDismissed).toBe(false);
  });
});
