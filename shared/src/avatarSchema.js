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

export const HAIR_PALETTE = Object.freeze([
  '#1B1D26',
  '#2C1D17',
  '#4D2F21',
  '#7A3E26',
  '#9E663B',
  '#CFA054',
  '#E4D19E',
  '#C95B2B',
  '#767D8A',
  '#DDE2EC',
  '#6D2337',
  '#C46D85',
  '#2D5B88',
  '#3E6E52'
]);

export const HAT_PALETTE = Object.freeze([
  '#232632',
  '#EAE6DD',
  '#DC3535',
  '#226CE0',
  '#2E8B57',
  '#E59F1F',
  '#D46A4C',
  '#7E57C2',
  '#E85D88',
  '#5C7354',
  '#18918C',
  '#1F355E',
  '#7B2435',
  '#F07228'
]);

export const AVATAR_PALETTE = HAT_PALETTE;

export const HEAD_PALETTE = Object.freeze([...new Set([...HAIR_PALETTE, ...HAT_PALETTE])]);

export const EYE_NATURAL_PALETTE = Object.freeze([
  '#1A1C24',
  '#2E3340',
  '#5A6475',
  '#8793A6',
  '#3A2316',
  '#5B3824',
  '#7B502C',
  '#5D6A37',
  '#2D6846',
  '#427F6A',
  '#244A78',
  '#3A6D9B'
]);

export const EYEWEAR_PALETTE = Object.freeze([
  '#1A1C24',
  '#4D2F21',
  '#767D8A',
  '#E5A93B',
  '#DC3535',
  '#226CE0',
  '#2E8B57',
  '#7E57C2',
  '#E85D88',
  '#18918C',
  '#EAE6DD'
]);

export const EYE_PALETTE = Object.freeze([
  ...new Set([...EYE_NATURAL_PALETTE, ...EYEWEAR_PALETTE])
]);

export const MOUTH_COLORS = Object.freeze(['#1E202B', '#3B2316', '#7B2435', '#B93848', '#D9536F']);

export const LIP_COLORS = Object.freeze([
  '#D9536F',
  '#EC407A',
  '#B93848',
  '#DF7B5B',
  '#7B2435',
  '#1E202B'
]);

export const FACE_HAIR_COLORS = Object.freeze([
  '#1B1D26',
  '#2C1D17',
  '#4D2F21',
  '#7A3E26',
  '#9E663B',
  '#767D8A',
  '#CFA054',
  '#DDE2EC'
]);

export const MASK_COLORS = Object.freeze([
  '#EAE6DD',
  '#232632',
  '#226CE0',
  '#DC3535',
  '#18918C',
  '#2E8B57',
  '#7E57C2',
  '#E85D88',
  '#1F355E',
  '#E59F1F'
]);

export const OXYGEN_COLORS = Object.freeze([
  '#5CC8E8',
  '#38BDF8',
  '#34D399',
  '#A7F3D0',
  '#EAE6DD',
  '#E85D88',
  '#F59E0B'
]);

export const FACE_PALETTE = Object.freeze([
  ...new Set([
    ...MOUTH_COLORS,
    ...LIP_COLORS,
    ...FACE_HAIR_COLORS,
    ...MASK_COLORS,
    ...OXYGEN_COLORS
  ])
]);

export const TEE_COLORS = Object.freeze([
  '#226CE0',
  '#DC3535',
  '#2E8B57',
  '#E59F1F',
  '#232632',
  '#EAE6DD',
  '#E85D88',
  '#18918C',
  '#7E57C2',
  '#D46A4C'
]);

export const HOODIE_COLORS = Object.freeze([
  '#1F355E',
  '#232632',
  '#DC3535',
  '#5C7354',
  '#E59F1F',
  '#7E57C2',
  '#7B2435',
  '#18918C',
  '#EAE6DD'
]);

export const VARSITY_COLORS = Object.freeze([
  '#DC3535',
  '#226CE0',
  '#2E8B57',
  '#232632',
  '#7B2435',
  '#1F355E',
  '#E59F1F'
]);

export const CARDIGAN_COLORS = Object.freeze([
  '#5C7354',
  '#232632',
  '#7B2435',
  '#D46A4C',
  '#1F355E',
  '#CFA054',
  '#424957',
  '#EAE6DD'
]);

