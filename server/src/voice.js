import { LIMITS } from '@uno/shared';
import { requireAuth } from './auth.js';
import { config } from './config.js';

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';
const roomMeetings = new Map();

export function isVoiceConfigured() {
  return Boolean(config.cfAccountId && config.cfAppId && config.cfApiToken);
}

export function clearVoiceRoom(code) {
  if (!code) return;
  roomMeetings.delete(String(code).toUpperCase());
}

async function cfRequest(path, body) {
  const res = await fetch(
    `${CF_API_BASE}/accounts/${config.cfAccountId}/realtime/kit/${config.cfAppId}${path}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.cfApiToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    }
  );
  if (!res.ok) {
    throw new Error(`realtimekit ${res.status}`);
  }
  const json = await res.json();
  return json?.data ?? json?.result ?? null;
}

async function ensureMeetingId(roomCode) {
  if (roomMeetings.has(roomCode)) {
    return roomMeetings.get(roomCode);
  }
  const pending = cfRequest('/meetings', { title: `UNO ${roomCode}` })
    .then((data) => {
      const id = data?.id || data?.meeting_id;
      if (!id) throw new Error('missing meeting id');
      return id;
    })
    .catch((err) => {
      roomMeetings.delete(roomCode);
      throw err;
    });
  roomMeetings.set(roomCode, pending);
  return pending;
}

export function registerVoiceRoutes(app, roomManager) {
  app.post('/api/voice/token', requireAuth, async (req, res) => {
    const code = String(req.body?.roomCode || '')
      .trim()
      .toUpperCase();
    const playerId = String(req.body?.playerId || '')
      .trim()
      .slice(0, 48);

    const room = roomManager.rooms.get(code);
    const seat = room?.seats.find((s) => s.id === playerId);
    if (!room || !seat) {
      res.status(404).json({ ok: false, error: 'Room seat not found' });
      return;
    }

    if (!isVoiceConfigured()) {
      res.status(200).json({ ok: true, enabled: false, token: null });
      return;
    }

    try {
      const meetingId = await ensureMeetingId(code);
      const name = String(req.body?.name || seat.name || 'Player')
        .trim()
        .slice(0, LIMITS.NAME_MAX_LEN);
      const data = await cfRequest(`/meetings/${meetingId}/participants`, {
        name,
        custom_participant_id: playerId,
        preset_name: config.cfPreset
      });
      res.status(200).json({
        ok: true,
        enabled: true,
        token: data?.token || data?.authToken || null
      });
    } catch {
      res.status(200).json({ ok: true, enabled: false, token: null });
    }
  });
}
