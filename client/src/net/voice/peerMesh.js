import {
  applyAudioSuppression,
  attachStreamAnalyser,
  clearPeerSpeaking,
  detachAnalyser,
  playAudioElement,
  removePendingAudio
} from './audioVad.js';
import { getLocalAudioTrack, getLocalStream } from './micStream.js';
import { tuneOpusSdp, tuneVoiceSender } from './sdpTuning.js';

export { tuneOpusSdp };

const OFFER_FALLBACK_MS = 1500;
const GLARE_LOST_OFFER_RESEND_MS = 250;
const ICE_DISCONNECT_RESTART_MS = 2500;
const OFFER_STAGGER_MS = 25;

export function createPeerMesh({
  emitSignal,
  getIceConfig,
  getSessionIds,
  isPeerHostMuted,
  onPeerStateChange
}) {
  const peers = new Map();
  const knownEpochs = new Map();
  let myEpoch = null;

  function enqueuePeerOp(peerId, entry, task) {
    entry.opChain = entry.opChain.then(async () => {
      if (peers.get(peerId) !== entry) return;
      await task();
    }, async () => {
      if (peers.get(peerId) !== entry) return;
      await task();
    });
    return entry.opChain;
  }

  function clearPeerTimers(entry) {
    if (entry.offerFallbackTimer) {
      clearTimeout(entry.offerFallbackTimer);
      entry.offerFallbackTimer = null;
    }
    if (entry.offerStaggerTimer) {
      clearTimeout(entry.offerStaggerTimer);
      entry.offerStaggerTimer = null;
    }
    if (entry.iceRestartTimer) {
      clearTimeout(entry.iceRestartTimer);
      entry.iceRestartTimer = null;
    }
    if (entry.glareResendTimer) {
      clearTimeout(entry.glareResendTimer);
      entry.glareResendTimer = null;
    }
  }

  function notifyState(peerId, entry) {
    onPeerStateChange?.(peerId, entry);
  }

  function closePeer(peerId, { keepEpoch = false } = {}) {
    if (!keepEpoch) knownEpochs.delete(peerId);
    const entry = peers.get(peerId);
    if (!entry) return;
    peers.delete(peerId);
    clearPeerSpeaking(peerId);
    clearPeerTimers(entry);
    detachAnalyser(entry.vad);
    if (entry.remoteTrack && entry.remoteTrack.onunmute === entry.onRemoteTrackUnmute) {
      entry.remoteTrack.onunmute = null;
    }
    entry.remoteTrack = null;
    if (entry.audioEl) {
      removePendingAudio(entry.audioEl);
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    }
    try {
      entry.pc.onnegotiationneeded = null;
      entry.pc.onsignalingstatechange = null;
      entry.pc.onicecandidate = null;
      entry.pc.oniceconnectionstatechange = null;
      entry.pc.onconnectionstatechange = null;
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

  async function createAndSetLocalDescription(pc, type, { iceRestart = false } = {}) {
    if (type === 'offer' && typeof pc.createOffer === 'function') {
      const raw = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      const tuned = tuneOpusSdp(raw);
      try {
        await pc.setLocalDescription(tuned);
        return tuned;
      } catch {
        await pc.setLocalDescription(raw);
        return raw;
      }
    }
    if (type === 'answer' && typeof pc.createAnswer === 'function') {
      const raw = await pc.createAnswer();
      const tuned = tuneOpusSdp(raw);
      try {
        await pc.setLocalDescription(tuned);
        return tuned;
      } catch {
        await pc.setLocalDescription(raw);
        return raw;
      }
    }
    await pc.setLocalDescription();
    return tuneOpusSdp(pc.localDescription);
  }

  async function performOffer(peerId, entry, { iceRestart = false } = {}) {
    const { pc } = entry;
    if (peers.get(peerId) !== entry) return;
    if (entry.offerStaggerTimer) {
      clearTimeout(entry.offerStaggerTimer);
      entry.offerStaggerTimer = null;
    }
    if (entry.offerFallbackTimer) {
      clearTimeout(entry.offerFallbackTimer);
      entry.offerFallbackTimer = null;
    }
    if (entry.makingOffer || pc.signalingState !== 'stable') {
      entry.needsNegotiation = true;
      if (iceRestart) entry.needsIceRestart = true;
      return;
    }
    try {
      entry.makingOffer = true;
      entry.needsNegotiation = false;
      const wantIceRestart = iceRestart || entry.needsIceRestart;
      entry.needsIceRestart = false;
      const desc = await createAndSetLocalDescription(pc, 'offer', { iceRestart: wantIceRestart });
      if (peers.get(peerId) === entry && desc) {
        emitSignal(peerId, { description: desc });
      }
    } catch {
      entry.needsNegotiation = true;
    } finally {
      entry.makingOffer = false;
    }
  }

  function sendOffer(peerId, entry, opts) {
    return enqueuePeerOp(peerId, entry, () => performOffer(peerId, entry, opts));
  }

  function armOfferFallback(peerId, entry) {
    if (entry.offerFallbackTimer || entry.pc.remoteDescription) return;
    entry.offerFallbackTimer = setTimeout(() => {
      entry.offerFallbackTimer = null;
      if (peers.get(peerId) !== entry) return;
      const { pc } = entry;
      if (!pc.remoteDescription && pc.signalingState === 'stable') {
        if (!getLocalAudioTrack() && pc.getTransceivers?.().length === 0) {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        }
        void sendOffer(peerId, entry);
      }
    }, OFFER_FALLBACK_MS);
  }

  function createPeerEntry(peerId, { fromOffer = false, epoch = null, offerDelayMs = 0 } = {}) {
    if (peers.has(peerId)) return peers.get(peerId);

    const { myPlayerId } = getSessionIds();
    const pc = new RTCPeerConnection(getIceConfig() || undefined);
    // code-unit comparison keeps offerer tie-break identical across OS locales
    const isOfferer = String(myPlayerId || '') < String(peerId);
    const resolvedEpoch = epoch ?? knownEpochs.get(peerId) ?? null;
    if (resolvedEpoch !== null) knownEpochs.set(peerId, resolvedEpoch);

    const now = Date.now();
    const entry = {
      pc,
      epoch: resolvedEpoch,
      isOfferer,
      isPolite: !isOfferer,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      needsNegotiation: false,
      needsIceRestart: false,
      hasRemoteTrack: false,
      recoveryAttempts: 0,
      createdAt: now,
      lastRecoveryAt: 0,
      lastConnectedAt: 0,
      pendingCandidates: [],
      offerFallbackTimer: null,
      offerStaggerTimer: null,
      iceRestartTimer: null,
      glareResendTimer: null,
      audioEl: null,
      remoteTrack: null,
      onRemoteTrackUnmute: null,
      vad: null,
      opChain: Promise.resolve()
    };
    peers.set(peerId, entry);

    const track = getLocalAudioTrack();
    const localStream = getLocalStream();
    if (track && localStream) {
      tuneVoiceSender(pc.addTrack(track, localStream));
    } else if (isOfferer && !fromOffer) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    if (!isOfferer && !fromOffer) {
      armOfferFallback(peerId, entry);
    }

    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || peers.get(peerId) !== entry) return;
      const serialized = typeof candidate.toJSON === 'function' ? candidate.toJSON() : candidate;
      emitSignal(peerId, { candidate: serialized });
    };

    pc.onnegotiationneeded = () => {
      if (peers.get(peerId) !== entry) return;
      if (!entry.isOfferer && !pc.remoteDescription) {
        armOfferFallback(peerId, entry);
        return;
      }
      if (offerDelayMs > 0 && !pc.remoteDescription && !entry.offerStaggerTimer) {
        entry.offerStaggerTimer = setTimeout(() => {
          entry.offerStaggerTimer = null;
          if (
            peers.get(peerId) === entry &&
            !pc.remoteDescription &&
            pc.signalingState === 'stable' &&
            !pc.localDescription
          ) {
            void sendOffer(peerId, entry);
          }
        }, offerDelayMs);
        return;
      }
      void sendOffer(peerId, entry);
    };

    pc.onsignalingstatechange = () => {
      if (peers.get(peerId) !== entry) return;
      if (pc.signalingState === 'stable' && (entry.needsNegotiation || entry.needsIceRestart)) {
        const iceRestart = entry.needsIceRestart;
        void sendOffer(peerId, entry, { iceRestart });
      }
    };

    const handleConnectionShift = () => {
      if (peers.get(peerId) !== entry) return;
      const state = pc.iceConnectionState;
      const conn = pc.connectionState;
      if (state === 'failed' || conn === 'failed') {
        entry.lastRecoveryAt = Date.now();
        entry.recoveryAttempts += 1;
        if (entry.recoveryAttempts >= 3) {
          rebuildPeer(peerId);
        } else {
          void restartPeerIce(peerId);
        }
        notifyState(peerId, entry);
        return;
      }
      if (state === 'disconnected' || conn === 'disconnected') {
        if (!entry.iceRestartTimer) {
          entry.iceRestartTimer = setTimeout(() => {
            entry.iceRestartTimer = null;
            if (
              peers.get(peerId) === entry &&
              (pc.iceConnectionState === 'disconnected' || pc.connectionState === 'disconnected')
            ) {
              entry.lastRecoveryAt = Date.now();
              entry.recoveryAttempts += 1;
              void restartPeerIce(peerId);
            }
          }, ICE_DISCONNECT_RESTART_MS);
        }
        notifyState(peerId, entry);
        return;
      }
      if ((state === 'connected' || state === 'completed') && (!conn || conn === 'connected')) {
        entry.recoveryAttempts = 0;
        entry.lastConnectedAt = Date.now();
        if (entry.iceRestartTimer) {
          clearTimeout(entry.iceRestartTimer);
          entry.iceRestartTimer = null;
        }
      }
      notifyState(peerId, entry);
    };

    pc.oniceconnectionstatechange = handleConnectionShift;
    pc.onconnectionstatechange = handleConnectionShift;

    pc.ontrack = (event) => {
      if (peers.get(peerId) !== entry) return;
      entry.hasRemoteTrack = true;
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      if (!entry.audioEl) {
        const el = document.createElement('audio');
        el.autoplay = true;
        el.playsInline = true;
        el.volume = 1;
        el.muted = Boolean(isPeerHostMuted?.(peerId));
        el.setAttribute('playsinline', '');
        el.style.display = 'none';
        document.body.appendChild(el);
        entry.audioEl = el;
      }
      applyAudioSuppression(peers);
      if (entry.audioEl.srcObject !== stream) {
        entry.audioEl.srcObject = stream;
      }
      playAudioElement(entry.audioEl);

      if (event.track) {
        if (entry.remoteTrack && entry.remoteTrack.onunmute === entry.onRemoteTrackUnmute) {
          entry.remoteTrack.onunmute = null;
        }
        entry.remoteTrack = event.track;
        entry.onRemoteTrackUnmute = () => {
          if (peers.get(peerId) === entry && entry.audioEl?.paused) {
            playAudioElement(entry.audioEl);
          }
        };
        event.track.onunmute = entry.onRemoteTrackUnmute;
      }

      detachAnalyser(entry.vad);
      entry.vad = attachStreamAnalyser(stream);
      notifyState(peerId, entry);
    };

    notifyState(peerId, entry);
    return entry;
  }

  function syncPeers(peerList, epochs = null) {
    const { activeRoomCode, myPlayerId } = getSessionIds();
    if (!activeRoomCode || !myPlayerId) return;
    const nextMyEpoch = epochs?.[myPlayerId];
    if (nextMyEpoch !== undefined && nextMyEpoch !== null) {
      if (myEpoch !== null && myEpoch !== nextMyEpoch) {
        for (const peerId of Array.from(peers.keys())) {
          closePeer(peerId);
        }
      }
      myEpoch = nextMyEpoch;
    }
    const desired = new Set((peerList || []).filter((id) => id && id !== myPlayerId));
    for (const peerId of Array.from(peers.keys())) {
      if (!desired.has(peerId)) {
        closePeer(peerId);
        continue;
      }
      const nextEpoch = epochs?.[peerId];
      const curEpoch = peers.get(peerId)?.epoch;
      if (nextEpoch !== undefined && nextEpoch !== null && curEpoch !== null && curEpoch !== nextEpoch) {
        closePeer(peerId);
      }
    }
    let offerIdx = 0;
    for (const peerId of desired) {
      const nextEpoch = epochs?.[peerId] ?? null;
      if (nextEpoch !== null) knownEpochs.set(peerId, nextEpoch);
      if (!peers.has(peerId)) {
        const isOfferer = String(myPlayerId || '') < String(peerId);
        const offerDelayMs = isOfferer ? offerIdx * OFFER_STAGGER_MS : 0;
        if (isOfferer) offerIdx += 1;
        createPeerEntry(peerId, { epoch: nextEpoch, offerDelayMs });
      }
    }
  }

  function rebuildPeer(peerId) {
    const { activeRoomCode, myPlayerId } = getSessionIds();
    if (!activeRoomCode || !myPlayerId || !peerId || peerId === myPlayerId) return null;
    const prevEpoch = peers.get(peerId)?.epoch ?? knownEpochs.get(peerId) ?? null;
    closePeer(peerId, { keepEpoch: true });
    return createPeerEntry(peerId, { epoch: prevEpoch });
  }

  function restartPeerIce(peerId) {
    const entry = peers.get(peerId);
    if (!entry) return Promise.resolve();
    return enqueuePeerOp(peerId, entry, async () => {
      const { pc } = entry;
      if (typeof pc.createOffer === 'function') {
        await performOffer(peerId, entry, { iceRestart: true });
      } else {
        pc.restartIce?.();
      }
    });
  }

  function handleSignal({ senderId, description, candidate } = {}) {
    const { activeRoomCode, myPlayerId } = getSessionIds();
    if (!activeRoomCode || !senderId || senderId === myPlayerId) return Promise.resolve();
    const entry = createPeerEntry(senderId, { fromOffer: description?.type === 'offer' });

    return enqueuePeerOp(senderId, entry, async () => {
      const { pc } = entry;
      if (description) {
        try {
          const readyForOffer =
            !entry.makingOffer &&
            (pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
          const offerCollision = description.type === 'offer' && !readyForOffer;
          entry.ignoreOffer = !entry.isPolite && offerCollision;
          if (entry.ignoreOffer) {
            // if our initial offer was lost, re-send it once if peer still has not answered
            if (pc.signalingState === 'have-local-offer' && pc.localDescription && !entry.glareResendTimer) {
              entry.glareResendTimer = setTimeout(() => {
                entry.glareResendTimer = null;
                if (
                  peers.get(senderId) === entry &&
                  pc.signalingState === 'have-local-offer' &&
                  !pc.remoteDescription &&
                  pc.localDescription
                ) {
                  emitSignal(senderId, { description: pc.localDescription });
                }
              }, GLARE_LOST_OFFER_RESEND_MS);
            }
            return;
          }

          if (entry.offerFallbackTimer) {
            clearTimeout(entry.offerFallbackTimer);
            entry.offerFallbackTimer = null;
          }
          if (entry.offerStaggerTimer) {
            clearTimeout(entry.offerStaggerTimer);
            entry.offerStaggerTimer = null;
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
            const answer = await createAndSetLocalDescription(pc, 'answer');
            if (peers.get(senderId) === entry && answer) {
              emitSignal(senderId, { description: answer });
            }
          }
        } catch {
          entry.needsNegotiation = true;
        }
        return;
      }

      if (candidate !== undefined) {
        if (candidate && candidate.candidate === '') return;
        if (!pc.remoteDescription) {
          if (!entry.ignoreOffer && candidate) entry.pendingCandidates.push(candidate);
          return;
        }
        try {
          await pc.addIceCandidate(candidate);
        } catch {
          // ignore late ICE on closed or replaced offers
        }
      }
    });
  }

  function attachLocalTrackToPeers(track, stream) {
    return Promise.all(
      Array.from(peers.entries()).map(([peerId, entry]) =>
        enqueuePeerOp(peerId, entry, async () => {
          const audioTransceiver = entry.pc
            .getTransceivers?.()
            .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
          if (audioTransceiver) {
            const curDir = audioTransceiver.currentDirection || audioTransceiver.direction;
            const needsRenegotiation =
              (audioTransceiver.direction !== 'sendrecv' &&
                audioTransceiver.direction !== 'sendonly') ||
              (curDir !== 'sendrecv' && curDir !== 'sendonly');
            audioTransceiver.direction = 'sendrecv';
            await audioTransceiver.sender.replaceTrack(track).catch(() => {});
            if (stream && typeof audioTransceiver.sender.setStreams === 'function') {
              audioTransceiver.sender.setStreams(stream);
            }
            tuneVoiceSender(audioTransceiver.sender);
            if (needsRenegotiation) {
              await performOffer(peerId, entry);
            }
          } else if (stream) {
            tuneVoiceSender(entry.pc.addTrack(track, stream));
          }
        })
      )
    );
  }

  function closeAll() {
    for (const peerId of Array.from(peers.keys())) {
      closePeer(peerId);
    }
    knownEpochs.clear();
    myEpoch = null;
  }

  return {
    peers,
    syncPeers,
    handleSignal,
    attachLocalTrackToPeers,
    rebuildPeer,
    restartPeerIce,
    closePeer,
    closeAll
  };
}
