let iosGranted = false;

export function isGyroSupported() {
  return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
}

export function canBindGyroSilently() {
  if (!isGyroSupported()) return false;
  return typeof window.DeviceOrientationEvent.requestPermission !== 'function' || iosGranted;
}

export async function requestGyroPermission() {
  if (!isGyroSupported()) return false;
  const DeviceOri = window.DeviceOrientationEvent;
  if (typeof DeviceOri?.requestPermission === 'function') {
    if (iosGranted) return true;
    try {
      const res = await DeviceOri.requestPermission();
      iosGranted = res === 'granted';
      return iosGranted;
    } catch {
      iosGranted = false;
      return false;
    }
  }
  return true;
}

export function resetGyroPermissionForTests() {
  iosGranted = false;
}
