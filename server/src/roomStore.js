import { DEFAULT_ROOM_SETTINGS, LIMITS, normalizeRoomCode, sanitizeRoomSettings } from '@uno/shared';
import * as defaultDb from './db.js';
import { extractCompactSettings } from './telemetry/payloadSanitizer.js';

const VALID_STATUSES = new Set(['empty', 'lobby', 'playing']);
const HYDRATE_TIMEOUT_MS = 5000;

function resolveStatus(status) {
  return VALID_STATUSES.has(status) ? status : 'empty';
}

export function getRoomPublicStatus(room) {
  if (!room || !Array.isArray(room.seats) || room.seats.length === 0) return 'empty';
  return room.status === 'playing' ? 'playing' : 'lobby';
}

function summarizeRoomPlayers(room) {
  const seats = Array.isArray(room?.seats) ? room.seats : [];
  if (seats.length === 0) return { host: null, hostId: null, players: null, playerIds: null };
  const hostSeat = seats.find((s) => s.id === room.hostId) || seats[0];
  return {
    host: hostSeat?.name || null,
    hostId: hostSeat?.id || null,
    players: seats.map((s) => s.name).filter(Boolean).join(', ') || null,
    playerIds: seats.map((s) => s.id).filter(Boolean).join(', ') || null
  };
}

function rowToRoomSettings(row = {}) {
  const raw = {};
  const map = {
    room_size: 'roomSize',
    game_mode: 'gameMode',
    mistake_mode: 'mistakeMode',
    starting_cards: 'startingCards',
    turn_timeout: 'turnTimeout',
    voice_call: 'voiceCall',
    seating_mode: 'seatingMode',
    uno_rule: 'unoRule',
    allow_twins: 'allowTwins',
    stack_plus2: 'stackPlus2',
    stack_plus4: 'stackPlus4',
    stack_plus4_on_plus2: 'stackPlus4OnPlus2',
    skip_after_draw: 'skipAfterDrawPenalty',
    play_drawn_card: 'playDrawnCard',
    draw_until_playable: 'drawUntilPlayable',
    reverse_as_skip_2p: 'reverseAsSkipInTwo',
    restrict_wild4: 'restrictWild4',
    show_turn_ring: 'showTurnRing'
  };
  for (const [col, key] of Object.entries(map)) {
    if (row[col] !== null && row[col] !== undefined) raw[key] = row[col];
  }
  return sanitizeRoomSettings(raw, DEFAULT_ROOM_SETTINGS);
}

