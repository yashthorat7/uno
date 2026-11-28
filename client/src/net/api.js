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

export async function verifySession(token) {
  if (!token) return false;
  try {
    const res = await fetch('/api/auth/verify', {
      headers: { Authorization: `Bearer ${token}` }
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function submitPasscode(passcode) {
  try {
    const res = await fetch('/api/passcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode })
    });
    if (!res.ok) return { ok: false, reachable: true };
    const data = await res.json();
    return { ok: Boolean(data?.token), token: data?.token || null, reachable: true };
  } catch {
    return { ok: false, reachable: false };
  }
}

const FALLBACK_ICE_SERVERS = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

export async function fetchIceServers(token) {
  if (!token) return FALLBACK_ICE_SERVERS;
  try {
    const res = await fetch('/api/voice/ice', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return FALLBACK_ICE_SERVERS;
    const data = await res.json();
    return Array.isArray(data?.iceServers) && data.iceServers.length > 0
      ? data.iceServers
      : FALLBACK_ICE_SERVERS;
  } catch {
    return FALLBACK_ICE_SERVERS;
  }
}
