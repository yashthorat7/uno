import { getClientId } from '@/utils/storage.js';

const TELEMETRY_URL = '/api/telemetry';
let appOpenSent = false;

export function createUuid() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getClientContext() {
  const ctx = {};
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) ctx.tz = tz;
  } catch {
    // ignore intl errors
  }
  if (typeof window !== 'undefined') {
    if (window.screen?.width && window.screen?.height) {
      ctx.screen = `${window.screen.width}x${window.screen.height}`;
    }
    const standalone =
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      Boolean(typeof navigator !== 'undefined' && navigator.standalone);
    if (standalone) ctx.pwa = true;
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    ctx.lang = navigator.language;
  }
  return ctx;
}

function sendTelemetry(payload, { beacon = false } = {}) {
  if (typeof window === 'undefined') return;
  let body;
  try {
    body = JSON.stringify({
      ...payload,
      clientId: payload.clientId || getClientId()
    });
  } catch {
    return;
  }

  if (beacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = typeof Blob === 'function' ? new Blob([body], { type: 'application/json' }) : body;
      if (navigator.sendBeacon(TELEMETRY_URL, blob)) return;
    } catch {
      // fall through to keepalive fetch
    }
  }

  if (typeof fetch === 'function') {
    try {
      void fetch(TELEMETRY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: Boolean(beacon)
      }).catch(() => {});
    } catch {
      // ignore relative-url fetch errors in non-browser test globals
    }
  }
}

export function trackAppOpen({ name, nameVersion } = {}) {
  if (appOpenSent) return;
  appOpenSent = true;
  sendTelemetry({ type: 'app_open', name, nameVersion, ...getClientContext() });
}

export function trackNameChange({ name, nameVersion }) {
  if (!name) return;
  sendTelemetry({ type: 'name_change', name, nameVersion });
}

export function trackBotMatchStart({ matchId, name, nameVersion, roomSize }) {
  if (!matchId) return;
  sendTelemetry({ type: 'bot_match_start', matchId, name, nameVersion, roomSize, ...getClientContext() });
}

export function trackBotMatchEnd({
  matchId,
  name,
  nameVersion,
  durationSec,
  finished,
  humanWon,
  roomSize,
  beacon = false
}) {
  if (!matchId) return;
  sendTelemetry(
    {
      type: 'bot_match_end',
      matchId,
      name,
      nameVersion,
      durationSec,
      finished: Boolean(finished),
      humanWon: Boolean(humanWon),
      roomSize
    },
    { beacon }
  );
}
