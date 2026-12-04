import { DEFAULT_ICE_SERVERS } from '@uno/shared';

let wakeInFlight = null;

export async function wakeServer() {
  if (wakeInFlight) return wakeInFlight;
  wakeInFlight = (async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const res = await fetch('/health');
        if (res.ok) return true;
      } catch {
        // retry while server wakes up
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    return false;
  })().finally(() => {
    wakeInFlight = null;
  });
  return wakeInFlight;
}

export async function fetchIceServers() {
  try {
    const res = await fetch('/api/voice/ice');
    if (!res.ok) return [...DEFAULT_ICE_SERVERS];
    const data = await res.json();
    return Array.isArray(data?.iceServers) && data.iceServers.length > 0
      ? data.iceServers
      : [...DEFAULT_ICE_SERVERS];
  } catch {
    return [...DEFAULT_ICE_SERVERS];
  }
}
