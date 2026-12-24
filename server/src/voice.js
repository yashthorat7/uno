import { DEFAULT_ICE_SERVERS, VOICE_LINK_STATES, VOICE_MIC_STATES } from '@uno/shared';
import { config } from './config.js';

const METERED_CACHE_TTL_MS = 10 * 60_000;
const METERED_FAIL_COOLDOWN_MS = 30_000;
const METERED_TIMEOUT_MS = 3500;
const VOICE_PAIR_GRACE_MS = 12_000;
const VALID_MIC_STATES = new Set(Object.values(VOICE_MIC_STATES));
const VALID_LINK_STATES = new Set(Object.values(VOICE_LINK_STATES));
const MAX_MIC_ERROR_LEN = 32;

function toPairKey(idA, idB) {
  return idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
}

function sanitizeIdSet(list) {
  const out = new Set();
  if (!Array.isArray(list)) return out;
  for (const id of list) {
    if (typeof id === 'string' && id) out.add(id);
  }
  return out;
}

function sanitizePeerStates(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [peerId, state] of Object.entries(raw)) {
    if (typeof peerId === 'string' && peerId && VALID_LINK_STATES.has(state)) {
      out[peerId] = state;
    }
  }
  return out;
}

function sanitizeMicError(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, MAX_MIC_ERROR_LEN);
  return trimmed || null;
}

function deriveMicState({ micState, muted, hasMic }) {
  if (typeof micState === 'string' && VALID_MIC_STATES.has(micState)) return micState;
  if (muted) return VOICE_MIC_STATES.MUTED;
  return hasMic ? VOICE_MIC_STATES.ACTIVE : VOICE_MIC_STATES.UNAVAILABLE;
}

function sanitizeTransport(raw) {
  return raw === 'relay' || raw === 'direct' ? raw : null;
}

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) {
    if (!b.has(v)) return false;
  }
  return true;
}

