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
    if (!peers.has(peerId) || entry.makingOffer) return;
    try {
      entry.makingOffer = true;
      await pc.setLocalDescription();
      emitSignal(peerId, { description: pc.localDescription });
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
      pc.addTrack(track, localStream);
    } else if (isOfferer && !fromOffer) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) emitSignal(peerId, { candidate });
    };

    pc.onnegotiationneeded = async () => {
      // let deterministic offerer initiate first to prevent initial glare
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
          await pc.setRemoteDescription(description);
        } finally {
          entry.isSettingRemoteAnswerPending = false;
        }

        await flushPendingCandidates(entry);

        if (description.type === 'offer') {
          await pc.setLocalDescription();
          emitSignal(senderId, { description: pc.localDescription });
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
        // ignore late ICE candidates on ignored offers or closed peers
      }
    }
  }

  async function attachLocalTrackToPeers(track, stream) {
    for (const entry of peers.values()) {
      const audioTransceiver = entry.pc
        .getTransceivers?.()
        .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
      if (audioTransceiver) {
        audioTransceiver.direction = 'sendrecv';
        await audioTransceiver.sender.replaceTrack(track).catch(() => {});
      } else if (stream) {
        entry.pc.addTrack(track, stream);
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
