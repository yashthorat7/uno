import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS } from '@uno/shared';
import { createBotMatch, stopBotMatch } from '../client/src/game/botMatch.js';
import { flushPendingBotMatch, trackAppOpen } from '../client/src/net/telemetry.js';
import { createGeoResolver, formatLocationLabel, isPublicIp } from '../server/src/geo.js';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import {
  applyStatsDelta,
  createStatsUpdater,
  emptyStatsData,
  getStatDate
} from '../server/src/statsUpdater.js';
import {
  createTelemetry,
  extractClientMeta,
  normalizeIp,
  parseUserAgent,
  sanitizeTelemetryPayload
} from '../server/src/telemetry.js';
import { createVoiceRoomRegistry } from '../server/src/voice.js';
import { createVoteManager } from '../server/src/voteManager.js';

function createFakeDb() {
  const state = {
    players: new Map(),
    games: new Map(),
    logs: [],
    rooms: new Map([['ABCDE', { games: 0 }]]),
    stats: new Map(),
    queries: []
  };

  function cloneRow(row) {
    return structuredClone(row);
  }

  const db = {
    isDbEnabled: () => true,
    async withTransaction(fn) {
      return fn(db);
    },
    async query(sql, params = []) {
      state.queries.push({ sql, params });

      if (sql.includes('SELECT id, name, ip, data, last_day FROM players')) {
        const [id] = params;
        const row = state.players.get(id);
        return { rows: row ? [cloneRow(row)] : [], rowCount: row ? 1 : 0 };
      }

      if (sql.includes("data->'ips'") && sql.includes("data->'dayIps'")) {
        const [ip, day] = params;
        let seenEver = false;
        let seenToday = false;
        for (const p of state.players.values()) {
          const ips = Array.isArray(p.data?.ips) ? p.data.ips : [];
          const dayIps = Array.isArray(p.data?.dayIps) ? p.data.dayIps : [];
          if (p.ip === ip || ips.includes(ip)) seenEver = true;
          if (p.last_day === day && (p.ip === ip || dayIps.includes(ip))) seenToday = true;
        }
        return { rows: [{ seen_ever: seenEver, seen_today: seenToday }], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO players')) {
        const [id, name, ip, dataJson, lastDay] = params;
        const prev = state.players.get(id);
        state.players.set(id, {
          id,
          name,
          ip: ip || prev?.ip || null,
          data: JSON.parse(dataJson),
          last_day: lastDay
        });
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE players') && sql.includes("'{playSec}'")) {
        const [id, dur, finInc, abInc, winInc] = params;
        const p = state.players.get(id);
        if (!p) return { rows: [], rowCount: 0 };
        p.data.games = (Number(p.data.games) || 0) + 1;
        p.data.finished = (Number(p.data.finished) || 0) + Number(finInc || 0);
        p.data.abandoned = (Number(p.data.abandoned) || 0) + Number(abInc || 0);
        p.data.wins = (Number(p.data.wins) || 0) + Number(winInc || 0);
        p.data.playSec = (Number(p.data.playSec) || 0) + Number(dur || 0);
        p.data.playMin = Math.round((p.data.playSec / 60) * 100) / 100;
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO logs')) {
        const [event, player, ip, location, detailsJson] = params;
        state.logs.push({
          id: state.logs.length + 1,
          event,
          player,
          ip,
          location,
          details: JSON.parse(detailsJson)
        });
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO games (id, mode, room, host')) {
        const [id, mode, room, host, settingsJson, dataJson] = params;
        if (state.games.has(id)) return { rows: [], rowCount: 0 };
        const now = new Date();
        state.games.set(id, {
          id,
          mode,
          room,
          host,
          status: 'playing',
          end_reason: null,
          duration_sec: 0,
          settings: JSON.parse(settingsJson),
          data: JSON.parse(dataJson),
          started_at: now,
          last_seen_at: now,
          ended_at: null
        });
        return { rows: [{ id }], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO games') && sql.includes('INTERVAL')) {
        const [id, host, status, endReason, dur, settingsJson, dataJson] = params;
        if (state.games.has(id)) return { rows: [], rowCount: 0 };
        const now = new Date();
        const row = {
          id,
          mode: 'bots',
          room: null,
          host,
          status,
          end_reason: endReason,
          duration_sec: Number(dur) || 0,
          settings: JSON.parse(settingsJson),
          data: JSON.parse(dataJson),
          started_at: new Date(now.getTime() - (Number(dur) || 0) * 1000),
          last_seen_at: now,
          ended_at: now
        };
        state.games.set(id, row);
        return { rows: [cloneRow(row)], rowCount: 1 };
      }

      if (sql.includes('SELECT id FROM games WHERE id = $1::uuid')) {
        const [id] = params;
        const row = state.games.get(id);
        return { rows: row ? [{ id: row.id }] : [], rowCount: row ? 1 : 0 };
      }

      if (sql.includes('SELECT data FROM games')) {
        const [id] = params;
        const row = state.games.get(id);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        return { rows: [{ data: cloneRow(row.data) }], rowCount: 1 };
      }

      if (sql.includes('UPDATE games SET last_seen_at = NOW()')) {
        const [id] = params;
        const row = state.games.get(id);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        row.last_seen_at = new Date();
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE games SET data = $2::jsonb')) {
        const [id, dataJson] = params;
        const row = state.games.get(id);
        if (!row) return { rows: [], rowCount: 0 };
        if (sql.includes("status = 'playing'") && row.status !== 'playing') {
          return { rows: [], rowCount: 0 };
        }
        row.data = JSON.parse(dataJson);
        if (sql.includes('last_seen_at = NOW()')) row.last_seen_at = new Date();
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE games') && sql.includes("status = 'abandoned'")) {
        const isIdleSweep = sql.includes('last_seen_at < NOW()');
        const reason = isIdleSweep ? params[1] : params[0];
        const maxIdleMs = isIdleSweep ? Number(params[0]) : 0;
        const activeIds = isIdleSweep && Array.isArray(params[2]) ? new Set(params[2]) : new Set();
        const cutoff = Date.now() - maxIdleMs;
        const stale = [];
        for (const row of state.games.values()) {
          if (row.status !== 'playing') continue;
          if (isIdleSweep) {
            if (activeIds.has(row.id)) continue;
            if (new Date(row.last_seen_at).getTime() >= cutoff) continue;
          }
          row.status = 'abandoned';
          row.end_reason = reason;
          row.duration_sec = Math.max(
            0,
            Math.round(
              (new Date(row.last_seen_at).getTime() - new Date(row.started_at).getTime()) / 1000
            )
          );
          row.ended_at = row.last_seen_at;
          stale.push(cloneRow(row));
        }
        return { rows: stale, rowCount: stale.length };
      }

      if (sql.includes('UPDATE games') && sql.includes('SET status = $2::text')) {
        const [id, status, endReason, explicitDuration, outcomeJson] = params;
        const row = state.games.get(id);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        row.status = status;
        row.end_reason = endReason;
        row.duration_sec = explicitDuration ?? 95;
        row.data = { ...row.data, ...(outcomeJson ? JSON.parse(outcomeJson) : {}) };
        row.last_seen_at = new Date();
        row.ended_at = new Date();
        return { rows: [cloneRow(row)], rowCount: 1 };
      }

      if (sql.includes('UPDATE rooms')) {
        const [code] = params;
        const r = state.rooms.get(code);
        if (!r) return { rows: [], rowCount: 0 };
        r.games += 1;
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO stats (day)')) {
        const [day] = params;
        if (!state.stats.has(day)) {
          state.stats.set(day, {
            day,
            opens: 0,
            started: 0,
            games: 0,
            play_sec: 0,
            play_min: 0,
            data: emptyStatsData()
          });
        }
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('SELECT day, opens, started, games, play_sec, data FROM stats')) {
        const [day] = params;
        const row = state.stats.get(day);
        return { rows: row ? [cloneRow(row)] : [], rowCount: row ? 1 : 0 };
      }

      if (sql.includes('UPDATE stats')) {
        const [day, opens, started, games, playSec, dataJson] = params;
        const row = state.stats.get(day);
        if (!row) return { rows: [], rowCount: 0 };
        row.opens = opens;
        row.started = started;
        row.games = games;
        row.play_sec = playSec;
        row.play_min = Math.round((playSec / 60) * 100) / 100;
        row.data = JSON.parse(dataJson);
        return { rows: [], rowCount: 1 };
      }

      return { rows: [], rowCount: 0 };
    }
  };

  return { db, state };
}

function createFakeGeo() {
  return createGeoResolver({
    fetchImpl: async (url) => {
      if (url.includes('203.0.113.5') || url.includes('198.51.100.10')) {
        return {
          ok: true,
          async json() {
            return {
              success: true,
              city: 'Pune',
              region: 'Maharashtra',
              country: 'India',
              country_code: 'IN',
              timezone: { id: 'Asia/Kolkata' },
              connection: { isp: 'FiberNet' },
              latitude: 18.52,
              longitude: 73.86
            };
          }
        };
      }
      return {
        ok: true,
        async json() {
          return {
            success: true,
            city: 'Singapore',
            region: 'Central Singapore',
            country: 'Singapore',
            country_code: 'SG',
            timezone: { id: 'Asia/Singapore' },
            connection: { isp: 'CloudHost' },
            latitude: 1.35,
            longitude: 103.82
          };
        }
      };
    }
  });
}

describe('geo lookup, lean logs, host/settings tracking, and duration stats', () => {
  afterEach(() => {
    stopBotMatch();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('normalizes proxy/forwarded IPs, parses User-Agent, and extracts proxy geo headers', () => {
    expect(normalizeIp('::ffff:203.0.113.5')).toBe('203.0.113.5');
    expect(normalizeIp('10.0.0.1, 198.51.100.1')).toBe('198.51.100.1');
    expect(normalizeIp('')).toBeNull();
    expect(isPublicIp('127.0.0.1')).toBe(false);
    expect(isPublicIp('192.168.1.5')).toBe(false);
    expect(isPublicIp('203.0.113.5')).toBe(true);

    expect(
      extractClientMeta({
        headers: {
          'cf-connecting-ip': '203.0.113.5',
          'cf-ipcountry': 'IN',
          'cf-ipcity': 'Mumbai',
          'accept-language': 'en-IN,en;q=0.9',
          'user-agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
        }
      })
    ).toEqual({
      ipAddress: '203.0.113.5',
      deviceType: 'mobile',
      os: 'iOS',
      browser: 'Safari',
      lang: 'en-IN',
      geoHeaders: { 'cf-ipcountry': 'IN', 'cf-ipcity': 'Mumbai' }
    });

    expect(
      parseUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0'
      )
    ).toEqual({
      deviceType: 'desktop',
      os: 'Windows',
      browser: 'Edge'
    });

    expect(
      parseUserAgent(
        'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      )
    ).toEqual({
      deviceType: 'tablet',
      os: 'iOS',
      browser: 'Safari'
    });
  });

  it('resolves, caches, and falls back IP geolocation cleanly without external leaks', async () => {
    let calls = 0;
    const geo = createGeoResolver({
      fetchImpl: async (url) => {
        calls += 1;
        if (url.includes('ipwho.is')) return { ok: false };
        return {
          ok: true,
          async json() {
            return {
              status: 'success',
              city: 'Bengaluru',
              regionName: 'Karnataka',
              country: 'India',
              countryCode: 'IN',
              timezone: 'Asia/Kolkata',
              isp: 'ACT',
              lat: 12.9716,
              lon: 77.5946
            };
          }
        };
      }
    });

    expect(await geo.resolveIpLocation('127.0.0.1')).toEqual({
      city: 'Local',
      country: 'Local',
      code: 'LOCAL',
      label: 'Local'
    });

    const first = await geo.resolveIpLocation('203.0.113.88');
    expect(first).toMatchObject({
      city: 'Bengaluru',
      region: 'Karnataka',
      code: 'IN',
      isp: 'ACT',
      label: 'Bengaluru, Karnataka, IN'
    });
    expect(calls).toBe(2);

    const second = await geo.resolveIpLocation('203.0.113.88');
    expect(second.label).toBe('Bengaluru, Karnataka, IN');
    expect(calls).toBe(2);
    expect(formatLocationLabel({ city: 'Tokyo', region: 'Tokyo', code: 'JP' })).toBe('Tokyo, JP');
  });

  it('validates telemetry payloads with settings, rank, ping, and drops page_open spam', () => {
    expect(getStatDate(new Date('2026-12-04T20:00:00.000Z'), 'Asia/Kolkata')).toBe('2026-12-05');
    expect(getStatDate(new Date('2026-12-04T20:00:00.000Z'), 'UTC')).toBe('2026-12-04');

    expect(
      sanitizeTelemetryPayload({
        type: 'app_open',
        clientId: 'u_1',
        name: 'Panda',
        nameVersion: 2,
        tz: 'Asia/Kolkata',
        screen: '390x844',
        pwa: true
      })
    ).toEqual({
      type: 'app_open',
      clientId: 'u_1',
      name: 'Panda',
      nameVersion: 2,
      tz: 'Asia/Kolkata',
      screen: '390x844',
      pwa: true
    });

    expect(sanitizeTelemetryPayload({ type: 'page_open', page: 'home' })).toBeNull();
    expect(sanitizeTelemetryPayload({ type: 'bot_match_start', matchId: 'not-a-uuid' })).toBeNull();
    expect(
      sanitizeTelemetryPayload({
        type: 'bot_match_ping',
        matchId: '11111111-1111-4111-8111-111111111111',
        clientId: 'u_1'
      })
    ).toEqual({
      type: 'bot_match_ping',
      matchId: '11111111-1111-4111-8111-111111111111',
      clientId: 'u_1'
    });

    expect(
      sanitizeTelemetryPayload({
        type: 'bot_match_end',
        matchId: '11111111-1111-4111-8111-111111111111',
        durationSec: 45,
        finished: true,
        humanWon: true,
        rank: 1,
        roomSize: 6,
        settings: { mistakeMode: 'strict', startingCards: 10, turnTimeout: 30, stackDraw: false }
      })
    ).toEqual({
      type: 'bot_match_end',
      matchId: '11111111-1111-4111-8111-111111111111',
      clientId: null,
      name: 'Player',
      nameVersion: 1,
      roomSize: 6,
      durationSec: 45,
      finished: true,
      humanWon: true,
      rank: 1,
      settings: {
        roomSize: 6,
        mistakeMode: 'strict',
        startingCards: 10,
        turnTimeout: 30,
        stackDraw: false
      }
    });
  });

  it('tracks host, settings, deduplicated uniqueIps, and non-redundant logs/games/stats', async () => {
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const geo = createFakeGeo();
    const telemetry = createTelemetry({ db, stats, geo });

    const meta1 = {
      ipAddress: '203.0.113.5',
      deviceType: 'mobile',
      os: 'iOS',
      browser: 'Safari',
      screen: '390x844',
      pwa: true
    };
    const meta2 = {
      ipAddress: '198.51.100.10',
      deviceType: 'mobile',
      os: 'iOS',
      browser: 'Safari'
    };
    const meta3 = {
      ipAddress: '198.51.100.20',
      deviceType: 'desktop',
      os: 'Windows',
      browser: 'Chrome'
    };

    await telemetry.recordPlayerEvent({
      eventType: 'app_open',
      clientId: 'u1',
      playerName: 'Panda',
      nameVersion: 1,
      meta: meta1
    });
    // switch ip -> second ip -> back to first ip; must not double-count uniqueIps
    await telemetry.recordPlayerEvent({
      eventType: 'name_change',
      clientId: 'u1',
      playerName: 'Tiger',
      nameVersion: 2,
      meta: meta2
    });
    await telemetry.recordPlayerEvent({
      eventType: 'name_change',
      clientId: 'u1',
      playerName: 'Tiger',
      nameVersion: 2,
      meta: meta1
    });
    await telemetry.recordPlayerEvent({
      eventType: 'app_open',
      clientId: 'u2',
      playerName: 'Fox',
      nameVersion: 1,
      meta: meta3
    });

    const p1 = state.players.get('u1');
    expect(p1.ip).toBe('203.0.113.5');
    expect(p1.name).toBe('Tiger');
    expect(p1.data.names).toEqual({ 1: 'Panda', 2: 'Tiger' });
    expect(p1.data.ips).toEqual(['203.0.113.5', '198.51.100.10']);
    expect(p1.data.loc).toMatchObject({ city: 'Pune', code: 'IN', label: 'Pune, Maharashtra, IN' });
    expect(p1.data.device).toMatchObject({
      type: 'mobile',
      os: 'iOS',
      browser: 'Safari',
      screen: '390x844',
      pwa: true
    });

    expect(state.logs[0]).toMatchObject({
      event: 'app_open',
      player: 'Panda',
      ip: '203.0.113.5',
      location: 'Pune, Maharashtra, IN'
    });
    expect(state.logs[0].details.loc).toBeUndefined();

    const mpId1 = '11111111-1111-4111-8111-111111111111';
    const mpId2 = '22222222-2222-4222-8222-222222222222';
    const botId1 = '33333333-3333-4333-8333-333333333333';

    await telemetry.recordMatchStart({
      matchId: mpId1,
      roomCode: 'ABCDE',
      mode: 'multiplayer',
      participants: [
        { id: 'u1', name: 'Tiger', v: 2 },
        { id: 'u2', name: 'Fox', v: 1 }
      ],
      totalPlayers: 2,
      settings: {
        roomSize: 4,
        seatingMode: 'manual',
        mistakeMode: 'strict',
        startingCards: 7,
        turnTimeout: 30,
        stackDraw: true,
        voiceCall: true
      },
      starter: { id: 'u1', name: 'Tiger' },
      meta: meta1
    });
    await telemetry.recordMatchParticipant({
      matchId: mpId1,
      participant: { id: 'u3', name: 'Bear', v: 1 }
    });
    await telemetry.recordMatchEnd({
      matchId: mpId1,
      status: 'finished',
      durationSeconds: 100,
      endReason: 'podium',
      winners: [
        { id: 'u1', name: 'Tiger', rank: 1 },
        { id: 'u2', name: 'Fox', rank: 2 }
      ],
      actor: { id: 'u1', name: 'Tiger' },
      meta: meta1
    });
    expect(
      await telemetry.recordMatchEnd({ matchId: mpId1, status: 'abandoned', durationSeconds: 999 })
    ).toBe(false);

    const g1 = state.games.get(mpId1);
    expect(g1.host).toBe('Tiger');
    expect(g1.room).toBe('ABCDE');
    expect(g1.end_reason).toBe('podium');
    expect(g1.settings).toEqual({
      roomSize: 4,
      seatingMode: 'manual',
      mistakeMode: 'strict',
      startingCards: 7,
      turnTimeout: 30,
      stackDraw: true,
      voiceCall: true
    });
    expect(g1.data.durationMin).toBeUndefined();
    expect(g1.data.end).toBeUndefined();
    expect(g1.data.players[0]).toEqual({ id: 'u1', name: 'Tiger', v: 2 });

    await telemetry.recordMatchStart({
      matchId: mpId2,
      roomCode: 'ABCDE',
      mode: 'multiplayer',
      participants: [
        { id: 'u1', name: 'Tiger', v: 2 },
        { id: 'u2', name: 'Fox', v: 1 },
        { id: 'u3', name: 'Bear', v: 1 },
        { id: 'u4', name: 'Wolf', v: 1 }
      ],
      totalPlayers: 4,
      starter: { id: 'u1', name: 'Tiger' }
    });
    await telemetry.recordMatchEnd({
      matchId: mpId2,
      status: 'abandoned',
      durationSeconds: 200,
      endReason: 'empty'
    });

    await telemetry.recordMatchStart({
      matchId: botId1,
      mode: 'bots',
      participants: [{ id: 'u1', name: 'Tiger', v: 2 }],
      totalPlayers: 6,
      settings: {
        roomSize: 6,
        mistakeMode: 'full-freedom',
        startingCards: 5,
        turnTimeout: 15,
        stackDraw: true
      },
      starter: { id: 'u1', name: 'Tiger' },
      meta: meta1
    });
    await telemetry.recordMatchEnd({
      matchId: botId1,
      status: 'finished',
      durationSeconds: 75,
      endReason: 'podium',
      humanWon: true,
      rank: 1,
      meta: meta1
    });

    const gBot = state.games.get(botId1);
    expect(gBot.room).toBeNull();
    expect(gBot.host).toBe('Tiger');
    expect(gBot.data.rank).toBe(1);
    expect(gBot.settings).toEqual({
      roomSize: 6,
      mistakeMode: 'full-freedom',
      startingCards: 5,
      turnTimeout: 15,
      stackDraw: true
    });

    // only finished multiplayer matches increment rooms.games
    expect(state.rooms.get('ABCDE').games).toBe(1);
    expect(state.players.get('u1').data).toMatchObject({
      games: 3,
      finished: 2,
      abandoned: 1,
      wins: 2,
      playSec: 375,
      playMin: 6.25
    });

    const today = [...state.stats.values()].find((r) => r.day !== 'total');
    const total = state.stats.get('total');
    for (const row of [today, total]) {
      expect(row.opens).toBe(2);
      expect(row.started).toBe(3);
      expect(row.games).toBe(3);
      expect(row.play_sec).toBe(375);
      expect(row.play_min).toBe(6.25);
      expect(row.data).toEqual({
        uniquePlayers: 2,
        uniqueIps: 3,
        pwaOpens: 1,
        roomsCreated: 0,
        roomsJoined: 0,
        devices: { mobile: 1, desktop: 1 },
        countries: { IN: 1, SG: 1 },
        settings: {
          mistakeMode: { strict: 1, 'full-freedom': 1 },
          stackDraw: { on: 2 },
          turnTimeout: { 30: 1, 15: 1 },
          startingCards: { 7: 1, 5: 1 }
        },
        mp: {
          started: 2,
          finished: 1,
          abandoned: 1,
          sec: 300,
          min: 5,
          maxSec: 200,
          avgSec: 150,
          playerSum: 7,
          avgPlayers: 3.5,
          maxPlayers: 4
        },
        bots: {
          started: 1,
          finished: 1,
          abandoned: 0,
          humanWins: 1,
          sec: 75,
          min: 1.25,
          maxSec: 75,
          avgSec: 75,
          seatSum: 6,
          avgSeats: 6,
          maxSeats: 6
        }
      });
    }
  });

  it('recovers bot match settings and duration even if bot_match_end arrives without start row', async () => {
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const geo = createFakeGeo();
    const telemetry = createTelemetry({ db, stats, geo });

    const missingStartId = '55555555-5555-4555-8555-555555555555';
    await telemetry.handleClientTelemetry(
      {
        type: 'bot_match_end',
        matchId: missingStartId,
        clientId: 'u1',
        name: 'Panda',
        nameVersion: 1,
        roomSize: 4,
        durationSec: 180,
        finished: true,
        humanWon: true,
        rank: 1,
        settings: { roomSize: 4, mistakeMode: 'free-form', startingCards: 7, turnTimeout: 0, stackDraw: true }
      },
      { ipAddress: '203.0.113.5', deviceType: 'mobile', os: 'iOS', browser: 'Safari' }
    );

    const game = state.games.get(missingStartId);
    expect(game).toMatchObject({
      mode: 'bots',
      room: null,
      host: 'Panda',
      status: 'finished',
      end_reason: 'podium',
      duration_sec: 180
    });
    expect(game.settings).toEqual({
      roomSize: 4,
      mistakeMode: 'free-form',
      startingCards: 7,
      turnTimeout: 0,
      stackDraw: true
    });

    const total = state.stats.get('total');
    expect(total.started).toBe(1);
    expect(total.games).toBe(1);
    expect(total.play_sec).toBe(180);
    expect(total.data.bots.humanWins).toBe(1);
    expect(state.logs.at(-1)).toMatchObject({
      event: 'bot_end',
      player: 'Panda',
      ip: '203.0.113.5',
      location: 'Pune, Maharashtra, IN',
      details: expect.objectContaining({ durationSec: 180, rank: 1, humanWon: true })
    });
  });

  it('reconciles idle matches periodically while skipping active multiplayer matchIds', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const telemetry = createTelemetry({ db, stats, geo: createFakeGeo() });

    const botId = '44444444-4444-4444-8444-444444444444';
    const activeMpId = '66666666-6666-4666-8666-666666666666';

    await telemetry.recordMatchStart({
      matchId: botId,
      mode: 'bots',
      participants: [{ id: 'u1', name: 'Panda', v: 1 }],
      totalPlayers: 4,
      starter: { id: 'u1', name: 'Panda' }
    });
    await telemetry.recordMatchStart({
      matchId: activeMpId,
      roomCode: 'ABCDE',
      mode: 'multiplayer',
      participants: [
        { id: 'u1', name: 'Panda', v: 1 },
        { id: 'u2', name: 'Fox', v: 1 }
      ],
      totalPlayers: 2,
      starter: { id: 'u1', name: 'Panda' }
    });

    vi.advanceTimersByTime(90_000);
    await telemetry.touchMatchActivity(botId, { force: true });

    // 5 minutes pass with no more heartbeats
    vi.advanceTimersByTime(5 * 60 * 1000);
    const swept = await telemetry.reconcileStaleMatches({
      maxIdleMs: 4 * 60 * 1000,
      activeMatchIds: [activeMpId]
    });

    expect(swept).toBe(1);
    expect(state.games.get(botId).status).toBe('abandoned');
    expect(state.games.get(botId).end_reason).toBe('idle_timeout');
    expect(state.games.get(botId).duration_sec).toBe(90);
    expect(state.games.get(activeMpId).status).toBe('playing');

    const bootSwept = await telemetry.reconcileStaleMatchesOnBoot();
    expect(bootSwept).toBe(1);
    expect(state.games.get(activeMpId).status).toBe('abandoned');
    expect(state.games.get(activeMpId).end_reason).toBe('server_restart');
  });

  it('sends bot settings, heartbeats, and recovers unclosed matches from storage', () => {
    vi.useFakeTimers();
    const sent = [];
    const listeners = new Map();
    const docListeners = new Map();
    const ls = new Map();
    const ss = new Map();

    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k) => ls.get(k) ?? null,
        setItem: (k, v) => ls.set(k, String(v)),
        removeItem: (k) => ls.delete(k),
        clear: () => ls.clear()
      },
      sessionStorage: {
        getItem: (k) => ss.get(k) ?? null,
        setItem: (k, v) => ss.set(k, String(v)),
        removeItem: (k) => ss.delete(k),
        clear: () => ss.clear()
      },
      addEventListener: (ev, fn) => listeners.set(ev, fn),
      removeEventListener: (ev, fn) => {
        if (listeners.get(ev) === fn) listeners.delete(ev);
      }
    });
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: (ev, fn) => docListeners.set(ev, fn),
      removeEventListener: (ev, fn) => {
        if (docListeners.get(ev) === fn) docListeners.delete(ev);
      }
    });
    vi.stubGlobal('navigator', {
      sendBeacon: vi.fn((_url, blob) => {
        sent.push({ via: 'beacon', blob });
        return true;
      })
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((_url, init) => {
        sent.push({ via: 'fetch', body: JSON.parse(init.body) });
        return Promise.resolve({ ok: true, status: 204 });
      })
    );

    createBotMatch({
      settings: { roomSize: 4, startingCards: 7, turnTimeout: 0, mistakeMode: 'strict' },
      playerId: 'me',
      playerName: 'Panda',
      playerNameVersion: 3,
      playerAvatar: {},
      onSnapshot: () => {},
      onDelta: () => {},
      onUno: () => {},
      onRejected: () => {}
    });

    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({
      type: 'bot_match_start',
      name: 'Panda',
      nameVersion: 3,
      roomSize: 4,
      settings: expect.objectContaining({ mistakeMode: 'strict', startingCards: 7 })
    });

    vi.advanceTimersByTime(46_000);
    expect(sent).toHaveLength(2);
    expect(sent[1].body.type).toBe('bot_match_ping');

    listeners.get('pagehide')?.();
    stopBotMatch();

    expect(sent).toHaveLength(3);
    expect(sent[2].via).toBe('beacon');

    // simulate unclosed bot match left in localStorage after browser crash
    ls.set(
      'uno:v1:pendingBotMatch',
      JSON.stringify({
        matchId: '77777777-7777-4777-8777-777777777777',
        startedAt: Date.now() - 35_000,
        lastSeenAt: Date.now() - 5_000,
        name: 'Panda',
        nameVersion: 3,
        roomSize: 4,
        settings: { roomSize: 4, mistakeMode: 'free-form', startingCards: 7, turnTimeout: 0, stackDraw: true }
      })
    );
    flushPendingBotMatch();
    expect(sent).toHaveLength(4);
    expect(sent[3].body).toMatchObject({
      type: 'bot_match_end',
      matchId: '77777777-7777-4777-8777-777777777777',
      durationSec: 30,
      finished: false
    });
    expect(ls.has('uno:v1:pendingBotMatch')).toBe(false);

    // deduplicates app_open across reloads in same session
    trackAppOpen({ name: 'Panda', nameVersion: 3 });
    trackAppOpen({ name: 'Panda', nameVersion: 3 });
    expect(sent.filter((s) => s.body?.type === 'app_open')).toHaveLength(1);
  });

  it('logs multiplayer room/match/leave/kick events with host and deletes closed rooms', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const telemetry = createTelemetry({ db, stats, geo: createFakeGeo() });

    let onConnection = null;
    const emitted = [];
    const io = {
      sockets: { sockets: new Map() },
      on(ev, cb) {
        if (ev === 'connection') onConnection = cb;
      },
      to(target) {
        return {
          emit: (ev, payload) => emitted.push({ target, ev, payload }),
          volatile: { emit: () => {} }
        };
      },
      emit() {}
    };
    const rm = createRoomManager();
    const voiceRegistry = createVoiceRoomRegistry();
    const voteManager = createVoteManager({
      onVoteState: () => {},
      onKickPassed: () => {},
      onPenaltyPassed: () => {}
    });

    registerSocketHandlers(io, rm, voteManager, voiceRegistry, null, telemetry);

    const makeSocket = (id, clientId, ip) => {
      const handlers = new Map();
      const sock = {
        id,
        handshake: {
          auth: { clientId },
          address: ip,
          headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/124.0.0.0' }
        },
        join() {},
        leave() {},
        on(ev, cb) {
          handlers.set(ev, cb);
        },
        emit(ev, payload) {
          emitted.push({ target: id, ev, payload });
        },
        disconnect() {},
        trigger(ev, payload) {
          handlers.get(ev)?.(payload);
        }
      };
      io.sockets.sockets.set(id, sock);
      return sock;
    };

    const s1 = makeSocket('sock-1', 'c1', '::ffff:198.51.100.10');
    const s2 = makeSocket('sock-2', 'c2', '::ffff:198.51.100.20');
    onConnection(s1);
    onConnection(s2);

    s1.trigger(EVENTS.ROOM_CREATE, {
      settings: { roomSize: 4 },
      profile: { name: 'Panda', nameVersion: 2 }
    });
    await vi.advanceTimersByTimeAsync(10);
    const [room] = rm.rooms.values();
    s2.trigger(EVENTS.ROOM_JOIN, {
      code: room.code,
      profile: { name: 'Fox', nameVersion: 1 }
    });
    await vi.advanceTimersByTimeAsync(10);
    s2.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);

    vi.advanceTimersByTime(90_000);
    s1.trigger('disconnect');
    s2.trigger('disconnect');
    vi.advanceTimersByTime(15 * 60 * 1000);

    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 30));

    expect(state.logs.map((l) => l.event)).toEqual([
      'room_create',
      'room_join',
      'match_start',
      'match_end'
    ]);
    expect(state.logs[0]).toMatchObject({
      event: 'room_create',
      player: 'Panda',
      ip: '198.51.100.10',
      location: 'Pune, Maharashtra, IN'
    });
    expect(state.logs[1]).toMatchObject({
      event: 'room_join',
      player: 'Fox',
      ip: '198.51.100.20',
      location: 'Singapore, Central Singapore, SG'
    });
    expect(state.logs[3]).toMatchObject({
      event: 'match_end',
      player: 'Panda',
      details: expect.objectContaining({ status: 'abandoned', durationSec: 90, end: 'match_abandoned' })
    });
    expect(applyStatsDelta(undefined, {}).playSec).toBe(0);
    rm.dispose();
  });
});
