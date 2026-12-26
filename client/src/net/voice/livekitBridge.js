import { Room, RoomEvent } from 'livekit-client';
import { VOICE_MIC_STATES } from '@uno/shared';
import {
  applyOutputSink,
  detectDefaultInputChange,
  setAudioSessionHint
} from './audioRouting.js';
import {
  attachStreamAnalyser,
  clearPeerSpeaking,
  detachAnalyser,
  playAudioElement,
  removePendingAudio,
  setLocalAnalyserStream
} from './audioVad.js';

const CONNECT_TIMEOUT_MS = 8000;

function classifyMicError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'not_found';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return 'unavailable';
  }
  return 'denied';
}

function mapConnectionStatus(state) {
  if (state === 'connected') return 'connected';
  if (state === 'reconnecting' || state === 'signalReconnecting') return 'reconnecting';
  if (state === 'connecting') return 'connecting';
  return 'failed';
}

function getParticipantAudioInfo(participant) {
  if (!participant) return { hasMic: false, muted: true, micState: VOICE_MIC_STATES.MUTED };
  const pubs = participant.audioTrackPublications
    ? Array.from(participant.audioTrackPublications.values())
    : [];
  const pub = pubs.find((p) => p?.track?.kind === 'audio' || p?.kind === 'audio') || null;
  const hasMic = Boolean(pub);
  const muted = !pub || Boolean(pub.isMuted);
  return {
    hasMic,
    muted,
    micState: muted ? VOICE_MIC_STATES.MUTED : VOICE_MIC_STATES.ACTIVE
  };
}

function createHiddenAudioEl(muted) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const el = document.createElement('audio');
  el.autoplay = true;
  el.playsInline = true;
  el.volume = 1;
  el.muted = Boolean(muted);
  el.setAttribute?.('playsinline', '');
  if (el.style) el.style.display = 'none';
  document.body?.appendChild?.(el);
  return el;
}

