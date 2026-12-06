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

export function emptyStatsData() {
  return {
    uniquePlayers: 0,
    uniqueIps: 0,
    pwaOpens: 0,
    roomsCreated: 0,
    roomsJoined: 0,
    devices: {},
    countries: {},
    settings: {},
    mp: {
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
    },
    bots: {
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
  };
}

function incNested(obj, group, key) {
  if (!key) return;
  if (!obj[group] || typeof obj[group] !== 'object') obj[group] = {};
  obj[group][key] = (Number(obj[group][key]) || 0) + 1;
}

export function applyStatsDelta(existingRow = {}, delta = {}) {
  const raw = existingRow?.data && typeof existingRow.data === 'object' ? existingRow.data : {};
  const base = emptyStatsData();
  const data = {
    uniquePlayers: Number(raw.uniquePlayers) || 0,
    uniqueIps: Number(raw.uniqueIps) || 0,
    pwaOpens: Number(raw.pwaOpens) || 0,
    roomsCreated: Number(raw.roomsCreated) || 0,
    roomsJoined: Number(raw.roomsJoined) || 0,
    devices: { ...(raw.devices && typeof raw.devices === 'object' ? raw.devices : {}) },
    countries: { ...(raw.countries && typeof raw.countries === 'object' ? raw.countries : {}) },
    settings: structuredClone(
      raw.settings && typeof raw.settings === 'object' ? raw.settings : {}
    ),
    mp: { ...base.mp, ...(raw.mp && typeof raw.mp === 'object' ? raw.mp : {}) },
    bots: { ...base.bots, ...(raw.bots && typeof raw.bots === 'object' ? raw.bots : {}) }
  };

  let opens = (Number(existingRow?.opens) || 0) + (Number(delta.opens) || 0);
  let started = (Number(existingRow?.started) || 0) + (delta.matchStart ? 1 : 0);
  let games = Number(existingRow?.games) || 0;
  let playSec = Number(existingRow?.play_sec ?? existingRow?.playSec) || 0;

  data.uniquePlayers += Number(delta.newPlayer) || 0;
  data.uniqueIps += Number(delta.newIp) || 0;
  data.pwaOpens += Number(delta.pwaOpen) || 0;
  data.roomsCreated += Number(delta.roomsCreated) || 0;
  data.roomsJoined += Number(delta.roomsJoined) || 0;

  if (delta.device) {
    data.devices[delta.device] = (Number(data.devices[delta.device]) || 0) + 1;
  }
  if (delta.country) {
    data.countries[delta.country] = (Number(data.countries[delta.country]) || 0) + 1;
  }

  if (delta.matchStart) {
    const bucket = delta.matchStart === 'bots' ? data.bots : data.mp;
    bucket.started = (Number(bucket.started) || 0) + 1;
    if (delta.settings && typeof delta.settings === 'object') {
      const s = delta.settings;
      if (s.mistakeMode) incNested(data.settings, 'mistakeMode', String(s.mistakeMode));
      if (s.stackDraw !== undefined) {
        incNested(data.settings, 'stackDraw', s.stackDraw ? 'on' : 'off');
      }
      if (s.turnTimeout !== undefined) {
        incNested(data.settings, 'turnTimeout', String(s.turnTimeout));
      }
      if (s.startingCards !== undefined) {
        incNested(data.settings, 'startingCards', String(s.startingCards));
      }
    }
  }

  if (delta.matchEnd) {
    const { mode, status, durationSec, playerCount, humanWon } = delta.matchEnd;
    const dur = Math.max(0, Math.round(Number(durationSec) || 0));
    const cnt = Math.max(0, Math.round(Number(playerCount) || 0));
    games += 1;
    playSec += dur;

    const bucket = mode === 'bots' ? data.bots : data.mp;
    if (status === 'finished') {
      bucket.finished = (Number(bucket.finished) || 0) + 1;
      if (mode === 'bots' && humanWon) {
        bucket.humanWins = (Number(bucket.humanWins) || 0) + 1;
      }
    } else {
      bucket.abandoned = (Number(bucket.abandoned) || 0) + 1;
    }

    bucket.sec = (Number(bucket.sec) || 0) + dur;
    bucket.min = roundTo(bucket.sec / 60, 2);
    bucket.maxSec = Math.max(Number(bucket.maxSec) || 0, dur);

    const ended = (Number(bucket.finished) || 0) + (Number(bucket.abandoned) || 0);
    bucket.avgSec = ended > 0 ? roundTo(bucket.sec / ended, 2) : 0;

    if (mode === 'bots') {
      bucket.seatSum = (Number(bucket.seatSum) || 0) + cnt;
      bucket.avgSeats = ended > 0 ? roundTo(bucket.seatSum / ended, 2) : 0;
      bucket.maxSeats = Math.max(Number(bucket.maxSeats) || 0, cnt);
    } else {
      bucket.playerSum = (Number(bucket.playerSum) || 0) + cnt;
      bucket.avgPlayers = ended > 0 ? roundTo(bucket.playerSum / ended, 2) : 0;
      bucket.maxPlayers = Math.max(Number(bucket.maxPlayers) || 0, cnt);
    }
  }

  return { opens, started, games, playSec, data };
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
            'SELECT day, opens, started, games, play_sec, data FROM stats WHERE day = $1::text FOR UPDATE;',
            [day]
          );
          const next = applyStatsDelta(res?.rows?.[0] || {}, delta);
          await client.query(
            `UPDATE stats
             SET opens = $2::integer,
                 started = $3::integer,
                 games = $4::integer,
                 play_sec = $5::bigint,
                 data = $6::jsonb,
                 updated_at = NOW()
             WHERE day = $1::text;`,
            [day, next.opens, next.started, next.games, next.playSec, JSON.stringify(next.data)]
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

  async function recordMatchStartStats({ statDate = statDateFor(), mode, settings = null }) {
    if (!db.isDbEnabled()) return;
    const matchStart = mode === 'bots' ? 'bots' : 'multiplayer';
    await applyStatsMutations([
      { day: statDate, delta: { matchStart, settings } },
      { day: TOTAL_STAT_KEY, delta: { matchStart, settings } }
    ]);
  }

  async function recordMatchEndStats({
    statDate = statDateFor(),
    mode,
    status = 'finished',
    durationSeconds = 0,
    playerCount = 0,
    humanWon = false,
    includeStart = false,
    settings = null
  }) {
    if (!db.isDbEnabled()) return;
    const cleanMode = mode === 'bots' ? 'bots' : 'multiplayer';
    const delta = {
      ...(includeStart ? { matchStart: cleanMode, settings } : {}),
      matchEnd: {
        mode: cleanMode,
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
