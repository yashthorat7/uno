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
  bindMicRetryOnTap,
  getLocalAudioTrack,
  getLocalStream,
  requestMicStream,
  setLocalStream,
  stopStreamTracks
} from './voice/micStream.js';
import { createPeerMesh } from './voice/peerMesh.js';

const LEAVE_GRACE_MS = 40;

let joinSeq = 0;
let pendingLeaveTimer = null;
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

function bindLocalMicStream(stream) {
  if (setLocalStream(stream)) {
    setLocalAnalyserStream(getLocalStream());
  }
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
  // brief grace preserves active mic/peers across React StrictMode remounts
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
      useRoomStore.getState().setVoiceState({ muted: true });
      return;
    }
    bindLocalMicStream(acquired.stream);
    await mesh.attachLocalTrackToPeers(acquired.track, getLocalStream());
    return;
  }
  if (track) track.enabled = !muted;
}

export function syncSpeakerSuppression() {
  applyAudioSuppression(mesh.peers);
}

export async function joinVoiceRoom({ roomCode, playerId, sessionToken }) {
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
    fetchIceServers(sessionToken),
    requestMicStream(initialMuted)
  ]);

  if (seq !== joinSeq) {
    if (!joiningTarget && mic?.stream && mic.stream !== getLocalStream()) {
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
  if (!hasMic && !initialMuted) {
    bindMicRetryOnTap(
      () => Boolean(activeRoomCode),
      () => {
        useRoomStore.getState().setVoiceState({ muted: false });
        setVoiceMuted(false);
      }
    );
  }

  emitSocket(EVENTS.VOICE_JOIN);
  bindSocketListeners();
  startVadLoop(() => ({ myPlayerId, peers: mesh.peers }));
  useRoomStore.getState().setVoiceState({
    connected: true,
    muted: hasMic ? initialMuted : true
  });
}
