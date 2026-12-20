import { DEFAULT_ICE_SERVERS } from '@uno/shared';
import { config } from './config.js';

const METERED_CACHE_TTL_MS = 10 * 60_000;
const METERED_FAIL_COOLDOWN_MS = 30_000;
const METERED_TIMEOUT_MS = 3500;
const VOICE_PAIR_GRACE_MS = 12_000;

let meteredCache = { expiresAt: 0, retryAfter: 0, servers: null };

function isValidIceEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (typeof entry.urls === 'string') return entry.urls.trim().length > 0;
  return Array.isArray(entry.urls) && entry.urls.some((u) => typeof u === 'string' && u.trim());
}

export function hasTurnServer(servers = []) {
  for (const entry of servers) {
    const urls = Array.isArray(entry?.urls) ? entry.urls : [entry?.urls];
    if (urls.some((u) => /^turns?:/i.test(String(u || '').trim()))) return true;
  }
  return false;
}

async function fetchMeteredIceServers() {
  if (!config.meteredDomain || !config.meteredApiKey) return null;
  const now = Date.now();
  if (meteredCache.servers && now < meteredCache.expiresAt) {
    return meteredCache.servers;
  }
  if (now < meteredCache.retryAfter) {
    return null;
  }
  try {
    const domain = config.meteredDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const signal =
      typeof AbortSignal?.timeout === 'function'
        ? AbortSignal.timeout(METERED_TIMEOUT_MS)
        : undefined;
    const res = await fetch(
      `https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(config.meteredApiKey)}`,
      signal ? { signal } : undefined
    );
    if (!res.ok) {
      meteredCache = { expiresAt: 0, retryAfter: now + METERED_FAIL_COOLDOWN_MS, servers: null };
      return null;
    }
    const raw = await res.json();
    const list = Array.isArray(raw) ? raw.filter(isValidIceEntry) : [];
    if (list.length === 0) {
      meteredCache = { expiresAt: 0, retryAfter: now + METERED_FAIL_COOLDOWN_MS, servers: null };
      return null;
    }
    meteredCache = { expiresAt: now + METERED_CACHE_TTL_MS, retryAfter: 0, servers: list };
    return list;
  } catch {
    meteredCache = {
      expiresAt: 0,
      retryAfter: Date.now() + METERED_FAIL_COOLDOWN_MS,
      servers: null
    };
    return null;
  }
}

export async function getIceServers() {
  const metered = await fetchMeteredIceServers();
  if (metered && (hasTurnServer(metered) || !config.turnUrls)) {
    return [...DEFAULT_ICE_SERVERS, ...metered];
  }
  if (config.turnUrls) {
    const urls = config.turnUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const turn = { urls };
      if (config.turnUsername) turn.username = config.turnUsername;
      if (config.turnCredential) turn.credential = config.turnCredential;
      return [...DEFAULT_ICE_SERVERS, ...(metered || []), turn];
    }
  }
  return [...DEFAULT_ICE_SERVERS];
}

export async function getIcePayload() {
  const iceServers = await getIceServers();
  return { iceServers, hasTurn: hasTurnServer(iceServers) };
}

export function resetIceCache() {
  meteredCache = { expiresAt: 0, retryAfter: 0, servers: null };
}

export function createVoiceRoomRegistry() {
  const rooms = new Map();
  let epochSeq = 0;

  function buildSnapshot(map) {
    if (!map || map.size === 0) return { peers: [], epochs: {} };
    const peers = Array.from(map.keys()).sort();
    const epochs = {};
    for (const id of peers) {
      epochs[id] = map.get(id).epoch;
    }
    return { peers, epochs };
  }

  return {
    join(code, playerId, { socketId = null, forceNewEpoch = false, now = Date.now() } = {}) {
      if (!code || !playerId) return [];
      let map = rooms.get(code);
      if (!map) {
        map = new Map();
        rooms.set(code, map);
      }
      const existing = map.get(playerId);
      const socketChanged = Boolean(
        existing && socketId && existing.socketId && existing.socketId !== socketId
      );
      if (!existing || forceNewEpoch || socketChanged) {
        map.set(playerId, {
          epoch: ++epochSeq,
          socketId: socketId || null,
          joinedAt: now,
          lastHeartbeatAt: 0,
          connectedPeerIds: new Set(),
          hasMic: false
        });
      } else if (socketId && !existing.socketId) {
        existing.socketId = socketId;
      }
      return buildSnapshot(map).peers;
    },

    leave(code, playerId) {
      const map = rooms.get(code);
      if (!map || !map.has(playerId)) return null;
      map.delete(playerId);
      if (map.size === 0) {
        rooms.delete(code);
        return [];
      }
      return buildSnapshot(map).peers;
    },

    clearRoom(code) {
      if (code) rooms.delete(code);
    },

    getPeers(code) {
      return buildSnapshot(rooms.get(code)).peers;
    },

    getPeersWithEpochs(code) {
      return buildSnapshot(rooms.get(code));
    },

    recordHeartbeat(
      code,
      playerId,
      { connectedPeerIds = [], hasMic = false } = {},
      now = Date.now()
    ) {
      const entry = rooms.get(code)?.get(playerId);
      if (!entry) return false;
      entry.lastHeartbeatAt = now;
      entry.hasMic = Boolean(hasMic);
      entry.connectedPeerIds = new Set(
        Array.isArray(connectedPeerIds)
          ? connectedPeerIds.filter((id) => typeof id === 'string')
          : []
      );
      return true;
    },

    auditRoom(code, activeSeatIds, now = Date.now(), graceMs = VOICE_PAIR_GRACE_MS) {
      const map = rooms.get(code);
      if (!map || map.size === 0) {
        return { pruned: false, missingPairs: [], peers: [], epochs: {} };
      }
      let pruned = false;
      if (activeSeatIds) {
        for (const playerId of Array.from(map.keys())) {
          if (!activeSeatIds.has(playerId)) {
            map.delete(playerId);
            pruned = true;
          }
        }
        if (map.size === 0) {
          rooms.delete(code);
          return { pruned, missingPairs: [], peers: [], epochs: {} };
        }
      }

      const { peers, epochs } = buildSnapshot(map);
      const missingPairs = [];
      for (let i = 0; i < peers.length; i += 1) {
        const a = peers[i];
        const entryA = map.get(a);
        if (now - entryA.joinedAt < graceMs) continue;
        for (let j = i + 1; j < peers.length; j += 1) {
          const b = peers[j];
          const entryB = map.get(b);
          if (now - entryB.joinedAt < graceMs) continue;

          const newestJoinAt = Math.max(entryA.joinedAt, entryB.joinedAt);
          if (now - newestJoinAt < graceMs) continue;
          const aStaleCheck =
            entryA.lastHeartbeatAt >= newestJoinAt + graceMs && !entryA.connectedPeerIds.has(b);
          const bStaleCheck =
            entryB.lastHeartbeatAt >= newestJoinAt + graceMs && !entryB.connectedPeerIds.has(a);
          const bothSilent =
            entryA.lastHeartbeatAt === 0 &&
            entryB.lastHeartbeatAt === 0 &&
            now - newestJoinAt >= graceMs * 2;
          if (aStaleCheck || bStaleCheck || bothSilent) {
            missingPairs.push([a, b]);
          }
        }
      }

      return { pruned, missingPairs, peers, epochs };
    }
  };
}

export function registerVoiceRoutes(app) {
  app.get('/api/voice/ice', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { iceServers, hasTurn } = await getIcePayload();
    res.status(200).json({ ok: true, iceServers, hasTurn });
  });
}
