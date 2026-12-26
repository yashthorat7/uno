import { DEFAULT_ICE_SERVERS, EVENTS, VOICE_MIC_STATES } from '@uno/shared';
import { fetchIceServers } from '@/net/api.js';
import { emitSocket, getSocket } from '@/net/socket.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import {
  createDebouncedDeviceWatcher,
  detectDefaultInputChange,
  setAudioSessionHint
} from './voice/audioRouting.js';
import {
  applyAudioSuppression,
  disposeAudioAnalysis,
  ensureAudioResumed,
  playAudioElement,
  setLocalAnalyserStream,
  startVadLoop
} from './voice/audioVad.js';
import { createLivekitBridge } from './voice/livekitBridge.js';
import {
  getLocalAudioTrack,
  getLocalStream,
  reacquireDefaultMic,
  requestMicStream,
  setLocalStream,
  stopStreamTracks,
  watchMicPermission
} from './voice/micStream.js';
import { createPeerHealthMonitor, derivePeerStatus } from './voice/peerHealth.js';
import { createPeerMesh } from './voice/peerMesh.js';

const LEAVE_GRACE_MS = 40;
const MIC_NO_INPUT_DELAY_MS = 3000;
const ICE_REFRESH_MS = 8 * 60_000;
const TURN_RETRY_FAST_MS = 5_000;
const TURN_RETRY_MS = 15_000;
const VOICE_JOIN_RETRY_MS = 1000;
const MIC_RETRY_BASE_MS = 2000;
const MIC_RETRY_MAX_MS = 15_000;
const NO_INPUT_TX_STALL_CHECKS = 2;
const VOICE_RESET_ACK_TIMEOUT_MS = 1500;
const TOKEN_TIMEOUT_MS = 3500;

let joinSeq = 0;
let pendingLeaveTimer = null;
let micNoInputTimer = null;
let micRecoveryTimer = null;
let iceRefreshTimer = null;
let voiceJoinRetryTimer = null;
let voiceTokenTimer = null;
let turnRetryAttempts = 0;
let micRecoveryAttempt = 0;
let silentTxChecks = 0;
let boundTrack = null;
let joiningTarget = null;
let activeRoomCode = null;
let myPlayerId = null;
let activeMode = null;
let iceConfig = null;
let cachedIceServers = null;
let boundSocket = null;
let unbindEventBus = null;
let unwatchDevices = null;
let unwatchPermission = null;
let visibilityBound = false;
let windowRecoveryBound = false;
let hadLiveMic = false;
let userMutedSelf = false;
let silentRecovering = false;
const deferredStopStreams = new Set();

function hasTurnInServers(servers = []) {
  for (const entry of servers) {
    const urls = Array.isArray(entry?.urls) ? entry.urls : [entry?.urls];
    if (urls.some((u) => /^turns?:/i.test(String(u || '').trim()))) return true;
  }
  return false;
}

function isSelfHostMuted() {
  const { hostMutedIds } = useRoomStore.getState().voice;
  return Boolean(myPlayerId && hostMutedIds?.[myPlayerId]);
}

function isEffectiveMicMuted() {
  return Boolean(useRoomStore.getState().voice.muted || isSelfHostMuted());
}

function isSocketLive() {
  const sock = getSocket();
  return !sock || sock.connected !== false;
}

function deriveMicState(hasMic) {
  const { muted, micError } = useRoomStore.getState().voice;
  if (isSelfHostMuted()) return VOICE_MIC_STATES.HOST_MUTED;
  if (
    micError === VOICE_MIC_STATES.DENIED ||
    micError === VOICE_MIC_STATES.NOT_FOUND ||
    micError === VOICE_MIC_STATES.NO_INPUT ||
    micError === VOICE_MIC_STATES.UNAVAILABLE
  ) {
    return micError;
  }
  if (muted || !hasMic) return VOICE_MIC_STATES.MUTED;
  return VOICE_MIC_STATES.ACTIVE;
}

function trackTxNoInput(connectedPeerIds, hasMic, txActive) {
  if (!hasMic || isEffectiveMicMuted() || connectedPeerIds.length === 0 || txActive === null) {
    silentTxChecks = 0;
    return;
  }
  if (txActive) {
    silentTxChecks = 0;
    if (useRoomStore.getState().voice.micError === 'no_input') {
      useRoomStore.getState().setVoiceState({ micError: null });
    }
    return;
  }
  silentTxChecks += 1;
  if (silentTxChecks > NO_INPUT_TX_STALL_CHECKS) {
    if (useRoomStore.getState().voice.micError !== 'no_input') {
      useRoomStore.getState().setVoiceState({
        micError: 'no_input',
        micPromptDismissed: false
      });
    }
  }
}

function emitVoiceReset(targetId, { relayOnly = false } = {}) {
  if (!targetId) return;
  if (!activeRoomCode || !isSocketLive()) {
    mesh.flushPeerSignals?.(targetId);
    return;
  }
  mesh.holdPeerSignals?.(targetId);
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    if (!activeRoomCode) return;
    mesh.flushPeerSignals?.(targetId);
  }, VOICE_RESET_ACK_TIMEOUT_MS);
  timer.unref?.();
  emitSocket(
    EVENTS.VOICE_RESET,
    { targetId, ...(relayOnly ? { relayOnly: true } : {}) },
    (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!activeRoomCode) return;
      if (res?.ok && Number.isFinite(res.pairGen)) {
        mesh.setPeerPairGen(targetId, res.pairGen);
      }
      mesh.flushPeerSignals?.(targetId);
    }
  );
}

