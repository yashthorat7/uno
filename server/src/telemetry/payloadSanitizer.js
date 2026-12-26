import {
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  clampInt,
  normalizeRoomCode,
  resolveGameMode,
  sanitizePlayerName,
  sanitizeRoomSettings
} from '@uno/shared';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_PAGES = new Set(['/', '/avatar', '/create', '/bots', '/join', '/lobby', '/game']);

export function isValidUuid(val) {
  return typeof val === 'string' && UUID_RE.test(val.trim());
}

export function cleanClientId(raw) {
  const s = String(raw || '')
    .trim()
    .slice(0, 64);
  return s || null;
}

export function cleanNameVersion(raw) {
  return clampInt(raw, 1, 1_000_000, 1);
}

export function cleanShortText(raw, max = 48) {
  const s = String(raw || '').trim().slice(0, max);
  return s || null;
}

export function cleanPagePath(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const pathOnly = raw.trim().split(/[?#]/)[0].toLowerCase();
  const normalized = pathOnly === '/home' || pathOnly === '' ? '/' : pathOnly;
  return ALLOWED_PAGES.has(normalized) ? normalized : null;
}

export function cleanRoomRef(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  if (trimmed === 'BOTS') return 'BOTS';
  const code = normalizeRoomCode(trimmed, LIMITS.ROOM_CODE_LEN);
  return code.length === LIMITS.ROOM_CODE_LEN ? code : null;
}

export function buildDeviceObject(meta = {}, prev = {}) {
  const prevObj = prev && typeof prev === 'object' ? prev : typeof prev === 'string' ? { type: prev } : {};
  const type =
    (meta.deviceType && meta.deviceType !== 'unknown' ? meta.deviceType : null) || prevObj.type || null;
  const os = (meta.os && meta.os !== 'unknown' ? meta.os : null) || prevObj.os || null;
  const browser =
    (meta.browser && meta.browser !== 'unknown' ? meta.browser : null) || prevObj.browser || null;
  const screen = cleanShortText(meta.screen, 24) || prevObj.screen || null;
  const lang = cleanShortText(meta.lang, 24) || prevObj.lang || null;
  const pwa = meta.pwa !== undefined ? Boolean(meta.pwa) : Boolean(prevObj.pwa);

  const out = {
    ...(type ? { type } : {}),
    ...(os ? { os } : {}),
    ...(browser ? { browser } : {}),
    ...(screen ? { screen } : {}),
    ...(lang ? { lang } : {}),
    ...(pwa ? { pwa: true } : {})
  };
  return Object.keys(out).length > 0 ? out : null;
}

export function formatDeviceLabel(dev) {
  if (!dev || typeof dev !== 'object') return null;
  const parts = [dev.type, dev.os, dev.browser].filter(Boolean);
  if (dev.pwa) parts.push('PWA');
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function extractCompactSettings(settings, modeOrRoom) {
  if (!settings || typeof settings !== 'object') return {};
  const clean = sanitizeRoomSettings(settings, DEFAULT_ROOM_SETTINGS);
  const isBots = modeOrRoom === 'bots' || modeOrRoom === 'BOTS';
  return {
    roomSize: clean.roomSize,
    gameMode: clean.gameMode || resolveGameMode(clean),
    mistakeMode: clean.mistakeMode,
    startingCards: clean.startingCards,
    turnTimeout: clean.turnTimeout,
    voiceCall: isBots ? false : Boolean(clean.voiceCall),
    endOnFirstWinner: Boolean(clean.endOnFirstWinner),
    seatingMode: isBots ? null : clean.seatingMode,
    unoRule: Boolean(clean.unoRule),
    allowTwins: Boolean(clean.allowTwins),
    stackPlus2: Boolean(clean.stackPlus2),
    stackPlus4: Boolean(clean.stackPlus4),
    stackPlus4OnPlus2: Boolean(clean.stackPlus4OnPlus2),
    skipAfterDrawPenalty: Boolean(clean.skipAfterDrawPenalty),
    playDrawnCard: Boolean(clean.playDrawnCard),
    drawUntilPlayable: Boolean(clean.drawUntilPlayable),
    reverseAsSkipInTwo: Boolean(clean.reverseAsSkipInTwo),
    restrictWild4: Boolean(clean.restrictWild4),
    showTurnRing: Boolean(clean.showTurnRing)
  };
}

export function normalizeCompactPlayers(list) {
  const seen = new Set();
  const out = [];
  for (const p of Array.isArray(list) ? list : []) {
    const id = cleanClientId(p?.id ?? p?.clientId);
    if (!id) continue;
    const v = cleanNameVersion(p?.v ?? p?.nameVersion ?? 1);
    const key = `${id}:${v}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      name: sanitizePlayerName(p?.name ?? p?.playerName, 'Player'),
      v
    });
  }
  return out;
}

export function sanitizeTelemetryPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const type = String(raw.type || '').trim();
  const clientId = cleanClientId(raw.clientId);
  const name = raw.name ? sanitizePlayerName(raw.name, '') : null;
  const nameVersion = raw.nameVersion !== undefined ? cleanNameVersion(raw.nameVersion) : 1;
  const tz = cleanShortText(raw.tz, 64);
  const screen = cleanShortText(raw.screen, 24);
  const lang = cleanShortText(raw.lang, 24);
  const pwa = Boolean(raw.pwa);
  const page = cleanPagePath(raw.page);
  const room = cleanRoomRef(raw.room);

  const extra = {
    ...(tz ? { tz } : {}),
    ...(screen ? { screen } : {}),
    ...(lang ? { lang } : {}),
    ...(pwa ? { pwa } : {})
  };

  if (type === 'app_open') {
    return {
      type,
      clientId,
      name,
      nameVersion,
      page: page || (room && room !== 'BOTS' ? '/lobby' : '/'),
      ...(room ? { room } : {}),
      ...extra
    };
  }
  if (type === 'page_open') {
    if (!page) return null;
    return {
      type,
      clientId,
      name,
      nameVersion,
      page,
      ...(room ? { room } : {}),
      ...extra
    };
  }
  if (type === 'name_change') {
    if (!clientId || !name) return null;
    return {
      type,
      clientId,
      name,
      nameVersion,
      ...(page ? { page } : {}),
      ...(room ? { room } : {})
    };
  }
  if (type === 'bot_match_start') {
    if (!isValidUuid(raw.matchId)) return null;
    const roomSize = clampInt(raw.roomSize, LIMITS.MIN_PLAYERS, LIMITS.MAX_PLAYERS, 4);
    const settings =
      raw.settings && typeof raw.settings === 'object'
        ? extractCompactSettings({ ...raw.settings, roomSize }, 'BOTS')
        : null;
    return {
      type,
      matchId: raw.matchId.trim(),
      clientId,
      name: name || 'Player',
      nameVersion,
      roomSize,
      ...(settings ? { settings } : {}),
      ...extra
    };
  }
  if (type === 'bot_match_ping') {
    if (!isValidUuid(raw.matchId)) return null;
    return {
      type,
      matchId: raw.matchId.trim(),
      clientId
    };
  }
  if (type === 'bot_match_end') {
    if (!isValidUuid(raw.matchId)) return null;
    const roomSize = clampInt(raw.roomSize, LIMITS.MIN_PLAYERS, LIMITS.MAX_PLAYERS, 4);
    const durationSec = clampInt(raw.durationSec, 0, 86400, 0);
    const settings =
      raw.settings && typeof raw.settings === 'object'
        ? extractCompactSettings({ ...raw.settings, roomSize }, 'BOTS')
        : null;
    const rank =
      Number.isInteger(raw.rank) && raw.rank >= 1 && raw.rank <= LIMITS.MAX_PLAYERS
        ? raw.rank
        : null;
    const endReason = cleanShortText(raw.endReason, 32);
    return {
      type,
      matchId: raw.matchId.trim(),
      clientId,
      name: name || 'Player',
      nameVersion,
      roomSize,
      durationSec,
      finished: Boolean(raw.finished),
      humanWon: Boolean(raw.humanWon),
      ...(rank ? { rank } : {}),
      ...(endReason ? { endReason } : {}),
      ...(settings ? { settings } : {})
    };
  }
  return null;
}
