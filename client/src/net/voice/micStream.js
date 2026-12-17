const AUDIO_CONSTRAINTS = {
  echoCancellation: { ideal: true },
  noiseSuppression: { ideal: true },
  autoGainControl: { ideal: true },
  channelCount: { ideal: 1 },
  sampleRate: { ideal: 48000 }
};

let localStream = null;
let micInFlight = null;

function classifyMicError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'not_found';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return 'unavailable';
  }
  return 'denied';
}

function configureAudioTrack(track) {
  if (!track) return;
  // hint speech encoder for native apm noise suppression without extra latency
  if ('contentHint' in track) track.contentHint = 'speech';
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
    configureAudioTrack(existing);
    existing.enabled = !muted;
    return { stream: localStream, track: existing, error: null };
  }
  const mediaDevices = navigator?.mediaDevices;
  if (!mediaDevices?.getUserMedia) {
    return { stream: null, track: null, error: 'unavailable' };
  }
  if (!micInFlight) {
    micInFlight = mediaDevices
      .getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false })
      .catch((err) => {
        if (classifyMicError(err) === 'denied') throw err;
        return mediaDevices.getUserMedia({ audio: true, video: false });
      })
      .then((stream) => {
        const track = stream?.getAudioTracks()?.[0] || null;
        if (!track) return { stream: null, track: null, error: 'not_found' };
        configureAudioTrack(track);
        return { stream, track, error: null };
      })
      .catch((err) => ({ stream: null, track: null, error: classifyMicError(err) }))
      .finally(() => {
        micInFlight = null;
      });
  }
  const res = await micInFlight;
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