const mesh = createPeerMesh({
  emitSignal: (targetId, payload) => {
    if (!isSocketLive()) return false;
    return emitSocket(EVENTS.VOICE_SIGNAL, { targetId, ...payload });
  },
  getIceConfig: () => iceConfig,
  getSessionIds: () => ({ activeRoomCode, myPlayerId }),
  isPeerHostMuted: (peerId) => Boolean(useRoomStore.getState().voice.hostMutedIds?.[peerId]),
  onPeerStateChange: () => healthMonitor.publishStates(),
  onPeerRebuild: (peerId, opts) => {
    emitVoiceReset(peerId, opts);
  }
});

function shouldExpectAudioFromPeer(peerId) {
  const { speakerMuted, mutedPeers, hostMutedIds, hubStates } = useRoomStore.getState().voice;
  if (speakerMuted || mutedPeers?.[peerId] || hostMutedIds?.[peerId]) return false;
  const hub = hubStates?.[peerId];
  if (!hub || hub.muted) return false;
  if (
    hub.micState === VOICE_MIC_STATES.MUTED ||
    hub.micState === VOICE_MIC_STATES.HOST_MUTED ||
    hub.micState === VOICE_MIC_STATES.DENIED ||
    hub.micState === VOICE_MIC_STATES.NOT_FOUND ||
    hub.micState === VOICE_MIC_STATES.NO_INPUT ||
    hub.micState === VOICE_MIC_STATES.UNAVAILABLE
  ) {
    return false;
  }
  return true;
}

const healthMonitor = createPeerHealthMonitor({
  mesh,
  getLocalAudioTrack,
  getLocalStream,
  isHostMutedSelf: isSelfHostMuted,
  isMutedSelf: isEffectiveMicMuted,
  hasTurnConfigured: () => hasTurnInServers(iceConfig?.iceServers || []),
  shouldExpectAudioFromPeer,
  onEmitHeartbeat: ({ connectedPeerIds, hasMic, txActive, rxFrom, peerStates, transport }) => {
    if (!activeRoomCode || !isSocketLive()) return;
    trackTxNoInput(connectedPeerIds, hasMic, txActive);
    const { muted, micError } = useRoomStore.getState().voice;
    emitSocket(EVENTS.VOICE_HEARTBEAT, {
      connectedPeerIds,
      hasMic,
      muted: Boolean(muted || isSelfHostMuted()),
      micState: deriveMicState(hasMic),
      micError: micError || null,
      txActive: Boolean(txActive),
      rxFrom: rxFrom || [],
      peerStates: peerStates || {},
      transport: transport || 'direct'
    });
  },
  onEmitReset: (targetId, opts) => {
    emitVoiceReset(targetId, opts);
  },
  onEnsureAudioPlaying: (peerId, entry) => {
    const { speakerMuted, mutedPeers, hostMutedIds } = useRoomStore.getState().voice;
    const suppressed = Boolean(speakerMuted || mutedPeers?.[peerId] || hostMutedIds?.[peerId]);
    if (!suppressed && entry.audioEl?.paused && entry.audioEl.srcObject) {
      playAudioElement(entry.audioEl);
    }
  },
  onStatesChange: (peerStates) => {
    useRoomStore.getState().setVoiceState({ peerStates });
  }
});

function clearMicNoInputTimer() {
  if (micNoInputTimer) {
    clearTimeout(micNoInputTimer);
    micNoInputTimer = null;
  }
}

function clearMicRecoveryTimer() {
  if (micRecoveryTimer) {
    clearTimeout(micRecoveryTimer);
    micRecoveryTimer = null;
  }
}

function resetMicRecoveryBackoff() {
  clearMicRecoveryTimer();
  micRecoveryAttempt = 0;
}

function shouldRetryMic() {
  if (!activeRoomCode || isSelfHostMuted() || userMutedSelf) return false;
  const { micError } = useRoomStore.getState().voice;
  return Boolean(hadLiveMic || micError);
}

function scheduleMicRecovery(reason = 'unavailable') {
  if (!shouldRetryMic() || getLocalAudioTrack() || micRecoveryTimer) return;
  const delay = Math.min(MIC_RETRY_MAX_MS, MIC_RETRY_BASE_MS * 2 ** micRecoveryAttempt);
  micRecoveryAttempt += 1;
  micRecoveryTimer = setTimeout(() => {
    micRecoveryTimer = null;
    if (!shouldRetryMic() || getLocalAudioTrack()) return;
    void trySilentMicRecovery(reason);
  }, delay);
  micRecoveryTimer.unref?.();
}

function clearIceRefreshTimer() {
  if (iceRefreshTimer) {
    clearTimeout(iceRefreshTimer);
    iceRefreshTimer = null;
  }
}

function clearVoiceJoinRetryTimer() {
  if (voiceJoinRetryTimer) {
    clearTimeout(voiceJoinRetryTimer);
    voiceJoinRetryTimer = null;
  }
}

function clearVoiceTokenTimer() {
  if (voiceTokenTimer) {
    clearTimeout(voiceTokenTimer);
    voiceTokenTimer = null;
  }
}

