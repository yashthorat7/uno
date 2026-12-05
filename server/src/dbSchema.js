import { LIMITS } from '@uno/shared';

export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'empty',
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
    room TEXT,
    mode TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'playing',
    duration_sec INTEGER NOT NULL DEFAULT 0,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  'CREATE INDEX IF NOT EXISTS idx_games_started_at ON games (started_at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_games_status ON games (status);',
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
    // fall back to utc date
  }
  return target.toISOString().slice(0, 10);
}

export async function migrateLegacySchema(pool, { statsTz = 'Asia/Kolkata' } = {}) {
  const probe = await pool.query(`
    SELECT
      EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name IN ('logs', 'stats')) AS has_schemas,
      EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'last_status') AS has_legacy_rooms,
      (
        to_regclass('public.players') IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'players' AND column_name = 'ip')
      ) AS needs_players_ip;
  `);
  const row = probe?.rows?.[0];
  if (!row || (!row.has_schemas && !row.has_legacy_rooms && !row.needs_players_ip)) return false;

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

    for (const stmt of SCHEMA_STATEMENTS) {
      await client.query(stmt);
    }

    if (row.has_schemas) {
      const legacyCheck = await client.query(`
        SELECT
          to_regclass('logs.matches') IS NOT NULL AS has_matches,
          to_regclass('logs.name_history') IS NOT NULL AS has_names,
          to_regclass('logs.app_events') IS NOT NULL AS has_events,
          to_regclass('stats.daily') IS NOT NULL AS has_daily;
      `);
      const has = legacyCheck.rows[0] || {};

      const playerMap = new Map();
      const ensurePlayer = (id, name = 'Player') => {
        const cleanId = String(id || '').trim().slice(0, 64);
        if (!cleanId) return null;
        if (!playerMap.has(cleanId)) {
          playerMap.set(cleanId, {
            id: cleanId,
            name: name || 'Player',
            ver: 1,
            names: {},
            ip: null,
            device: null,
            os: null,
            browser: null,
            opens: 0,
            games: 0,
            playSec: 0,
            lastDay: null,
            updatedAt: null
          });
        }
        return playerMap.get(cleanId);
      };

      if (has.has_names) {
        const namesRes = await client.query(`
          SELECT client_id, player_name, name_version, ip_address, device_type, os, browser, recorded_at
          FROM logs.name_history
          ORDER BY recorded_at ASC;
        `);
        for (const r of namesRes.rows) {
          const p = ensurePlayer(r.client_id, r.player_name);
          if (!p) continue;
          const ver = Math.max(1, Number(r.name_version) || 1);
          p.names[String(ver)] = r.player_name;
          if (ver >= p.ver) {
            p.ver = ver;
            p.name = r.player_name;
          }
          if (r.ip_address) p.ip = r.ip_address;
          if (r.device_type && r.device_type !== 'unknown') p.device = r.device_type;
          if (r.os && r.os !== 'unknown') p.os = r.os;
          if (r.browser && r.browser !== 'unknown') p.browser = r.browser;
          const ts = r.recorded_at ? new Date(r.recorded_at) : null;
          if (ts && (!p.updatedAt || ts > p.updatedAt)) {
            p.updatedAt = ts;
            p.lastDay = formatDayInTz(ts, statsTz);
          }
        }
      }

      if (has.has_events) {
        const evRes = await client.query(`
          SELECT event_type, client_id, player_name, name_version, ip_address, device_type, os, browser, room_code, match_id, details, occurred_at
          FROM logs.app_events
          ORDER BY occurred_at ASC;
        `);
        for (const r of evRes.rows) {
          const p = ensurePlayer(r.client_id, r.player_name || 'Player');
          if (p) {
            if (r.event_type === 'app_open') p.opens += 1;
            if (r.player_name) {
              const ver = Math.max(1, Number(r.name_version) || 1);
              p.names[String(ver)] = r.player_name;
              if (ver >= p.ver) {
                p.ver = ver;
                p.name = r.player_name;
              }
            }
            if (r.ip_address) p.ip = r.ip_address;
            if (r.device_type && r.device_type !== 'unknown') p.device = r.device_type;
            if (r.os && r.os !== 'unknown') p.os = r.os;
            if (r.browser && r.browser !== 'unknown') p.browser = r.browser;
            const ts = r.occurred_at ? new Date(r.occurred_at) : null;
            if (ts && (!p.updatedAt || ts > p.updatedAt)) {
              p.updatedAt = ts;
              p.lastDay = formatDayInTz(ts, statsTz);
            }
          }
          if (r.event_type !== 'page_open') {
            const d = {
              ...(r.client_id ? { clientId: r.client_id } : {}),
              ...(r.name_version ? { ver: r.name_version } : {}),
              ...(r.room_code ? { room: r.room_code } : {}),
              ...(r.match_id ? { matchId: r.match_id } : {}),
              ...(r.device_type || r.os || r.browser
                ? { device: { type: r.device_type, os: r.os, browser: r.browser } }
                : {}),
              ...(r.details && typeof r.details === 'object' ? r.details : {})
            };
            await client.query(
              `INSERT INTO logs (at, event, player, ip, location, details)
               VALUES ($1::timestamptz, $2::text, $3::text, $4::text, NULL, $5::jsonb);`,
              [r.occurred_at || new Date(), r.event_type, r.player_name, r.ip_address, JSON.stringify(d)]
            );
          }
        }
      }

      const statsByDay = new Map();
      const ensureStats = (day) => {
        if (!statsByDay.has(day)) {
          statsByDay.set(day, {
            opens: 0,
            games: 0,
            playSec: 0,
            data: {
              uniquePlayers: 0,
              uniqueIps: 0,
              roomsCreated: 0,
              roomsJoined: 0,
              devices: {},
              countries: {},
              mp: emptyModeStats(false),
              bots: emptyModeStats(true)
            }
          });
        }
        return statsByDay.get(day);
      };

      if (has.has_daily) {
        const dailyRes = await client.query(`
          SELECT stat_date, app_opens, unique_ips, unique_clients, rooms_created, rooms_joined, device_counts
          FROM stats.daily
          ORDER BY stat_date ASC;
        `);
        const total = ensureStats('total');
        for (const r of dailyRes.rows) {
          const day = formatDayInTz(r.stat_date, statsTz);
          const s = ensureStats(day);
          const opens = Number(r.app_opens) || 0;
          const created = Number(r.rooms_created) || 0;
          const joined = Number(r.rooms_joined) || 0;
          s.opens += opens;
          s.data.uniquePlayers += Number(r.unique_clients) || 0;
          s.data.uniqueIps += Number(r.unique_ips) || 0;
          s.data.roomsCreated += created;
          s.data.roomsJoined += joined;
          total.opens += opens;
          total.data.roomsCreated += created;
          total.data.roomsJoined += joined;
          const devs = r.device_counts || {};
          for (const [k, v] of Object.entries(devs)) {
            const n = Number(v) || 0;
            if (!n) continue;
            s.data.devices[k] = (s.data.devices[k] || 0) + n;
            total.data.devices[k] = (total.data.devices[k] || 0) + n;
          }
        }
      }

      if (has.has_matches) {
        const mRes = await client.query(`
          SELECT match_id, room_code, mode, status, started_at, ended_at, duration_seconds,
                 human_count, total_players, max_players_reached, participants, meta
          FROM logs.matches
          ORDER BY started_at ASC;
        `);
        for (const m of mRes.rows) {
          const dur = Math.max(0, Number(m.duration_seconds) || 0);
          const rawPlayers = Array.isArray(m.participants) ? m.participants : [];
          const compactPlayers = rawPlayers
            .filter((x) => x?.clientId)
            .map((x) => ({
              id: x.clientId,
              name: x.playerName || 'Player',
              v: Math.max(1, Number(x.nameVersion) || 1),
              ...(x.ipAddress ? { ip: x.ipAddress } : {})
            }));
          const mode = m.mode === 'bots' ? 'bots' : 'multiplayer';
          const status =
            m.status === 'finished' ? 'finished' : m.status === 'abandoned' ? 'abandoned' : 'playing';
          const seats = Number(m.total_players) || compactPlayers.length || 2;
          const maxSeats = Math.max(seats, Number(m.max_players_reached) || seats);
          const humans = Number(m.human_count) || compactPlayers.length || 1;
          const end = m.meta?.endReason || (status === 'finished' ? 'podium' : undefined);

          const gData = {
            seats,
            humans,
            maxSeats,
            players: compactPlayers,
            ...(status !== 'playing' ? { durationMin: roundTo(dur / 60, 2) } : {}),
            ...(m.meta?.humanWon !== undefined ? { humanWon: Boolean(m.meta.humanWon) } : {}),
            ...(end ? { end } : {})
          };

          await client.query(
            `INSERT INTO games (id, room, mode, status, duration_sec, data, started_at)
             VALUES ($1::uuid, $2::text, $3::text, $4::text, $5::integer, $6::jsonb, $7::timestamptz)
             ON CONFLICT (id) DO NOTHING;`,
            [
              m.match_id,
              m.room_code || (mode === 'bots' ? 'BOTS' : null),
              mode,
              status,
              dur,
              JSON.stringify(gData),
              m.started_at || new Date()
            ]
          );

          const startDay = formatDayInTz(m.started_at || new Date(), statsTz);
          for (const targetDay of [startDay, 'total']) {
            const st = ensureStats(targetDay);
            const bucket = mode === 'bots' ? st.data.bots : st.data.mp;
            bucket.started += 1;
          }

          if (status !== 'playing') {
            const endDay = formatDayInTz(m.ended_at || m.started_at || new Date(), statsTz);
            const count = mode === 'bots' ? seats : maxSeats;
            for (const targetDay of [endDay, 'total']) {
              const st = ensureStats(targetDay);
              st.games += 1;
              st.playSec += dur;
              const bucket = mode === 'bots' ? st.data.bots : st.data.mp;
              if (status === 'finished') bucket.finished += 1;
              else bucket.abandoned += 1;
              bucket.sec += dur;
              bucket.min = roundTo(bucket.sec / 60, 2);
              bucket.maxSec = Math.max(bucket.maxSec, dur);
              const ended = bucket.finished + bucket.abandoned;
              bucket.avgSec = ended > 0 ? roundTo(bucket.sec / ended, 2) : 0;
              if (mode === 'bots') {
                bucket.seatSum += count;
                bucket.avgSeats = ended > 0 ? roundTo(bucket.seatSum / ended, 2) : 0;
                bucket.maxSeats = Math.max(bucket.maxSeats, count);
              } else {
                bucket.playerSum += count;
                bucket.avgPlayers = ended > 0 ? roundTo(bucket.playerSum / ended, 2) : 0;
                bucket.maxPlayers = Math.max(bucket.maxPlayers, count);
              }
            }

            for (const cp of compactPlayers) {
              const p = ensurePlayer(cp.id, cp.name);
              if (!p) continue;
              p.games += 1;
              p.playSec += dur;
            }
          }
        }
      }

      const uniqueIpsEver = new Set();
      for (const p of playerMap.values()) {
        if (p.ip) uniqueIpsEver.add(p.ip);
        const pData = {
          ver: p.ver,
          names: Object.keys(p.names).length > 0 ? p.names : { [String(p.ver)]: p.name },
          ...(p.device || p.os || p.browser
            ? {
                device: {
                  ...(p.device ? { type: p.device } : {}),
                  ...(p.os ? { os: p.os } : {}),
                  ...(p.browser ? { browser: p.browser } : {})
                }
              }
            : {}),
          opens: p.opens,
          games: p.games,
          playSec: p.playSec,
          playMin: roundTo(p.playSec / 60, 2)
        };
        await client.query(
          `INSERT INTO players (id, name, ip, data, last_day, updated_at)
           VALUES ($1::text, $2::text, $3::text, $4::jsonb, $5::text, $6::timestamptz)
           ON CONFLICT (id) DO NOTHING;`,
          [p.id, p.name, p.ip, JSON.stringify(pData), p.lastDay, p.updatedAt || new Date()]
        );
      }

      if (statsByDay.has('total')) {
        const total = statsByDay.get('total');
        total.data.uniquePlayers = playerMap.size;
        total.data.uniqueIps = uniqueIpsEver.size;
      }

      for (const [day, s] of statsByDay) {
        await client.query(
          `INSERT INTO stats (day, opens, games, play_sec, data, updated_at)
           VALUES ($1::text, $2::integer, $3::integer, $4::bigint, $5::jsonb, NOW())
           ON CONFLICT (day) DO UPDATE SET
             opens = EXCLUDED.opens,
             games = EXCLUDED.games,
             play_sec = EXCLUDED.play_sec,
             data = EXCLUDED.data,
             updated_at = NOW();`,
          [day, s.opens, s.games, s.playSec, JSON.stringify(s.data)]
        );
      }

      await client.query('DROP SCHEMA IF EXISTS logs CASCADE;');
      await client.query('DROP SCHEMA IF EXISTS stats CASCADE;');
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
