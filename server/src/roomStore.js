import { LIMITS, normalizeRoomCode } from '@uno/shared';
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
  async function saveRoom(room) {
    if (!db.isDbEnabled() || !room?.code) return false;
    const code = normalizeRoomCode(room.code);
    if (!code) return false;

    const createdAt = Number.isFinite(room.createdAt) ? room.createdAt : Date.now();
    const updatedAt = Number.isFinite(room.lastActiveAt) ? room.lastActiveAt : createdAt;
    const expiresAt = Number.isFinite(room.expiresAt) ? room.expiresAt : createdAt + LIMITS.ROOM_TTL_MS;

    await db.query(
      `INSERT INTO rooms (code, status, games, settings, updated_at, expires_at)
       VALUES ($1::text, $2::text, 0, $3::jsonb, $4::timestamptz, $5::timestamptz)
       ON CONFLICT (code) DO NOTHING;`,
      [
        code,
        getRoomPublicStatus(room),
        JSON.stringify(room.settings || {}),
        new Date(updatedAt).toISOString(),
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
      `UPDATE rooms
       SET updated_at = COALESCE($3::timestamptz, NOW()),
           status = $2::text,
           games = games + $4::integer,
           settings = COALESCE($5::jsonb, settings)
       WHERE code = $1::text;`,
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
            `SELECT code, settings, updated_at, expires_at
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
    deleteRoom,
    deleteExpiredRooms,
    hydrateActiveRooms
  };
}

const defaultRoomStore = createRoomStore();

export const { saveRoom, touchRoom, deleteRoom, deleteExpiredRooms, hydrateActiveRooms } =
  defaultRoomStore;
