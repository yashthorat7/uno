import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS } from '@uno/shared';
import { createBotMatch, stopBotMatch } from '../client/src/game/botMatch.js';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import { buildDailySummary, createStatsUpdater, getStatDate } from '../server/src/statsUpdater.js';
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
    nameHistory: [],
    appEvents: [],
    matches: new Map(),
    rooms: new Map([['ABCDE', { games_played: 0 }]]),
    visitors: new Set(),
    daily: new Map(),
    queries: []
  };

  function ensureDaily(statDate) {
    if (!state.daily.has(statDate)) {
      state.daily.set(statDate, {
        stat_date: statDate,
        app_opens: 0,
        unique_ips: 0,
        unique_clients: 0,
        rooms_created: 0,
        rooms_joined: 0,
        mp_games_started: 0,
        mp_games_finished: 0,
        mp_games_abandoned: 0,
        mp_total_duration_sec: 0,
        mp_max_duration_sec: 0,
        mp_player_sum: 0,
        mp_max_players: 0,
        bot_games_started: 0,
        bot_games_finished: 0,
        bot_games_abandoned: 0,
        bot_total_duration_sec: 0,
        bot_max_duration_sec: 0,
        bot_seat_sum: 0,
        bot_max_seats: 0,
        page_counts: {},
        device_counts: {},
        summary: {}
      });
    }
    return state.daily.get(statDate);
  }

  const db = {
    isDbEnabled: () => true,
    async query(sql, params = []) {
      state.queries.push({ sql, params });

      if (sql.includes('INSERT INTO logs.name_history')) {
        const [clientId, playerName, nameVersion, ipAddress, deviceType, os, browser] = params;
        const exists = state.nameHistory.some(
          (r) => r.client_id === clientId && r.name_version === nameVersion
        );
        if (!exists) {
          state.nameHistory.push({
            client_id: clientId,
            player_name: playerName,
            name_version: nameVersion,
            ip_address: ipAddress,
            device_type: deviceType,
            os,
            browser
          });
        }
        return { rows: [], rowCount: exists ? 0 : 1 };
      }

      if (sql.includes('INSERT INTO logs.app_events')) {
        state.appEvents.push({
          occurred_at: params[0],
          log_date: params[1],
          event_type: params[2],
          client_id: params[3],
          player_name: params[4],
          name_version: params[5],
          ip_address: params[6],
          device_type: params[7],
          os: params[8],
          browser: params[9],
          page: params[10],
          room_code: params[11],
          match_id: params[12],
          details: JSON.parse(params[13])
        });
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO stats.daily_visitors')) {
        const [statDate, kinds, keys] = params;
        let newIps = 0;
        let newClients = 0;
        for (let i = 0; i < kinds.length; i += 1) {
          const composite = `${statDate}|${kinds[i]}|${keys[i]}`;
          if (!state.visitors.has(composite)) {
            state.visitors.add(composite);
            if (kinds[i] === 'ip') newIps += 1;
            if (kinds[i] === 'client') newClients += 1;
          }
        }
        return { rows: [{ new_ips: newIps, new_clients: newClients }], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO stats.daily') && sql.includes('page_counts')) {
        const [statDate, appOpens, newIps, newClients, roomsCreated, roomsJoined, pageKey, deviceKey] =
          params;
        const row = ensureDaily(statDate);
        row.app_opens += appOpens;
        row.unique_ips += newIps;
        row.unique_clients += newClients;
        row.rooms_created += roomsCreated;
        row.rooms_joined += roomsJoined;
        if (pageKey) row.page_counts[pageKey] = (row.page_counts[pageKey] || 0) + 1;
        if (deviceKey) row.device_counts[deviceKey] = (row.device_counts[deviceKey] || 0) + 1;
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO logs.matches')) {
        const [
          matchId,
          roomCode,
          mode,
          creatorClientId,
          creatorName,
          creatorNameVersion,
          creatorIp,
          humanCount,
          totalPlayers,
          maxPlayersReached,
          participantsJson
        ] = params;
        if (state.matches.has(matchId)) return { rows: [], rowCount: 0 };
        state.matches.set(matchId, {
          match_id: matchId,
          room_code: roomCode,
          mode,
          creator_client_id: creatorClientId,
          creator_name: creatorName,
          creator_name_version: creatorNameVersion,
          creator_ip: creatorIp,
          human_count: humanCount,
          total_players: totalPlayers,
          max_players_reached: maxPlayersReached,
          participants: JSON.parse(participantsJson),
          status: 'playing',
          duration_seconds: null,
          meta: {}
        });
        return { rows: [{ match_id: matchId }], rowCount: 1 };
      }

      if (sql.includes('UPDATE logs.matches') && sql.includes('participants')) {
        const [matchId, clientId, nameVersion, snapshotArrJson] = params;
        const row = state.matches.get(matchId);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        const exists = row.participants.some(
          (p) => p.clientId === clientId && (p.nameVersion || 1) === nameVersion
        );
        if (!exists) {
          row.participants.push(...JSON.parse(snapshotArrJson));
          row.max_players_reached = Math.max(row.max_players_reached, row.participants.length);
        }
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE logs.matches') && sql.includes("status = 'abandoned'")) {
        const stale = [];
        for (const row of state.matches.values()) {
          if (row.status === 'playing') {
            row.status = 'abandoned';
            row.duration_seconds = 120;
            row.meta = { ...row.meta, endReason: 'server_restart' };
            stale.push({ ...row });
          }
        }
        return { rows: stale, rowCount: stale.length };
      }

      if (sql.includes('UPDATE logs.matches') && sql.includes('SET status = $2')) {
        const [matchId, status, explicitDuration, metaJson] = params;
        const row = state.matches.get(matchId);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        row.status = status;
        row.duration_seconds = explicitDuration ?? 95;
        row.meta = { ...row.meta, ...JSON.parse(metaJson) };
        return {
          rows: [
            {
              mode: row.mode,
              room_code: row.room_code,
              duration_seconds: row.duration_seconds,
              total_players: row.total_players,
              max_players_reached: row.max_players_reached
            }
          ],
          rowCount: 1
        };
      }

      if (sql.includes('UPDATE public.rooms')) {
        const [code] = params;
        const r = state.rooms.get(code);
        if (!r) return { rows: [], rowCount: 0 };
        r.games_played += 1;
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO stats.daily') && sql.includes('mp_games_started')) {
        const [statDate, mpInc, botInc] = params;
        const row = ensureDaily(statDate);
        row.mp_games_started += mpInc;
        row.bot_games_started += botInc;
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO stats.daily') && sql.includes('mp_games_finished')) {
        const [statDate, mpFin, mpAbn, mpDur, mpPlayers, botFin, botAbn, botDur, botSeats] = params;
        const row = ensureDaily(statDate);
        row.mp_games_finished += mpFin;
        row.mp_games_abandoned += mpAbn;
        row.mp_total_duration_sec += mpDur;
        row.mp_max_duration_sec = Math.max(row.mp_max_duration_sec, mpDur);
        row.mp_player_sum += mpPlayers;
        row.mp_max_players = Math.max(row.mp_max_players, mpPlayers);
        row.bot_games_finished += botFin;
        row.bot_games_abandoned += botAbn;
        row.bot_total_duration_sec += botDur;
        row.bot_max_duration_sec = Math.max(row.bot_max_duration_sec, botDur);
        row.bot_seat_sum += botSeats;
        row.bot_max_seats = Math.max(row.bot_max_seats, botSeats);
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE stats.daily') && sql.includes('SET summary = jsonb_build_object')) {
        const [statDate] = params;
        const row = ensureDaily(statDate);
        row.summary = buildDailySummary(row);
        return { rows: [], rowCount: 1 };
      }

      return { rows: [], rowCount: 0 };
    }
  };

  return { db, state };
}

