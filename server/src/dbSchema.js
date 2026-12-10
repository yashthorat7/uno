import { migrateV3ToV4 } from './dbMigrations.js';

export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS rooms (
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    code TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'empty' CHECK (status IN ('empty', 'lobby', 'playing')),
    host TEXT,
    players TEXT,
    games INTEGER NOT NULL DEFAULT 0,
    room_size INTEGER,
    game_mode TEXT,
    mistake_mode TEXT,
    starting_cards INTEGER,
    turn_timeout INTEGER,
    voice_call BOOLEAN,
    seating_mode TEXT,
    uno_rule BOOLEAN,
    allow_twins BOOLEAN,
    stack_plus2 BOOLEAN,
    stack_plus4 BOOLEAN,
    stack_plus4_on_plus2 BOOLEAN,
    skip_after_draw BOOLEAN,
    play_drawn_card BOOLEAN,
    draw_until_playable BOOLEAN,
    reverse_as_skip_2p BOOLEAN,
    restrict_wild4 BOOLEAN,
    show_turn_ring BOOLEAN,
    host_id TEXT,
    player_ids TEXT
  );`,
  'CREATE INDEX IF NOT EXISTS idx_rooms_expires_at ON rooms (expires_at);',
  'CREATE INDEX IF NOT EXISTS idx_rooms_updated_at ON rooms (updated_at DESC);',
  `CREATE TABLE IF NOT EXISTS players (
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_day TEXT,
    name TEXT NOT NULL,
    name_ver INTEGER NOT NULL DEFAULT 1,
    opens INTEGER NOT NULL DEFAULT 0,
    games INTEGER NOT NULL DEFAULT 0,
    finished INTEGER NOT NULL DEFAULT 0,
    abandoned INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    play_sec INTEGER NOT NULL DEFAULT 0,
    play_min NUMERIC(8, 2) GENERATED ALWAYS AS (ROUND(play_sec / 60.0, 2)) STORED,
    ip TEXT,
    location TEXT,
    country TEXT,
    tz TEXT,
    device_type TEXT,
    os TEXT,
    browser TEXT,
    screen TEXT,
    pwa BOOLEAN NOT NULL DEFAULT FALSE,
    names JSONB NOT NULL DEFAULT '{}'::jsonb,
    ips JSONB NOT NULL DEFAULT '[]'::jsonb,
    day_ips JSONB NOT NULL DEFAULT '[]'::jsonb,
    meta JSONB,
    id TEXT PRIMARY KEY
  );`,
  'CREATE INDEX IF NOT EXISTS idx_players_updated_at ON players (updated_at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_players_last_day ON players (last_day);',
  'CREATE INDEX IF NOT EXISTS idx_players_ip ON players (ip);',
  `CREATE TABLE IF NOT EXISTS games (
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    room TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'finished', 'abandoned')),
    end_reason TEXT,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    duration_min NUMERIC(8, 2) GENERATED ALWAYS AS (ROUND(duration_sec / 60.0, 2)) STORED,
    host TEXT,
    other_players TEXT,
    seats INTEGER NOT NULL DEFAULT 2,
    humans INTEGER NOT NULL DEFAULT 1,
    winner TEXT,
    human_won BOOLEAN,
    winner_rank INTEGER,
    podium JSONB,
    game_mode TEXT,
    mistake_mode TEXT,
    starting_cards INTEGER,
    turn_timeout INTEGER,
    voice_call BOOLEAN,
    seating_mode TEXT,
    uno_rule BOOLEAN,
    allow_twins BOOLEAN,
    stack_plus2 BOOLEAN,
    stack_plus4 BOOLEAN,
    stack_plus4_on_plus2 BOOLEAN,
    skip_after_draw BOOLEAN,
    play_drawn_card BOOLEAN,
    draw_until_playable BOOLEAN,
    reverse_as_skip_2p BOOLEAN,
    restrict_wild4 BOOLEAN,
    show_turn_ring BOOLEAN,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    host_id TEXT,
    other_player_ids TEXT,
    id UUID PRIMARY KEY
  );`,
  'CREATE INDEX IF NOT EXISTS idx_games_started_at ON games (started_at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_games_room_started ON games (room, started_at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_games_status_last_seen ON games (status, last_seen_at);',
  `CREATE TABLE IF NOT EXISTS game_players (
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ,
    room TEXT NOT NULL,
    player_name TEXT NOT NULL,
    is_host BOOLEAN NOT NULL DEFAULT FALSE,
    outcome TEXT NOT NULL DEFAULT 'playing' CHECK (outcome IN ('playing', 'won', 'lost', 'left', 'kicked', 'abandoned')),
    won BOOLEAN NOT NULL DEFAULT FALSE,
    rank INTEGER,
    play_sec INTEGER NOT NULL DEFAULT 0,
    play_min NUMERIC(8, 2) GENERATED ALWAYS AS (ROUND(play_sec / 60.0, 2)) STORED,
    game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    PRIMARY KEY (game_id, player_id)
  );`,
  'CREATE INDEX IF NOT EXISTS idx_game_players_joined_at ON game_players (joined_at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_game_players_player ON game_players (player_id, joined_at DESC);',
  `CREATE TABLE IF NOT EXISTS logs (
    at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    event TEXT NOT NULL,
    page TEXT,
    room TEXT,
    player TEXT,
    ip TEXT,
    location TEXT,
    device TEXT,
    status TEXT,
    duration_sec INTEGER,
    details JSONB,
    match_id UUID,
    player_id TEXT,
    id BIGSERIAL PRIMARY KEY
  );`,
  'CREATE INDEX IF NOT EXISTS idx_logs_at ON logs (at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_logs_event_at ON logs (event, at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_logs_page_at ON logs (page, at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_logs_ip ON logs (ip);',
  `CREATE TABLE IF NOT EXISTS stats (
    day TEXT PRIMARY KEY,
    opens INTEGER NOT NULL DEFAULT 0,
    pwa_opens INTEGER NOT NULL DEFAULT 0,
    unique_players INTEGER NOT NULL DEFAULT 0,
    unique_ips INTEGER NOT NULL DEFAULT 0,
    rooms_created INTEGER NOT NULL DEFAULT 0,
    rooms_joined INTEGER NOT NULL DEFAULT 0,
    started INTEGER NOT NULL DEFAULT 0,
    games INTEGER NOT NULL DEFAULT 0,
    finished INTEGER NOT NULL DEFAULT 0,
    abandoned INTEGER NOT NULL DEFAULT 0,
    room_games INTEGER NOT NULL DEFAULT 0,
    bot_games INTEGER NOT NULL DEFAULT 0,
    human_wins INTEGER NOT NULL DEFAULT 0,
    play_sec BIGINT NOT NULL DEFAULT 0,
    play_min NUMERIC(10, 2) GENERATED ALWAYS AS (ROUND(play_sec / 60.0, 2)) STORED,
    avg_sec NUMERIC(8, 2) GENERATED ALWAYS AS (CASE WHEN games > 0 THEN ROUND(play_sec::numeric / games, 2) ELSE 0 END) STORED,
    max_sec INTEGER NOT NULL DEFAULT 0,
    seat_sum BIGINT NOT NULL DEFAULT 0,
    avg_seats NUMERIC(6, 2) GENERATED ALWAYS AS (CASE WHEN games > 0 THEN ROUND(seat_sum::numeric / games, 2) ELSE 0 END) STORED,
    max_seats INTEGER NOT NULL DEFAULT 0,
    mobile_opens INTEGER NOT NULL DEFAULT 0,
    desktop_opens INTEGER NOT NULL DEFAULT 0,
    countries JSONB NOT NULL DEFAULT '{}'::jsonb,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  'CREATE INDEX IF NOT EXISTS idx_stats_day ON stats (day DESC);'
];

