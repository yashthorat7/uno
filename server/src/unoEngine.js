import { createUnoMatchState } from '@uno/shared';

export function createUnoMatch(seats, settings, hooks = {}) {
  return createUnoMatchState(seats, settings, hooks);
}
