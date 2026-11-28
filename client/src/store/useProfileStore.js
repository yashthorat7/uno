import { create } from 'zustand';
import {
  DEFAULT_ROOM_SETTINGS,
  GRAPHICS_MODES,
  LIMITS,
  MISTAKE_MODES,
  SEATING_MODES,
  TURN_TIMEOUTS,
  createRandomAvatarConfig,
  getAvatarAccent,
  pickRandomAnimalName,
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
      raw.voiceDefaulted && typeof raw.voiceCall === 'boolean'
        ? raw.voiceCall
        : DEFAULT_ROOM_SETTINGS.voiceCall,
    voiceDefaulted: true
  };
}

function createFreshProfile() {
  const avatarConfig = createRandomAvatarConfig();
  return {
    sessionToken: null,
    isFirstUser: true,
    name: pickRandomAnimalName(),
    accentColor: getAvatarAccent(avatarConfig),
    avatarConfig,
    settings: { ...DEFAULT_SETTINGS },
    roomPrefs: sanitizeRoomPrefs()
  };
}

function loadInitialProfile() {
  const saved = readStorage(PROFILE_KEY, null);
  const isFresh = !saved || (!saved.name && !saved.avatarConfig);

  if (isFresh) {
    const fresh = createFreshProfile();
    persist(fresh);
    return fresh;
  }

  const avatarConfig = sanitizeAvatarConfig(saved.avatarConfig || createRandomAvatarConfig());
  const rawSettings = saved.settings || {};
  return {
    sessionToken: typeof saved.sessionToken === 'string' ? saved.sessionToken : null,
    isFirstUser: typeof saved.isFirstUser === 'boolean' ? saved.isFirstUser : false,
    name:
      typeof saved.name === 'string' && saved.name.trim()
        ? saved.name.trim().slice(0, LIMITS.NAME_MAX_LEN)
        : pickRandomAnimalName(),
    accentColor: getAvatarAccent(avatarConfig),
    avatarConfig,
    settings: {
      gyro: Boolean(rawSettings.gyro),
      sfx: rawSettings.sfx === undefined ? DEFAULT_SETTINGS.sfx : Boolean(rawSettings.sfx),
      graphics: GRAPHICS_MODES.includes(rawSettings.graphics)
        ? rawSettings.graphics
        : DEFAULT_SETTINGS.graphics
    },
    roomPrefs: sanitizeRoomPrefs(saved.roomPrefs)
  };
}

function persist(state) {
  writeStorage(PROFILE_KEY, {
    sessionToken: state.sessionToken,
    isFirstUser: state.isFirstUser,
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

  resetProfile() {
    const fresh = createFreshProfile();
    set(fresh);
    persist(fresh);
  },

  setName(rawName) {
    const prevName = get().name;
    const clean =
      String(rawName || '')
        .trim()
        .slice(0, LIMITS.NAME_MAX_LEN) ||
      prevName ||
      pickRandomAnimalName();
    if (clean === prevName) return;
    set({ name: clean, isFirstUser: false });
    persist({ ...get(), name: clean, isFirstUser: false });
  },

  updateAvatar(patch) {
    const prev = get().avatarConfig;
    const merged = { ...prev };
    for (const [key, val] of Object.entries(patch || {})) {
      if (val && typeof val === 'object') merged[key] = { ...prev[key], ...val };
    }
    const avatarConfig = sanitizeAvatarConfig(merged);
    const changed = Object.keys(avatarConfig).some(
      (k) => avatarConfig[k]?.s !== prev[k]?.s || avatarConfig[k]?.c !== prev[k]?.c
    );
    if (!changed) return;
    const accentColor = getAvatarAccent(avatarConfig);
    set({ avatarConfig, accentColor, isFirstUser: false });
    persist({ ...get(), avatarConfig, accentColor, isFirstUser: false });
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
