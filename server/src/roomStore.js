import { LIMITS, clampInt, normalizeRoomCode, sanitizePlayerName } from '@uno/shared';
import * as defaultDb from './db.js';

const VALID_STATUSES = new Set(['empty', 'lobby', 'playing']);
const HYDRATE_TIMEOUT_MS = 5000;

function resolveStatus(status) {
  return VALID_STATUSES.has(status) ? status : 'empty';
}

export function getRoomPublicStatus(room) {
  if (!room || !Array.isArray(room.seats) || room.seats.length === 0) return 'empty';
  return room.status === 'playing' ? 'playing' : 'lobby';
}

export function createRoomStore({ db = defaultDb } = {}) {
  async function saveRoom(room, creatorMeta = {}) {
    if (!db.isDbEnabled() || !room?.code) return false;
    const code = normalizeRoomCode(room.code);
    if (!code) return false;

    const creatorSeat = room.seats?.find((s) => s.id === room.creatorId) || room.seats?.[0] || null;
    const createdAt = Number.isFinite(room.createdAt) ? room.createdAt : Date.now();
    const lastActiveAt = Number.isFinite(room.lastActiveAt) ? room.lastActiveAt : createdAt;
    const expiresAt = Number.isFinite(room.expiresAt) ? room.expiresAt : createdAt + LIMITS.ROOM_TTL_MS;

    await db.query(
      `INSERT INTO public.rooms (
         code, settings, games_played, last_status,
         created_by_client_id, created_by_name, created_by_name_version, created_by_ip,
         created_at, last_active_at, expires_at
       )
       VALUES ($1, $2::jsonb, 0, $3, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10::timestamptz)
       ON CONFLICT (code) DO NOTHING;`,
      [
        code,
        JSON.stringify(room.settings || {}),
        getRoomPublicStatus(room),
        room.creatorId || null,
        creatorSeat?.name ? sanitizePlayerName(creatorSeat.name, '') || null : null,
        clampInt(creatorSeat?.nameVersion, 1, 1_000_000, 1),
        creatorMeta?.ipAddress || null,
        new Date(createdAt).toISOString(),
        new Date(lastActiveAt).toISOString(),
        new Date(expiresAt).toISOString()
      ]
    );
    return true;
  }

  async function touchRoom(
    code,
    status,
    { incrementGames = false, settings = null, lastActiveAt = null } = {}
  ) {
    if (!db.isDbEnabled() || !code) return false;
    const cleanCode = normalizeRoomCode(code);
    if (!cleanCode) return false;

    const activeIso = Number.isFinite(lastActiveAt) ? new Date(lastActiveAt).toISOString() : null;
    await db.query(
      `UPDATE public.rooms
       SET last_active_at = COALESCE($3::timestamptz, NOW()),
           last_status = $2,
           games_played = games_played + $4,
           settings = COALESCE($5::jsonb, settings)
       WHERE code = $1;`,
      [
        cleanCode,
        resolveStatus(status),
        activeIso,
        incrementGames ? 1 : 0,
        settings ? JSON.stringify(settings) : null
      ]
    );
    return true;
  }

  async function deleteExpiredRooms() {
    if (!db.isDbEnabled()) return 0;
    const res = await db.query('DELETE FROM public.rooms WHERE expires_at <= NOW();');
    return res?.rowCount || 0;
  }

  async function hydrateActiveRooms(roomManager, { timeoutMs = HYDRATE_TIMEOUT_MS } = {}) {
    if (!db.isDbEnabled() || !roomManager?.hydrateRoom) return 0;
    let timer = null;
    try {
      const rows = await Promise.race([
        (async () => {
          await deleteExpiredRooms();
          const res = await db.query(
            `SELECT code, settings, created_at, last_active_at, expires_at
             FROM public.rooms
             WHERE expires_at > NOW()
             ORDER BY last_active_at DESC;`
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
        if (roomManager.hydrateRoom(row)) loaded += 1;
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
    deleteExpiredRooms,
    hydrateActiveRooms
  };
}

const defaultRoomStore = createRoomStore();

export const { saveRoom, touchRoom, deleteExpiredRooms, hydrateActiveRooms } = defaultRoomStore;