export const OVERALL_COLORS = Object.freeze([
  '#2C436E',
  '#1F355E',
  '#232632',
  '#5C7354',
  '#B89572',
  '#7B2435',
  '#D46A4C'
]);

export const BANYAN_COLORS = Object.freeze([
  '#F4F2EE',
  '#EAE6DD',
  '#D5DCE6',
  '#C8D5E3',
  '#E6DFD3',
  '#232632'
]);

export const CLOTHING_PALETTE = Object.freeze([
  ...new Set([
    ...TEE_COLORS,
    ...HOODIE_COLORS,
    ...VARSITY_COLORS,
    ...CARDIGAN_COLORS,
    ...OVERALL_COLORS,
    ...BANYAN_COLORS
  ])
]);

export const WRIST_PALETTE = Object.freeze([
  '#E5A93B',
  '#C8D0DC',
  '#DF8A7E',
  '#1E202B',
  '#6D442B',
  '#DC3535',
  '#226CE0',
  '#2E8B57',
  '#7E57C2',
  '#E85D88',
  '#18918C',
  '#EAE6DD'
]);

export const PANTS_COLORS = Object.freeze([
  '#1E202B',
  '#2C436E',
  '#424957',
  '#6E7788',
  '#D8D2C5',
  '#5A4636',
  '#4B5D46',
  '#7B2435',
  '#1F355E'
]);

export const TOWEL_COLORS = Object.freeze([
  '#F4F2EE',
  '#60A5FA',
  '#34D399',
  '#F472B6',
  '#FBBF24',
  '#A78BFA',
  '#2DD4BF',
  '#FB7185'
]);

export const UNDERWEAR_COLORS = Object.freeze([
  '#DC3535',
  '#226CE0',
  '#E85D88',
  '#232632',
  '#2E8B57',
  '#E59F1F',
  '#7E57C2',
  '#EAE6DD'
]);

export const LEGS_PALETTE = Object.freeze([
  ...new Set([...PANTS_COLORS, ...TOWEL_COLORS, ...UNDERWEAR_COLORS])
]);

export const HEAD_META = Object.freeze([
  { id: 0, kind: 'none', colors: null },
  { id: 1, kind: 'hair', colors: HAIR_PALETTE },
  { id: 2, kind: 'hair', colors: HAIR_PALETTE },
  { id: 3, kind: 'hair', colors: HAIR_PALETTE },
  { id: 4, kind: 'hair', colors: HAIR_PALETTE },
  { id: 5, kind: 'hair', colors: HAIR_PALETTE },
  { id: 6, kind: 'hair', colors: HAIR_PALETTE },
  { id: 7, kind: 'hair', colors: HAIR_PALETTE },
  { id: 8, kind: 'hair', colors: HAIR_PALETTE },
  { id: 9, kind: 'hat', colors: HAT_PALETTE },
  { id: 10, kind: 'hat', colors: HAT_PALETTE },
  { id: 11, kind: 'hat', colors: HAT_PALETTE },
  { id: 12, kind: 'hat', colors: HAT_PALETTE },
  { id: 13, kind: 'hat', colors: HAT_PALETTE },
  { id: 14, kind: 'hat', colors: HAT_PALETTE },
  { id: 15, kind: 'hat', colors: HAT_PALETTE }
]);

export const EYES_META = Object.freeze([
  null,
  { id: 1, colors: EYE_NATURAL_PALETTE },
  { id: 2, colors: EYE_NATURAL_PALETTE },
  { id: 3, colors: EYE_NATURAL_PALETTE },
  { id: 4, colors: EYE_NATURAL_PALETTE },
  { id: 5, colors: EYE_NATURAL_PALETTE },
  { id: 6, colors: EYE_NATURAL_PALETTE },
  { id: 7, colors: EYE_NATURAL_PALETTE },
  { id: 8, colors: EYE_NATURAL_PALETTE },
  { id: 9, colors: EYEWEAR_PALETTE },
  { id: 10, colors: EYEWEAR_PALETTE }
]);

