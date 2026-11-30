import { LIMITS, MISTAKE_MODES, UNO_COLORS } from './constants.js';

export const NUMBER_VALUES = Object.freeze(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
export const ACTION_VALUES = Object.freeze(['skip', 'reverse', '+2']);
export const WILD_VALUES = Object.freeze(['wild', 'wild4']);

const NUMBER_SET = new Set(NUMBER_VALUES);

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

export function getDeckCount(playerCount, startingCards) {
  return Math.max(1, Math.ceil((playerCount * startingCards) / LIMITS.DECK_DEAL_CAP));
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

export function isStackPlayable(card, topCard, pendingDraw, settings) {
  if (!card || !topCard || !settings?.stackDraw || pendingDraw <= 0) return false;
  if (topCard.value === '+2') return card.value === '+2';
  if (topCard.value === 'wild4') return card.value === 'wild4';
  return false;
}

export function isPlayLegalForSettings(card, topCard, activeColor, pendingDraw, settings) {
  if (!card) return false;
  if (settings?.mistakeMode === MISTAKE_MODES.FULL_FREEDOM) return true;
  if (pendingDraw > 0) return isStackPlayable(card, topCard, pendingDraw, settings);
  return isLegalPlay(card, topCard, activeColor);
}

export function canTwinMerge(first, second) {
  if (!first || !second || first.id === second.id) return false;
  if (first.color === 'wild' || !NUMBER_SET.has(first.value)) return false;
  return first.color === second.color && first.value === second.value;
}

export function hasTwinPair(hand) {
  if (!Array.isArray(hand) || hand.length < 2) return false;
  const seen = new Set();
  for (const card of hand) {
    if (!card || card.color === 'wild' || !NUMBER_SET.has(card.value)) continue;
    const key = `${card.color}_${card.value}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}
