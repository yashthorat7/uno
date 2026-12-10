import { config } from './config.js';
import * as defaultDb from './db.js';

export const TOTAL_STAT_KEY = 'total';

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

function incNested(obj, group, key) {
  if (!key) return;
  if (!obj[group] || typeof obj[group] !== 'object') obj[group] = {};
  obj[group][key] = (Number(obj[group][key]) || 0) + 1;
}

export function applyStatsDelta(existingRow = {}, delta = {}) {
  const opens = (Number(existingRow?.opens) || 0) + (Number(delta.opens) || 0);
  const pwaOpens =
    (Number(existingRow?.pwa_opens ?? existingRow?.pwaOpens) || 0) + (Number(delta.pwaOpen) || 0);
  const uniquePlayers =
    (Number(existingRow?.unique_players ?? existingRow?.uniquePlayers) || 0) +
    (Number(delta.newPlayer) || 0);
  const uniqueIps =
    (Number(existingRow?.unique_ips ?? existingRow?.uniqueIps) || 0) + (Number(delta.newIp) || 0);
  const roomsCreated =
    (Number(existingRow?.rooms_created ?? existingRow?.roomsCreated) || 0) +
    (Number(delta.roomsCreated) || 0);
  const roomsJoined =
    (Number(existingRow?.rooms_joined ?? existingRow?.roomsJoined) || 0) +
    (Number(delta.roomsJoined) || 0);
  const started = (Number(existingRow?.started) || 0) + (delta.matchStart ? 1 : 0);

  let games = Number(existingRow?.games) || 0;
  let finished = Number(existingRow?.finished) || 0;
  let abandoned = Number(existingRow?.abandoned) || 0;
  let roomGames = Number(existingRow?.room_games ?? existingRow?.roomGames) || 0;
  let botGames = Number(existingRow?.bot_games ?? existingRow?.botGames) || 0;
  let humanWins = Number(existingRow?.human_wins ?? existingRow?.humanWins) || 0;
  let playSec = Number(existingRow?.play_sec ?? existingRow?.playSec) || 0;
  let maxSec = Number(existingRow?.max_sec ?? existingRow?.maxSec) || 0;
  let seatSum = Number(existingRow?.seat_sum ?? existingRow?.seatSum) || 0;
  let maxSeats = Number(existingRow?.max_seats ?? existingRow?.maxSeats) || 0;
  let mobileOpens = Number(existingRow?.mobile_opens ?? existingRow?.mobileOpens) || 0;
  let desktopOpens = Number(existingRow?.desktop_opens ?? existingRow?.desktopOpens) || 0;

  const countries = {
    ...(existingRow?.countries && typeof existingRow.countries === 'object'
      ? existingRow.countries
      : {})
  };
  const settings = structuredClone(
    existingRow?.settings && typeof existingRow.settings === 'object' ? existingRow.settings : {}
  );

  if (delta.device === 'mobile') mobileOpens += 1;
  else if (delta.device === 'desktop') desktopOpens += 1;

  if (delta.country) {
    countries[delta.country] = (Number(countries[delta.country]) || 0) + 1;
  }

  if (delta.matchStart && delta.settings && typeof delta.settings === 'object') {
    const s = delta.settings;
    if (s.gameMode) incNested(settings, 'gameMode', String(s.gameMode));
    if (s.mistakeMode) incNested(settings, 'mistakeMode', String(s.mistakeMode));
    if (s.startingCards !== undefined && s.startingCards !== null) {
      incNested(settings, 'startingCards', String(s.startingCards));
    }
    if (s.turnTimeout !== undefined && s.turnTimeout !== null) {
      incNested(settings, 'turnTimeout', String(s.turnTimeout));
    }
    if (s.stackPlus2 !== undefined) {
      incNested(settings, 'stackPlus2', s.stackPlus2 ? 'on' : 'off');
    }
    if (s.allowTwins !== undefined) {
      incNested(settings, 'allowTwins', s.allowTwins ? 'on' : 'off');
    }
    if (s.voiceCall !== undefined && delta.matchStart !== 'BOTS') {
      incNested(settings, 'voiceCall', s.voiceCall ? 'on' : 'off');
    }
  }

  if (delta.matchEnd) {
    const { isBots, status, durationSec, playerCount, humanWon } = delta.matchEnd;
    const dur = Math.max(0, Math.round(Number(durationSec) || 0));
    const cnt = Math.max(0, Math.round(Number(playerCount) || 0));
    games += 1;
    playSec += dur;
    maxSec = Math.max(maxSec, dur);
    seatSum += cnt;
    maxSeats = Math.max(maxSeats, cnt);
    if (isBots) botGames += 1;
    else roomGames += 1;
    if (status === 'finished') {
      finished += 1;
      if (isBots && humanWon) humanWins += 1;
    } else {
      abandoned += 1;
    }
  }

  return {
    opens,
    pwaOpens,
    uniquePlayers,
    uniqueIps,
    roomsCreated,
    roomsJoined,
    started,
    games,
    finished,
    abandoned,
    roomGames,
    botGames,
    humanWins,
    playSec,
    playMin: roundTo(playSec / 60, 2),
    avgSec: games > 0 ? roundTo(playSec / games, 2) : 0,
    maxSec,
    seatSum,
    avgSeats: games > 0 ? roundTo(seatSum / games, 2) : 0,
    maxSeats,
    mobileOpens,
    desktopOpens,
    countries,
    settings
  };
}

function hasAnyDelta(delta = {}) {
  return Boolean(
    delta.opens ||
      delta.pwaOpen ||
      delta.newPlayer ||
      delta.newIp ||
      delta.roomsCreated ||
      delta.roomsJoined ||
      delta.device ||
      delta.country ||
      delta.matchStart ||
      delta.matchEnd
  );
}

