const AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true
};

let localStream = null;
let micInFlight = null;
let micRetryBound = false;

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

export function bindMicRetryOnTap(isActive, onRetry) {
  if (micRetryBound || typeof document === 'undefined') return;
  if (!navigator?.mediaDevices?.getUserMedia) return;
  micRetryBound = true;
  const retry = () => {
    micRetryBound = false;
    document.removeEventListener('pointerdown', retry, true);
    if (!isActive() || getLocalAudioTrack()) return;
    onRetry();
  };
  document.addEventListener('pointerdown', retry, true);
}
