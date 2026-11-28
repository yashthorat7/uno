import {
  LIMITS,
  MISTAKE_MODES,
  UNO_COLORS,
  canTwinMerge,
  createShoe,
  isLegalPlay,
  shuffleCards
} from '@uno/shared';

export function createUnoMatch(seats, settings, { onTurnTimeout }) {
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
  let turnSeatId = seatOrder[0];
  let hasDrawn = false;
  let pendingDraw = 0;
  let over = false;
  let podium = [];
  let turnTimer = null;
  let turnExpiresAt = null;

  const history = [
    {
      id: `h_open_${Date.now()}`,
      player: 'Table',
      action: 'open',
      color: firstCard.color,
      value: firstCard.value
    }
  ];

  function pullCards(count) {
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
      clearTimeout(turnTimer);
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
    turnTimer = setTimeout(() => {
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
      const order = [...winners, ...active];
      podium = order.map((id, idx) => ({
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

  function addHistory(player, action, color, value) {
    const entry = {
      id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      player,
      action,
      color,
      value
    };
    history.unshift(entry);
    if (history.length > 60) history.length = 60;
    return entry;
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
    turnSeatId = nextActiveSeat(playerId, 1);
    resetTurnTimer();
    const entry = addHistory(
      seatNames.get(playerId) || 'Player',
      'timeout',
      null,
      `+${drawn.length}`
    );
    return {
      kind: 'draw',
      actorId: playerId,
      drawnCount: drawn.length,
      counts: countsMap(),
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      historyEntry: entry,
      affectedIds: [playerId]
    };
  }

  function isStackPlayable(card, topCard) {
    if (!settings.stackDraw || pendingDraw <= 0) return false;
    if (topCard.value === '+2') return card.value === '+2' || card.value === 'wild4';
    if (topCard.value === 'wild4') return card.value === 'wild4';
    return false;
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
    const legal = fullFreedom
      ? true
      : pendingDraw > 0
        ? isStackPlayable(first, topCard)
        : isLegalPlay(first, topCard, activeColor);

    if (!legal) {
      if (settings.mistakeMode === MISTAKE_MODES.STRICT) {
        return { status: 'rejected' };
      }
      const penalty = pullCards(LIMITS.PENALTY_CARDS);
      hand.push(...penalty);
      unoCalledBy.delete(playerId);
      const entry = addHistory(seatNames.get(playerId), 'penalty', null, '+2');
      return {
        status: 'bounce',
        kind: 'bounce',
        actorId: playerId,
        card: first,
        drawnCount: penalty.length,
        counts: countsMap(),
        historyEntry: entry,
        affectedIds: [playerId]
      };
    }

    if (first.color === 'wild' && !UNO_COLORS.includes(wildColor)) {
      return { status: 'rejected' };
    }

    const playedSet = new Set(cards.map((c) => c.id));
    hands.set(
      playerId,
      hand.filter((c) => !playedSet.has(c.id))
    );
    discardPile.push(...cards);

    const nextHand = hands.get(playerId);
    const lastCard = cards[cards.length - 1];
    activeColor = lastCard.color === 'wild' ? wildColor : lastCard.color;
    hasDrawn = false;

    let unoPenalty = false;
    const affectedIds = [playerId];
    if (nextHand.length === 1 && !unoCalledBy.has(playerId)) {
      const pen = pullCards(LIMITS.PENALTY_CARDS);
      nextHand.push(...pen);
      unoPenalty = true;
    }
    if (nextHand.length !== 1) unoCalledBy.delete(playerId);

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
      unoPenalty,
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

  function draw(playerId) {
    if (over || turnSeatId !== playerId || (hasDrawn && !fullFreedom)) return null;
    const hand = hands.get(playerId);
    if (!hand) return null;

    if (pendingDraw > 0) {
      const dealt = pullCards(pendingDraw);
      hand.push(...dealt);
      pendingDraw = 0;
      unoCalledBy.delete(playerId);
      if (fullFreedom) {
        hasDrawn = true;
      } else {
        turnSeatId = nextActiveSeat(playerId, 1);
      }
      resetTurnTimer();
      const entry = addHistory(seatNames.get(playerId), 'drew', null, `+${dealt.length}`);
      return {
        kind: 'draw',
        actorId: playerId,
        drawnCount: dealt.length,
        counts: countsMap(),
        turnSeatId,
        turnExpiresAt,
        hasDrawn,
        pendingDraw,
        historyEntry: entry,
        affectedIds: [playerId]
      };
    }

    const topCard = discardPile[discardPile.length - 1];
    const drawn = [];
    if (settings.drawUntilPlayable) {
      for (let i = 0; i < 16; i++) {
        const [c] = pullCards(1);
        if (!c) break;
        drawn.push(c);
        if (isLegalPlay(c, topCard, activeColor)) break;
      }
    } else {
      drawn.push(...pullCards(1));
    }

    if (drawn.length === 0) {
      turnSeatId = nextActiveSeat(playerId, 1);
      resetTurnTimer();
      return null;
    }

    hand.push(...drawn);
    unoCalledBy.delete(playerId);
    const lastDrawn = drawn[drawn.length - 1];
    const canPlayDrawn =
      fullFreedom || !settings.drawUntilPlayable || isLegalPlay(lastDrawn, topCard, activeColor);
    hasDrawn = canPlayDrawn;
    if (!canPlayDrawn) {
      turnSeatId = nextActiveSeat(playerId, 1);
    }
    resetTurnTimer();

    const entry = addHistory(seatNames.get(playerId), 'drew', null, `${drawn.length}`);
    return {
      kind: 'draw',
      actorId: playerId,
      drawnCount: drawn.length,
      counts: countsMap(),
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      historyEntry: entry,
      affectedIds: [playerId]
    };
  }

  function pass(playerId) {
    if (over || turnSeatId !== playerId || (!hasDrawn && !fullFreedom)) return null;
    hasDrawn = false;
    turnSeatId = nextActiveSeat(playerId, 1);
    resetTurnTimer();
    const entry = addHistory(seatNames.get(playerId), 'passed', null, '');
    return {
      kind: 'pass',
      actorId: playerId,
      turnSeatId,
      turnExpiresAt,
      hasDrawn: false,
      historyEntry: entry,
      affectedIds: []
    };
  }

  function applyPenalty(playerId) {
    if (over) return null;
    const hand = hands.get(playerId);
    if (!hand || winners.includes(playerId)) return null;
    const pen = pullCards(LIMITS.PENALTY_CARDS);
    hand.push(...pen);
    unoCalledBy.delete(playerId);
    const entry = addHistory(seatNames.get(playerId), 'penalty', null, `+${pen.length}`);
    return {
      kind: 'uno_penalty',
      actorId: playerId,
      drawnCount: pen.length,
      counts: countsMap(),
      historyEntry: entry,
      affectedIds: [playerId]
    };
  }

  function callUno(playerId) {
    if (over) return null;
    const hand = hands.get(playerId);
    if (!hand || winners.includes(playerId)) return null;

    if (hand.length > 2) {
      const pen = pullCards(LIMITS.PENALTY_CARDS);
      hand.push(...pen);
      unoCalledBy.delete(playerId);
      const entry = addHistory(seatNames.get(playerId), 'penalty', null, '+2');
      return {
        kind: 'uno_penalty',
        actorId: playerId,
        drawnCount: pen.length,
        counts: countsMap(),
        historyEntry: entry,
        affectedIds: [playerId]
      };
    }

    unoCalledBy.add(playerId);
    return {
      kind: 'uno',
      playerId,
      playerName: seatNames.get(playerId)
    };
  }

  function removePlayer(playerId) {
    const hand = hands.get(playerId);
    if (hand && hand.length > 0) {
      deck.push(...hand);
      shuffleCards(deck);
    }
    const wasTurn = turnSeatId === playerId;
    hands.delete(playerId);
    unoCalledBy.delete(playerId);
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
    if (hands.has(oldId)) {
      hands.set(newId, hands.get(oldId));
      hands.delete(oldId);
    }
    if (seatNames.has(oldId)) {
      seatNames.set(newId, seatNames.get(oldId));
      seatNames.delete(oldId);
    }
    if (seatAvatars.has(oldId)) {
      seatAvatars.set(newId, seatAvatars.get(oldId));
      seatAvatars.delete(oldId);
    }
    const winIdx = winners.indexOf(oldId);
    if (winIdx >= 0) winners[winIdx] = newId;
    if (unoCalledBy.has(oldId)) {
      unoCalledBy.delete(oldId);
      unoCalledBy.add(newId);
    }
    if (turnSeatId === oldId) turnSeatId = newId;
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
    applyPenalty,
    removePlayer,
    renamePlayer,
    getSnapshotFor,
    getHand: (playerId) => hands.get(playerId) || [],
    isUnoCalled: (playerId) => unoCalledBy.has(playerId),
    isOver: () => over,
    dispose: clearTimer
  };
}