export const FACE_META = Object.freeze([
  null,
  { id: 1, hidesEyes: false, hidesNose: false, colors: MOUTH_COLORS },
  { id: 2, hidesEyes: false, hidesNose: false, colors: MOUTH_COLORS },
  { id: 3, hidesEyes: false, hidesNose: false, colors: MOUTH_COLORS },
  { id: 4, hidesEyes: false, hidesNose: false, colors: LIP_COLORS },
  { id: 5, hidesEyes: false, hidesNose: false, colors: MOUTH_COLORS },
  { id: 6, hidesEyes: false, hidesNose: false, colors: FACE_HAIR_COLORS },
  { id: 7, hidesEyes: false, hidesNose: false, colors: FACE_HAIR_COLORS },
  { id: 8, hidesEyes: false, hidesNose: false, colors: FACE_HAIR_COLORS },
  { id: 9, hidesEyes: false, hidesNose: false, colors: FACE_HAIR_COLORS },
  { id: 10, hidesEyes: false, hidesNose: true, colors: MASK_COLORS },
  { id: 11, hidesEyes: false, hidesNose: true, colors: OXYGEN_COLORS },
  { id: 12, hidesEyes: true, hidesNose: true, colors: MASK_COLORS }
]);

export const BODY_META = Object.freeze([
  null,
  { id: 1, colors: TEE_COLORS },
  { id: 2, colors: HOODIE_COLORS },
  { id: 3, colors: VARSITY_COLORS },
  { id: 4, colors: CARDIGAN_COLORS },
  { id: 5, colors: HOODIE_COLORS },
  { id: 6, colors: TEE_COLORS },
  { id: 7, colors: OVERALL_COLORS },
  { id: 8, colors: VARSITY_COLORS },
  { id: 9, colors: CARDIGAN_COLORS },
  { id: 10, colors: BANYAN_COLORS }
]);

export const LEGS_META = Object.freeze([
  null,
  { id: 1, colors: PANTS_COLORS },
  { id: 2, colors: PANTS_COLORS },
  { id: 3, colors: PANTS_COLORS },
  { id: 4, colors: PANTS_COLORS },
  { id: 5, colors: PANTS_COLORS },
  { id: 6, colors: PANTS_COLORS },
  { id: 7, colors: TOWEL_COLORS },
  { id: 8, colors: UNDERWEAR_COLORS }
]);

export const AVATAR_CATEGORIES = Object.freeze([
  { id: 'skin', label: 'Skin', colors: SKIN_PALETTE, count: 1, hasNone: false },
  { id: 'head', label: 'Head', colors: HEAD_PALETTE, count: HEAD_META.length, hasNone: true },
  { id: 'eyes', label: 'Eyes', colors: EYE_PALETTE, count: EYES_META.length - 1, hasNone: false },
  { id: 'face', label: 'Face', colors: FACE_PALETTE, count: FACE_META.length - 1, hasNone: false },
  {
    id: 'body',
    label: 'Top',
    colors: CLOTHING_PALETTE,
    count: BODY_META.length - 1,
    hasNone: false
  },
  { id: 'wrist', label: 'Wrist', colors: WRIST_PALETTE, count: 8, hasNone: true },
  { id: 'legs', label: 'Leg', colors: LEGS_PALETTE, count: LEGS_META.length - 1, hasNone: false }
]);

export const DEFAULT_AVATAR_CONFIG = Object.freeze({
  skin: Object.freeze({ s: 1, c: '#F2C8AA' }),
  head: Object.freeze({ s: 1, c: '#2C1D17' }),
  eyes: Object.freeze({ s: 1, c: '#1A1C24' }),
  face: Object.freeze({ s: 1, c: '#1E202B' }),
  body: Object.freeze({ s: 2, c: '#1F355E' }),
  wrist: Object.freeze({ s: 1, c: '#E5A93B' }),
  legs: Object.freeze({ s: 2, c: '#1E202B' })
});

export function isEyesHiddenByFace(faceStyle) {
  return Boolean(FACE_META[faceStyle]?.hidesEyes);
}

export function getAvailableColors(catId, styleIdx) {
  const cat = AVATAR_CATEGORIES.find((c) => c.id === catId);
  if (!cat) return [];
  if (cat.hasNone && styleIdx === 0) return [];
  if (catId === 'head') return HEAD_META[styleIdx]?.colors || HAIR_PALETTE;
  if (catId === 'eyes') return EYES_META[styleIdx]?.colors || EYE_NATURAL_PALETTE;
  if (catId === 'face') return FACE_META[styleIdx]?.colors || MOUTH_COLORS;
  if (catId === 'body') return BODY_META[styleIdx]?.colors || TEE_COLORS;
  if (catId === 'legs') return LEGS_META[styleIdx]?.colors || PANTS_COLORS;
  return cat.colors;
}

