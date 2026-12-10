import { canAnyStackOn } from '../cards.js';

export function resolveCardEffects({
  lastCard,
  cardsCount,
  playerId,
  settings,
  activeCount,
  direction,
  pendingDraw,
  nextActiveSeat,
  pullCards,
  hands,
  unoTracker
}) {
  let nextDirection = direction;
  let nextPendingDraw = pendingDraw;
  let steps = 1;
  let victimId = null;
  let victimDrawnCount = 0;
  const affectedIds = [];

  if (lastCard.value === 'reverse') {
    if (activeCount === 2 && settings.reverseAsSkipInTwo !== false) {
      steps = 2;
    } else if (cardsCount % 2 === 1) {
      nextDirection = -direction;
    }
  } else if (lastCard.value === 'skip') {
    steps = activeCount === 2 ? 2 : 1 + cardsCount;
  } else if (lastCard.value === '+2' || lastCard.value === 'wild4') {
    const amt = lastCard.value === '+2' ? 2 * cardsCount : 4;
    if (canAnyStackOn(lastCard.value, settings)) {
      nextPendingDraw += amt;
      steps = 1;
    } else {
      const totalDeal = nextPendingDraw + amt;
      nextPendingDraw = 0;
      victimId = nextActiveSeat(playerId, 1, nextDirection);
      const dealt = pullCards(totalDeal);
      (hands.get(victimId) || []).push(...dealt);
      unoTracker.clearPreCall(victimId);
      victimDrawnCount = dealt.length;
      affectedIds.push(victimId);
      steps = settings.skipAfterDrawPenalty !== false ? 2 : 1;
    }
  }

  return {
    direction: nextDirection,
    pendingDraw: nextPendingDraw,
    steps,
    victimId,
    victimDrawnCount,
    affectedIds
  };
}
