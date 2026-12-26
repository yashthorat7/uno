const EXTERNAL_LABEL_RE =
  /bluetooth|airpods|buds|headset|headphone|hands[- ]?free|earphone|earbud|hfp|sco|a2dp|usb|jabra|sony|bose|beats|jbl|sennheiser|anker|soundcore/i;

const DEFAULT_PREFIX_RE = /^default\s*-\s*/i;

export function applyOutputSink(target, sinkId = '') {
  if (!target || typeof target.setSinkId !== 'function') {
    return Promise.resolve(false);
  }
  try {
    const result = target.setSinkId(sinkId);
    if (result && typeof result.then === 'function') {
      return result.then(
        () => true,
        () => false
      );
    }
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

export function setAudioSessionHint(type) {
  if (typeof navigator === 'undefined' || !navigator?.audioSession) {
    return false;
  }
  try {
    navigator.audioSession.type = type;
    return true;
  } catch {
    return false;
  }
}

export function createDebouncedDeviceWatcher(onChange, delayMs = 350) {
  const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
  if (!mediaDevices?.addEventListener) return () => {};
  let timer = null;
  const handleChange = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange?.();
    }, delayMs);
    timer.unref?.();
  };
  mediaDevices.addEventListener('devicechange', handleChange);
  return () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    mediaDevices.removeEventListener?.('devicechange', handleChange);
  };
}

export function resumeAudioContextSafe(ctx) {
  if (!ctx) return Promise.resolve(false);
  if (ctx.state !== 'suspended' && ctx.state !== 'interrupted') {
    return Promise.resolve(false);
  }
  if (typeof ctx.resume !== 'function') return Promise.resolve(false);
  try {
    const result = ctx.resume();
    if (result && typeof result.then === 'function') {
      return result.then(
        () => true,
        () => false
      );
    }
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

export function isBluetoothOrExternalLabel(label) {
  if (typeof label !== 'string' || !label.trim()) return false;
  return EXTERNAL_LABEL_RE.test(label);
}

function stripDefaultPrefix(label) {
  return String(label || '')
    .replace(DEFAULT_PREFIX_RE, '')
    .trim()
    .toLowerCase();
}

export async function detectDefaultInputChange(prevTrack) {
  const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
  if (!prevTrack || !mediaDevices?.enumerateDevices) return false;
  let devices;
  try {
    devices = await mediaDevices.enumerateDevices();
  } catch {
    return false;
  }
  if (!Array.isArray(devices) || devices.length === 0) return false;
  const inputs = devices.filter((d) => d?.kind === 'audioinput');
  if (inputs.length === 0) return false;

  const prevSettings = prevTrack.getSettings?.() || {};
  const prevGroupId = prevSettings.groupId || '';
  const prevDeviceId = prevSettings.deviceId || '';
  const prevLabel = stripDefaultPrefix(prevTrack.label);

  const defaultDev = inputs.find((d) => d.deviceId === 'default');
  if (defaultDev) {
    // chrome desktop exposes default as an alias sharing groupId with the real device
    if (defaultDev.groupId && prevGroupId) {
      return defaultDev.groupId !== prevGroupId;
    }
    const defaultLabel = stripDefaultPrefix(defaultDev.label);
    if (defaultLabel && prevLabel) {
      return defaultLabel !== prevLabel;
    }
    return false;
  }

  if (prevDeviceId && inputs.some((d) => d.deviceId)) {
    return !inputs.some((d) => d.deviceId === prevDeviceId);
  }
  return false;
}
