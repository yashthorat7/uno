import { create } from 'zustand';
import {
  AVATAR_VERSION,
  DEFAULT_ROOM_SETTINGS,
  GRAPHICS_MODES,
  createRandomAvatarConfig,
  pickRandomAnimalName,
  sanitizeAvatarConfig,
  sanitizePlayerName,
  sanitizeRoomSettings
} from '@uno/shared';
import { trackNameChange } from '@/net/telemetry.js';
import { readStorage, writeStorage } from '@/utils/storage.js';

const PROFILE_KEY = 'profile';

const isMobile =
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

const DEFAULT_SETTINGS = {
  gyro: isMobile,
  sfx: true,
  graphics: 'med'
};

function sanitizeRoomPrefs(raw = {}) {
  const sanitized = sanitizeRoomSettings(raw, DEFAULT_ROOM_SETTINGS);
  return {
    roomSize: sanitized.roomSize,
    startingCards: sanitized.startingCards,
    turnTimeout: sanitized.turnTimeout,
    seatingMode: sanitized.seatingMode,
    mistakeMode: sanitized.mistakeMode,
    stackDraw: sanitized.stackDraw,
    voiceCall:
      raw.voiceDefaulted && typeof raw.voiceCall === 'boolean'
        ? raw.voiceCall
        : DEFAULT_ROOM_SETTINGS.voiceCall,
    voiceDefaulted: true
  };
}

function createFreshProfile() {
  return {
    isFirstUser: true,
    name: pickRandomAnimalName(),
    nameVersion: 1,
    avatarVersion: AVATAR_VERSION,
    avatarConfig: createRandomAvatarConfig(),
    settings: { ...DEFAULT_SETTINGS },
    roomPrefs: sanitizeRoomPrefs()
  };
}

function persist(state) {
  writeStorage(PROFILE_KEY, {
    isFirstUser: state.isFirstUser,
    name: state.name,
    nameVersion: state.nameVersion,
    avatarVersion: AVATAR_VERSION,
    avatarConfig: state.avatarConfig,
    settings: state.settings,
    roomPrefs: state.roomPrefs
  });
}

function loadInitialProfile() {
  const saved = readStorage(PROFILE_KEY, null);
  const isFresh = !saved || (!saved.name && !saved.avatarConfig);

  if (isFresh) {
    const fresh = createFreshProfile();
    persist(fresh);
    return fresh;
  }

  const rawSettings = saved.settings || {};
  const needsAvatarReset = saved.avatarVersion !== AVATAR_VERSION || !saved.avatarConfig;
  const parsedNameVersion = Number(saved.nameVersion);
  const nameVersion =
    Number.isInteger(parsedNameVersion) && parsedNameVersion >= 1 ? parsedNameVersion : 1;
  const profile = {
    isFirstUser: typeof saved.isFirstUser === 'boolean' ? saved.isFirstUser : false,
    name: sanitizePlayerName(saved.name, pickRandomAnimalName()),
    nameVersion,
    avatarVersion: AVATAR_VERSION,
    avatarConfig: needsAvatarReset
      ? createRandomAvatarConfig()
      : sanitizeAvatarConfig(saved.avatarConfig),
    settings: {
      gyro: rawSettings.gyro === undefined ? DEFAULT_SETTINGS.gyro : Boolean(rawSettings.gyro),
      sfx: rawSettings.sfx === undefined ? DEFAULT_SETTINGS.sfx : Boolean(rawSettings.sfx),
      graphics: GRAPHICS_MODES.includes(rawSettings.graphics)
        ? rawSettings.graphics
        : DEFAULT_SETTINGS.graphics
    },
    roomPrefs: sanitizeRoomPrefs(saved.roomPrefs)
  };
  if (needsAvatarReset || saved.nameVersion !== nameVersion) persist(profile);
  return profile;
}

export const useProfileStore = create((set, get) => ({
  ...loadInitialProfile(),

  resetProfile() {
    const fresh = createFreshProfile();
    set(fresh);
    persist(fresh);
  },

  setName(rawName) {
    const prev = get();
    const prevName = prev.name;
    const clean = sanitizePlayerName(rawName, prevName || pickRandomAnimalName());
    if (clean === prevName) return;
    const nameVersion =
      (Number.isInteger(prev.nameVersion) && prev.nameVersion >= 1 ? prev.nameVersion : 1) + 1;
    set({ name: clean, nameVersion, isFirstUser: false });
    persist({ ...get(), name: clean, nameVersion, isFirstUser: false });
    trackNameChange({ name: clean, nameVersion });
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
    set({ avatarConfig, isFirstUser: false });
    persist({ ...get(), avatarConfig, isFirstUser: false });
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
