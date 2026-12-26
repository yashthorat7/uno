import { create } from 'zustand';
import {
  DEFAULT_ROOM_SETTINGS,
  EVENTS,
  LIMITS,
  clampInt,
  normalizeRoomCode,
  normalizeSeatSlots,
  reorderSeatList,
  sanitizeAvatarConfig,
  sanitizePlayerName,
  sanitizeRoomSettings
} from '@uno/shared';
import { createBotMatch, stopBotMatch } from '@/game/botMatch.js';
import { connectSocket, emitSocket, getSocket } from '@/net/socket.js';
import { getLocalAudioTrack } from '@/net/voice/micStream.js';
import { setVoiceMuted, syncHostMuted, syncSpeakerSuppression } from '@/net/voiceClient.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { eventBus } from '@/utils/eventBus.js';
import {
  clearLastRoom,
  createHostKey,
  getClientId,
  readLastRoom,
  syncGameUrl,
  syncLobbyUrl,
  writeLastRoom
} from '@/utils/storage.js';

let pendingHostKey = null;
let recentSeq = 0;

const INITIAL_VOICE = {
  // join listen-only so bluetooth earphones stay in stereo a2dp until user unmutes
  muted: true,
  speakerMuted: false,
  mutedPeers: {},
  hostMutedIds: {},
  peerStates: {},
  hubStates: {},
  hasTurn: null,
  joining: false,
  connected: false,
  speakers: {},
  micError: null,
  micPromptDismissed: false,
  voiceMode: null
};

function buildHostMutedMap(seats = []) {
  const map = {};
  for (const s of seats) {
    if (s?.hostMuted && s.id) map[s.id] = true;
  }
  return map;
}

