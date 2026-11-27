import { create } from 'zustand';
import { LIMITS, UNO_COLORS, canTwinMerge } from '@uno/shared';
import { eventBus } from '@/utils/eventBus.js';

const INITIAL_HAND = [
  { id: 1, color: 'red', value: '7' },
  { id: 2, color: 'red', value: '7' },
  { id: 3, color: 'blue', value: 'skip' },
  { id: 4, color: 'yellow', value: '+2' },
  { id: 5, color: 'wild', value: 'wild' },
  { id: 6, color: 'green', value: '4' }
];

const INITIAL_OPPONENTS = [
  { id: 'maya', name: 'Maya', count: 4, rank: null },
  { id: 'leo', name: 'Leo', count: 2, rank: null },
  { id: 'zoe', name: 'Zoe', count: 5, rank: null }
];

const INITIAL_HISTORY = [
  { id: 'h1', player: 'Maya', action: 'played', color: 'green', value: '5' },
  { id: 'h2', player: 'Leo', action: 'played', color: 'red', value: '5' },
  { id: 'h3', player: 'Zoe', action: 'drew', color: null, value: '1' }
];

let nextDummyCardId = 100;

export const useGameStore = create((set, get) => ({
  hand: INITIAL_HAND,
  opponents: INITIAL_OPPONENTS,
  discardTop: { id: 99, color: 'red', value: '5' },
  history: INITIAL_HISTORY,
  turnSeatId: 'you',
  direction: 1,
  activeColor: 'red',
  turnSecondsLeft: 30,
  turnLimit: 30,
  hasDrawn: false,
  mergeTwins: false,
  unoCalled: false,
  pendingWildCard: null,
  wildBanner: null,
  unoBanner: null,
  activeVote: null,
  lastEmote: null,
  podium: [],

  initDummyMatch(seats, turnLimit = 30) {
    const opponents = seats
      .filter((s) => s.id !== 'you')
      .map((s, idx) => ({ id: s.id, name: s.name, count: 4 + (idx % 3), rank: null }));
    set({
      hand: INITIAL_HAND,
      opponents: opponents.length ? opponents : INITIAL_OPPONENTS,
      discardTop: { id: 99, color: 'red', value: '5' },
      history: INITIAL_HISTORY,
      turnSeatId: 'you',
      direction: 1,
      activeColor: 'red',
      turnSecondsLeft: turnLimit || 30,
      turnLimit,
      hasDrawn: false,
      mergeTwins: false,
      unoCalled: false,
      pendingWildCard: null,
      wildBanner: null,
      unoBanner: null,
      activeVote: null,
      lastEmote: null,
      podium: []
    });
  },

  playCard(cardId) {
    const state = get();
    const card = state.hand.find((c) => c.id === cardId);
    if (!card) return;

    if (card.color === 'wild') {
      set({ pendingWildCard: card });
      return;
    }

    let playedIds = [card.id];
    if (state.mergeTwins) {
      const twin = state.hand.find((c) => canTwinMerge(card, c));
      if (twin) playedIds = [card.id, twin.id];
    }

    const nextHand = state.hand.filter((c) => !playedIds.includes(c.id));
    const entry = {
      id: `h_${Date.now()}`,
      player: 'You',
      action: playedIds.length > 1 ? 'twin' : 'played',
      color: card.color,
      value: card.value
    };

    eventBus.emit('game:play', { cards: playedIds, color: card.color, value: card.value });

    set({
      hand: nextHand,
      discardTop: card,
      activeColor: card.color,
      hasDrawn: false,
      history: [entry, ...state.history]
    });

    if (nextHand.length === 0) get().triggerDummyWin();
  },

  pickWildColor(color) {
    const state = get();
    const card = state.pendingWildCard;
    if (!card) return;
    const nextHand = state.hand.filter((c) => c.id !== card.id);
    const entry = {
      id: `h_${Date.now()}`,
      player: 'You',
      action: 'wild',
      color,
      value: card.value
    };
    eventBus.emit('game:wild', { cardId: card.id, color });
    set({
      hand: nextHand,
      discardTop: card,
      activeColor: color,
      pendingWildCard: null,
      hasDrawn: false,
      wildBanner: { player: 'You', color, expiresAt: Date.now() + LIMITS.WILD_CALL_SEC * 1000 },
      history: [entry, ...state.history]
    });
    if (nextHand.length === 0) get().triggerDummyWin();
  },

  cancelWildPick() {
    set({ pendingWildCard: null });
  },

  drawCard() {
    const state = get();
    const color = UNO_COLORS[nextDummyCardId % UNO_COLORS.length];
    const values = ['2', '6', '9', 'reverse', '+2'];
    const card = { id: ++nextDummyCardId, color, value: values[nextDummyCardId % values.length] };
    const entry = { id: `h_${Date.now()}`, player: 'You', action: 'drew', color: null, value: '1' };
    eventBus.emit('game:draw', { card });
    set({
      hand: [...state.hand, card],
      hasDrawn: true,
      unoCalled: false,
      history: [entry, ...state.history]
    });
  },

  passTurn() {
    const state = get();
    const seats = ['you', ...state.opponents.map((o) => o.id)];
    const curIdx = seats.indexOf(state.turnSeatId);
    const nextSeat = seats[(curIdx + 1) % seats.length];
    const entry = {
      id: `h_${Date.now()}`,
      player: 'You',
      action: 'passed',
      color: null,
      value: ''
    };
    set({
      hasDrawn: false,
      turnSeatId: nextSeat,
      turnSecondsLeft: state.turnLimit || 30,
      history: [entry, ...state.history]
    });
  },

  toggleMergeTwins() {
    set({ mergeTwins: !get().mergeTwins });
  },

  callUno(playerName = 'You') {
    eventBus.emit('game:uno', { playerName });
    set({
      unoCalled: true,
      unoBanner: { player: playerName, id: Date.now() }
    });
  },

  clearUnoBanner() {
    set({ unoBanner: null });
  },

  clearWildBanner() {
    set({ wildBanner: null });
  },

  startVoteKick(opponent) {
    const totalActive = get().opponents.length + 1;
    set({
      activeVote: {
        targetId: opponent.id,
        targetName: opponent.name,
        yesIds: ['you'],
        noIds: [],
        totalActive,
        expiresAt: Date.now() + LIMITS.VOTE_WINDOW_MS
      }
    });
  },

  castVote(approve) {
    const vote = get().activeVote;
    if (!vote) return;
    const yesIds = approve
      ? Array.from(new Set([...vote.yesIds, 'you']))
      : vote.yesIds.filter((id) => id !== 'you');
    const noIds = !approve
      ? Array.from(new Set([...vote.noIds, 'you']))
      : vote.noIds.filter((id) => id !== 'you');
    set({ activeVote: { ...vote, yesIds, noIds } });
  },

  closeVote() {
    set({ activeVote: null });
  },

  sendEmote(emote) {
    eventBus.emit('avatar:emote', emote);
    set({ lastEmote: { ...emote, ts: Date.now() } });
  },

  tickTurnTimer() {
    const state = get();
    if (!state.turnLimit) return;
    const next = state.turnSecondsLeft <= 1 ? state.turnLimit : state.turnSecondsLeft - 1;
    set({ turnSecondsLeft: next });
  },

  triggerDummyWin() {
    const opps = get().opponents;
    const podium = [
      { id: 'you', name: 'You', rank: 1 },
      ...opps.map((o, idx) => ({ id: o.id, name: o.name, rank: idx + 2 }))
    ];
    set({ podium });
  },

  resetDummyMatch() {
    set({
      hand: INITIAL_HAND,
      discardTop: { id: 99, color: 'red', value: '5' },
      activeColor: 'red',
      hasDrawn: false,
      unoCalled: false,
      wildBanner: null,
      unoBanner: null,
      activeVote: null,
      podium: [],
      turnSeatId: 'you',
      turnSecondsLeft: get().turnLimit || 30
    });
  }
}));
