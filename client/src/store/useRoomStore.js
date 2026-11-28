import { create } from 'zustand';
import { EVENTS, LIMITS } from '@uno/shared';
import { createBotMatch, stopBotMatch } from '@/game/botMatch.js';
import { emitSocket } from '@/net/socket.js';
import { setVoiceMuted, syncSpeakerSuppression } from '@/net/voiceClient.js';
import { useGameStore } from '@/store/useGameStore.js';
import { eventBus } from '@/utils/eventBus.js';
import {
  createHostKey,
  getClientId,
  readLastRoom,
  syncLobbyUrl,
  writeLastRoom
} from '@/utils/storage.js';

let pendingHostKey = null;

function moveItem(list, fromIdx, toIdx) {
  const next = [...list];
  const [item] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, item);
  return next;
}

export const useRoomStore = create((set, get) => ({
  activeRooms: [],
  currentRoom: null,
  seats: [],
  myId: getClientId(),
  roomError: null,
  voice: {
    muted: false,
    speakerMuted: false,
    mutedPeers: {},
    connected: false,
    speakers: {}
  },

  setMyId(myId) {
    set({ myId });
  },

  setActiveRooms(activeRooms) {
    set({ activeRooms });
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
      syncLobbyUrl(room.code, { push: window.location.pathname !== '/lobby' });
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
      voice: { muted: false, speakerMuted: false, mutedPeers: {}, connected: false, speakers: {} }
    });
  },

  requestRooms() {
    emitSocket(EVENTS.ROOMS_LIST);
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
    set({ roomError: null });
    createBotMatch({
      settings,
      playerId: myId,
      playerName: profile?.name,
      playerAvatar: profile?.avatarConfig,
      onSnapshot: (snapshot, seats) => {
        set({
          currentRoom: {
            code: 'BOTS',
            hostId: myId,
            status: 'playing',
            isBotMatch: true,
            settings
          },
          seats,
          roomError: null
        });
        useGameStore.getState().applySnapshot(snapshot);
        eventBus.emit('game:snapshot', snapshot);
      },
      onDelta: (delta) => useGameStore.getState().applyDelta(delta),
      onRejected: (payload) => useGameStore.getState().rollbackRejected(payload)
    });
  },

  joinRoom(rawCode, profile) {
    stopBotMatch();
    const code = String(rawCode || '')
      .trim()
      .toUpperCase()
      .slice(0, LIMITS.ROOM_CODE_LEN);
    if (code.length !== LIMITS.ROOM_CODE_LEN) return false;
    set({ roomError: null });
    const lastRoom = readLastRoom();
    const hostKey = lastRoom?.code === code ? lastRoom.hostKey : null;
    return emitSocket(EVENTS.ROOM_JOIN, { code, profile: { ...profile, hostKey } });
  },

  leaveRoom({ keepLastRoom = false } = {}) {
    const isBots = get().currentRoom?.isBotMatch;
    if (!isBots) emitSocket(EVENTS.ROOM_LEAVE);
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
        ? Math.max(
            minRoomSize,
            Math.min(LIMITS.MAX_PLAYERS, Math.round(Number(patch.roomSize) || cur.roomSize))
          )
        : cur.roomSize;
    set({
      currentRoom: {
        ...room,
        settings: { ...cur, ...patch, roomSize: nextRoomSize }
      }
    });
    emitSocket(EVENTS.ROOM_UPDATE_SETTINGS, patch);
  },

  kickPlayer(targetId) {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId || !targetId) return;
    emitSocket(EVENTS.ROOM_KICK, { targetId });
  },

  reorderSeats(activeId, overId) {
    if (!activeId || !overId || activeId === overId) return;
    const seats = get().seats;
    const oldIndex = seats.findIndex((s) => s.id === activeId);
    const newIndex = seats.findIndex((s) => s.id === overId);
    if (oldIndex >= 0 && newIndex >= 0) {
      set({ seats: moveItem(seats, oldIndex, newIndex) });
      emitSocket(EVENTS.ROOM_REORDER_SEATS, { activeId, overId });
    }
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
