import { create } from 'zustand';
import {
  EVENTS,
  LIMITS,
  MISTAKE_MODES,
  canTwinMerge,
  getHistoryLimit,
  hasTwinPair,
  isPlayLegalForSettings
} from '@uno/shared';
import { getActiveBotMatch } from '@/game/botMatch.js';
import { buildPlayerSlots } from '@/game3d/cards/handLayout.js';
import { emitSocket } from '@/net/socket.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { tapHaptic } from '@/utils/haptics.js';

const DEFAULT_TOP_CARD = { id: 0, color: 'red', value: '0' };
const UNO_REPEAT_COOLDOWN_MS = 2000;
let lastUnoClickAt = 0;

function computeSecondsLeft(expiresAt, fallback = 0) {
  return expiresAt ? Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)) : fallback;
}

function preserveHandOrder(prevHand, serverHand) {
  if (!prevHand?.length || !serverHand?.length) return serverHand ? [...serverHand] : [];
  const byId = new Map(serverHand.map((c) => [c.id, c]));
  const ordered = [];
  const seen = new Set();
  for (const c of prevHand) {
    const live = byId.get(c.id);
    if (live) {
      ordered.push(live);
      seen.add(c.id);
    }
  }
  for (const c of serverHand) {
    if (!seen.has(c.id)) ordered.push(c);
  }
  return ordered;
}

function buildRollback(state) {
  return {
    hand: state.hand,
    discardTop: state.discardTop,
    activeColor: state.activeColor,
    turnSeatId: state.turnSeatId,
    hasDrawn: state.hasDrawn
  };
}

function activeBot() {
  return useRoomStore.getState().currentRoom?.isBotMatch ? getActiveBotMatch() : null;
}

function emitDeltaEffects(delta, myId, newlyDrawn) {
  if (delta.kind === 'play') {
    if (delta.actorId !== myId) {
      const twinCount = delta.twinCount || 1;
      eventBus.emit('game:play', {
        seatId: delta.actorId,
        cardObj: delta.card,
        cards: Array.from({ length: twinCount }, (_, idx) => idx + 1),
        cardCount: twinCount,
        angle: delta.discardAngle,
        ox: delta.discardOx,
        oz: delta.discardOz
      });
    }
    if (delta.victimId && delta.victimDrawnCount > 0) {
      eventBus.emit('game:draw', {
        seatId: delta.victimId,
        cards: delta.victimId === myId ? newlyDrawn : [],
        count: delta.victimDrawnCount
      });
    }
    if (delta.failedUnoCount > 0) {
      if (delta.actorId === myId) eventBus.emit('game:penalty');
      eventBus.emit('game:draw', {
        seatId: delta.actorId,
        cards: delta.actorId === myId ? newlyDrawn : [],
        count: delta.failedUnoCount
      });
    }
    if (delta.winnerRank) {
      eventBus.emit('game:win', { playerId: delta.actorId, rank: delta.winnerRank });
    }
    return;
  }

  if (delta.kind === 'bounce') {
    eventBus.emit('game:play', {
      seatId: delta.actorId,
      cardObj: delta.card,
      cardObjs: delta.cards,
      illegal: true
    });
  } else if (delta.kind === 'uno_penalty') {
    if (delta.actorId === myId) eventBus.emit('game:penalty');
    if (delta.historyEntry?.action === 'caught') {
      eventBus.emit('game:caught', {
        catcherId: delta.catcherId,
        catcherName: delta.catcherName || 'Player',
        targetId: delta.actorId,
        targetName: delta.targetName || delta.historyEntry.player || 'Player',
        drawnCount: delta.drawnCount || 2
      });
    }
  }

  if (delta.removedSeatId && delta.removedCardCount > 0) {
    eventBus.emit('game:kick_return', {
      seatId: delta.removedSeatId,
      count: delta.removedCardCount,
      slot: delta.removedSlot,
      totalSeats: delta.totalSeats
    });
  }

  if (
    (delta.kind === 'bounce' || delta.kind === 'draw' || delta.kind === 'uno_penalty') &&
    (newlyDrawn.length || (delta.actorId !== myId && delta.drawnCount > 0))
  ) {
    eventBus.emit('game:draw', {
      seatId: delta.actorId,
      cards: delta.actorId === myId ? newlyDrawn : [],
      count: delta.drawnCount || newlyDrawn.length
    });
  }
}

