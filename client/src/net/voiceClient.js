import { EVENTS } from '@uno/shared';
import { fetchIceServers } from '@/net/api.js';
import { emitSocket, getSocket } from '@/net/socket.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import {
  applyAudioSuppression,
  disposeAudioAnalysis,
  setLocalAnalyserStream,
  startVadLoop
} from './voice/audioVad.js';
import {
  getLocalAudioTrack,
  getLocalStream,
  requestMicStream,
  setLocalStream,
  stopStreamTracks
} from './voice/micStream.js';
import { createPeerMesh } from './voice/peerMesh.js';

const LEAVE_GRACE_MS = 40;
const MIC_NO_INPUT_DELAY_MS = 1800;

let joinSeq = 0;
let pendingLeaveTimer = null;
let micNoInputTimer = null;
let boundTrack = null;
let joiningTarget = null;
let activeRoomCode = null;
let myPlayerId = null;
let iceConfig = null;
let boundSocket = null;

const mesh = createPeerMesh({
  emitSignal: (targetId, payload) => emitSocket(EVENTS.VOICE_SIGNAL, { targetId, ...payload }),
  getIceConfig: () => iceConfig,
  getSessionIds: () => ({ activeRoomCode, myPlayerId })
});

function clearMicNoInputTimer() {
  if (micNoInputTimer) {
    clearTimeout(micNoInputTimer);
    micNoInputTimer = null;
  }
}

function unbindLocalTrackEvents() {
  clearMicNoInputTimer();
  if (!boundTrack) return;
  if (boundTrack.onended === handleTrackEnded) boundTrack.onended = null;
  if (boundTrack.onmute === handleTrackMuted) boundTrack.onmute = null;
  if (boundTrack.onunmute === handleTrackUnmuted) boundTrack.onunmute = null;
  boundTrack = null;
}

function handleTrackEnded() {
  if (!activeRoomCode) return;
  const wasMuted = useRoomStore.getState().voice.muted;
  bindLocalMicStream(null);
  if (!wasMuted) {
    useRoomStore.getState().setVoiceState({
      muted: true,
      micError: 'unavailable',
      micPromptDismissed: false
    });
  }
}

function scheduleNoInputCheck(track) {
  clearMicNoInputTimer();
  micNoInputTimer = setTimeout(() => {
    micNoInputTimer = null;
    if (!activeRoomCode || boundTrack !== track) return;
    if (!useRoomStore.getState().voice.muted && track.muted) {
      useRoomStore.getState().setVoiceState({
        micError: 'no_input',
        micPromptDismissed: false
      });
    }
  }, MIC_NO_INPUT_DELAY_MS);
}

function handleTrackMuted() {
  if (!activeRoomCode || !boundTrack || useRoomStore.getState().voice.muted) return;
  scheduleNoInputCheck(boundTrack);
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
  if (track.muted && !useRoomStore.getState().voice.muted) {
    scheduleNoInputCheck(track);
  }
}

function bindLocalMicStream(stream) {
  if (setLocalStream(stream)) {
    setLocalAnalyserStream(getLocalStream());
  }
  bindLocalTrackEvents(getLocalAudioTrack());
}

function handlePeersMessage(payload) {
  mesh.syncPeers(payload?.peers);
}

function handleSocketConnect() {
  if (activeRoomCode) emitSocket(EVENTS.VOICE_JOIN);
}

function unbindSocketListeners() {
  if (!boundSocket) return;
  boundSocket.off(EVENTS.VOICE_PEERS, handlePeersMessage);
  boundSocket.off(EVENTS.VOICE_SIGNAL, mesh.handleSignal);
  boundSocket.off('connect', handleSocketConnect);
  boundSocket = null;
}

function bindSocketListeners() {
  const socket = getSocket();
  if (!socket || boundSocket === socket) return;
  unbindSocketListeners();
  boundSocket = socket;
  socket.on(EVENTS.VOICE_PEERS, handlePeersMessage);
  socket.on(EVENTS.VOICE_SIGNAL, mesh.handleSignal);
  socket.on('connect', handleSocketConnect);
}

function teardownVoiceSession() {
  if (pendingLeaveTimer) {
    clearTimeout(pendingLeaveTimer);
    pendingLeaveTimer = null;
  }
  const hadRoom = Boolean(activeRoomCode);
  joiningTarget = null;
  activeRoomCode = null;
  myPlayerId = null;

  unbindSocketListeners();
  if (hadRoom) emitSocket(EVENTS.VOICE_LEAVE);

  mesh.closeAll();
  bindLocalMicStream(null);
  disposeAudioAnalysis();
  useRoomStore.getState().setVoiceState({ connected: false, speakers: {} });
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
  let track = getLocalAudioTrack();
  if (!muted && !track && activeRoomCode) {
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
    track.enabled = !muted;
    if (!muted) {
      if (track.muted) {
        scheduleNoInputCheck(track);
      } else {
        useRoomStore.getState().setVoiceState({ micError: null });
      }
    }
    return true;
  }
  return Boolean(muted);
}

export async function retryVoiceMic() {
  if (!activeRoomCode) return false;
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

export async function joinVoiceRoom({ roomCode, playerId }) {
  if (pendingLeaveTimer) {
    clearTimeout(pendingLeaveTimer);
    pendingLeaveTimer = null;
  }

  if (activeRoomCode === roomCode && myPlayerId === playerId) {
    bindSocketListeners();
    emitSocket(EVENTS.VOICE_JOIN);
    return;
  }

  const seq = ++joinSeq;
  teardownVoiceSession();
  joiningTarget = { roomCode, playerId };

  const initialMuted = useRoomStore.getState().voice.muted;
  const [iceServers, mic] = await Promise.all([
    fetchIceServers(),
    requestMicStream(initialMuted)
  ]);

  if (seq !== joinSeq) {
    if ((!joiningTarget || pendingLeaveTimer) && mic?.stream && mic.stream !== getLocalStream()) {
      stopStreamTracks(mic.stream);
    }
    return;
  }

  joiningTarget = null;
  iceConfig = { iceServers };
  activeRoomCode = roomCode;
  myPlayerId = playerId;
  bindLocalMicStream(mic?.stream || null);

  const hasMic = Boolean(mic?.track);
  bindSocketListeners();
  emitSocket(EVENTS.VOICE_JOIN);
  startVadLoop(() => ({ myPlayerId, peers: mesh.peers }));
  useRoomStore.getState().setVoiceState({
    connected: true,
    muted: hasMic ? initialMuted : true,
    micError: hasMic || initialMuted ? null : mic?.error || 'denied',
    micPromptDismissed: false
  });
}
