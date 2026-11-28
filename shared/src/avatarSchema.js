export const AVATAR_PALETTE = Object.freeze([
  '#2A1D18',
  '#5A3826',
  '#1E202B',
  '#E53935',
  '#1E88E5',
  '#43A047',
  '#F59E0B',
  '#8E24AA',
  '#EC407A',
  '#DF7B5B',
  '#5D8D78',
  '#E9EDF5'
]);

export const SKIN_PALETTE = Object.freeze([
  '#FCE0C8',
  '#F2C8AA',
  '#E2B18A',
  '#CF946F',
  '#B87A4B',
  '#9A603E',
  '#7C4B30',
  '#5A3620'
]);

export const EYE_PALETTE = Object.freeze([
  '#1E202B',
  '#4A3123',
  '#1E88E5',
  '#43A047',
  '#8E24AA',
  '#D97706',
  '#E53935',
  '#64748B',
  '#EC407A',
  '#0D9488'
]);

export const AVATAR_CATEGORIES = Object.freeze([
  { id: 'head', label: 'Head', colors: AVATAR_PALETTE, count: 8, hasNone: true },
  { id: 'eyes', label: 'Eyes', colors: EYE_PALETTE, count: 8, hasNone: true },
  { id: 'face', label: 'Face', colors: AVATAR_PALETTE, count: 8, hasNone: true },
  { id: 'body', label: 'Body', colors: AVATAR_PALETTE, count: 7, hasNone: false },
  { id: 'legs', label: 'Legs', colors: AVATAR_PALETTE, count: 7, hasNone: false },
  { id: 'wrist', label: 'Wrist', colors: AVATAR_PALETTE, count: 8, hasNone: true },
  { id: 'skin', label: 'Skin', colors: SKIN_PALETTE, count: 5, hasNone: false }
]);

export const DEFAULT_AVATAR_CONFIG = Object.freeze({
  head: Object.freeze({ s: 1, c: '#2A1D18' }),
  eyes: Object.freeze({ s: 1, c: '#1E202B' }),
  face: Object.freeze({ s: 1, c: '#EC407A' }),
  body: Object.freeze({ s: 1, c: '#1E88E5' }),
  legs: Object.freeze({ s: 1, c: '#1E202B' }),
  wrist: Object.freeze({ s: 1, c: '#F59E0B' }),
  skin: Object.freeze({ s: 1, c: '#F2C8AA' })
});

export function sanitizeAvatarConfig(config = {}) {
  const out = {};
  for (const cat of AVATAR_CATEGORIES) {
    const def = DEFAULT_AVATAR_CONFIG[cat.id];
    const slot = config?.[cat.id];
    const minS = cat.hasNone ? 0 : 1;
    const maxS = cat.hasNone ? cat.count - 1 : cat.count;
    const rawS = Number(slot?.s);
    const s = Number.isInteger(rawS) ? Math.max(minS, Math.min(maxS, rawS)) : def.s;
    const rawC = typeof slot?.c === 'string' ? slot.c.toUpperCase() : '';
    const c = cat.colors.includes(rawC) ? rawC : def.c;
    out[cat.id] = { s, c };
  }
  return out;
}

export function getAvatarAccent(config) {
  return config?.body?.c || config?.accentColor || DEFAULT_AVATAR_CONFIG.body.c;
}
