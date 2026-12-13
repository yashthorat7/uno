import {
  applyAudioSuppression,
  attachStreamAnalyser,
  clearPeerSpeaking,
  detachAnalyser,
  playAudioElement,
  removePendingAudio
} from './audioVad.js';
import { getLocalAudioTrack, getLocalStream } from './micStream.js';

const OFFER_FALLBACK_MS = 1500;
const ICE_DISCONNECT_RESTART_MS = 3000;
const VOICE_MAX_BITRATE = 32000;

export function tuneOpusSdp(desc) {
  const sdp = desc?.sdp;
  if (!sdp || !sdp.includes('opus/48000')) return desc;
  const match = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000/i);
  if (!match) return desc;
  const pt = match[1];
  const fmtpRe = new RegExp(`(a=fmtp:${pt}\\s+)([^\\r\\n]+)`, 'i');
  let nextSdp = sdp;
  if (fmtpRe.test(sdp)) {
    nextSdp = sdp.replace(fmtpRe, (_, prefix, params) => {
      const additions = [];
      if (!/minptime=/.test(params)) additions.push('minptime=10');
      if (!/useinbandfec=/.test(params)) additions.push('useinbandfec=1');
      if (!/usedtx=1/.test(params)) additions.push('usedtx=1');
      if (!/stereo=/.test(params)) additions.push('stereo=0');
      if (!/sprop-stereo=/.test(params)) additions.push('sprop-stereo=0');
      if (!/maxaveragebitrate=/.test(params)) additions.push(`maxaveragebitrate=${VOICE_MAX_BITRATE}`);
      return additions.length ? `${prefix}${params};${additions.join(';')}` : `${prefix}${params}`;
    });
  } else {
    nextSdp = sdp.replace(
      match[0],
      `${match[0]}\r\na=fmtp:${pt} minptime=10;useinbandfec=1;usedtx=1;stereo=0;sprop-stereo=0;maxaveragebitrate=${VOICE_MAX_BITRATE}`
    );
  }
  return { type: desc.type, sdp: nextSdp };
}

