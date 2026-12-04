import { config } from './config.js';
import * as defaultDb from './db.js';

function roundTo(val, digits) {
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

export function getStatDate(date = new Date(), timeZone = config.statsTz) {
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

export function buildDailySummary(row = {}) {
  const mpStarted = Number(row.mp_games_started) || 0;
  const mpFinished = Number(row.mp_games_finished) || 0;
  const mpAbandoned = Number(row.mp_games_abandoned) || 0;
  const mpEnded = mpFinished + mpAbandoned;
  const mpTotalDuration = Number(row.mp_total_duration_sec) || 0;
  const mpPlayerSum = Number(row.mp_player_sum) || 0;

  const botStarted = Number(row.bot_games_started) || 0;
  const botFinished = Number(row.bot_games_finished) || 0;
  const botAbandoned = Number(row.bot_games_abandoned) || 0;
  const botEnded = botFinished + botAbandoned;
  const botTotalDuration = Number(row.bot_total_duration_sec) || 0;
  const botSeatSum = Number(row.bot_seat_sum) || 0;

  return {
    totalGamesStarted: mpStarted + botStarted,
    totalGamesFinished: mpFinished + botFinished,
    totalGamesAbandoned: mpAbandoned + botAbandoned,
    mpAvgDurationSec: mpEnded > 0 ? roundTo(mpTotalDuration / mpEnded, 2) : 0,
    mpAvgPlayers: mpEnded > 0 ? roundTo(mpPlayerSum / mpEnded, 2) : 0,
    mpCompletionRate: mpStarted > 0 ? roundTo(mpFinished / mpStarted, 4) : 0,
    mpMaxDurationSec: Number(row.mp_max_duration_sec) || 0,
    mpMaxPlayers: Number(row.mp_max_players) || 0,
    botAvgDurationSec: botEnded > 0 ? roundTo(botTotalDuration / botEnded, 2) : 0,
    botAvgSeats: botEnded > 0 ? roundTo(botSeatSum / botEnded, 2) : 0,
    botCompletionRate: botStarted > 0 ? roundTo(botFinished / botStarted, 4) : 0,
    botMaxDurationSec: Number(row.bot_max_duration_sec) || 0,
    botMaxSeats: Number(row.bot_max_seats) || 0
  };
}

const REFRESH_SUMMARY_SQL = `
  UPDATE stats.daily
  SET summary = jsonb_build_object(
    'totalGamesStarted', mp_games_started + bot_games_started,
    'totalGamesFinished', mp_games_finished + bot_games_finished,
    'totalGamesAbandoned', mp_games_abandoned + bot_games_abandoned,
    'mpAvgDurationSec', COALESCE(ROUND(mp_total_duration_sec::NUMERIC / NULLIF(mp_games_finished + mp_games_abandoned, 0), 2), 0),
    'mpAvgPlayers', COALESCE(ROUND(mp_player_sum::NUMERIC / NULLIF(mp_games_finished + mp_games_abandoned, 0), 2), 0),
    'mpCompletionRate', COALESCE(ROUND(mp_games_finished::NUMERIC / NULLIF(mp_games_started, 0), 4), 0),
    'mpMaxDurationSec', mp_max_duration_sec,
    'mpMaxPlayers', mp_max_players,
    'botAvgDurationSec', COALESCE(ROUND(bot_total_duration_sec::NUMERIC / NULLIF(bot_games_finished + bot_games_abandoned, 0), 2), 0),
    'botAvgSeats', COALESCE(ROUND(bot_seat_sum::NUMERIC / NULLIF(bot_games_finished + bot_games_abandoned, 0), 2), 0),
    'botCompletionRate', COALESCE(ROUND(bot_games_finished::NUMERIC / NULLIF(bot_games_started, 0), 4), 0),
    'botMaxDurationSec', bot_max_duration_sec,
    'botMaxSeats', bot_max_seats
  ),
  updated_at = NOW()
  WHERE stat_date = $1::date;
`;

export function createStatsUpdater({ db = defaultDb, getStatsTz = () => config.statsTz } = {}) {
  function statDateFor(date = new Date()) {
    return getStatDate(date, getStatsTz());
  }

  async function claimUniqueVisitors(statDate, ipAddress, clientId) {
    const kinds = [];
    const keys = [];
    if (ipAddress) {
      kinds.push('ip');
      keys.push(String(ipAddress).slice(0, 64));
    }
    if (clientId) {
      kinds.push('client');
      keys.push(String(clientId).slice(0, 64));
    }
    if (kinds.length === 0) return { newIps: 0, newClients: 0 };

    const res = await db.query(
      `WITH inserted AS (
         INSERT INTO stats.daily_visitors (stat_date, kind, visitor_key)
         SELECT $1::date, k, v
         FROM UNNEST($2::text[], $3::text[]) AS t(k, v)
         ON CONFLICT (stat_date, kind, visitor_key) DO NOTHING
         RETURNING kind
       )
       SELECT
         COUNT(*) FILTER (WHERE kind = 'ip')::INTEGER AS new_ips,
         COUNT(*) FILTER (WHERE kind = 'client')::INTEGER AS new_clients
       FROM inserted;`,
      [statDate, kinds, keys]
    );
    const row = res?.rows?.[0];
    return {
      newIps: Number(row?.new_ips) || 0,
      newClients: Number(row?.new_clients) || 0
    };
  }

  async function recordEventStats({
    statDate = statDateFor(),
    eventType,
    clientId = null,
    ipAddress = null,
    deviceType = null,
    page = null
  }) {
    if (!db.isDbEnabled()) return;

    const { newIps, newClients } = await claimUniqueVisitors(statDate, ipAddress, clientId);
    const appOpens = eventType === 'app_open' ? 1 : 0;
    const roomsCreated = eventType === 'room_create' ? 1 : 0;
    const roomsJoined = eventType === 'room_join' ? 1 : 0;
    const pageKey = eventType === 'page_open' && page ? String(page).slice(0, 32) : '';
    const deviceKey =
      eventType === 'app_open' && deviceType ? String(deviceType).slice(0, 32) : '';

    if (
      appOpens === 0 &&
      newIps === 0 &&
      newClients === 0 &&
      roomsCreated === 0 &&
      roomsJoined === 0 &&
      !pageKey &&
      !deviceKey
    ) {
      return;
    }

    await db.query(
      `INSERT INTO stats.daily (
         stat_date, app_opens, unique_ips, unique_clients,
         rooms_created, rooms_joined, page_counts, device_counts, updated_at
       )
       VALUES (
         $1::date, $2, $3, $4, $5, $6,
         CASE WHEN $7::text <> '' THEN jsonb_build_object($7::text, 1) ELSE '{}'::jsonb END,
         CASE WHEN $8::text <> '' THEN jsonb_build_object($8::text, 1) ELSE '{}'::jsonb END,
         NOW()
       )
       ON CONFLICT (stat_date) DO UPDATE SET
         app_opens = stats.daily.app_opens + EXCLUDED.app_opens,
         unique_ips = stats.daily.unique_ips + EXCLUDED.unique_ips,
         unique_clients = stats.daily.unique_clients + EXCLUDED.unique_clients,
         rooms_created = stats.daily.rooms_created + EXCLUDED.rooms_created,
         rooms_joined = stats.daily.rooms_joined + EXCLUDED.rooms_joined,
         page_counts = CASE
           WHEN $7::text <> '' THEN
             COALESCE(stats.daily.page_counts, '{}'::jsonb) ||
             jsonb_build_object($7::text, COALESCE((stats.daily.page_counts->>$7::text)::int, 0) + 1)
           ELSE stats.daily.page_counts
         END,
         device_counts = CASE
           WHEN $8::text <> '' THEN
             COALESCE(stats.daily.device_counts, '{}'::jsonb) ||
             jsonb_build_object($8::text, COALESCE((stats.daily.device_counts->>$8::text)::int, 0) + 1)
           ELSE stats.daily.device_counts
         END,
         updated_at = NOW();`,
      [statDate, appOpens, newIps, newClients, roomsCreated, roomsJoined, pageKey, deviceKey]
    );
  }

  async function recordMatchStartStats({ statDate = statDateFor(), mode }) {
    if (!db.isDbEnabled()) return;
    const isBots = mode === 'bots';
    const mpInc = isBots ? 0 : 1;
    const botInc = isBots ? 1 : 0;

    await db.query(
      `INSERT INTO stats.daily (stat_date, mp_games_started, bot_games_started, updated_at)
       VALUES ($1::date, $2, $3, NOW())
       ON CONFLICT (stat_date) DO UPDATE SET
         mp_games_started = stats.daily.mp_games_started + EXCLUDED.mp_games_started,
         bot_games_started = stats.daily.bot_games_started + EXCLUDED.bot_games_started,
         updated_at = NOW();`,
      [statDate, mpInc, botInc]
    );
    await db.query(REFRESH_SUMMARY_SQL, [statDate]);
  }

  async function recordMatchEndStats({
    statDate = statDateFor(),
    mode,
    status = 'finished',
    durationSeconds = 0,
    playerCount = 0
  }) {
    if (!db.isDbEnabled()) return;
    const isBots = mode === 'bots';
    const isFinished = status === 'finished';
    const dur = Math.max(0, Math.round(Number(durationSeconds) || 0));
    const count = Math.max(0, Math.round(Number(playerCount) || 0));

    const mpFin = !isBots && isFinished ? 1 : 0;
    const mpAbn = !isBots && !isFinished ? 1 : 0;
    const mpDur = !isBots ? dur : 0;
    const mpPlayers = !isBots ? count : 0;

    const botFin = isBots && isFinished ? 1 : 0;
    const botAbn = isBots && !isFinished ? 1 : 0;
    const botDur = isBots ? dur : 0;
    const botSeats = isBots ? count : 0;

    await db.query(
      `INSERT INTO stats.daily (
         stat_date,
         mp_games_finished, mp_games_abandoned, mp_total_duration_sec, mp_max_duration_sec, mp_player_sum, mp_max_players,
         bot_games_finished, bot_games_abandoned, bot_total_duration_sec, bot_max_duration_sec, bot_seat_sum, bot_max_seats,
         updated_at
       )
       VALUES ($1::date, $2, $3, $4, $4, $5, $5, $6, $7, $8, $8, $9, $9, NOW())
       ON CONFLICT (stat_date) DO UPDATE SET
         mp_games_finished = stats.daily.mp_games_finished + EXCLUDED.mp_games_finished,
         mp_games_abandoned = stats.daily.mp_games_abandoned + EXCLUDED.mp_games_abandoned,
         mp_total_duration_sec = stats.daily.mp_total_duration_sec + EXCLUDED.mp_total_duration_sec,
         mp_max_duration_sec = GREATEST(stats.daily.mp_max_duration_sec, EXCLUDED.mp_max_duration_sec),
         mp_player_sum = stats.daily.mp_player_sum + EXCLUDED.mp_player_sum,
         mp_max_players = GREATEST(stats.daily.mp_max_players, EXCLUDED.mp_max_players),
         bot_games_finished = stats.daily.bot_games_finished + EXCLUDED.bot_games_finished,
         bot_games_abandoned = stats.daily.bot_games_abandoned + EXCLUDED.bot_games_abandoned,
         bot_total_duration_sec = stats.daily.bot_total_duration_sec + EXCLUDED.bot_total_duration_sec,
         bot_max_duration_sec = GREATEST(stats.daily.bot_max_duration_sec, EXCLUDED.bot_max_duration_sec),
         bot_seat_sum = stats.daily.bot_seat_sum + EXCLUDED.bot_seat_sum,
         bot_max_seats = GREATEST(stats.daily.bot_max_seats, EXCLUDED.bot_max_seats),
         updated_at = NOW();`,
      [statDate, mpFin, mpAbn, mpDur, mpPlayers, botFin, botAbn, botDur, botSeats]
    );
    await db.query(REFRESH_SUMMARY_SQL, [statDate]);
  }

  return {
    statDateFor,
    recordEventStats,
    recordMatchStartStats,
    recordMatchEndStats
  };
}

const defaultStatsUpdater = createStatsUpdater();

export const { statDateFor, recordEventStats, recordMatchStartStats, recordMatchEndStats } =
  defaultStatsUpdater;
