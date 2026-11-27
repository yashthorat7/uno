import { create } from 'zustand';
import { arrayMove } from '@dnd-kit/sortable';
import { DEFAULT_ROOM_SETTINGS, LIMITS, SEATING_MODES, UNO_HEX } from '@uno/shared';

const DUMMY_COUSINS = [
  {
    id: 'maya',
    name: 'Maya',
    ready: true,
    isHost: false,
    avatarConfig: {
      headgear: 'bob',
      top: 'sweater',
      pants: 'warm',
      accessory: 'glasses',
      accentColor: UNO_HEX.yellow
    }
  },
  {
    id: 'leo',
    name: 'Leo',
    ready: true,
    isHost: false,
    avatarConfig: {
      headgear: 'cap',
      top: 'hoodie',
      pants: 'denim',
      accessory: 'wristband',
      accentColor: UNO_HEX.green
    }
  },
  {
    id: 'zoe',
    name: 'Zoe',
    ready: true,
    isHost: false,
    avatarConfig: {
      headgear: 'puffs',
      top: 'tee',
      pants: 'dark',
      accessory: 'none',
      accentColor: UNO_HEX.blue
    }
  }
];

const INITIAL_ACTIVE_ROOMS = [
  {
    code: 'FAM42',
    hostName: 'Maya',
    playerCount: 3,
    roomSize: 5,
    seatingMode: SEATING_MODES.RANDOMIZED
  },
  {
    code: 'COZY9',
    hostName: 'Leo',
    playerCount: 4,
    roomSize: 6,
    seatingMode: SEATING_MODES.MANUAL
  }
];

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < LIMITS.ROOM_CODE_LEN; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const useRoomStore = create((set, get) => ({
  activeRooms: INITIAL_ACTIVE_ROOMS,
  currentRoom: null,
  seats: [],
  myId: 'you',
  voice: {
    muted: false,
    connected: false,
    speakers: { you: false, maya: true, leo: false, zoe: false }
  },

  createRoom(roomConfig, profile) {
    const code = generateCode();
    const settings = { ...DEFAULT_ROOM_SETTINGS, ...roomConfig };
    const hostSeat = {
      id: 'you',
      name: profile?.name || 'You',
      ready: true,
      isHost: true,
      avatarConfig: profile?.avatarConfig
    };
    const peers = DUMMY_COUSINS.slice(0, Math.max(1, settings.roomSize - 1));
    set({
      currentRoom: { code, hostId: 'you', status: 'lobby', settings },
      seats: [hostSeat, ...peers],
      voice: {
        muted: false,
        connected: true,
        speakers: { you: false, maya: true, leo: false, zoe: false }
      }
    });
  },

  joinRoom(rawCode, profile) {
    const code = String(rawCode || '')
      .trim()
      .toUpperCase()
      .slice(0, LIMITS.ROOM_CODE_LEN);
    if (code.length !== LIMITS.ROOM_CODE_LEN) return false;
    const match = get().activeRooms.find((r) => r.code === code);
    const settings = {
      ...DEFAULT_ROOM_SETTINGS,
      roomSize: match?.roomSize || 5,
      seatingMode: match?.seatingMode || SEATING_MODES.RANDOMIZED
    };
    const peers = DUMMY_COUSINS.map((c, idx) => ({ ...c, isHost: idx === 0 }));
    const me = {
      id: 'you',
      name: profile?.name || 'You',
      ready: false,
      isHost: false,
      avatarConfig: profile?.avatarConfig
    };
    set({
      currentRoom: { code, hostId: peers[0].id, status: 'lobby', settings },
      seats: [...peers, me],
      voice: {
        muted: false,
        connected: true,
        speakers: { you: false, maya: true, leo: false, zoe: false }
      }
    });
    return true;
  },

  leaveRoom() {
    set({
      currentRoom: null,
      seats: [],
      voice: { muted: false, connected: false, speakers: {} }
    });
  },

  updateLiveSettings(patch) {
    const room = get().currentRoom;
    if (!room) return;
    set({
      currentRoom: {
        ...room,
        settings: { ...room.settings, ...patch }
      }
    });
  },

  reorderSeats(activeId, overId) {
    if (!activeId || !overId || activeId === overId) return;
    const seats = get().seats;
    const oldIndex = seats.findIndex((s) => s.id === activeId);
    const newIndex = seats.findIndex((s) => s.id === overId);
    if (oldIndex < 0 || newIndex < 0) return;
    set({ seats: arrayMove(seats, oldIndex, newIndex) });
  },

  toggleReady(playerId = get().myId) {
    set({
      seats: get().seats.map((s) =>
        s.id === playerId && !s.isHost ? { ...s, ready: !s.ready } : s
      )
    });
  },

  startMatch() {
    const room = get().currentRoom;
    if (!room) return;
    set({ currentRoom: { ...room, status: 'playing' } });
  },

  returnToLobby() {
    const room = get().currentRoom;
    if (!room) return;
    set({ currentRoom: { ...room, status: 'lobby' } });
  },

  kickSeat(targetId) {
    set({ seats: get().seats.filter((s) => s.id !== targetId) });
  },

  toggleMute() {
    const voice = get().voice;
    const muted = !voice.muted;
    set({
      voice: {
        ...voice,
        muted,
        speakers: { ...voice.speakers, [get().myId]: !muted && voice.speakers[get().myId] }
      }
    });
  },

  toggleDummySpeaker(playerId) {
    const voice = get().voice;
    set({
      voice: {
        ...voice,
        speakers: { ...voice.speakers, [playerId]: !voice.speakers[playerId] }
      }
    });
  }
}));