export const useRoomStore = create((set, get) => ({
  currentRoom: null,
  seats: [],
  recentRooms: [],
  myId: getClientId(),
  roomError: null,
  voice: { ...INITIAL_VOICE },

  setMyId(myId) {
    set({ myId });
  },

  setRecentRooms(rooms) {
    recentSeq += 1;
    const list = Array.isArray(rooms) ? rooms.slice(0, LIMITS.RECENT_ROOMS_LIMIT) : [];
    set({ recentRooms: list });
  },

  async fetchRecentRooms() {
    const seq = recentSeq;
    try {
      const res = await fetch('/api/rooms/recent');
      if (!res.ok) return [];
      const data = await res.json();
      const list = Array.isArray(data?.rooms)
        ? data.rooms.slice(0, LIMITS.RECENT_ROOMS_LIMIT)
        : [];
      if (seq === recentSeq) set({ recentRooms: list });
      return list;
    } catch {
      return [];
    }
  },

  setRoomState(room) {
    if (!room) {
      syncLobbyUrl('');
      set({ currentRoom: null, seats: [] });
      return;
    }
    if (!room.isBotMatch && room.code) {
      const prevStatus = get().currentRoom?.status;
      const isHost = room.hostId === get().myId;
      const existing = readLastRoom();
      const hostKey = isHost
        ? pendingHostKey || (existing?.code === room.code ? existing.hostKey : null)
        : existing?.code === room.code
          ? existing.hostKey
          : null;
      pendingHostKey = null;
      writeLastRoom({ code: room.code, hostKey, isHost });
      if (room.status === 'playing') {
        syncGameUrl({ push: window.location.pathname !== '/game' });
      } else {
        if (prevStatus === 'playing') useGameStore.getState().clearMatch();
        syncLobbyUrl(room.code, { push: window.location.pathname !== '/lobby' });
      }
    }
    const nextHostMuted = buildHostMutedMap(room.seats || []);
    set({
      currentRoom: {
        code: room.code,
        hostId: room.hostId,
        status: room.status,
        isBotMatch: Boolean(room.isBotMatch),
        settings: room.settings
      },
      seats: room.seats || [],
      roomError: null,
      voice: {
        ...get().voice,
        hostMutedIds: nextHostMuted
      }
    });
    syncHostMuted(nextHostMuted);
  },

  setRoomError(roomError) {
    set({ roomError });
  },

  clearCurrentRoom({ keepLastRoom = false } = {}) {
    const hadRoom = Boolean(get().currentRoom);
    stopBotMatch();
    if (!keepLastRoom && hadRoom) syncLobbyUrl('');
    set({
      currentRoom: null,
      seats: [],
      roomError: null,
      voice: { ...INITIAL_VOICE }
    });
  },

  createRoom(settings, profile) {
    stopBotMatch();
    set({ roomError: null });
    const hostKey = createHostKey();
    pendingHostKey = hostKey;
    const nameVersion = profile?.nameVersion ?? useProfileStore.getState().nameVersion;
    return emitSocket(EVENTS.ROOM_CREATE, {
      settings,
      profile: { ...profile, nameVersion, hostKey }
    });
  },

  startBotsMatch(settings, profile) {
    const myId = get().myId || getClientId();
    const matchSettings = {
      ...sanitizeRoomSettings(settings, DEFAULT_ROOM_SETTINGS),
      voiceCall: false
    };
    const nameVersion = profile?.nameVersion ?? useProfileStore.getState().nameVersion;
    set({ roomError: null });
    createBotMatch({
      settings: matchSettings,
      playerId: myId,
      playerName: profile?.name,
      playerNameVersion: nameVersion,
      playerAvatar: profile?.avatarConfig,
      onSnapshot: (snapshot, seats) => {
        syncGameUrl({ push: window.location.pathname !== '/game' });
        set({
          currentRoom: {
            code: 'BOTS',
            hostId: myId,
            status: 'playing',
            isBotMatch: true,
            settings: matchSettings
          },
          seats,
          roomError: null
        });
        useGameStore.getState().applySnapshot(snapshot);
        eventBus.emit('game:snapshot', snapshot);
      },
      onDelta: (delta) => useGameStore.getState().applyDelta(delta),
      onUno: (payload) => useGameStore.getState().markUnoCalled(payload),
      onRejected: (payload) => useGameStore.getState().rollbackRejected(payload)
    });
  },

  joinRoom(rawCode, profile) {
    stopBotMatch();
    const code = normalizeRoomCode(rawCode);
    if (code.length !== LIMITS.ROOM_CODE_LEN) return false;
    set({ roomError: null });
    const lastRoom = readLastRoom();
    const hostKey = (lastRoom?.code === code && lastRoom.hostKey) || createHostKey();
    pendingHostKey = hostKey;
    const nameVersion = profile?.nameVersion ?? useProfileStore.getState().nameVersion;
    return emitSocket(EVENTS.ROOM_JOIN, {
      code,
      profile: { ...profile, nameVersion, hostKey }
    });
  },

  joinRecentRoom(rawCode, profile) {
    stopBotMatch();
    const code = normalizeRoomCode(rawCode);
    if (code.length !== LIMITS.ROOM_CODE_LEN) {
      return Promise.resolve({ ok: false, error: 'Invalid code' });
    }
    const lastRoom = readLastRoom();
    const hostKey = (lastRoom?.code === code && lastRoom.hostKey) || createHostKey();
    pendingHostKey = hostKey;
    const nameVersion = profile?.nameVersion ?? useProfileStore.getState().nameVersion;

    return new Promise((resolve) => {
      let settled = false;
      let sock = getSocket();
      if (!sock) sock = connectSocket();
      if (!sock) {
        pendingHostKey = null;
        resolve({ ok: false, error: 'Connection failed' });
        return;
      }
      const finish = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        sock.off('connect', sendJoin);
        sock.off('connect_error', onConnectError);
        if (!res?.ok) pendingHostKey = null;
        resolve(res);
      };
      const sendJoin = () => {
        sock.off('connect_error', onConnectError);
        sock.emit(
          EVENTS.ROOM_JOIN,
          { code, profile: { ...profile, nameVersion, hostKey } },
          (res) => {
            if (res?.ok) finish(res);
            else finish({ ok: false, error: res?.error || 'Room unavailable' });
          }
        );
      };
      const onConnectError = () => finish({ ok: false, error: 'Connection failed' });
      const timer = setTimeout(() => finish({ ok: false, error: 'Connection failed' }), 4000);
      if (sock.connected) {
        sendJoin();
      } else {
        if (!sock.active) sock.connect();
        sock.once('connect', sendJoin);
        sock.once('connect_error', onConnectError);
      }
    });
  },

  checkActiveRoom(targetCode = '') {
    const lastRoom = readLastRoom();
    const cleanTarget = normalizeRoomCode(targetCode);
    return new Promise((resolve) => {
      let settled = false;
      let sock = getSocket();
      if (!sock) sock = connectSocket();
      if (!sock) {
        resolve({ exists: false, failed: true });
        return;
      }
      const finish = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        sock.off('connect', sendCheck);
        sock.off('connect_error', onConnectError);
        resolve(res);
      };
      const sendCheck = () => {
        sock.off('connect_error', onConnectError);
        const payload = {
          code: lastRoom?.code || '',
          hostKey: lastRoom?.hostKey || null,
          ...(cleanTarget ? { targetCode: cleanTarget } : {})
        };
        sock.emit(EVENTS.ROOM_ACTIVE_CHECK, payload, (res) =>
          finish(
            res?.exists && res.code
              ? {
                  exists: true,
                  code: res.code,
                  status: res.status,
                  ...(res.isHost !== undefined ? { isHost: Boolean(res.isHost) } : {}),
                  ...(res.target ? { target: res.target } : {})
                }
              : {
                  exists: false,
                  ...(res?.target ? { target: res.target } : {})
                }
          )
        );
      };
      const onConnectError = () => finish({ exists: false, failed: true });
      const timer = setTimeout(() => finish({ exists: false, failed: true }), 2500);
      if (sock.connected) {
        sendCheck();
      } else {
        if (!sock.active) sock.connect();
        sock.once('connect', sendCheck);
        sock.once('connect_error', onConnectError);
      }
    });
  },

  leaveRoom({ keepLastRoom = false, code = '' } = {}) {
    const room = get().currentRoom;
    const targetCode = normalizeRoomCode(code || room?.code);
    if (!room?.isBotMatch) {
      emitSocket(EVENTS.ROOM_LEAVE, targetCode && !room ? { code: targetCode } : undefined);
    }
    if (!keepLastRoom && targetCode) clearLastRoom(targetCode);
    get().clearCurrentRoom({ keepLastRoom });
    useGameStore.getState().clearMatch();
  },

  updateLiveSettings(patch) {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId || !patch || typeof patch !== 'object') return;
    const minRoomSize = Math.max(LIMITS.MIN_PLAYERS, get().seats.length);
    const cur = room.settings || {};
    const nextSettings = sanitizeRoomSettings(patch, cur, minRoomSize);
    const nextSeats = normalizeSeatSlots(
      get().seats.map((s) => ({ ...s })),
      nextSettings.roomSize
    );
    set({
      seats: nextSeats,
      currentRoom: {
        ...room,
        settings: nextSettings
      }
    });
    useProfileStore.getState().updateRoomPrefs(nextSettings);
    emitSocket(EVENTS.ROOM_UPDATE_SETTINGS, patch);
  },

  updateLobbyProfile(profile) {
    const room = get().currentRoom;
    if (!room || room.status !== 'lobby' || !profile || typeof profile !== 'object') return;
    const myId = get().myId;
    const nextPatch = {};
    if (profile.name !== undefined) {
      const curName = get().seats.find((s) => s.id === myId)?.name || 'Player';
      nextPatch.name = sanitizePlayerName(profile.name, curName);
    }
    if (profile.nameVersion !== undefined) {
      nextPatch.nameVersion = clampInt(profile.nameVersion, 1, 1_000_000, 1);
    }
    if (profile.avatarConfig !== undefined) {
      nextPatch.avatarConfig = sanitizeAvatarConfig(profile.avatarConfig);
    }
    if (Object.keys(nextPatch).length === 0) return;
    set({
      seats: get().seats.map((s) => (s.id === myId ? { ...s, ...nextPatch } : s))
    });
    emitSocket(EVENTS.ROOM_UPDATE_PROFILE, nextPatch);
  },

  kickPlayer(targetId) {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId || !targetId) return;
    emitSocket(EVENTS.ROOM_KICK, { targetId });
  },

  addBot(slot) {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId || room.status !== 'lobby') return;
    emitSocket(EVENTS.ROOM_ADD_BOT, Number.isInteger(slot) ? { slot } : {});
  },

  removeBot(botId) {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId || room.status !== 'lobby' || !botId) return;
    emitSocket(EVENTS.ROOM_REMOVE_BOT, { botId });
  },

  reorderSeats(activeId, target) {
    const room = get().currentRoom;
    if (!activeId || !room) return;
    const payload =
      typeof target === 'number' ? { activeId, toSlot: target } : { activeId, overId: target };
    const nextSeats = reorderSeatList(get().seats, room.settings?.roomSize || 10, payload);
    if (!nextSeats) return;
    set({ seats: nextSeats });
    emitSocket(EVENTS.ROOM_REORDER_SEATS, payload);
  },

  shuffleSeats() {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId || room.status !== 'lobby') return;
    emitSocket(EVENTS.ROOM_SHUFFLE_SEATS);
  },

  toggleReady() {
    emitSocket(EVENTS.ROOM_SET_READY);
  },

  startMatch() {
    const room = get().currentRoom;
    if (room?.isBotMatch) {
      const me = get().seats.find((s) => s.id === get().myId);
      get().startBotsMatch(room.settings, {
        name: me?.name,
        nameVersion: useProfileStore.getState().nameVersion,
        avatarConfig: me?.avatarConfig
      });
      return;
    }
    emitSocket(EVENTS.ROOM_START);
  },

  returnToLobby() {
    const room = get().currentRoom;
    if (!room || room.isBotMatch || room.hostId !== get().myId) return;
    emitSocket(EVENTS.ROOM_RETURN_LOBBY);
  },

  playAgain() {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId) return;
    if (room.isBotMatch) {
      get().startMatch();
      return;
    }
    get().returnToLobby();
  },

  toggleMute() {
    const voice = get().voice;
    const myId = get().myId;
    if (voice.hostMutedIds?.[myId]) return;
    const muted = !voice.muted;
    if (!muted && !getLocalAudioTrack()) {
      void setVoiceMuted(false);
      return;
    }
    const nextSpeakers = { ...voice.speakers };
    if (muted) delete nextSpeakers[myId];
    set({
      voice: {
        ...voice,
        muted,
        speakers: nextSpeakers,
        ...(muted ? { micError: null } : {})
      }
    });
    void setVoiceMuted(muted);
  },

  toggleSpeakerMute() {
    const voice = get().voice;
    set({ voice: { ...voice, speakerMuted: !voice.speakerMuted } });
    syncSpeakerSuppression();
  },

  togglePeerMute(peerId) {
    if (!peerId) return;
    if (peerId === get().myId) {
      get().toggleMute();
      return;
    }
    const voice = get().voice;
    if (voice.hostMutedIds?.[peerId]) return;
    const nextPeers = { ...voice.mutedPeers, [peerId]: !voice.mutedPeers?.[peerId] };
    set({ voice: { ...voice, mutedPeers: nextPeers } });
    syncSpeakerSuppression();
  },

  toggleHostMute(targetId) {
    const room = get().currentRoom;
    const myId = get().myId;
    if (!room || room.isBotMatch || room.hostId !== myId || !room.settings?.voiceCall) return;
    if (!targetId || targetId === myId) return;
    const curSeats = get().seats;
    const target = curSeats.find((s) => s.id === targetId);
    if (!target) return;
    const nextMuted = !(target.hostMuted || get().voice.hostMutedIds?.[targetId]);
    const nextSeats = curSeats.map((s) => (s.id === targetId ? { ...s, hostMuted: nextMuted } : s));
    const nextHostMuted = buildHostMutedMap(nextSeats);
    const nextSpeakers = { ...get().voice.speakers };
    if (nextMuted) delete nextSpeakers[targetId];
    set({
      seats: nextSeats,
      voice: {
        ...get().voice,
        hostMutedIds: nextHostMuted,
        speakers: nextSpeakers
      }
    });
    syncHostMuted(nextHostMuted);
    emitSocket(EVENTS.VOICE_HOST_MUTE, { targetId, muted: nextMuted });
  },

  setVoiceState(patch) {
    set({ voice: { ...get().voice, ...patch } });
  },

  dismissMicPrompt() {
    set({ voice: { ...get().voice, micPromptDismissed: true } });
  },

  resetMicPrompt() {
    set({
      voice: {
        ...get().voice,
        micError: null,
        micPromptDismissed: false
      }
    });
  }
}));