export const useGameStore = create((set, get) => ({
  hand: [],
  opponents: [],
  mySlot: null,
  totalSeats: 0,
  circleRotation: 0,
  discardTop: DEFAULT_TOP_CARD,
  discardAngle: 0,
  discardVisuals: [],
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
  postTurnUnoId: null,
  unoVulnerableId: null,
  pendingWildCardIds: null,
  activeVote: null,
  podium: [],
  over: false,
  optimisticRollback: null,

  clearMatch() {
    lastUnoClickAt = 0;
    set({
      hand: [],
      opponents: [],
      mySlot: null,
      totalSeats: 0,
      circleRotation: 0,
      discardAngle: 0,
      discardVisuals: [],
      history: [],
      turnSeatId: null,
      turnExpiresAt: null,
      hasDrawn: false,
      pendingDraw: 0,
      mergeTwins: false,
      unoCalled: false,
      postTurnUnoId: null,
      unoVulnerableId: null,
      pendingWildCardIds: null,
      activeVote: null,
      podium: [],
      over: false,
      optimisticRollback: null
    });
  },

  applySnapshot(snapshot) {
    if (!snapshot) return;
    const turnLimit = snapshot.turnLimit || 0;
    set({
      hand: [...(snapshot.hand || [])],
      opponents: snapshot.opponents || [],
      mySlot: Number.isInteger(snapshot.mySlot) ? snapshot.mySlot : null,
      totalSeats: snapshot.totalSeats || 0,
      circleRotation: Number.isFinite(snapshot.circleRotation) ? snapshot.circleRotation : 0,
      discardTop: snapshot.discardTop || DEFAULT_TOP_CARD,
      discardAngle: snapshot.discardAngle ?? 0,
      discardVisuals: snapshot.discardVisuals || [],
      history: snapshot.history || [],
      turnSeatId: snapshot.turnSeatId,
      turnExpiresAt: snapshot.turnExpiresAt || null,
      turnLimit,
      turnSecondsLeft: computeSecondsLeft(snapshot.turnExpiresAt, turnLimit),
      direction: snapshot.direction || 1,
      activeColor: snapshot.activeColor || 'red',
      hasDrawn: Boolean(snapshot.hasDrawn),
      pendingDraw: snapshot.pendingDraw || 0,
      mergeTwins: false,
      unoCalled: Boolean(snapshot.unoCalled),
      postTurnUnoId: snapshot.postTurnUnoId || null,
      unoVulnerableId: snapshot.unoVulnerableId || null,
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
    const nextHand =
      delta.hand !== undefined ? preserveHandOrder(state.hand, delta.hand) : state.hand;

    const podiumRankMap = Array.isArray(delta.podium)
      ? new Map(delta.podium.map((p) => [p.id, p.rank]))
      : null;
    const opponents = delta.counts
      ? state.opponents
          .filter((o) => delta.counts[o.id] !== undefined)
          .map((o) => ({
            ...o,
            count: delta.counts[o.id],
            rank:
              podiumRankMap?.get(o.id) ??
              (delta.actorId === o.id && delta.winnerRank ? delta.winnerRank : o.rank)
          }))
      : state.opponents;

    const roomSettings = useRoomStore.getState().currentRoom?.settings;
    const newlyDrawn = delta.hand ? delta.hand.filter((c) => !prevHandIds.has(c.id)) : [];
    const nextTurnSeatId = delta.turnSeatId || state.turnSeatId;
    const shouldResetTwin =
      (delta.actorId === myId && (delta.kind === 'play' || delta.kind === 'pass')) ||
      !hasTwinPair(nextHand, roomSettings);

    const turnExpiresAt =
      delta.turnExpiresAt !== undefined ? delta.turnExpiresAt : state.turnExpiresAt;
    const nextDiscardVisuals =
      delta.kind === 'play' && delta.card
        ? [
            ...state.discardVisuals,
            {
              card: delta.card,
              angle: delta.discardAngle ?? state.discardAngle,
              ox: delta.discardOx ?? 0,
              oz: delta.discardOz ?? 0
            }
          ].slice(-LIMITS.MAX_VISUAL_DISCARD)
        : state.discardVisuals;

    set({
      hand: nextHand,
      opponents,
      totalSeats: delta.totalSeats || state.totalSeats,
      discardTop: delta.kind === 'play' && delta.card ? delta.card : state.discardTop,
      discardAngle:
        delta.kind === 'play' && delta.discardAngle !== undefined
          ? delta.discardAngle
          : state.discardAngle,
      discardVisuals: nextDiscardVisuals,
      history:
        delta.historyEntry || delta.extraHistoryEntries?.length
          ? [
              ...(delta.historyEntry ? [delta.historyEntry] : []),
              ...(delta.extraHistoryEntries || []),
              ...state.history
            ].slice(0, getHistoryLimit(opponents.length + 1))
          : state.history,
      turnSeatId: nextTurnSeatId,
      turnExpiresAt,
      turnSecondsLeft: computeSecondsLeft(turnExpiresAt, state.turnLimit),
      direction: delta.direction ?? state.direction,
      activeColor: delta.activeColor || state.activeColor,
      hasDrawn:
        delta.turnSeatId && delta.turnSeatId !== myId ? false : (delta.hasDrawn ?? state.hasDrawn),
      pendingDraw: delta.pendingDraw ?? state.pendingDraw,
      mergeTwins: shouldResetTwin ? false : state.mergeTwins,
      unoCalled: delta.unoCalled ?? state.unoCalled,
      postTurnUnoId:
        delta.postTurnUnoId !== undefined ? delta.postTurnUnoId : state.postTurnUnoId,
      unoVulnerableId:
        delta.unoVulnerableId !== undefined ? delta.unoVulnerableId : state.unoVulnerableId,
      podium: delta.podium || state.podium,
      over: delta.over ?? state.over,
      optimisticRollback: null
    });

    emitDeltaEffects(delta, myId, newlyDrawn);
  },

  rollbackRejected(payload) {
    const state = get();
    const rb = state.optimisticRollback;
    tapHaptic([22, 35, 22]);
    eventBus.emit('game:penalty');
    set({
      hand: payload?.hand
        ? preserveHandOrder(rb?.hand || state.hand, payload.hand)
        : rb?.hand || state.hand,
      discardTop: rb?.discardTop || state.discardTop,
      activeColor: rb?.activeColor || state.activeColor,
      turnSeatId: rb?.turnSeatId || state.turnSeatId,
      hasDrawn: rb?.hasDrawn ?? state.hasDrawn,
      mergeTwins: false,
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

    const roomSettings = useRoomStore.getState().currentRoom?.settings;
    const played = [card];
    if (state.mergeTwins && roomSettings?.allowTwins !== false) {
      const twin = state.hand.find((c) => canTwinMerge(card, c, roomSettings));
      if (twin) played.push(twin);
    }
    const cardIds = played.map((c) => c.id);
    const legal = isPlayLegalForSettings(
      card,
      state.discardTop,
      state.activeColor,
      state.pendingDraw,
      roomSettings,
      state.hand
    );

    const bot = activeBot();
    if (!legal) {
      if (roomSettings?.mistakeMode === MISTAKE_MODES.STRICT) {
        eventBus.emit('game:penalty');
        return;
      }
      set({ mergeTwins: false });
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
      optimisticRollback: buildRollback(state),
      hand: state.hand.filter((c) => !playedSet.has(c.id)),
      discardTop: played[played.length - 1],
      activeColor: card.color,
      mergeTwins: false
    });
    eventBus.emit('game:play', { seatId: myId, cards: cardIds, cardObjs: played });
    tapHaptic(10);
    if (bot) bot.playCards({ cardIds });
    else emitSocket(EVENTS.GAME_PLAY, { cardIds });
  },

  pickWildColor(color) {
    const state = get();
    const myId = useRoomStore.getState().myId;
    const cardIds = state.pendingWildCardIds;
    if (!cardIds?.length) return;
    const played = state.hand.filter((c) => cardIds.includes(c.id));
    const playedSet = new Set(cardIds);

    set({
      optimisticRollback: buildRollback(state),
      hand: state.hand.filter((c) => !playedSet.has(c.id)),
      discardTop: played[played.length - 1] || state.discardTop,
      activeColor: color,
      pendingWildCardIds: null,
      mergeTwins: false
    });

    if (played.length) {
      eventBus.emit('game:play', { seatId: myId, cards: cardIds, cardObjs: played });
    }
    tapHaptic(12);
    const bot = activeBot();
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
    const bot = activeBot();
    if (bot) bot.draw();
    else emitSocket(EVENTS.GAME_DRAW);
  },

  passTurn() {
    const state = get();
    const room = useRoomStore.getState().currentRoom;
    const myId = useRoomStore.getState().myId;
    const fullFreedom = room?.settings?.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
    if (
      state.over ||
      state.turnSeatId !== myId ||
      state.pendingDraw > 0 ||
      (!state.hasDrawn && !fullFreedom)
    ) {
      return;
    }
    set({ mergeTwins: false });
    tapHaptic(6);
    const bot = activeBot();
    if (bot) bot.pass();
    else emitSocket(EVENTS.GAME_PASS);
  },

  toggleMergeTwins() {
    const state = get();
    const roomSettings = useRoomStore.getState().currentRoom?.settings;
    if (!state.mergeTwins && (state.over || !hasTwinPair(state.hand, roomSettings))) return;
    tapHaptic(6);
    set({ mergeTwins: !state.mergeTwins });
  },

  reorderHand(fromSlotKey, toSlotIdx) {
    const state = get();
    if (!fromSlotKey || state.hand.length <= 1) return;
    const slots = buildPlayerSlots(state.hand, state.mergeTwins);
    const fromIdx = slots.findIndex((s) => s.slotKey === fromSlotKey);
    if (fromIdx < 0) return;
    const clampedTo = Math.max(0, Math.min(slots.length - 1, toSlotIdx));
    if (clampedTo === fromIdx) return;
    const nextSlots = [...slots];
    const [moved] = nextSlots.splice(fromIdx, 1);
    nextSlots.splice(clampedTo, 0, moved);
    set({ hand: nextSlots.flatMap((s) => s.cards) });
  },

  callUno() {
    const state = get();
    const roomSettings = useRoomStore.getState().currentRoom?.settings;
    if (roomSettings?.unoRule === false) return;
    const myId = useRoomStore.getState().myId;
    const eligible =
      !state.over &&
      ((state.hand.length === 2 && state.turnSeatId === myId) ||
        (state.hand.length === 1 &&
          state.postTurnUnoId === myId &&
          state.unoVulnerableId === myId));
    if (!eligible) return;
    const now = Date.now();
    if (
      state.hand.length === 2 &&
      state.unoCalled &&
      now - lastUnoClickAt < UNO_REPEAT_COOLDOWN_MS
    ) {
      return;
    }
    lastUnoClickAt = now;
    tapHaptic([14, 24, 18]);
    const bot = activeBot();
    if (bot) bot.callUno();
    else emitSocket(EVENTS.GAME_CALL_UNO);
  },

  catchUno() {
    if (useRoomStore.getState().currentRoom?.settings?.unoRule === false) return;
    tapHaptic(8);
    const bot = activeBot();
    if (bot) bot.catchUno();
    else emitSocket(EVENTS.GAME_CATCH_UNO);
  },

  markUnoCalled(payload) {
    const myId = useRoomStore.getState().myId;
    set((s) => ({
      postTurnUnoId:
        payload?.postTurnUnoId !== undefined ? payload.postTurnUnoId : s.postTurnUnoId,
      unoVulnerableId:
        payload?.unoVulnerableId !== undefined ? payload.unoVulnerableId : s.unoVulnerableId,
      unoCalled: payload?.playerId === myId && s.hand.length === 2 ? true : s.unoCalled
    }));
  },

  startVoteKick(opponent, kind = 'kick') {
    if (!opponent?.id) return;
    const bot = activeBot();
    if (bot) {
      if (kind === 'penalty') bot.penalizeTarget(opponent.id);
      return;
    }
    emitSocket(EVENTS.VOTE_START, { targetId: opponent.id, kind });
  },

  castVote(approve, targetId = null, kind = null) {
    emitSocket(EVENTS.VOTE_CAST, {
      approve,
      ...(targetId ? { targetId } : {}),
      ...(kind ? { kind } : {})
    });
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
    const left = computeSecondsLeft(state.turnExpiresAt);
    if (left !== state.turnSecondsLeft) set({ turnSecondsLeft: left });
  }
}));
