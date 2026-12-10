import { getClientId, readStorage, removeStorage, writeStorage } from '@/utils/storage.js';

const TELEMETRY_URL = '/api/telemetry';
const PENDING_BOT_KEY = 'pendingBotMatch';
const SESSION_OPEN_KEY = 'uno:appOpenSent';
let appOpenSent = false;
let lastTrackedPageKey = null;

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

function isAutomatedBrowser() {
  return typeof navigator !== 'undefined' && Boolean(navigator.webdriver);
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
  if (typeof window === 'undefined' || isAutomatedBrowser()) return;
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

export function flushPendingBotMatch() {
  const pending = readStorage(PENDING_BOT_KEY, null);
  if (!pending?.matchId) return;
  removeStorage(PENDING_BOT_KEY);
  const startedAt = Number(pending.startedAt) || Date.now();
  const lastSeenAt = Math.max(startedAt, Number(pending.lastSeenAt) || startedAt);
  const durationSec = Math.max(0, Math.round((lastSeenAt - startedAt) / 1000));
  sendTelemetry({
    type: 'bot_match_end',
    matchId: pending.matchId,
    name: pending.name,
    nameVersion: pending.nameVersion,
    roomSize: pending.roomSize,
    settings: pending.settings,
    durationSec,
    finished: false,
    humanWon: false,
    endReason: 'left'
  });
}

export function trackAppOpen({ name, nameVersion, page = '/', room = null } = {}) {
  if (isAutomatedBrowser()) return;
  flushPendingBotMatch();
  lastTrackedPageKey = `${page || '/'}|${room || ''}`;
  if (appOpenSent) return;
  try {
    if (window.sessionStorage?.getItem(SESSION_OPEN_KEY)) {
      appOpenSent = true;
      return;
    }
    window.sessionStorage?.setItem(SESSION_OPEN_KEY, '1');
  } catch {
    // ignore unavailable sessionStorage
  }
  appOpenSent = true;
  sendTelemetry({
    type: 'app_open',
    name,
    nameVersion,
    page: page || '/',
    ...(room ? { room } : {}),
    ...getClientContext()
  });
}

export function trackPageOpen({ page, room = null, name, nameVersion } = {}) {
  if (!page || isAutomatedBrowser()) return;
  const key = `${page}|${room || ''}`;
  if (key === lastTrackedPageKey) return;
  lastTrackedPageKey = key;
  sendTelemetry({
    type: 'page_open',
    page,
    ...(room ? { room } : {}),
    name,
    nameVersion,
    ...getClientContext()
  });
}

export function trackNameChange({ name, nameVersion, page = '/avatar', room = null }) {
  if (!name) return;
  sendTelemetry({
    type: 'name_change',
    name,
    nameVersion,
    ...(page ? { page } : {}),
    ...(room ? { room } : {})
  });
}

export function trackBotMatchStart({ matchId, name, nameVersion, roomSize, settings }) {
  if (!matchId) return;
  flushPendingBotMatch();
  const now = Date.now();
  writeStorage(PENDING_BOT_KEY, {
    matchId,
    startedAt: now,
    lastSeenAt: now,
    name,
    nameVersion,
    roomSize,
    settings
  });
  sendTelemetry({
    type: 'bot_match_start',
    matchId,
    name,
    nameVersion,
    roomSize,
    settings,
    ...getClientContext()
  });
}

export function trackBotMatchPing({ matchId, beacon = false } = {}) {
  if (!matchId) return;
  const pending = readStorage(PENDING_BOT_KEY, null);
  if (pending?.matchId === matchId) {
    writeStorage(PENDING_BOT_KEY, { ...pending, lastSeenAt: Date.now() });
  }
  sendTelemetry({ type: 'bot_match_ping', matchId }, { beacon });
}

export function trackBotMatchEnd({
  matchId,
  name,
  nameVersion,
  durationSec,
  finished,
  humanWon,
  rank = null,
  endReason = null,
  roomSize,
  settings = null,
  beacon = false
}) {
  if (!matchId) return;
  const pending = readStorage(PENDING_BOT_KEY, null);
  if (pending?.matchId === matchId) removeStorage(PENDING_BOT_KEY);
  sendTelemetry(
    {
      type: 'bot_match_end',
      matchId,
      name,
      nameVersion,
      durationSec,
      finished: Boolean(finished),
      humanWon: Boolean(humanWon),
      ...(Number.isInteger(rank) && rank >= 1 ? { rank } : {}),
      ...(endReason ? { endReason } : {}),
      roomSize,
      ...(settings ? { settings } : {})
    },
    { beacon }
  );
}
