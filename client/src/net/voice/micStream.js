const MIC_RETRY_BACKOFF_MS = [600, 1200];

let localStream = null;
let micInFlight = null;

function isTransientMicError(err) {
  const name = err?.name || '';
  return name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError';
}

function classifyMicError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'not_found';
  }
  if (isTransientMicError(err)) {
    return 'unavailable';
  }
  return 'denied';
}

function waitMs(ms) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    t.unref?.();
  });
}

async function acquireWithRetry(mediaDevices, backoff = MIC_RETRY_BACKOFF_MS) {
  let attempt = 0;
  while (true) {
    try {
      // raw audio constraint avoids mobile browser apm dropouts
      const stream = await mediaDevices.getUserMedia({ audio: true, video: false });
      const track = stream?.getAudioTracks()?.[0] || null;
      if (!track) return { stream: null, track: null, error: 'not_found' };
      return { stream, track, error: null };
    } catch (err) {
      // bluetooth hfp handshake can transiently throw NotReadableError/TrackStartError/AbortError
      if (isTransientMicError(err) && attempt < backoff.length) {
        await waitMs(backoff[attempt]);
        attempt += 1;
        continue;
      }
      return { stream: null, track: null, error: classifyMicError(err) };
    }
  }
}

export function stopStreamTracks(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function getLocalStream() {
  return localStream;
}

export function setLocalStream(stream) {
  if (localStream === stream) return false;
  stopStreamTracks(localStream);
  localStream = stream || null;
  return true;
}

export function getLocalAudioTrack() {
  const track = localStream?.getAudioTracks()?.[0];
  return track && track.readyState === 'live' ? track : null;
}

export async function requestMicStream(muted) {
  const existing = getLocalAudioTrack();
  if (existing && localStream) {
    existing.enabled = !muted;
    return { stream: localStream, track: existing, error: null };
  }
  const mediaDevices = navigator?.mediaDevices;
  if (!mediaDevices?.getUserMedia) {
    return { stream: null, track: null, error: 'unavailable' };
  }
  if (!micInFlight) {
    micInFlight = acquireWithRetry(mediaDevices).finally(() => {
      micInFlight = null;
    });
  }
  const res = await micInFlight;
  if (res?.track) res.track.enabled = !muted;
  return res;
}

export async function reacquireDefaultMic(muted) {
  const mediaDevices = navigator?.mediaDevices;
  if (!mediaDevices?.getUserMedia) {
    return { stream: null, track: null, error: 'unavailable' };
  }
  const res = await acquireWithRetry(mediaDevices);
  if (res?.track) res.track.enabled = !muted;
  return res;
}

export function watchMicPermission(onGranted) {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return () => {};
  let active = true;
  let permStatus = null;
  const handleChange = () => {
    if (active && permStatus?.state === 'granted') onGranted?.();
  };
  navigator.permissions
    .query({ name: 'microphone' })
    .then((status) => {
      if (!active) return;
      permStatus = status;
      status.addEventListener?.('change', handleChange);
    })
    .catch(() => {});
  return () => {
    active = false;
    permStatus?.removeEventListener?.('change', handleChange);
  };
}

export function watchAudioDevices(onChange) {
  const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
  if (!mediaDevices?.addEventListener) return () => {};
  const handleDeviceChange = () => onChange?.();
  mediaDevices.addEventListener('devicechange', handleDeviceChange);
  return () => {
    mediaDevices.removeEventListener?.('devicechange', handleDeviceChange);
  };
}
