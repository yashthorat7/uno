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
  formatDeviceLabel,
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

function mergeUniqueIpList(existing, nextIp) {
  const list = Array.isArray(existing) ? existing.filter(Boolean) : [];
  if (nextIp && !list.includes(nextIp)) list.push(nextIp);
  return list.slice(-MAX_STORED_IPS);
}

function splitCsvList(str) {
  return String(str || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractMetaJson(loc, meta) {
  const obj = {};
  if (loc && typeof loc === 'object') {
    for (const k of ['isp', 'lat', 'lon', 'city', 'region']) {
      if (loc[k] !== undefined && loc[k] !== null) obj[k] = loc[k];
    }
  }
  if (meta?.lang) obj.lang = meta.lang;
  return Object.keys(obj).length > 0 ? obj : null;
}

export function createTelemetry({ db = defaultDb, stats = defaultStats, geo = defaultGeo } = {}) {
  const playerLocks = new Map();
  const matchLocks = new Map();
  const lastTouchByMatch = new Map();

  function withKeyLock(map, key, fn) {
    if (!key) return Promise.resolve().then(fn);
    const prev = map.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    const tracked = next
      .catch(() => {})
      .finally(() => {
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

  async function lookupPlayerFallback(playerId) {
    const cleanId = cleanClientId(playerId);
    if (!cleanId || !db.isDbEnabled()) return null;
    const res = await db.query(
      'SELECT name, ip, location, device_type, os, browser, pwa FROM players WHERE id = $1::text;',
      [cleanId]
    );
    return res?.rows?.[0] || null;
  }

  async function writeLog({
    event,
    page = null,
    room = null,
    player = null,
    ip = null,
    location = null,
    device = null,
    status = null,
    durationSec = null,
    details = null,
    matchId = null,
    playerId = null
  }) {
    if (!db.isDbEnabled() || !event) return;
    let resolvedIp = ip || null;
    let resolvedLoc = location || null;
    let resolvedPlayer = player ? sanitizePlayerName(player, '') || null : null;
    let resolvedDevice = device || null;
    const cleanId = cleanClientId(playerId);

    if (cleanId && (!resolvedIp || !resolvedLoc || !resolvedPlayer)) {
      const fb = await lookupPlayerFallback(cleanId);
      if (fb) {
        if (!resolvedIp) resolvedIp = fb.ip || null;
        if (!resolvedLoc) resolvedLoc = fb.location || null;
        if (!resolvedPlayer) resolvedPlayer = fb.name || null;
        if (!resolvedDevice) {
          resolvedDevice = formatDeviceLabel({
            type: fb.device_type,
            os: fb.os,
            browser: fb.browser,
            pwa: fb.pwa
          });
        }
      }
    }

    const cleanDetails =
      details && typeof details === 'object' && !Array.isArray(details) && Object.keys(details).length > 0
        ? JSON.stringify(details)
        : null;

    await db.query(
      `INSERT INTO logs (
         event, page, room, player, ip, location, device, status, duration_sec, details, match_id, player_id
       ) VALUES (
         $1::text, $2::text, $3::text, $4::text, $5::text, $6::text, $7::text,
         $8::text, $9::integer, $10::jsonb, $11::uuid, $12::text
       );`,
      [
        event,
        page || null,
        room || null,
        resolvedPlayer,
        resolvedIp,
        resolvedLoc,
        resolvedDevice,
        status || null,
        durationSec !== null && durationSec !== undefined ? Math.max(0, Math.round(Number(durationSec) || 0)) : null,
        cleanDetails,
        isValidUuid(matchId) ? matchId.trim() : null,
        cleanId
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
        `SELECT id, name, name_ver, ip, location, country, tz, device_type, os, browser, screen, pwa,
                opens, games, finished, abandoned, wins, losses, play_sec, names, ips, day_ips, meta, last_day
         FROM players WHERE id = $1::text;`,
        [cleanId]
      );
      const existing = existingRes?.rows?.[0] || null;

      const newPlayerTotal = !existing;
      const newPlayerToday = !existing || existing.last_day !== statDate;

      const incomingIp = meta?.ipAddress || null;
      const prevIp = existing?.ip || null;
      const prevIps = mergeUniqueIpList(existing?.ips, prevIp);
      const prevDayIps =
        existing?.last_day === statDate ? mergeUniqueIpList(existing?.day_ips, prevIp) : [];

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
                 WHERE ip = $1::text OR ips ? $1::text
               ) AS seen_ever,
               EXISTS(
                 SELECT 1 FROM players
                 WHERE last_day = $2::text AND (ip = $1::text OR day_ips ? $1::text)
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
      const nextNames = {
        ...(existing?.names && typeof existing.names === 'object' ? existing.names : {})
      };
      if (cleanName) nextNames[String(ver)] = cleanName;

      const prevVer = Number(existing?.name_ver) || 1;
      const nextVer = cleanName ? Math.max(prevVer, ver) : prevVer;
      const nextName =
        (cleanName && ver >= prevVer ? cleanName : existing?.name) || cleanName || 'Player';

      const ip = incomingIp || prevIp || null;
      const prevDevice = existing
        ? {
            type: existing.device_type,
            os: existing.os,
            browser: existing.browser,
            screen: existing.screen,
            pwa: existing.pwa,
            lang: existing.meta?.lang
          }
        : {};
      const device = buildDeviceObject(meta, prevDevice) || {};
      const nextMeta = {
        ...(existing?.meta && typeof existing.meta === 'object' ? existing.meta : {}),
        ...(extractMetaJson(loc, meta) || {})
      };

      const opens = (Number(existing?.opens) || 0) + (countOpen ? 1 : 0);
      const location = loc?.label || existing?.location || null;
      const country = (loc?.code && loc.code !== 'LOCAL' ? loc.code : null) || existing?.country || null;
      const tz = loc?.tz || meta?.tz || existing?.tz || null;

      await db.query(
        `INSERT INTO players (
           updated_at, first_seen_at, last_day, name, name_ver, opens,
           games, finished, abandoned, wins, losses, play_sec,
           ip, location, country, tz, device_type, os, browser, screen, pwa,
           names, ips, day_ips, meta, id
         ) VALUES (
           NOW(), NOW(), $2::text, $3::text, $4::integer, $5::integer,
           0, 0, 0, 0, 0, 0,
           $6::text, $7::text, $8::text, $9::text, $10::text, $11::text, $12::text, $13::text, $14::boolean,
           $15::jsonb, $16::jsonb, $17::jsonb, $18::jsonb, $1::text
         )
         ON CONFLICT (id) DO UPDATE SET
           updated_at = NOW(),
           last_day = EXCLUDED.last_day,
           name = EXCLUDED.name,
           name_ver = EXCLUDED.name_ver,
           opens = EXCLUDED.opens,
           ip = COALESCE(EXCLUDED.ip, players.ip),
           location = COALESCE(EXCLUDED.location, players.location),
           country = COALESCE(EXCLUDED.country, players.country),
           tz = COALESCE(EXCLUDED.tz, players.tz),
           device_type = COALESCE(EXCLUDED.device_type, players.device_type),
           os = COALESCE(EXCLUDED.os, players.os),
           browser = COALESCE(EXCLUDED.browser, players.browser),
           screen = COALESCE(EXCLUDED.screen, players.screen),
           pwa = players.pwa OR EXCLUDED.pwa,
           names = EXCLUDED.names,
           ips = EXCLUDED.ips,
           day_ips = EXCLUDED.day_ips,
           meta = COALESCE(EXCLUDED.meta, players.meta);`,
        [
          cleanId,
          statDate,
          nextName,
          nextVer,
          opens,
          ip,
          location,
          country,
          tz,
          device.type || null,
          device.os || null,
          device.browser || null,
          device.screen || null,
          Boolean(device.pwa),
          JSON.stringify(nextNames),
          JSON.stringify(nextIps),
          JSON.stringify(nextDayIps),
          Object.keys(nextMeta).length > 0 ? JSON.stringify(nextMeta) : null
        ]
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
    playerRecords,
    { status = 'finished', defaultDurationSec = 0 } = {}
  ) {
    if (!db.isDbEnabled()) return;
    const isFinished = status === 'finished';
    const seen = new Set();
    for (const rec of Array.isArray(playerRecords) ? playerRecords : []) {
      const id = cleanClientId(typeof rec === 'string' ? rec : rec?.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);

      const dur = Math.max(
        0,
        Math.round(Number(typeof rec === 'object' ? rec?.playSec : defaultDurationSec) || 0)
      );
      const outcome = typeof rec === 'object' ? rec?.outcome : null;
      const isAbandoned = outcome === 'abandoned' || (!outcome && !isFinished);
      const won = !isAbandoned && Boolean(typeof rec === 'object' ? rec?.won : false) ? 1 : 0;
      const lost = !isAbandoned && !won ? 1 : 0;
      const finishedInc = isAbandoned ? 0 : 1;
      const abandonedInc = isAbandoned ? 1 : 0;

      await withKeyLock(playerLocks, id, async () => {
        await db.query(
          `UPDATE players
           SET games = games + 1,
               finished = finished + $3::integer,
               abandoned = abandoned + $4::integer,
               wins = wins + $5::integer,
               losses = losses + $6::integer,
               play_sec = play_sec + $2::integer,
               updated_at = NOW()
           WHERE id = $1::text;`,
          [id, dur, finishedInc, abandonedInc, won, lost]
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
    page = null,
    roomCode = null,
    matchId = null,
    status = null,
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
    const deviceLabel = formatDeviceLabel(deviceObj);
    const cleanId = cleanClientId(clientId);

    let derivedPage = page || null;
    if (!derivedPage) {
      if (eventType === 'app_open') derivedPage = roomCode ? '/lobby' : '/';
      else if (eventType === 'name_change') derivedPage = '/avatar';
      else if (
        eventType === 'room_create' ||
        eventType === 'room_join' ||
        eventType === 'room_rejoin' ||
        eventType === 'room_leave' ||
        eventType === 'player_kick'
      ) {
        derivedPage = isValidUuid(matchId) ? '/game' : '/lobby';
      }
    }

    let derivedStatus = status || null;
    if (!derivedStatus) {
      if (eventType === 'name_change' && flags.prevName && flags.prevName !== flags.resolvedName) {
        derivedStatus = `${flags.prevName} -> ${flags.resolvedName}`;
      } else if (eventType === 'room_create' && details?.roomSize) {
        derivedStatus = `${details.roomSize} seats`;
      } else if (eventType === 'player_kick' && details?.source) {
        derivedStatus = `${details.source} kick`;
      } else if (eventType === 'app_open' && meta?.pwa) {
        derivedStatus = 'pwa';
      }
    }

    const extra = { ...(details && typeof details === 'object' ? details : {}) };
    delete extra.roomSize;
    delete extra.mistakeMode;
    delete extra.voiceCall;
    delete extra.source;

    await writeLog({
      event: eventType,
      page: derivedPage,
      room: roomCode || null,
      player: playerName || flags.resolvedName || null,
      ip: meta?.ipAddress || null,
      location: loc?.label || null,
      device: deviceLabel,
      status: derivedStatus,
      details: extra,
      matchId,
      playerId: cleanId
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
    const isBots = mode === 'bots' || roomCode === 'BOTS' || !roomCode;
    const room = isBots ? 'BOTS' : roomCode;

    const compactPlayers = normalizeCompactPlayers(participants);
    const hostId = cleanClientId(starter?.id || compactPlayers[0]?.id) || null;
    const hostName = sanitizePlayerName(starter?.name || compactPlayers[0]?.name, 'Player');
    const others = compactPlayers.filter((p) => (hostId ? p.id !== hostId : p.name !== hostName));
    const otherPlayers = others.length > 0 ? others.map((p) => p.name).join(', ') : null;
    const otherPlayerIds = others.length > 0 ? others.map((p) => p.id).join(', ') : null;

    const humanCount = isBots
      ? 1
      : Math.max(1, new Set(compactPlayers.map((p) => p.id)).size);
    const seatsTotal = Math.max(
      humanCount,
      clampInt(totalPlayers, 1, LIMITS.MAX_PLAYERS, humanCount)
    );
    const statDate = stats.statDateFor(new Date());
    const s = extractCompactSettings(settings, room);

    const insertRes = await db.query(
      `INSERT INTO games (
         id, room, status, duration_sec, host, other_players, seats, humans,
         game_mode, mistake_mode, starting_cards, turn_timeout, voice_call, seating_mode,
         uno_rule, allow_twins, stack_plus2, stack_plus4, stack_plus4_on_plus2,
         skip_after_draw, play_drawn_card, draw_until_playable, reverse_as_skip_2p,
         restrict_wild4, show_turn_ring, host_id, other_player_ids
       ) VALUES (
         $1::uuid, $2::text, 'playing', 0, $3::text, $4::text, $5::integer, $6::integer,
         $7::text, $8::text, $9::integer, $10::integer, $11::boolean, $12::text,
         $13::boolean, $14::boolean, $15::boolean, $16::boolean, $17::boolean,
         $18::boolean, $19::boolean, $20::boolean, $21::boolean,
         $22::boolean, $23::boolean, $24::text, $25::text
       )
       ON CONFLICT (id) DO NOTHING
       RETURNING id;`,
      [
        cleanMatchId,
        room,
        hostName,
        otherPlayers,
        seatsTotal,
        humanCount,
        s.gameMode ?? null,
        s.mistakeMode ?? null,
        s.startingCards ?? null,
        s.turnTimeout ?? null,
        s.voiceCall ?? null,
        s.seatingMode ?? null,
        s.unoRule ?? null,
        s.allowTwins ?? null,
        s.stackPlus2 ?? null,
        s.stackPlus4 ?? null,
        s.stackPlus4OnPlus2 ?? null,
        s.skipAfterDrawPenalty ?? null,
        s.playDrawnCard ?? null,
        s.drawUntilPlayable ?? null,
        s.reverseAsSkipInTwo ?? null,
        s.restrictWild4 ?? null,
        s.showTurnRing ?? null,
        hostId,
        otherPlayerIds
      ]
    );

    if (insertRes.rowCount > 0) {
      for (const p of compactPlayers) {
        await db.query(
          `INSERT INTO game_players (
             room, player_name, is_host, outcome, won, play_sec, game_id, player_id
           ) VALUES (
             $1::text, $2::text, $3::boolean, 'playing', FALSE, 0, $4::uuid, $5::text
           ) ON CONFLICT (game_id, player_id) DO NOTHING;`,
          [room, p.name, p.id === hostId, cleanMatchId, p.id]
        );
      }

      lastTouchByMatch.set(cleanMatchId, Date.now());
      await stats.recordMatchStartStats({
        statDate,
        room,
        settings: s
      });

      const starterLoc = meta?.ipAddress ? await resolveLoc(meta) : null;
      await writeLog({
        event: isBots ? 'bot_start' : 'match_start',
        page: '/game',
        room,
        player: hostName,
        ip: meta?.ipAddress || null,
        location: starterLoc?.label || null,
        device: formatDeviceLabel(buildDeviceObject(meta)),
        status: `${seatsTotal} seats`,
        matchId: cleanMatchId,
        playerId: hostId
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
        "SELECT room, host_id, other_players, other_player_ids, seats, humans FROM games WHERE id = $1::uuid AND status = 'playing';",
        [cleanMatchId]
      );
      if (!res?.rows?.length) return;
      const g = res.rows[0];

      const [added] = normalizeCompactPlayers([
        {
          id: participant.id ?? participant.clientId,
          name: participant.name ?? participant.playerName,
          v: participant.v ?? participant.nameVersion ?? 1
        }
      ]);
      if (!added) return;

      const existingOtherIds = splitCsvList(g.other_player_ids);
      const existingOtherNames = splitCsvList(g.other_players);
      if (added.id !== g.host_id && !existingOtherIds.includes(added.id)) {
        existingOtherIds.push(added.id);
        existingOtherNames.push(added.name);
        const humans = Math.max(Number(g.humans) || 1, existingOtherIds.length + (g.host_id ? 1 : 0));
        const seats = Math.max(Number(g.seats) || 2, humans);
        await db.query(
          `UPDATE games
           SET other_players = $2::text,
               other_player_ids = $3::text,
               humans = $4::integer,
               seats = $5::integer,
               last_seen_at = NOW()
           WHERE id = $1::uuid AND status = 'playing';`,
          [cleanMatchId, existingOtherNames.join(', '), existingOtherIds.join(', '), humans, seats]
        );
      }

      await db.query(
        `INSERT INTO game_players (
           room, player_name, is_host, outcome, won, play_sec, game_id, player_id
         ) VALUES (
           $1::text, $2::text, $3::boolean, 'playing', FALSE, 0, $4::uuid, $5::text
         )
         ON CONFLICT (game_id, player_id) DO UPDATE SET
           player_name = EXCLUDED.player_name,
           left_at = NULL,
           outcome = CASE WHEN game_players.outcome IN ('left', 'playing') THEN 'playing' ELSE game_players.outcome END;`,
        [g.room, added.name, added.id === g.host_id, cleanMatchId, added.id]
      );
    });
  }

  function recordPlayerMatchFinish({ matchId, playerId, outcome = null, rank = null, won = false } = {}) {
    if (!db.isDbEnabled() || !isValidUuid(matchId)) return Promise.resolve();
    const cleanId = cleanClientId(playerId);
    if (!cleanId) return Promise.resolve();
    const cleanMatchId = matchId.trim();
    const finalWon = Boolean(won || rank === 1);
    const finalOutcome = outcome || (finalWon ? 'won' : 'lost');

    return withKeyLock(matchLocks, cleanMatchId, async () => {
      await db.query(
        `UPDATE game_players
         SET outcome = $3::text,
             won = $4::boolean,
             rank = COALESCE($5::integer, rank),
             left_at = COALESCE(left_at, NOW()),
             play_sec = CASE
               WHEN play_sec > 0 THEN play_sec
               ELSE GREATEST(0, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)
             END
         WHERE game_id = $1::uuid AND player_id = $2::text AND outcome = 'playing';`,
        [cleanMatchId, cleanId, finalOutcome, finalWon, Number.isInteger(rank) ? rank : null]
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

    const cleanWinners = Array.isArray(winners)
      ? winners
          .filter((w) => w && w.name)
          .map((w) => ({ rank: Number(w.rank) || 1, name: w.name, ...(w.id ? { id: w.id } : {}) }))
      : [];

    const firstWinner = cleanWinners.find((w) => w.rank === 1) || cleanWinners[0] || null;

    const curGameRes = await db.query(
      "SELECT room, host, host_id, seats FROM games WHERE id = $1::uuid AND status = 'playing';",
      [cleanMatchId]
    );
    const existingGame = curGameRes?.rows?.[0] || null;

    let alsoCountStart = false;
    let row = null;

    if (existingGame) {
      const isBots = existingGame.room === 'BOTS';
      const resolvedHumanWon =
        finalStatus === 'abandoned'
          ? false
          : isBots
            ? Boolean(humanWon)
            : true;
      const resolvedRank =
        finalStatus === 'abandoned'
          ? null
          : Number.isInteger(rank) && rank >= 1
            ? rank
            : isBots
              ? resolvedHumanWon
                ? 1
                : null
              : 1;
      const winnerName =
        finalStatus === 'abandoned'
          ? null
          : isBots
            ? resolvedHumanWon
              ? actor?.name || existingGame.host || 'Player'
              : 'Bot'
            : firstWinner?.name || existingGame.host || null;
      const podiumJson =
        cleanWinners.length > 0
          ? JSON.stringify(cleanWinners)
          : isBots && resolvedRank
            ? JSON.stringify([
                {
                  rank: resolvedRank,
                  name: actor?.name || existingGame.host || 'Player',
                  ...(existingGame.host_id ? { id: existingGame.host_id } : {}),
                  won: resolvedHumanWon
                }
              ])
            : null;

      const updateRes = await db.query(
        `UPDATE games
         SET status = $2::text,
             end_reason = $3::text,
             duration_sec = COALESCE(
               $4::integer,
               GREATEST(0, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER)
             ),
             winner = $5::text,
             human_won = $6::boolean,
             winner_rank = $7::integer,
             podium = $8::jsonb,
             last_seen_at = NOW(),
             ended_at = NOW()
         WHERE id = $1::uuid AND status = 'playing'
         RETURNING room, host, host_id, other_player_ids, duration_sec, seats, started_at, ended_at;`,
        [
          cleanMatchId,
          finalStatus,
          cleanEndReason,
          explicitDuration,
          winnerName,
          resolvedHumanWon,
          resolvedRank,
          podiumJson
        ]
      );
      row = updateRes?.rows?.[0] || null;
    } else if (fallbackBot) {
      const existing = await db.query('SELECT id FROM games WHERE id = $1::uuid;', [cleanMatchId]);
      if ((existing?.rows?.length || 0) > 0) return false;

      const dur = explicitDuration ?? 0;
      const compactPlayers = normalizeCompactPlayers(fallbackBot.participants || []);
      const hostId = cleanClientId(actor?.id || compactPlayers[0]?.id) || null;
      const hostName = sanitizePlayerName(actor?.name || compactPlayers[0]?.name, 'Player');
      const seatsTotal = clampInt(fallbackBot.totalPlayers, LIMITS.MIN_PLAYERS, LIMITS.MAX_PLAYERS, 4);
      const s = extractCompactSettings(
        fallbackBot.settings ? { ...fallbackBot.settings, roomSize: seatsTotal } : null,
        'BOTS'
      );
      const resolvedHumanWon = finalStatus === 'finished' && Boolean(humanWon);
      const resolvedRank =
        finalStatus === 'finished' && Number.isInteger(rank) && rank >= 1
          ? rank
          : resolvedHumanWon
            ? 1
            : null;
      const winnerName =
        finalStatus === 'abandoned' ? null : resolvedHumanWon ? hostName : 'Bot';
      const podiumJson = resolvedRank
        ? JSON.stringify([
            {
              rank: resolvedRank,
              name: hostName,
              ...(hostId ? { id: hostId } : {}),
              won: resolvedHumanWon
            }
          ])
        : null;

      const insertRes = await db.query(
        `INSERT INTO games (
           id, room, status, end_reason, duration_sec, host, seats, humans,
           winner, human_won, winner_rank, podium,
           game_mode, mistake_mode, starting_cards, turn_timeout, voice_call, seating_mode,
           uno_rule, allow_twins, stack_plus2, stack_plus4, stack_plus4_on_plus2,
           skip_after_draw, play_drawn_card, draw_until_playable, reverse_as_skip_2p,
           restrict_wild4, show_turn_ring, host_id, started_at, last_seen_at, ended_at
         ) VALUES (
           $1::uuid, 'BOTS', $2::text, $3::text, $4::integer, $5::text, $6::integer, 1,
           $7::text, $8::boolean, $9::integer, $10::jsonb,
           $11::text, $12::text, $13::integer, $14::integer, $15::boolean, $16::text,
           $17::boolean, $18::boolean, $19::boolean, $20::boolean, $21::boolean,
           $22::boolean, $23::boolean, $24::boolean, $25::boolean,
           $26::boolean, $27::boolean, $28::text,
           NOW() - ($4::integer * INTERVAL '1 second'), NOW(), NOW()
         )
         ON CONFLICT (id) DO NOTHING
         RETURNING room, host, host_id, other_player_ids, duration_sec, seats, started_at, ended_at;`,
        [
          cleanMatchId,
          finalStatus,
          cleanEndReason,
          dur,
          hostName,
          seatsTotal,
          winnerName,
          resolvedHumanWon,
          resolvedRank,
          podiumJson,
          s.gameMode ?? null,
          s.mistakeMode ?? null,
          s.startingCards ?? null,
          s.turnTimeout ?? null,
          s.voiceCall ?? false,
          s.seatingMode ?? null,
          s.unoRule ?? null,
          s.allowTwins ?? null,
          s.stackPlus2 ?? null,
          s.stackPlus4 ?? null,
          s.stackPlus4OnPlus2 ?? null,
          s.skipAfterDrawPenalty ?? null,
          s.playDrawnCard ?? null,
          s.drawUntilPlayable ?? null,
          s.reverseAsSkipInTwo ?? null,
          s.restrictWild4 ?? null,
          s.showTurnRing ?? null,
          hostId
        ]
      );
      if (insertRes.rowCount === 0) return false;
      row = insertRes.rows[0];
      alsoCountStart = true;

      for (const p of compactPlayers) {
        await db.query(
          `INSERT INTO game_players (
             joined_at, left_at, room, player_name, is_host, outcome, won, rank, play_sec, game_id, player_id
           ) VALUES (
             $1::timestamptz, $2::timestamptz, 'BOTS', $3::text, $4::boolean,
             $5::text, $6::boolean, $7::integer, $8::integer, $9::uuid, $10::text
           ) ON CONFLICT (game_id, player_id) DO NOTHING;`,
          [
            row.started_at,
            row.ended_at,
            p.name,
            p.id === hostId,
            finalStatus === 'abandoned' ? 'abandoned' : resolvedHumanWon ? 'won' : 'lost',
            resolvedHumanWon,
            resolvedRank,
            dur,
            cleanMatchId,
            p.id
          ]
        );
      }
      row.settings = s;
    }

    if (!row) return false;

    const dur = Math.max(0, Number(row.duration_sec) || 0);
    const isBots = row.room === 'BOTS';

    if (!alsoCountStart) {
      const gpRes = await db.query(
        "SELECT player_id, joined_at FROM game_players WHERE game_id = $1::uuid AND outcome = 'playing';",
        [cleanMatchId]
      );
      const winnerById = new Map(cleanWinners.filter((w) => w.id).map((w) => [w.id, w]));
      for (const gp of gpRes?.rows || []) {
        const w = winnerById.get(gp.player_id);
        const pRank = isBots
          ? Number.isInteger(rank) && rank >= 1
            ? rank
            : humanWon
              ? 1
              : null
          : w?.rank ?? null;
        const pWon = finalStatus === 'finished' && (isBots ? Boolean(humanWon) : pRank === 1);
        const pOutcome = finalStatus === 'abandoned' ? 'abandoned' : pWon ? 'won' : 'lost';
        await db.query(
          `UPDATE game_players
           SET outcome = $3::text,
               won = $4::boolean,
               rank = COALESCE($5::integer, rank),
               left_at = NOW(),
               play_sec = COALESCE(
                 $6::integer,
                 GREATEST(0, EXTRACT(EPOCH FROM (NOW() - joined_at))::INTEGER)
               )
           WHERE game_id = $1::uuid AND player_id = $2::text AND outcome = 'playing';`,
          [cleanMatchId, gp.player_id, pOutcome, pWon, pRank, explicitDuration]
        );
      }
    }

    if (!isBots && row.room && finalStatus === 'finished') {
      await db.query(
        `UPDATE rooms
         SET games = games + 1, updated_at = NOW()
         WHERE code = $1::text;`,
        [row.room]
      );
    }

    const statDate = stats.statDateFor(row.started_at || new Date());
    const playerCount = Number(row.seats) || 0;

    await stats.recordMatchEndStats({
      statDate,
      room: row.room,
      status: finalStatus,
      durationSeconds: dur,
      playerCount,
      humanWon: Boolean(humanWon),
      includeStart: alsoCountStart,
      settings: alsoCountStart ? row.settings : null
    });

    const allGpRes = await db.query(
      'SELECT player_id, outcome, won, play_sec FROM game_players WHERE game_id = $1::uuid;',
      [cleanMatchId]
    );
    const gpRecords = (allGpRes?.rows || []).map((r) => ({
      id: r.player_id,
      outcome: r.outcome,
      won: r.won,
      playSec: r.play_sec
    }));
    if (gpRecords.length > 0) {
      await creditPlayersGameStats(gpRecords, { status: finalStatus, defaultDurationSec: dur });
    } else {
      const fallbackIds = [row.host_id, ...splitCsvList(row.other_player_ids)].filter(Boolean);
      await creditPlayersGameStats(
        fallbackIds.map((id) => ({
          id,
          outcome: finalStatus === 'abandoned' ? 'abandoned' : 'finished',
          won: Boolean(humanWon),
          playSec: dur
        })),
        { status: finalStatus, defaultDurationSec: dur }
      );
    }

    const endLoc = meta?.ipAddress ? await resolveLoc(meta) : null;
    const actorId = cleanClientId(actor?.id || row.host_id);
    const statusText = `${finalStatus} (${cleanEndReason})${
      Number.isInteger(rank) && rank >= 1 ? ` #${rank}` : ''
    }`;
    await writeLog({
      event: isBots ? 'bot_end' : 'match_end',
      page: '/game',
      room: row.room,
      player: actor?.name || row.host || firstWinner?.name || null,
      ip: meta?.ipAddress || null,
      location: endLoc?.label || null,
      device: formatDeviceLabel(buildDeviceObject(meta)),
      status: statusText,
      durationSec: dur,
      matchId: cleanMatchId,
      playerId: actorId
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
               human_won = FALSE,
               duration_sec = LEAST(
                 14400,
                 GREATEST(0, EXTRACT(EPOCH FROM (last_seen_at - started_at))::INTEGER)
               ),
               ended_at = last_seen_at
           WHERE status = 'playing'
             AND last_seen_at < NOW() - ($1::bigint * INTERVAL '1 millisecond')
             AND NOT (id = ANY($3::uuid[]))
           RETURNING id, room, host, host_id, other_player_ids, duration_sec, seats, started_at, last_seen_at;`,
          [Math.round(maxIdleMs), reason, cleanActiveIds]
        )
      : await db.query(
          `UPDATE games
           SET status = 'abandoned',
               end_reason = $1::text,
               human_won = FALSE,
               duration_sec = LEAST(
                 14400,
                 GREATEST(0, EXTRACT(EPOCH FROM (last_seen_at - started_at))::INTEGER)
               ),
               ended_at = last_seen_at
           WHERE status = 'playing'
           RETURNING id, room, host, host_id, other_player_ids, duration_sec, seats, started_at, last_seen_at;`,
          [reason]
        );

    for (const row of res.rows) {
      lastTouchByMatch.delete(row.id);
      const dur = Math.max(0, Number(row.duration_sec) || 0);
      const playerCount = Number(row.seats) || 0;
      const statDate = stats.statDateFor(row.started_at || new Date());

      await db.query(
        `UPDATE game_players
         SET outcome = 'abandoned',
             won = FALSE,
             left_at = $2::timestamptz,
             play_sec = LEAST(
               14400,
               GREATEST(0, EXTRACT(EPOCH FROM ($2::timestamptz - joined_at))::INTEGER)
             )
         WHERE game_id = $1::uuid AND outcome = 'playing';`,
        [row.id, row.last_seen_at || new Date().toISOString()]
      );

      await stats.recordMatchEndStats({
        statDate,
        room: row.room,
        status: 'abandoned',
        durationSeconds: dur,
        playerCount
      });

      const allGpRes = await db.query(
        'SELECT player_id, outcome, won, play_sec FROM game_players WHERE game_id = $1::uuid;',
        [row.id]
      );
      const gpRecords = (allGpRes?.rows || []).map((r) => ({
        id: r.player_id,
        outcome: r.outcome,
        won: r.won,
        playSec: r.play_sec
      }));
      if (gpRecords.length > 0) {
        await creditPlayersGameStats(gpRecords, { status: 'abandoned', defaultDurationSec: dur });
      } else {
        const fallbackIds = [row.host_id, ...splitCsvList(row.other_player_ids)].filter(Boolean);
        await creditPlayersGameStats(
          fallbackIds.map((id) => ({ id, outcome: 'abandoned', won: false, playSec: dur })),
          { status: 'abandoned', defaultDurationSec: dur }
        );
      }

      await writeLog({
        event: row.room === 'BOTS' ? 'bot_end' : 'match_end',
        page: '/game',
        room: row.room,
        player: row.host || null,
        status: `abandoned (${reason})`,
        durationSec: dur,
        matchId: row.id,
        playerId: row.host_id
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
      const { type, clientId, name, nameVersion, tz, screen, lang, pwa, page, room } = payload;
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
          meta: enrichedMeta,
          page: page || null,
          roomCode: room || null
        });
        return;
      }

      if (type === 'page_open') {
        await recordPlayerEvent({
          eventType: 'page_open',
          clientId,
          playerName: name,
          nameVersion,
          meta: enrichedMeta,
          page,
          roomCode: room || null,
          skipStats: true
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
            roomCode: 'BOTS',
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
    recordPlayerMatchFinish,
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
  recordPlayerMatchFinish,
  touchMatchActivity,
  recordMatchEnd,
  reconcileStaleMatches,
  reconcileStaleMatchesOnBoot,
  handleClientTelemetry
} = defaultTelemetry;
