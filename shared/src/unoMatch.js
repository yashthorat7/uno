import { canTwinMerge, createShoe, isPlayLegalForSettings, pullCardsFromShoe } from './cards.js';
import { LIMITS, MISTAKE_MODES, UNO_COLORS } from './constants.js';

export function createUnoMatchState(
  seats,
  settings,
  { onTurnTimeout, rng = Math.random, startSeatId = null } = {}
) {
  const fullFreedom = settings.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
  const deck = createShoe(seats.length, settings.startingCards);
  let startIdx = deck.findIndex((c) => c.color !== 'wild');
  if (startIdx < 0) startIdx = 0;
  const [firstCard] = deck.splice(startIdx, 1);

  const discardPile = [firstCard];
  const seatOrder = seats.map((s) => s.id);
  const seatNames = new Map(seats.map((s) => [s.id, s.name]));
  const seatAvatars = new Map(seats.map((s) => [s.id, s.avatarConfig]));
  const hands = new Map();
  const winners = [];
  const unoCalledBy = new Set();

  let direction = 1;
  let activeColor = firstCard.color;
  const randomIdx = seatOrder.length > 0 ? Math.floor(rng() * seatOrder.length) : 0;
  let turnSeatId =
    startSeatId && seatOrder.includes(startSeatId) ? startSeatId : seatOrder[randomIdx];
  let hasDrawn = false;
  let pendingDraw = 0;
  let over = false;
  let podium = [];
  let turnTimer = null;
  let turnExpiresAt = null;
  let lastActorId = null;
  let unoVulnerableId = null;

  const history = [
    {
      id: `h_open_${Date.now()}`,
      player: 'Table',
      action: 'open',
      color: firstCard.color,
      value: firstCard.value
    }
  ];

  const pullCards = (count) => pullCardsFromShoe(deck, discardPile, count);

  for (const id of seatOrder) {
    hands.set(id, pullCards(settings.startingCards));
  }

  function getActivePlayerIds() {
    return seatOrder.filter((id) => !winners.includes(id));
  }

  function nextActiveSeat(fromId, steps = 1, dir = direction) {
    const active = getActivePlayerIds();
    if (active.length === 0) return fromId;
    if (active.length === 1) return active[0];
    let idx = seatOrder.indexOf(fromId);
    if (idx < 0) idx = 0;
    let remaining = steps;
    let guard = 0;
    while (remaining > 0 && guard < seatOrder.length * 4) {
      idx = (idx + dir + seatOrder.length) % seatOrder.length;
      if (!winners.includes(seatOrder[idx])) remaining--;
      guard++;
    }
    return seatOrder[idx];
  }

  function clearTimer() {
    if (turnTimer) {
      globalThis.clearTimeout(turnTimer);
      turnTimer = null;
    }
  }

  function resetTurnTimer() {
    clearTimer();
    if (over || !settings.turnTimeout) {
      turnExpiresAt = null;
      return;
    }
    turnExpiresAt = Date.now() + settings.turnTimeout * 1000;
    const expectedSeat = turnSeatId;
    turnTimer = globalThis.setTimeout(() => {
      if (over || turnSeatId !== expectedSeat) return;
      const result = handleTimeout(expectedSeat);
      if (result) onTurnTimeout?.(result);
    }, settings.turnTimeout * 1000);
  }

  function checkMatchOver() {
    const active = getActivePlayerIds();
    if (active.length <= 1) {
      over = true;
      clearTimer();
      podium = [...winners, ...active].map((id, idx) => ({
        id,
        name: seatNames.get(id) || 'Player',
        rank: idx + 1
      }));
    }
  }

  function countsMap() {
    const map = {};
    for (const id of seatOrder) {
      map[id] = (hands.get(id) || []).length;
    }
    return map;
  }

  function addHistory(player, action, color, value, extra = {}) {
    const entry = {
      id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      player,
      action,
      color,
      value,
      ...extra
    };
    history.unshift(entry);
    if (history.length > 60) history.length = 60;
    return entry;
  }

  function makeDrawPayload(kind, actorId, drawnCount, action, val, extra = {}) {
    const { historyColor = null, historyValue = val, historyExtra = {}, ...rest } = extra;
    const actorName = seatNames.get(actorId) || 'Player';
    return {
      kind,
      actorId,
      actorName,
      drawnCount,
      counts: countsMap(),
      historyEntry: addHistory(actorName, action, historyColor, historyValue, historyExtra),
      affectedIds: [actorId],
      ...rest
    };
  }

  function handleTimeout(playerId) {
    if (over || turnSeatId !== playerId) return null;
    const hand = hands.get(playerId) || [];
    const drawN = pendingDraw > 0 ? pendingDraw : 1;
    const drawn = pullCards(drawN);
    hand.push(...drawn);
    pendingDraw = 0;
    hasDrawn = false;
    unoCalledBy.delete(playerId);
    unoVulnerableId = null;
    turnSeatId = nextActiveSeat(playerId, 1);
    resetTurnTimer();
    return makeDrawPayload('draw', playerId, drawn.length, 'timeout', `+${drawn.length}`, {
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw
    });
  }

  function playCards(playerId, { cardIds = [], wildColor = null } = {}) {
    if (over || turnSeatId !== playerId) return { status: 'rejected' };
    if (!Array.isArray(cardIds) || cardIds.length < 1 || cardIds.length > 2) {
      return { status: 'rejected' };
    }

    const hand = hands.get(playerId);
    if (!hand) return { status: 'rejected' };

    const cards = cardIds.map((id) => hand.find((c) => c.id === id)).filter(Boolean);
    if (cards.length !== cardIds.length) return { status: 'rejected' };
    if (cards.length === 2 && !canTwinMerge(cards[0], cards[1])) {
      return { status: 'rejected' };
    }

    const first = cards[0];
    const topCard = discardPile[discardPile.length - 1];
    if (!isPlayLegalForSettings(first, topCard, activeColor, pendingDraw, settings)) {
      if (settings.mistakeMode === MISTAKE_MODES.STRICT) {
        return { status: 'rejected' };
      }
      const penalty = pullCards(LIMITS.PENALTY_CARDS);
      hand.push(...penalty);
      unoCalledBy.delete(playerId);
      if (unoVulnerableId === playerId) unoVulnerableId = null;
      return {
        status: 'bounce',
        ...makeDrawPayload('bounce', playerId, penalty.length, 'wrong', first.value, {
          card: first,
          unoVulnerableId,
          historyColor: first.color,
          historyValue: first.value,
          historyExtra: { penalty: `+${penalty.length}` }
        })
      };
    }

    if (first.color === 'wild' && !UNO_COLORS.includes(wildColor)) {
      return { status: 'rejected' };
    }

    if (unoVulnerableId && unoVulnerableId !== playerId) {
      unoVulnerableId = null;
    }

    const playedSet = new Set(cards.map((c) => c.id));
    const nextHand = hand.filter((c) => !playedSet.has(c.id));
    hands.set(playerId, nextHand);
    discardPile.push(...cards);
    lastActorId = playerId;

    const lastCard = cards[cards.length - 1];
    activeColor = lastCard.color === 'wild' ? wildColor : lastCard.color;
    hasDrawn = false;

    const affectedIds = [playerId];
    if (nextHand.length === 1) {
      if (!unoCalledBy.has(playerId)) unoVulnerableId = playerId;
    } else {
      unoCalledBy.delete(playerId);
      if (unoVulnerableId === playerId) unoVulnerableId = null;
    }

    let steps = 1;
    let victimId = null;
    let victimDrawnCount = 0;

    if (lastCard.value === 'reverse') {
      if (getActivePlayerIds().length === 2) steps = 2;
      else direction = -direction;
    } else if (lastCard.value === 'skip') {
      steps = 2;
    } else if (lastCard.value === '+2' || lastCard.value === 'wild4') {
      const amt = lastCard.value === '+2' ? 2 : 4;
      if (settings.stackDraw) {
        pendingDraw += amt;
        steps = 1;
      } else {
        victimId = nextActiveSeat(playerId, 1, direction);
        const dealt = pullCards(amt);
        (hands.get(victimId) || []).push(...dealt);
        unoCalledBy.delete(victimId);
        victimDrawnCount = dealt.length;
        affectedIds.push(victimId);
        steps = 2;
      }
    }

    let winnerRank = null;
    if (nextHand.length === 0 && !winners.includes(playerId)) {
      winners.push(playerId);
      winnerRank = winners.length;
      checkMatchOver();
    }

    if (!over) {
      turnSeatId = nextActiveSeat(playerId, steps, direction);
    }
    resetTurnTimer();

    const entry = addHistory(
      seatNames.get(playerId),
      lastCard.color === 'wild' ? 'wild' : cards.length > 1 ? 'twin' : 'played',
      activeColor,
      lastCard.value
    );

    return {
      status: 'ok',
      kind: 'play',
      actorId: playerId,
      actorName: seatNames.get(playerId),
      card: lastCard,
      twinCount: cards.length,
      activeColor,
      direction,
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      unoVulnerableId,
      victimId,
      victimDrawnCount,
      winnerRank,
      podium,
      over,
      counts: countsMap(),
      historyEntry: entry,
      affectedIds
    };
  }

  function hasTwinPair(hand) {
    for (let i = 0; i < hand.length; i++) {
      for (let j = i + 1; j < hand.length; j++) {
        if (canTwinMerge(hand[i], hand[j])) return true;
      }
    }
    return false;
  }

  function draw(playerId) {
    if (over || turnSeatId !== playerId || (hasDrawn && !fullFreedom)) return null;
    const hand = hands.get(playerId);
    if (!hand) return null;

    if (unoVulnerableId) unoVulnerableId = null;

    if (pendingDraw > 0) {
      const dealt = pullCards(pendingDraw);
      hand.push(...dealt);
      pendingDraw = 0;
      hasDrawn = false;
      unoCalledBy.delete(playerId);
      turnSeatId = nextActiveSeat(playerId, 1);
      resetTurnTimer();
      return makeDrawPayload('draw', playerId, dealt.length, 'drew', `+${dealt.length}`, {
        turnSeatId,
        turnExpiresAt,
        hasDrawn,
        pendingDraw,
        unoVulnerableId
      });
    }

    const drawn = pullCards(1);
    if (drawn.length === 0) {
      turnSeatId = nextActiveSeat(playerId, 1);
      resetTurnTimer();
      return null;
    }

    hand.push(...drawn);
    unoCalledBy.delete(playerId);
    hasDrawn = true;
    resetTurnTimer();
    return makeDrawPayload('draw', playerId, drawn.length, 'drew', `${drawn.length}`, {
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      unoVulnerableId
    });
  }

  function pass(playerId) {
    if (over || turnSeatId !== playerId || pendingDraw > 0 || (!hasDrawn && !fullFreedom)) {
      return null;
    }
    hasDrawn = false;
    turnSeatId = nextActiveSeat(playerId, 1);
    resetTurnTimer();
    return {
      kind: 'pass',
      actorId: playerId,
      turnSeatId,
      turnExpiresAt,
      hasDrawn: false,
      unoVulnerableId,
      historyEntry: addHistory(seatNames.get(playerId), 'passed', null, ''),
      affectedIds: []
    };
  }

  function applyPenalty(playerId, action = 'penalty', extra = {}) {
    if (over) return null;
    const hand = hands.get(playerId);
    if (!hand || winners.includes(playerId)) return null;
    const pen = pullCards(LIMITS.PENALTY_CARDS);
    hand.push(...pen);
    unoCalledBy.delete(playerId);
    if (unoVulnerableId === playerId) unoVulnerableId = null;
    return makeDrawPayload('uno_penalty', playerId, pen.length, action, `+${pen.length}`, {
      unoVulnerableId,
      ...extra
    });
  }

  function callUno(playerId) {
    if (over) return null;
    const hand = hands.get(playerId);
    if (!hand || winners.includes(playerId)) return null;

    if (hand.length === 1) {
      if (unoCalledBy.has(playerId)) return null;
      if (unoVulnerableId === playerId) {
        unoVulnerableId = null;
        unoCalledBy.add(playerId);
        return {
          kind: 'uno',
          playerId,
          playerName: seatNames.get(playerId),
          unoVulnerableId: null
        };
      }
      return null;
    }

    const canPreCall = hand.length === 2 || (hand.length === 3 && hasTwinPair(hand));
    if (!canPreCall) {
      return applyPenalty(playerId);
    }

    if (unoCalledBy.has(playerId)) return null;
    unoCalledBy.add(playerId);
    return {
      kind: 'uno',
      playerId,
      playerName: seatNames.get(playerId),
      unoVulnerableId
    };
  }

  function catchUno(catcherId) {
    if (over || !unoVulnerableId || unoVulnerableId === catcherId) return null;
    const targetId = unoVulnerableId;
    const targetHand = hands.get(targetId);
    if (!targetHand || targetHand.length !== 1 || unoCalledBy.has(targetId)) {
      unoVulnerableId = null;
      return null;
    }
    return applyPenalty(targetId, 'caught', {
      catcherId,
      catcherName: seatNames.get(catcherId) || 'Player',
      targetName: seatNames.get(targetId) || 'Player'
    });
  }

  function removePlayer(playerId) {
    const hand = hands.get(playerId);
    if (hand && hand.length > 0) {
      deck.push(...hand);
    }
    const wasTurn = turnSeatId === playerId;
    hands.delete(playerId);
    unoCalledBy.delete(playerId);
    if (unoVulnerableId === playerId) unoVulnerableId = null;
    const idx = seatOrder.indexOf(playerId);
    if (idx >= 0) seatOrder.splice(idx, 1);
    const winIdx = winners.indexOf(playerId);
    if (winIdx >= 0) winners.splice(winIdx, 1);

    checkMatchOver();
    if (!over && wasTurn && seatOrder.length > 0) {
      hasDrawn = false;
      pendingDraw = 0;
      turnSeatId = nextActiveSeat(seatOrder[0], 0);
      resetTurnTimer();
    }

    return {
      counts: countsMap(),
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      podium,
      over
    };
  }

  function renamePlayer(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return false;
    const idx = seatOrder.indexOf(oldId);
    if (idx < 0) return false;
    seatOrder[idx] = newId;
    for (const map of [hands, seatNames, seatAvatars]) {
      if (map.has(oldId)) {
        map.set(newId, map.get(oldId));
        map.delete(oldId);
      }
    }
    const winIdx = winners.indexOf(oldId);
    if (winIdx >= 0) winners[winIdx] = newId;
    if (unoCalledBy.has(oldId)) {
      unoCalledBy.delete(oldId);
      unoCalledBy.add(newId);
    }
    if (turnSeatId === oldId) turnSeatId = newId;
    if (lastActorId === oldId) lastActorId = newId;
    if (unoVulnerableId === oldId) unoVulnerableId = newId;
    return true;
  }

  function getSnapshotFor(playerId) {
    const isWinner = winners.includes(playerId);
    return {
      hand: over || isWinner ? [] : hands.get(playerId) || [],
      opponents: seatOrder
        .filter((id) => id !== playerId)
        .map((id) => ({
          id,
          name: seatNames.get(id) || 'Player',
          count: (hands.get(id) || []).length,
          rank: winners.includes(id) ? winners.indexOf(id) + 1 : null,
          avatarConfig: seatAvatars.get(id)
        })),
      discardTop: discardPile[discardPile.length - 1],
      history: [...history],
      turnSeatId,
      turnExpiresAt,
      turnLimit: settings.turnTimeout,
      direction,
      activeColor,
      hasDrawn: turnSeatId === playerId ? hasDrawn : false,
      pendingDraw,
      unoCalled: unoCalledBy.has(playerId),
      unoVulnerableId,
      podium,
      over
    };
  }

  resetTurnTimer();

  return {
    getActivePlayerIds,
    playCards,
    draw,
    pass,
    callUno,
    catchUno,
    applyPenalty,
    removePlayer,
    renamePlayer,
    getSnapshotFor,
    getHand: (playerId) => hands.get(playerId) || [],
    isUnoCalled: (playerId) => unoCalledBy.has(playerId),
    getUnoVulnerableId: () => unoVulnerableId,
    isOver: () => over,
    getTopCard: () => discardPile[discardPile.length - 1],
    getActiveColor: () => activeColor,
    getPendingDraw: () => pendingDraw,
    getTurnSeatId: () => turnSeatId,
    getLastActorId: () => lastActorId,
    dispose: clearTimer
  };
}
