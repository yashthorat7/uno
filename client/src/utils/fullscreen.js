export function isStandalonePwa() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    window.navigator?.standalone === true
  );
}

export function isIosSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iDevice =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return iDevice && !window.MSStream;
}

export function isFullscreen() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement || document.webkitFullscreenElement || isStandalonePwa()
  );
}

export async function requestGameFullscreen() {
  if (typeof document === 'undefined' || isFullscreen()) return true;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (typeof req !== 'function') return false;
  try {
    await req.call(el);
    return true;
  } catch {
    return false;
  }
}

export async function exitGameFullscreen() {
  if (typeof document === 'undefined' || !isFullscreen() || isStandalonePwa()) return false;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (typeof exit !== 'function') return false;
  try {
    await exit.call(document);
    return true;
  } catch {
    return false;
  }
}

export async function toggleGameFullscreen() {
  if (isFullscreen()) return exitGameFullscreen();
  return requestGameFullscreen();
}

export function subscribeFullscreen(onChange) {
  if (typeof document === 'undefined') return () => {};
  document.addEventListener('fullscreenchange', onChange);
  document.addEventListener('webkitfullscreenchange', onChange);
  return () => {
    document.removeEventListener('fullscreenchange', onChange);
    document.removeEventListener('webkitfullscreenchange', onChange);
  };
}
