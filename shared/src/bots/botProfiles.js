import { CUTE_ANIMAL_NAMES } from '../avatarSchema.js';

const THINK_BIASES = ['aggressive', 'saver', 'balanced'];

export function pickUniqueBotNames(count, excludeName) {
  const blocked = (excludeName || '').trim().toLowerCase();
  const pool = CUTE_ANIMAL_NAMES.filter((n) => n.toLowerCase() !== blocked);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Array.from({ length: count }, (_, i) => pool[i % pool.length]);
}

export function createBotTraits(seats) {
  const traits = new Map();
  for (const s of seats) {
    if (!s.isBot) continue;
    traits.set(s.id, {
      unoRemember: 0.64 + Math.random() * 0.24,
      lateUnoChance: 0.25 + Math.random() * 0.22,
      mistakeChance: 0.03 + Math.random() * 0.03,
      falseUnoChance: 0.015 + Math.random() * 0.02,
      catchChance: 0.5 + Math.random() * 0.32,
      catchDelayMs: 950 + Math.random() * 1450,
      paceMs: 950 + Math.random() * 1150,
      thinkBias: THINK_BIASES[Math.floor(Math.random() * THINK_BIASES.length)]
    });
  }
  return traits;
}
