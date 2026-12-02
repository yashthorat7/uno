import { LIMITS, SINGLE_TAB_LOCK, normalizeRoomCode } from '@uno/shared';

const STORAGE_PREFIX = 'uno:v1:';
const TAB_ID_KEY = 'uno:tabId';
const CLIENT_ID_KEY = 'clientId';
const PENDING_ROOM_KEY = 'uno:pendingRoom';
const LAST_ROOM_KEY = 'lastRoom';
const SESSION_LAST_ROOM_KEY = `${STORAGE_PREFIX}${LAST_ROOM_KEY}`;
let cachedClientId = null;

function createClientId() {
  return `u_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function getClientId() {
  if (cachedClientId) return cachedClientId;
  if (SINGLE_TAB_LOCK) {
    const saved = readStorage(CLIENT_ID_KEY, '');
    if (typeof saved === 'string' && saved) {
      cachedClientId = saved;
      return saved;
    }
    let legacy = '';
    try {
      legacy = window.sessionStorage.getItem(TAB_ID_KEY) || '';
    } catch {
      legacy = '';
    }
    const id = legacy || createClientId();
    writeStorage(CLIENT_ID_KEY, id);
    cachedClientId = id;
    return id;
  }
  try {
    let id = window.sessionStorage.getItem(TAB_ID_KEY);
    if (!id) {
      id = createClientId();
      window.sessionStorage.setItem(TAB_ID_KEY, id);
    }
    cachedClientId = id;
    return id;
  } catch {
    cachedClientId = createClientId();
    return cachedClientId;
  }
}

export function createHostKey() {
  return `hk_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function readLastRoom() {
  let saved = null;
  if (SINGLE_TAB_LOCK) {
    saved = readStorage(LAST_ROOM_KEY, null);
  } else {
    try {
      const raw = window.sessionStorage.getItem(SESSION_LAST_ROOM_KEY);
      saved = raw ? JSON.parse(raw) : null;
    } catch {
      saved = null;
    }
  }
  if (!saved || typeof saved.code !== 'string' || !saved.code) return null;
  return {
    code: saved.code.toUpperCase(),
    hostKey: typeof saved.hostKey === 'string' && saved.hostKey ? saved.hostKey : null,
    isHost: Boolean(saved.isHost)
  };
}

export function writeLastRoom(data) {
  if (!data?.code) return;
  const payload = {
    code: String(data.code).toUpperCase(),
    hostKey: data.hostKey || null,
    isHost: Boolean(data.isHost)
  };
  if (SINGLE_TAB_LOCK) {
    writeStorage(LAST_ROOM_KEY, payload);
    return;
  }
  try {
    window.sessionStorage.setItem(SESSION_LAST_ROOM_KEY, JSON.stringify(payload));
  } catch {
    return;
  }
}

export function clearLastRoom(expectedCode = '') {
  if (expectedCode) {
    const cur = readLastRoom();
    if (!cur || cur.code !== String(expectedCode).toUpperCase()) return;
  }
  if (SINGLE_TAB_LOCK) {
    removeStorage(LAST_ROOM_KEY);
    return;
  }
  try {
    window.sessionStorage.removeItem(SESSION_LAST_ROOM_KEY);
  } catch {
    return;
  }
}

export function readRoomFromUrl(maxLen = LIMITS.ROOM_CODE_LEN) {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = normalizeRoomCode(params.get('room'), maxLen);
    return code.length === maxLen ? code : '';
  } catch {
    return '';
  }
}

export function readPendingRoom(maxLen = LIMITS.ROOM_CODE_LEN) {
  try {
    const code = normalizeRoomCode(window.sessionStorage.getItem(PENDING_ROOM_KEY), maxLen);
    return code.length === maxLen ? code : '';
  } catch {
    return '';
  }
}

export function writePendingRoom(code) {
  try {
    const clean = String(code || '')
      .trim()
      .toUpperCase();
    if (clean) window.sessionStorage.setItem(PENDING_ROOM_KEY, clean);
    else window.sessionStorage.removeItem(PENDING_ROOM_KEY);
  } catch {
    return;
  }
}

export function syncLobbyUrl(code, { push = false } = {}) {
  try {
    const clean = String(code || '')
      .trim()
      .toUpperCase();
    const target = clean ? `/lobby?room=${encodeURIComponent(clean)}` : '/';
    const current = `${window.location.pathname}${window.location.search}`;
    if (current === target) return;
    if (push) window.history.pushState(null, '', target);
    else window.history.replaceState(null, '', target);
  } catch {
    return;
  }
}

export function syncGameUrl({ push = false } = {}) {
  try {
    const target = '/game';
    const current = `${window.location.pathname}${window.location.search}`;
    if (current === target) return;
    if (push) window.history.pushState(null, '', target);
    else window.history.replaceState(null, '', target);
  } catch {
    return;
  }
}

export function readStorage(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    return;
  }
}

export function removeStorage(key) {
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    return;
  }
}

export async function clearAllStorage() {
  cachedClientId = null;
  try {
    window.localStorage.clear();
  } catch {
    /* ignore unavailable storage */
  }
  try {
    window.sessionStorage.clear();
  } catch {
    /* ignore unavailable storage */
  }
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    return;
  }
}
