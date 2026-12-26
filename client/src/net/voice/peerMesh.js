import { applyOutputSink } from './audioRouting.js';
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
const GLARE_LOST_OFFER_RESEND_MS = 250;
const ICE_DISCONNECT_RESTART_MS = 3500;
const FAILED_RETRY_COOLDOWN_MS = 3000;
const REBUILD_COOLDOWN_MS = 3000;
const OFFER_STAGGER_MS = 35;
const MAX_PENDING_CANDIDATES = 40;
const MAX_EARLY_CANDIDATES = 30;
const MAX_HELD_SIGNALS = 60;

export function createPeerMesh({
  emitSignal,
  getIceConfig,
  getSessionIds,
  isPeerHostMuted,
  onPeerStateChange,
  onPeerRebuild
}) {
  const peers = new Map();
  const knownEpochs = new Map();
  const knownPairGens = new Map();
  const earlyCandidates = new Map();
  const heldPeerSignals = new Map();
  const lastRebuildAt = new Map();
  let myEpoch = null;

  function hasTurnInConfig(config) {
    const servers = config?.iceServers;
    if (!Array.isArray(servers)) return false;
    for (const entry of servers) {
      const urls = Array.isArray(entry?.urls) ? entry.urls : [entry?.urls];
      if (urls.some((u) => /^turns?:/i.test(String(u || '').trim()))) return true;
    }
    return false;
  }

  function hasTurnConfigured() {
    return hasTurnInConfig(getIceConfig());
  }

  function getPeerPairGen(peerId) {
    return knownPairGens.get(peerId);
  }

  function setPeerPairGen(peerId, pairGen) {
    if (!peerId || !Number.isFinite(pairGen)) return true;
    const known = knownPairGens.get(peerId);
    if (known !== undefined && pairGen < known) return false;
    if (known === undefined || pairGen > known) {
      knownPairGens.set(peerId, pairGen);
    }
    return true;
  }

  function holdPeerSignals(peerId) {
    if (!peerId) return;
    if (!heldPeerSignals.has(peerId)) {
      heldPeerSignals.set(peerId, []);
    }
  }

  function flushPeerSignals(peerId) {
    if (!peerId) return;
    const queue = heldPeerSignals.get(peerId);
    if (!queue) return;
    heldPeerSignals.delete(peerId);
    const pg = knownPairGens.get(peerId);
    for (const payload of queue) {
      emitSignal(peerId, pg !== undefined ? { ...payload, pairGen: pg } : payload);
    }
  }

  function emitPeerSignal(peerId, payload) {
    const held = heldPeerSignals.get(peerId);
    if (held) {
      if (held.length < MAX_HELD_SIGNALS) {
        held.push(payload);
      }
      return;
    }
    const pg = knownPairGens.get(peerId);
    emitSignal(peerId, pg !== undefined ? { ...payload, pairGen: pg } : payload);
  }

  function enqueuePeerOp(peerId, entry, task) {
    entry.opChain = entry.opChain.then(
      async () => {
        if (peers.get(peerId) !== entry) return;
        await task();
      },
      async () => {
        if (peers.get(peerId) !== entry) return;
        await task();
      }
    );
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
    if (!keepEpoch) {
      knownEpochs.delete(peerId);
      knownPairGens.delete(peerId);
      earlyCandidates.delete(peerId);
      heldPeerSignals.delete(peerId);
      lastRebuildAt.delete(peerId);
    }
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
      const desc = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      await pc.setLocalDescription(desc);
      return desc;
    }
    if (type === 'answer' && typeof pc.createAnswer === 'function') {
      const desc = await pc.createAnswer();
      await pc.setLocalDescription(desc);
      return desc;
    }
    await pc.setLocalDescription();
    return pc.localDescription;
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
        emitPeerSignal(peerId, { description: desc });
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

  function createPeerEntry(
    peerId,
    {
      fromOffer = false,
      epoch = null,
      offerDelayMs = 0,
      relayOnly = false,
      pairGen = null,
      recoveryAttempts = 0
    } = {}
  ) {
    if (peers.has(peerId)) return peers.get(peerId);

    const { myPlayerId } = getSessionIds();
    const baseConfig = getIceConfig();
    const useRelayOnly = Boolean(relayOnly && hasTurnInConfig(baseConfig));
    const pcConfig = useRelayOnly ? { ...baseConfig, iceTransportPolicy: 'relay' } : baseConfig;
    const pc = new RTCPeerConnection(pcConfig || undefined);
    // code-unit comparison keeps offerer tie-break identical across OS locales
    const isOfferer = String(myPlayerId || '') < String(peerId);
    const resolvedEpoch = epoch ?? knownEpochs.get(peerId) ?? null;
    if (resolvedEpoch !== null) knownEpochs.set(peerId, resolvedEpoch);
    if (Number.isFinite(pairGen)) setPeerPairGen(peerId, pairGen);

    const now = Date.now();
    const entry = {
      pc,
      epoch: resolvedEpoch,
      isOfferer,
      isPolite: !isOfferer,
      isRelayOnly: useRelayOnly,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      needsNegotiation: false,
      needsIceRestart: false,
      hasRemoteTrack: false,
      recoveryAttempts,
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
    const buffered = earlyCandidates.get(peerId);
    if (buffered) {
      earlyCandidates.delete(peerId);
      entry.pendingCandidates.push(...buffered);
    }
    peers.set(peerId, entry);

    const track = getLocalAudioTrack();
    const localStream = getLocalStream();
    if (track && localStream) {
      pc.addTrack(track, localStream);
    } else if (isOfferer && !fromOffer) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    if (!fromOffer) {
      armOfferFallback(peerId, entry);
    }

    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || peers.get(peerId) !== entry) return;
      const serialized = typeof candidate.toJSON === 'function' ? candidate.toJSON() : candidate;
      emitPeerSignal(peerId, { candidate: serialized });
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
        const nowMs = Date.now();
        // coalesce simultaneous ice+dtls failed events so retries are not burned instantly
        if (entry.lastRecoveryAt > 0 && nowMs - entry.lastRecoveryAt < FAILED_RETRY_COOLDOWN_MS) {
          notifyState(peerId, entry);
          return;
        }
        entry.lastRecoveryAt = nowMs;
        entry.recoveryAttempts += 1;
        if (entry.recoveryAttempts === 2 && hasTurnConfigured() && !entry.isRelayOnly) {
          if (onPeerRebuild) holdPeerSignals(peerId);
          rebuildPeer(peerId, { force: true, relayOnly: true });
          onPeerRebuild?.(peerId, { relayOnly: true });
        } else if (entry.recoveryAttempts >= 3) {
          const nextRelay = hasTurnConfigured() && !entry.isRelayOnly;
          if (onPeerRebuild) holdPeerSignals(peerId);
          rebuildPeer(peerId, { force: true, relayOnly: nextRelay });
          onPeerRebuild?.(peerId, { relayOnly: nextRelay });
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
        void applyOutputSink(el, '');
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
      if (
        nextEpoch !== undefined &&
        nextEpoch !== null &&
        curEpoch !== null &&
        curEpoch !== nextEpoch
      ) {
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

  function rebuildPeer(
    peerId,
    { force = false, relayOnly = false, pairGen = null, preserveAttempts = true } = {}
  ) {
    const { activeRoomCode, myPlayerId } = getSessionIds();
    if (!activeRoomCode || !myPlayerId || !peerId || peerId === myPlayerId) return null;
    const now = Date.now();
    const prevRebuild = lastRebuildAt.get(peerId) || 0;
    const existing = peers.get(peerId);
    const isBroken =
      !existing ||
      existing.pc.iceConnectionState === 'failed' ||
      existing.pc.iceConnectionState === 'closed' ||
      existing.pc.connectionState === 'failed' ||
      existing.pc.connectionState === 'closed';
    if (!force && !isBroken && now - prevRebuild < REBUILD_COOLDOWN_MS) {
      return existing;
    }
    lastRebuildAt.set(peerId, now);
    const prevEpoch = existing?.epoch ?? knownEpochs.get(peerId) ?? null;
    const prevAttempts = preserveAttempts ? existing?.recoveryAttempts || 0 : 0;
    closePeer(peerId, { keepEpoch: true });
    return createPeerEntry(peerId, {
      epoch: prevEpoch,
      relayOnly,
      pairGen,
      recoveryAttempts: prevAttempts
    });
  }

  function restartPeerIce(peerId, { offererOnly = false } = {}) {
    const entry = peers.get(peerId);
    if (!entry) return Promise.resolve();
    return enqueuePeerOp(peerId, entry, async () => {
      const { pc } = entry;
      if (offererOnly && (!entry.isOfferer || pc.signalingState !== 'stable')) {
        if (entry.isOfferer) entry.needsIceRestart = true;
        return;
      }
      if (pc.signalingState === 'have-local-offer' && !entry.makingOffer) {
        try {
          await pc.setLocalDescription({ type: 'rollback' });
        } catch {
          if (peers.get(peerId) === entry && pc.localDescription) {
            emitPeerSignal(peerId, { description: pc.localDescription });
          }
          return;
        }
      } else if (pc.signalingState === 'have-remote-offer' && !entry.makingOffer) {
        try {
          const answer = await createAndSetLocalDescription(pc, 'answer');
          if (peers.get(peerId) === entry && answer) {
            emitPeerSignal(peerId, { description: answer });
          }
        } catch {
          entry.needsNegotiation = true;
        }
        return;
      }
      if (typeof pc.createOffer === 'function') {
        await performOffer(peerId, entry, { iceRestart: true });
      } else {
        pc.restartIce?.();
      }
    });
  }

  function handleSignal({ senderId, description, candidate, pairGen } = {}) {
    const { activeRoomCode, myPlayerId } = getSessionIds();
    if (!activeRoomCode || !senderId || senderId === myPlayerId) return Promise.resolve();
    // drop stale signals from superseded reset generations
    if (Number.isFinite(pairGen) && !setPeerPairGen(senderId, pairGen)) {
      return Promise.resolve();
    }
    if (!description && candidate !== undefined) {
      if (candidate && candidate.candidate === '') return Promise.resolve();
      const existing = peers.get(senderId);
      if (!existing) {
        if (candidate) {
          let queue = earlyCandidates.get(senderId);
          if (!queue) {
            queue = [];
            earlyCandidates.set(senderId, queue);
          }
          if (queue.length < MAX_EARLY_CANDIDATES) queue.push(candidate);
        }
        return Promise.resolve();
      }
    }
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
            if (
              pc.signalingState === 'have-local-offer' &&
              pc.localDescription &&
              !entry.glareResendTimer
            ) {
              entry.glareResendTimer = setTimeout(() => {
                entry.glareResendTimer = null;
                if (
                  peers.get(senderId) === entry &&
                  pc.signalingState === 'have-local-offer' &&
                  !pc.remoteDescription &&
                  pc.localDescription
                ) {
                  emitPeerSignal(senderId, { description: pc.localDescription });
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
            const localTrack = getLocalAudioTrack();
            if (localTrack) {
              const audioT = pc
                .getTransceivers?.()
                .find(
                  (t) =>
                    !t.stopped &&
                    (t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio')
                );
              if (audioT) {
                if (audioT.direction !== 'sendrecv' && audioT.direction !== 'sendonly') {
                  audioT.direction = 'sendrecv';
                }
                if (audioT.sender && audioT.sender.track !== localTrack) {
                  await audioT.sender.replaceTrack(localTrack).catch(() => {});
                }
              }
            }
            const answer = await createAndSetLocalDescription(pc, 'answer');
            if (peers.get(senderId) === entry && answer) {
              emitPeerSignal(senderId, { description: answer });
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
          // keep candidates arriving during glare so valid answer candidates are never lost
          if (candidate && entry.pendingCandidates.length < MAX_PENDING_CANDIDATES) {
            entry.pendingCandidates.push(candidate);
          }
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
            .find(
              (t) =>
                !t.stopped &&
                (t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio')
            );
          if (audioTransceiver) {
            const curDir = audioTransceiver.currentDirection || audioTransceiver.direction;
            const needsRenegotiation =
              (audioTransceiver.direction !== 'sendrecv' &&
                audioTransceiver.direction !== 'sendonly') ||
              (curDir !== 'sendrecv' && curDir !== 'sendonly');
            audioTransceiver.direction = 'sendrecv';
            if (audioTransceiver.sender.track !== track) {
              await audioTransceiver.sender.replaceTrack(track).catch(() => {});
            }
            if (stream && typeof audioTransceiver.sender.setStreams === 'function') {
              try {
                audioTransceiver.sender.setStreams(stream);
              } catch {
                // ignore browsers rejecting sender stream binding
              }
            }
            if (needsRenegotiation) {
              await performOffer(peerId, entry);
            }
          } else if (stream) {
            try {
              entry.pc.addTrack(track, stream);
            } catch {
              // ignore closed peer track attach race
            }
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
    knownPairGens.clear();
    earlyCandidates.clear();
    heldPeerSignals.clear();
    lastRebuildAt.clear();
    myEpoch = null;
  }

  return {
    peers,
    syncPeers,
    handleSignal,
    attachLocalTrackToPeers,
    rebuildPeer,
    restartPeerIce,
    holdPeerSignals,
    flushPeerSignals,
    closePeer,
    closeAll,
    hasTurnConfigured,
    getPeerPairGen,
    setPeerPairGen
  };
}