function tuneVoiceSender(sender) {
  if (!sender || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') {
    return;
  }
  try {
    const params = sender.getParameters();
    if (!params) return;
    if (!Array.isArray(params.encodings) || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = VOICE_MAX_BITRATE;
    params.encodings[0].priority = 'high';
    params.encodings[0].networkPriority = 'high';
    Promise.resolve(sender.setParameters(params)).catch(() => {});
  } catch {
    // ignore unsupported sender tuning parameters
  }
}

function tuneVoiceReceiver(receiver) {
  if (!receiver || typeof receiver !== 'object') return;
  try {
    if ('playoutDelayHint' in receiver) receiver.playoutDelayHint = 0;
    if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 0;
  } catch {
    // ignore read-only receiver timing properties
  }
}

export function createPeerMesh({ emitSignal, getIceConfig, getSessionIds }) {
  const peers = new Map();

  function clearPeerTimers(entry) {
    if (entry.offerFallbackTimer) {
      clearTimeout(entry.offerFallbackTimer);
      entry.offerFallbackTimer = null;
    }
    if (entry.iceRestartTimer) {
      clearTimeout(entry.iceRestartTimer);
      entry.iceRestartTimer = null;
    }
  }

  function closePeer(peerId) {
    const entry = peers.get(peerId);
    if (!entry) return;
    peers.delete(peerId);
    clearPeerSpeaking(peerId);
    clearPeerTimers(entry);
    detachAnalyser(entry.vad);
    if (entry.audioEl) {
      removePendingAudio(entry.audioEl);
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    }
    try {
      entry.pc.onnegotiationneeded = null;
      entry.pc.onicecandidate = null;
      entry.pc.oniceconnectionstatechange = null;
      entry.pc.ontrack = null;
      entry.pc.close();
    } catch {
      // ignore closed peer cleanup errors
    }
  }

  async function flushPendingCandidates(entry) {
    if (!entry.pc.remoteDescription || entry.pendingCandidates.length === 0) return;
    const queue = entry.pendingCandidates.splice(0, entry.pendingCandidates.length);
    for (const candidate of queue) {
      try {
        await entry.pc.addIceCandidate(candidate);
      } catch {
        // ignore stale candidates after renegotiation
      }
    }
  }

  async function sendOffer(peerId, entry) {
    const { pc } = entry;
    if (!peers.has(peerId) || entry.makingOffer || pc.signalingState !== 'stable') return;
    try {
      entry.makingOffer = true;
      await pc.setLocalDescription();
      emitSignal(peerId, { description: tuneOpusSdp(pc.localDescription) });
    } catch {
      // ignore aborted negotiation during teardown
    } finally {
      entry.makingOffer = false;
    }
  }

  function createPeerEntry(peerId, { fromOffer = false } = {}) {
    if (peers.has(peerId)) return peers.get(peerId);

    const { myPlayerId } = getSessionIds();
    const pc = new RTCPeerConnection(getIceConfig() || undefined);
    const isOfferer = String(myPlayerId || '').localeCompare(peerId) < 0;
    const entry = {
      pc,
      isOfferer,
      isPolite: !isOfferer,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      iceRestarted: false,
      pendingCandidates: [],
      offerFallbackTimer: null,
      iceRestartTimer: null,
      audioEl: null,
      vad: null
    };
    peers.set(peerId, entry);

    const track = getLocalAudioTrack();
    const localStream = getLocalStream();
    if (track && localStream) {
      tuneVoiceSender(pc.addTrack(track, localStream));
    } else if (isOfferer && !fromOffer) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) emitSignal(peerId, { candidate });
    };

    pc.onnegotiationneeded = async () => {
      // deterministic offerer initiates to prevent glare
      if (!entry.isOfferer && !pc.remoteDescription) {
        if (!entry.offerFallbackTimer) {
          entry.offerFallbackTimer = setTimeout(() => {
            entry.offerFallbackTimer = null;
            if (
              peers.get(peerId) === entry &&
              !pc.remoteDescription &&
              pc.signalingState === 'stable'
            ) {
              if (!getLocalAudioTrack() && pc.getTransceivers?.().length === 0) {
                pc.addTransceiver('audio', { direction: 'recvonly' });
              }
              sendOffer(peerId, entry);
            }
          }, OFFER_FALLBACK_MS);
        }
        return;
      }
      await sendOffer(peerId, entry);
    };

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      if (state === 'failed' && !entry.iceRestarted) {
        entry.iceRestarted = true;
        pc.restartIce?.();
        return;
      }
      if (state === 'disconnected' && !entry.iceRestartTimer) {
        entry.iceRestartTimer = setTimeout(() => {
          entry.iceRestartTimer = null;
          if (peers.get(peerId) === entry && pc.iceConnectionState === 'disconnected') {
            entry.iceRestarted = true;
            pc.restartIce?.();
          }
        }, ICE_DISCONNECT_RESTART_MS);
        return;
      }
      if (state === 'connected' || state === 'completed') {
        entry.iceRestarted = false;
        if (entry.iceRestartTimer) {
          clearTimeout(entry.iceRestartTimer);
          entry.iceRestartTimer = null;
        }
      }
    };

    pc.ontrack = (event) => {
      tuneVoiceReceiver(event.receiver);
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      if (!entry.audioEl) {
        const el = document.createElement('audio');
        el.autoplay = true;
        el.volume = 1;
        el.setAttribute('playsinline', '');
        el.style.display = 'none';
        document.body.appendChild(el);
        entry.audioEl = el;
      }
      if (entry.audioEl.srcObject !== stream) {
        entry.audioEl.srcObject = stream;
      }
      applyAudioSuppression(peers);
      playAudioElement(entry.audioEl);

      if (event.track) {
        event.track.onunmute = () => {
          if (entry.audioEl?.paused) playAudioElement(entry.audioEl);
        };
      }

      detachAnalyser(entry.vad);
      entry.vad = attachStreamAnalyser(stream);
    };

    return entry;
  }

  function syncPeers(peerList) {
    const { activeRoomCode, myPlayerId } = getSessionIds();
    if (!activeRoomCode || !myPlayerId) return;
    const desired = new Set((peerList || []).filter((id) => id && id !== myPlayerId));
    for (const peerId of Array.from(peers.keys())) {
      if (!desired.has(peerId)) closePeer(peerId);
    }
    for (const peerId of desired) {
      if (!peers.has(peerId)) createPeerEntry(peerId);
    }
  }

  async function handleSignal({ senderId, description, candidate } = {}) {
    const { activeRoomCode, myPlayerId } = getSessionIds();
    if (!activeRoomCode || !senderId || senderId === myPlayerId) return;
    const entry = createPeerEntry(senderId, { fromOffer: description?.type === 'offer' });
    const { pc } = entry;

    if (description) {
      try {
        const readyForOffer =
          !entry.makingOffer &&
          (pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
        const offerCollision = description.type === 'offer' && !readyForOffer;
        entry.ignoreOffer = !entry.isPolite && offerCollision;
        if (entry.ignoreOffer) return;

        if (entry.offerFallbackTimer) {
          clearTimeout(entry.offerFallbackTimer);
          entry.offerFallbackTimer = null;
        }

        if (offerCollision && pc.signalingState === 'have-local-offer') {
          await pc.setLocalDescription({ type: 'rollback' });
        }

        entry.isSettingRemoteAnswerPending = description.type === 'answer';
        try {
          await pc.setRemoteDescription(tuneOpusSdp(description));
        } finally {
          entry.isSettingRemoteAnswerPending = false;
        }

        await flushPendingCandidates(entry);

        if (description.type === 'offer') {
          await pc.setLocalDescription();
          emitSignal(senderId, { description: tuneOpusSdp(pc.localDescription) });
        }
      } catch {
        // ignore stale SDP during peer departure
      }
      return;
    }

    if (candidate !== undefined) {
      if (!pc.remoteDescription) {
        if (!entry.ignoreOffer) entry.pendingCandidates.push(candidate);
        return;
      }
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        // ignore late ICE on closed/ignored offers
      }
    }
  }

  async function attachLocalTrackToPeers(track, stream) {
    for (const [peerId, entry] of peers.entries()) {
      const audioTransceiver = entry.pc
        .getTransceivers?.()
        .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
      if (audioTransceiver) {
        const needsRenegotiation =
          audioTransceiver.direction !== 'sendrecv' && audioTransceiver.direction !== 'sendonly';
        audioTransceiver.direction = 'sendrecv';
        await audioTransceiver.sender.replaceTrack(track).catch(() => {});
        if (stream && typeof audioTransceiver.sender.setStreams === 'function') {
          audioTransceiver.sender.setStreams(stream);
        }
        tuneVoiceSender(audioTransceiver.sender);
        if (needsRenegotiation && entry.pc.signalingState === 'stable') {
          await sendOffer(peerId, entry);
        }
      } else if (stream) {
        tuneVoiceSender(entry.pc.addTrack(track, stream));
      }
    }
  }

  function closeAll() {
    for (const peerId of Array.from(peers.keys())) {
      closePeer(peerId);
    }
  }

  return {
    peers,
    syncPeers,
    handleSignal,
    attachLocalTrackToPeers,
    closeAll
  };
}
