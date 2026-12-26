import { useRoomStore } from '@/store/useRoomStore.js';
import { applyOutputSink, resumeAudioContextSafe } from './audioRouting.js';

const VAD_POLL_MS = 75;
const VAD_THRESHOLD = 14;
const ENERGY_FLOOR = 10;
const ENERGY_CEIL = 62;
const SPEAK_HOLD_MS = 700;

const speakUntil = new Map();
const voiceLevels = new Map();
const pendingPlay = new Set();
const vadScratch = new Uint8Array(128);

let audioCtx = null;
let localAnalyser = null;
let localSource = null;
let vadTimer = null;
let unlockBound = false;
let visibilityBound = false;
let lastSpeakers = {};

function resumeContextIfNeeded() {
  void resumeAudioContextSafe(audioCtx);
}

function ensureAudioContext() {
  const Ctx =
    typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  resumeContextIfNeeded();
  return audioCtx;
}

export function attachStreamAnalyser(stream) {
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

export function detachAnalyser(node) {
  if (!node) return;
  try {
    node.source?.disconnect();
    node.analyser?.disconnect();
  } catch {
    // ignore already-disconnected audio graph nodes
  }
}

export function setLocalAnalyserStream(stream) {
  detachAnalyser({ source: localSource, analyser: localAnalyser });
  const node = attachStreamAnalyser(stream);
  localSource = node?.source || null;
  localAnalyser = node?.analyser || null;
}

function flushPendingPlayback() {
  resumeContextIfNeeded();
  for (const el of Array.from(pendingPlay)) {
    void applyOutputSink(el, '');
    Promise.resolve(el.play?.())
      .then(() => {
        pendingPlay.delete(el);
        if (pendingPlay.size === 0) unbindAutoplayUnlock();
      })
      .catch(() => {
        bindAutoplayUnlock();
      });
  }
}

function onUnlockGesture() {
  flushPendingPlayback();
  if (pendingPlay.size === 0) unbindAutoplayUnlock();
}

function onVisibilityResume() {
  if (typeof document !== 'undefined' && document.hidden) return;
  flushPendingPlayback();
}

function unbindAutoplayUnlock() {
  if (typeof document === 'undefined') return;
  if (unlockBound) {
    unlockBound = false;
    document.removeEventListener('pointerdown', onUnlockGesture, true);
    document.removeEventListener('keydown', onUnlockGesture, true);
  }
}

function bindAutoplayUnlock() {
  if (typeof document === 'undefined') return;
  if (!visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', onVisibilityResume);
  }
  if (unlockBound) return;
  unlockBound = true;
  document.addEventListener('pointerdown', onUnlockGesture, true);
  document.addEventListener('keydown', onUnlockGesture, true);
}

export function playAudioElement(el) {
  if (!el || typeof el.play !== 'function') return;
  el.playsInline = true;
  Promise.resolve(el.play())
    .then(() => {
      pendingPlay.delete(el);
      if (pendingPlay.size === 0) unbindAutoplayUnlock();
    })
    .catch(() => {
      pendingPlay.add(el);
      bindAutoplayUnlock();
    });
}

export function removePendingAudio(el) {
  if (el) pendingPlay.delete(el);
  if (pendingPlay.size === 0) unbindAutoplayUnlock();
}

export function ensureAudioResumed(peers) {
  resumeContextIfNeeded();
  if (!peers) return;
  const { speakerMuted, mutedPeers, hostMutedIds } = useRoomStore.getState().voice;
  for (const [peerId, entry] of peers) {
    if (!entry?.audioEl) continue;
    void applyOutputSink(entry.audioEl, '');
    const suppressed = Boolean(speakerMuted || mutedPeers?.[peerId] || hostMutedIds?.[peerId]);
    if (!suppressed && entry.audioEl.paused && entry.audioEl.srcObject) {
      playAudioElement(entry.audioEl);
    }
  }
}

export function applyAudioSuppression(peers) {
  const { speakerMuted, mutedPeers, hostMutedIds } = useRoomStore.getState().voice;
  for (const [peerId, entry] of peers) {
    if (!entry.audioEl) continue;
    const suppressed = Boolean(speakerMuted || mutedPeers?.[peerId] || hostMutedIds?.[peerId]);
    entry.audioEl.muted = suppressed;
    if (suppressed) {
      speakUntil.delete(peerId);
      voiceLevels.delete(peerId);
    }
    if (!suppressed && entry.audioEl.paused && entry.audioEl.srcObject) {
      playAudioElement(entry.audioEl);
    }
  }
}

function sampleAndTrackSpeaker(id, analyser, suppressed, now) {
  if (!id || suppressed || !analyser) {
    if (id) {
      speakUntil.delete(id);
      voiceLevels.delete(id);
    }
    return false;
  }
  analyser.getByteTimeDomainData(vadScratch);
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < vadScratch.length; i++) {
    const dev = Math.abs(vadScratch[i] - 128);
    if (dev > peak) peak = dev;
    sumSq += dev * dev;
  }
  const rms = Math.sqrt(sumSq / vadScratch.length);
  const combined = rms * 1.45 + peak * 0.35;
  const norm = Math.min(1, Math.max(0, (combined - ENERGY_FLOOR) / (ENERGY_CEIL - ENERGY_FLOOR)));
  const level = norm > 0 ? Math.pow(norm, 0.72) : 0;
  if (peak >= VAD_THRESHOLD || level >= 0.14) {
    speakUntil.set(id, now + SPEAK_HOLD_MS);
    voiceLevels.set(id, level);
    return true;
  }
  if ((speakUntil.get(id) || 0) > now) voiceLevels.set(id, level * 0.4);
  else voiceLevels.delete(id);
  return false;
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

export function getVoiceLevel(id, voiceState = null, localId = null) {
  if (!id) return 0;
  let voice = voiceState;
  let myId = localId;
  if (!voice) {
    const rs = useRoomStore.getState();
    voice = rs.voice;
    myId = rs.myId;
  }
  if (voice.hostMutedIds?.[id]) return 0;
  if (id === myId) {
    if (voice.muted) return 0;
  } else if (voice.speakerMuted || voice.mutedPeers?.[id]) {
    return 0;
  }
  return voiceLevels.get(id) || 0;
}

export function dampVoiceLevel(cur, target, dt) {
  const rate = target > cur ? 14 : 5.5;
  const next = cur + (target - cur) * (1 - Math.exp(-rate * dt));
  return next < 0.004 && target === 0 ? 0 : next;
}

export function setVoiceLevelForTest(id, level) {
  if (!id) return;
  if (level > 0) voiceLevels.set(id, Math.min(1, Math.max(0, level)));
  else voiceLevels.delete(id);
}

export function clearPeerSpeaking(peerId) {
  speakUntil.delete(peerId);
  voiceLevels.delete(peerId);
}

export function startVadLoop(getState) {
  if (vadTimer) return;
  if (typeof document !== 'undefined' && !visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', onVisibilityResume);
  }
  vadTimer = setInterval(() => {
    const { myPlayerId, peers } = getState();
    const now = performance.now();
    const { muted, speakerMuted, mutedPeers, hostMutedIds, micError } =
      useRoomStore.getState().voice;

    const selfSuppressed = Boolean(muted || (myPlayerId && hostMutedIds?.[myPlayerId]));
    if (
      sampleAndTrackSpeaker(myPlayerId, localAnalyser, selfSuppressed, now) &&
      micError === 'no_input'
    ) {
      useRoomStore.getState().setVoiceState({ micError: null });
    }

    for (const [peerId, entry] of peers) {
      const suppressed = Boolean(speakerMuted || mutedPeers?.[peerId] || hostMutedIds?.[peerId]);
      sampleAndTrackSpeaker(peerId, entry.vad?.analyser, suppressed, now);
    }

    const next = {};
    for (const [id, until] of speakUntil) {
      if (until > now) next[id] = true;
      else {
        speakUntil.delete(id);
        voiceLevels.delete(id);
      }
    }

    if (!speakersEqual(lastSpeakers, next)) {
      lastSpeakers = next;
      useRoomStore.getState().setVoiceState({ speakers: next });
    }
  }, VAD_POLL_MS);
}

export function disposeAudioAnalysis() {
  if (vadTimer) {
    clearInterval(vadTimer);
    vadTimer = null;
  }
  unbindAutoplayUnlock();
  if (typeof document !== 'undefined' && visibilityBound) {
    visibilityBound = false;
    document.removeEventListener('visibilitychange', onVisibilityResume);
  }
  speakUntil.clear();
  voiceLevels.clear();
  lastSpeakers = {};
  pendingPlay.clear();
  setLocalAnalyserStream(null);
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
}