const livekitBridge = createLivekitBridge({
  getSessionIds: () => ({ activeRoomCode, myPlayerId }),
  isPeerSuppressed: (peerId) => {
    const { speakerMuted, mutedPeers, hostMutedIds } = useRoomStore.getState().voice;
    return Boolean(speakerMuted || mutedPeers?.[peerId] || hostMutedIds?.[peerId]);
  },
  isSelfHostMuted,
  isEffectiveMicMuted,
  onStateChange: (patch) => {
    if (!activeRoomCode || activeMode !== 'livekit' || !patch) return;
    useRoomStore.getState().setVoiceState(patch);
  },
  onFallback: (reason) => {
    if (!activeRoomCode || activeMode !== 'livekit') return;
    const seq = joinSeq;
    const roomCode = activeRoomCode;
    const playerId = myPlayerId;
    if (isSocketLive()) {
      emitSocket(EVENTS.VOICE_FALLBACK, { reason });
    }
    switchToP2p({ seq, roomCode, playerId });
  }
});

function applyIceServersUpdate(rawIceServers) {
  const prevHadTurn = hasTurnInServers(iceConfig?.iceServers || []);
  if (!activeRoomCode || !Array.isArray(rawIceServers) || rawIceServers.length === 0) {
    return { updated: false, hasTurn: prevHadTurn };
  }
  const nextHasTurn = hasTurnInServers(rawIceServers);
  // never downgrade working turn config to stun-only on a transient refresh failure
  if (prevHadTurn && !nextHasTurn) {
    return { updated: false, hasTurn: true };
  }
  cachedIceServers = rawIceServers;
  iceConfig = { iceServers: rawIceServers };
  useRoomStore.getState().setVoiceState({ hasTurn: nextHasTurn });
  for (const [peerId, entry] of mesh.peers) {
    try {
      entry.pc.setConfiguration?.(
        entry.isRelayOnly ? { ...iceConfig, iceTransportPolicy: 'relay' } : iceConfig
      );
    } catch {
      // ignore browsers rejecting live ice server updates
    }
    if (!prevHadTurn && nextHasTurn && derivePeerStatus(entry) !== 'connected') {
      void mesh.restartPeerIce(peerId, { offererOnly: true });
    }
  }
  return { updated: true, hasTurn: nextHasTurn };
}

function scheduleIceRefresh(hasTurn) {
  clearIceRefreshTimer();
  if (!activeRoomCode) return;
  const delay = hasTurn
    ? ICE_REFRESH_MS
    : turnRetryAttempts === 0
      ? TURN_RETRY_FAST_MS
      : TURN_RETRY_MS;
  iceRefreshTimer = setTimeout(async () => {
    iceRefreshTimer = null;
    if (!activeRoomCode) return;
    const prevHadTurn = hasTurnInServers(iceConfig?.iceServers || []);
    const servers = await fetchIceServers();
    if (!activeRoomCode) return;
    const { updated, hasTurn: nextHasTurn } = applyIceServersUpdate(servers);
    if (!updated) {
      if (prevHadTurn && Array.isArray(servers) && servers.length > 0) {
        turnRetryAttempts += 1;
      }
      scheduleIceRefresh(nextHasTurn);
      return;
    }
    turnRetryAttempts = nextHasTurn ? 0 : turnRetryAttempts + 1;
    scheduleIceRefresh(nextHasTurn);
  }, delay);
  iceRefreshTimer.unref?.();
}

function unbindLocalTrackEvents() {
  clearMicNoInputTimer();
  if (!boundTrack) return;
  if (boundTrack.onended === handleTrackEnded) boundTrack.onended = null;
  if (boundTrack.onmute === handleTrackMuted) boundTrack.onmute = null;
  if (boundTrack.onunmute === handleTrackUnmuted) boundTrack.onunmute = null;
  boundTrack = null;
}

async function trySilentMicRecovery(reason = 'unavailable') {
  if (!activeRoomCode || silentRecovering || isSelfHostMuted() || userMutedSelf) return false;
  silentRecovering = true;
  clearMicRecoveryTimer();
  try {
    bindLocalMicStream(null);
    const acquired = await requestMicStream(isSelfHostMuted());
    if (!acquired?.track || !activeRoomCode || isSelfHostMuted() || userMutedSelf) {
      stopStreamTracks(acquired?.stream);
      setAudioSessionHint('ambient');
      if (activeRoomCode && !isSelfHostMuted() && !userMutedSelf) {
        const err = acquired?.error || reason;
        useRoomStore.getState().setVoiceState({
          muted: true,
          micError: err,
          micPromptDismissed: false
        });
        // avoid hammering getUserMedia when user explicitly blocked permission
        if (err !== 'denied') scheduleMicRecovery(err);
      }
      return false;
    }
    hadLiveMic = true;
    resetMicRecoveryBackoff();
    setAudioSessionHint('play-and-record');
    useRoomStore.getState().setVoiceState({ muted: false });
    bindLocalMicStream(acquired.stream);
    await mesh.attachLocalTrackToPeers(acquired.track, getLocalStream());
    if (acquired.track.muted && !isEffectiveMicMuted()) {
      scheduleNoInputCheck(acquired.track, { allowRetry: false });
    } else {
      useRoomStore.getState().setVoiceState({ micError: null });
    }
    return true;
  } finally {
    silentRecovering = false;
  }
}

