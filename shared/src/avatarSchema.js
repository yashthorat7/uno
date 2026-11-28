import animalNames from './data/animalNames.json' with { type: 'json' };
import catalog from './data/avatarCatalog.json' with { type: 'json' };

const P = catalog.palettes;
const freezeList = (list) => Object.freeze([...list]);
const mergePalettes = (...keys) => Object.freeze([...new Set(keys.flatMap((k) => P[k]))]);

export const SKIN_PALETTE = freezeList(P.skin);
export const HAIR_PALETTE = freezeList(P.hair);
export const HAT_PALETTE = freezeList(P.hat);
export const HEAD_PALETTE = mergePalettes('hair', 'hat');

export const EYE_NATURAL_PALETTE = freezeList(P.eyeNatural);
export const EYEWEAR_PALETTE = freezeList(P.eyewear);
export const EYE_PALETTE = mergePalettes('eyeNatural', 'eyewear');

export const MOUTH_COLORS = freezeList(P.mouth);
export const LIP_COLORS = freezeList(P.lip);
export const FACE_HAIR_COLORS = freezeList(P.faceHair);
export const MASK_COLORS = freezeList(P.mask);
export const OXYGEN_COLORS = freezeList(P.oxygen);
export const FACE_PALETTE = mergePalettes('mouth', 'lip', 'faceHair', 'mask', 'oxygen');

export const TEE_COLORS = freezeList(P.tee);
export const HOODIE_COLORS = freezeList(P.hoodie);
export const VARSITY_COLORS = freezeList(P.varsity);
export const CARDIGAN_COLORS = freezeList(P.cardigan);
export const OVERALL_COLORS = freezeList(P.overall);
export const BANYAN_COLORS = freezeList(P.banyan);
export const CLOTHING_PALETTE = mergePalettes(
  'tee',
  'hoodie',
  'varsity',
  'cardigan',
  'overall',
  'banyan'
);

export const WRIST_PALETTE = freezeList(P.wrist);
export const PANTS_COLORS = freezeList(P.pants);
export const TOWEL_COLORS = freezeList(P.towel);
export const UNDERWEAR_COLORS = freezeList(P.underwear);
export const LEGS_PALETTE = mergePalettes('pants', 'towel', 'underwear');

export const HEAD_META = Object.freeze([
  { id: 0, colors: null },
  ...Array.from({ length: 8 }, (_, i) => ({ id: i + 1, colors: HAIR_PALETTE })),
  ...Array.from({ length: 7 }, (_, i) => ({ id: i + 9, colors: HAT_PALETTE }))
]);

export const EYES_META = Object.freeze([
  null,
  ...Array.from({ length: 8 }, (_, i) => ({ id: i + 1, colors: EYE_NATURAL_PALETTE })),
  { id: 9, colors: EYEWEAR_PALETTE },
  { id: 10, colors: EYEWEAR_PALETTE }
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
  ...Array.from({ length: 6 }, (_, i) => ({ id: i + 1, colors: PANTS_COLORS })),
  { id: 7, colors: TOWEL_COLORS },
  { id: 8, colors: UNDERWEAR_COLORS }
]);

const META_BY_CAT = Object.freeze({
  head: HEAD_META,
  eyes: EYES_META,
  face: FACE_META,
  body: BODY_META,
  legs: LEGS_META
});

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
    out[cat.id] = { s, c: pool[Math.floor(rng() * pool.length)] };
  }
  return sanitizeAvatarConfig(out);
}
