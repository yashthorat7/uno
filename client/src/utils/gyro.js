let iosGranted = false;

export function isGyroSupported() {
  return (
    typeof window !== 'undefined' &&
    ('DeviceOrientationEvent' in window ||
      'RelativeOrientationSensor' in window ||
      'DeviceMotionEvent' in window)
  );
}

export function canBindGyroSilently() {
  if (!isGyroSupported()) return false;
  return typeof window.DeviceOrientationEvent?.requestPermission !== 'function' || iosGranted;
}

async function isMotionPermissionDenied() {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return false;
  for (const name of ['gyroscope', 'accelerometer']) {
    try {
      const status = await navigator.permissions.query({ name });
      if (status?.state === 'denied') return true;
    } catch {
      // unsupported permission name in this browser
    }
  }
  return false;
}

function probeRelativeSensor() {
  if (typeof window === 'undefined' || typeof window.RelativeOrientationSensor !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    let sensor = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try {
        sensor?.stop();
      } catch {
        // ignore stop errors on unstarted sensor
      }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(true), 220);
    try {
      sensor = new window.RelativeOrientationSensor({ frequency: 60 });
      sensor.addEventListener(
        'reading',
        () => {
          clearTimeout(timer);
          finish(true);
        },
        { once: true }
      );
      sensor.addEventListener(
        'error',
        (ev) => {
          clearTimeout(timer);
          const name = ev?.error?.name;
          finish(name === 'NotAllowedError' || name === 'SecurityError' ? false : null);
        },
        { once: true }
      );
      sensor.start();
    } catch (err) {
      clearTimeout(timer);
      const name = err?.name;
      finish(name === 'NotAllowedError' || name === 'SecurityError' ? false : null);
    }
  });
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
  if (await isMotionPermissionDenied()) return false;
  const sensorOk = await probeRelativeSensor();
  if (sensorOk === false) return false;
  return true;
}

export function resetGyroPermissionForTests() {
  iosGranted = false;
}