async function hotSwapDefaultMic() {
  if (!activeRoomCode || activeMode !== 'p2p' || isSelfHostMuted() || userMutedSelf) return false;
  const acquired = await reacquireDefaultMic(false);
  if (
    !acquired?.track ||
    !activeRoomCode ||
    activeMode !== 'p2p' ||
    isSelfHostMuted() ||
    userMutedSelf
  ) {
    stopStreamTracks(acquired?.stream);
    return false;
  }
  hadLiveMic = true;
  resetMicRecoveryBackoff();
  setAudioSessionHint('play-and-record');
  bindLocalMicStream(acquired.stream);
  await mesh.attachLocalTrackToPeers(acquired.track, getLocalStream());
  applyAudioSuppression(mesh.peers);
  if (acquired.track.muted && !isEffectiveMicMuted()) {
    scheduleNoInputCheck(acquired.track, { allowRetry: false });
  } else {
    useRoomStore.getState().setVoiceState({ micError: null });
  }
  return true;
}

function handleTrackEnded() {
  if (!activeRoomCode) return;
  const wasMuted = isEffectiveMicMuted();
  bindLocalMicStream(null);
  if (!wasMuted) {
    useRoomStore.getState().setVoiceState({ muted: true });
    void trySilentMicRecovery('unavailable');
  }
}

function scheduleNoInputCheck(track, { allowRetry = true } = {}) {
  clearMicNoInputTimer();
  micNoInputTimer = setTimeout(() => {
    micNoInputTimer = null;
    if (!activeRoomCode || boundTrack !== track) return;
    if (!isEffectiveMicMuted() && track.muted) {
      if (allowRetry) {
        void trySilentMicRecovery('no_input');
        return;
      }
      useRoomStore.getState().setVoiceState({
        micError: 'no_input',
        micPromptDismissed: false
      });
    }
  }, MIC_NO_INPUT_DELAY_MS);
}

function handleTrackMuted() {
  if (!activeRoomCode || !boundTrack || isEffectiveMicMuted()) return;
  scheduleNoInputCheck(boundTrack, { allowRetry: true });
}

function handleTrackUnmuted() {
  clearMicNoInputTimer();
  if (useRoomStore.getState().voice.micError === 'no_input') {
    useRoomStore.getState().setVoiceState({ micError: null });
  }
}

function bindLocalTrackEvents(track) {
  unbindLocalTrackEvents();
  if (!track) return;
  boundTrack = track;
  track.onended = handleTrackEnded;
  track.onmute = handleTrackMuted;
  track.onunmute = handleTrackUnmuted;
  if (track.muted && !isEffectiveMicMuted()) {
    scheduleNoInputCheck(track, { allowRetry: true });
  }
}

function bindLocalMicStream(stream) {
  if (setLocalStream(stream)) {
    setLocalAnalyserStream(getLocalStream());
  }
  const track = getLocalAudioTrack();
  if (track) track.enabled = !isEffectiveMicMuted();
  bindLocalTrackEvents(track);
}

function handlePeersMessage(payload) {
  if (activeMode !== 'p2p') return;
  mesh.syncPeers(payload?.peers, payload?.epochs || null);
  healthMonitor.publishStates();
}

function handlePeerSignalMessage(payload) {
  if (activeMode !== 'p2p') return;
  return mesh.handleSignal(payload);
}

function handlePeerResetMessage(payload) {
  if (activeMode !== 'p2p') return;
  const senderId = payload?.senderId;
  if (!activeRoomCode || !senderId || senderId === myPlayerId) return;
  if (Number.isFinite(payload?.pairGen) && !mesh.setPeerPairGen(senderId, payload.pairGen)) {
    return;
  }
  const existing = mesh.peers.get(senderId);
  if (payload?.reason === 'audit') {
    if (existing && derivePeerStatus(existing) === 'connected') {
      healthMonitor.emitHeartbeatNow();
      return;
    }
    const isOfferer = String(myPlayerId || '') < String(senderId);
    const isBroken =
      !existing ||
      existing.pc.iceConnectionState === 'failed' ||
      existing.pc.iceConnectionState === 'closed' ||
      existing.pc.connectionState === 'failed' ||
      existing.pc.connectionState === 'closed';
    if (!isOfferer && !isBroken) return;
  }
  mesh.rebuildPeer(senderId, {
    force: payload?.reason !== 'audit',
    relayOnly: Boolean(payload?.relayOnly),
    pairGen: payload?.pairGen
  });
  healthMonitor.publishStates();
}

function handleVoiceStateMessage(payload) {
  if (!activeRoomCode || activeMode !== 'p2p') return;
  useRoomStore.getState().setVoiceState({ hubStates: payload?.states || {} });
}

function handleVoiceModeMessage(payload) {
  if (!activeRoomCode || payload?.mode !== 'p2p' || activeMode === 'p2p') return;
  switchToP2p({ seq: joinSeq, roomCode: activeRoomCode, playerId: myPlayerId });
}

