import { LIMITS } from '@uno/shared';

export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'empty' CHECK (status IN ('empty', 'lobby', 'playing')),
    games INTEGER NOT NULL DEFAULT 0,
    settings JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_rooms_expires_at ON rooms (expires_at);',
  'CREATE INDEX IF NOT EXISTS idx_rooms_updated_at ON rooms (updated_at DESC);',
  `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    ip TEXT,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_day TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  'CREATE INDEX IF NOT EXISTS idx_players_last_day ON players (last_day);',
  'CREATE INDEX IF NOT EXISTS idx_players_ip ON players (ip);',
  `CREATE TABLE IF NOT EXISTS games (
    id UUID PRIMARY KEY,
    mode TEXT NOT NULL CHECK (mode IN ('bots', 'multiplayer')),
    room TEXT,
    host TEXT,
    status TEXT NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'finished', 'abandoned')),
    end_reason TEXT,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ
  );`,
  'CREATE INDEX IF NOT EXISTS idx_games_started_at ON games (started_at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_games_status_last_seen ON games (status, last_seen_at);',
  `CREATE TABLE IF NOT EXISTS logs (
    id BIGSERIAL PRIMARY KEY,
    at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    event TEXT NOT NULL,
    player TEXT,
    ip TEXT,
    location TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb
  );`,
  'CREATE INDEX IF NOT EXISTS idx_logs_at ON logs (at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_logs_event_at ON logs (event, at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_logs_ip ON logs (ip);',
  `CREATE TABLE IF NOT EXISTS stats (
    day TEXT PRIMARY KEY,
    opens INTEGER NOT NULL DEFAULT 0,
    started INTEGER NOT NULL DEFAULT 0,
    games INTEGER NOT NULL DEFAULT 0,
    play_sec BIGINT NOT NULL DEFAULT 0,
    play_min NUMERIC(10, 2) GENERATED ALWAYS AS (ROUND(play_sec / 60.0, 2)) STORED,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`
];

function roundTo(val, digits) {
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

function emptyModeStats(isBots) {
  return isBots
    ? {
        started: 0,
        finished: 0,
        abandoned: 0,
        humanWins: 0,
        sec: 0,
        min: 0,
        maxSec: 0,
        avgSec: 0,
        seatSum: 0,
        avgSeats: 0,
        maxSeats: 0
      }
    : {
        started: 0,
        finished: 0,
        abandoned: 0,
        sec: 0,
        min: 0,
        maxSec: 0,
        avgSec: 0,
        playerSum: 0,
        avgPlayers: 0,
        maxPlayers: 0
      };
}

function createEmptyStatBucket() {
  return {
    opens: 0,
    started: 0,
    games: 0,
    playSec: 0,
    data: {
      uniquePlayers: 0,
      uniqueIps: 0,
      pwaOpens: 0,
      roomsCreated: 0,
      roomsJoined: 0,
      devices: {},
      countries: {},
      settings: {},
      mp: emptyModeStats(false),
      bots: emptyModeStats(true)
    }
  };
}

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

function compactPlayersArray(rawPlayers) {
  if (!Array.isArray(rawPlayers)) return [];
  return rawPlayers
    .filter((x) => x?.id || x?.clientId)
    .map((x) => ({
      id: x.id || x.clientId,
      name: x.name || x.playerName || 'Player',
      v: Math.max(1, Number(x.v ?? x.nameVersion) || 1)
    }));
}

function stripGameData(raw = {}, seats = 2) {
  const out = {};
  const players = compactPlayersArray(raw.players);
  if (raw.seats !== undefined) out.seats = Number(raw.seats) || seats;
  if (raw.humans !== undefined) out.humans = Number(raw.humans) || 1;
  if (raw.maxSeats !== undefined && Number(raw.maxSeats) !== out.seats) {
    out.maxSeats = Number(raw.maxSeats);
  }
  if (players.length > 0) out.players = players;
  if (raw.humanWon !== undefined) out.humanWon = Boolean(raw.humanWon);
  if (raw.rank !== undefined && raw.rank !== null) out.rank = Number(raw.rank);
  if (Array.isArray(raw.winners) && raw.winners.length > 0) out.winners = raw.winners;
  return out;
}

function cleanLogDetails(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const next = { ...raw };
  delete next.loc;
  delete next.durationMin;
  if (next.room === 'BOTS') delete next.room;
  return next;
}

async function migrateV2ToV3(client, statsTz) {
  const gamesCheck = await client.query(
    "SELECT to_regclass('public.games') IS NOT NULL AS has_games;"
  );
  if (gamesCheck.rows[0]?.has_games) {
    const hasHostCol = await client.query(`
      SELECT EXISTS(
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'games' AND column_name = 'host'
      ) AS ok;
    `);
    if (!hasHostCol.rows[0]?.ok) {
      await client.query(`
        CREATE TABLE games_v3 (
          id UUID PRIMARY KEY,
          mode TEXT NOT NULL CHECK (mode IN ('bots', 'multiplayer')),
          room TEXT,
          host TEXT,
          status TEXT NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'finished', 'abandoned')),
          end_reason TEXT,
          duration_sec INTEGER NOT NULL DEFAULT 0,
          settings JSONB NOT NULL DEFAULT '{}'::jsonb,
          data JSONB NOT NULL DEFAULT '{}'::jsonb,
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          ended_at TIMESTAMPTZ
        );
      `);

      const existingGames = await client.query('SELECT * FROM games ORDER BY started_at ASC;');
      for (const g of existingGames.rows) {
        const mode = g.mode === 'bots' ? 'bots' : 'multiplayer';
        const room = mode === 'bots' ? null : g.room || null;
        const rawData = g.data && typeof g.data === 'object' ? g.data : {};
        const players = compactPlayersArray(rawData.players);
        const host = rawData.host || players[0]?.name || null;
        const settings =
          rawData.settings && typeof rawData.settings === 'object' ? rawData.settings : {};

        const isStuckPlaying = g.status === 'playing';
        const status = isStuckPlaying
          ? 'abandoned'
          : g.status === 'finished'
            ? 'finished'
            : 'abandoned';
        const endReason = isStuckPlaying
          ? 'idle_timeout'
          : rawData.end || (status === 'finished' ? 'podium' : 'left');
        const durationSec = isStuckPlaying ? 0 : Math.max(0, Number(g.duration_sec) || 0);
        const startedAt = g.started_at ? new Date(g.started_at) : new Date();
        const endedAt = new Date(startedAt.getTime() + durationSec * 1000);
        const cleanData = stripGameData(rawData, Number(rawData.seats) || 2);
        if (isStuckPlaying && mode === 'bots' && cleanData.humanWon === undefined) {
          cleanData.humanWon = false;
        }

        await client.query(
          `INSERT INTO games_v3 (
             id, mode, room, host, status, end_reason, duration_sec,
             settings, data, started_at, last_seen_at, ended_at
           )
           VALUES (
             $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text, $7::integer,
             $8::jsonb, $9::jsonb, $10::timestamptz, $11::timestamptz, $12::timestamptz
           )
           ON CONFLICT (id) DO NOTHING;`,
          [
            g.id,
            mode,
            room,
            host,
            status,
            endReason,
            durationSec,
            JSON.stringify(settings),
            JSON.stringify(cleanData),
            startedAt.toISOString(),
            endedAt.toISOString(),
            endedAt.toISOString()
          ]
        );
      }

      await client.query('DROP TABLE games CASCADE;');
      await client.query('ALTER TABLE games_v3 RENAME TO games;');
    }
  }

  for (const stmt of SCHEMA_STATEMENTS) {
    await client.query(stmt);
  }
  await client.query('ALTER TABLE stats ADD COLUMN IF NOT EXISTS started INTEGER NOT NULL DEFAULT 0;');

  const logsRes = await client.query('SELECT id, at, event, player, ip, location, details FROM logs ORDER BY at ASC;');
  const ipsByPlayer = new Map();
  const dayIpsByPlayer = new Map();
  for (const log of logsRes.rows) {
    const cleaned = cleanLogDetails(log.details);
    await client.query('UPDATE logs SET details = $2::jsonb WHERE id = $1::bigint;', [
      log.id,
      JSON.stringify(cleaned)
    ]);
    const cid = cleaned.clientId;
    if (cid && log.ip) {
      if (!ipsByPlayer.has(cid)) ipsByPlayer.set(cid, new Set());
      ipsByPlayer.get(cid).add(log.ip);
      const day = formatDayInTz(log.at, statsTz);
      const key = `${cid}|${day}`;
      if (!dayIpsByPlayer.has(key)) dayIpsByPlayer.set(key, new Set());
      dayIpsByPlayer.get(key).add(log.ip);
    }
  }

  const gamesRes = await client.query('SELECT * FROM games ORDER BY started_at ASC;');
  const playerAgg = new Map();
  const statsByDay = new Map();
  const ensureStat = (day) => {
    if (!statsByDay.has(day)) statsByDay.set(day, createEmptyStatBucket());
    return statsByDay.get(day);
  };

  for (const g of gamesRes.rows) {
    const gData = g.data && typeof g.data === 'object' ? g.data : {};
    const dur = Math.max(0, Number(g.duration_sec) || 0);
    const day = formatDayInTz(g.started_at, statsTz);
    const isBots = g.mode === 'bots';
    const count = isBots
      ? Number(gData.seats) || 2
      : Number(gData.maxSeats || gData.seats) || 2;

    for (const targetDay of [day, 'total']) {
      const st = ensureStat(targetDay);
      st.started += 1;
      const bucket = isBots ? st.data.bots : st.data.mp;
      bucket.started += 1;
      if (g.status !== 'playing') {
        st.games += 1;
        st.playSec += dur;
        if (g.status === 'finished') {
          bucket.finished += 1;
          if (isBots && gData.humanWon) bucket.humanWins += 1;
        } else {
          bucket.abandoned += 1;
        }
        bucket.sec += dur;
        bucket.min = roundTo(bucket.sec / 60, 2);
        bucket.maxSec = Math.max(bucket.maxSec, dur);
        const ended = bucket.finished + bucket.abandoned;
        bucket.avgSec = ended > 0 ? roundTo(bucket.sec / ended, 2) : 0;
        if (isBots) {
          bucket.seatSum += count;
          bucket.avgSeats = ended > 0 ? roundTo(bucket.seatSum / ended, 2) : 0;
          bucket.maxSeats = Math.max(bucket.maxSeats, count);
        } else {
          bucket.playerSum += count;
          bucket.avgPlayers = ended > 0 ? roundTo(bucket.playerSum / ended, 2) : 0;
          bucket.maxPlayers = Math.max(bucket.maxPlayers, count);
        }
      }
    }

    if (g.status !== 'playing') {
      const players = Array.isArray(gData.players) ? gData.players : [];
      for (const p of players) {
        if (!p?.id) continue;
        if (!playerAgg.has(p.id)) {
          playerAgg.set(p.id, { games: 0, finished: 0, abandoned: 0, wins: 0, playSec: 0 });
        }
        const pa = playerAgg.get(p.id);
        pa.games += 1;
        if (g.status === 'finished') pa.finished += 1;
        else pa.abandoned += 1;
        if (isBots && gData.humanWon) pa.wins += 1;
        pa.playSec += dur;
      }
    }
  }

  const playersRes = await client.query('SELECT id, ip, data, last_day FROM players;');
  const dayPlayers = new Map();
  const dayUniqueIps = new Map();
  const allUniqueIps = new Set();

  for (const p of playersRes.rows) {
    const prevData = p.data && typeof p.data === 'object' ? p.data : {};
    const agg = playerAgg.get(p.id) || { games: 0, finished: 0, abandoned: 0, wins: 0, playSec: 0 };
    const ipSet = new Set(ipsByPlayer.get(p.id) || []);
    if (p.ip) ipSet.add(p.ip);
    for (const ip of ipSet) allUniqueIps.add(ip);

    const dayKey = p.last_day ? `${p.id}|${p.last_day}` : null;
    const dayIps = dayKey ? [...(dayIpsByPlayer.get(dayKey) || [])] : [];
    if (p.last_day) {
      if (!dayPlayers.has(p.last_day)) dayPlayers.set(p.last_day, new Set());
      dayPlayers.get(p.last_day).add(p.id);
      if (!dayUniqueIps.has(p.last_day)) dayUniqueIps.set(p.last_day, new Set());
      for (const ip of dayIps) dayUniqueIps.get(p.last_day).add(ip);
    }

    const nextData = {
      ...prevData,
      ...(ipSet.size > 0 ? { ips: [...ipSet] } : {}),
      ...(dayIps.length > 0 ? { dayIps } : {}),
      games: agg.games,
      finished: agg.finished,
      abandoned: agg.abandoned,
      wins: agg.wins,
      playSec: agg.playSec,
      playMin: roundTo(agg.playSec / 60, 2)
    };
    await client.query('UPDATE players SET data = $2::jsonb WHERE id = $1::text;', [
      p.id,
      JSON.stringify(nextData)
    ]);
  }

  for (const log of logsRes.rows) {
    const day = formatDayInTz(log.at, statsTz);
    const d = log.details && typeof log.details === 'object' ? log.details : {};
    if (log.event === 'app_open') {
      for (const targetDay of [day, 'total']) {
        const st = ensureStat(targetDay);
        st.opens += 1;
        if (d.device?.pwa) st.data.pwaOpens += 1;
        if (d.device?.type && d.device.type !== 'unknown') {
          st.data.devices[d.device.type] = (st.data.devices[d.device.type] || 0) + 1;
        }
      }
      const pRow = d.clientId ? playersRes.rows.find((x) => x.id === d.clientId) : null;
      const code = pRow?.data?.loc?.code;
      if (code && code !== 'LOCAL') {
        for (const targetDay of [day, 'total']) {
          const st = ensureStat(targetDay);
          st.data.countries[code] = (st.data.countries[code] || 0) + 1;
        }
      }
    } else if (log.event === 'room_create') {
      for (const targetDay of [day, 'total']) ensureStat(targetDay).data.roomsCreated += 1;
    } else if (log.event === 'room_join') {
      for (const targetDay of [day, 'total']) ensureStat(targetDay).data.roomsJoined += 1;
    }
    if (d.clientId) {
      if (!dayPlayers.has(day)) dayPlayers.set(day, new Set());
      dayPlayers.get(day).add(d.clientId);
    }
    if (log.ip) {
      if (!dayUniqueIps.has(day)) dayUniqueIps.set(day, new Set());
      dayUniqueIps.get(day).add(log.ip);
    }
  }

  for (const [day, st] of statsByDay) {
    if (day === 'total') {
      st.data.uniquePlayers = playersRes.rows.length;
      st.data.uniqueIps = allUniqueIps.size;
    } else {
      st.data.uniquePlayers = dayPlayers.get(day)?.size || 0;
      st.data.uniqueIps = dayUniqueIps.get(day)?.size || 0;
    }
    await client.query(
      `INSERT INTO stats (day, opens, started, games, play_sec, data, updated_at)
       VALUES ($1::text, $2::integer, $3::integer, $4::integer, $5::bigint, $6::jsonb, NOW())
       ON CONFLICT (day) DO UPDATE SET
         opens = EXCLUDED.opens,
         started = EXCLUDED.started,
         games = EXCLUDED.games,
         play_sec = EXCLUDED.play_sec,
         data = EXCLUDED.data,
         updated_at = NOW();`,
      [day, st.opens, st.started, st.games, st.playSec, JSON.stringify(st.data)]
    );
  }
}

export async function migrateLegacySchema(pool, { statsTz = 'Asia/Kolkata' } = {}) {
  const probe = await pool.query(`
    SELECT
      EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name IN ('logs', 'stats')) AS has_schemas,
      EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'last_status') AS has_legacy_rooms,
      (
        to_regclass('public.players') IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'players' AND column_name = 'ip')
      ) AS needs_players_ip,
      (
        to_regclass('public.games') IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'games' AND column_name = 'host')
      ) AS needs_v3_games,
      (
        to_regclass('public.stats') IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'stats' AND column_name = 'started')
      ) AS needs_v3_stats;
  `);
  const row = probe?.rows?.[0];
  if (
    !row ||
    (!row.has_schemas &&
      !row.has_legacy_rooms &&
      !row.needs_players_ip &&
      !row.needs_v3_games &&
      !row.needs_v3_stats)
  ) {
    return false;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (row.needs_players_ip) {
      await client.query('ALTER TABLE players ADD COLUMN IF NOT EXISTS ip TEXT;');
      await client.query(
        "UPDATE players SET ip = data->>'ip' WHERE ip IS NULL AND data ? 'ip';"
      );
    }

    if (row.has_legacy_rooms) {
      await client.query(`
        CREATE TABLE rooms_v2 (
          code TEXT PRIMARY KEY,
          status TEXT NOT NULL DEFAULT 'empty',
          games INTEGER NOT NULL DEFAULT 0,
          settings JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL
        );
      `);
      await client.query(
        `
        INSERT INTO rooms_v2 (code, status, games, settings, updated_at, expires_at)
        SELECT
          code,
          COALESCE(last_status, 'empty'),
          COALESCE(games_played, 0),
          settings,
          COALESCE(last_active_at, created_at, NOW()),
          COALESCE(expires_at, NOW() + ($1::bigint * INTERVAL '1 millisecond'))
        FROM public.rooms
        ON CONFLICT (code) DO NOTHING;
      `,
        [LIMITS.ROOM_TTL_MS]
      );
      await client.query('DROP TABLE public.rooms CASCADE;');
      await client.query('ALTER TABLE rooms_v2 RENAME TO rooms;');
    }

    if (row.has_schemas) {
      for (const stmt of SCHEMA_STATEMENTS) {
        await client.query(stmt);
      }
      await client.query('DROP SCHEMA IF EXISTS logs CASCADE;');
      await client.query('DROP SCHEMA IF EXISTS stats CASCADE;');
    }

    if (row.needs_v3_games || row.needs_v3_stats) {
      await migrateV2ToV3(client, statsTz);
    } else {
      for (const stmt of SCHEMA_STATEMENTS) {
        await client.query(stmt);
      }
    }

    await client.query('COMMIT');
    return true;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  } finally {
    client.release();
  }
}
