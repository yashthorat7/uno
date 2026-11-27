import { create } from 'zustand';
import { DEFAULT_AVATAR_CONFIG, GRAPHICS_MODES, LIMITS, sanitizeAvatarConfig } from '@uno/shared';
import { readStorage, removeStorage, writeStorage } from '@/utils/storage.js';

const PROFILE_KEY = 'profile';

const DEFAULT_SETTINGS = {
  gyro: false,
  sfx: true,
  graphics: 'eco'
};

function loadInitialProfile() {
  const saved = readStorage(PROFILE_KEY, {});
  const avatarConfig = sanitizeAvatarConfig(saved?.avatarConfig || DEFAULT_AVATAR_CONFIG);
  const rawSettings = saved?.settings || {};
  return {
    sessionToken: typeof saved?.sessionToken === 'string' ? saved.sessionToken : null,
    name:
      typeof saved?.name === 'string' && saved.name.trim()
        ? saved.name.slice(0, LIMITS.NAME_MAX_LEN)
        : 'You',
    accentColor: avatarConfig.accentColor,
    avatarConfig,
    settings: {
      gyro: Boolean(rawSettings.gyro),
      sfx: rawSettings.sfx === undefined ? DEFAULT_SETTINGS.sfx : Boolean(rawSettings.sfx),
      graphics: GRAPHICS_MODES.includes(rawSettings.graphics)
        ? rawSettings.graphics
        : DEFAULT_SETTINGS.graphics
    }
  };
}

function persist(state) {
  writeStorage(PROFILE_KEY, {
    sessionToken: state.sessionToken,
    name: state.name,
    accentColor: state.accentColor,
    avatarConfig: state.avatarConfig,
    settings: state.settings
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
    removeStorage(PROFILE_KEY);
    persist({ ...get(), sessionToken: null });
  },

  setName(rawName) {
    const clean =
      String(rawName || '')
        .trim()
        .slice(0, LIMITS.NAME_MAX_LEN) || 'You';
    set({ name: clean });
    persist({ ...get(), name: clean });
  },

  setAccentColor(accentColor) {
    const avatarConfig = sanitizeAvatarConfig({ ...get().avatarConfig, accentColor });
    set({ accentColor: avatarConfig.accentColor, avatarConfig });
    persist({ ...get(), accentColor: avatarConfig.accentColor, avatarConfig });
  },

  updateAvatar(patch) {
    const avatarConfig = sanitizeAvatarConfig({ ...get().avatarConfig, ...patch });
    set({ avatarConfig, accentColor: avatarConfig.accentColor });
    persist({ ...get(), avatarConfig, accentColor: avatarConfig.accentColor });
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
  }
}));