function emitVoiceJoinAndSync({ allowRetry = true } = {}) {
  if (!activeRoomCode || activeMode !== 'p2p') return;
  clearVoiceJoinRetryTimer();
  bindSocketListeners();
  emitSocket(EVENTS.VOICE_JOIN, { roomCode: activeRoomCode }, (res) => {
    if (!activeRoomCode || activeMode !== 'p2p') return;
    if (!res?.ok) {
      if (allowRetry && !voiceJoinRetryTimer) {
        voiceJoinRetryTimer = setTimeout(() => {
          voiceJoinRetryTimer = null;
          emitVoiceJoinAndSync({ allowRetry: false });
        }, VOICE_JOIN_RETRY_MS);
        voiceJoinRetryTimer.unref?.();
      }
      return;
    }
    mesh.syncPeers(res.peers, res.epochs || null);
    healthMonitor.publishStates();
  });
}

function handleRoomJoined(payload) {
  if (!activeRoomCode) return;
  if (payload?.code && payload.code !== activeRoomCode) return;
  if (activeMode === 'p2p') {
    emitVoiceJoinAndSync();
  }
}

function handleSocketDisconnected() {
  if (!activeRoomCode || activeMode !== 'p2p') return;
  healthMonitor.publishStates();
}

function unbindSocketListeners() {
  if (boundSocket) {
    boundSocket.off(EVENTS.VOICE_PEERS, handlePeersMessage);
    boundSocket.off(EVENTS.VOICE_SIGNAL, handlePeerSignalMessage);
    boundSocket.off(EVENTS.VOICE_RESET, handlePeerResetMessage);
    boundSocket.off(EVENTS.VOICE_STATE, handleVoiceStateMessage);
    boundSocket.off(EVENTS.VOICE_MODE, handleVoiceModeMessage);
    boundSocket = null;
  }
  if (unbindEventBus) {
    unbindEventBus();
    unbindEventBus = null;
  }
}

function bindSocketListeners() {
  const socket = getSocket();
  if (socket && boundSocket !== socket) {
    if (boundSocket) {
      boundSocket.off(EVENTS.VOICE_PEERS, handlePeersMessage);
      boundSocket.off(EVENTS.VOICE_SIGNAL, handlePeerSignalMessage);
      boundSocket.off(EVENTS.VOICE_RESET, handlePeerResetMessage);
      boundSocket.off(EVENTS.VOICE_STATE, handleVoiceStateMessage);
      boundSocket.off(EVENTS.VOICE_MODE, handleVoiceModeMessage);
    }
    boundSocket = socket;
    socket.on(EVENTS.VOICE_PEERS, handlePeersMessage);
    socket.on(EVENTS.VOICE_SIGNAL, handlePeerSignalMessage);
    socket.on(EVENTS.VOICE_RESET, handlePeerResetMessage);
    socket.on(EVENTS.VOICE_STATE, handleVoiceStateMessage);
    socket.on(EVENTS.VOICE_MODE, handleVoiceModeMessage);
  }
  if (!unbindEventBus) {
    const offJoined = eventBus.on('socket:room_joined', handleRoomJoined);
    const offDisc = eventBus.on('socket:disconnected', handleSocketDisconnected);
    const offConn = eventBus.on('socket:connected', () => {
      bindSocketListeners();
      handleForegroundRecovery();
    });
    unbindEventBus = () => {
      offJoined();
      offDisc();
      offConn();
    };
  }
}

function bindEnvironmentWatchers() {
  if (!unwatchDevices) {
    unwatchDevices = createDebouncedDeviceWatcher(() => {
      if (!activeRoomCode) return;
      if (activeMode === 'livekit') {
        ensureAudioResumed(livekitBridge.getPeersMap());
        void livekitBridge.handleDeviceChange?.();
        if (!isSelfHostMuted() && !userMutedSelf) {
          const { micError } = useRoomStore.getState().voice;
          if (micError) void livekitBridge.retryMic();
        }
        return;
      }
      if (activeMode !== 'p2p') return;
      ensureAudioResumed(mesh.peers);
      applyAudioSuppression(mesh.peers);
      if (isSelfHostMuted() || userMutedSelf || isEffectiveMicMuted()) return;
      const track = getLocalAudioTrack();
      if (!track || track.muted || track.readyState === 'ended') {
        resetMicRecoveryBackoff();
        void trySilentMicRecovery('unavailable');
        return;
      }
      void detectDefaultInputChange(track).then((changed) => {
        if (changed) void hotSwapDefaultMic();
      });
    });
  }
  if (!unwatchPermission) {
    unwatchPermission = watchMicPermission(() => {
      if (!activeRoomCode || isSelfHostMuted() || userMutedSelf) return;
      if (activeMode === 'livekit') {
        const { micError } = useRoomStore.getState().voice;
        if (micError === 'denied' || micError === 'unavailable') void livekitBridge.retryMic();
        return;
      }
      if (activeMode !== 'p2p') return;
      const { micError } = useRoomStore.getState().voice;
      if ((micError === 'denied' || micError === 'unavailable') && !getLocalAudioTrack()) {
        resetMicRecoveryBackoff();
        void retryVoiceMic();
      }
    });
  }
  if (typeof document !== 'undefined' && !visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', handleVisibilityCheck);
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.addEventListener === 'function' &&
    !windowRecoveryBound
  ) {
    windowRecoveryBound = true;
    window.addEventListener('online', handleForegroundRecovery);
    window.addEventListener('pageshow', handleForegroundRecovery);
    window.addEventListener('focus', handleForegroundRecovery);
  }
}

