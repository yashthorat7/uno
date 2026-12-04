import { randomUUID } from 'node:crypto';
import { LIMITS, clampInt, normalizeRoomCode, sanitizePlayerName } from '@uno/shared';
import * as defaultDb from './db.js';
import * as defaultStats from './statsUpdater.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_PAGES = new Set(['home', 'avatar', 'create', 'bots', 'join', 'lobby', 'game']);
const VALID_EVENTS = new Set([
  'app_open',
  'page_open',
  'name_change',
  'room_create',
  'room_join',
  'room_rejoin',
  'room_leave',
  'match_start',
  'match_end',
  'bot_match_start',
  'bot_match_end',
  'player_kick'
]);

export function normalizeIp(raw) {
  const first = String(raw || '')
    .split(',')[0]
    .trim()
    .replace(/^::ffff:/i, '')
    .slice(0, 64);
  return first || null;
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

export function extractClientMeta(reqOrSocket) {
  const headers = reqOrSocket?.headers || reqOrSocket?.handshake?.headers || {};
  const forwarded = headers['x-forwarded-for'];
  const rawIp =
    (typeof forwarded === 'string' && forwarded) ||
    reqOrSocket?.ip ||
    reqOrSocket?.handshake?.address ||
    reqOrSocket?.socket?.remoteAddress ||
    '';
  const ipAddress = normalizeIp(rawIp);
  const ua = headers['user-agent'] || '';
  return { ipAddress, ...parseUserAgent(ua) };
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

export function sanitizeTelemetryPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const type = String(raw.type || '').trim();
  const clientId = cleanClientId(raw.clientId);
  const name = raw.name ? sanitizePlayerName(raw.name, '') : null;
  const nameVersion = raw.nameVersion !== undefined ? cleanNameVersion(raw.nameVersion) : 1;

  if (type === 'app_open') {
    return { type, clientId, name, nameVersion };
  }
  if (type === 'page_open') {
    const page = String(raw.page || '').trim();
    if (!VALID_PAGES.has(page)) return null;
    const roomCode = raw.roomCode ? normalizeRoomCode(raw.roomCode, LIMITS.ROOM_CODE_LEN) : null;
    return { type, clientId, name, nameVersion, page, roomCode: roomCode || null };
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
      roomSize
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

export function createTelemetry({ db = defaultDb, stats = defaultStats } = {}) {
  const pendingMatchStarts = new Map();

  function runSafe(fn) {
    return Promise.resolve()
      .then(fn)
      .catch((err) => {
        process.stderr.write(`[telemetry] ${err?.message || err}\n`);
      });
  }

  async function recordNameVersion({ clientId, playerName, nameVersion = 1, meta = {} }) {
    if (!db.isDbEnabled()) return;
    const cleanId = cleanClientId(clientId);
    const cleanName = playerName ? sanitizePlayerName(playerName, '') : '';
    if (!cleanId || !cleanName) return;

    await db.query(
      `INSERT INTO logs.name_history (
         client_id, player_name, name_version, ip_address, device_type, os, browser
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (client_id, name_version) DO NOTHING;`,
      [
        cleanId,
        cleanName,
        cleanNameVersion(nameVersion),
        meta.ipAddress || null,
        meta.deviceType || null,
        meta.os || null,
        meta.browser || null
      ]
    );
  }

  async function logAppEvent({
    eventType,
    clientId = null,
    playerName = null,
    nameVersion = null,
    meta = {},
    page = null,
    roomCode = null,
    matchId = null,
    details = {}
  }) {
    if (!db.isDbEnabled() || !VALID_EVENTS.has(eventType)) return;

    const now = new Date();
    const logDate = stats.statDateFor(now);
    const cleanId = cleanClientId(clientId);
    const cleanName = playerName ? sanitizePlayerName(playerName, '') : null;
    const cleanVer = cleanName && nameVersion != null ? cleanNameVersion(nameVersion) : null;
    const cleanUuid = isValidUuid(matchId) ? matchId.trim() : null;

    await db.query(
      `INSERT INTO logs.app_events (
         occurred_at, log_date, event_type, client_id, player_name, name_version,
         ip_address, device_type, os, browser, page, room_code, match_id, details
       )
       VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::uuid, $14::jsonb);`,
      [
        now.toISOString(),
        logDate,
        eventType,
        cleanId,
        cleanName,
        cleanVer,
        meta.ipAddress || null,
        meta.deviceType || null,
        meta.os || null,
        meta.browser || null,
        page || null,
        roomCode || null,
        cleanUuid,
        JSON.stringify(details && typeof details === 'object' ? details : {})
      ]
    );

    await stats.recordEventStats({
      statDate: logDate,
      eventType,
      clientId: cleanId,
      ipAddress: meta.ipAddress || null,
      deviceType: meta.deviceType || null,
      page
    });
  }

  async function recordMatchStart({
    matchId = randomUUID(),
    roomCode = null,
    mode = 'multiplayer',
    creator = {},
    participants = [],
    totalPlayers = 2,
    meta = {}
  }) {
    if (!db.isDbEnabled()) return matchId;
    const cleanMatchId = isValidUuid(matchId) ? matchId.trim() : randomUUID();
    const matchMode = mode === 'bots' ? 'bots' : 'multiplayer';
    const list = Array.isArray(participants) ? participants : [];
    const humanCount = matchMode === 'bots' ? 1 : Math.max(1, list.length);
    const seatsTotal = Math.max(humanCount, clampInt(totalPlayers, 1, LIMITS.MAX_PLAYERS, humanCount));
    const maxReached = Math.max(humanCount, seatsTotal);
    const statDate = stats.statDateFor(new Date());

    const startPromise = (async () => {
      const insertRes = await db.query(
        `INSERT INTO logs.matches (
           match_id, room_code, mode,
           creator_client_id, creator_name, creator_name_version, creator_ip,
           human_count, total_players, max_players_reached, participants, status
         )
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, 'playing')
         ON CONFLICT (match_id) DO NOTHING
         RETURNING match_id;`,
        [
          cleanMatchId,
          roomCode || (matchMode === 'bots' ? 'BOTS' : null),
          matchMode,
          cleanClientId(creator.clientId),
          creator.playerName ? sanitizePlayerName(creator.playerName, '') : null,
          creator.nameVersion != null ? cleanNameVersion(creator.nameVersion) : 1,
          creator.ipAddress || meta.ipAddress || null,
          humanCount,
          seatsTotal,
          maxReached,
          JSON.stringify(list)
        ]
      );

      if (insertRes.rowCount > 0) {
        await stats.recordMatchStartStats({ statDate, mode: matchMode });
        await logAppEvent({
          eventType: matchMode === 'bots' ? 'bot_match_start' : 'match_start',
          clientId: creator.clientId,
          playerName: creator.playerName,
          nameVersion: creator.nameVersion ?? 1,
          meta: {
            ipAddress: creator.ipAddress || meta.ipAddress || null,
            deviceType: creator.deviceType || meta.deviceType || null,
            os: creator.os || meta.os || null,
            browser: creator.browser || meta.browser || null
          },
          roomCode: roomCode || (matchMode === 'bots' ? 'BOTS' : null),
          matchId: cleanMatchId,
          details: { totalPlayers: seatsTotal, humanCount }
        });
      }
      return cleanMatchId;
    })();

    pendingMatchStarts.set(cleanMatchId, startPromise);
    try {
      return await startPromise;
    } finally {
      pendingMatchStarts.delete(cleanMatchId);
    }
  }

  async function recordMatchParticipant({ matchId, participant }) {
    if (!db.isDbEnabled() || !isValidUuid(matchId) || !participant?.clientId) return;
    const cleanMatchId = matchId.trim();
    const pending = pendingMatchStarts.get(cleanMatchId);
    if (pending) await pending.catch(() => {});

    const cleanId = cleanClientId(participant.clientId);
    const ver = cleanNameVersion(participant.nameVersion);
    const snapshot = {
      clientId: cleanId,
      playerName: sanitizePlayerName(participant.playerName, 'Player'),
      nameVersion: ver,
      ipAddress: participant.ipAddress || null,
      deviceType: participant.deviceType || 'unknown',
      os: participant.os || 'unknown',
      browser: participant.browser || 'unknown',
      joinedAt: participant.joinedAt || new Date().toISOString()
    };

    await db.query(
      `UPDATE logs.matches
       SET participants = CASE
             WHEN EXISTS (
               SELECT 1 FROM jsonb_array_elements(participants) elem
               WHERE elem->>'clientId' = $2 AND COALESCE((elem->>'nameVersion')::int, 1) = $3
             ) THEN participants
             ELSE participants || $4::jsonb
           END,
           max_players_reached = GREATEST(
             max_players_reached,
             CASE
               WHEN EXISTS (
                 SELECT 1 FROM jsonb_array_elements(participants) elem
                 WHERE elem->>'clientId' = $2 AND COALESCE((elem->>'nameVersion')::int, 1) = $3
               ) THEN jsonb_array_length(participants)
               ELSE jsonb_array_length(participants) + 1
             END
           )
       WHERE match_id = $1::uuid AND status = 'playing';`,
      [cleanMatchId, cleanId, ver, JSON.stringify([snapshot])]
    );
  }

  async function recordMatchEnd({
    matchId,
    status = 'finished',
    durationSeconds = null,
    meta = {},
    actor = {},
    clientMeta = {}
  }) {
    if (!db.isDbEnabled() || !isValidUuid(matchId)) return false;
    const cleanMatchId = matchId.trim();
    const pending = pendingMatchStarts.get(cleanMatchId);
    if (pending) await pending.catch(() => {});

    const finalStatus = status === 'abandoned' ? 'abandoned' : 'finished';
    const explicitDuration =
      durationSeconds !== null && durationSeconds !== undefined
        ? Math.max(0, Math.round(Number(durationSeconds) || 0))
        : null;

    const updateRes = await db.query(
      `UPDATE logs.matches
       SET status = $2,
           ended_at = NOW(),
           duration_seconds = COALESCE(
             $3::integer,
             GREATEST(0, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER)
           ),
           meta = COALESCE(meta, '{}'::jsonb) || $4::jsonb
       WHERE match_id = $1::uuid AND status = 'playing'
       RETURNING mode, room_code, duration_seconds, total_players, max_players_reached;`,
      [
        cleanMatchId,
        finalStatus,
        explicitDuration,
        JSON.stringify(meta && typeof meta === 'object' ? meta : {})
      ]
    );

    if (updateRes.rowCount === 0) return false;
    const row = updateRes.rows[0];
    const statDate = stats.statDateFor(new Date());
    const playerCount =
      row.mode === 'bots'
        ? Number(row.total_players) || 0
        : Number(row.max_players_reached || row.total_players) || 0;

    if (row.mode === 'multiplayer' && row.room_code) {
      await db.query(
        `UPDATE public.rooms
         SET games_played = games_played + 1, last_active_at = NOW()
         WHERE code = $1;`,
        [row.room_code]
      );
    }

    await stats.recordMatchEndStats({
      statDate,
      mode: row.mode,
      status: finalStatus,
      durationSeconds: row.duration_seconds,
      playerCount
    });

    await logAppEvent({
      eventType: row.mode === 'bots' ? 'bot_match_end' : 'match_end',
      clientId: actor.clientId || null,
      playerName: actor.playerName || null,
      nameVersion: actor.nameVersion ?? null,
      meta: clientMeta,
      roomCode: row.room_code || null,
      matchId: cleanMatchId,
      details: {
        status: finalStatus,
        durationSeconds: row.duration_seconds,
        ...(meta && typeof meta === 'object' ? meta : {})
      }
    });

    return true;
  }

  async function reconcileStaleMatchesOnBoot() {
    if (!db.isDbEnabled()) return 0;
    const res = await db.query(
      `UPDATE logs.matches
       SET status = 'abandoned',
           ended_at = NOW(),
           duration_seconds = GREATEST(0, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER),
           meta = COALESCE(meta, '{}'::jsonb) || '{"endReason":"server_restart"}'::jsonb
       WHERE status = 'playing'
       RETURNING match_id, mode, duration_seconds, total_players, max_players_reached;`
    );
    const statDate = stats.statDateFor(new Date());
    for (const row of res.rows) {
      await stats.recordMatchEndStats({
        statDate,
        mode: row.mode,
        status: 'abandoned',
        durationSeconds: row.duration_seconds,
        playerCount:
          row.mode === 'bots'
            ? Number(row.total_players) || 0
            : Number(row.max_players_reached || row.total_players) || 0
      });
    }
    return res.rowCount || res.rows.length;
  }

  function handleClientTelemetry(payload, meta) {
    return runSafe(async () => {
      if (!db.isDbEnabled() || !payload) return;
      const { type, clientId, name, nameVersion } = payload;

      if (type === 'app_open') {
        await recordNameVersion({ clientId, playerName: name, nameVersion, meta });
        await logAppEvent({
          eventType: 'app_open',
          clientId,
          playerName: name,
          nameVersion,
          meta
        });
        return;
      }

      if (type === 'page_open') {
        await logAppEvent({
          eventType: 'page_open',
          clientId,
          playerName: name,
          nameVersion,
          meta,
          page: payload.page,
          roomCode: payload.roomCode
        });
        return;
      }

      if (type === 'name_change') {
        await recordNameVersion({ clientId, playerName: name, nameVersion, meta });
        await logAppEvent({
          eventType: 'name_change',
          clientId,
          playerName: name,
          nameVersion,
          meta
        });
        return;
      }

      if (type === 'bot_match_start') {
        await recordNameVersion({ clientId, playerName: name, nameVersion, meta });
        await recordMatchStart({
          matchId: payload.matchId,
          roomCode: 'BOTS',
          mode: 'bots',
          creator: { clientId, playerName: name, nameVersion, ...meta },
          participants: [
            {
              clientId,
              playerName: name,
              nameVersion,
              ...meta,
              joinedAt: new Date().toISOString()
            }
          ],
          totalPlayers: payload.roomSize,
          meta
        });
        return;
      }

      if (type === 'bot_match_end') {
        await recordMatchEnd({
          matchId: payload.matchId,
          status: payload.finished ? 'finished' : 'abandoned',
          durationSeconds: payload.durationSec,
          meta: {
            humanWon: Boolean(payload.humanWon),
            endReason: payload.finished ? 'podium' : 'left'
          },
          actor: { clientId, playerName: name, nameVersion },
          clientMeta: meta
        });
      }
    });
  }

  return {
    runSafe,
    extractClientMeta,
    recordNameVersion,
    logAppEvent,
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
  recordNameVersion,
  logAppEvent,
  recordMatchStart,
  recordMatchParticipant,
  recordMatchEnd,
  reconcileStaleMatchesOnBoot,
  handleClientTelemetry
} = defaultTelemetry;
