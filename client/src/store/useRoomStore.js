import { create } from 'zustand';
import { arrayMove } from '@dnd-kit/sortable';
import { EVENTS, LIMITS } from '@uno/shared';
import { emitSocket, getClientId } from '@/net/socket.js';
import { setVoiceMuted } from '@/net/voiceClient.js';

export const useRoomStore = create((set, get) => ({
  activeRooms: [],
  currentRoom: null,
  seats: [],
  myId: getClientId(),
  roomError: null,
  voice: {
    muted: false,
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
      set({ currentRoom: null, seats: [] });
      return;
    }
    set({
      currentRoom: {
        code: room.code,
        hostId: room.hostId,
        status: room.status,
        settings: room.settings
      },
      seats: room.seats || [],
      roomError: null
    });
  },

  setRoomError(roomError) {
    set({ roomError });
  },

  clearCurrentRoom() {
    set({
      currentRoom: null,
      seats: [],
      roomError: null,
      voice: { muted: false, connected: false, speakers: {} }
    });
  },

  requestRooms() {
    emitSocket(EVENTS.ROOMS_LIST);
  },

  createRoom(settings, profile) {
    set({ roomError: null });
    emitSocket(EVENTS.ROOM_CREATE, { settings, profile });
  },

  joinRoom(rawCode, profile) {
    const code = String(rawCode || '')
      .trim()
      .toUpperCase()
      .slice(0, LIMITS.ROOM_CODE_LEN);
    if (code.length !== LIMITS.ROOM_CODE_LEN) return false;
    set({ roomError: null });
    emitSocket(EVENTS.ROOM_JOIN, { code, profile });
    return true;
  },

  leaveRoom() {
    emitSocket(EVENTS.ROOM_LEAVE);
    get().clearCurrentRoom();
  },

  updateLiveSettings(patch) {
    const room = get().currentRoom;
    if (!room || room.hostId !== get().myId) return;
    emitSocket(EVENTS.ROOM_UPDATE_SETTINGS, patch);
  },

  reorderSeats(activeId, overId) {
    if (!activeId || !overId || activeId === overId) return;
    const seats = get().seats;
    const oldIndex = seats.findIndex((s) => s.id === activeId);
    const newIndex = seats.findIndex((s) => s.id === overId);
    if (oldIndex >= 0 && newIndex >= 0) {
      set({ seats: arrayMove(seats, oldIndex, newIndex) });
      emitSocket(EVENTS.ROOM_REORDER_SEATS, { activeId, overId });
    }
  },

  toggleReady() {
    emitSocket(EVENTS.ROOM_SET_READY);
  },

  startMatch() {
    emitSocket(EVENTS.ROOM_START);
  },

  toggleMute() {
    const voice = get().voice;
    const muted = !voice.muted;
    const nextSpeakers = { ...voice.speakers };
    if (muted) delete nextSpeakers[get().myId];
    set({
      voice: {
        ...voice,
        muted,
        speakers: nextSpeakers
      }
    });
    setVoiceMuted(muted);
  },

  setVoiceState(patch) {
    set({
      voice: {
        ...get().voice,
        ...patch
      }
    });
  }
}));