function unbindEnvironmentWatchers() {
  if (unwatchDevices) {
    unwatchDevices();
    unwatchDevices = null;
  }
  if (unwatchPermission) {
    unwatchPermission();
    unwatchPermission = null;
  }
  if (typeof document !== 'undefined' && visibilityBound) {
    visibilityBound = false;
    document.removeEventListener('visibilitychange', handleVisibilityCheck);
  }
  if (typeof window !== 'undefined' && windowRecoveryBound) {
    windowRecoveryBound = false;
    window.removeEventListener?.('online', handleForegroundRecovery);
    window.removeEventListener?.('pageshow', handleForegroundRecovery);
    window.removeEventListener?.('focus', handleForegroundRecovery);
  }
}

function handleForegroundRecovery() {
  if (!activeRoomCode) return;
  if (activeMode === 'livekit') {
    ensureAudioResumed(livekitBridge.getPeersMap());
    livekitBridge.syncSuppression();
    return;
  }
  if (activeMode !== 'p2p') return;
  ensureAudioResumed(mesh.peers);
  if (shouldRetryMic() && !getLocalAudioTrack()) {
    resetMicRecoveryBackoff();
    void trySilentMicRecovery('unavailable');
  }
  emitVoiceJoinAndSync();
  healthMonitor.runCheck();
  healthMonitor.emitHeartbeatNow();
}

function handleVisibilityCheck() {
  if (typeof document !== 'undefined' && document.hidden) return;
  handleForegroundRecovery();
}

function teardownVoiceSession({ clearDeferred = true } = {}) {
  if (pendingLeaveTimer) {
    clearTimeout(pendingLeaveTimer);
    pendingLeaveTimer = null;
  }
  clearIceRefreshTimer();
  clearVoiceJoinRetryTimer();
  clearVoiceTokenTimer();
  resetMicRecoveryBackoff();
  turnRetryAttempts = 0;
  silentTxChecks = 0;
  unbindEnvironmentWatchers();

  const hadRoom = Boolean(activeRoomCode);
  const prevMode = activeMode;
  joiningTarget = null;
  activeRoomCode = null;
  myPlayerId = null;
  activeMode = null;
  hadLiveMic = false;
  userMutedSelf = false;
  silentRecovering = false;

  livekitBridge.disconnect();
  healthMonitor.stop();
  unbindSocketListeners();
  if (hadRoom && prevMode === 'p2p') emitSocket(EVENTS.VOICE_LEAVE);

  mesh.closeAll();
  bindLocalMicStream(null);
  setAudioSessionHint('ambient');
  if (clearDeferred) {
    for (const stream of deferredStopStreams) {
      if (stream !== getLocalStream()) stopStreamTracks(stream);
    }
    deferredStopStreams.clear();
  }
  disposeAudioAnalysis();
  useRoomStore.getState().setVoiceState({
    connected: false,
    joining: false,
    speakers: {},
    peerStates: {},
    hubStates: {},
    hasTurn: null,
    voiceMode: null
  });
}

export async function leaveVoiceRoom({ immediate = false } = {}) {
  joinSeq++;
  if (pendingLeaveTimer) {
    clearTimeout(pendingLeaveTimer);
    pendingLeaveTimer = null;
  }
  if (immediate || typeof window === 'undefined') {
    teardownVoiceSession();
    return;
  }
  // brief grace survives StrictMode remounts
  pendingLeaveTimer = setTimeout(() => {
    pendingLeaveTimer = null;
    teardownVoiceSession();
  }, LEAVE_GRACE_MS);
}

export async function setVoiceMuted(muted) {
  if (!muted && isSelfHostMuted()) return false;
  userMutedSelf = Boolean(muted);
  if (userMutedSelf) resetMicRecoveryBackoff();
  if (activeMode === 'livekit') {
    const res = await livekitBridge.setMuted(Boolean(muted || isSelfHostMuted()));
    return Boolean(res?.ok);
  }
  const effectiveMuted = Boolean(muted || isSelfHostMuted());
  let track = getLocalAudioTrack();
  if (!effectiveMuted && !track && activeRoomCode) {
    const acquired = await requestMicStream(false);
    if (!acquired?.track || !activeRoomCode || isSelfHostMuted()) {
      stopStreamTracks(acquired?.stream);
      setAudioSessionHint('ambient');
      const err = acquired?.error || 'denied';
      useRoomStore.getState().setVoiceState({
        muted: true,
        micError: err,
        micPromptDismissed: false
      });
      if (err !== 'denied') scheduleMicRecovery(err);
      return false;
    }
    hadLiveMic = true;
    resetMicRecoveryBackoff();
    setAudioSessionHint('play-and-record');
    bindLocalMicStream(acquired.stream);
    await mesh.attachLocalTrackToPeers(acquired.track, getLocalStream());
    applyAudioSuppression(mesh.peers);
    useRoomStore.getState().setVoiceState({
      muted: false,
      micError: acquired.track.muted ? 'no_input' : null,
      micPromptDismissed: false
    });
    return true;
  }
  if (track) {
    track.enabled = !effectiveMuted;
    setAudioSessionHint(effectiveMuted ? 'ambient' : 'play-and-record');
    if (!effectiveMuted) {
      if (track.muted) {
        scheduleNoInputCheck(track, { allowRetry: true });
      } else {
        useRoomStore.getState().setVoiceState({ micError: null });
      }
    }
    return true;
  }
  if (effectiveMuted) setAudioSessionHint('ambient');
  return Boolean(muted);
}

