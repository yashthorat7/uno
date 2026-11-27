import { UNO_HEX } from './constants.js';

export const ACCENT_PALETTE = Object.freeze([
  UNO_HEX.red,
  UNO_HEX.yellow,
  UNO_HEX.green,
  UNO_HEX.blue,
  '#FF7043',
  '#AB47BC',
  '#26C6DA',
  '#EC407A'
]);

export const AVATAR_PRESETS = Object.freeze({
  headgear: ['short', 'bob', 'puffs', 'spiky', 'cap', 'beanie'],
  top: ['tee', 'hoodie', 'sweater', 'vest'],
  pants: ['dark', 'denim', 'warm', 'olive'],
  accessory: ['none', 'glasses', 'shades', 'wristband', 'watch']
});

export const DEFAULT_AVATAR_CONFIG = Object.freeze({
  headgear: 'short',
  top: 'tee',
  pants: 'dark',
  accessory: 'none',
  accentColor: UNO_HEX.red
});

export function sanitizeAvatarConfig(config = {}) {
  return {
    headgear: AVATAR_PRESETS.headgear.includes(config.headgear)
      ? config.headgear
      : DEFAULT_AVATAR_CONFIG.headgear,
    top: AVATAR_PRESETS.top.includes(config.top) ? config.top : DEFAULT_AVATAR_CONFIG.top,
    pants: AVATAR_PRESETS.pants.includes(config.pants) ? config.pants : DEFAULT_AVATAR_CONFIG.pants,
    accessory: AVATAR_PRESETS.accessory.includes(config.accessory)
      ? config.accessory
      : DEFAULT_AVATAR_CONFIG.accessory,
    accentColor: ACCENT_PALETTE.includes(config.accentColor)
      ? config.accentColor
      : DEFAULT_AVATAR_CONFIG.accentColor
  };
}
