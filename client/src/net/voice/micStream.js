const AUDIO_CONSTRAINTS = {
  echoCancellation: { ideal: true },
  noiseSuppression: { ideal: true },
  autoGainControl: { ideal: true },
  channelCount: { ideal: 1 },
  sampleRate: { ideal: 48000 }
};

let localStream = null;
let micInFlight = null;
let micRetryBound = false;

function configureAudioTrack(track) {
  if (!track) return;
  // hint speech encoder for native apm noise suppression without extra latency
  if ('contentHint' in track) track.contentHint = 'speech';
  track.applyConstraints?.(AUDIO_CONSTRAINTS)?.catch?.(() => {});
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
    return { stream: localStream, track: existing };
  }
  const mediaDevices = navigator?.mediaDevices;
  if (!mediaDevices?.getUserMedia) return null;
  if (!micInFlight) {
    micInFlight = mediaDevices
      .getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false })
      .catch(() => mediaDevices.getUserMedia({ audio: true, video: false }))
      .then((stream) => {
        const track = stream?.getAudioTracks()?.[0] || null;
        if (!track) return null;
        configureAudioTrack(track);
        return { stream, track };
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