export async function retryVoiceMic() {
  if (!activeRoomCode || isSelfHostMuted()) return false;
  userMutedSelf = false;
  resetMicRecoveryBackoff();
  if (activeMode === 'livekit') {
    const res = await livekitBridge.retryMic();
    return Boolean(res?.ok);
  }
  const existing = getLocalAudioTrack();
  if (existing?.muted) {
    bindLocalMicStream(null);
  }
  const acquired = await requestMicStream(false);
  if (!acquired?.track || !activeRoomCode) {
    stopStreamTracks(acquired?.stream);
    setAudioSessionHint('ambient');
    const err = acquired?.error || 'denied';
    useRoomStore.getState().setVoiceState({
      muted: true,
      micError: err,
      micPromptDismissed: false
    });
    if (err !== 'denied') scheduleMicRecovery(err);
    return false;
  }
  hadLiveMic = true;
  resetMicRecoveryBackoff();
  setAudioSessionHint('play-and-record');
  bindLocalMicStream(acquired.stream);
  await mesh.attachLocalTrackToPeers(acquired.track, getLocalStream());
  if (acquired.track.muted) {
    useRoomStore.getState().setVoiceState({
      muted: false,
      micError: 'no_input',
      micPromptDismissed: false
    });
    return false;
  }
  useRoomStore.getState().setVoiceState({
    muted: false,
    micError: null,
    micPromptDismissed: false
  });
  return true;
}

export function syncSpeakerSuppression() {
  if (activeMode === 'livekit') {
    livekitBridge.syncSuppression();
    return;
  }
  applyAudioSuppression(mesh.peers);
}

export function syncHostMuted(hostMutedIds = {}) {
  if (activeMode === 'livekit') {
    if (isSelfHostMuted()) {
      const prevErr = useRoomStore.getState().voice.micError;
      if (prevErr) useRoomStore.getState().setVoiceState({ micError: null });
    }
    livekitBridge.syncHostMuted();
    return;
  }
  const track = getLocalAudioTrack();
  if (track) {
    track.enabled = !isEffectiveMicMuted();
  }
  if (isSelfHostMuted()) {
    clearMicNoInputTimer();
    setAudioSessionHint('ambient');
    const prevErr = useRoomStore.getState().voice.micError;
    if (prevErr) useRoomStore.getState().setVoiceState({ micError: null });
  }
  applyAudioSuppression(mesh.peers);
  if (hostMutedIds && Object.keys(hostMutedIds).length > 0 && activeRoomCode) {
    healthMonitor.publishStates();
  }
}

export function runVoiceHealthCheckNow() {
  if (!activeRoomCode || activeMode !== 'p2p') return;
  healthMonitor.runCheck();
}

export function reconnectPeer(peerId) {
  if (!activeRoomCode || !peerId) return false;
  if (activeMode === 'livekit') {
    return livekitBridge.reconnectPeer(peerId);
  }
  if (activeMode !== 'p2p') return false;
  if (peerId === myPlayerId) {
    void retryVoiceMic();
    emitVoiceJoinAndSync();
    healthMonitor.runCheck();
    return true;
  }
  const existing = mesh.peers.get(peerId);
  const hasTurn = hasTurnInServers(iceConfig?.iceServers || []);
  const relayOnly = hasTurn && !existing?.isRelayOnly;
  if (isSocketLive()) mesh.holdPeerSignals?.(peerId);
  mesh.rebuildPeer(peerId, { force: true, relayOnly });
  emitVoiceReset(peerId, { relayOnly });
  healthMonitor.publishStates();
  return true;
}

function getActivePeersMap() {
  return activeMode === 'livekit' ? livekitBridge.getPeersMap() : mesh.peers;
}

