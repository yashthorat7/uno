import { randomUUID } from 'node:crypto';
import { LIMITS, clampInt, sanitizePlayerName } from '@uno/shared';
import * as defaultDb from './db.js';
import * as defaultGeo from './geo.js';
import { isPublicIp } from './geo.js';
import * as defaultStats from './statsUpdater.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function roundTo(val, digits) {
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

export function normalizeIp(raw) {
  const candidates = String(raw || '')
    .split(',')
    .map((s) => s.trim().replace(/^::ffff:/i, '').slice(0, 64))
    .filter(Boolean);
  if (candidates.length === 0) return null;
  return candidates.find(isPublicIp) || candidates[0];
}

export function parseUserAgent(rawUa) {
  const ua = String(rawUa || '').trim();
  if (!ua) {
    return { deviceType: 'unknown', os: 'unknown', browser: 'unknown' };
  }

  let deviceType = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry/i.test(ua)) {
    deviceType = 'mobile';
  }

  let os = 'unknown';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'unknown';
  if (/Edg\/|EdgiOS|EdgA/i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser\//i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\/|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return { deviceType, os, browser };
}

function parseAcceptLanguage(raw) {
  const first = String(raw || '')
    .split(',')[0]
    ?.split(';')[0]
    ?.trim()
    .slice(0, 24);
  return first || null;
}

function pickGeoHeaders(headers = {}) {
  const out = {};
  for (const key of [
    'cf-ipcountry',
    'cf-ipcity',
    'cf-region',
    'cf-timezone',
    'cf-iplatitude',
    'cf-iplongitude',
    'x-vercel-ip-country',
    'x-vercel-ip-city',
    'x-vercel-ip-country-region',
    'x-vercel-ip-timezone',
    'x-vercel-ip-latitude',
    'x-vercel-ip-longitude'
  ]) {
    if (headers[key]) out[key] = headers[key];
  }
  return out;
}

export function extractClientMeta(reqOrSocket) {
  const headers = reqOrSocket?.headers || reqOrSocket?.handshake?.headers || {};
  const rawIp =
    headers['cf-connecting-ip'] ||
    headers['true-client-ip'] ||
    headers['x-real-ip'] ||
    (typeof headers['x-forwarded-for'] === 'string' && headers['x-forwarded-for']) ||
    reqOrSocket?.ip ||
    reqOrSocket?.handshake?.address ||
    reqOrSocket?.socket?.remoteAddress ||
    '';
  const ipAddress = normalizeIp(rawIp);
  const ua = headers['user-agent'] || '';
  const lang = parseAcceptLanguage(headers['accept-language']);
  const geoHeaders = pickGeoHeaders(headers);
  return {
    ipAddress,
    ...parseUserAgent(ua),
    ...(lang ? { lang } : {}),
    ...(Object.keys(geoHeaders).length > 0 ? { geoHeaders } : {})
  };
}

export function isValidUuid(val) {
  return typeof val === 'string' && UUID_RE.test(val.trim());
}

function cleanClientId(raw) {
  const s = String(raw || '')
    .trim()
    .slice(0, 64);
  return s || null;
}

function cleanNameVersion(raw) {
  return clampInt(raw, 1, 1_000_000, 1);
}

function cleanShortText(raw, max = 48) {
  const s = String(raw || '').trim().slice(0, max);
  return s || null;
}

