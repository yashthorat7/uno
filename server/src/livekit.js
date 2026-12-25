import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { config } from './config.js';

const P2P_FALLBACK_COOLDOWN_MS = 5 * 60_000;
const TOKEN_TTL = '2h';

function toHttpUrl(url) {
  return String(url || '')
    .trim()
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://');
}

export function isLivekitConfigured() {
  return Boolean(config.livekitUrl && config.livekitApiKey && config.livekitApiSecret);
}

export async function mintVoiceToken({ roomCode, playerId, name, hostMuted = false }) {
  if (!isLivekitConfigured()) {
    throw new Error('livekit_not_configured');
  }
  const at = new AccessToken(config.livekitApiKey, config.livekitApiSecret, {
    identity: playerId,
    name: name || 'Player',
    ttl: TOKEN_TTL
  });
  at.addGrant({
    room: roomCode,
    roomJoin: true,
    canPublish: !hostMuted,
    canSubscribe: true
  });
  return {
    url: config.livekitUrl,
    token: await at.toJwt()
  };
}

export async function setLivekitParticipantMuted({ roomCode, playerId, muted }) {
  if (!isLivekitConfigured() || !roomCode || !playerId) return false;
  try {
    const client = new RoomServiceClient(
      toHttpUrl(config.livekitUrl),
      config.livekitApiKey,
      config.livekitApiSecret
    );
    await client.updateParticipant(roomCode, playerId, {
      permission: {
        canPublish: !muted,
        canSubscribe: true
      }
    });
    return true;
  } catch {
    return false;
  }
}

export function createRoomVoiceModeStore(cooldownMs = P2P_FALLBACK_COOLDOWN_MS) {
  const fallbackUntil = new Map();

  return {
    isFallback(code, now = Date.now()) {
      const until = fallbackUntil.get(code);
      if (!until) return false;
      if (now >= until) {
        fallbackUntil.delete(code);
        return false;
      }
      return true;
    },

    markFallback(code, now = Date.now()) {
      if (!code) return false;
      const alreadyActive = this.isFallback(code, now);
      fallbackUntil.set(code, now + cooldownMs);
      return !alreadyActive;
    },

    clear(code) {
      if (!code) return;
      fallbackUntil.delete(code);
    }
  };
}
