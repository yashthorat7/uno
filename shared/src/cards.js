import { MISTAKE_MODES, UNO_COLORS } from './constants.js';

export const NUMBER_VALUES = Object.freeze(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
export const ACTION_VALUES = Object.freeze(['skip', 'reverse', '+2']);
export const WILD_VALUES = Object.freeze(['wild', 'wild4']);

const TWINNABLE_SET = new Set([...NUMBER_VALUES, ...ACTION_VALUES]);

export function isTwinEligible(card) {
  return Boolean(card && card.color !== 'wild' && TWINNABLE_SET.has(card.value));
}

export function shuffleCards(cards) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function createDeck(startId = 1) {
  const deck = [];
  let id = startId;

  for (const color of UNO_COLORS) {
    deck.push({ id: id++, color, value: '0' });
    for (const value of [...NUMBER_VALUES.slice(1), ...ACTION_VALUES]) {
      deck.push({ id: id++, color, value }, { id: id++, color, value });
    }
  }

  for (let i = 0; i < 4; i++) {
    deck.push({ id: id++, color: 'wild', value: 'wild' });
    deck.push({ id: id++, color: 'wild', value: 'wild4' });
  }

  return deck;
}

export function getDeckCount(playerCount) {
  return playerCount > 5 ? 2 : 1;
}

export function createShoe(playerCount, startingCards) {
  const decks = getDeckCount(playerCount, startingCards);
  const shoe = [];
  for (let i = 0; i < decks; i++) {
    shoe.push(...createDeck(shoe.length + 1));
  }
  return shuffleCards(shoe);
}

export function pullCardsFromShoe(deck, discardPile, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    if (deck.length === 0 && discardPile.length > 1) {
      const top = discardPile.pop();
      const recycled = discardPile.splice(0);
      discardPile.push(top);
      shuffleCards(recycled);
      deck.push(...recycled);
    }
    const card = deck.pop();
    if (card) out.push(card);
  }
  return out;
}

export function isLegalPlay(card, topCard, activeColor) {
  if (!card) return false;
  if (!topCard || card.color === 'wild') return true;
  return card.color === activeColor || card.value === topCard.value;
}

function resolveStackFlags(settings) {
  const legacy = settings?.stackDraw;
  const stackPlus2 =
    settings?.stackPlus2 !== undefined ? Boolean(settings.stackPlus2) : Boolean(legacy);
  const stackPlus4 =
    settings?.stackPlus4 !== undefined ? Boolean(settings.stackPlus4) : Boolean(legacy);
  const stackPlus4OnPlus2 = Boolean(settings?.stackPlus4OnPlus2);
  return { stackPlus2, stackPlus4, stackPlus4OnPlus2 };
}

export function canAnyStackOn(cardValue, settings) {
  const { stackPlus2, stackPlus4, stackPlus4OnPlus2 } = resolveStackFlags(settings);
  if (cardValue === '+2') return stackPlus2 || stackPlus4OnPlus2;
  if (cardValue === 'wild4') return stackPlus4;
  return false;
}

export function isStackPlayable(card, topCard, pendingDraw, settings) {
  if (!card || !topCard || pendingDraw <= 0) return false;
  const { stackPlus2, stackPlus4, stackPlus4OnPlus2 } = resolveStackFlags(settings);
  if (topCard.value === '+2') {
    return (stackPlus2 && card.value === '+2') || (stackPlus4OnPlus2 && card.value === 'wild4');
  }
  if (topCard.value === 'wild4') {
    return stackPlus4 && card.value === 'wild4';
  }
  return false;
}

export function isWild4RestrictedBlocked(card, hand, activeColor, settings) {
  if (!card || card.value !== 'wild4' || !settings?.restrictWild4) return false;
  if (!Array.isArray(hand) || !activeColor || activeColor === 'wild') return false;
  return hand.some((c) => c && c.color !== 'wild' && c.color === activeColor);
}

export function isPlayLegalForSettings(
  card,
  topCard,
  activeColor,
  pendingDraw,
  settings,
  hand = null
) {
  if (!card) return false;
  if (settings?.mistakeMode === MISTAKE_MODES.FULL_FREEDOM) return true;
  if (pendingDraw > 0) return isStackPlayable(card, topCard, pendingDraw, settings);
  if (!isLegalPlay(card, topCard, activeColor)) return false;
  if (hand && isWild4RestrictedBlocked(card, hand, activeColor, settings)) return false;
  return true;
}

export function canTwinMerge(first, second, settings = null) {
  if (settings?.allowTwins === false) return false;
  if (!isTwinEligible(first) || !isTwinEligible(second) || first.id === second.id) return false;
  return first.color === second.color && first.value === second.value;
}

export function hasTwinPair(hand, settings = null) {
  if (settings?.allowTwins === false) return false;
  if (!Array.isArray(hand) || hand.length < 2) return false;
  const seen = new Set();
  for (const card of hand) {
    if (!isTwinEligible(card)) continue;
    const key = `${card.color}_${card.value}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}