function objectsEqual(a, b) {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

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
  const pairGens = new Map();
  const dirtyRooms = new Set();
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

  function deletePairGensForPlayer(code, playerId) {
    const gens = pairGens.get(code);
    if (!gens) return;
    for (const key of Array.from(gens.keys())) {
      const sep = key.indexOf(':');
      if (sep === -1) continue;
      if (key.slice(0, sep) === playerId || key.slice(sep + 1) === playerId) {
        gens.delete(key);
      }
    }
    if (gens.size === 0) pairGens.delete(code);
  }

  function createEntry(socketId, now) {
    return {
      epoch: ++epochSeq,
      socketId: socketId || null,
      joinedAt: now,
      lastHeartbeatAt: 0,
      connectedPeerIds: new Set(),
      hasMic: false,
      muted: false,
      hostMuted: false,
      micState: VOICE_MIC_STATES.UNAVAILABLE,
      micError: null,
      txActive: false,
      rxFrom: new Set(),
      peerStates: {},
      transport: null
    };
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
        if (socketChanged || forceNewEpoch) deletePairGensForPlayer(code, playerId);
        map.set(playerId, createEntry(socketId, now));
        dirtyRooms.add(code);
      } else if (socketId && !existing.socketId) {
        existing.socketId = socketId;
      }
      return buildSnapshot(map).peers;
    },

    leave(code, playerId) {
      const map = rooms.get(code);
      if (!map || !map.has(playerId)) return null;
      map.delete(playerId);
      deletePairGensForPlayer(code, playerId);
      if (map.size === 0) {
        rooms.delete(code);
        pairGens.delete(code);
        dirtyRooms.delete(code);
        return [];
      }
      dirtyRooms.add(code);
      return buildSnapshot(map).peers;
    },

    clearRoom(code) {
      if (!code) return;
      rooms.delete(code);
      pairGens.delete(code);
      dirtyRooms.delete(code);
    },

    getPeers(code) {
      return buildSnapshot(rooms.get(code)).peers;
    },

    getPeersWithEpochs(code) {
      return buildSnapshot(rooms.get(code));
    },

    bumpPairGen(code, idA, idB) {
      if (!code || !idA || !idB || idA === idB) return 0;
      let gens = pairGens.get(code);
      if (!gens) {
        gens = new Map();
        pairGens.set(code, gens);
      }
      const key = toPairKey(idA, idB);
      const next = (gens.get(key) || 0) + 1;
      gens.set(key, next);
      return next;
    },

    getPairGen(code, idA, idB) {
      if (!code || !idA || !idB || idA === idB) return 0;
      return pairGens.get(code)?.get(toPairKey(idA, idB)) || 0;
    },

    setHostMuted(code, playerId, muted) {
      const entry = rooms.get(code)?.get(playerId);
      if (!entry) return false;
      const nextMuted = Boolean(muted);
      entry.hostMuted = nextMuted;
      const nextMicState = nextMuted
        ? VOICE_MIC_STATES.HOST_MUTED
        : entry.micState === VOICE_MIC_STATES.HOST_MUTED
          ? deriveMicState({ muted: entry.muted, hasMic: entry.hasMic })
          : entry.micState;
      const changed = entry.micState !== nextMicState;
      entry.micState = nextMicState;
      if (changed) dirtyRooms.add(code);
      return changed;
    },

    recordHeartbeat(code, playerId, payload = {}, now = Date.now()) {
      const entry = rooms.get(code)?.get(playerId);
      if (!entry) return false;
      const nextHasMic = Boolean(payload?.hasMic);
      const nextMuted = payload?.muted !== undefined ? Boolean(payload.muted) : entry.muted;
      const nextMicState = entry.hostMuted
        ? VOICE_MIC_STATES.HOST_MUTED
        : deriveMicState({
            micState: payload?.micState,
            muted: nextMuted,
            hasMic: nextHasMic
          });
      const nextMicError =
        payload?.micError !== undefined ? sanitizeMicError(payload.micError) : entry.micError;
      const nextTxActive = payload?.txActive !== undefined ? Boolean(payload.txActive) : false;
      const nextConnected = sanitizeIdSet(payload?.connectedPeerIds);
      const nextRxFrom = sanitizeIdSet(payload?.rxFrom);
      const nextPeerStates = sanitizePeerStates(payload?.peerStates);
      const nextTransport =
        payload?.transport !== undefined ? sanitizeTransport(payload.transport) : entry.transport;

      const changed =
        entry.hasMic !== nextHasMic ||
        entry.muted !== nextMuted ||
        entry.micState !== nextMicState ||
        entry.micError !== nextMicError ||
        entry.txActive !== nextTxActive ||
        entry.transport !== nextTransport ||
        !setsEqual(entry.rxFrom, nextRxFrom) ||
        !objectsEqual(entry.peerStates, nextPeerStates);

      entry.lastHeartbeatAt = now;
      entry.hasMic = nextHasMic;
      entry.muted = nextMuted;
      entry.micState = nextMicState;
      entry.micError = nextMicError;
      entry.txActive = nextTxActive;
      entry.connectedPeerIds = nextConnected;
      entry.rxFrom = nextRxFrom;
      entry.peerStates = nextPeerStates;
      entry.transport = nextTransport;

      if (changed) dirtyRooms.add(code);
      return true;
    },

    isRoomStateDirty(code) {
      return dirtyRooms.has(code);
    },

    consumeRoomStateChanged(code) {
      return dirtyRooms.delete(code);
    },

    getRoomVoiceState(code) {
      const map = rooms.get(code);
      if (!map || map.size === 0) return { states: {} };
      const states = {};
      for (const [playerId, entry] of map.entries()) {
        states[playerId] = {
          micState: entry.micState,
          micError: entry.micError,
          muted: entry.muted,
          hasMic: entry.hasMic,
          txActive: entry.txActive,
          rxFrom: Array.from(entry.rxFrom).sort(),
          peerStates: { ...entry.peerStates },
          transport: entry.transport,
          updatedAt: entry.lastHeartbeatAt
        };
      }
      return { states };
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
            deletePairGensForPlayer(code, playerId);
            pruned = true;
          }
        }
        if (map.size === 0) {
          rooms.delete(code);
          pairGens.delete(code);
          dirtyRooms.delete(code);
          return { pruned, missingPairs: [], peers: [], epochs: {} };
        }
        if (pruned) dirtyRooms.add(code);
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
          const aFresh = entryA.lastHeartbeatAt >= newestJoinAt + graceMs;
          const bFresh = entryB.lastHeartbeatAt >= newestJoinAt + graceMs;
          const aStaleCheck = aFresh && !entryA.connectedPeerIds.has(b);
          const bStaleCheck = bFresh && !entryB.connectedPeerIds.has(a);
          const aFailedCheck = aFresh && entryA.peerStates[b] === VOICE_LINK_STATES.FAILED;
          const bFailedCheck = bFresh && entryB.peerStates[a] === VOICE_LINK_STATES.FAILED;
          const bothSilent =
            entryA.lastHeartbeatAt === 0 &&
            entryB.lastHeartbeatAt === 0 &&
            now - newestJoinAt >= graceMs * 2;
          if (aStaleCheck || bStaleCheck || aFailedCheck || bFailedCheck || bothSilent) {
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
