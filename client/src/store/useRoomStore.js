import { create } from 'zustand';
import {
  DEFAULT_ROOM_SETTINGS,
  EVENTS,
  LIMITS,
  clampInt,
  normalizeRoomCode,
  normalizeSeatSlots,
  reorderSeatList,
  sanitizeRoomSettings
} from '@uno/shared';
import { createBotMatch, stopBotMatch } from '@/game/botMatch.js';
import { emitSocket } from '@/net/socket.js';
import { setVoiceMuted, syncSpeakerSuppression } from '@/net/voiceClient.js';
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

const INITIAL_VOICE = {
  muted: false,
  speakerMuted: false,
  mutedPeers: {},
  connected: false,
  speakers: {}
};

export const useRoomStore = create((set, get) => ({
  currentRoom: null,
  seats: [],
  myId: getClientId(),
  roomError: null,
  voice: { ...INITIAL_VOICE },

  setMyId(myId) {
    set({ myId });
  },

  setRoomState(room) {
    if (!room) {
      syncLobbyUrl('');
      set({ currentRoom: null, seats: [] });
      return;
    }
    if (!room.isBotMatch && room.code) {
      const isHost = room.hostId === get().myId;
      const existing = readLastRoom();
      const hostKey = isHost
        ? pendingHostKey || (existing?.code === room.code ? existing.hostKey : null)
        : existing?.code === room.code
          ? existing.hostKey
          : null;
      if (isHost) pendingHostKey = null;
      writeLastRoom({ code: room.code, hostKey, isHost });
      if (room.status === 'playing') {
        syncGameUrl({ push: window.location.pathname !== '/game' });
      } else {
        syncLobbyUrl(room.code, { push: window.location.pathname !== '/lobby' });
      }
    }
    set({
      currentRoom: {
        code: room.code,
        hostId: room.hostId,
        status: room.status,
        isBotMatch: Boolean(room.isBotMatch),
        settings: room.settings
      },
      seats: room.seats || [],
      roomError: null
    });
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
    return emitSocket(EVENTS.ROOM_CREATE, { settings, profile: { ...profile, hostKey } });
  },

  startBotsMatch(settings, profile) {
    const myId = get().myId || getClientId();
    const matchSettings = {
      ...sanitizeRoomSettings(settings, DEFAULT_ROOM_SETTINGS),
      voiceCall: false
    };
    set({ roomError: null });
    createBotMatch({
      settings: matchSettings,
      playerId: myId,
      playerName: profile?.name,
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
    const hostKey = lastRoom?.code === code ? lastRoom.hostKey : null;
    return emitSocket(EVENTS.ROOM_JOIN, { code, profile: { ...profile, hostKey } });
  },

  checkHostedRoom() {
    const lastRoom = readLastRoom();
    return new Promise((resolve) => {
      let settled = false;
      const done = (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(code || null);
      };
      const timer = setTimeout(() => done(null), 2500);
      const sent = emitSocket(
        EVENTS.ROOM_HOST_CHECK,
        {
          code: lastRoom?.isHost ? lastRoom.code : '',
          hostKey: lastRoom?.isHost ? lastRoom.hostKey : null
        },
        (res) => done(res?.exists && res.code ? res.code : null)
      );
      if (!sent) done(null);
    });
  },

  leaveRoom({ keepLastRoom = false } = {}) {
    const room = get().currentRoom;
    const isHost = room?.hostId === get().myId;
    if (!room?.isBotMatch) emitSocket(EVENTS.ROOM_LEAVE);
    if (!keepLastRoom && !isHost && room?.code) clearLastRoom(room.code);
    get().clearCurrentRoom({ keepLastRoom });
    useGameStore.getState().clearMatch();
  },

  updateLiveSettings(patch) {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId || !patch || typeof patch !== 'object') return;
    const minRoomSize = Math.max(LIMITS.MIN_PLAYERS, get().seats.length);
    const cur = room.settings || {};
    const nextRoomSize =
      patch.roomSize !== undefined
        ? clampInt(patch.roomSize, minRoomSize, LIMITS.MAX_PLAYERS, cur.roomSize)
        : cur.roomSize;
    const nextSeats = normalizeSeatSlots(
      get().seats.map((s) => ({ ...s })),
      nextRoomSize
    );
    const nextSettings = { ...cur, ...patch, roomSize: nextRoomSize };
    set({
      seats: nextSeats,
      currentRoom: {
        ...room,
        settings: nextSettings
      }
    });
    useProfileStore.getState().updateRoomPrefs({ ...patch, roomSize: nextRoomSize });
    emitSocket(EVENTS.ROOM_UPDATE_SETTINGS, patch);
  },

  kickPlayer(targetId) {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId || !targetId) return;
    emitSocket(EVENTS.ROOM_KICK, { targetId });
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

  toggleReady() {
    emitSocket(EVENTS.ROOM_SET_READY);
  },

  startMatch() {
    const room = get().currentRoom;
    if (room?.isBotMatch) {
      const me = get().seats.find((s) => s.id === get().myId);
      get().startBotsMatch(room.settings, { name: me?.name, avatarConfig: me?.avatarConfig });
      return;
    }
    emitSocket(EVENTS.ROOM_START);
  },

  toggleMute() {
    const voice = get().voice;
    const muted = !voice.muted;
    const nextSpeakers = { ...voice.speakers };
    if (muted) delete nextSpeakers[get().myId];
    set({ voice: { ...voice, muted, speakers: nextSpeakers } });
    setVoiceMuted(muted);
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
    const nextPeers = { ...voice.mutedPeers, [peerId]: !voice.mutedPeers?.[peerId] };
    set({ voice: { ...voice, mutedPeers: nextPeers } });
    syncSpeakerSuppression();
  },

  setVoiceState(patch) {
    set({ voice: { ...get().voice, ...patch } });
  }
}));
