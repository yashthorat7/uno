import { create } from 'zustand';
import {
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_ROOM_SETTINGS,
  GRAPHICS_MODES,
  LIMITS,
  MISTAKE_MODES,
  SEATING_MODES,
  TURN_TIMEOUTS,
  getAvatarAccent,
  sanitizeAvatarConfig
} from '@uno/shared';
import { readStorage, writeStorage } from '@/utils/storage.js';

const PROFILE_KEY = 'profile';

const DEFAULT_SETTINGS = {
  gyro: false,
  sfx: true,
  graphics: 'med'
};

function sanitizeRoomPrefs(raw = {}) {
  return {
    roomSize: Math.max(
      LIMITS.MIN_PLAYERS,
      Math.min(LIMITS.MAX_PLAYERS, Number(raw.roomSize) || DEFAULT_ROOM_SETTINGS.roomSize)
    ),
    startingCards: Math.max(
      LIMITS.MIN_STARTING_CARDS,
      Math.min(
        LIMITS.MAX_STARTING_CARDS,
        Number(raw.startingCards) || DEFAULT_ROOM_SETTINGS.startingCards
      )
    ),
    turnTimeout: TURN_TIMEOUTS.includes(Number(raw.turnTimeout))
      ? Number(raw.turnTimeout)
      : DEFAULT_ROOM_SETTINGS.turnTimeout,
    seatingMode: Object.values(SEATING_MODES).includes(raw.seatingMode)
      ? raw.seatingMode
      : DEFAULT_ROOM_SETTINGS.seatingMode,
    mistakeMode: Object.values(MISTAKE_MODES).includes(raw.mistakeMode)
      ? raw.mistakeMode
      : DEFAULT_ROOM_SETTINGS.mistakeMode,
    voiceCall:
      typeof raw.voiceCall === 'boolean' ? raw.voiceCall : DEFAULT_ROOM_SETTINGS.voiceCall
  };
}

function loadInitialProfile() {
  const saved = readStorage(PROFILE_KEY, {});
  const avatarConfig = sanitizeAvatarConfig(saved?.avatarConfig || DEFAULT_AVATAR_CONFIG);
  const rawSettings = saved?.settings || {};
  return {
    sessionToken: typeof saved?.sessionToken === 'string' ? saved.sessionToken : null,
    name:
      typeof saved?.name === 'string' && saved.name.trim()
        ? saved.name.trim().slice(0, LIMITS.NAME_MAX_LEN)
        : 'Panda',
    accentColor: getAvatarAccent(avatarConfig),
    avatarConfig,
    settings: {
      gyro: Boolean(rawSettings.gyro),
      sfx: rawSettings.sfx === undefined ? DEFAULT_SETTINGS.sfx : Boolean(rawSettings.sfx),
      graphics: GRAPHICS_MODES.includes(rawSettings.graphics)
        ? rawSettings.graphics
        : DEFAULT_SETTINGS.graphics
    },
    roomPrefs: sanitizeRoomPrefs(saved?.roomPrefs)
  };
}

function persist(state) {
  writeStorage(PROFILE_KEY, {
    sessionToken: state.sessionToken,
    name: state.name,
    accentColor: state.accentColor,
    avatarConfig: state.avatarConfig,
    settings: state.settings,
    roomPrefs: state.roomPrefs
  });
}

export const useProfileStore = create((set, get) => ({
  ...loadInitialProfile(),

  setSessionToken(sessionToken) {
    set({ sessionToken });
    persist({ ...get(), sessionToken });
  },

  clearSession() {
    set({ sessionToken: null });
    persist({ ...get(), sessionToken: null });
  },

  setName(rawName) {
    const clean =
      String(rawName || '')
        .trim()
        .slice(0, LIMITS.NAME_MAX_LEN) || 'Panda';
    set({ name: clean });
    persist({ ...get(), name: clean });
  },

  updateAvatar(patch) {
    const prev = get().avatarConfig;
    const merged = { ...prev };
    for (const [key, val] of Object.entries(patch || {})) {
      if (val && typeof val === 'object') merged[key] = { ...prev[key], ...val };
    }
    const avatarConfig = sanitizeAvatarConfig(merged);
    const accentColor = getAvatarAccent(avatarConfig);
    set({ avatarConfig, accentColor });
    persist({ ...get(), avatarConfig, accentColor });
  },

  updateSettings(patch) {
    const prev = get().settings;
    const settings = {
      gyro: patch.gyro !== undefined ? Boolean(patch.gyro) : prev.gyro,
      sfx: patch.sfx !== undefined ? Boolean(patch.sfx) : prev.sfx,
      graphics: GRAPHICS_MODES.includes(patch.graphics) ? patch.graphics : prev.graphics
    };
    set({ settings });
    persist({ ...get(), settings });
  },

  updateRoomPrefs(patch) {
    const roomPrefs = sanitizeRoomPrefs({ ...get().roomPrefs, ...patch });
    set({ roomPrefs });
    persist({ ...get(), roomPrefs });
  }
}));
