import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyOutputSink,
  createDebouncedDeviceWatcher,
  detectDefaultInputChange,
  isBluetoothOrExternalLabel,
  resumeAudioContextSafe,
  setAudioSessionHint
} from '../client/src/net/voice/audioRouting.js';
import {
  reacquireDefaultMic,
  requestMicStream,
  setLocalStream
} from '../client/src/net/voice/micStream.js';

describe('audioRouting helpers', () => {
  afterEach(() => {
    setLocalStream(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('applies output sink safely and swallows unsupported/rejected errors', async () => {
    expect(await applyOutputSink(null, '')).toBe(false);
    expect(await applyOutputSink({}, '')).toBe(false);

    const okTarget = { setSinkId: vi.fn(async () => {}) };
    expect(await applyOutputSink(okTarget, '')).toBe(true);
    expect(okTarget.setSinkId).toHaveBeenCalledWith('');

    const rejectTarget = {
      setSinkId: vi.fn(async () => {
        throw new Error('SecurityError');
      })
    };
    expect(await applyOutputSink(rejectTarget, 'dev-1')).toBe(false);

    const throwTarget = {
      setSinkId: vi.fn(() => {
        throw new Error('NotSupported');
      })
    };
    expect(await applyOutputSink(throwTarget, 'dev-2')).toBe(false);
  });

  it('sets navigator.audioSession.type safely when supported', () => {
    vi.stubGlobal('navigator', {});
    expect(setAudioSessionHint('ambient')).toBe(false);

    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });
    expect(setAudioSessionHint('play-and-record')).toBe(true);
    expect(audioSession.type).toBe('play-and-record');
    expect(setAudioSessionHint('ambient')).toBe(true);
    expect(audioSession.type).toBe('ambient');
  });

  it('resumes suspended and interrupted AudioContext states safely', async () => {
    expect(await resumeAudioContextSafe(null)).toBe(false);

    const runningCtx = { state: 'running', resume: vi.fn(async () => {}) };
    expect(await resumeAudioContextSafe(runningCtx)).toBe(false);
    expect(runningCtx.resume).not.toHaveBeenCalled();

    const suspendedCtx = { state: 'suspended', resume: vi.fn(async () => {}) };
    expect(await resumeAudioContextSafe(suspendedCtx)).toBe(true);
    expect(suspendedCtx.resume).toHaveBeenCalledTimes(1);

    const interruptedCtx = { state: 'interrupted', resume: vi.fn(async () => {}) };
    expect(await resumeAudioContextSafe(interruptedCtx)).toBe(true);
    expect(interruptedCtx.resume).toHaveBeenCalledTimes(1);

    const failingCtx = {
      state: 'interrupted',
      resume: vi.fn(async () => {
        throw new Error('blocked');
      })
    };
    expect(await resumeAudioContextSafe(failingCtx)).toBe(false);
  });

  it('debounces devicechange events and cleans up listener and pending timer', () => {
    vi.useFakeTimers();
    const listeners = new Set();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        addEventListener: vi.fn((ev, fn) => {
          if (ev === 'devicechange') listeners.add(fn);
        }),
        removeEventListener: vi.fn((ev, fn) => {
          if (ev === 'devicechange') listeners.delete(fn);
        })
      }
    });

    const onChange = vi.fn();
    const unwatch = createDebouncedDeviceWatcher(onChange, 350);

    for (const fn of listeners) fn();
    vi.advanceTimersByTime(200);
    for (const fn of listeners) fn();
    vi.advanceTimersByTime(200);
    expect(onChange).not.toHaveBeenCalled();

    vi.advanceTimersByTime(150);
    expect(onChange).toHaveBeenCalledTimes(1);

    for (const fn of listeners) fn();
    unwatch();
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });

  it('detects bluetooth/external labels and default input group changes', async () => {
    expect(isBluetoothOrExternalLabel('AirPods Pro Hands-Free')).toBe(true);
    expect(isBluetoothOrExternalLabel('Sony WH-1000XM5')).toBe(true);
    expect(isBluetoothOrExternalLabel('Built-in Microphone')).toBe(false);
    expect(isBluetoothOrExternalLabel('')).toBe(false);

    vi.stubGlobal('navigator', {
      mediaDevices: {
        enumerateDevices: vi.fn(async () => [
          {
            kind: 'audioinput',
            deviceId: 'default',
            groupId: 'grp-bt',
            label: 'Default - AirPods Pro'
          },
          { kind: 'audioinput', deviceId: 'bt-1', groupId: 'grp-bt', label: 'AirPods Pro' }
        ])
      }
    });

    const builtinTrack = {
      label: 'Built-in Mic',
      getSettings: () => ({ deviceId: 'int-1', groupId: 'grp-int' })
    };
    const btTrack = {
      label: 'AirPods Pro',
      getSettings: () => ({ deviceId: 'bt-1', groupId: 'grp-bt' })
    };

    expect(await detectDefaultInputChange(builtinTrack)).toBe(true);
    expect(await detectDefaultInputChange(btTrack)).toBe(false);
  });
});

describe('micStream transient Bluetooth retry', () => {
  beforeEach(() => {
    setLocalStream(null);
  });

  afterEach(() => {
    setLocalStream(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('retries transient NotReadableError during HFP handshake and succeeds', async () => {
    vi.useFakeTimers();
    const stop = vi.fn();
    const track = { kind: 'audio', readyState: 'live', enabled: true, stop };
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('busy'), { name: 'NotReadableError' }))
      .mockRejectedValueOnce(Object.assign(new Error('starting'), { name: 'TrackStartError' }))
      .mockResolvedValueOnce({ getTracks: () => [track], getAudioTracks: () => [track] });

    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    const promise = requestMicStream(false);
    await vi.advanceTimersByTimeAsync(600);
    await vi.advanceTimersByTimeAsync(1200);
    const res = await promise;

    expect(getUserMedia).toHaveBeenCalledTimes(3);
    expect(res.error).toBeNull();
    expect(res.track).toBe(track);
    expect(track.enabled).toBe(true);
  });

  it('reacquireDefaultMic gets fresh default input without stopping existing stream', async () => {
    const oldStop = vi.fn();
    const oldTrack = { kind: 'audio', readyState: 'live', enabled: true, stop: oldStop };
    setLocalStream({ getTracks: () => [oldTrack], getAudioTracks: () => [oldTrack] });

    const newStop = vi.fn();
    const newTrack = { kind: 'audio', readyState: 'live', enabled: true, stop: newStop };
    const getUserMedia = vi.fn(async () => ({
      getTracks: () => [newTrack],
      getAudioTracks: () => [newTrack]
    }));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    const res = await reacquireDefaultMic(false);
    expect(res.track).toBe(newTrack);
    expect(oldStop).not.toHaveBeenCalled();
  });
});
