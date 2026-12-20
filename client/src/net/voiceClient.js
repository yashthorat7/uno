import { DEFAULT_ICE_SERVERS, EVENTS } from '@uno/shared';
import { fetchIceServers } from '@/net/api.js';
import { emitSocket, getSocket } from '@/net/socket.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import {
  applyAudioSuppression,
  disposeAudioAnalysis,
  playAudioElement,
  setLocalAnalyserStream,
  startVadLoop
} from './voice/audioVad.js';
import {
  getLocalAudioTrack,
  getLocalStream,
  requestMicStream,
  setLocalStream,
  stopStreamTracks,
  watchAudioDevices,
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

let joinSeq = 0;
let pendingLeaveTimer = null;
let micNoInputTimer = null;
let iceRefreshTimer = null;
let voiceJoinRetryTimer = null;
let turnRetryAttempts = 0;
let boundTrack = null;
let joiningTarget = null;
let activeRoomCode = null;
let myPlayerId = null;
let iceConfig = null;
let boundSocket = null;
let unbindEventBus = null;
let unwatchDevices = null;
let unwatchPermission = null;
let visibilityBound = false;
let hadLiveMic = false;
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

const mesh = createPeerMesh({
  emitSignal: (targetId, payload) => {
    if (!isSocketLive()) return false;
    return emitSocket(EVENTS.VOICE_SIGNAL, { targetId, ...payload });
  },
  getIceConfig: () => iceConfig,
  getSessionIds: () => ({ activeRoomCode, myPlayerId }),
  isPeerHostMuted: (peerId) => Boolean(useRoomStore.getState().voice.hostMutedIds?.[peerId]),
  onPeerStateChange: () => healthMonitor.publishStates(),
  onPeerRebuild: (peerId) => {
    if (!activeRoomCode || !peerId || !isSocketLive()) return;
    emitSocket(EVENTS.VOICE_RESET, { targetId: peerId });
  }
});

const healthMonitor = createPeerHealthMonitor({
  mesh,
  getLocalAudioTrack,
  getLocalStream,
  isHostMutedSelf: isSelfHostMuted,
  onEmitHeartbeat: ({ connectedPeerIds, hasMic }) => {
    if (!activeRoomCode || !isSocketLive()) return;
    emitSocket(EVENTS.VOICE_HEARTBEAT, { connectedPeerIds, hasMic });
  },
  onEmitReset: (targetId) => {
    if (!activeRoomCode || !targetId || !isSocketLive()) return;
    emitSocket(EVENTS.VOICE_RESET, { targetId });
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
    if (!activeRoomCode || !Array.isArray(servers) || servers.length === 0) {
      scheduleIceRefresh(prevHadTurn);
      return;
    }
    const nextHasTurn = hasTurnInServers(servers);
    // never downgrade working turn config to stun-only on a transient refresh failure
    if (prevHadTurn && !nextHasTurn) {
      turnRetryAttempts += 1;
      scheduleIceRefresh(true);
      return;
    }
    turnRetryAttempts = nextHasTurn ? 0 : turnRetryAttempts + 1;
    iceConfig = { iceServers: servers };
    useRoomStore.getState().setVoiceState({ hasTurn: nextHasTurn });
    for (const [peerId, entry] of mesh.peers) {
      try {
        entry.pc.setConfiguration?.(iceConfig);
      } catch {
        // ignore browsers rejecting live ice server updates
      }
      if (!prevHadTurn && nextHasTurn && derivePeerStatus(entry) !== 'connected') {
        void mesh.restartPeerIce(peerId);
      }
    }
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
  if (!activeRoomCode || silentRecovering || isSelfHostMuted()) return false;
  silentRecovering = true;
  try {
    bindLocalMicStream(null);
    const acquired = await requestMicStream(isSelfHostMuted());
    if (!acquired?.track || !activeRoomCode || isSelfHostMuted()) {
      stopStreamTracks(acquired?.stream);
      if (!isSelfHostMuted()) {
        useRoomStore.getState().setVoiceState({
          muted: true,
          micError: acquired?.error || reason,
          micPromptDismissed: false
        });
      }
      return false;
    }
    hadLiveMic = true;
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
  mesh.syncPeers(payload?.peers, payload?.epochs || null);
  healthMonitor.publishStates();
}

function handlePeerResetMessage(payload) {
  const senderId = payload?.senderId;
  if (!activeRoomCode || !senderId || senderId === myPlayerId) return;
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
  mesh.rebuildPeer(senderId);
  healthMonitor.publishStates();
}

function emitVoiceJoinAndSync({ allowRetry = true } = {}) {
  if (!activeRoomCode) return;
  clearVoiceJoinRetryTimer();
  bindSocketListeners();
  emitSocket(EVENTS.VOICE_JOIN, { roomCode: activeRoomCode }, (res) => {
    if (!activeRoomCode) return;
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
  emitVoiceJoinAndSync();
}

function handleSocketDisconnected() {
  if (!activeRoomCode) return;
  healthMonitor.publishStates();
}

function unbindSocketListeners() {
  if (boundSocket) {
    boundSocket.off(EVENTS.VOICE_PEERS, handlePeersMessage);
    boundSocket.off(EVENTS.VOICE_SIGNAL, mesh.handleSignal);
    boundSocket.off(EVENTS.VOICE_RESET, handlePeerResetMessage);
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
      boundSocket.off(EVENTS.VOICE_SIGNAL, mesh.handleSignal);
      boundSocket.off(EVENTS.VOICE_RESET, handlePeerResetMessage);
    }
    boundSocket = socket;
    socket.on(EVENTS.VOICE_PEERS, handlePeersMessage);
    socket.on(EVENTS.VOICE_SIGNAL, mesh.handleSignal);
    socket.on(EVENTS.VOICE_RESET, handlePeerResetMessage);
  }
  if (!unbindEventBus) {
    const offJoined = eventBus.on('socket:room_joined', handleRoomJoined);
    const offDisc = eventBus.on('socket:disconnected', handleSocketDisconnected);
    const offConn = eventBus.on('socket:connected', () => bindSocketListeners());
    unbindEventBus = () => {
      offJoined();
      offDisc();
      offConn();
    };
  }
}

function bindEnvironmentWatchers() {
  if (!unwatchDevices) {
    unwatchDevices = watchAudioDevices(() => {
      if (!activeRoomCode || isEffectiveMicMuted()) return;
      const track = getLocalAudioTrack();
      if (!track || track.muted) {
        void trySilentMicRecovery('unavailable');
      }
    });
  }
  if (!unwatchPermission) {
    unwatchPermission = watchMicPermission(() => {
      if (!activeRoomCode || isSelfHostMuted()) return;
      const { micError } = useRoomStore.getState().voice;
      if (micError === 'denied' && !getLocalAudioTrack()) {
        void retryVoiceMic();
      }
    });
  }
  if (typeof document !== 'undefined' && !visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', handleVisibilityCheck);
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
}

function handleVisibilityCheck() {
  if (typeof document !== 'undefined' && document.hidden) return;
  if (!activeRoomCode) return;
  if (hadLiveMic && !isEffectiveMicMuted() && !getLocalAudioTrack()) {
    void trySilentMicRecovery('unavailable');
  }
  healthMonitor.runCheck();
}

function teardownVoiceSession({ clearDeferred = true } = {}) {
  if (pendingLeaveTimer) {
    clearTimeout(pendingLeaveTimer);
    pendingLeaveTimer = null;
  }
  clearIceRefreshTimer();
  clearVoiceJoinRetryTimer();
  turnRetryAttempts = 0;
  unbindEnvironmentWatchers();

  const hadRoom = Boolean(activeRoomCode);
  joiningTarget = null;
  activeRoomCode = null;
  myPlayerId = null;
  hadLiveMic = false;
  silentRecovering = false;

  healthMonitor.stop();
  unbindSocketListeners();
  if (hadRoom) emitSocket(EVENTS.VOICE_LEAVE);

  mesh.closeAll();
  bindLocalMicStream(null);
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
    hasTurn: null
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
  const effectiveMuted = Boolean(muted || isSelfHostMuted());
  let track = getLocalAudioTrack();
  if (!effectiveMuted && !track && activeRoomCode) {
    const acquired = await requestMicStream(false);
    if (!acquired?.track || !activeRoomCode || isSelfHostMuted()) {
      stopStreamTracks(acquired?.stream);
      useRoomStore.getState().setVoiceState({
        muted: true,
        micError: acquired?.error || 'denied',
        micPromptDismissed: false
      });
      return false;
    }
    hadLiveMic = true;
    bindLocalMicStream(acquired.stream);
    await mesh.attachLocalTrackToPeers(acquired.track, getLocalStream());
    useRoomStore.getState().setVoiceState({
      muted: false,
      micError: acquired.track.muted ? 'no_input' : null,
      micPromptDismissed: false
    });
    return true;
  }
  if (track) {
    track.enabled = !effectiveMuted;
    if (!effectiveMuted) {
      if (track.muted) {
        scheduleNoInputCheck(track, { allowRetry: true });
      } else {
        useRoomStore.getState().setVoiceState({ micError: null });
      }
    }
    return true;
  }
  return Boolean(muted);
}

export async function retryVoiceMic() {
  if (!activeRoomCode || isSelfHostMuted()) return false;
  const existing = getLocalAudioTrack();
  if (existing?.muted) {
    bindLocalMicStream(null);
  }
  const acquired = await requestMicStream(false);
  if (!acquired?.track || !activeRoomCode) {
    stopStreamTracks(acquired?.stream);
    useRoomStore.getState().setVoiceState({
      muted: true,
      micError: acquired?.error || 'denied',
      micPromptDismissed: false
    });
    return false;
  }
  hadLiveMic = true;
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
  applyAudioSuppression(mesh.peers);
}

export function syncHostMuted(hostMutedIds = {}) {
  const track = getLocalAudioTrack();
  if (track) {
    track.enabled = !isEffectiveMicMuted();
  }
  if (isSelfHostMuted()) {
    clearMicNoInputTimer();
    const prevErr = useRoomStore.getState().voice.micError;
    if (prevErr) useRoomStore.getState().setVoiceState({ micError: null });
  }
  applyAudioSuppression(mesh.peers);
  if (hostMutedIds && Object.keys(hostMutedIds).length > 0 && activeRoomCode) {
    healthMonitor.publishStates();
  }
}

export function runVoiceHealthCheckNow() {
  if (!activeRoomCode) return;
  healthMonitor.runCheck();
}

export async function joinVoiceRoom({ roomCode, playerId }) {
  if (pendingLeaveTimer) {
    clearTimeout(pendingLeaveTimer);
    pendingLeaveTimer = null;
  }

  if (activeRoomCode === roomCode && myPlayerId === playerId) {
    emitVoiceJoinAndSync();
    bindEnvironmentWatchers();
    startVadLoop(() => ({ myPlayerId, peers: mesh.peers }));
    healthMonitor.start();
    return;
  }

  const samePendingTarget =
    joiningTarget?.roomCode === roomCode && joiningTarget?.playerId === playerId;
  const seq = ++joinSeq;
  teardownVoiceSession({ clearDeferred: !samePendingTarget });
  joiningTarget = { roomCode, playerId };

  const initialMuted = Boolean(
    useRoomStore.getState().voice.muted || useRoomStore.getState().voice.hostMutedIds?.[playerId]
  );

  const icePromise = fetchIceServers();
  const micPromise = requestMicStream(initialMuted);

  const rawIceServers = await icePromise;
  const iceServers =
    Array.isArray(rawIceServers) && rawIceServers.length > 0
      ? rawIceServers
      : [...DEFAULT_ICE_SERVERS];
  if (seq !== joinSeq) {
    const mic = await micPromise;
    if (mic?.stream && mic.stream !== getLocalStream()) {
      if (!activeRoomCode && !joiningTarget && !pendingLeaveTimer) {
        stopStreamTracks(mic.stream);
      } else {
        deferredStopStreams.add(mic.stream);
      }
    }
    return;
  }

  const hasTurn = hasTurnInServers(iceServers);
  joiningTarget = null;
  iceConfig = { iceServers };
  activeRoomCode = roomCode;
  myPlayerId = playerId;

  emitVoiceJoinAndSync();
  bindEnvironmentWatchers();
  startVadLoop(() => ({ myPlayerId, peers: mesh.peers }));
  healthMonitor.start();
  scheduleIceRefresh(hasTurn);

  useRoomStore.getState().setVoiceState({
    connected: true,
    joining: false,
    hasTurn
  });

  const mic = await micPromise;
  if (seq !== joinSeq || activeRoomCode !== roomCode) {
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
    await mesh.attachLocalTrackToPeers(mic.track, getLocalStream());
    // re-apply audio playback after OS mic permission switches mobile audio session
    applyAudioSuppression(mesh.peers);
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