const PROBE_SQL = `
  SELECT
    EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name IN ('logs', 'stats')) AS has_schemas,
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'games' AND column_name = 'mode') AS has_legacy_games,
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'players' AND column_name = 'data') AS has_legacy_players,
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'settings') AS has_legacy_rooms,
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'stats' AND column_name = 'data') AS has_legacy_stats,
    (
      to_regclass('public.logs') IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'logs' AND column_name = 'page')
    ) AS needs_v4_logs,
    (
      to_regclass('public.games') IS NOT NULL
      AND to_regclass('public.game_players') IS NULL
    ) AS needs_game_players;
`;

function needsMigration(row) {
  return Boolean(
    row &&
      (row.has_schemas ||
        row.has_legacy_games ||
        row.has_legacy_players ||
        row.has_legacy_rooms ||
        row.has_legacy_stats ||
        row.needs_v4_logs ||
        row.needs_game_players)
  );
}

export async function migrateLegacySchema(pool, { statsTz = 'Asia/Kolkata' } = {}) {
  const probe = await pool.query(PROBE_SQL);
  if (!needsMigration(probe?.rows?.[0])) {
    return false;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(8842101);');
    const recheck = await client.query(PROBE_SQL);
    if (!needsMigration(recheck?.rows?.[0])) {
      await client.query('COMMIT');
      return false;
    }
    await migrateV3ToV4(client, { SCHEMA_STATEMENTS, statsTz });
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
