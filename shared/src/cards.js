import { LIMITS, UNO_COLORS } from './constants.js';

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

export function isLegalPlay(card, topCard, activeColor) {
  if (!card) return false;
  if (!topCard || card.color === 'wild') return true;
  return card.color === activeColor || card.value === topCard.value;
}

export function canTwinMerge(first, second) {
  if (!first || !second || first.id === second.id) return false;
  if (first.color === 'wild' || !NUMBER_SET.has(first.value)) return false;
  return first.color === second.color && first.value === second.value;
}
