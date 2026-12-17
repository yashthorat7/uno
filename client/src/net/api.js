import { DEFAULT_ICE_SERVERS } from '@uno/shared';

const ICE_FETCH_TIMEOUT_MS = 3500;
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

export async function fetchIceConfig() {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), ICE_FETCH_TIMEOUT_MS) : null;
  try {
    const res = await fetch(
      '/api/voice/ice',
      controller ? { signal: controller.signal, cache: 'no-store' } : { cache: 'no-store' }
    );
    if (!res.ok) return { iceServers: [...DEFAULT_ICE_SERVERS], hasTurn: false };
    const data = await res.json();
    const iceServers =
      Array.isArray(data?.iceServers) && data.iceServers.length > 0
        ? data.iceServers
        : [...DEFAULT_ICE_SERVERS];
    return { iceServers, hasTurn: Boolean(data?.hasTurn) };
  } catch {
    return { iceServers: [...DEFAULT_ICE_SERVERS], hasTurn: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchIceServers() {
  const { iceServers } = await fetchIceConfig();
  return iceServers;
}
