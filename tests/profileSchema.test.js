import { describe, expect, it } from 'vitest';
import {
  AVATAR_CATEGORIES,
  BANYAN_COLORS,
  CUTE_ANIMAL_NAMES,
  DEFAULT_AVATAR_CONFIG,
  LIMITS,
  TOWEL_COLORS,
  createRandomAvatarConfig,
  getAvailableColors,
  getCategoryStyleIds,
  isEyesHiddenByFace,
  pickRandomAnimalName,
  sanitizeAvatarConfig
} from '@uno/shared';

describe('avatar and animal name randomizers', () => {
  it('keeps all cute animal names unique and between 4 and 8 letters', () => {
    expect(CUTE_ANIMAL_NAMES.length).toBe(200);
    expect(new Set(CUTE_ANIMAL_NAMES).size).toBe(CUTE_ANIMAL_NAMES.length);
    for (const name of CUTE_ANIMAL_NAMES) {
      expect(name.length).toBeGreaterThanOrEqual(4);
      expect(name.length).toBeLessThanOrEqual(8);
      expect(name.length).toBeLessThanOrEqual(LIMITS.NAME_MAX_LEN);
    }
  });

  it('picks names deterministically from CUTE_ANIMAL_NAMES when seeded', () => {
    expect(pickRandomAnimalName(() => 0)).toBe(CUTE_ANIMAL_NAMES[0]);
    expect(pickRandomAnimalName(() => 0.999)).toBe(CUTE_ANIMAL_NAMES[CUTE_ANIMAL_NAMES.length - 1]);
  });

  it('generates valid randomized avatars covering all AVATAR_CATEGORIES with fixed default eyes', () => {
    for (let i = 0; i < 40; i++) {
      const cfg = createRandomAvatarConfig();
      expect(Object.keys(cfg)).toEqual([...AVATAR_CATEGORIES.map((c) => c.id), 'eyes']);
      expect(cfg.eyes).toEqual({ s: 1, c: '#1A1C24' });
      expect(cfg.eyes).toEqual(DEFAULT_AVATAR_CONFIG.eyes);
      for (const cat of AVATAR_CATEGORIES) {
        const slot = cfg[cat.id];
        expect(getCategoryStyleIds(cat)).toContain(slot.s);
        expect(cat.colors).toContain(slot.c);
      }
      expect(sanitizeAvatarConfig(cfg)).toEqual(cfg);
    }
  });

  it('enforces category order, neutral default mouth, legacy lip migration, and preset colors', () => {
    expect(AVATAR_CATEGORIES.map((c) => c.id)).toEqual([
      'skin',
      'head',
      'face',
      'body',
      'wrist',
      'legs'
    ]);
    const faceCat = AVATAR_CATEGORIES.find((c) => c.id === 'face');
    expect(faceCat.hasNone).toBe(true);
    expect(getCategoryStyleIds(faceCat)).toEqual([
      0, 6, 7, 8, 9, 13, 14, 15, 10, 11, 16, 17, 18, 19, 12, 20, 21
    ]);
    expect(DEFAULT_AVATAR_CONFIG.face.s).toBe(0);

    for (const legacyFace of [1, 2, 3, 4, 5]) {
      const cleaned = sanitizeAvatarConfig({
        face: { s: legacyFace, c: '#D9536F' },
        eyes: { s: 9, c: '#E53935' }
      });
      expect(cleaned.face.s).toBe(0);
      expect(cleaned.eyes).toEqual({ s: 1, c: '#1A1C24' });
    }

    expect(sanitizeAvatarConfig({ face: { s: 10, c: '#226CE0' } }).face).toEqual({
      s: 10,
      c: '#226CE0'
    });
    expect(isEyesHiddenByFace(12)).toBe(true);
    expect(isEyesHiddenByFace(16)).toBe(true);
    expect(isEyesHiddenByFace(19)).toBe(true);
    expect(isEyesHiddenByFace(20)).toBe(true);
    expect(isEyesHiddenByFace(21)).toBe(true);
    expect(isEyesHiddenByFace(17)).toBe(false);
    expect(isEyesHiddenByFace(18)).toBe(false);
    expect(isEyesHiddenByFace(10)).toBe(false);
    expect(isEyesHiddenByFace(11)).toBe(false);
    expect(isEyesHiddenByFace(0)).toBe(false);
    expect(getAvailableColors('face', 0)).toEqual([]);
    expect(getAvailableColors('head', 0)).toEqual([]);
    expect(getAvailableColors('body', 10)).toEqual(BANYAN_COLORS);
    expect(getAvailableColors('legs', 7)).toEqual(TOWEL_COLORS);

    const migrated = sanitizeAvatarConfig({
      hair: { s: 6, c: '#2C1D17' },
      hat: { s: 1, c: '#DC3535' }
    });
    expect(migrated.head).toEqual({ s: 10, c: '#DC3535' });
    expect(migrated.face.s).toBe(0);
  });
});