export function createLivekitBridge({
  RoomClass = Room,
  RoomEventMap = RoomEvent,
  getSessionIds,
  isPeerSuppressed,
  isSelfHostMuted,
  isEffectiveMicMuted,
  onStateChange,
  onFallback
}) {
  let room = null;
  let connectTimer = null;
  let active = false;
  let intentionalDisconnect = false;
  let fallbackTriggered = false;
  let connEpoch = 0;
  let localStreamRef = null;
  const peers = new Map();

  function clearConnectTimer() {
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
  }

  function triggerFallback(reason, expectedEpoch) {
    if (expectedEpoch !== connEpoch || intentionalDisconnect || fallbackTriggered) return;
    fallbackTriggered = true;
    clearConnectTimer();
    onFallback?.(reason);
  }

  function cleanupPeer(peerId) {
    const entry = peers.get(peerId);
    if (!entry) return;
    peers.delete(peerId);
    clearPeerSpeaking(peerId);
    detachAnalyser(entry.vad);
    entry.vad = null;
    if (entry.audioEl) {
      removePendingAudio(entry.audioEl);
      entry.audioEl.srcObject = null;
      entry.audioEl.remove?.();
      entry.audioEl = null;
    }
  }

  function cleanupAllPeers() {
    for (const peerId of Array.from(peers.keys())) {
      cleanupPeer(peerId);
    }
  }

  function snapshotParticipants() {
    const { myPlayerId } = getSessionIds?.() || {};
    const peerStates = {};
    const hubStates = {};
    const selfStatus = room ? mapConnectionStatus(room.state) : 'connecting';
    const remoteParticipants = room?.remoteParticipants;
    if (remoteParticipants && typeof remoteParticipants.values === 'function') {
      const now = Date.now();
      for (const participant of remoteParticipants.values()) {
        const peerId = participant?.identity;
        if (!peerId || peerId === myPlayerId) continue;
        peerStates[peerId] = selfStatus;
        const info = getParticipantAudioInfo(participant);
        hubStates[peerId] = {
          micState: info.micState,
          muted: info.muted,
          hasMic: info.hasMic,
          updatedAt: now
        };
      }
    }
    return { peerStates, hubStates };
  }

  function emitParticipantsSnapshot(extra = null) {
    const snap = snapshotParticipants();
    onStateChange?.(extra ? { ...snap, ...extra } : snap);
  }

  function updateLocalAnalyser(muted) {
    if (muted || !room?.localParticipant) {
      localStreamRef = null;
      setLocalAnalyserStream(null);
      return;
    }
    const pubs = room.localParticipant.audioTrackPublications
      ? Array.from(room.localParticipant.audioTrackPublications.values())
      : [];
    const pub = pubs.find((p) => p?.track?.mediaStreamTrack || p?.track?.kind === 'audio');
    const mediaTrack = pub?.track?.mediaStreamTrack;
    if (!mediaTrack) return;
    if (typeof MediaStream !== 'function') return;
    const stream =
      pub.track.mediaStream ||
      (localStreamRef?.getAudioTracks?.()?.[0] === mediaTrack
        ? localStreamRef
        : new MediaStream([mediaTrack]));
    localStreamRef = stream;
    setLocalAnalyserStream(stream);
  }

  function attachRemoteAudio(peerId, track) {
    if (!peerId || !track || track.kind !== 'audio') return;
    let entry = peers.get(peerId);
    if (!entry) {
      entry = { audioEl: null, vad: null };
      peers.set(peerId, entry);
    }
    const suppressed = Boolean(isPeerSuppressed?.(peerId));
    const mediaTrack = track.mediaStreamTrack || null;
    const stream =
      track.mediaStream ||
      (mediaTrack && typeof MediaStream === 'function' ? new MediaStream([mediaTrack]) : null);

    if (!entry.audioEl) {
      if (stream) {
        entry.audioEl = createHiddenAudioEl(suppressed);
      } else if (typeof track.attach === 'function') {
        const el = track.attach();
        if (el) {
          el.autoplay = true;
          el.playsInline = true;
          el.volume = 1;
          el.muted = suppressed;
          el.setAttribute?.('playsinline', '');
          if (el.style) el.style.display = 'none';
          document.body?.appendChild?.(el);
          entry.audioEl = el;
        }
      }
    }
    if (entry.audioEl) {
      entry.audioEl.muted = suppressed;
      void applyOutputSink(entry.audioEl, '');
      if (stream && entry.audioEl.srcObject !== stream) {
        entry.audioEl.srcObject = stream;
      }
      playAudioElement(entry.audioEl);
    }
    if (stream) {
      detachAnalyser(entry.vad);
      entry.vad = attachStreamAnalyser(stream);
    }
  }

  async function setMuted(muted) {
    if (!muted && isSelfHostMuted?.()) return { ok: false, error: 'host_muted' };
    if (!room?.localParticipant) return { ok: false, error: 'unavailable' };
    const wantMuted = Boolean(muted || isSelfHostMuted?.());
    try {
      await room.localParticipant.setMicrophoneEnabled(!wantMuted);
      updateLocalAnalyser(wantMuted);
      setAudioSessionHint(wantMuted ? 'ambient' : 'play-and-record');
      if (!wantMuted) {
        onStateChange?.({ muted: false, micError: null, micPromptDismissed: false });
      } else {
        onStateChange?.({ muted: true });
      }
      return { ok: true, error: null };
    } catch (err) {
      const error = classifyMicError(err);
      updateLocalAnalyser(true);
      setAudioSessionHint('ambient');
      onStateChange?.({ muted: true, micError: error, micPromptDismissed: false });
      return { ok: false, error };
    }
  }

  function disconnect() {
    connEpoch += 1;
    intentionalDisconnect = true;
    active = false;
    clearConnectTimer();
    const prevRoom = room;
    room = null;
    localStreamRef = null;
    setLocalAnalyserStream(null);
    setAudioSessionHint('ambient');
    cleanupAllPeers();
    if (prevRoom) {
      try {
        prevRoom.removeAllListeners?.();
      } catch {
        // ignore listener cleanup errors on closing room
      }
      try {
        void Promise.resolve(prevRoom.disconnect?.(true)).catch(() => {});
      } catch {
        // ignore disconnect errors on already-closed room
      }
    }
  }

  async function connect({ url, token, initialMuted = false }) {
    disconnect();
    const myEpoch = connEpoch;
    intentionalDisconnect = false;
    fallbackTriggered = false;
    active = true;

    const instance = new RoomClass({
      adaptiveStream: false,
      dynacast: false,
      stopLocalTrackOnUnpublish: true
    });
    room = instance;

    instance.on?.(RoomEventMap.TrackSubscribed, (track, _pub, participant) => {
      if (myEpoch !== connEpoch || room !== instance) return;
      const peerId = participant?.identity;
      attachRemoteAudio(peerId, track);
      emitParticipantsSnapshot();
    });

    instance.on?.(RoomEventMap.TrackUnsubscribed, (track, _pub, participant) => {
      if (myEpoch !== connEpoch || room !== instance) return;
      if (track?.kind !== 'audio') return;
      const peerId = participant?.identity;
      if (peerId) cleanupPeer(peerId);
      emitParticipantsSnapshot();
    });

    instance.on?.(RoomEventMap.ParticipantConnected, () => {
      if (myEpoch !== connEpoch || room !== instance) return;
      emitParticipantsSnapshot();
    });

    instance.on?.(RoomEventMap.ParticipantDisconnected, (participant) => {
      if (myEpoch !== connEpoch || room !== instance) return;
      if (participant?.identity) cleanupPeer(participant.identity);
      emitParticipantsSnapshot();
    });

    instance.on?.(RoomEventMap.TrackMuted, () => {
      if (myEpoch !== connEpoch || room !== instance) return;
      emitParticipantsSnapshot();
    });

    instance.on?.(RoomEventMap.TrackUnmuted, () => {
      if (myEpoch !== connEpoch || room !== instance) return;
      emitParticipantsSnapshot();
    });

    instance.on?.(RoomEventMap.ConnectionStateChanged, (state) => {
      if (myEpoch !== connEpoch || room !== instance) return;
      if (state === 'disconnected' && !intentionalDisconnect) {
        return;
      }
      emitParticipantsSnapshot();
    });

    instance.on?.(RoomEventMap.Disconnected, () => {
      if (myEpoch !== connEpoch || room !== instance || intentionalDisconnect) return;
      active = false;
      cleanupAllPeers();
      localStreamRef = null;
      setLocalAnalyserStream(null);
      triggerFallback('disconnected', myEpoch);
    });

    // mic permission denial is not an sfu failure; stay connected receive-only
    instance.on?.(RoomEventMap.MediaDevicesError, (err) => {
      if (myEpoch !== connEpoch || room !== instance) return;
      onStateChange?.({
        muted: true,
        micError: classifyMicError(err),
        micPromptDismissed: false
      });
    });

    const timeoutPromise = new Promise((_, reject) => {
      connectTimer = setTimeout(() => {
        connectTimer = null;
        reject(new Error('timeout'));
      }, CONNECT_TIMEOUT_MS);
      connectTimer.unref?.();
    });

    try {
      await Promise.race([instance.connect(url, token), timeoutPromise]);
      clearConnectTimer();
    } catch (err) {
      clearConnectTimer();
      if (myEpoch !== connEpoch || intentionalDisconnect) return false;
      active = false;
      cleanupAllPeers();
      try {
        instance.removeAllListeners?.();
        void Promise.resolve(instance.disconnect?.(true)).catch(() => {});
      } catch {
        // ignore cleanup errors after failed connect
      }
      if (room === instance) room = null;
      const reason = err?.message === 'timeout' ? 'timeout' : 'connect_error';
      triggerFallback(reason, myEpoch);
      return false;
    }

    if (myEpoch !== connEpoch || room !== instance || intentionalDisconnect) return false;
    emitParticipantsSnapshot({ connected: true, joining: false });

    const effectiveMuted = Boolean(initialMuted || isSelfHostMuted?.() || isEffectiveMicMuted?.());
    if (!effectiveMuted) {
      await setMuted(false);
    } else {
      updateLocalAnalyser(true);
      setAudioSessionHint('ambient');
    }
    return true;
  }

  function retryMic() {
    return setMuted(false);
  }

  function syncSuppression() {
    for (const [peerId, entry] of peers) {
      if (!entry.audioEl) continue;
      const suppressed = Boolean(isPeerSuppressed?.(peerId));
      entry.audioEl.muted = suppressed;
      if (suppressed) clearPeerSpeaking(peerId);
      else if (entry.audioEl.paused && entry.audioEl.srcObject) {
        playAudioElement(entry.audioEl);
      }
    }
  }

  function syncHostMuted() {
    if (isSelfHostMuted?.() && room?.localParticipant) {
      void Promise.resolve(room.localParticipant.setMicrophoneEnabled(false)).catch(() => {});
      updateLocalAnalyser(true);
      setAudioSessionHint('ambient');
    }
    syncSuppression();
  }

  async function handleDeviceChange() {
    if (!room || !active) return;
    if (typeof room.switchActiveDevice === 'function') {
      void Promise.resolve(room.switchActiveDevice('audiooutput', 'default')).catch(() => {});
    }
    for (const [peerId, entry] of peers) {
      if (!entry?.audioEl) continue;
      void applyOutputSink(entry.audioEl, '');
      const suppressed = Boolean(isPeerSuppressed?.(peerId));
      if (!suppressed && entry.audioEl.paused && entry.audioEl.srcObject) {
        playAudioElement(entry.audioEl);
      }
    }
    if (isSelfHostMuted?.() || isEffectiveMicMuted?.()) return;
    const pubs = room.localParticipant?.audioTrackPublications
      ? Array.from(room.localParticipant.audioTrackPublications.values())
      : [];
    const pub = pubs.find((p) => p?.track?.mediaStreamTrack || p?.track?.kind === 'audio');
    const mediaTrack = pub?.track?.mediaStreamTrack || null;
    const needsSwap =
      !mediaTrack ||
      mediaTrack.readyState === 'ended' ||
      mediaTrack.muted ||
      (await detectDefaultInputChange(mediaTrack));
    if (!needsSwap || !room || !active || isSelfHostMuted?.() || isEffectiveMicMuted?.()) return;
    if (typeof room.switchActiveDevice === 'function') {
      void Promise.resolve(room.switchActiveDevice('audioinput', 'default'))
        .then(() => updateLocalAnalyser(false))
        .catch(() => {});
    } else {
      void retryMic();
    }
  }

  function reconnectPeer(peerId) {
    const { myPlayerId } = getSessionIds?.() || {};
    if (peerId && peerId === myPlayerId) {
      void retryMic();
      return true;
    }
    if (peerId) {
      const entry = peers.get(peerId);
      if (entry?.audioEl && !isPeerSuppressed?.(peerId) && entry.audioEl.srcObject) {
        playAudioElement(entry.audioEl);
      }
    } else {
      syncSuppression();
    }
    return true;
  }

  return {
    connect,
    disconnect,
    setMuted,
    retryMic,
    syncSuppression,
    syncHostMuted,
    handleDeviceChange,
    reconnectPeer,
    getPeersMap: () => peers,
    isActive: () => active
  };
}
