import { useRoomStore } from '@/store/useRoomStore.js';

const VAD_POLL_MS = 120;
const VAD_THRESHOLD = 14;
const SPEAK_HOLD_MS = 700;

const speakUntil = new Map();
const pendingPlay = new Set();
const vadScratch = new Uint8Array(128);

let audioCtx = null;
let localAnalyser = null;
let localSource = null;
let vadTimer = null;
let unlockBound = false;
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

export function playAudioElement(el) {
  if (!el || typeof el.play !== 'function') return;
  Promise.resolve(el.play())
    .then(() => pendingPlay.delete(el))
    .catch(() => {
      pendingPlay.add(el);
      bindAutoplayUnlock();
    });
}

export function removePendingAudio(el) {
  if (el) pendingPlay.delete(el);
}

export function applyAudioSuppression(peers) {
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

export function clearPeerSpeaking(peerId) {
  speakUntil.delete(peerId);
}

export function startVadLoop(getState) {
  if (vadTimer) return;
  vadTimer = setInterval(() => {
    const { myPlayerId, peers } = getState();
    const now = performance.now();
    const { muted, speakerMuted, mutedPeers, micError } = useRoomStore.getState().voice;

    if (myPlayerId && !muted && localAnalyser && readPeakEnergy(localAnalyser) >= VAD_THRESHOLD) {
      speakUntil.set(myPlayerId, now + SPEAK_HOLD_MS);
      if (micError === 'no_input') useRoomStore.getState().setVoiceState({ micError: null });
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
  }, VAD_POLL_MS);
}

export function disposeAudioAnalysis() {
  if (vadTimer) {
    clearInterval(vadTimer);
    vadTimer = null;
  }
  speakUntil.clear();
  lastSpeakers = {};
  pendingPlay.clear();
  setLocalAnalyserStream(null);
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
}