export function createStatsUpdater({ db = defaultDb, getStatsTz = () => config.statsTz } = {}) {
  let queue = Promise.resolve();

  function statDateFor(date = new Date()) {
    return getStatDate(date, getStatsTz());
  }

  function applyStatsMutations(targets) {
    const active = targets.filter((t) => t?.day && hasAnyDelta(t.delta));
    if (!db.isDbEnabled() || active.length === 0) return Promise.resolve();

    // sort keys so row locks always follow a consistent order across transactions
    active.sort((a, b) => a.day.localeCompare(b.day));

    const task = async () => {
      const exec = async (client) => {
        for (const { day, delta } of active) {
          await client.query(
            'INSERT INTO stats (day) VALUES ($1::text) ON CONFLICT (day) DO NOTHING;',
            [day]
          );
          const res = await client.query(
            `SELECT day, opens, pwa_opens, unique_players, unique_ips, rooms_created, rooms_joined,
                    started, games, finished, abandoned, room_games, bot_games, human_wins,
                    play_sec, max_sec, seat_sum, max_seats, mobile_opens, desktop_opens,
                    countries, settings
             FROM stats WHERE day = $1::text FOR UPDATE;`,
            [day]
          );
          const next = applyStatsDelta(res?.rows?.[0] || {}, delta);
          await client.query(
            `UPDATE stats
             SET opens = $2::integer,
                 pwa_opens = $3::integer,
                 unique_players = $4::integer,
                 unique_ips = $5::integer,
                 rooms_created = $6::integer,
                 rooms_joined = $7::integer,
                 started = $8::integer,
                 games = $9::integer,
                 finished = $10::integer,
                 abandoned = $11::integer,
                 room_games = $12::integer,
                 bot_games = $13::integer,
                 human_wins = $14::integer,
                 play_sec = $15::bigint,
                 max_sec = $16::integer,
                 seat_sum = $17::bigint,
                 max_seats = $18::integer,
                 mobile_opens = $19::integer,
                 desktop_opens = $20::integer,
                 countries = $21::jsonb,
                 settings = $22::jsonb,
                 updated_at = NOW()
             WHERE day = $1::text;`,
            [
              day,
              next.opens,
              next.pwaOpens,
              next.uniquePlayers,
              next.uniqueIps,
              next.roomsCreated,
              next.roomsJoined,
              next.started,
              next.games,
              next.finished,
              next.abandoned,
              next.roomGames,
              next.botGames,
              next.humanWins,
              next.playSec,
              next.maxSec,
              next.seatSum,
              next.maxSeats,
              next.mobileOpens,
              next.desktopOpens,
              JSON.stringify(next.countries),
              JSON.stringify(next.settings)
            ]
          );
        }
      };

      if (typeof db.withTransaction === 'function') {
        await db.withTransaction(exec);
      } else {
        await exec(db);
      }
    };

    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  async function recordEventStats({
    statDate = statDateFor(),
    eventType,
    deviceType = null,
    countryCode = null,
    pwa = false,
    newPlayerToday = false,
    newPlayerTotal = false,
    newIpToday = false,
    newIpTotal = false
  }) {
    if (!db.isDbEnabled()) return;
    const opens = eventType === 'app_open' ? 1 : 0;
    const pwaOpen = eventType === 'app_open' && pwa ? 1 : 0;
    const roomsCreated = eventType === 'room_create' ? 1 : 0;
    const roomsJoined = eventType === 'room_join' ? 1 : 0;
    const allowEnv = eventType === 'app_open' || newPlayerTotal;
    const device =
      allowEnv && deviceType && deviceType !== 'unknown'
        ? String(deviceType).slice(0, 32)
        : null;
    const country =
      allowEnv && countryCode && countryCode !== 'LOCAL'
        ? String(countryCode).slice(0, 16)
        : null;

    await applyStatsMutations([
      {
        day: statDate,
        delta: {
          opens,
          pwaOpen,
          newPlayer: newPlayerToday ? 1 : 0,
          newIp: newIpToday ? 1 : 0,
          roomsCreated,
          roomsJoined,
          device,
          country
        }
      },
      {
        day: TOTAL_STAT_KEY,
        delta: {
          opens,
          pwaOpen,
          newPlayer: newPlayerTotal ? 1 : 0,
          newIp: newIpTotal ? 1 : 0,
          roomsCreated,
          roomsJoined,
          device,
          country
        }
      }
    ]);
  }

  async function recordMatchStartStats({ statDate = statDateFor(), room = 'BOTS', settings = null }) {
    if (!db.isDbEnabled()) return;
    const matchStart = room === 'BOTS' ? 'BOTS' : 'ROOM';
    await applyStatsMutations([
      { day: statDate, delta: { matchStart, settings } },
      { day: TOTAL_STAT_KEY, delta: { matchStart, settings } }
    ]);
  }

  async function recordMatchEndStats({
    statDate = statDateFor(),
    room = 'BOTS',
    status = 'finished',
    durationSeconds = 0,
    playerCount = 0,
    humanWon = false,
    includeStart = false,
    settings = null
  }) {
    if (!db.isDbEnabled()) return;
    const isBots = room === 'BOTS';
    const delta = {
      ...(includeStart ? { matchStart: isBots ? 'BOTS' : 'ROOM', settings } : {}),
      matchEnd: {
        isBots,
        status: status === 'abandoned' ? 'abandoned' : 'finished',
        durationSec: durationSeconds,
        playerCount,
        humanWon: Boolean(humanWon)
      }
    };
    await applyStatsMutations([
      { day: statDate, delta },
      { day: TOTAL_STAT_KEY, delta }
    ]);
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