function buildDeviceObject(meta = {}, prev = {}) {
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

function formatDeviceShort(meta = {}) {
  const parts = [meta.deviceType, meta.os, meta.browser].filter((v) => v && v !== 'unknown');
  return parts.length > 0 ? parts.join(' / ') : null;
}

function normalizeCompactPlayers(list) {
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
      v,
      ...(p?.ip ? { ip: p.ip } : {}),
      ...(p?.loc ? { loc: p.loc } : {}),
      ...(p?.device ? { device: p.device } : {})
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

  const extra = {
    ...(tz ? { tz } : {}),
    ...(screen ? { screen } : {}),
    ...(lang ? { lang } : {}),
    ...(pwa ? { pwa } : {})
  };

  if (type === 'app_open') {
    return { type, clientId, name, nameVersion, ...extra };
  }
  if (type === 'name_change') {
    if (!clientId || !name) return null;
    return { type, clientId, name, nameVersion };
  }
  if (type === 'bot_match_start') {
    if (!isValidUuid(raw.matchId)) return null;
    const roomSize = clampInt(raw.roomSize, LIMITS.MIN_PLAYERS, LIMITS.MAX_PLAYERS, 4);
    return {
      type,
      matchId: raw.matchId.trim(),
      clientId,
      name: name || 'Player',
      nameVersion,
      roomSize,
      ...extra
    };
  }
  if (type === 'bot_match_end') {
    if (!isValidUuid(raw.matchId)) return null;
    const roomSize = clampInt(raw.roomSize, LIMITS.MIN_PLAYERS, LIMITS.MAX_PLAYERS, 4);
    const durationSec = clampInt(raw.durationSec, 0, 86400, 0);
    return {
      type,
      matchId: raw.matchId.trim(),
      clientId,
      name: name || 'Player',
      nameVersion,
      roomSize,
      durationSec,
      finished: Boolean(raw.finished),
      humanWon: Boolean(raw.humanWon)
    };
  }
  return null;
}

export function createTelemetry({ db = defaultDb, stats = defaultStats, geo = defaultGeo } = {}) {
  const playerLocks = new Map();
  const matchLocks = new Map();

  function withKeyLock(map, key, fn) {
    if (!key) return Promise.resolve().then(fn);
    const prev = map.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    const tracked = next.finally(() => {
      if (map.get(key) === tracked) map.delete(key);
    });
    map.set(key, tracked);
    return next;
  }

  function runSafe(fn) {
    return Promise.resolve()
      .then(fn)
      .catch((err) => {
        process.stderr.write(`[telemetry] ${err?.message || err}\n`);
      });
  }

  async function resolveLoc(meta = {}) {
    const resolved = await geo.resolveIpLocation(meta?.ipAddress, meta?.geoHeaders);
    const tz = meta?.tz || resolved?.tz || null;
    if (!resolved && !tz) return null;
    const merged = {
      ...(resolved || {}),
      ...(tz ? { tz } : {})
    };
    if (!merged.label && tz) merged.label = tz;
    return merged;
  }

  async function writeLog({ event, player = null, ip = null, location = null, details = {} }) {
    if (!db.isDbEnabled() || !event) return;
    await db.query(
      `INSERT INTO logs (event, player, ip, location, details)
       VALUES ($1::text, $2::text, $3::text, $4::text, $5::jsonb);`,
      [
        event,
        player ? sanitizePlayerName(player, '') || null : null,
        ip || null,
        location || null,
        JSON.stringify(details && typeof details === 'object' ? details : {})
      ]
    );
  }

  async function upsertPlayer({
    clientId,
    playerName = null,
    nameVersion = 1,
    meta = {},
    loc = null,
    statDate = stats.statDateFor(new Date()),
    countOpen = false
  }) {
    const empty = {
      newPlayerTotal: false,
      newPlayerToday: false,
      newIpTotal: false,
      newIpToday: false,
      prevName: null,
      resolvedName: playerName || null
    };
    if (!db.isDbEnabled()) return empty;
    const cleanId = cleanClientId(clientId);
    if (!cleanId) return empty;

    return withKeyLock(playerLocks, cleanId, async () => {
      const existingRes = await db.query(
        'SELECT id, name, ip, data, last_day FROM players WHERE id = $1::text;',
        [cleanId]
      );
      const existing = existingRes?.rows?.[0] || null;
      const prevData =
        existing?.data && typeof existing.data === 'object' ? existing.data : {};

      const newPlayerTotal = !existing;
      const newPlayerToday = !existing || existing.last_day !== statDate;

      const incomingIp = meta?.ipAddress || null;
      const prevIp = existing?.ip || prevData.ip || null;
      let newIpTotal = false;
      let newIpToday = false;
      if (incomingIp && (newPlayerToday || prevIp !== incomingIp)) {
        const ipRes = await db.query(
          `SELECT
             EXISTS(SELECT 1 FROM players WHERE ip = $1::text) AS seen_ever,
             EXISTS(SELECT 1 FROM players WHERE last_day = $2::text AND ip = $1::text) AS seen_today;`,
          [incomingIp, statDate]
        );
        const ipRow = ipRes?.rows?.[0];
        newIpTotal = !ipRow?.seen_ever;
        newIpToday = !ipRow?.seen_today;
      }

      const cleanName = playerName ? sanitizePlayerName(playerName, '') : '';
      const ver = cleanNameVersion(nameVersion);
      const nextNames = { ...(prevData.names && typeof prevData.names === 'object' ? prevData.names : {}) };
      if (cleanName) nextNames[String(ver)] = cleanName;

      const nextVer = cleanName ? Math.max(Number(prevData.ver) || 1, ver) : Number(prevData.ver) || 1;
      const nextName =
        (cleanName && ver >= (Number(prevData.ver) || 1) ? cleanName : existing?.name) ||
        cleanName ||
        'Player';

      const ip = incomingIp || prevIp || null;
      const nextLoc = loc
        ? {
            ...(prevData.loc && typeof prevData.loc === 'object' ? prevData.loc : {}),
            ...loc
          }
        : prevData.loc || null;
      const device = buildDeviceObject(meta, prevData.device);

      const games = Number(prevData.games) || 0;
      const playSec = Number(prevData.playSec) || 0;
      const nextData = {
        ver: nextVer,
        names: nextNames,
        ...(nextLoc ? { loc: nextLoc } : {}),
        ...(device ? { device } : {}),
        opens: (Number(prevData.opens) || 0) + (countOpen ? 1 : 0),
        games,
        playSec,
        playMin: roundTo(playSec / 60, 2)
      };

      await db.query(
        `INSERT INTO players (id, name, ip, data, last_day, updated_at)
         VALUES ($1::text, $2::text, $3::text, $4::jsonb, $5::text, NOW())
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           ip = COALESCE(EXCLUDED.ip, players.ip),
           data = EXCLUDED.data,
           last_day = EXCLUDED.last_day,
           updated_at = NOW();`,
        [cleanId, nextName, ip, JSON.stringify(nextData), statDate]
      );

      return {
        newPlayerTotal,
        newPlayerToday,
        newIpTotal,
        newIpToday,
        prevName: existing?.name || null,
        resolvedName: nextName
      };
    });
  }

  async function creditPlayersGameStats(playerIds, durationSec) {
    if (!db.isDbEnabled()) return;
    const dur = Math.max(0, Math.round(Number(durationSec) || 0));
    const uniqueIds = [...new Set((Array.isArray(playerIds) ? playerIds : []).map(cleanClientId).filter(Boolean))];
    for (const id of uniqueIds) {
      await withKeyLock(playerLocks, id, async () => {
        await db.query(
          `UPDATE players
           SET data = jsonb_set(
                 jsonb_set(
                   jsonb_set(
                     COALESCE(data, '{}'::jsonb),
                     '{games}',
                     to_jsonb(COALESCE((data->>'games')::integer, 0) + 1)
                   ),
                   '{playSec}',
                   to_jsonb(COALESCE((data->>'playSec')::bigint, 0) + $2::bigint)
                 ),
                 '{playMin}',
                 to_jsonb(ROUND((COALESCE((data->>'playSec')::bigint, 0) + $2::bigint) / 60.0, 2))
               ),
               updated_at = NOW()
           WHERE id = $1::text;`,
          [id, dur]
        );
      });
    }
  }

  async function recordPlayerEvent({
    eventType,
    clientId = null,
    playerName = null,
    nameVersion = 1,
    meta = {},
    roomCode = null,
    matchId = null,
    details = {},
    skipStats = false
  }) {
    if (!db.isDbEnabled() || !eventType) return;
    const statDate = stats.statDateFor(new Date());
    const loc = await resolveLoc(meta);
    const flags = await upsertPlayer({
      clientId,
      playerName,
      nameVersion,
      meta,
      loc,
      statDate,
      countOpen: eventType === 'app_open'
    });

    const deviceObj = buildDeviceObject(meta);
    const cleanId = cleanClientId(clientId);
    const logDetails = {
      ...(cleanId ? { clientId: cleanId } : {}),
      ...(nameVersion ? { ver: cleanNameVersion(nameVersion) } : {}),
      ...(eventType === 'name_change' && flags.prevName && flags.prevName !== flags.resolvedName
        ? { from: flags.prevName, to: flags.resolvedName }
        : {}),
      ...(roomCode ? { room: roomCode } : {}),
      ...(isValidUuid(matchId) ? { matchId: matchId.trim() } : {}),
      ...(loc ? { loc } : {}),
      ...(deviceObj ? { device: deviceObj } : {}),
      ...(details && typeof details === 'object' ? details : {})
    };

    await writeLog({
      event: eventType,
      player: playerName || flags.resolvedName || null,
      ip: meta?.ipAddress || null,
      location: loc?.label || null,
      details: logDetails
    });

    if (!skipStats) {
      await stats.recordEventStats({
        statDate,
        eventType,
        deviceType: meta?.deviceType || null,
        countryCode: loc?.code || null,
        newPlayerToday: flags.newPlayerToday,
        newPlayerTotal: flags.newPlayerTotal,
        newIpToday: flags.newIpToday,
        newIpTotal: flags.newIpTotal
      });
    }
  }

  async function recordMatchStartInternal({
    matchId = randomUUID(),
    roomCode = null,
    mode = 'multiplayer',
    participants = [],
    totalPlayers = 2,
    settings = null,
    starter = null,
    meta = {}
  }) {
    if (!db.isDbEnabled()) return matchId;
    const cleanMatchId = isValidUuid(matchId) ? matchId.trim() : randomUUID();
    const matchMode = mode === 'bots' ? 'bots' : 'multiplayer';

    const enrichedPlayers = [];
    for (const p of Array.isArray(participants) ? participants : []) {
      const pMeta = p?.meta || {};
      const pLoc = pMeta.ipAddress ? await resolveLoc(pMeta) : null;
      enrichedPlayers.push({
        id: p?.id ?? p?.clientId,
        name: p?.name ?? p?.playerName,
        v: p?.v ?? p?.nameVersion ?? 1,
        ...(pMeta.ipAddress ? { ip: pMeta.ipAddress } : {}),
        ...(pLoc?.label ? { loc: pLoc.label } : {}),
        ...(formatDeviceShort(pMeta) ? { device: formatDeviceShort(pMeta) } : {})
      });
    }

    const compactPlayers = normalizeCompactPlayers(enrichedPlayers);
    const humanCount =
      matchMode === 'bots'
        ? 1
        : Math.max(1, new Set(compactPlayers.map((p) => p.id)).size);
    const seatsTotal = Math.max(
      humanCount,
      clampInt(totalPlayers, 1, LIMITS.MAX_PLAYERS, humanCount)
    );
    const statDate = stats.statDateFor(new Date());

    const compactSettings = settings
      ? {
          mistakeMode: settings.mistakeMode,
          startingCards: settings.startingCards,
          turnTimeout: settings.turnTimeout,
          stackDraw: Boolean(settings.stackDraw),
          voiceCall: Boolean(settings.voiceCall)
        }
      : null;

    const gameData = {
      seats: seatsTotal,
      humans: humanCount,
      maxSeats: seatsTotal,
      ...(compactSettings ? { settings: compactSettings } : {}),
      players: compactPlayers
    };

    const insertRes = await db.query(
      `INSERT INTO games (id, room, mode, status, duration_sec, data)
       VALUES ($1::uuid, $2::text, $3::text, 'playing', 0, $4::jsonb)
       ON CONFLICT (id) DO NOTHING
       RETURNING id;`,
      [
        cleanMatchId,
        roomCode || (matchMode === 'bots' ? 'BOTS' : null),
        matchMode,
        JSON.stringify(gameData)
      ]
    );

    if (insertRes.rowCount > 0) {
      await stats.recordMatchStartStats({ statDate, mode: matchMode });
      const starterLoc = meta?.ipAddress ? await resolveLoc(meta) : null;
      const starterDevice = buildDeviceObject(meta);
      await writeLog({
        event: matchMode === 'bots' ? 'bot_start' : 'match_start',
        player: starter?.name || compactPlayers[0]?.name || null,
        ip: meta?.ipAddress || compactPlayers[0]?.ip || null,
        location: starterLoc?.label || compactPlayers[0]?.loc || null,
        details: {
          ...(starter?.id || compactPlayers[0]?.id
            ? { clientId: starter?.id || compactPlayers[0]?.id }
            : {}),
          room: roomCode || (matchMode === 'bots' ? 'BOTS' : null),
          matchId: cleanMatchId,
          seats: seatsTotal,
          humans: humanCount,
          ...(compactSettings ? { settings: compactSettings } : {}),
          ...(compactPlayers.length ? { players: compactPlayers.map((p) => p.name) } : {}),
          ...(starterLoc ? { loc: starterLoc } : {}),
          ...(starterDevice ? { device: starterDevice } : {})
        }
      });
    }
    return cleanMatchId;
  }

  function recordMatchStart(options = {}) {
    const id = isValidUuid(options.matchId) ? options.matchId.trim() : randomUUID();
    return withKeyLock(matchLocks, id, () =>
      recordMatchStartInternal({ ...options, matchId: id })
    );
  }

  function recordMatchParticipant({ matchId, participant }) {
    if (!db.isDbEnabled() || !isValidUuid(matchId) || !(participant?.id || participant?.clientId)) {
      return Promise.resolve();
    }
    const cleanMatchId = matchId.trim();
    return withKeyLock(matchLocks, cleanMatchId, async () => {
      const res = await db.query(
        "SELECT data FROM games WHERE id = $1::uuid AND status = 'playing';",
        [cleanMatchId]
      );
      if (!res?.rows?.length) return;

      const pMeta = participant?.meta || {};
      const pLoc = pMeta.ipAddress ? await resolveLoc(pMeta) : null;
      const data = res.rows[0].data && typeof res.rows[0].data === 'object' ? { ...res.rows[0].data } : {};
      const players = Array.isArray(data.players) ? [...data.players] : [];
      const [added] = normalizeCompactPlayers([
        {
          id: participant.id ?? participant.clientId,
          name: participant.name ?? participant.playerName,
          v: participant.v ?? participant.nameVersion ?? 1,
          ...(pMeta.ipAddress ? { ip: pMeta.ipAddress } : {}),
          ...(pLoc?.label ? { loc: pLoc.label } : {}),
          ...(formatDeviceShort(pMeta) ? { device: formatDeviceShort(pMeta) } : {})
        }
      ]);
      if (!added) return;
      if (players.some((p) => p.id === added.id && Number(p.v || 1) === added.v)) return;

      players.push(added);
      const uniqueHumans = new Set(players.map((p) => p.id)).size;
      data.players = players;
      data.humans = Math.max(Number(data.humans) || 0, uniqueHumans);
      data.maxSeats = Math.max(Number(data.maxSeats) || 0, players.length);

      await db.query(
        "UPDATE games SET data = $2::jsonb WHERE id = $1::uuid AND status = 'playing';",
        [cleanMatchId, JSON.stringify(data)]
      );
    });
  }

  async function recordMatchEndInternal({
    matchId,
    status = 'finished',
    durationSeconds = null,
    endReason = null,
    winners = null,
    humanWon = null,
    actor = null,
    meta = {},
    fallbackBot = null
  }) {
    if (!db.isDbEnabled() || !isValidUuid(matchId)) return false;
    const cleanMatchId = matchId.trim();
    const finalStatus = status === 'abandoned' ? 'abandoned' : 'finished';
    const explicitDuration =
      durationSeconds !== null && durationSeconds !== undefined
        ? Math.max(0, Math.round(Number(durationSeconds) || 0))
        : null;

    let updateRes = await db.query(
      `UPDATE games
       SET status = $2::text,
           duration_sec = COALESCE(
             $3::integer,
             GREATEST(0, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER)
           )
       WHERE id = $1::uuid AND status = 'playing'
       RETURNING mode, room, duration_sec, data;`,
      [cleanMatchId, finalStatus, explicitDuration]
    );

    let alsoCountStart = false;
    if (updateRes.rowCount === 0) {
      if (!fallbackBot) return false;
      const existing = await db.query('SELECT id FROM games WHERE id = $1::uuid;', [cleanMatchId]);
      if ((existing?.rows?.length || 0) > 0) return false;

      const dur = explicitDuration ?? 0;
      const fbLoc = meta?.ipAddress ? await resolveLoc(meta) : null;
      const compactPlayers = normalizeCompactPlayers(
        (fallbackBot.participants || []).map((p) => ({
          ...p,
          ...(meta?.ipAddress ? { ip: meta.ipAddress } : {}),
          ...(fbLoc?.label ? { loc: fbLoc.label } : {}),
          ...(formatDeviceShort(meta) ? { device: formatDeviceShort(meta) } : {})
        }))
      );
      const seatsTotal = clampInt(fallbackBot.totalPlayers, LIMITS.MIN_PLAYERS, LIMITS.MAX_PLAYERS, 4);
      const baseData = {
        seats: seatsTotal,
        humans: 1,
        maxSeats: seatsTotal,
        players: compactPlayers
      };
      updateRes = await db.query(
        `INSERT INTO games (id, room, mode, status, duration_sec, data, started_at)
         VALUES (
           $1::uuid,
           'BOTS',
           'bots',
           $2::text,
           $3::integer,
           $4::jsonb,
           NOW() - ($3::integer * INTERVAL '1 second')
         )
         ON CONFLICT (id) DO NOTHING
         RETURNING mode, room, duration_sec, data;`,
        [cleanMatchId, finalStatus, dur, JSON.stringify(baseData)]
      );
      if (updateRes.rowCount === 0) return false;
      alsoCountStart = true;
    }

    const row = updateRes.rows[0];
    const dur = Math.max(0, Number(row.duration_sec) || 0);
    const durMin = roundTo(dur / 60, 2);
    const nextData = {
      ...(row.data && typeof row.data === 'object' ? row.data : {}),
      durationMin: durMin,
      ...(endReason ? { end: endReason } : {}),
      ...(Array.isArray(winners) && winners.length ? { winners } : {}),
      ...(humanWon !== null && humanWon !== undefined ? { humanWon: Boolean(humanWon) } : {})
    };

    await db.query('UPDATE games SET data = $2::jsonb WHERE id = $1::uuid;', [
      cleanMatchId,
      JSON.stringify(nextData)
    ]);

    if (row.mode === 'multiplayer' && row.room) {
      await db.query(
        `UPDATE rooms
         SET games = games + 1, updated_at = NOW()
         WHERE code = $1::text;`,
        [row.room]
      );
    }

    const statDate = stats.statDateFor(new Date());
    const playerCount =
      row.mode === 'bots'
        ? Number(nextData.seats) || 0
        : Number(nextData.maxSeats || nextData.seats) || 0;

    await stats.recordMatchEndStats({
      statDate,
      mode: row.mode,
      status: finalStatus,
      durationSeconds: dur,
      playerCount,
      includeStart: alsoCountStart
    });

    const humanIds = (Array.isArray(nextData.players) ? nextData.players : []).map((p) => p?.id);
    await creditPlayersGameStats(humanIds, dur);

    const endLoc = meta?.ipAddress ? await resolveLoc(meta) : null;
    await writeLog({
      event: row.mode === 'bots' ? 'bot_end' : 'match_end',
      player: actor?.name || winners?.[0] || nextData.players?.[0]?.name || null,
      ip: meta?.ipAddress || actor?.ip || nextData.players?.[0]?.ip || null,
      location: endLoc?.label || actor?.loc || nextData.players?.[0]?.loc || null,
      details: {
        ...(actor?.id ? { clientId: actor.id } : {}),
        room: row.room || null,
        matchId: cleanMatchId,
        status: finalStatus,
        durationSec: dur,
        durationMin: durMin,
        seats: playerCount,
        ...(endReason ? { end: endReason } : {}),
        ...(Array.isArray(winners) && winners.length ? { winners } : {}),
        ...(humanWon !== null && humanWon !== undefined ? { humanWon: Boolean(humanWon) } : {}),
        ...(endLoc ? { loc: endLoc } : {})
      }
    });

    return true;
  }

  function recordMatchEnd(options = {}) {
    if (!isValidUuid(options.matchId)) return Promise.resolve(false);
    const id = options.matchId.trim();
    return withKeyLock(matchLocks, id, () => recordMatchEndInternal({ ...options, matchId: id }));
  }

  async function reconcileStaleMatchesOnBoot() {
    if (!db.isDbEnabled()) return 0;
    const res = await db.query(
      `UPDATE games
       SET status = 'abandoned',
           duration_sec = LEAST(1800, GREATEST(0, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER)),
           data = COALESCE(data, '{}'::jsonb) || jsonb_build_object(
             'end', 'server_restart',
             'durationMin', ROUND(LEAST(1800, GREATEST(0, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER)) / 60.0, 2)
           )
       WHERE status = 'playing'
       RETURNING id, room, mode, duration_sec, data;`
    );
    const statDate = stats.statDateFor(new Date());
    for (const row of res.rows) {
      const dur = Math.max(0, Number(row.duration_sec) || 0);
      const data = row.data && typeof row.data === 'object' ? row.data : {};
      const playerCount =
        row.mode === 'bots'
          ? Number(data.seats) || 0
          : Number(data.maxSeats || data.seats) || 0;
      await stats.recordMatchEndStats({
        statDate,
        mode: row.mode,
        status: 'abandoned',
        durationSeconds: dur,
        playerCount
      });
      const humanIds = (Array.isArray(data.players) ? data.players : []).map((p) => p?.id);
      await creditPlayersGameStats(humanIds, dur);
      await writeLog({
        event: row.mode === 'bots' ? 'bot_end' : 'match_end',
        player: data.players?.[0]?.name || null,
        ip: data.players?.[0]?.ip || null,
        location: data.players?.[0]?.loc || null,
        details: {
          room: row.room || null,
          matchId: row.id,
          status: 'abandoned',
          durationSec: dur,
          durationMin: roundTo(dur / 60, 2),
          end: 'server_restart'
        }
      });
    }
    return res.rowCount || res.rows.length;
  }

  function handleClientTelemetry(payload, meta = {}) {
    return runSafe(async () => {
      if (!db.isDbEnabled() || !payload) return;
      const { type, clientId, name, nameVersion, tz, screen, lang, pwa } = payload;
      const enrichedMeta = {
        ...meta,
        ...(tz ? { tz } : {}),
        ...(screen ? { screen } : {}),
        ...(lang ? { lang } : {}),
        ...(pwa ? { pwa: true } : {})
      };

      if (type === 'app_open' || type === 'name_change') {
        await recordPlayerEvent({
          eventType: type,
          clientId,
          playerName: name,
          nameVersion,
          meta: enrichedMeta
        });
        return;
      }

      if (type === 'bot_match_start') {
        await withKeyLock(matchLocks, payload.matchId, async () => {
          const statDate = stats.statDateFor(new Date());
          const loc = await resolveLoc(enrichedMeta);
          const flags = await upsertPlayer({
            clientId,
            playerName: name,
            nameVersion,
            meta: enrichedMeta,
            loc,
            statDate,
            countOpen: false
          });
          if (flags.newPlayerToday || flags.newPlayerTotal || flags.newIpToday || flags.newIpTotal) {
            await stats.recordEventStats({
              statDate,
              eventType: 'bot_match_start',
              countryCode: loc?.code || null,
              newPlayerToday: flags.newPlayerToday,
              newPlayerTotal: flags.newPlayerTotal,
              newIpToday: flags.newIpToday,
              newIpTotal: flags.newIpTotal
            });
          }
          await recordMatchStartInternal({
            matchId: payload.matchId,
            roomCode: 'BOTS',
            mode: 'bots',
            participants: clientId ? [{ id: clientId, name, v: nameVersion, meta: enrichedMeta }] : [],
            totalPlayers: payload.roomSize,
            starter: { id: clientId, name },
            meta: enrichedMeta
          });
        });
        return;
      }

      if (type === 'bot_match_end') {
        await withKeyLock(matchLocks, payload.matchId, async () => {
          await recordMatchEndInternal({
            matchId: payload.matchId,
            status: payload.finished ? 'finished' : 'abandoned',
            durationSeconds: payload.durationSec,
            endReason: payload.finished ? 'podium' : 'left',
            humanWon: payload.humanWon,
            actor: { id: clientId, name },
            meta: enrichedMeta,
            fallbackBot: {
              participants: clientId ? [{ id: clientId, name, v: nameVersion }] : [],
              totalPlayers: payload.roomSize
            }
          });
        });
      }
    });
  }

  return {
    runSafe,
    extractClientMeta,
    recordPlayerEvent,
    recordMatchStart,
    recordMatchParticipant,
    recordMatchEnd,
    reconcileStaleMatchesOnBoot,
    handleClientTelemetry
  };
}

const defaultTelemetry = createTelemetry();

export const {
  runSafe,
  recordPlayerEvent,
  recordMatchStart,
  recordMatchParticipant,
  recordMatchEnd,
  reconcileStaleMatchesOnBoot,
  handleClientTelemetry
} = defaultTelemetry;
