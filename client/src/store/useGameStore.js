import { create } from 'zustand';
import { EVENTS, MISTAKE_MODES, canTwinMerge, isLegalPlay } from '@uno/shared';
import { getActiveBotMatch } from '@/game/botMatch.js';
import { emitSocket } from '@/net/socket.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { tapHaptic } from '@/utils/haptics.js';

export const useGameStore = create((set, get) => ({
  hand: [],
  opponents: [],
  discardTop: { id: 0, color: 'red', value: '0' },
  history: [],
  turnSeatId: null,
  turnExpiresAt: null,
  turnSecondsLeft: 30,
  turnLimit: 30,
  direction: 1,
  activeColor: 'red',
  hasDrawn: false,
  pendingDraw: 0,
  mergeTwins: false,
  unoCalled: false,
  pendingWildCardIds: null,
  activeVote: null,
  podium: [],
  over: false,
  optimisticRollback: null,

  clearMatch() {
    set({
      hand: [],
      opponents: [],
      history: [],
      turnSeatId: null,
      turnExpiresAt: null,
      hasDrawn: false,
      pendingDraw: 0,
      mergeTwins: false,
      unoCalled: false,
      pendingWildCardIds: null,
      activeVote: null,
      podium: [],
      over: false,
      optimisticRollback: null
    });
  },

  applySnapshot(snapshot) {
    if (!snapshot) return;
    const turnSecondsLeft = snapshot.turnExpiresAt
      ? Math.max(0, Math.ceil((snapshot.turnExpiresAt - Date.now()) / 1000))
      : snapshot.turnLimit || 0;

    set({
      hand: snapshot.hand || [],
      opponents: snapshot.opponents || [],
      discardTop: snapshot.discardTop || { id: 0, color: 'red', value: '0' },
      history: snapshot.history || [],
      turnSeatId: snapshot.turnSeatId,
      turnExpiresAt: snapshot.turnExpiresAt || null,
      turnLimit: snapshot.turnLimit || 0,
      turnSecondsLeft,
      direction: snapshot.direction || 1,
      activeColor: snapshot.activeColor || 'red',
      hasDrawn: Boolean(snapshot.hasDrawn),
      pendingDraw: snapshot.pendingDraw || 0,
      unoCalled: Boolean(snapshot.unoCalled),
      pendingWildCardIds: null,
      podium: snapshot.podium || [],
      over: Boolean(snapshot.over),
      optimisticRollback: null
    });
  },

  applyDelta(delta) {
    if (!delta) return;
    const state = get();
    const myId = useRoomStore.getState().myId;
    const prevHandIds = new Set(state.hand.map((c) => c.id));
    const nextHand = delta.hand !== undefined ? delta.hand : state.hand;

    const opponents = delta.counts
      ? state.opponents
          .filter((o) => delta.counts[o.id] !== undefined)
          .map((o) => ({
            ...o,
            count: delta.counts[o.id],
            rank: delta.actorId === o.id && delta.winnerRank ? delta.winnerRank : o.rank
          }))
      : state.opponents;

    const newlyDrawn = delta.hand ? delta.hand.filter((c) => !prevHandIds.has(c.id)) : [];

    if (delta.kind === 'play') {
      if (delta.actorId !== myId) {
        eventBus.emit('game:play', {
          seatId: delta.actorId,
          cardObj: delta.card,
          cards: delta.twinCount > 1 ? [1, 2] : [1]
        });
      }
      if (delta.unoPenalty) {
        if (delta.actorId === myId) eventBus.emit('game:penalty');
        if (delta.actorId === myId && newlyDrawn.length) {
          eventBus.emit('game:draw', { seatId: myId, cards: newlyDrawn, count: newlyDrawn.length });
        }
      }
      if (delta.victimId && delta.victimDrawnCount > 0) {
        eventBus.emit('game:draw', {
          seatId: delta.victimId,
          cards: delta.victimId === myId ? newlyDrawn : [],
          count: delta.victimDrawnCount
        });
      }
      if (delta.winnerRank) {
        eventBus.emit('game:win', { playerId: delta.actorId, rank: delta.winnerRank });
      }
    } else if (delta.kind === 'bounce') {
      eventBus.emit('game:play', { seatId: delta.actorId, cardObj: delta.card, illegal: true });
      if (newlyDrawn.length || (delta.actorId !== myId && delta.drawnCount > 0)) {
        eventBus.emit('game:draw', {
          seatId: delta.actorId,
          cards: delta.actorId === myId ? newlyDrawn : [],
          count: delta.drawnCount || newlyDrawn.length
        });
      }
    } else if (delta.kind === 'draw' || delta.kind === 'uno_penalty') {
      if (delta.kind === 'uno_penalty' && delta.actorId === myId) {
        eventBus.emit('game:penalty');
      }
      if (newlyDrawn.length || (delta.actorId !== myId && delta.drawnCount > 0)) {
        eventBus.emit('game:draw', {
          seatId: delta.actorId,
          cards: delta.actorId === myId ? newlyDrawn : [],
          count: delta.drawnCount || newlyDrawn.length
        });
      }
    }

    const turnExpiresAt =
      delta.turnExpiresAt !== undefined ? delta.turnExpiresAt : state.turnExpiresAt;
    const turnSecondsLeft = turnExpiresAt
      ? Math.max(0, Math.ceil((turnExpiresAt - Date.now()) / 1000))
      : state.turnLimit;

    set({
      hand: nextHand,
      opponents,
      discardTop: delta.card || state.discardTop,
      history: delta.historyEntry ? [delta.historyEntry, ...state.history] : state.history,
      turnSeatId: delta.turnSeatId || state.turnSeatId,
      turnExpiresAt,
      turnSecondsLeft,
      direction: delta.direction ?? state.direction,
      activeColor: delta.activeColor || state.activeColor,
      hasDrawn:
        delta.turnSeatId && delta.turnSeatId !== myId ? false : (delta.hasDrawn ?? state.hasDrawn),
      pendingDraw: delta.pendingDraw ?? state.pendingDraw,
      unoCalled: delta.unoCalled ?? state.unoCalled,
      podium: delta.podium || state.podium,
      over: delta.over ?? state.over,
      optimisticRollback: null
    });
  },

  rollbackRejected(payload) {
    const state = get();
    const rb = state.optimisticRollback;
    tapHaptic([22, 35, 22]);
    eventBus.emit('game:penalty');
    set({
      hand: payload?.hand || rb?.hand || state.hand,
      discardTop: rb?.discardTop || state.discardTop,
      activeColor: rb?.activeColor || state.activeColor,
      turnSeatId: rb?.turnSeatId || state.turnSeatId,
      hasDrawn: rb?.hasDrawn ?? state.hasDrawn,
      unoCalled: payload?.unoCalled ?? state.unoCalled,
      optimisticRollback: null
    });
  },

  playCard(cardId) {
    const state = get();
    const myId = useRoomStore.getState().myId;
    if (state.over || state.turnSeatId !== myId || state.pendingWildCardIds) return;
    const card = state.hand.find((c) => c.id === cardId);
    if (!card) return;

    const played = [card];
    if (state.mergeTwins) {
      const twin = state.hand.find((c) => canTwinMerge(card, c));
      if (twin) played.push(twin);
    }
    const cardIds = played.map((c) => c.id);

    const room = useRoomStore.getState().currentRoom;
    const roomSettings = room?.settings;
    const mistakeMode = roomSettings?.mistakeMode || MISTAKE_MODES.FREE_FORM;
    const fullFreedom = mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
    const stackLegal =
      state.pendingDraw > 0 &&
      roomSettings?.stackDraw &&
      ((state.discardTop?.value === '+2' && (card.value === '+2' || card.value === 'wild4')) ||
        (state.discardTop?.value === 'wild4' && card.value === 'wild4'));
    const legal = fullFreedom
      ? true
      : state.pendingDraw > 0
        ? stackLegal
        : isLegalPlay(card, state.discardTop, state.activeColor);

    const bot = room?.isBotMatch ? getActiveBotMatch() : null;
    if (!legal) {
      if (mistakeMode === MISTAKE_MODES.STRICT) {
        eventBus.emit('game:penalty');
        return;
      }
      if (bot) bot.playCards({ cardIds });
      else emitSocket(EVENTS.GAME_PLAY, { cardIds });
      return;
    }

    if (card.color === 'wild') {
      set({ pendingWildCardIds: cardIds });
      return;
    }

    const playedSet = new Set(cardIds);
    set({
      optimisticRollback: {
        hand: state.hand,
        discardTop: state.discardTop,
        activeColor: state.activeColor,
        turnSeatId: state.turnSeatId,
        hasDrawn: state.hasDrawn
      },
      hand: state.hand.filter((c) => !playedSet.has(c.id)),
      discardTop: played[played.length - 1],
      activeColor: card.color
    });
    eventBus.emit('game:play', { seatId: myId, cards: cardIds, cardObjs: played });
    tapHaptic(10);
    if (bot) bot.playCards({ cardIds });
    else emitSocket(EVENTS.GAME_PLAY, { cardIds });
  },

  pickWildColor(color) {
    const state = get();
    const room = useRoomStore.getState().currentRoom;
    const myId = useRoomStore.getState().myId;
    const cardIds = state.pendingWildCardIds;
    if (!cardIds?.length) return;
    const played = state.hand.filter((c) => cardIds.includes(c.id));
    const playedSet = new Set(cardIds);

    set({
      optimisticRollback: {
        hand: state.hand,
        discardTop: state.discardTop,
        activeColor: state.activeColor,
        turnSeatId: state.turnSeatId,
        hasDrawn: state.hasDrawn
      },
      hand: state.hand.filter((c) => !playedSet.has(c.id)),
      discardTop: played[played.length - 1] || state.discardTop,
      activeColor: color,
      pendingWildCardIds: null
    });

    if (played.length) {
      eventBus.emit('game:play', { seatId: myId, cards: cardIds, cardObjs: played });
    }
    tapHaptic(12);
    const bot = room?.isBotMatch ? getActiveBotMatch() : null;
    if (bot) bot.playCards({ cardIds, wildColor: color });
    else emitSocket(EVENTS.GAME_PICK_WILD, { cardIds, wildColor: color });
  },

  cancelWildPick() {
    set({ pendingWildCardIds: null });
  },

  drawCard() {
    const state = get();
    const room = useRoomStore.getState().currentRoom;
    const myId = useRoomStore.getState().myId;
    const fullFreedom = room?.settings?.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
    if (state.over || state.turnSeatId !== myId || (state.hasDrawn && !fullFreedom)) return;
    tapHaptic(8);
    const bot = room?.isBotMatch ? getActiveBotMatch() : null;
    if (bot) bot.draw();
    else emitSocket(EVENTS.GAME_DRAW);
  },

  passTurn() {
    const state = get();
    const room = useRoomStore.getState().currentRoom;
    const myId = useRoomStore.getState().myId;
    const fullFreedom = room?.settings?.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
    if (state.over || state.turnSeatId !== myId || (!state.hasDrawn && !fullFreedom)) return;
    tapHaptic(6);
    const bot = room?.isBotMatch ? getActiveBotMatch() : null;
    if (bot) bot.pass();
    else emitSocket(EVENTS.GAME_PASS);
  },

  toggleMergeTwins() {
    tapHaptic(6);
    set({ mergeTwins: !get().mergeTwins });
  },

  callUno() {
    tapHaptic([14, 24, 18]);
    const bot = useRoomStore.getState().currentRoom?.isBotMatch ? getActiveBotMatch() : null;
    if (bot) bot.callUno();
    else emitSocket(EVENTS.GAME_CALL_UNO);
  },

  startVoteKick(opponent, kind = 'kick') {
    if (!opponent?.id) return;
    const bot = useRoomStore.getState().currentRoom?.isBotMatch ? getActiveBotMatch() : null;
    if (bot) {
      if (kind === 'penalty') bot.penalizeTarget(opponent.id);
      return;
    }
    emitSocket(EVENTS.VOTE_START, { targetId: opponent.id, kind });
  },

  castVote(approve) {
    emitSocket(EVENTS.VOTE_CAST, { approve });
  },

  setActiveVote(activeVote) {
    set({ activeVote });
  },

  setPodium(podium) {
    set({ podium, over: podium.length > 0 });
  },

  sendEmote(emote) {
    const myId = useRoomStore.getState().myId;
    eventBus.emit('avatar:emote', { ...emote, playerId: myId });
    if (!useRoomStore.getState().currentRoom?.isBotMatch) {
      emitSocket(EVENTS.AVATAR_EMOTE, emote);
    }
  },

  tickTurnTimer() {
    const state = get();
    if (!state.turnExpiresAt || state.over) return;
    const left = Math.max(0, Math.ceil((state.turnExpiresAt - Date.now()) / 1000));
    if (left !== state.turnSecondsLeft) set({ turnSecondsLeft: left });
  }
}));
