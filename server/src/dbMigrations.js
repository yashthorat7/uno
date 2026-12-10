import { LIMITS } from '@uno/shared';

function formatDayInTz(date, timeZone) {
  const target = date instanceof Date ? date : new Date(date);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(target);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback to utc date on invalid timezone
  }
  return target.toISOString().slice(0, 10);
}

function dedupePlayers(rawPlayers = []) {
  const map = new Map();
  for (const p of Array.isArray(rawPlayers) ? rawPlayers : []) {
    const id = p?.id || p?.clientId;
    if (!id) continue;
    map.set(id, {
      id,
      name: p.name || p.playerName || 'Player',
      v: Math.max(1, Number(p.v ?? p.nameVersion) || 1)
    });
  }
  return [...map.values()];
}

function formatDeviceLabel(dev) {
  if (!dev || typeof dev !== 'object') return null;
  const parts = [dev.type, dev.os, dev.browser].filter(Boolean);
  if (dev.pwa) parts.push('PWA');
  return parts.length > 0 ? parts.join(' · ') : null;
}

function extractLegacySettingsCols(raw, room) {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length === 0) return {};
  const boolOrNull = (val) => (val === undefined || val === null ? null : Boolean(val));
  const stackFallback = raw.stackDraw !== undefined ? Boolean(raw.stackDraw) : null;
  return {
    room_size: raw.roomSize !== undefined ? Number(raw.roomSize) || null : null,
    game_mode: raw.gameMode || null,
    mistake_mode: raw.mistakeMode || null,
    starting_cards: raw.startingCards !== undefined ? Number(raw.startingCards) || null : null,
    turn_timeout: raw.turnTimeout !== undefined ? Number(raw.turnTimeout) : null,
    voice_call:
      raw.voiceCall !== undefined ? Boolean(raw.voiceCall) : room === 'BOTS' ? false : null,
    seating_mode: raw.seatingMode || null,
    uno_rule: boolOrNull(raw.unoRule),
    allow_twins: boolOrNull(raw.allowTwins),
    stack_plus2: raw.stackPlus2 !== undefined ? Boolean(raw.stackPlus2) : stackFallback,
    stack_plus4: raw.stackPlus4 !== undefined ? Boolean(raw.stackPlus4) : stackFallback,
    stack_plus4_on_plus2: boolOrNull(raw.stackPlus4OnPlus2),
    skip_after_draw: boolOrNull(raw.skipAfterDrawPenalty),
    play_drawn_card: boolOrNull(raw.playDrawnCard),
    draw_until_playable: boolOrNull(raw.drawUntilPlayable),
    reverse_as_skip_2p: boolOrNull(raw.reverseAsSkipInTwo),
    restrict_wild4: boolOrNull(raw.restrictWild4),
    show_turn_ring: boolOrNull(raw.showTurnRing)
  };
}

function deriveLogPage(event, details = {}) {
  if (event === 'bot_start' || event === 'bot_end' || event === 'match_start' || event === 'match_end') {
    return '/game';
  }
  if (event === 'room_create' || event === 'room_join' || event === 'room_rejoin') {
    return details.matchId ? '/game' : '/lobby';
  }
  if (event === 'room_leave' || event === 'player_kick') {
    return details.matchId ? '/game' : '/lobby';
  }
  if (event === 'name_change') return '/avatar';
  if (event === 'app_open') return details.room ? '/lobby' : '/';
  return null;
}

function deriveLogStatus(event, details = {}) {
  if (event === 'bot_end' || event === 'match_end') {
    const base = details.status || 'finished';
    const end = details.end ? ` (${details.end})` : '';
    const rank = details.rank ? ` #${details.rank}` : '';
    return `${base}${end}${rank}`;
  }
  if (event === 'bot_start' || event === 'match_start') {
    return details.seats ? `${details.seats} seats` : 'started';
  }
  if (event === 'name_change') {
    if (details.from && details.to) return `${details.from} -> ${details.to}`;
    return details.ver ? `v${details.ver}` : null;
  }
  if (event === 'player_kick') {
    return details.source ? `${details.source} kick` : 'kicked';
  }
  if (event === 'room_create') {
    return details.roomSize ? `${details.roomSize} seats` : null;
  }
  if (event === 'app_open') {
    return details.device?.pwa ? 'pwa' : null;
  }
  return null;
}

