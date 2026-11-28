import { describe, expect, it } from 'vitest';
import {
  AVATAR_CATEGORIES,
  BANYAN_COLORS,
  CUTE_ANIMAL_NAMES,
  EYE_NATURAL_PALETTE,
  LIMITS,
  TOWEL_COLORS,
  createRandomAvatarConfig,
  getAvailableColors,
  isEyesHiddenByFace,
  pickRandomAnimalName,
  sanitizeAvatarConfig
} from '@uno/shared';

describe('avatar and animal name randomizers', () => {
  it('keeps all cute animal names between 4 and 8 letters', () => {
    expect(CUTE_ANIMAL_NAMES.length).toBeGreaterThan(10);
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

  it('generates valid randomized avatars covering all AVATAR_CATEGORIES', () => {
    for (let i = 0; i < 40; i++) {
      const cfg = createRandomAvatarConfig();
      expect(Object.keys(cfg)).toEqual(AVATAR_CATEGORIES.map((c) => c.id));
      for (const cat of AVATAR_CATEGORIES) {
        const slot = cfg[cat.id];
        const minS = cat.hasNone ? 0 : 1;
        const maxS = cat.hasNone ? cat.count - 1 : cat.count;
        expect(slot.s).toBeGreaterThanOrEqual(minS);
        expect(slot.s).toBeLessThanOrEqual(maxS);
        expect(cat.colors).toContain(slot.c);
      }
      expect(sanitizeAvatarConfig(cfg)).toEqual(cfg);
    }
  });

  it('enforces category order, mask-eye hiding, and preset color scopes', () => {
    expect(AVATAR_CATEGORIES.map((c) => c.id)).toEqual([
      'skin',
      'head',
      'eyes',
      'face',
      'body',
      'wrist',
      'legs'
    ]);
    expect(isEyesHiddenByFace(12)).toBe(true);
    expect(isEyesHiddenByFace(10)).toBe(false);
    expect(isEyesHiddenByFace(11)).toBe(false);
    expect(getAvailableColors('head', 0)).toEqual([]);
    expect(getAvailableColors('eyes', 1)).toEqual(EYE_NATURAL_PALETTE);
    expect(getAvailableColors('eyes', 7)).toEqual(EYE_NATURAL_PALETTE);
    expect(getAvailableColors('body', 10)).toEqual(BANYAN_COLORS);
    expect(getAvailableColors('legs', 7)).toEqual(TOWEL_COLORS);
    expect(EYE_NATURAL_PALETTE).not.toContain('#E53935');

    const migrated = sanitizeAvatarConfig({
      hair: { s: 6, c: '#2C1D17' },
      hat: { s: 1, c: '#DC3535' }
    });
    expect(migrated.head).toEqual({ s: 10, c: '#DC3535' });
  });
});