async function startP2pVoice({ seq, roomCode, playerId }) {
  if (seq !== joinSeq || activeRoomCode !== roomCode || activeMode === 'p2p') return;
  clearVoiceTokenTimer();
  livekitBridge.disconnect();
  activeMode = 'p2p';
  const initialMuted = Boolean(
    useRoomStore.getState().voice.muted || useRoomStore.getState().voice.hostMutedIds?.[playerId]
  );
  userMutedSelf = Boolean(useRoomStore.getState().voice.muted);
  setAudioSessionHint(initialMuted ? 'ambient' : 'play-and-record');
  const initialIceServers =
    Array.isArray(cachedIceServers) && cachedIceServers.length > 0
      ? cachedIceServers
      : [...DEFAULT_ICE_SERVERS];
  const initialHasTurn = hasTurnInServers(initialIceServers);

  iceConfig = { iceServers: initialIceServers };
  emitVoiceJoinAndSync();
  bindEnvironmentWatchers();
  startVadLoop(() => ({ myPlayerId, peers: getActivePeersMap() }));
  healthMonitor.start();
  scheduleIceRefresh(initialHasTurn);

  useRoomStore.getState().setVoiceState({
    connected: true,
    joining: false,
    hasTurn: initialHasTurn,
    voiceMode: 'p2p'
  });

  if (initialMuted) {
    void fetchIceServers().then((rawIceServers) => {
      if (seq !== joinSeq || activeRoomCode !== roomCode || activeMode !== 'p2p') return;
      const { updated, hasTurn: nextHasTurn } = applyIceServersUpdate(rawIceServers);
      if (updated) scheduleIceRefresh(nextHasTurn);
    });
    return;
  }

  const micPromise = requestMicStream(initialMuted);
  void fetchIceServers().then((rawIceServers) => {
    if (seq !== joinSeq || activeRoomCode !== roomCode || activeMode !== 'p2p') return;
    const { updated, hasTurn: nextHasTurn } = applyIceServersUpdate(rawIceServers);
    if (updated) scheduleIceRefresh(nextHasTurn);
  });

  const mic = await micPromise;
  if (seq !== joinSeq || activeRoomCode !== roomCode || activeMode !== 'p2p') {
    if (mic?.stream && mic.stream !== getLocalStream()) {
      if (!activeRoomCode && !joiningTarget && !pendingLeaveTimer) {
        stopStreamTracks(mic.stream);
      } else {
        deferredStopStreams.add(mic.stream);
      }
    }
    return;
  }
  deferredStopStreams.delete(mic?.stream);

  bindLocalMicStream(mic?.stream || null);
  const hasMic = Boolean(mic?.track);
  if (hasMic) {
    hadLiveMic = true;
    resetMicRecoveryBackoff();
    await mesh.attachLocalTrackToPeers(mic.track, getLocalStream());
    // re-apply audio playback after OS mic permission switches mobile audio session
    applyAudioSuppression(mesh.peers);
  } else if (!initialMuted && !isSelfHostMuted() && mic?.error && mic.error !== 'denied') {
    scheduleMicRecovery(mic.error);
  }

  const hostMutedSelf = isSelfHostMuted();
  useRoomStore.getState().setVoiceState({
    connected: true,
    joining: false,
    muted: hasMic ? Boolean(useRoomStore.getState().voice.muted) : true,
    micError: hasMic || initialMuted || hostMutedSelf ? null : mic?.error || 'denied',
    micPromptDismissed: false
  });
}

function switchToP2p({ seq, roomCode, playerId }) {
  if (seq !== joinSeq || activeRoomCode !== roomCode || activeMode === 'p2p') return;
  livekitBridge.disconnect();
  useRoomStore.getState().setVoiceState({
    peerStates: {},
    hubStates: {},
    speakers: {},
    voiceMode: 'p2p'
  });
  void startP2pVoice({ seq, roomCode, playerId });
}

function startLivekitVoice({ seq, roomCode, playerId, url, token }) {
  if (seq !== joinSeq || activeRoomCode !== roomCode) return;
  clearVoiceTokenTimer();
  activeMode = 'livekit';
  const initialMuted = Boolean(
    useRoomStore.getState().voice.muted || useRoomStore.getState().voice.hostMutedIds?.[playerId]
  );
  setAudioSessionHint(initialMuted ? 'ambient' : 'play-and-record');
  bindEnvironmentWatchers();
  startVadLoop(() => ({ myPlayerId, peers: getActivePeersMap() }));
  useRoomStore.getState().setVoiceState({
    connected: false,
    joining: true,
    hasTurn: null,
    voiceMode: 'livekit'
  });
  void livekitBridge.connect({ url, token, initialMuted });
}

export async function joinVoiceRoom({ roomCode, playerId }) {
  if (pendingLeaveTimer) {
    clearTimeout(pendingLeaveTimer);
    pendingLeaveTimer = null;
  }

  if (activeRoomCode === roomCode && myPlayerId === playerId) {
    // avoid duplicate voice:join on StrictMode double-mount over the same socket
    if (!boundSocket || boundSocket !== getSocket()) {
      bindSocketListeners();
      if (activeMode === 'p2p') emitVoiceJoinAndSync();
    }
    bindEnvironmentWatchers();
    startVadLoop(() => ({ myPlayerId, peers: getActivePeersMap() }));
    if (activeMode === 'p2p') healthMonitor.start();
    return;
  }

  const samePendingTarget =
    joiningTarget?.roomCode === roomCode && joiningTarget?.playerId === playerId;
  const seq = ++joinSeq;
  teardownVoiceSession({ clearDeferred: !samePendingTarget });
  joiningTarget = null;
  activeRoomCode = roomCode;
  myPlayerId = playerId;

  bindSocketListeners();
  let settled = false;
  clearVoiceTokenTimer();
  voiceTokenTimer = setTimeout(() => {
    if (settled || seq !== joinSeq || activeRoomCode !== roomCode) return;
    settled = true;
    voiceTokenTimer = null;
    void startP2pVoice({ seq, roomCode, playerId });
  }, TOKEN_TIMEOUT_MS);
  voiceTokenTimer.unref?.();

  let p2pPromise = null;
  emitSocket(EVENTS.VOICE_TOKEN, { roomCode }, (res) => {
    if (settled || seq !== joinSeq || activeRoomCode !== roomCode) return;
    settled = true;
    clearVoiceTokenTimer();
    if (res?.ok && res.mode === 'livekit' && res.url && res.token) {
      startLivekitVoice({ seq, roomCode, playerId, url: res.url, token: res.token });
      return;
    }
    p2pPromise = startP2pVoice({ seq, roomCode, playerId });
  });
  if (p2pPromise) await p2pPromise;
}
