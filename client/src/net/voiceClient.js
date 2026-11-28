import { EVENTS } from '@uno/shared';
import { fetchIceServers } from '@/net/api.js';
import { emitSocket, getSocket } from '@/net/socket.js';
import { useRoomStore } from '@/store/useRoomStore.js';

const VAD_POLL_MS = 120;
const VAD_THRESHOLD = 14;
const SPEAK_HOLD_MS = 700;
const OFFER_FALLBACK_MS = 1500;
const ICE_DISCONNECT_RESTART_MS = 3000;
const LEAVE_GRACE_MS = 40;
const AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true
};

const peers = new Map();
const speakUntil = new Map();
const pendingPlay = new Set();
const vadScratch = new Uint8Array(128);

let joinSeq = 0;
let pendingLeaveTimer = null;
let joiningTarget = null;
let activeRoomCode = null;
let myPlayerId = null;
let iceConfig = null;
let localStream = null;
let localAnalyser = null;
let localSource = null;
let audioCtx = null;
let vadTimer = null;
let unlockBound = false;
let micRetryBound = false;
let boundSocket = null;
let micInFlight = null;
let lastSpeakers = {};

function ensureAudioContext() {
  const Ctx =
    typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function attachStreamAnalyser(stream) {
  const ctx = ensureAudioContext();
  if (!ctx || !stream || stream.getAudioTracks().length === 0) return null;
  try {
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.45;
    source.connect(analyser);
    return { source, analyser };
  } catch {
    return null;
  }
}

function detachAnalyser(node) {
  if (!node) return;
  try {
    node.source?.disconnect();
    node.analyser?.disconnect();
  } catch {
    // ignore already-disconnected audio graph nodes
  }
}

function bindAutoplayUnlock() {
  if (unlockBound || typeof document === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    unlockBound = false;
    document.removeEventListener('pointerdown', unlock, true);
    document.removeEventListener('keydown', unlock, true);
    if (audioCtx?.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    for (const el of Array.from(pendingPlay)) {
      el.play?.()
        ?.then(() => pendingPlay.delete(el))
        ?.catch(() => {});
    }
  };
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);
}

function playAudioElement(el) {
  if (!el || typeof el.play !== 'function') return;
  Promise.resolve(el.play())
    .then(() => pendingPlay.delete(el))
    .catch(() => {
      pendingPlay.add(el);
      bindAutoplayUnlock();
    });
}

function applyAudioSuppression() {
  const { speakerMuted, mutedPeers } = useRoomStore.getState().voice;
  for (const [peerId, entry] of peers) {
    if (!entry.audioEl) continue;
    entry.audioEl.muted = Boolean(speakerMuted || mutedPeers?.[peerId]);
  }
}

function readPeakEnergy(analyser) {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(vadScratch);
  let peak = 0;
  for (let i = 0; i < vadScratch.length; i++) {
    const dev = Math.abs(vadScratch[i] - 128);
    if (dev > peak) peak = dev;
  }
  return peak;
}

function speakersEqual(a, b) {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function pollActiveSpeakers() {
  const now = performance.now();
  const { muted, speakerMuted, mutedPeers } = useRoomStore.getState().voice;

  if (myPlayerId && !muted && localAnalyser && readPeakEnergy(localAnalyser) >= VAD_THRESHOLD) {
    speakUntil.set(myPlayerId, now + SPEAK_HOLD_MS);
  } else if (muted && myPlayerId) {
    speakUntil.delete(myPlayerId);
  }

  for (const [peerId, entry] of peers) {
    const suppressed = Boolean(speakerMuted || mutedPeers?.[peerId]);
    if (!suppressed && entry.vad && readPeakEnergy(entry.vad.analyser) >= VAD_THRESHOLD) {
      speakUntil.set(peerId, now + SPEAK_HOLD_MS);
    } else if (suppressed) {
      speakUntil.delete(peerId);
    }
  }

  const next = {};
  for (const [id, until] of speakUntil) {
    if (until > now) next[id] = true;
    else speakUntil.delete(id);
  }

  if (!speakersEqual(lastSpeakers, next)) {
    lastSpeakers = next;
    useRoomStore.getState().setVoiceState({ speakers: next });
  }
}

function startVadLoop() {
  if (vadTimer) return;
  vadTimer = setInterval(pollActiveSpeakers, VAD_POLL_MS);
}

function stopVadLoop() {
  if (vadTimer) {
    clearInterval(vadTimer);
    vadTimer = null;
  }
  speakUntil.clear();
  lastSpeakers = {};
}

function stopStreamTracks(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function getLocalAudioTrack() {
  const track = localStream?.getAudioTracks()?.[0];
  return track && track.readyState === 'live' ? track : null;
}

async function requestMicStream(muted) {
  const existing = getLocalAudioTrack();
  if (existing && localStream) {
    existing.enabled = !muted;
    return { stream: localStream, track: existing };
  }
  if (!navigator?.mediaDevices?.getUserMedia) return null;
  if (!micInFlight) {
    micInFlight = navigator.mediaDevices
      .getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false })
      .then((stream) => {
        const track = stream.getAudioTracks()[0] || null;
        return track ? { stream, track } : null;
      })
      .catch(() => null)
      .finally(() => {
        micInFlight = null;
      });
  }
  const res = await micInFlight;
  if (res?.track) res.track.enabled = !muted;
  return res;
}

function bindLocalMicStream(stream) {
  if (localStream === stream) return;
  stopStreamTracks(localStream);
  detachAnalyser({ source: localSource, analyser: localAnalyser });
  localStream = stream || null;
  const node = attachStreamAnalyser(localStream);
  localSource = node?.source || null;
  localAnalyser = node?.analyser || null;
}

function bindMicRetryOnTap() {
  if (micRetryBound || typeof document === 'undefined') return;
  if (!navigator?.mediaDevices?.getUserMedia) return;
  micRetryBound = true;
  const retry = () => {
    micRetryBound = false;
    document.removeEventListener('pointerdown', retry, true);
    if (!activeRoomCode || getLocalAudioTrack()) return;
    useRoomStore.getState().setVoiceState({ muted: false });
    setVoiceMuted(false);
  };
  document.addEventListener('pointerdown', retry, true);
}

function emitSignal(targetId, payload) {
  emitSocket(EVENTS.VOICE_SIGNAL, { targetId, ...payload });
}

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
  speakUntil.delete(peerId);
  clearPeerTimers(entry);
  detachAnalyser(entry.vad);
  if (entry.audioEl) {
    pendingPlay.delete(entry.audioEl);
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

  const pc = new RTCPeerConnection(iceConfig || undefined);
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
    applyAudioSuppression();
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

function handlePeersMessage(payload) {
  syncPeers(payload?.peers);
}

function handleSocketConnect() {
  if (activeRoomCode) emitSocket(EVENTS.VOICE_JOIN);
}

function unbindSocketListeners() {
  if (!boundSocket) return;
  boundSocket.off(EVENTS.VOICE_PEERS, handlePeersMessage);
  boundSocket.off(EVENTS.VOICE_SIGNAL, handleSignal);
  boundSocket.off('connect', handleSocketConnect);
  boundSocket = null;
}

function bindSocketListeners() {
  const socket = getSocket();
  if (!socket || boundSocket === socket) return;
  unbindSocketListeners();
  boundSocket = socket;
  socket.on(EVENTS.VOICE_PEERS, handlePeersMessage);
  socket.on(EVENTS.VOICE_SIGNAL, handleSignal);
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

  stopVadLoop();
  unbindSocketListeners();
  if (hadRoom) emitSocket(EVENTS.VOICE_LEAVE);

  for (const peerId of Array.from(peers.keys())) {
    closePeer(peerId);
  }
  pendingPlay.clear();

  bindLocalMicStream(null);

  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }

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
    track = acquired.track;
    for (const entry of peers.values()) {
      const audioTransceiver = entry.pc
        .getTransceivers?.()
        .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
      if (audioTransceiver) {
        audioTransceiver.direction = 'sendrecv';
        await audioTransceiver.sender.replaceTrack(track).catch(() => {});
      } else if (localStream) {
        entry.pc.addTrack(track, localStream);
      }
    }
    return;
  }
  if (track) track.enabled = !muted;
}

export function syncSpeakerSuppression() {
  applyAudioSuppression();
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
    if (!joiningTarget && mic?.stream && mic.stream !== localStream) {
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
    bindMicRetryOnTap();
  }

  emitSocket(EVENTS.VOICE_JOIN);
  bindSocketListeners();
  startVadLoop();
  useRoomStore.getState().setVoiceState({
    connected: true,
    muted: hasMic ? initialMuted : true
  });
}
