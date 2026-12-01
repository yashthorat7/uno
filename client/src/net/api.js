import { DEFAULT_ICE_SERVERS } from '@uno/shared';

let cachedPasscodeLength = null;
let wakeInFlight = null;

export function resetPasscodeLengthCache() {
  cachedPasscodeLength = null;
}

export async function wakeServer() {
  if (wakeInFlight) return wakeInFlight;
  wakeInFlight = (async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const res = await fetch('/health');
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (Number.isInteger(data?.passcodeLength) && data.passcodeLength > 0) {
            cachedPasscodeLength = data.passcodeLength;
          }
          return true;
        }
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

export async function getPasscodeLength({ fresh = false } = {}) {
  if (fresh) cachedPasscodeLength = null;
  if (cachedPasscodeLength) return cachedPasscodeLength;
  await wakeServer();
  return cachedPasscodeLength;
}

export async function verifySessionStatus(token) {
  if (!token) return { ok: false, unauthorized: true };
  try {
    const res = await fetch('/api/auth/verify', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) return { ok: true, unauthorized: false };
    return { ok: false, unauthorized: res.status === 401 || res.status === 403 };
  } catch {
    return { ok: false, unauthorized: false };
  }
}

export async function verifySession(token) {
  return (await verifySessionStatus(token)).ok;
}

export async function getPasscodeStatus() {
  try {
    const res = await fetch('/api/passcode/status');
    if (!res.ok) return { blocked: false, retryAfterMs: 0 };
    const data = await res.json();
    const retryAfterMs = Number(data?.retryAfterMs);
    return {
      blocked: Boolean(data?.blocked),
      retryAfterMs: Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? retryAfterMs : 0
    };
  } catch {
    return { blocked: false, retryAfterMs: 0 };
  }
}

export async function submitPasscode(passcode) {
  try {
    const res = await fetch('/api/passcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode })
    });
    if (!res.ok) {
      const retryAfterSec = Number(res.headers?.get?.('Retry-After') || 0);
      const retryAfterMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : 0;
      return {
        ok: false,
        reachable: true,
        rateLimited: res.status === 429 || retryAfterMs > 0,
        retryAfterMs
      };
    }
    const data = await res.json();
    return { ok: Boolean(data?.token), token: data?.token || null, reachable: true };
  } catch {
    return { ok: false, reachable: false, rateLimited: false, retryAfterMs: 0 };
  }
}

export async function fetchIceServers(token) {
  if (!token) return [...DEFAULT_ICE_SERVERS];
  try {
    const res = await fetch('/api/voice/ice', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return [...DEFAULT_ICE_SERVERS];
    const data = await res.json();
    return Array.isArray(data?.iceServers) && data.iceServers.length > 0
      ? data.iceServers
      : [...DEFAULT_ICE_SERVERS];
  } catch {
    return [...DEFAULT_ICE_SERVERS];
  }
}
