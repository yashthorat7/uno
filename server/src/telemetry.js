import { randomUUID } from 'node:crypto';
import { LIMITS, clampInt, sanitizePlayerName } from '@uno/shared';
import * as defaultDb from './db.js';
import * as defaultGeo from './geo.js';
import * as defaultStats from './statsUpdater.js';
import { extractClientMeta, normalizeIp, parseUserAgent } from './telemetry/clientMeta.js';
import {
  buildDeviceObject,
  cleanClientId,
  cleanNameVersion,
  cleanShortText,
  extractCompactSettings,
  isValidUuid,
  normalizeCompactPlayers,
  sanitizeTelemetryPayload
} from './telemetry/payloadSanitizer.js';

export {
  extractClientMeta,
  isValidUuid,
  normalizeIp,
  parseUserAgent,
  sanitizeTelemetryPayload
};

const MATCH_TOUCH_COOLDOWN_MS = 45_000;
const MAX_STORED_IPS = 24;

function roundTo(val, digits) {
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

function mergeUniqueIpList(existing, nextIp) {
  const list = Array.isArray(existing) ? existing.filter(Boolean) : [];
  if (nextIp && !list.includes(nextIp)) list.push(nextIp);
  return list.slice(-MAX_STORED_IPS);
}

export function createTelemetry({ db = defaultDb, stats = defaultStats, geo = defaultGeo } = {}) {
  const playerLocks = new Map();
  const matchLocks = new Map();
  const lastTouchByMatch = new Map();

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
      const prevIp = existing?.ip || null;
      const prevIps = mergeUniqueIpList(prevData.ips, prevIp);
      const prevDayIps =
        existing?.last_day === statDate
          ? mergeUniqueIpList(prevData.dayIps, prevIp)
          : [];

      let newIpTotal = false;
      let newIpToday = false;
      if (incomingIp) {
        const knownEverOnSelf = prevIps.includes(incomingIp);
        const knownTodayOnSelf = prevDayIps.includes(incomingIp);
        if (!knownEverOnSelf || !knownTodayOnSelf) {
          const ipRes = await db.query(
            `SELECT
               EXISTS(
                 SELECT 1 FROM players
                 WHERE ip = $1::text OR (data->'ips') ? $1::text
               ) AS seen_ever,
               EXISTS(
                 SELECT 1 FROM players
                 WHERE last_day = $2::text AND (ip = $1::text OR (data->'dayIps') ? $1::text)
               ) AS seen_today;`,
            [incomingIp, statDate]
          );
          const ipRow = ipRes?.rows?.[0];
          newIpTotal = !knownEverOnSelf && !ipRow?.seen_ever;
          newIpToday = !knownTodayOnSelf && !ipRow?.seen_today;
        }
      }

      const nextIps = mergeUniqueIpList(prevIps, incomingIp);
      const nextDayIps = mergeUniqueIpList(prevDayIps, incomingIp);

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
      const finished = Number(prevData.finished) || 0;
      const abandoned = Number(prevData.abandoned) || 0;
      const wins = Number(prevData.wins) || 0;
      const playSec = Number(prevData.playSec) || 0;
      const nextData = {
        ver: nextVer,
        names: nextNames,
        ...(nextIps.length > 0 ? { ips: nextIps } : {}),
        ...(nextDayIps.length > 0 ? { dayIps: nextDayIps } : {}),
        ...(nextLoc ? { loc: nextLoc } : {}),
        ...(device ? { device } : {}),
        opens: (Number(prevData.opens) || 0) + (countOpen ? 1 : 0),
        games,
        finished,
        abandoned,
        wins,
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

  async function creditPlayersGameStats(
    playerIds,
    durationSec,
    { status = 'finished', winnerIds = [] } = {}
  ) {
    if (!db.isDbEnabled()) return;
    const dur = Math.max(0, Math.round(Number(durationSec) || 0));
    const isFinished = status === 'finished';
    const winnerSet = new Set(Array.isArray(winnerIds) ? winnerIds.filter(Boolean) : []);
    const uniqueIds = [
      ...new Set((Array.isArray(playerIds) ? playerIds : []).map(cleanClientId).filter(Boolean))
    ];
    for (const id of uniqueIds) {
      const won = isFinished && winnerSet.has(id) ? 1 : 0;
      await withKeyLock(playerLocks, id, async () => {
        await db.query(
          `UPDATE players
           SET data = jsonb_set(
                 jsonb_set(
                   jsonb_set(
                     jsonb_set(
                       jsonb_set(
                         COALESCE(data, '{}'::jsonb),
                         '{games}',
                         to_jsonb(COALESCE((data->>'games')::integer, 0) + 1)
                       ),
                       '{finished}',
                       to_jsonb(COALESCE((data->>'finished')::integer, 0) + $3::integer)
                     ),
                     '{abandoned}',
                     to_jsonb(COALESCE((data->>'abandoned')::integer, 0) + $4::integer)
                   ),
                   '{wins}',
                   to_jsonb(COALESCE((data->>'wins')::integer, 0) + $5::integer)
                 ),
                 '{playSec}',
                 to_jsonb(COALESCE((data->>'playSec')::bigint, 0) + $2::bigint)
               ) || jsonb_build_object(
                 'playMin',
                 ROUND((COALESCE((data->>'playSec')::bigint, 0) + $2::bigint) / 60.0, 2)
               ),
               updated_at = NOW()
           WHERE id = $1::text;`,
          [id, dur, isFinished ? 1 : 0, isFinished ? 0 : 1, won]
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

    const deviceObj = eventType === 'app_open' ? buildDeviceObject(meta) : null;
    const cleanId = cleanClientId(clientId);
    const logDetails = {
      ...(cleanId ? { clientId: cleanId } : {}),
      ...(nameVersion && eventType !== 'app_open' ? { ver: cleanNameVersion(nameVersion) } : {}),
      ...(eventType === 'name_change' && flags.prevName && flags.prevName !== flags.resolvedName
        ? { from: flags.prevName, to: flags.resolvedName }
        : {}),
      ...(roomCode ? { room: roomCode } : {}),
      ...(isValidUuid(matchId) ? { matchId: matchId.trim() } : {}),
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
        pwa: Boolean(meta?.pwa),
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
    const roomCol = matchMode === 'bots' ? null : roomCode || null;

    const compactPlayers = normalizeCompactPlayers(participants);
    const hostName = sanitizePlayerName(starter?.name || compactPlayers[0]?.name, 'Player');
    const humanCount =
      matchMode === 'bots'
        ? 1
        : Math.max(1, new Set(compactPlayers.map((p) => p.id)).size);
    const seatsTotal = Math.max(
      humanCount,
      clampInt(totalPlayers, 1, LIMITS.MAX_PLAYERS, humanCount)
    );
    const statDate = stats.statDateFor(new Date());
    const compactSettings = extractCompactSettings(settings, matchMode);

    const gameData = {
      seats: seatsTotal,
      humans: humanCount,
      players: compactPlayers
    };

    const insertRes = await db.query(
      `INSERT INTO games (id, mode, room, host, status, duration_sec, settings, data)
       VALUES ($1::uuid, $2::text, $3::text, $4::text, 'playing', 0, $5::jsonb, $6::jsonb)
       ON CONFLICT (id) DO NOTHING
       RETURNING id;`,
      [
        cleanMatchId,
        matchMode,
        roomCol,
        hostName,
        JSON.stringify(compactSettings),
        JSON.stringify(gameData)
      ]
    );

    if (insertRes.rowCount > 0) {
      lastTouchByMatch.set(cleanMatchId, Date.now());
      await stats.recordMatchStartStats({
        statDate,
        mode: matchMode,
        settings: compactSettings
      });
      const starterLoc = meta?.ipAddress ? await resolveLoc(meta) : null;
      await writeLog({
        event: matchMode === 'bots' ? 'bot_start' : 'match_start',
        player: hostName,
        ip: meta?.ipAddress || null,
        location: starterLoc?.label || null,
        details: {
          ...(starter?.id || compactPlayers[0]?.id
            ? { clientId: starter?.id || compactPlayers[0]?.id }
            : {}),
          ...(roomCol ? { room: roomCol } : {}),
          matchId: cleanMatchId,
          seats: seatsTotal,
          ...(matchMode === 'multiplayer'
            ? { humans: humanCount, players: compactPlayers.map((p) => p.name) }
            : {})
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

      const data = res.rows[0].data && typeof res.rows[0].data === 'object' ? { ...res.rows[0].data } : {};
      const players = Array.isArray(data.players) ? [...data.players] : [];
      const [added] = normalizeCompactPlayers([
        {
          id: participant.id ?? participant.clientId,
          name: participant.name ?? participant.playerName,
          v: participant.v ?? participant.nameVersion ?? 1
        }
      ]);
      if (!added) return;
      if (players.some((p) => p.id === added.id && Number(p.v || 1) === added.v)) return;

      players.push(added);
      const uniqueHumans = new Set(players.map((p) => p.id)).size;
      data.players = players;
      data.humans = Math.max(Number(data.humans) || 0, uniqueHumans);
      const baseSeats = Number(data.seats) || 0;
      const maxSeats = Math.max(Number(data.maxSeats) || baseSeats, players.length);
      if (maxSeats > baseSeats) data.maxSeats = maxSeats;

      await db.query(
        "UPDATE games SET data = $2::jsonb, last_seen_at = NOW() WHERE id = $1::uuid AND status = 'playing';",
        [cleanMatchId, JSON.stringify(data)]
      );
    });
  }

  function touchMatchActivity(matchId, { force = false } = {}) {
    if (!db.isDbEnabled() || !isValidUuid(matchId)) return Promise.resolve(false);
    const cleanId = matchId.trim();
    const now = Date.now();
    const prev = lastTouchByMatch.get(cleanId) || 0;
    if (!force && now - prev < MATCH_TOUCH_COOLDOWN_MS) return Promise.resolve(false);
    lastTouchByMatch.set(cleanId, now);
    return runSafe(async () => {
      await db.query(
        "UPDATE games SET last_seen_at = NOW() WHERE id = $1::uuid AND status = 'playing';",
        [cleanId]
      );
      return true;
    });
  }

  async function recordMatchEndInternal({
    matchId,
    status = 'finished',
    durationSeconds = null,
    endReason = null,
    winners = null,
    humanWon = null,
    rank = null,
    actor = null,
    meta = {},
    fallbackBot = null
  }) {
    if (!db.isDbEnabled() || !isValidUuid(matchId)) return false;
    const cleanMatchId = matchId.trim();
    lastTouchByMatch.delete(cleanMatchId);
    const finalStatus = status === 'abandoned' ? 'abandoned' : 'finished';
    const cleanEndReason =
      cleanShortText(endReason, 32) || (finalStatus === 'finished' ? 'podium' : 'left');
    const explicitDuration =
      durationSeconds !== null && durationSeconds !== undefined
        ? Math.max(0, Math.round(Number(durationSeconds) || 0))
        : null;

    const outcomeData = {
      ...(Array.isArray(winners) && winners.length ? { winners } : {}),
      ...(Number.isInteger(rank) && rank >= 1 ? { rank } : {}),
      ...(humanWon !== null && humanWon !== undefined ? { humanWon: Boolean(humanWon) } : {})
    };

    let updateRes = await db.query(
      `UPDATE games
       SET status = $2::text,
           end_reason = $3::text,
           duration_sec = COALESCE(
             $4::integer,
             GREATEST(0, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER)
           ),
           data = COALESCE(data, '{}'::jsonb) || $5::jsonb,
           last_seen_at = NOW(),
           ended_at = NOW()
       WHERE id = $1::uuid AND status = 'playing'
       RETURNING mode, room, host, duration_sec, settings, data, started_at;`,
      [cleanMatchId, finalStatus, cleanEndReason, explicitDuration, JSON.stringify(outcomeData)]
    );

    let alsoCountStart = false;
    if (updateRes.rowCount === 0) {
      if (!fallbackBot) return false;
      const existing = await db.query('SELECT id FROM games WHERE id = $1::uuid;', [cleanMatchId]);
      if ((existing?.rows?.length || 0) > 0) return false;

      const dur = explicitDuration ?? 0;
      const compactPlayers = normalizeCompactPlayers(fallbackBot.participants || []);
      const hostName = sanitizePlayerName(actor?.name || compactPlayers[0]?.name, 'Player');
      const seatsTotal = clampInt(fallbackBot.totalPlayers, LIMITS.MIN_PLAYERS, LIMITS.MAX_PLAYERS, 4);
      const compactSettings = extractCompactSettings(
        fallbackBot.settings ? { ...fallbackBot.settings, roomSize: seatsTotal } : null,
        'bots'
      );
      const baseData = {
        seats: seatsTotal,
        humans: 1,
        players: compactPlayers,
        ...outcomeData
      };
      updateRes = await db.query(
        `INSERT INTO games (
           id, mode, room, host, status, end_reason, duration_sec,
           settings, data, started_at, last_seen_at, ended_at
         )
         VALUES (
           $1::uuid,
           'bots',
           NULL,
           $2::text,
           $3::text,
           $4::text,
           $5::integer,
           $6::jsonb,
           $7::jsonb,
           NOW() - ($5::integer * INTERVAL '1 second'),
           NOW(),
           NOW()
         )
         ON CONFLICT (id) DO NOTHING
         RETURNING mode, room, host, duration_sec, settings, data, started_at;`,
        [
          cleanMatchId,
          hostName,
          finalStatus,
          cleanEndReason,
          dur,
          JSON.stringify(compactSettings),
          JSON.stringify(baseData)
        ]
      );
      if (updateRes.rowCount === 0) return false;
      alsoCountStart = true;
    }

    const row = updateRes.rows[0];
    const dur = Math.max(0, Number(row.duration_sec) || 0);
    const nextData = row.data && typeof row.data === 'object' ? row.data : {};

    if (row.mode === 'multiplayer' && row.room && finalStatus === 'finished') {
      await db.query(
        `UPDATE rooms
         SET games = games + 1, updated_at = NOW()
         WHERE code = $1::text;`,
        [row.room]
      );
    }

    const statDate = stats.statDateFor(row.started_at || new Date());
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
      humanWon: Boolean(humanWon),
      includeStart: alsoCountStart,
      settings: alsoCountStart ? row.settings : null
    });

    const humanIds = (Array.isArray(nextData.players) ? nextData.players : []).map((p) => p?.id);
    const winnerIds =
      row.mode === 'bots'
        ? humanWon
          ? humanIds
          : []
        : Array.isArray(winners)
          ? winners
              .filter((w) => w && typeof w === 'object' && w.rank === 1 && w.id)
              .map((w) => w.id)
          : [];
    await creditPlayersGameStats(humanIds, dur, { status: finalStatus, winnerIds });

    const endLoc = meta?.ipAddress ? await resolveLoc(meta) : null;
    await writeLog({
      event: row.mode === 'bots' ? 'bot_end' : 'match_end',
      player:
        actor?.name ||
        row.host ||
        (typeof winners?.[0] === 'object' ? winners[0]?.name : winners?.[0]) ||
        nextData.players?.[0]?.name ||
        null,
      ip: meta?.ipAddress || null,
      location: endLoc?.label || null,
      details: {
        ...(actor?.id || nextData.players?.[0]?.id
          ? { clientId: actor?.id || nextData.players?.[0]?.id }
          : {}),
        ...(row.room ? { room: row.room } : {}),
        matchId: cleanMatchId,
        status: finalStatus,
        end: cleanEndReason,
        durationSec: dur,
        seats: playerCount,
        ...(Number.isInteger(rank) && rank >= 1 ? { rank } : {}),
        ...(humanWon !== null && humanWon !== undefined ? { humanWon: Boolean(humanWon) } : {})
      }
    });

    return true;
  }

  function recordMatchEnd(options = {}) {
    if (!isValidUuid(options.matchId)) return Promise.resolve(false);
    const id = options.matchId.trim();
    return withKeyLock(matchLocks, id, () => recordMatchEndInternal({ ...options, matchId: id }));
  }

  async function reconcileStaleMatches({
    maxIdleMs = 0,
    activeMatchIds = [],
    endReason = null
  } = {}) {
    if (!db.isDbEnabled()) return 0;
    const reason = endReason || (maxIdleMs > 0 ? 'idle_timeout' : 'server_restart');
    const cleanActiveIds = (Array.isArray(activeMatchIds) ? activeMatchIds : []).filter(isValidUuid);
    const isIdleSweep = maxIdleMs > 0;

    const res = isIdleSweep
      ? await db.query(
          `UPDATE games
           SET status = 'abandoned',
               end_reason = $2::text,
               duration_sec = LEAST(
                 14400,
                 GREATEST(0, EXTRACT(EPOCH FROM (last_seen_at - started_at))::INTEGER)
               ),
               ended_at = last_seen_at
           WHERE status = 'playing'
             AND last_seen_at < NOW() - ($1::bigint * INTERVAL '1 millisecond')
             AND NOT (id = ANY($3::uuid[]))
           RETURNING id, mode, room, host, duration_sec, data, started_at;`,
          [Math.round(maxIdleMs), reason, cleanActiveIds]
        )
      : await db.query(
          `UPDATE games
           SET status = 'abandoned',
               end_reason = $1::text,
               duration_sec = LEAST(
                 14400,
                 GREATEST(0, EXTRACT(EPOCH FROM (last_seen_at - started_at))::INTEGER)
               ),
               ended_at = last_seen_at
           WHERE status = 'playing'
           RETURNING id, mode, room, host, duration_sec, data, started_at;`,
          [reason]
        );

    for (const row of res.rows) {
      lastTouchByMatch.delete(row.id);
      const dur = Math.max(0, Number(row.duration_sec) || 0);
      const data = row.data && typeof row.data === 'object' ? row.data : {};
      const playerCount =
        row.mode === 'bots'
          ? Number(data.seats) || 0
          : Number(data.maxSeats || data.seats) || 0;
      const statDate = stats.statDateFor(row.started_at || new Date());

      await stats.recordMatchEndStats({
        statDate,
        mode: row.mode,
        status: 'abandoned',
        durationSeconds: dur,
        playerCount
      });
      const humanIds = (Array.isArray(data.players) ? data.players : []).map((p) => p?.id);
      await creditPlayersGameStats(humanIds, dur, { status: 'abandoned' });
      await writeLog({
        event: row.mode === 'bots' ? 'bot_end' : 'match_end',
        player: row.host || data.players?.[0]?.name || null,
        details: {
          ...(data.players?.[0]?.id ? { clientId: data.players[0].id } : {}),
          ...(row.room ? { room: row.room } : {}),
          matchId: row.id,
          status: 'abandoned',
          end: reason,
          durationSec: dur
        }
      });
    }
    return res.rowCount || res.rows.length;
  }

  function reconcileStaleMatchesOnBoot() {
    return reconcileStaleMatches({ maxIdleMs: 0, endReason: 'server_restart' });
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

      if (type === 'bot_match_ping') {
        await touchMatchActivity(payload.matchId, { force: true });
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
              deviceType: enrichedMeta.deviceType || null,
              countryCode: loc?.code || null,
              newPlayerToday: flags.newPlayerToday,
              newPlayerTotal: flags.newPlayerTotal,
              newIpToday: flags.newIpToday,
              newIpTotal: flags.newIpTotal
            });
          }
          await recordMatchStartInternal({
            matchId: payload.matchId,
            mode: 'bots',
            participants: clientId ? [{ id: clientId, name, v: nameVersion }] : [],
            totalPlayers: payload.roomSize,
            settings: payload.settings || null,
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
            endReason: payload.endReason || (payload.finished ? 'podium' : 'left'),
            humanWon: payload.humanWon,
            rank: payload.rank ?? null,
            actor: { id: clientId, name },
            meta: enrichedMeta,
            fallbackBot: {
              participants: clientId ? [{ id: clientId, name, v: nameVersion }] : [],
              totalPlayers: payload.roomSize,
              settings: payload.settings || null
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
    touchMatchActivity,
    recordMatchEnd,
    reconcileStaleMatches,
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
  touchMatchActivity,
  recordMatchEnd,
  reconcileStaleMatches,
  reconcileStaleMatchesOnBoot,
  handleClientTelemetry
} = defaultTelemetry;
