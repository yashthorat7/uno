import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTS } from '@uno/shared';
import { createBotMatch, stopBotMatch } from '../client/src/game/botMatch.js';
import { flushPendingBotMatch, trackAppOpen, trackPageOpen } from '../client/src/net/telemetry.js';
import { createGeoResolver, formatLocationLabel, isPublicIp } from '../server/src/geo.js';
import { createRoomManager } from '../server/src/roomManager.js';
import { registerSocketHandlers } from '../server/src/socketHandlers.js';
import { applyStatsDelta, createStatsUpdater, getStatDate } from '../server/src/statsUpdater.js';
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
    gamePlayers: new Map(),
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

      if (sql.includes('SELECT name, ip, location, device_type, os, browser, pwa FROM players')) {
        const [id] = params;
        const p = state.players.get(id);
        return { rows: p ? [cloneRow(p)] : [], rowCount: p ? 1 : 0 };
      }

      if (sql.includes('SELECT id, name, name_ver, ip, location')) {
        const [id] = params;
        const row = state.players.get(id);
        return { rows: row ? [cloneRow(row)] : [], rowCount: row ? 1 : 0 };
      }

      if (sql.includes('WHERE ip = $1::text OR ips ? $1::text')) {
        const [ip, day] = params;
        let seenEver = false;
        let seenToday = false;
        for (const p of state.players.values()) {
          const ips = Array.isArray(p.ips) ? p.ips : [];
          const dayIps = Array.isArray(p.day_ips) ? p.day_ips : [];
          if (p.ip === ip || ips.includes(ip)) seenEver = true;
          if (p.last_day === day && (p.ip === ip || dayIps.includes(ip))) seenToday = true;
        }
        return { rows: [{ seen_ever: seenEver, seen_today: seenToday }], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO players')) {
        const [
          id,
          lastDay,
          name,
          nameVer,
          opens,
          ip,
          location,
          country,
          tz,
          deviceType,
          os,
          browser,
          screen,
          pwa,
          namesJson,
          ipsJson,
          dayIpsJson,
          metaJson
        ] = params;
        const prev = state.players.get(id);
        state.players.set(id, {
          id,
          last_day: lastDay,
          name,
          name_ver: nameVer,
          opens,
          games: prev?.games || 0,
          finished: prev?.finished || 0,
          abandoned: prev?.abandoned || 0,
          wins: prev?.wins || 0,
          losses: prev?.losses || 0,
          play_sec: prev?.play_sec || 0,
          play_min: prev?.play_min || 0,
          ip: ip || prev?.ip || null,
          location: location || prev?.location || null,
          country: country || prev?.country || null,
          tz: tz || prev?.tz || null,
          device_type: deviceType || prev?.device_type || null,
          os: os || prev?.os || null,
          browser: browser || prev?.browser || null,
          screen: screen || prev?.screen || null,
          pwa: Boolean(prev?.pwa || pwa),
          names: JSON.parse(namesJson),
          ips: JSON.parse(ipsJson),
          day_ips: JSON.parse(dayIpsJson),
          meta: metaJson ? JSON.parse(metaJson) : prev?.meta || null
        });
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE players') && sql.includes('play_sec = play_sec +')) {
        const [id, dur, finInc, abInc, winInc, lossInc] = params;
        const p = state.players.get(id);
        if (!p) return { rows: [], rowCount: 0 };
        p.games = (Number(p.games) || 0) + 1;
        p.finished = (Number(p.finished) || 0) + Number(finInc || 0);
        p.abandoned = (Number(p.abandoned) || 0) + Number(abInc || 0);
        p.wins = (Number(p.wins) || 0) + Number(winInc || 0);
        p.losses = (Number(p.losses) || 0) + Number(lossInc || 0);
        p.play_sec = (Number(p.play_sec) || 0) + Number(dur || 0);
        p.play_min = Math.round((p.play_sec / 60) * 100) / 100;
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO logs')) {
        const [
          event,
          page,
          room,
          player,
          ip,
          location,
          device,
          status,
          durationSec,
          detailsJson,
          matchId,
          playerId
        ] = params;
        state.logs.push({
          id: state.logs.length + 1,
          event,
          page,
          room,
          player,
          ip,
          location,
          device,
          status,
          duration_sec: durationSec,
          details: detailsJson ? JSON.parse(detailsJson) : null,
          match_id: matchId,
          player_id: playerId
        });
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO games') && !sql.includes('INTERVAL')) {
        const [
          id,
          room,
          host,
          otherPlayers,
          seats,
          humans,
          gameMode,
          mistakeMode,
          startingCards,
          turnTimeout,
          voiceCall,
          seatingMode,
          unoRule,
          allowTwins,
          stackPlus2,
          stackPlus4,
          stackPlus4OnPlus2,
          skipAfterDraw,
          playDrawnCard,
          drawUntilPlayable,
          reverseAsSkip2p,
          restrictWild4,
          showTurnRing,
          hostId,
          otherPlayerIds
        ] = params;
        if (state.games.has(id)) return { rows: [], rowCount: 0 };
        const now = new Date();
        state.games.set(id, {
          id,
          room,
          status: 'playing',
          end_reason: null,
          duration_sec: 0,
          host,
          other_players: otherPlayers,
          seats,
          humans,
          winner: null,
          human_won: null,
          winner_rank: null,
          podium: null,
          game_mode: gameMode,
          mistake_mode: mistakeMode,
          starting_cards: startingCards,
          turn_timeout: turnTimeout,
          voice_call: voiceCall,
          seating_mode: seatingMode,
          uno_rule: unoRule,
          allow_twins: allowTwins,
          stack_plus2: stackPlus2,
          stack_plus4: stackPlus4,
          stack_plus4_on_plus2: stackPlus4OnPlus2,
          skip_after_draw: skipAfterDraw,
          play_drawn_card: playDrawnCard,
          draw_until_playable: drawUntilPlayable,
          reverse_as_skip_2p: reverseAsSkip2p,
          restrict_wild4: restrictWild4,
          show_turn_ring: showTurnRing,
          host_id: hostId,
          other_player_ids: otherPlayerIds,
          started_at: now,
          last_seen_at: now,
          ended_at: null
        });
        return { rows: [{ id }], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO games') && sql.includes('INTERVAL')) {
        const [
          id,
          status,
          endReason,
          dur,
          host,
          seats,
          winner,
          humanWon,
          winnerRank,
          podiumJson,
          gameMode,
          mistakeMode,
          startingCards,
          turnTimeout,
          voiceCall,
          seatingMode,
          unoRule,
          allowTwins,
          stackPlus2,
          stackPlus4,
          stackPlus4OnPlus2,
          skipAfterDraw,
          playDrawnCard,
          drawUntilPlayable,
          reverseAsSkip2p,
          restrictWild4,
          showTurnRing,
          hostId
        ] = params;
        if (state.games.has(id)) return { rows: [], rowCount: 0 };
        const now = new Date();
        const row = {
          id,
          room: 'BOTS',
          status,
          end_reason: endReason,
          duration_sec: Number(dur) || 0,
          host,
          other_players: null,
          seats,
          humans: 1,
          winner,
          human_won: humanWon,
          winner_rank: winnerRank,
          podium: podiumJson ? JSON.parse(podiumJson) : null,
          game_mode: gameMode,
          mistake_mode: mistakeMode,
          starting_cards: startingCards,
          turn_timeout: turnTimeout,
          voice_call: voiceCall,
          seating_mode: seatingMode,
          uno_rule: unoRule,
          allow_twins: allowTwins,
          stack_plus2: stackPlus2,
          stack_plus4: stackPlus4,
          stack_plus4_on_plus2: stackPlus4OnPlus2,
          skip_after_draw: skipAfterDraw,
          play_drawn_card: playDrawnCard,
          draw_until_playable: drawUntilPlayable,
          reverse_as_skip_2p: reverseAsSkip2p,
          restrict_wild4: restrictWild4,
          show_turn_ring: showTurnRing,
          host_id: hostId,
          other_player_ids: null,
          started_at: new Date(now.getTime() - (Number(dur) || 0) * 1000),
          last_seen_at: now,
          ended_at: now
        };
        state.games.set(id, row);
        return { rows: [cloneRow(row)], rowCount: 1 };
      }

      if (sql.includes('INSERT INTO game_players')) {
        let row;
        if (params.length === 10) {
          const [joinedAt, leftAt, playerName, isHost, outcome, won, rank, playSec, gameId, playerId] =
            params;
          row = {
            joined_at: new Date(joinedAt),
            left_at: leftAt ? new Date(leftAt) : null,
            room: 'BOTS',
            player_name: playerName,
            is_host: isHost,
            outcome,
            won,
            rank,
            play_sec: playSec,
            game_id: gameId,
            player_id: playerId
          };
        } else {
          const [room, playerName, isHost, gameId, playerId] = params;
          row = {
            joined_at: new Date(),
            left_at: null,
            room,
            player_name: playerName,
            is_host: isHost,
            outcome: 'playing',
            won: false,
            rank: null,
            play_sec: 0,
            game_id: gameId,
            player_id: playerId
          };
        }
        const key = `${row.game_id}:${row.player_id}`;
        if (!state.gamePlayers.has(key)) {
          state.gamePlayers.set(key, row);
        } else if (sql.includes('ON CONFLICT (game_id, player_id) DO UPDATE')) {
          const cur = state.gamePlayers.get(key);
          cur.player_name = row.player_name;
          cur.left_at = null;
          if (cur.outcome === 'left') cur.outcome = 'playing';
        }
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE game_players') && sql.includes('SET outcome = $3::text')) {
        const [gameId, playerId, outcome, won, rank, explicitDur] = params;
        const gp = state.gamePlayers.get(`${gameId}:${playerId}`);
        if (!gp || gp.outcome !== 'playing') return { rows: [], rowCount: 0 };
        gp.outcome = outcome;
        gp.won = won;
        if (rank !== null && rank !== undefined) gp.rank = rank;
        gp.left_at = new Date();
        gp.play_sec =
          explicitDur !== null && explicitDur !== undefined
            ? explicitDur
            : Math.max(0, Math.round((gp.left_at.getTime() - gp.joined_at.getTime()) / 1000));
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE game_players') && sql.includes("outcome = 'abandoned'")) {
        const [gameId, leftAtIso] = params;
        const leftAt = new Date(leftAtIso);
        for (const gp of state.gamePlayers.values()) {
          if (gp.game_id !== gameId || gp.outcome !== 'playing') continue;
          gp.outcome = 'abandoned';
          gp.won = false;
          gp.left_at = leftAt;
          gp.play_sec = Math.max(0, Math.round((leftAt.getTime() - gp.joined_at.getTime()) / 1000));
        }
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes("SELECT player_id, joined_at FROM game_players WHERE game_id = $1::uuid AND outcome = 'playing'")) {
        const [gameId] = params;
        const rows = [...state.gamePlayers.values()]
          .filter((gp) => gp.game_id === gameId && gp.outcome === 'playing')
          .map((gp) => ({ player_id: gp.player_id, joined_at: gp.joined_at }));
        return { rows, rowCount: rows.length };
      }

      if (sql.includes('SELECT player_id, outcome, won, play_sec FROM game_players WHERE game_id = $1::uuid')) {
        const [gameId] = params;
        const rows = [...state.gamePlayers.values()]
          .filter((gp) => gp.game_id === gameId)
          .map((gp) => ({
            player_id: gp.player_id,
            outcome: gp.outcome,
            won: gp.won,
            play_sec: gp.play_sec
          }));
        return { rows, rowCount: rows.length };
      }

      if (sql.includes('SELECT id FROM games WHERE id = $1::uuid')) {
        const [id] = params;
        const row = state.games.get(id);
        return { rows: row ? [{ id: row.id }] : [], rowCount: row ? 1 : 0 };
      }

      if (sql.includes('SELECT room, host, host_id, seats FROM games')) {
        const [id] = params;
        const row = state.games.get(id);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        return { rows: [cloneRow(row)], rowCount: 1 };
      }

      if (sql.includes('SELECT room, host_id, other_players, other_player_ids, seats, humans FROM games')) {
        const [id] = params;
        const row = state.games.get(id);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        return { rows: [cloneRow(row)], rowCount: 1 };
      }

      if (sql.includes('UPDATE games SET last_seen_at = NOW()')) {
        const [id] = params;
        const row = state.games.get(id);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        row.last_seen_at = new Date();
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('UPDATE games') && sql.includes('SET other_players = $2::text')) {
        const [id, otherPlayers, otherPlayerIds, humans, seats] = params;
        const row = state.games.get(id);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        row.other_players = otherPlayers;
        row.other_player_ids = otherPlayerIds;
        row.humans = humans;
        row.seats = seats;
        row.last_seen_at = new Date();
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
          row.human_won = false;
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
        const [id, status, endReason, explicitDuration, winner, humanWon, winnerRank, podiumJson] =
          params;
        const row = state.games.get(id);
        if (!row || row.status !== 'playing') return { rows: [], rowCount: 0 };
        row.status = status;
        row.end_reason = endReason;
        row.duration_sec = explicitDuration ?? 95;
        row.winner = winner;
        row.human_won = humanWon;
        row.winner_rank = winnerRank;
        row.podium = podiumJson ? JSON.parse(podiumJson) : null;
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
            pwa_opens: 0,
            unique_players: 0,
            unique_ips: 0,
            rooms_created: 0,
            rooms_joined: 0,
            started: 0,
            games: 0,
            finished: 0,
            abandoned: 0,
            room_games: 0,
            bot_games: 0,
            human_wins: 0,
            play_sec: 0,
            play_min: 0,
            avg_sec: 0,
            max_sec: 0,
            seat_sum: 0,
            avg_seats: 0,
            max_seats: 0,
            mobile_opens: 0,
            desktop_opens: 0,
            countries: {},
            settings: {}
          });
        }
        return { rows: [], rowCount: 1 };
      }

      if (sql.includes('FROM stats WHERE day = $1::text FOR UPDATE')) {
        const [day] = params;
        const row = state.stats.get(day);
        return { rows: row ? [cloneRow(row)] : [], rowCount: row ? 1 : 0 };
      }

      if (sql.includes('UPDATE stats')) {
        const [
          day,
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
          maxSec,
          seatSum,
          maxSeats,
          mobileOpens,
          desktopOpens,
          countriesJson,
          settingsJson
        ] = params;
        const row = state.stats.get(day);
        if (!row) return { rows: [], rowCount: 0 };
        Object.assign(row, {
          opens,
          pwa_opens: pwaOpens,
          unique_players: uniquePlayers,
          unique_ips: uniqueIps,
          rooms_created: roomsCreated,
          rooms_joined: roomsJoined,
          started,
          games,
          finished,
          abandoned,
          room_games: roomGames,
          bot_games: botGames,
          human_wins: humanWins,
          play_sec: playSec,
          play_min: Math.round((playSec / 60) * 100) / 100,
          avg_sec: games > 0 ? Math.round((playSec / games) * 100) / 100 : 0,
          max_sec: maxSec,
          seat_sum: seatSum,
          avg_seats: games > 0 ? Math.round((seatSum / games) * 100) / 100 : 0,
          max_seats: maxSeats,
          mobile_opens: mobileOpens,
          desktop_opens: desktopOpens,
          countries: JSON.parse(countriesJson),
          settings: JSON.parse(settingsJson)
        });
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

describe('geo lookup, flat schema logs/games/players/stats, and per-player durations', () => {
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
  });

  it('resolves, caches, and falls back IP geolocation cleanly', async () => {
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

  it('validates page_open, app_open, full rule settings, and bot payloads', () => {
    expect(getStatDate(new Date('2026-12-04T20:00:00.000Z'), 'Asia/Kolkata')).toBe('2026-12-05');
    expect(getStatDate(new Date('2026-12-04T20:00:00.000Z'), 'UTC')).toBe('2026-12-04');

    expect(
      sanitizeTelemetryPayload({
        type: 'app_open',
        clientId: 'u_1',
        name: 'Panda',
        nameVersion: 2,
        page: '/',
        tz: 'Asia/Kolkata',
        screen: '390x844',
        pwa: true
      })
    ).toEqual({
      type: 'app_open',
      clientId: 'u_1',
      name: 'Panda',
      nameVersion: 2,
      page: '/',
      tz: 'Asia/Kolkata',
      screen: '390x844',
      pwa: true
    });

    expect(
      sanitizeTelemetryPayload({
        type: 'page_open',
        clientId: 'u_1',
        name: 'Panda',
        page: '/game',
        room: 'bots'
      })
    ).toEqual({
      type: 'page_open',
      clientId: 'u_1',
      name: 'Panda',
      nameVersion: 1,
      page: '/game',
      room: 'BOTS'
    });
    expect(sanitizeTelemetryPayload({ type: 'page_open', page: '/unknown' })).toBeNull();
    expect(sanitizeTelemetryPayload({ type: 'bot_match_start', matchId: 'not-a-uuid' })).toBeNull();

    const botEnd = sanitizeTelemetryPayload({
      type: 'bot_match_end',
      matchId: '11111111-1111-4111-8111-111111111111',
      durationSec: 45,
      finished: true,
      humanWon: true,
      rank: 1,
      roomSize: 6,
      settings: {
        mistakeMode: 'strict',
        startingCards: 10,
        turnTimeout: 30,
        stackDraw: false,
        allowTwins: true
      }
    });
    expect(botEnd.settings).toMatchObject({
      roomSize: 6,
      gameMode: 'custom',
      mistakeMode: 'strict',
      startingCards: 10,
      turnTimeout: 30,
      voiceCall: false,
      stackPlus2: false,
      stackPlus4: false
    });
  });

  it('tracks flat players, games, game_players, page_open logs, and flat stats', async () => {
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

    await telemetry.handleClientTelemetry(
      { type: 'app_open', clientId: 'u1', name: 'Panda', nameVersion: 1, page: '/' },
      meta1
    );
    await telemetry.handleClientTelemetry(
      { type: 'page_open', clientId: 'u1', name: 'Panda', nameVersion: 1, page: '/bots', room: 'BOTS' },
      meta1
    );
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
    expect(p1.names).toEqual({ 1: 'Panda', 2: 'Tiger' });
    expect(p1.ips).toEqual(['203.0.113.5', '198.51.100.10']);
    expect(p1.location).toBe('Pune, Maharashtra, IN');
    expect(p1.country).toBe('IN');
    expect(p1.device_type).toBe('mobile');
    expect(p1.pwa).toBe(true);

    expect(state.logs[0]).toMatchObject({
      event: 'app_open',
      page: '/',
      room: null,
      player: 'Panda',
      ip: '203.0.113.5',
      location: 'Pune, Maharashtra, IN',
      status: 'pwa'
    });
    expect(state.logs[1]).toMatchObject({
      event: 'page_open',
      page: '/bots',
      room: 'BOTS',
      player: 'Panda'
    });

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
    await telemetry.recordPlayerMatchFinish({
      matchId: mpId1,
      playerId: 'u1',
      outcome: 'won',
      rank: 1,
      won: true
    });
    await telemetry.recordMatchEnd({
      matchId: mpId1,
      status: 'finished',
      durationSeconds: 100,
      endReason: 'podium',
      winners: [
        { id: 'u1', name: 'Tiger', rank: 1 },
        { id: 'u2', name: 'Fox', rank: 2 },
        { id: 'u3', name: 'Bear', rank: 3 }
      ],
      actor: { id: 'u1', name: 'Tiger' },
      meta: meta1
    });

    const g1 = state.games.get(mpId1);
    expect(g1.host).toBe('Tiger');
    expect(g1.host_id).toBe('u1');
    expect(g1.other_players).toBe('Fox, Bear');
    expect(g1.other_player_ids).toBe('u2, u3');
    expect(g1.room).toBe('ABCDE');
    expect(g1.winner).toBe('Tiger');
    expect(g1.human_won).toBe(true);
    expect(g1.winner_rank).toBe(1);
    expect(g1.end_reason).toBe('podium');
    expect(g1.seating_mode).toBe('manual');
    expect(g1.voice_call).toBe(true);

    expect(state.gamePlayers.get(`${mpId1}:u1`)).toMatchObject({
      player_name: 'Tiger',
      is_host: true,
      outcome: 'won',
      won: true,
      rank: 1
    });
    expect(state.gamePlayers.get(`${mpId1}:u2`)).toMatchObject({
      player_name: 'Fox',
      is_host: false,
      outcome: 'lost',
      won: false,
      rank: 2,
      play_sec: 100
    });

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
    expect(gBot.room).toBe('BOTS');
    expect(gBot.host).toBe('Tiger');
    expect(gBot.winner).toBe('Tiger');
    expect(gBot.winner_rank).toBe(1);
    expect(gBot.human_won).toBe(true);
    expect(gBot.mistake_mode).toBe('full-freedom');
    expect(gBot.starting_cards).toBe(5);

    expect(state.rooms.get('ABCDE').games).toBe(1);
    expect(state.players.get('u1')).toMatchObject({
      games: 3,
      finished: 2,
      abandoned: 1,
      wins: 2,
      losses: 0
    });

    const today = [...state.stats.values()].find((r) => r.day !== 'total');
    const total = state.stats.get('total');
    for (const row of [today, total]) {
      expect(row).toMatchObject({
        opens: 2,
        pwa_opens: 1,
        unique_players: 2,
        unique_ips: 3,
        started: 3,
        games: 3,
        finished: 2,
        abandoned: 1,
        room_games: 2,
        bot_games: 1,
        human_wins: 1,
        play_sec: 375,
        play_min: 6.25,
        avg_sec: 125,
        max_sec: 200,
        seat_sum: 13,
        max_seats: 6,
        mobile_opens: 1,
        desktop_opens: 1,
        countries: { IN: 1, SG: 1 }
      });
    }
  });

  it('recovers bot match settings and backfills IP/location on stale match sweeps', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const telemetry = createTelemetry({ db, stats, geo: createFakeGeo() });

    await telemetry.recordPlayerEvent({
      eventType: 'app_open',
      clientId: 'u1',
      playerName: 'Panda',
      nameVersion: 1,
      meta: { ipAddress: '203.0.113.5', deviceType: 'mobile', os: 'iOS', browser: 'Safari' }
    });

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
        settings: {
          roomSize: 4,
          mistakeMode: 'free-form',
          startingCards: 7,
          turnTimeout: 0,
          stackDraw: true
        }
      },
      { ipAddress: '203.0.113.5', deviceType: 'mobile', os: 'iOS', browser: 'Safari' }
    );

    expect(state.games.get(missingStartId)).toMatchObject({
      room: 'BOTS',
      host: 'Panda',
      status: 'finished',
      winner: 'Panda',
      human_won: true,
      winner_rank: 1,
      duration_sec: 180
    });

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
    vi.advanceTimersByTime(5 * 60 * 1000);

    const swept = await telemetry.reconcileStaleMatches({
      maxIdleMs: 4 * 60 * 1000,
      activeMatchIds: [activeMpId]
    });

    expect(swept).toBe(1);
    expect(state.games.get(botId).status).toBe('abandoned');
    expect(state.games.get(botId).duration_sec).toBe(90);
    expect(state.logs.at(-1)).toMatchObject({
      event: 'bot_end',
      page: '/game',
      room: 'BOTS',
      ip: '203.0.113.5',
      location: 'Pune, Maharashtra, IN',
      status: 'abandoned (idle_timeout)'
    });

    const bootSwept = await telemetry.reconcileStaleMatchesOnBoot();
    expect(bootSwept).toBe(1);
    expect(state.games.get(activeMpId).end_reason).toBe('server_restart');
  });

  it('sends page_open, bot settings, heartbeats, and recovers unclosed matches', () => {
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
    vi.advanceTimersByTime(46_000);
    expect(sent).toHaveLength(2);
    expect(sent[1].body.type).toBe('bot_match_ping');

    listeners.get('pagehide')?.();
    stopBotMatch();
    expect(sent[2].via).toBe('beacon');

    ls.set(
      'uno:v1:pendingBotMatch',
      JSON.stringify({
        matchId: '77777777-7777-4777-8777-777777777777',
        startedAt: Date.now() - 35_000,
        lastSeenAt: Date.now() - 5_000,
        name: 'Panda',
        nameVersion: 3,
        roomSize: 4,
        settings: {
          roomSize: 4,
          mistakeMode: 'free-form',
          startingCards: 7,
          turnTimeout: 0,
          stackDraw: true
        }
      })
    );
    flushPendingBotMatch();
    expect(sent[3].body).toMatchObject({
      type: 'bot_match_end',
      matchId: '77777777-7777-4777-8777-777777777777',
      durationSec: 30,
      finished: false
    });

    trackAppOpen({ name: 'Panda', nameVersion: 3, page: '/' });
    trackAppOpen({ name: 'Panda', nameVersion: 3, page: '/' });
    trackPageOpen({ page: '/', name: 'Panda', nameVersion: 3 });
    trackPageOpen({ page: '/bots', room: 'BOTS', name: 'Panda', nameVersion: 3 });
    expect(sent.filter((s) => s.body?.type === 'app_open')).toHaveLength(1);
    expect(sent.filter((s) => s.body?.type === 'page_open')).toHaveLength(1);
    expect(sent.at(-1).body).toMatchObject({ type: 'page_open', page: '/bots', room: 'BOTS' });
  });

  it('logs multiplayer room/match/leave/kick events cleanly', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { db, state } = createFakeDb();
    const stats = createStatsUpdater({ db, getStatsTz: () => 'UTC' });
    const telemetry = createTelemetry({ db, stats, geo: createFakeGeo() });

    let onConnection = null;
    const io = {
      sockets: { sockets: new Map() },
      on(ev, cb) {
        if (ev === 'connection') onConnection = cb;
      },
      to() {
        return {
          emit() {},
          volatile: { emit() {} }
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
        emit() {},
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
      page: '/lobby',
      room: room.code,
      player: 'Panda',
      ip: '198.51.100.10',
      location: 'Pune, Maharashtra, IN'
    });
    expect(state.logs[3]).toMatchObject({
      event: 'match_end',
      page: '/game',
      room: room.code,
      player: 'Panda',
      status: 'abandoned (match_abandoned)',
      duration_sec: 90
    });
    expect(applyStatsDelta(undefined, {}).playSec).toBe(0);
    rm.dispose();
  });

  it('prevents unhandled rejections when locked player telemetry queries fail', async () => {
    const rejections = [];
    const onUnhandled = (err) => rejections.push(err);
    process.on('unhandledRejection', onUnhandled);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    try {
      const brokenDb = {
        isDbEnabled: () => true,
        query: vi.fn(async () => {
          throw new Error('column "data" does not exist');
        })
      };
      const tel = createTelemetry({ db: brokenDb, geo: createFakeGeo() });
      await tel.handleClientTelemetry({
        type: 'app_open',
        clientId: 'c1',
        name: 'Panda',
        nameVersion: 1
      });
      await new Promise((r) => setTimeout(r, 15));
      expect(rejections).toHaveLength(0);
      expect(stderrSpy).toHaveBeenCalledWith(
        expect.stringContaining('column "data" does not exist')
      );
    } finally {
      process.off('unhandledRejection', onUnhandled);
      stderrSpy.mockRestore();
    }
  });
});