function buildStatsRow() {
  return {
    opens: 0,
    pwaOpens: 0,
    uniquePlayers: 0,
    uniqueIps: 0,
    roomsCreated: 0,
    roomsJoined: 0,
    started: 0,
    games: 0,
    finished: 0,
    abandoned: 0,
    roomGames: 0,
    botGames: 0,
    humanWins: 0,
    playSec: 0,
    maxSec: 0,
    seatSum: 0,
    maxSeats: 0,
    mobileOpens: 0,
    desktopOpens: 0,
    countries: {},
    settings: {}
  };
}

function incNested(obj, group, key) {
  if (!key) return;
  if (!obj[group]) obj[group] = {};
  obj[group][key] = (obj[group][key] || 0) + 1;
}

export async function migrateV3ToV4(client, { SCHEMA_STATEMENTS, statsTz = 'Asia/Kolkata' }) {
  const hasRooms = (await client.query("SELECT to_regclass('public.rooms') IS NOT NULL AS ok;")).rows[0]?.ok;
  const hasPlayers = (await client.query("SELECT to_regclass('public.players') IS NOT NULL AS ok;")).rows[0]?.ok;
  const hasGames = (await client.query("SELECT to_regclass('public.games') IS NOT NULL AS ok;")).rows[0]?.ok;
  const hasLogs = (await client.query("SELECT to_regclass('public.logs') IS NOT NULL AS ok;")).rows[0]?.ok;

  const oldRooms = hasRooms ? (await client.query('SELECT * FROM rooms;')).rows : [];
  const oldPlayers = hasPlayers ? (await client.query('SELECT * FROM players;')).rows : [];
  const oldGames = hasGames ? (await client.query('SELECT * FROM games ORDER BY started_at DESC;')).rows : [];
  const oldLogs = hasLogs ? (await client.query('SELECT * FROM logs ORDER BY at DESC;')).rows : [];

  await client.query('DROP VIEW IF EXISTS games_ordered_1 CASCADE;');
  await client.query('DROP SCHEMA IF EXISTS logs CASCADE;');
  await client.query('DROP SCHEMA IF EXISTS stats CASCADE;');
  for (const tbl of ['game_players', 'games', 'logs', 'players', 'rooms', 'stats']) {
    await client.query(`DROP TABLE IF EXISTS public.${tbl} CASCADE;`);
  }
  for (const stmt of SCHEMA_STATEMENTS) {
    await client.query(stmt);
  }

  const playerLookup = new Map();
  for (const p of oldPlayers) {
    const d = p.data && typeof p.data === 'object' ? p.data : {};
    playerLookup.set(p.id, {
      id: p.id,
      name: p.name || 'Player',
      ip: p.ip || d.ips?.[0] || null,
      loc: d.loc || null,
      device: d.device || null,
      data: d,
      lastDay: p.last_day || null,
      updatedAt: p.updated_at ? new Date(p.updated_at) : new Date()
    });
  }

  const normalizedGames = [];
  const gamePlayers = [];
  const roomHostLookup = new Map();
  const gameLookup = new Map();

  for (const g of oldGames) {
    const gData = g.data && typeof g.data === 'object' ? g.data : {};
    const room = g.room || (g.mode === 'multiplayer' ? 'ROOM' : 'BOTS');
    const isBots = room === 'BOTS';
    const isPlaying = g.status === 'playing';
    const status = isPlaying ? 'abandoned' : g.status === 'finished' ? 'finished' : 'abandoned';
    const endReason = isPlaying
      ? 'idle_timeout'
      : g.end_reason || gData.end || (status === 'finished' ? 'podium' : 'left');
    const startedAt = g.started_at ? new Date(g.started_at) : new Date();
    const lastSeenAt = g.last_seen_at ? new Date(g.last_seen_at) : startedAt;
    const dur = isPlaying
      ? Math.max(0, Math.round((lastSeenAt.getTime() - startedAt.getTime()) / 1000))
      : Math.max(0, Number(g.duration_sec) || 0);
    const endedAt = isPlaying
      ? lastSeenAt
      : g.ended_at
        ? new Date(g.ended_at)
        : new Date(startedAt.getTime() + dur * 1000);

    const players = dedupePlayers(gData.players);
    const hostPlayer = players.find((p) => p.name === g.host) || players[0] || null;
    const hostName = g.host || hostPlayer?.name || null;
    const hostId = hostPlayer?.id || null;
    const others = players.filter((p) => (hostId ? p.id !== hostId : p.name !== hostName));
    const otherPlayers = others.length > 0 ? others.map((p) => p.name).join(', ') : null;
    const otherPlayerIds = others.length > 0 ? others.map((p) => p.id).join(', ') : null;

    const rawWinners = Array.isArray(gData.winners) ? gData.winners : [];
    const winnerById = new Map(rawWinners.filter((w) => w?.id).map((w) => [w.id, w]));
    const firstPlace = rawWinners.find((w) => Number(w?.rank) === 1) || rawWinners[0] || null;

    let winner = null;
    let humanWon = false;
    let winnerRank = null;
    let podium = null;

    if (status === 'finished') {
      if (isBots) {
        humanWon = Boolean(gData.humanWon);
        winnerRank = gData.rank !== undefined && gData.rank !== null ? Number(gData.rank) : humanWon ? 1 : null;
        winner = humanWon ? hostName : 'Bot';
        if (winnerRank) {
          podium = [{ rank: winnerRank, name: hostName, id: hostId, won: humanWon }];
        }
      } else {
        humanWon = true;
        winnerRank = 1;
        winner = firstPlace?.name || hostName || null;
        if (rawWinners.length > 0) {
          podium = rawWinners.map((w) => ({ rank: Number(w.rank) || 1, name: w.name, id: w.id }));
        }
      }
    }

    const seats = Number(gData.maxSeats || gData.seats || g.settings?.roomSize) || Math.max(2, players.length);
    const humans = isBots ? 1 : Math.max(1, Number(gData.humans) || players.length);
    const sCols = extractLegacySettingsCols(g.settings, room);

    if (!isBots && hostName && !roomHostLookup.has(room)) {
      roomHostLookup.set(room, { host: hostName, hostId });
    }

    const row = {
      id: g.id,
      startedAt,
      endedAt,
      lastSeenAt,
      room,
      status,
      endReason,
      durationSec: dur,
      host: hostName,
      otherPlayers,
      seats,
      humans,
      winner,
      humanWon,
      winnerRank,
      podium,
      sCols,
      hostId,
      otherPlayerIds
    };
    normalizedGames.push(row);
    gameLookup.set(g.id, row);

    for (const p of players) {
      const w = winnerById.get(p.id);
      const rank = isBots
        ? winnerRank
        : w?.rank !== undefined
          ? Number(w.rank)
          : null;
      const won = status === 'finished' && (isBots ? humanWon : rank === 1);
      const outcome =
        status === 'abandoned'
          ? 'abandoned'
          : won
            ? 'won'
            : 'lost';
      gamePlayers.push({
        joinedAt: startedAt,
        leftAt: endedAt,
        room,
        playerName: p.name,
        isHost: p.id === hostId,
        outcome,
        won,
        rank,
        playSec: dur,
        gameId: g.id,
        playerId: p.id
      });
    }
  }

  for (const g of normalizedGames) {
    await client.query(
      `INSERT INTO games (
         started_at, ended_at, room, status, end_reason, duration_sec,
         host, other_players, seats, humans, winner, human_won, winner_rank, podium,
         game_mode, mistake_mode, starting_cards, turn_timeout, voice_call, seating_mode,
         uno_rule, allow_twins, stack_plus2, stack_plus4, stack_plus4_on_plus2,
         skip_after_draw, play_drawn_card, draw_until_playable, reverse_as_skip_2p,
         restrict_wild4, show_turn_ring, last_seen_at, host_id, other_player_ids, id
       ) VALUES (
         $1::timestamptz, $2::timestamptz, $3::text, $4::text, $5::text, $6::integer,
         $7::text, $8::text, $9::integer, $10::integer, $11::text, $12::boolean, $13::integer, $14::jsonb,
         $15::text, $16::text, $17::integer, $18::integer, $19::boolean, $20::text,
         $21::boolean, $22::boolean, $23::boolean, $24::boolean, $25::boolean,
         $26::boolean, $27::boolean, $28::boolean, $29::boolean,
         $30::boolean, $31::boolean, $32::timestamptz, $33::text, $34::text, $35::uuid
       );`,
      [
        g.startedAt.toISOString(),
        g.endedAt ? g.endedAt.toISOString() : null,
        g.room,
        g.status,
        g.endReason,
        g.durationSec,
        g.host,
        g.otherPlayers,
        g.seats,
        g.humans,
        g.winner,
        g.humanWon,
        g.winnerRank,
        g.podium ? JSON.stringify(g.podium) : null,
        g.sCols.game_mode ?? null,
        g.sCols.mistake_mode ?? null,
        g.sCols.starting_cards ?? null,
        g.sCols.turn_timeout ?? null,
        g.sCols.voice_call ?? null,
        g.sCols.seating_mode ?? null,
        g.sCols.uno_rule ?? null,
        g.sCols.allow_twins ?? null,
        g.sCols.stack_plus2 ?? null,
        g.sCols.stack_plus4 ?? null,
        g.sCols.stack_plus4_on_plus2 ?? null,
        g.sCols.skip_after_draw ?? null,
        g.sCols.play_drawn_card ?? null,
        g.sCols.draw_until_playable ?? null,
        g.sCols.reverse_as_skip_2p ?? null,
        g.sCols.restrict_wild4 ?? null,
        g.sCols.show_turn_ring ?? null,
        g.lastSeenAt.toISOString(),
        g.hostId,
        g.otherPlayerIds,
        g.id
      ]
    );
  }

  for (const gp of gamePlayers) {
    await client.query(
      `INSERT INTO game_players (
         joined_at, left_at, room, player_name, is_host, outcome, won, rank, play_sec, game_id, player_id
       ) VALUES (
         $1::timestamptz, $2::timestamptz, $3::text, $4::text, $5::boolean,
         $6::text, $7::boolean, $8::integer, $9::integer, $10::uuid, $11::text
       ) ON CONFLICT (game_id, player_id) DO NOTHING;`,
      [
        gp.joinedAt.toISOString(),
        gp.leftAt ? gp.leftAt.toISOString() : null,
        gp.room,
        gp.playerName,
        gp.isHost,
        gp.outcome,
        gp.won,
        gp.rank,
        gp.playSec,
        gp.gameId,
        gp.playerId
      ]
    );
  }

  const firstLogAtByPlayer = new Map();
  const ipsByPlayer = new Map();
  const dayIpsByPlayer = new Map();

  for (const l of oldLogs) {
    const d = l.details && typeof l.details === 'object' ? l.details : {};
    const cid = d.clientId || null;
    const atDate = l.at ? new Date(l.at) : new Date();
    if (cid) {
      const prevFirst = firstLogAtByPlayer.get(cid);
      if (!prevFirst || atDate < prevFirst) firstLogAtByPlayer.set(cid, atDate);
    }

    const pInfo = cid ? playerLookup.get(cid) : null;
    const ip = l.ip || pInfo?.ip || null;
    const location = l.location || pInfo?.loc?.label || null;

    if (cid && ip) {
      if (!ipsByPlayer.has(cid)) ipsByPlayer.set(cid, new Set());
      ipsByPlayer.get(cid).add(ip);
      const day = formatDayInTz(atDate, statsTz);
      const dk = `${cid}|${day}`;
      if (!dayIpsByPlayer.has(dk)) dayIpsByPlayer.set(dk, new Set());
      dayIpsByPlayer.get(dk).add(ip);
    }

    const matchId = d.matchId || null;
    const gInfo = matchId ? gameLookup.get(matchId) : null;
    const room =
      l.event === 'bot_start' || l.event === 'bot_end'
        ? 'BOTS'
        : d.room && d.room !== 'BOTS'
          ? d.room
          : gInfo?.room || null;

    if (l.event === 'room_create' && room && !roomHostLookup.has(room)) {
      roomHostLookup.set(room, { host: l.player || pInfo?.name || null, hostId: cid });
    }

    const page = deriveLogPage(l.event, { ...d, room: room === 'BOTS' ? null : room });
    const device = formatDeviceLabel(d.device || (l.event === 'app_open' ? pInfo?.device : null));
    const status = deriveLogStatus(l.event, d);
    const durationSec = d.durationSec !== undefined && d.durationSec !== null ? Number(d.durationSec) : null;

    const extra = { ...d };
    for (const k of [
      'clientId',
      'matchId',
      'room',
      'device',
      'status',
      'end',
      'durationSec',
      'loc',
      'durationMin',
      'ver',
      'seats',
      'from',
      'to',
      'source',
      'rank',
      'humanWon',
      'roomSize'
    ]) {
      delete extra[k];
    }
    const cleanExtra = Object.keys(extra).length > 0 ? extra : null;

    await client.query(
      `INSERT INTO logs (
         at, event, page, room, player, ip, location, device, status, duration_sec, details, match_id, player_id
       ) VALUES (
         $1::timestamptz, $2::text, $3::text, $4::text, $5::text, $6::text, $7::text,
         $8::text, $9::text, $10::integer, $11::jsonb, $12::uuid, $13::text
       );`,
      [
        atDate.toISOString(),
        l.event,
        page,
        room,
        l.player || pInfo?.name || null,
        ip,
        location,
        device,
        status,
        durationSec,
        cleanExtra ? JSON.stringify(cleanExtra) : null,
        matchId,
        cid
      ]
    );
  }

  const playerAgg = new Map();
  for (const gp of gamePlayers) {
    if (!playerAgg.has(gp.playerId)) {
      playerAgg.set(gp.playerId, { games: 0, finished: 0, abandoned: 0, wins: 0, losses: 0, playSec: 0 });
    }
    const a = playerAgg.get(gp.playerId);
    a.games += 1;
    if (gp.outcome === 'abandoned') a.abandoned += 1;
    else {
      a.finished += 1;
      if (gp.won) a.wins += 1;
      else a.losses += 1;
    }
    a.playSec += gp.playSec;
  }

  const sortedPlayers = [...playerLookup.values()].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
  );
  const dayPlayers = new Map();
  const dayUniqueIps = new Map();
  const allUniqueIps = new Set();

  for (const p of sortedPlayers) {
    const d = p.data;
    const agg = playerAgg.get(p.id) || { games: 0, finished: 0, abandoned: 0, wins: 0, losses: 0, playSec: 0 };
    const ipSet = new Set([...(Array.isArray(d.ips) ? d.ips : []), ...(ipsByPlayer.get(p.id) || [])]);
    if (p.ip) ipSet.add(p.ip);
    for (const ip of ipSet) allUniqueIps.add(ip);

    const dk = p.lastDay ? `${p.id}|${p.lastDay}` : null;
    const dayIps = dk ? [...(dayIpsByPlayer.get(dk) || d.dayIps || [])] : [];
    if (p.lastDay) {
      if (!dayPlayers.has(p.lastDay)) dayPlayers.set(p.lastDay, new Set());
      dayPlayers.get(p.lastDay).add(p.id);
      if (!dayUniqueIps.has(p.lastDay)) dayUniqueIps.set(p.lastDay, new Set());
      for (const ip of dayIps) dayUniqueIps.get(p.lastDay).add(ip);
    }

    const loc = p.loc || {};
    const dev = p.device || {};
    const extraMeta = {};
    for (const k of ['isp', 'lat', 'lon', 'city', 'region']) {
      if (loc[k] !== undefined && loc[k] !== null) extraMeta[k] = loc[k];
    }
    if (dev.lang) extraMeta.lang = dev.lang;

    const firstSeenAt = firstLogAtByPlayer.get(p.id) || p.updatedAt;

    await client.query(
      `INSERT INTO players (
         updated_at, first_seen_at, last_day, name, name_ver, opens,
         games, finished, abandoned, wins, losses, play_sec,
         ip, location, country, tz, device_type, os, browser, screen, pwa,
         names, ips, day_ips, meta, id
       ) VALUES (
         $1::timestamptz, $2::timestamptz, $3::text, $4::text, $5::integer, $6::integer,
         $7::integer, $8::integer, $9::integer, $10::integer, $11::integer, $12::integer,
         $13::text, $14::text, $15::text, $16::text, $17::text, $18::text, $19::text, $20::text, $21::boolean,
         $22::jsonb, $23::jsonb, $24::jsonb, $25::jsonb, $26::text
       );`,
      [
        p.updatedAt.toISOString(),
        firstSeenAt.toISOString(),
        p.lastDay,
        p.name,
        Math.max(1, Number(d.ver) || 1),
        Number(d.opens) || 0,
        agg.games,
        agg.finished,
        agg.abandoned,
        agg.wins,
        agg.losses,
        agg.playSec,
        p.ip,
        loc.label || null,
        loc.code || null,
        loc.tz || null,
        dev.type || null,
        dev.os || null,
        dev.browser || null,
        dev.screen || null,
        Boolean(dev.pwa),
        JSON.stringify(d.names && typeof d.names === 'object' ? d.names : { 1: p.name }),
        JSON.stringify([...ipSet]),
        JSON.stringify(dayIps),
        Object.keys(extraMeta).length > 0 ? JSON.stringify(extraMeta) : null,
        p.id
      ]
    );
  }

  const sortedRooms = [...oldRooms].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
  for (const r of sortedRooms) {
    const expiresAt = r.expires_at ? new Date(r.expires_at) : new Date(Date.now() + LIMITS.ROOM_TTL_MS);
    const createdAt = new Date(expiresAt.getTime() - LIMITS.ROOM_TTL_MS);
    const updatedAt = r.updated_at ? new Date(r.updated_at) : createdAt;
    const hostInfo = roomHostLookup.get(r.code) || {};
    const sCols = extractLegacySettingsCols(r.settings, r.code);

    await client.query(
      `INSERT INTO rooms (
         updated_at, created_at, expires_at, code, status, host, players, games,
         room_size, game_mode, mistake_mode, starting_cards, turn_timeout, voice_call, seating_mode,
         uno_rule, allow_twins, stack_plus2, stack_plus4, stack_plus4_on_plus2,
         skip_after_draw, play_drawn_card, draw_until_playable, reverse_as_skip_2p,
         restrict_wild4, show_turn_ring, host_id, player_ids
       ) VALUES (
         $1::timestamptz, $2::timestamptz, $3::timestamptz, $4::text, $5::text, $6::text, NULL, $7::integer,
         $8::integer, $9::text, $10::text, $11::integer, $12::integer, $13::boolean, $14::text,
         $15::boolean, $16::boolean, $17::boolean, $18::boolean, $19::boolean,
         $20::boolean, $21::boolean, $22::boolean, $23::boolean,
         $24::boolean, $25::boolean, $26::text, NULL
       );`,
      [
        updatedAt.toISOString(),
        createdAt.toISOString(),
        expiresAt.toISOString(),
        r.code,
        r.status || 'empty',
        hostInfo.host || null,
        Number(r.games) || 0,
        sCols.room_size ?? null,
        sCols.game_mode ?? null,
        sCols.mistake_mode ?? null,
        sCols.starting_cards ?? null,
        sCols.turn_timeout ?? null,
        sCols.voice_call ?? null,
        sCols.seating_mode ?? null,
        sCols.uno_rule ?? null,
        sCols.allow_twins ?? null,
        sCols.stack_plus2 ?? null,
        sCols.stack_plus4 ?? null,
        sCols.stack_plus4_on_plus2 ?? null,
        sCols.skip_after_draw ?? null,
        sCols.play_drawn_card ?? null,
        sCols.draw_until_playable ?? null,
        sCols.reverse_as_skip_2p ?? null,
        sCols.restrict_wild4 ?? null,
        sCols.show_turn_ring ?? null,
        hostInfo.hostId || null
      ]
    );
  }

  const statsByDay = new Map();
  const ensureStat = (day) => {
    if (!statsByDay.has(day)) statsByDay.set(day, buildStatsRow());
    return statsByDay.get(day);
  };

  for (const g of normalizedGames) {
    const day = formatDayInTz(g.startedAt, statsTz);
    const isBots = g.room === 'BOTS';
    for (const target of [day, 'total']) {
      const st = ensureStat(target);
      st.started += 1;
      st.games += 1;
      if (g.status === 'finished') {
        st.finished += 1;
        if (isBots && g.humanWon) st.humanWins += 1;
      } else {
        st.abandoned += 1;
      }
      if (isBots) st.botGames += 1;
      else st.roomGames += 1;
      st.playSec += g.durationSec;
      st.maxSec = Math.max(st.maxSec, g.durationSec);
      st.seatSum += g.seats;
      st.maxSeats = Math.max(st.maxSeats, g.seats);
      if (g.sCols.mistake_mode) incNested(st.settings, 'mistakeMode', g.sCols.mistake_mode);
      if (g.sCols.game_mode) incNested(st.settings, 'gameMode', g.sCols.game_mode);
      if (g.sCols.starting_cards !== undefined && g.sCols.starting_cards !== null) {
        incNested(st.settings, 'startingCards', String(g.sCols.starting_cards));
      }
      if (g.sCols.turn_timeout !== undefined && g.sCols.turn_timeout !== null) {
        incNested(st.settings, 'turnTimeout', String(g.sCols.turn_timeout));
      }
      if (g.sCols.stack_plus2 !== undefined && g.sCols.stack_plus2 !== null) {
        incNested(st.settings, 'stackPlus2', g.sCols.stack_plus2 ? 'on' : 'off');
      }
    }
  }

  for (const l of oldLogs) {
    const day = formatDayInTz(l.at, statsTz);
    const d = l.details && typeof l.details === 'object' ? l.details : {};
    const cid = d.clientId || null;
    const pInfo = cid ? playerLookup.get(cid) : null;
    if (l.event === 'app_open') {
      const dev = d.device || pInfo?.device || {};
      const code = pInfo?.loc?.code;
      for (const target of [day, 'total']) {
        const st = ensureStat(target);
        st.opens += 1;
        if (dev.pwa) st.pwaOpens += 1;
        if (dev.type === 'mobile') st.mobileOpens += 1;
        else if (dev.type === 'desktop') st.desktopOpens += 1;
        if (code && code !== 'LOCAL') st.countries[code] = (st.countries[code] || 0) + 1;
      }
    } else if (l.event === 'room_create') {
      for (const target of [day, 'total']) ensureStat(target).roomsCreated += 1;
    } else if (l.event === 'room_join') {
      for (const target of [day, 'total']) ensureStat(target).roomsJoined += 1;
    }
    if (cid) {
      if (!dayPlayers.has(day)) dayPlayers.set(day, new Set());
      dayPlayers.get(day).add(cid);
    }
    const ip = l.ip || pInfo?.ip;
    if (ip) {
      if (!dayUniqueIps.has(day)) dayUniqueIps.set(day, new Set());
      dayUniqueIps.get(day).add(ip);
    }
  }

  const orderedStatDays = [...statsByDay.keys()].sort((a, b) => {
    if (a === 'total') return -1;
    if (b === 'total') return 1;
    return b.localeCompare(a);
  });

  for (const day of orderedStatDays) {
    const st = statsByDay.get(day);
    st.uniquePlayers = day === 'total' ? sortedPlayers.length : dayPlayers.get(day)?.size || 0;
    st.uniqueIps = day === 'total' ? allUniqueIps.size : dayUniqueIps.get(day)?.size || 0;

    await client.query(
      `INSERT INTO stats (
         day, opens, pwa_opens, unique_players, unique_ips, rooms_created, rooms_joined,
         started, games, finished, abandoned, room_games, bot_games, human_wins,
         play_sec, max_sec, seat_sum, max_seats, mobile_opens, desktop_opens,
         countries, settings, updated_at
       ) VALUES (
         $1::text, $2::integer, $3::integer, $4::integer, $5::integer, $6::integer, $7::integer,
         $8::integer, $9::integer, $10::integer, $11::integer, $12::integer, $13::integer, $14::integer,
         $15::bigint, $16::integer, $17::bigint, $18::integer, $19::integer, $20::integer,
         $21::jsonb, $22::jsonb, NOW()
       );`,
      [
        day,
        st.opens,
        st.pwaOpens,
        st.uniquePlayers,
        st.uniqueIps,
        st.roomsCreated,
        st.roomsJoined,
        st.started,
        st.games,
        st.finished,
        st.abandoned,
        st.roomGames,
        st.botGames,
        st.humanWins,
        st.playSec,
        st.maxSec,
        st.seatSum,
        st.maxSeats,
        st.mobileOpens,
        st.desktopOpens,
        JSON.stringify(st.countries),
        JSON.stringify(st.settings)
      ]
    );
  }
}
