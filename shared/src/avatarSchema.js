import animalNames from './data/animalNames.json' with { type: 'json' };
import catalog from './data/avatarCatalog.json' with { type: 'json' };

export const AVATAR_VERSION = 2;

const P = catalog.palettes;
const freezeList = (list) => Object.freeze([...list]);
const mergePalettes = (...keys) => Object.freeze([...new Set(keys.flatMap((k) => P[k]))]);

export const SKIN_PALETTE = freezeList(P.skin);
export const HAIR_PALETTE = freezeList(P.hair);
export const HAT_PALETTE = freezeList(P.hat);
export const HEAD_PALETTE = mergePalettes('hair', 'hat');

export const FACE_HAIR_COLORS = freezeList(P.faceHair);
export const MASK_COLORS = freezeList(P.mask);
export const EYEWEAR_COLORS = freezeList(P.eyewear);
export const FACE_PROP_COLORS = freezeList(P.faceProp);
export const OXYGEN_COLORS = freezeList(P.oxygen);
export const FACE_PALETTE = mergePalettes('faceHair', 'mask', 'eyewear', 'faceProp', 'oxygen');

export const TEE_COLORS = freezeList(P.tee);
export const HOODIE_COLORS = freezeList(P.hoodie);
export const VARSITY_COLORS = freezeList(P.varsity);
export const CARDIGAN_COLORS = freezeList(P.cardigan);
export const OVERALL_COLORS = freezeList(P.overall);
export const BANYAN_COLORS = freezeList(P.banyan);
export const HAWAIIAN_COLORS = freezeList(P.hawaiian);
export const ROBE_COLORS = freezeList(P.robe);
export const CLOTHING_PALETTE = mergePalettes(
  'tee',
  'hoodie',
  'varsity',
  'cardigan',
  'overall',
  'banyan',
  'hawaiian',
  'robe'
);

export const WRIST_PALETTE = freezeList(P.wrist);
export const PANTS_COLORS = freezeList(P.pants);
export const TOWEL_COLORS = freezeList(P.towel);
export const UNDERWEAR_COLORS = freezeList(P.underwear);
export const LEGS_PALETTE = mergePalettes('pants', 'towel', 'underwear');

const HAIR_HEAD_IDS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 16, 17, 18, 25, 26, 27, 28, 29, 30]);

export const HEAD_META = Object.freeze([
  { id: 0, colors: null },
  ...Array.from({ length: 31 }, (_, idx) => {
    const id = idx + 1;
    return { id, colors: HAIR_HEAD_IDS.has(id) ? HAIR_PALETTE : HAT_PALETTE };
  })
]);

export const FACE_META = Object.freeze(
  catalog.faceMeta.map((m) =>
    m
      ? Object.freeze({
          id: m.id,
          hidesEyes: m.hidesEyes,
          hidesNose: m.hidesNose,
          colors: freezeList(P[m.palette])
        })
      : null
  )
);

export const BODY_META = Object.freeze(
  catalog.bodyPalettes.map((key, idx) => (key ? { id: idx, colors: freezeList(P[key]) } : null))
);

export const LEGS_META = Object.freeze([
  null,
  { id: 1, colors: PANTS_COLORS },
  { id: 2, colors: PANTS_COLORS },
  { id: 3, colors: PANTS_COLORS },
  { id: 4, colors: PANTS_COLORS },
  { id: 5, colors: PANTS_COLORS },
  { id: 6, colors: PANTS_COLORS },
  { id: 7, colors: TOWEL_COLORS },
  { id: 8, colors: UNDERWEAR_COLORS },
  { id: 9, colors: UNDERWEAR_COLORS },
  { id: 10, colors: PANTS_COLORS },
  { id: 11, colors: PANTS_COLORS },
  { id: 12, colors: PANTS_COLORS }
]);

const META_BY_CAT = Object.freeze({
  head: HEAD_META,
  face: FACE_META,
  body: BODY_META,
  legs: LEGS_META
});

const HEAD_STYLE_IDS = Object.freeze([
  0, 1, 2, 3, 4, 16, 17, 18, 5, 6, 25, 26, 27, 7, 28, 29, 8, 30, 13, 14, 19, 31, 20, 9, 21, 10, 11,
  15, 12, 22, 23, 24
]);
const FACE_STYLE_IDS = Object.freeze([
  0, 6, 7, 8, 9, 13, 14, 15, 10, 11, 16, 17, 18, 19, 12, 20, 21
]);
const BODY_STYLE_IDS = Object.freeze([
  1, 2, 11, 5, 6, 4, 8, 3, 12, 7, 9, 13, 14, 15, 16, 10
]);
const LEGS_STYLE_IDS = Object.freeze([1, 2, 3, 10, 11, 4, 5, 8, 9, 6, 7, 12]);

