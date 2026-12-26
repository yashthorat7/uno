import {
  applyOutputSink,
  createDebouncedDeviceWatcher,
  resumeAudioContextSafe
} from '@/net/voice/audioRouting.js';
import { useProfileStore } from '@/store/useProfileStore.js';

let audioCtx = null;
let unwatchDevices = null;

function bindDeviceWatcher() {
  if (unwatchDevices) return;
  unwatchDevices = createDebouncedDeviceWatcher(() => {
    if (!audioCtx) return;
    if (audioCtx.state === 'closed') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          audioCtx = new AudioCtx();
        } catch {
          audioCtx = null;
          return;
        }
      }
    }
    void resumeAudioContextSafe(audioCtx);
    void applyOutputSink(audioCtx, '');
  });
}

export function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if ((!audioCtx || audioCtx.state === 'closed') && AudioCtx) audioCtx = new AudioCtx();
    void resumeAudioContextSafe(audioCtx);
    bindDeviceWatcher();
  } catch {
    // ignore blocked autoplay audio context
  }
}

function playNoiseBurst(now, dur, freq, q, gainPeak, mode) {
  const len = Math.max(1, Math.floor(audioCtx.sampleRate * dur));
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env =
      mode === 'draw'
        ? Math.sin((i / len) * Math.PI) * Math.exp(-i / (len * 0.65))
        : Math.exp(-i / (len * 0.22));
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  const flt = audioCtx.createBiquadFilter();
  flt.type = 'bandpass';
  flt.frequency.value = freq;
  flt.Q.value = q;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(gainPeak, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + dur);
  src.connect(flt).connect(g).connect(audioCtx.destination);
  src.start(now);
}

function playToneSequence(now, freqs, type, step, dur, gainPeak) {
  freqs.forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    const t0 = now + idx * step;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(gainPeak, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  });
}

export function playSound(type) {
  if (!useProfileStore.getState().settings.sfx) return;
  if (!audioCtx || audioCtx.state === 'closed') unlockAudio();
  else if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
    void resumeAudioContextSafe(audioCtx);
  }
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  try {
    if (type === 'flick') playNoiseBurst(now, 0.08, 1600, 1.2, 0.21, 'flick');
    else if (type === 'draw') playNoiseBurst(now, 0.085, 980, 1.1, 0.2, 'draw');
    else if (type === 'twin') {
      playNoiseBurst(now, 0.07, 1550, 1.2, 0.19, 'flick');
      playNoiseBurst(now + 0.085, 0.075, 1850, 1.2, 0.21, 'flick');
    } else if (type === 'click') {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(g).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } else if (type === 'bad') {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.19);
      g.gain.setValueAtTime(0.26, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      osc.connect(g).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (type === 'uno') {
      playToneSequence(now, [587.33, 739.99, 880, 1174.66], 'triangle', 0.055, 0.32, 0.15);
    } else if (type === 'cap') {
      playToneSequence(now, [523.25, 659.25, 783.99, 1046.5], 'triangle', 0.08, 0.36, 0.14);
    } else if (type === 'win') {
      playToneSequence(now, [523.25, 659.25, 783.99, 1046.5, 1318.5], 'triangle', 0.08, 0.36, 0.14);
    } else if (type === 'wild') {
      playToneSequence(now, [440, 554.37, 659.25], 'sine', 0.065, 0.24, 0.12);
    }
  } catch {
    // ignore audio scheduling errors on inactive tabs
  }
}