function migrateLegacyConfig(config) {
  if (config.head || !config.hair) return config;
  const hatS = Number(config.hat?.s) || 0;
  const hairS = Number(config.hair?.s) || 0;
  let nextHead = { s: hairS, c: config.hair?.c || '#2C1D17' };
  if (hatS === 1 || hatS === 2)
    nextHead = { s: hairS === 6 ? 10 : 9, c: config.hat?.c || '#DC3535' };
  else if (hatS === 3) nextHead = { s: 11, c: config.hat?.c || '#DC3535' };
  else if (hatS === 4) nextHead = { s: 12, c: config.hat?.c || '#DC3535' };
  else if (hatS === 5) nextHead = { s: 13, c: config.hat?.c || '#232632' };
  else if (hatS === 6) nextHead = { s: 14, c: config.hat?.c || '#E85D88' };
  else if (hatS === 7 || hatS === 8 || hatS === 9)
    nextHead = { s: 15, c: config.hat?.c || '#2E8B57' };
  return {
    ...config,
    head: nextHead,
    face: { s: 1, c: '#1E202B' }
  };
}

export function sanitizeAvatarConfig(config = {}) {
  const src = migrateLegacyConfig(config || {});
  const out = {};
  for (const cat of AVATAR_CATEGORIES) {
    const def = DEFAULT_AVATAR_CONFIG[cat.id];
    const slot = src?.[cat.id];
    const minS = cat.hasNone ? 0 : 1;
    const maxS = cat.hasNone ? cat.count - 1 : cat.count;
    const rawS = Number(slot?.s);
    const s = Number.isInteger(rawS) ? Math.max(minS, Math.min(maxS, rawS)) : def.s;
    const rawC = typeof slot?.c === 'string' ? slot.c.toUpperCase() : '';
    const allowed = getAvailableColors(cat.id, s);
    const validPool = allowed.length ? allowed : cat.colors;
    const c = validPool.includes(rawC)
      ? rawC
      : cat.colors.includes(rawC) && s === 0
        ? rawC
        : validPool[0] || def.c;
    out[cat.id] = { s, c };
  }
  return out;
}

export const CUTE_ANIMAL_NAMES = Object.freeze([
  'Panda',
  'Koala',
  'Otter',
  'Bunny',
  'Quokka',
  'Puffin',
  'Alpaca',
  'Sloth',
  'Fennec',
  'Wombat',
  'Ferret',
  'Lemur',
  'Pika',
  'Kiwi',
  'Fawn',
  'Seal',
  'Corgi',
  'Shiba',
  'Gecko',
  'Llama',
  'Pony',
  'Kitten',
  'Puppy',
  'Piglet',
  'Penguin',
  'Hamster',
  'Meerkat',
  'Axolotl',
  'Narwhal',
  'Capybara',
  'Hedgehog',
  'Wallaby',
  'Chipmunk',
  'Squirrel',
  'Dolphin',
  'Marmot',
  'Toucan'
]);

export function pickRandomAnimalName(rng = Math.random) {
  return CUTE_ANIMAL_NAMES[Math.floor(rng() * CUTE_ANIMAL_NAMES.length)] || 'Panda';
}

export function createRandomAvatarConfig(rng = Math.random) {
  const out = {};
  for (const cat of AVATAR_CATEGORIES) {
    const minS = cat.hasNone ? 0 : 1;
    const maxS = cat.hasNone ? cat.count - 1 : cat.count;
    const s = minS + Math.floor(rng() * (maxS - minS + 1));
    const palette = getAvailableColors(cat.id, s);
    const pool = palette.length ? palette : cat.colors;
    const c = pool[Math.floor(rng() * pool.length)];
    out[cat.id] = { s, c };
  }
  return sanitizeAvatarConfig(out);
}

export function getAvatarAccent(config) {
  return config?.body?.c || config?.accentColor || DEFAULT_AVATAR_CONFIG.body.c;
}