export const AVATAR_CATEGORIES = Object.freeze([
  { id: 'skin', label: 'Skin', colors: SKIN_PALETTE, count: 1, hasNone: false },
  {
    id: 'head',
    label: 'Head',
    colors: HEAD_PALETTE,
    count: HEAD_STYLE_IDS.length,
    hasNone: true,
    styles: HEAD_STYLE_IDS
  },
  {
    id: 'face',
    label: 'Face',
    colors: FACE_PALETTE,
    count: FACE_STYLE_IDS.length,
    hasNone: true,
    styles: FACE_STYLE_IDS
  },
  {
    id: 'body',
    label: 'Top',
    colors: CLOTHING_PALETTE,
    count: BODY_STYLE_IDS.length,
    hasNone: false,
    styles: BODY_STYLE_IDS
  },
  { id: 'wrist', label: 'Wrist', colors: WRIST_PALETTE, count: 13, hasNone: true },
  {
    id: 'legs',
    label: 'Leg',
    colors: LEGS_PALETTE,
    count: LEGS_STYLE_IDS.length,
    hasNone: false,
    styles: LEGS_STYLE_IDS
  }
]);

export function getCategoryStyleIds(cat) {
  if (!cat) return [];
  if (cat.styles) return [...cat.styles];
  const start = cat.hasNone ? 0 : 1;
  return Array.from({ length: cat.count }, (_, i) => start + i);
}

export const DEFAULT_AVATAR_CONFIG = Object.freeze(
  Object.fromEntries(Object.entries(catalog.defaults).map(([k, v]) => [k, Object.freeze({ ...v })]))
);

export const CUTE_ANIMAL_NAMES = Object.freeze([...animalNames]);

export function isEyesHiddenByFace(faceStyle) {
  return Boolean(FACE_META[faceStyle]?.hidesEyes);
}

export function getAvailableColors(catId, styleIdx) {
  const cat = AVATAR_CATEGORIES.find((c) => c.id === catId);
  if (!cat) return [];
  if (cat.hasNone && styleIdx === 0) return [];
  return META_BY_CAT[catId]?.[styleIdx]?.colors || cat.colors;
}

function migrateLegacyConfig(config) {
  if (config.head || !config.hair) return config;
  const hatS = Number(config.hat?.s) || 0;
  const hairS = Number(config.hair?.s) || 0;
  let mappedHat = catalog.legacyHatStyle[hatS];
  if (mappedHat === 9 && hairS === 6) mappedHat = 10;
  return {
    ...config,
    head: mappedHat
      ? {
          s: mappedHat,
          c:
            config.hat?.c ||
            (mappedHat === 13
              ? '#232632'
              : mappedHat === 14
                ? '#E85D88'
                : mappedHat === 15
                  ? '#2E8B57'
                  : '#DC3535')
        }
      : { s: hairS, c: config.hair?.c || '#2C1D17' },
    face: { s: 0, c: '#1B1D26' }
  };
}

export function sanitizeAvatarConfig(config = {}) {
  const src = migrateLegacyConfig(config || {});
  const out = {};
  for (const cat of AVATAR_CATEGORIES) {
    const def = DEFAULT_AVATAR_CONFIG[cat.id];
    const slot = src?.[cat.id];
    const rawS = Number(slot?.s);
    let s;
    if (cat.styles) {
      s = Number.isInteger(rawS) && cat.styles.includes(rawS) ? rawS : def.s;
    } else {
      const minS = cat.hasNone ? 0 : 1;
      const maxS = cat.hasNone ? cat.count - 1 : cat.count;
      s = Number.isInteger(rawS) ? Math.max(minS, Math.min(maxS, rawS)) : def.s;
    }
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
  out.eyes = { ...DEFAULT_AVATAR_CONFIG.eyes };
  return out;
}

export function pickRandomAnimalName(rng = Math.random) {
  return CUTE_ANIMAL_NAMES[Math.floor(rng() * CUTE_ANIMAL_NAMES.length)] || 'Panda';
}

export function createRandomAvatarConfig(rng = Math.random) {
  const out = {};
  for (const cat of AVATAR_CATEGORIES) {
    const ids = getCategoryStyleIds(cat);
    const s = ids[Math.floor(rng() * ids.length)];
    const palette = getAvailableColors(cat.id, s);
    const pool = palette.length ? palette : cat.colors;
    out[cat.id] = { s, c: pool[Math.floor(rng() * pool.length)] };
  }
  return sanitizeAvatarConfig(out);
}
