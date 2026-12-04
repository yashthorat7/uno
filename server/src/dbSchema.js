export const SCHEMA_STATEMENTS = [
  'CREATE SCHEMA IF NOT EXISTS logs;',
  'CREATE SCHEMA IF NOT EXISTS stats;',
  `CREATE TABLE IF NOT EXISTS public.rooms (
    code TEXT PRIMARY KEY,
    settings JSONB NOT NULL,
    games_played INTEGER NOT NULL DEFAULT 0,
    last_status TEXT NOT NULL DEFAULT 'empty',
    created_by_client_id TEXT,
    created_by_name TEXT,
    created_by_name_version INTEGER NOT NULL DEFAULT 1,
    created_by_ip TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_rooms_expires_at ON public.rooms (expires_at);',
  'CREATE INDEX IF NOT EXISTS idx_rooms_last_active_at ON public.rooms (last_active_at DESC);',
  `CREATE TABLE IF NOT EXISTS logs.name_history (
    id BIGSERIAL PRIMARY KEY,
    client_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    name_version INTEGER NOT NULL,
    ip_address TEXT,
    device_type TEXT,
    os TEXT,
    browser TEXT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (client_id, name_version)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_name_history_client_recorded
    ON logs.name_history (client_id, recorded_at DESC);`,
  `CREATE TABLE IF NOT EXISTS logs.app_events (
    id BIGSERIAL PRIMARY KEY,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    log_date DATE NOT NULL,
    event_type TEXT NOT NULL,
    client_id TEXT,
    player_name TEXT,
    name_version INTEGER,
    ip_address TEXT,
    device_type TEXT,
    os TEXT,
    browser TEXT,
    page TEXT,
    room_code TEXT,
    match_id UUID,
    details JSONB NOT NULL DEFAULT '{}'::jsonb
  );`,
  'CREATE INDEX IF NOT EXISTS idx_app_events_date_type ON logs.app_events (log_date, event_type);',
  `CREATE INDEX IF NOT EXISTS idx_app_events_client_occurred
    ON logs.app_events (client_id, occurred_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_app_events_room_occurred
    ON logs.app_events (room_code, occurred_at DESC);`,
  'CREATE INDEX IF NOT EXISTS idx_app_events_ip ON logs.app_events (ip_address);',
  `CREATE TABLE IF NOT EXISTS logs.matches (
    match_id UUID PRIMARY KEY,
    room_code TEXT,
    mode TEXT NOT NULL,
    creator_client_id TEXT,
    creator_name TEXT,
    creator_name_version INTEGER,
    creator_ip TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    duration_seconds INTEGER,
    human_count INTEGER NOT NULL,
    total_players INTEGER NOT NULL,
    max_players_reached INTEGER NOT NULL,
    participants JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'playing',
    meta JSONB NOT NULL DEFAULT '{}'::jsonb
  );`,
  'CREATE INDEX IF NOT EXISTS idx_matches_started_at ON logs.matches (started_at DESC);',
  'CREATE INDEX IF NOT EXISTS idx_matches_room_code ON logs.matches (room_code);',
  'CREATE INDEX IF NOT EXISTS idx_matches_mode_status ON logs.matches (mode, status);',
  `CREATE TABLE IF NOT EXISTS stats.daily_visitors (
    stat_date DATE NOT NULL,
    kind TEXT NOT NULL,
    visitor_key TEXT NOT NULL,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (stat_date, kind, visitor_key)
  );`,
  `CREATE TABLE IF NOT EXISTS stats.daily (
    stat_date DATE PRIMARY KEY,
    app_opens INTEGER NOT NULL DEFAULT 0,
    unique_ips INTEGER NOT NULL DEFAULT 0,
    unique_clients INTEGER NOT NULL DEFAULT 0,
    rooms_created INTEGER NOT NULL DEFAULT 0,
    rooms_joined INTEGER NOT NULL DEFAULT 0,
    mp_games_started INTEGER NOT NULL DEFAULT 0,
    mp_games_finished INTEGER NOT NULL DEFAULT 0,
    mp_games_abandoned INTEGER NOT NULL DEFAULT 0,
    mp_total_duration_sec BIGINT NOT NULL DEFAULT 0,
    mp_max_duration_sec INTEGER NOT NULL DEFAULT 0,
    mp_player_sum INTEGER NOT NULL DEFAULT 0,
    mp_max_players INTEGER NOT NULL DEFAULT 0,
    bot_games_started INTEGER NOT NULL DEFAULT 0,
    bot_games_finished INTEGER NOT NULL DEFAULT 0,
    bot_games_abandoned INTEGER NOT NULL DEFAULT 0,
    bot_total_duration_sec BIGINT NOT NULL DEFAULT 0,
    bot_max_duration_sec INTEGER NOT NULL DEFAULT 0,
    bot_seat_sum INTEGER NOT NULL DEFAULT 0,
    bot_max_seats INTEGER NOT NULL DEFAULT 0,
    page_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    device_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE OR REPLACE VIEW stats.all_time AS
  SELECT
    COUNT(*)::INTEGER AS total_days,
    COALESCE(SUM(app_opens), 0)::BIGINT AS app_opens,
    COALESCE(SUM(unique_ips), 0)::BIGINT AS daily_unique_ip_sum,
    COALESCE(SUM(unique_clients), 0)::BIGINT AS daily_unique_client_sum,
    COALESCE(SUM(rooms_created), 0)::BIGINT AS rooms_created,
    COALESCE(SUM(rooms_joined), 0)::BIGINT AS rooms_joined,
    COALESCE(SUM(mp_games_started), 0)::BIGINT AS mp_games_started,
    COALESCE(SUM(mp_games_finished), 0)::BIGINT AS mp_games_finished,
    COALESCE(SUM(mp_games_abandoned), 0)::BIGINT AS mp_games_abandoned,
    COALESCE(SUM(mp_total_duration_sec), 0)::BIGINT AS mp_total_duration_sec,
    COALESCE(MAX(mp_max_duration_sec), 0)::INTEGER AS mp_max_duration_sec,
    COALESCE(
      ROUND(
        SUM(mp_total_duration_sec)::NUMERIC /
        NULLIF(SUM(mp_games_finished + mp_games_abandoned), 0),
        2
      ),
      0
    ) AS mp_avg_duration_sec,
    COALESCE(
      ROUND(
        SUM(mp_player_sum)::NUMERIC /
        NULLIF(SUM(mp_games_finished + mp_games_abandoned), 0),
        2
      ),
      0
    ) AS mp_avg_players,
    COALESCE(MAX(mp_max_players), 0)::INTEGER AS mp_max_players,
    COALESCE(SUM(bot_games_started), 0)::BIGINT AS bot_games_started,
    COALESCE(SUM(bot_games_finished), 0)::BIGINT AS bot_games_finished,
    COALESCE(SUM(bot_games_abandoned), 0)::BIGINT AS bot_games_abandoned,
    COALESCE(SUM(bot_total_duration_sec), 0)::BIGINT AS bot_total_duration_sec,
    COALESCE(MAX(bot_max_duration_sec), 0)::INTEGER AS bot_max_duration_sec,
    COALESCE(
      ROUND(
        SUM(bot_total_duration_sec)::NUMERIC /
        NULLIF(SUM(bot_games_finished + bot_games_abandoned), 0),
        2
      ),
      0
    ) AS bot_avg_duration_sec,
    COALESCE(
      ROUND(
        SUM(bot_seat_sum)::NUMERIC /
        NULLIF(SUM(bot_games_finished + bot_games_abandoned), 0),
        2
      ),
      0
    ) AS bot_avg_seats,
    COALESCE(MAX(bot_max_seats), 0)::INTEGER AS bot_max_seats
  FROM stats.daily;`
];
