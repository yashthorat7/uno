import { requireAuth } from './auth.js';
import { config } from './config.js';

export const DEFAULT_ICE_SERVERS = Object.freeze([
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
]);

const METERED_CACHE_TTL_MS = 10 * 60_000;
let meteredCache = { expiresAt: 0, servers: null };

async function fetchMeteredIceServers() {
  if (!config.meteredDomain || !config.meteredApiKey) return null;
  const now = Date.now();
  if (meteredCache.servers && now < meteredCache.expiresAt) {
    return meteredCache.servers;
  }
  try {
    const domain = config.meteredDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const res = await fetch(
      `https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(config.meteredApiKey)}`
    );
    if (!res.ok) return null;
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) return null;
    meteredCache = { expiresAt: now + METERED_CACHE_TTL_MS, servers: list };
    return list;
  } catch {
    return null;
  }
}

export async function getIceServers() {
  const metered = await fetchMeteredIceServers();
  if (metered) {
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
      return [...DEFAULT_ICE_SERVERS, turn];
    }
  }
  return [...DEFAULT_ICE_SERVERS];
}

export function createVoiceRoomRegistry() {
  const rooms = new Map();

  function list(code) {
    const set = rooms.get(code);
    return set ? Array.from(set).sort() : [];
  }

  return {
    join(code, playerId) {
      if (!code || !playerId) return [];
      let set = rooms.get(code);
      if (!set) {
        set = new Set();
        rooms.set(code, set);
      }
      set.add(playerId);
      return list(code);
    },

    leave(code, playerId) {
      const set = rooms.get(code);
      if (!set || !set.has(playerId)) return null;
      set.delete(playerId);
      if (set.size === 0) {
        rooms.delete(code);
        return [];
      }
      return list(code);
    },

    clearRoom(code) {
      if (!code) return;
      rooms.delete(code);
    },

    getPeers(code) {
      return list(code);
    }
  };
}

export function registerVoiceRoutes(app) {
  app.get('/api/voice/ice', requireAuth, async (_req, res) => {
    const iceServers = await getIceServers();
    res.status(200).json({ ok: true, iceServers });
  });
}