export function createRoomStore({ db = defaultDb } = {}) {
  async function saveRoom(room) {
    if (!db.isDbEnabled() || !room?.code) return false;
    const code = normalizeRoomCode(room.code);
    if (!code) return false;

    const createdAt = Number.isFinite(room.createdAt) ? room.createdAt : Date.now();
    const updatedAt = Number.isFinite(room.lastActiveAt) ? room.lastActiveAt : createdAt;
    const expiresAt = Number.isFinite(room.expiresAt) ? room.expiresAt : createdAt + LIMITS.ROOM_TTL_MS;
    const p = summarizeRoomPlayers(room);
    const s = extractCompactSettings(room.settings || DEFAULT_ROOM_SETTINGS, code);

    await db.query(
      `INSERT INTO rooms (
         updated_at, created_at, expires_at, code, status, host, players, games,
         room_size, game_mode, mistake_mode, starting_cards, turn_timeout, voice_call, seating_mode,
         uno_rule, allow_twins, stack_plus2, stack_plus4, stack_plus4_on_plus2,
         skip_after_draw, play_drawn_card, draw_until_playable, reverse_as_skip_2p,
         restrict_wild4, show_turn_ring, host_id, player_ids
       ) VALUES (
         $1::timestamptz, $2::timestamptz, $3::timestamptz, $4::text, $5::text, $6::text, $7::text, 0,
         $8::integer, $9::text, $10::text, $11::integer, $12::integer, $13::boolean, $14::text,
         $15::boolean, $16::boolean, $17::boolean, $18::boolean, $19::boolean,
         $20::boolean, $21::boolean, $22::boolean, $23::boolean,
         $24::boolean, $25::boolean, $26::text, $27::text
       ) ON CONFLICT (code) DO NOTHING;`,
      [
        new Date(updatedAt).toISOString(),
        new Date(createdAt).toISOString(),
        new Date(expiresAt).toISOString(),
        code,
        getRoomPublicStatus(room),
        p.host,
        p.players,
        s.roomSize ?? null,
        s.gameMode ?? null,
        s.mistakeMode ?? null,
        s.startingCards ?? null,
        s.turnTimeout ?? null,
        s.voiceCall ?? null,
        s.seatingMode ?? null,
        s.unoRule ?? null,
        s.allowTwins ?? null,
        s.stackPlus2 ?? null,
        s.stackPlus4 ?? null,
        s.stackPlus4OnPlus2 ?? null,
        s.skipAfterDrawPenalty ?? null,
        s.playDrawnCard ?? null,
        s.drawUntilPlayable ?? null,
        s.reverseAsSkipInTwo ?? null,
        s.restrictWild4 ?? null,
        s.showTurnRing ?? null,
        p.hostId,
        p.playerIds
      ]
    );
    return true;
  }

  async function touchRoom(
    code,
    status,
    { incrementGames = false, settings = null, lastActiveAt = null, room = null } = {}
  ) {
    if (!db.isDbEnabled() || !code) return false;
    const cleanCode = normalizeRoomCode(code);
    if (!cleanCode) return false;

    const activeIso = Number.isFinite(lastActiveAt) ? new Date(lastActiveAt).toISOString() : null;
    const s = settings ? extractCompactSettings(settings, cleanCode) : null;
    const p = room ? summarizeRoomPlayers(room) : null;

    await db.query(
      `UPDATE rooms
       SET updated_at = COALESCE($3::timestamptz, NOW()),
           status = $2::text,
           games = games + $4::integer,
           host = COALESCE($5::text, host),
           players = CASE WHEN $6::boolean THEN $7::text ELSE players END,
           host_id = COALESCE($8::text, host_id),
           player_ids = CASE WHEN $6::boolean THEN $9::text ELSE player_ids END,
           room_size = COALESCE($10::integer, room_size),
           game_mode = COALESCE($11::text, game_mode),
           mistake_mode = COALESCE($12::text, mistake_mode),
           starting_cards = COALESCE($13::integer, starting_cards),
           turn_timeout = COALESCE($14::integer, turn_timeout),
           voice_call = COALESCE($15::boolean, voice_call),
           seating_mode = COALESCE($16::text, seating_mode),
           uno_rule = COALESCE($17::boolean, uno_rule),
           allow_twins = COALESCE($18::boolean, allow_twins),
           stack_plus2 = COALESCE($19::boolean, stack_plus2),
           stack_plus4 = COALESCE($20::boolean, stack_plus4),
           stack_plus4_on_plus2 = COALESCE($21::boolean, stack_plus4_on_plus2),
           skip_after_draw = COALESCE($22::boolean, skip_after_draw),
           play_drawn_card = COALESCE($23::boolean, play_drawn_card),
           draw_until_playable = COALESCE($24::boolean, draw_until_playable),
           reverse_as_skip_2p = COALESCE($25::boolean, reverse_as_skip_2p),
           restrict_wild4 = COALESCE($26::boolean, restrict_wild4),
           show_turn_ring = COALESCE($27::boolean, show_turn_ring)
       WHERE code = $1::text;`,
      [
        cleanCode,
        resolveStatus(status),
        activeIso,
        incrementGames ? 1 : 0,
        p?.host ?? null,
        Boolean(room),
        p?.players ?? null,
        p?.hostId ?? null,
        p?.playerIds ?? null,
        s?.roomSize ?? null,
        s?.gameMode ?? null,
        s?.mistakeMode ?? null,
        s?.startingCards ?? null,
        s?.turnTimeout ?? null,
        s?.voiceCall ?? null,
        s?.seatingMode ?? null,
        s?.unoRule ?? null,
        s?.allowTwins ?? null,
        s?.stackPlus2 ?? null,
        s?.stackPlus4 ?? null,
        s?.stackPlus4OnPlus2 ?? null,
        s?.skipAfterDrawPenalty ?? null,
        s?.playDrawnCard ?? null,
        s?.drawUntilPlayable ?? null,
        s?.reverseAsSkipInTwo ?? null,
        s?.restrictWild4 ?? null,
        s?.showTurnRing ?? null
      ]
    );
    return true;
  }

  async function deleteExpiredRooms() {
    if (!db.isDbEnabled()) return 0;
    const res = await db.query('DELETE FROM rooms WHERE expires_at <= NOW();');
    return res?.rowCount || 0;
  }

  async function deleteRoom(code) {
    if (!db.isDbEnabled() || !code) return false;
    const cleanCode = normalizeRoomCode(code);
    if (!cleanCode) return false;
    await db.query('DELETE FROM rooms WHERE code = $1::text;', [cleanCode]);
    return true;
  }

  async function hydrateActiveRooms(roomManager, { timeoutMs = HYDRATE_TIMEOUT_MS } = {}) {
    if (!db.isDbEnabled() || !roomManager?.hydrateRoom) return 0;
    let timer = null;
    try {
      const rows = await Promise.race([
        (async () => {
          await deleteExpiredRooms();
          const res = await db.query(
            `SELECT code, created_at, updated_at, expires_at,
                    room_size, game_mode, mistake_mode, starting_cards, turn_timeout, voice_call, seating_mode,
                    uno_rule, allow_twins, stack_plus2, stack_plus4, stack_plus4_on_plus2,
                    skip_after_draw, play_drawn_card, draw_until_playable, reverse_as_skip_2p,
                    restrict_wild4, show_turn_ring
             FROM rooms
             WHERE expires_at > NOW()
             ORDER BY updated_at DESC;`
          );
          return res?.rows || [];
        })(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Room hydration timed out')), timeoutMs);
          timer.unref?.();
        })
      ]);

      let loaded = 0;
      for (const row of rows) {
        const hydrated = {
          ...row,
          settings: row.settings || rowToRoomSettings(row)
        };
        if (roomManager.hydrateRoom(hydrated)) loaded += 1;
      }
      return loaded;
    } catch (err) {
      process.stderr.write(`[rooms] hydrate skipped: ${err?.message || err}\n`);
      return 0;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return {
    saveRoom,
    touchRoom,
    deleteRoom,
    deleteExpiredRooms,
    hydrateActiveRooms
  };
}

const defaultRoomStore = createRoomStore();

export const { saveRoom, touchRoom, deleteRoom, deleteExpiredRooms, hydrateActiveRooms } =
  defaultRoomStore;