describe('ethical telemetry, IP/device parsing, and daily stats math', () => {
  afterEach(() => {
    stopBotMatch();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('normalizes IPs and parses coarse deviceType, OS, and browser from User-Agent', () => {
    expect(normalizeIp('::ffff:203.0.113.5')).toBe('203.0.113.5');
    expect(normalizeIp('198.51.100.1, 10.0.0.1')).toBe('198.51.100.1');
    expect(normalizeIp('')).toBeNull();

    expect(
      extractClientMeta({
        headers: {
          'x-forwarded-for': '::ffff:192.0.2.44, 172.16.0.1',
          'user-agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
        }
      })
    ).toEqual({
      ipAddress: '192.0.2.44',
      deviceType: 'mobile',
      os: 'iOS',
      browser: 'Safari'
    });

    expect(
      extractClientMeta({
        ip: '::ffff:10.1.2.3',
        headers: {
          'user-agent':
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
        }
      })
    ).toEqual({
      ipAddress: '10.1.2.3',
      deviceType: 'mobile',
      os: 'Android',
      browser: 'Chrome'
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

  it('validates client telemetry payloads synchronously and buckets stats date by timezone', () => {
    expect(getStatDate(new Date('2026-12-04T20:00:00.000Z'), 'Asia/Kolkata')).toBe('2026-12-05');
    expect(getStatDate(new Date('2026-12-04T20:00:00.000Z'), 'UTC')).toBe('2026-12-04');

    expect(
      sanitizeTelemetryPayload({
        type: 'page_open',
        clientId: 'u_1',
        page: 'lobby',
        roomCode: 'ab123',
        name: 'Panda',
        nameVersion: 2
      })
    ).toEqual({
      type: 'page_open',
      clientId: 'u_1',
      name: 'Panda',
      nameVersion: 2,
      page: 'lobby',
      roomCode: 'AB123'
    });

    expect(sanitizeTelemetryPayload({ type: 'page_open', page: 'admin' })).toBeNull();
    expect(sanitizeTelemetryPayload({ type: 'bot_match_start', matchId: 'not-a-uuid' })).toBeNull();
    expect(
      sanitizeTelemetryPayload({
        type: 'bot_match_end',
        matchId: '11111111-1111-4111-8111-111111111111',
        durationSec: 45,
        finished: true,
        humanWon: true,
        roomSize: 6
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
      humanWon: true
    });
  });

  it('computes daily summary averages, maxes, completion rates, and separates bot vs multiplayer stats', async () => {
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const telemetry = createTelemetry({ db, stats });

    const meta1 = { ipAddress: '1.1.1.1', deviceType: 'mobile', os: 'iOS', browser: 'Safari' };
    const meta2 = { ipAddress: '1.1.1.1', deviceType: 'mobile', os: 'iOS', browser: 'Safari' };
    const meta3 = { ipAddress: '2.2.2.2', deviceType: 'desktop', os: 'Windows', browser: 'Chrome' };

    await telemetry.recordNameVersion({ clientId: 'u1', playerName: 'Panda', nameVersion: 1, meta: meta1 });
    await telemetry.logAppEvent({
      eventType: 'app_open',
      clientId: 'u1',
      playerName: 'Panda',
      nameVersion: 1,
      meta: meta1
    });
    await telemetry.logAppEvent({
      eventType: 'page_open',
      clientId: 'u1',
      playerName: 'Panda',
      nameVersion: 1,
      meta: meta2,
      page: 'home'
    });
    await telemetry.logAppEvent({
      eventType: 'name_change',
      clientId: 'u1',
      playerName: 'Tiger',
      nameVersion: 2,
      meta: meta1
    });
    await telemetry.recordNameVersion({ clientId: 'u1', playerName: 'Tiger', nameVersion: 2, meta: meta1 });

    // historical app_open event keeps original name & version
    expect(state.appEvents[0].player_name).toBe('Panda');
    expect(state.appEvents[0].name_version).toBe(1);
    expect(state.nameHistory.map((n) => [n.player_name, n.name_version])).toEqual([
      ['Panda', 1],
      ['Tiger', 2]
    ]);

    await telemetry.logAppEvent({
      eventType: 'app_open',
      clientId: 'u2',
      playerName: 'Fox',
      nameVersion: 1,
      meta: meta3
    });

    const mpId1 = '11111111-1111-4111-8111-111111111111';
    const mpId2 = '22222222-2222-4222-8222-222222222222';
    const botId1 = '33333333-3333-4333-8333-333333333333';

    await telemetry.recordMatchStart({
      matchId: mpId1,
      roomCode: 'ABCDE',
      mode: 'multiplayer',
      creator: { clientId: 'u1', playerName: 'Tiger', nameVersion: 2, ipAddress: '1.1.1.1' },
      participants: [
        { clientId: 'u1', playerName: 'Tiger', nameVersion: 2 },
        { clientId: 'u2', playerName: 'Fox', nameVersion: 1 }
      ],
      totalPlayers: 2,
      meta: meta1
    });
    await telemetry.recordMatchParticipant({
      matchId: mpId1,
      participant: { clientId: 'u3', playerName: 'Bear', nameVersion: 1, ipAddress: '3.3.3.3' }
    });
    await telemetry.recordMatchEnd({
      matchId: mpId1,
      status: 'finished',
      durationSeconds: 100,
      meta: { winnerCount: 1 }
    });
    // duplicate end must not double-count
    expect(await telemetry.recordMatchEnd({ matchId: mpId1, status: 'abandoned', durationSeconds: 999 })).toBe(
      false
    );

    await telemetry.recordMatchStart({
      matchId: mpId2,
      roomCode: 'ABCDE',
      mode: 'multiplayer',
      creator: { clientId: 'u1', playerName: 'Tiger', nameVersion: 2, ipAddress: '1.1.1.1' },
      participants: [
        { clientId: 'u1', playerName: 'Tiger', nameVersion: 2 },
        { clientId: 'u2', playerName: 'Fox', nameVersion: 1 },
        { clientId: 'u3', playerName: 'Bear', nameVersion: 1 },
        { clientId: 'u4', playerName: 'Wolf', nameVersion: 1 }
      ],
      totalPlayers: 4,
      meta: meta1
    });
    await telemetry.recordMatchEnd({
      matchId: mpId2,
      status: 'abandoned',
      durationSeconds: 200
    });

    await telemetry.recordMatchStart({
      matchId: botId1,
      roomCode: 'BOTS',
      mode: 'bots',
      creator: { clientId: 'u1', playerName: 'Tiger', nameVersion: 2, ipAddress: '1.1.1.1' },
      participants: [{ clientId: 'u1', playerName: 'Tiger', nameVersion: 2 }],
      totalPlayers: 6,
      meta: meta1
    });
    await telemetry.recordMatchEnd({
      matchId: botId1,
      status: 'finished',
      durationSeconds: 75,
      meta: { humanWon: true }
    });

    expect(state.rooms.get('ABCDE').games_played).toBe(2);

    const today = [...state.daily.values()][0];
    expect(today.app_opens).toBe(2);
    expect(today.unique_ips).toBe(2);
    expect(today.unique_clients).toBe(2);
    expect(today.page_counts).toEqual({ home: 1 });
    expect(today.device_counts).toEqual({ mobile: 1, desktop: 1 });

    expect(today.mp_games_started).toBe(2);
    expect(today.mp_games_finished).toBe(1);
    expect(today.mp_games_abandoned).toBe(1);
    expect(today.mp_total_duration_sec).toBe(300);
    expect(today.mp_max_duration_sec).toBe(200);
    expect(today.mp_player_sum).toBe(7);
    expect(today.mp_max_players).toBe(4);

    expect(today.bot_games_started).toBe(1);
    expect(today.bot_games_finished).toBe(1);
    expect(today.bot_games_abandoned).toBe(0);
    expect(today.bot_total_duration_sec).toBe(75);
    expect(today.bot_max_duration_sec).toBe(75);
    expect(today.bot_seat_sum).toBe(6);
    expect(today.bot_max_seats).toBe(6);

    expect(today.summary).toEqual({
      totalGamesStarted: 3,
      totalGamesFinished: 2,
      totalGamesAbandoned: 1,
      mpAvgDurationSec: 150,
      mpAvgPlayers: 3.5,
      mpCompletionRate: 0.5,
      mpMaxDurationSec: 200,
      mpMaxPlayers: 4,
      botAvgDurationSec: 75,
      botAvgSeats: 6,
      botCompletionRate: 1,
      botMaxDurationSec: 75,
      botMaxSeats: 6
    });
  });

  it('reconciles leftover playing matches as abandoned on server boot', async () => {
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const telemetry = createTelemetry({ db, stats });

    await telemetry.recordMatchStart({
      matchId: '44444444-4444-4444-8444-444444444444',
      roomCode: 'BOTS',
      mode: 'bots',
      creator: { clientId: 'u1', playerName: 'Panda', nameVersion: 1 },
      participants: [{ clientId: 'u1', playerName: 'Panda', nameVersion: 1 }],
      totalPlayers: 4
    });

    const reconciled = await telemetry.reconcileStaleMatchesOnBoot();
    expect(reconciled).toBe(1);

    const row = state.matches.get('44444444-4444-4444-8444-444444444444');
    expect(row.status).toBe('abandoned');
    expect(row.meta.endReason).toBe('server_restart');

    const today = [...state.daily.values()][0];
    expect(today.bot_games_abandoned).toBe(1);
    expect(today.bot_total_duration_sec).toBe(120);
  });

  it('fires bot_match_start and single bot_match_end beacon/fetch without delaying botMatch', () => {
    vi.useFakeTimers();
    const sent = [];
    const listeners = new Map();

    vi.stubGlobal('window', {
      localStorage: { getItem: () => null, setItem() {}, removeItem() {}, clear() {} },
      sessionStorage: { getItem: () => null, setItem() {}, removeItem() {}, clear() {} },
      addEventListener: (ev, fn) => listeners.set(ev, fn),
      removeEventListener: (ev, fn) => {
        if (listeners.get(ev) === fn) listeners.delete(ev);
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
      settings: { roomSize: 4, startingCards: 7, turnTimeout: 0 },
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
      roomSize: 4
    });

    vi.advanceTimersByTime(5000);
    listeners.get('pagehide')?.();
    stopBotMatch();

    // pagehide sent beacon once; stopBotMatch must not double-send bot_match_end
    expect(sent).toHaveLength(2);
    expect(sent[1].via).toBe('beacon');
  });

  it('logs multiplayer room and match events in background after emitting in-memory state', async () => {
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const telemetry = createTelemetry({ db, stats });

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
      }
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
    const [room] = rm.rooms.values();
    expect(emitted.some((e) => e.ev === EVENTS.ROOM_STATE)).toBe(true);

    s2.trigger(EVENTS.ROOM_JOIN, {
      code: room.code,
      profile: { name: 'Fox', nameVersion: 1 }
    });
    s2.trigger(EVENTS.ROOM_SET_READY);
    s1.trigger(EVENTS.ROOM_START);
    expect(emitted.some((e) => e.ev === EVENTS.GAME_SNAPSHOT)).toBe(true);

    s1.trigger(EVENTS.ROOM_LEAVE);
    s2.trigger(EVENTS.ROOM_LEAVE);

    // flush background async telemetry tasks
    await new Promise((r) => setTimeout(r, 25));

    const eventTypes = state.appEvents.map((e) => e.event_type);
    expect(eventTypes).toContain('room_create');
    expect(eventTypes).toContain('room_join');
    expect(eventTypes).toContain('match_start');
    expect(eventTypes).toContain('room_leave');
    expect(eventTypes).toContain('match_end');
    expect(state.nameHistory.map((n) => [n.client_id, n.player_name, n.name_version])).toEqual([
      ['c1', 'Panda', 2],
      ['c2', 'Fox', 1]
    ]);
  });
});
