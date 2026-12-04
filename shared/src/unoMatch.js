import {
  canTwinMerge,
  createShoe,
  isPlayLegalForSettings,
  pullCardsFromShoe,
  shuffleCards
} from './cards.js';
import { LIMITS, MISTAKE_MODES, UNO_COLORS } from './constants.js';

export function getHistoryLimit(playerCount) {
  const n = Math.max(2, Math.min(LIMITS.MAX_PLAYERS, Number(playerCount) || 2));
  return Math.round(4.5 + 0.75 * n);
}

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
  let discardAngle = 0;
  const discardVisuals = [{ card: firstCard, angle: 0, ox: 0, oz: 0 }];
  const seatOrder = seats.map((s) => s.id);
  const initialSeatOrder = [...seatOrder];
  const totalSeats = initialSeatOrder.length;
  const circleRotation = rng() * Math.PI * 2;
  const seatNames = new Map(seats.map((s) => [s.id, s.name]));
  const seatAvatars = new Map(seats.map((s) => [s.id, s.avatarConfig]));
  const hands = new Map();
  const winners = [];
  const unoCalledBy = new Set();
  const lastUnoAt = new Map();
  const UNO_REPEAT_COOLDOWN_MS = 2000;

  function clearUnoCalled(id) {
    unoCalledBy.delete(id);
    lastUnoAt.delete(id);
  }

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
  let postTurnUnoId = null;
  let unoVulnerableId = null;
  let turnSeq = 1;

  const history = [
    {
      id: `h_open_${Date.now()}`,
      player: 'Table',
      playerId: null,
      turnSeq: 0,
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
    const maxHistory = getHistoryLimit(seatOrder.length);
    if (history.length > maxHistory) history.length = maxHistory;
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
      historyEntry: addHistory(actorName, action, historyColor, historyValue, {
        playerId: actorId,
        ...historyExtra
      }),
      affectedIds: [actorId],
      ...rest
    };
  }

  function consumeFailedUnoPenalty(playerId, hand) {
    if (!unoCalledBy.has(playerId)) return [];
    clearUnoCalled(playerId);
    const pen = pullCards(LIMITS.PENALTY_CARDS);
    hand.push(...pen);
    return pen;
  }

  function isUnoEligible(playerId) {
    if (over || winners.includes(playerId)) return false;
    const hand = hands.get(playerId);
    if (!hand) return false;
    if (hand.length === 2 && turnSeatId === playerId) return true;
    return hand.length === 1 && postTurnUnoId === playerId && unoVulnerableId === playerId;
  }

  function handleTimeout(playerId) {
    if (over || turnSeatId !== playerId) return null;
    const hand = hands.get(playerId) || [];
    const activeTurnSeq = turnSeq;
    const drawN = pendingDraw > 0 ? pendingDraw : 1;
    const drawn = pullCards(drawN);
    hand.push(...drawn);
    pendingDraw = 0;
    hasDrawn = false;
    const failedPen = consumeFailedUnoPenalty(playerId, hand);
    if (unoVulnerableId === playerId) unoVulnerableId = null;
    if (postTurnUnoId === playerId) postTurnUnoId = null;
    turnSeatId = nextActiveSeat(playerId, 1);
    turnSeq++;
    resetTurnTimer();
    if (failedPen.length > 0) {
      const timeoutEntry = addHistory(
        seatNames.get(playerId) || 'Player',
        'timeout',
        null,
        `+${drawn.length}`,
        { playerId, turnSeq: activeTurnSeq }
      );
      return makeDrawPayload('uno_penalty', playerId, drawn.length + failedPen.length, 'penalty', `+${failedPen.length}`, {
        turnSeatId,
        turnExpiresAt,
        hasDrawn,
        pendingDraw,
        postTurnUnoId,
        unoVulnerableId,
        historyExtra: { reason: 'failed_uno', turnSeq: activeTurnSeq },
        extraHistoryEntries: [timeoutEntry]
      });
    }
    return makeDrawPayload('draw', playerId, drawn.length, 'timeout', `+${drawn.length}`, {
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      postTurnUnoId,
      unoVulnerableId,
      historyExtra: { turnSeq: activeTurnSeq }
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
      const activeTurnSeq = turnSeq;
      const stackPenalty = pendingDraw > 0 ? pendingDraw : 0;
      const hadPreUno = unoCalledBy.has(playerId);
      const failedUnoExtra = hadPreUno ? LIMITS.PENALTY_CARDS : 0;
      const penalty = pullCards(LIMITS.PENALTY_CARDS + stackPenalty + failedUnoExtra);
      hand.push(...penalty);
      clearUnoCalled(playerId);
      if (postTurnUnoId === playerId) postTurnUnoId = null;
      if (unoVulnerableId === playerId) unoVulnerableId = null;
      if (stackPenalty > 0) {
        pendingDraw = 0;
        hasDrawn = false;
        turnSeatId = nextActiveSeat(playerId, 1);
        turnSeq++;
        resetTurnTimer();
      }
      return {
        status: 'bounce',
        ...makeDrawPayload('bounce', playerId, penalty.length, 'wrong', first.value, {
          card: first,
          cards,
          turnSeatId,
          turnExpiresAt,
          hasDrawn,
          pendingDraw,
          postTurnUnoId,
          unoVulnerableId,
          historyColor: first.color,
          historyValue: first.value,
          historyExtra: {
            turnSeq: activeTurnSeq,
            penalty: `+${penalty.length}`,
            ...(cards.length > 1 ? { twinCount: cards.length } : {}),
            ...(stackPenalty > 0 ? { stackPenalty } : {}),
            ...(hadPreUno ? { reason: 'failed_uno' } : {})
          }
        })
      };
    }

    if (first.color === 'wild' && !UNO_COLORS.includes(wildColor)) {
      return { status: 'rejected' };
    }

    if (unoVulnerableId && unoVulnerableId !== playerId) {
      unoVulnerableId = null;
    }
    if (postTurnUnoId && postTurnUnoId !== playerId) {
      postTurnUnoId = null;
    }

    const activeTurnSeq = turnSeq;
    const playedSet = new Set(cards.map((c) => c.id));
    const nextHand = hand.filter((c) => !playedSet.has(c.id));
    hands.set(playerId, nextHand);
    discardPile.push(...cards);
    lastActorId = playerId;

    const lastCard = cards[cards.length - 1];
    const seatIdx = initialSeatOrder.indexOf(playerId);
    const seatAngle =
      circleRotation - (totalSeats > 0 && seatIdx >= 0 ? (seatIdx / totalSeats) * Math.PI * 2 : 0);
    const rawAngle =
      seatAngle + (rng() < 0.5 ? -1 : 1) * (((1 + rng() * 4) * Math.PI) / 180);
    discardAngle = Math.atan2(Math.sin(rawAngle), Math.cos(rawAngle));
    const discardOx = (rng() * 2 - 1) * 0.018;
    const discardOz = (rng() * 2 - 1) * 0.018;
    discardVisuals.push({ card: lastCard, angle: discardAngle, ox: discardOx, oz: discardOz });
    if (discardVisuals.length > LIMITS.MAX_VISUAL_DISCARD) {
      discardVisuals.splice(0, discardVisuals.length - LIMITS.MAX_VISUAL_DISCARD);
    }
    activeColor = lastCard.color === 'wild' ? wildColor : lastCard.color;
    hasDrawn = false;

    const affectedIds = [playerId];
    const wasUnoCalled = unoCalledBy.has(playerId);
    let failedPen = [];
    if (nextHand.length === 1) {
      if (!wasUnoCalled) {
        unoVulnerableId = playerId;
        postTurnUnoId = playerId;
      } else {
        unoVulnerableId = null;
        postTurnUnoId = null;
      }
      clearUnoCalled(playerId);
    } else {
      failedPen = nextHand.length > 1 ? consumeFailedUnoPenalty(playerId, nextHand) : [];
      if (failedPen.length === 0) clearUnoCalled(playerId);
      if (unoVulnerableId === playerId) unoVulnerableId = null;
      if (postTurnUnoId === playerId) postTurnUnoId = null;
    }

    let steps = 1;
    let victimId = null;
    let victimDrawnCount = 0;

    if (lastCard.value === 'reverse') {
      if (getActivePlayerIds().length === 2) steps = 1 + cards.length;
      else if (cards.length % 2 === 1) direction = -direction;
    } else if (lastCard.value === 'skip') {
      steps = 1 + cards.length;
    } else if (lastCard.value === '+2' || lastCard.value === 'wild4') {
      const amt = lastCard.value === '+2' ? 2 * cards.length : 4;
      if (settings.stackDraw) {
        pendingDraw += amt;
        steps = 1;
      } else {
        victimId = nextActiveSeat(playerId, 1, direction);
        const dealt = pullCards(amt);
        (hands.get(victimId) || []).push(...dealt);
        clearUnoCalled(victimId);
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
    if (over) {
      postTurnUnoId = null;
      unoVulnerableId = null;
    }
    turnSeq++;
    resetTurnTimer();

    const actorName = seatNames.get(playerId) || 'Player';
    const entry = addHistory(
      actorName,
      lastCard.color === 'wild' ? 'wild' : cards.length > 1 ? 'twin' : 'played',
      activeColor,
      lastCard.value,
      {
        playerId,
        turnSeq: activeTurnSeq,
        ...(cards.length > 1 ? { twinCount: cards.length } : {}),
        ...(wasUnoCalled && nextHand.length === 1 ? { unoSafe: true } : {}),
        ...(winnerRank != null ? { winnerRank } : {})
      }
    );
    const victimEntry =
      victimId && victimDrawnCount > 0
        ? addHistory(seatNames.get(victimId) || 'Player', 'penalty', null, `+${victimDrawnCount}`, {
            playerId: victimId,
            turnSeq: null,
            reason: 'card_draw',
            byPlayer: actorName
          })
        : null;
    const failedEntry =
      failedPen.length > 0
        ? addHistory(actorName, 'penalty', null, `+${failedPen.length}`, {
            playerId,
            turnSeq: activeTurnSeq,
            reason: 'failed_uno'
          })
        : null;

    const historyHead = failedEntry || victimEntry || entry;
    const extraHistoryEntries = [];
    if (failedEntry && victimEntry) extraHistoryEntries.push(victimEntry, entry);
    else if (failedEntry || victimEntry) extraHistoryEntries.push(entry);

    return {
      status: 'ok',
      kind: 'play',
      actorId: playerId,
      actorName,
      card: lastCard,
      twinCount: cards.length,
      discardAngle,
      discardOx,
      discardOz,
      activeColor,
      direction,
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      postTurnUnoId,
      unoVulnerableId,
      victimId,
      victimDrawnCount,
      failedUnoCount: failedPen.length,
      winnerRank,
      podium,
      over,
      counts: countsMap(),
      historyEntry: historyHead,
      ...(extraHistoryEntries.length > 0 ? { extraHistoryEntries } : {}),
      affectedIds
    };
  }

  function draw(playerId) {
    if (over || turnSeatId !== playerId || (hasDrawn && !fullFreedom)) return null;
    const hand = hands.get(playerId);
    if (!hand) return null;

    if (pendingDraw > 0) {
      const activeTurnSeq = turnSeq;
      const dealt = pullCards(pendingDraw);
      hand.push(...dealt);
      pendingDraw = 0;
      hasDrawn = false;
      if (unoVulnerableId === playerId) unoVulnerableId = null;
      if (postTurnUnoId === playerId) postTurnUnoId = null;
      const failedPen = consumeFailedUnoPenalty(playerId, hand);
      turnSeatId = nextActiveSeat(playerId, 1);
      turnSeq++;
      resetTurnTimer();
      if (failedPen.length > 0) {
        const drewEntry = addHistory(
          seatNames.get(playerId) || 'Player',
          'drew',
          null,
          `+${dealt.length}`,
          { playerId, turnSeq: activeTurnSeq }
        );
        return makeDrawPayload('uno_penalty', playerId, dealt.length + failedPen.length, 'penalty', `+${failedPen.length}`, {
          turnSeatId,
          turnExpiresAt,
          hasDrawn,
          pendingDraw,
          postTurnUnoId,
          unoVulnerableId,
          historyExtra: { reason: 'failed_uno', turnSeq: activeTurnSeq },
          extraHistoryEntries: [drewEntry]
        });
      }
      return makeDrawPayload('draw', playerId, dealt.length, 'drew', `+${dealt.length}`, {
        turnSeatId,
        turnExpiresAt,
        hasDrawn,
        pendingDraw,
        postTurnUnoId,
        unoVulnerableId,
        historyExtra: { turnSeq: activeTurnSeq }
      });
    }

    const drawn = pullCards(1);
    if (drawn.length === 0) {
      turnSeatId = nextActiveSeat(playerId, 1);
      turnSeq++;
      resetTurnTimer();
      return null;
    }

    if (unoVulnerableId === playerId) unoVulnerableId = null;
    if (postTurnUnoId === playerId) postTurnUnoId = null;
    hand.push(...drawn);
    clearUnoCalled(playerId);
    hasDrawn = true;
    resetTurnTimer();
    return makeDrawPayload('draw', playerId, drawn.length, 'drew', `${drawn.length}`, {
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      postTurnUnoId,
      unoVulnerableId,
      historyExtra: { turnSeq }
    });
  }

  function pass(playerId) {
    if (over || turnSeatId !== playerId || pendingDraw > 0 || (!hasDrawn && !fullFreedom)) {
      return null;
    }
    const activeTurnSeq = turnSeq;
    const hand = hands.get(playerId) || [];
    const failedPen = consumeFailedUnoPenalty(playerId, hand);
    if (failedPen.length > 0) {
      if (unoVulnerableId === playerId) unoVulnerableId = null;
      if (postTurnUnoId === playerId) postTurnUnoId = null;
    }
    hasDrawn = false;
    turnSeatId = nextActiveSeat(playerId, 1);
    turnSeq++;
    resetTurnTimer();
    if (failedPen.length > 0) {
      const passEntry = addHistory(seatNames.get(playerId) || 'Player', 'passed', null, '', {
        playerId,
        turnSeq: activeTurnSeq
      });
      return makeDrawPayload('uno_penalty', playerId, failedPen.length, 'penalty', `+${failedPen.length}`, {
        turnSeatId,
        turnExpiresAt,
        hasDrawn: false,
        postTurnUnoId,
        unoVulnerableId,
        historyExtra: { reason: 'failed_uno', turnSeq: activeTurnSeq },
        extraHistoryEntries: [passEntry]
      });
    }
    return {
      kind: 'pass',
      actorId: playerId,
      turnSeatId,
      turnExpiresAt,
      hasDrawn: false,
      postTurnUnoId,
      unoVulnerableId,
      historyEntry: addHistory(seatNames.get(playerId) || 'Player', 'passed', null, '', {
        playerId,
        turnSeq: activeTurnSeq
      }),
      affectedIds: []
    };
  }

  function applyPenalty(playerId, action = 'penalty', extra = {}) {
    if (over) return null;
    const hand = hands.get(playerId);
    if (!hand || winners.includes(playerId)) return null;
    const pen = pullCards(LIMITS.PENALTY_CARDS);
    hand.push(...pen);
    clearUnoCalled(playerId);
    if (unoVulnerableId === playerId) unoVulnerableId = null;
    if (postTurnUnoId === playerId) postTurnUnoId = null;
    const { historyExtra = {}, ...rest } = extra;
    return makeDrawPayload('uno_penalty', playerId, pen.length, action, `+${pen.length}`, {
      postTurnUnoId,
      unoVulnerableId,
      historyExtra: { turnSeq: null, ...historyExtra },
      ...rest
    });
  }

  function callUno(playerId) {
    if (!isUnoEligible(playerId)) return null;

    const hand = hands.get(playerId);
    if (hand.length === 1) {
      unoVulnerableId = null;
      postTurnUnoId = null;
      return {
        kind: 'uno',
        playerId,
        playerName: seatNames.get(playerId),
        unoVulnerableId,
        postTurnUnoId
      };
    }

    const now = Date.now();
    if (unoCalledBy.has(playerId)) {
      if (now - (lastUnoAt.get(playerId) || 0) < UNO_REPEAT_COOLDOWN_MS) return null;
    } else {
      unoCalledBy.add(playerId);
    }
    lastUnoAt.set(playerId, now);

    return {
      kind: 'uno',
      playerId,
      playerName: seatNames.get(playerId),
      unoVulnerableId,
      postTurnUnoId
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
    const catcherName = seatNames.get(catcherId) || 'Player';
    return applyPenalty(targetId, 'caught', {
      catcherId,
      catcherName,
      targetName: seatNames.get(targetId) || 'Player',
      historyExtra: { catcherName, catcherId, turnSeq: null }
    });
  }

  function removePlayer(playerId, reason = 'left') {
    const removedName = seatNames.get(playerId) || 'Player';
    const hand = hands.get(playerId);
    const removedCardCount = hand ? hand.length : 0;
    const removedSlot = initialSeatOrder.indexOf(playerId);
    if (removedCardCount > 0) {
      deck.push(...hand);
      shuffleCards(deck);
    }
    const wasTurn = turnSeatId === playerId;
    hands.delete(playerId);
    clearUnoCalled(playerId);
    if (unoVulnerableId === playerId) unoVulnerableId = null;
    if (postTurnUnoId === playerId) postTurnUnoId = null;
    const idx = seatOrder.indexOf(playerId);
    if (idx >= 0) seatOrder.splice(idx, 1);
    const winIdx = winners.indexOf(playerId);
    if (winIdx >= 0) winners.splice(winIdx, 1);

    checkMatchOver();
    if (!over && wasTurn && seatOrder.length > 0) {
      hasDrawn = false;
      pendingDraw = 0;
      turnSeatId = nextActiveSeat(seatOrder[0], 0);
      turnSeq++;
      resetTurnTimer();
    }

    const historyEntry = addHistory(
      removedName,
      reason === 'kicked' ? 'kicked' : 'left',
      null,
      '',
      { playerId, turnSeq: null }
    );

    return {
      counts: countsMap(),
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      postTurnUnoId,
      unoVulnerableId,
      podium,
      over,
      removedSeatId: playerId,
      removedCardCount,
      removedSlot,
      totalSeats,
      historyEntry
    };
  }

  function renamePlayer(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return false;
    const idx = seatOrder.indexOf(oldId);
    if (idx < 0) return false;
    seatOrder[idx] = newId;
    const initIdx = initialSeatOrder.indexOf(oldId);
    if (initIdx >= 0) initialSeatOrder[initIdx] = newId;
    for (const map of [hands, seatNames, seatAvatars]) {
      if (map.has(oldId)) {
        map.set(newId, map.get(oldId));
        map.delete(oldId);
      }
    }
    const winIdx = winners.indexOf(oldId);
    if (winIdx >= 0) winners[winIdx] = newId;
    if (unoCalledBy.has(oldId)) {
      const prevAt = lastUnoAt.get(oldId);
      clearUnoCalled(oldId);
      unoCalledBy.add(newId);
      if (prevAt) lastUnoAt.set(newId, prevAt);
    }
    if (turnSeatId === oldId) turnSeatId = newId;
    if (lastActorId === oldId) lastActorId = newId;
    if (postTurnUnoId === oldId) postTurnUnoId = newId;
    if (unoVulnerableId === oldId) unoVulnerableId = newId;
    for (const entry of history) {
      if (entry.playerId === oldId) entry.playerId = newId;
      if (entry.catcherId === oldId) entry.catcherId = newId;
    }
    return true;
  }

  function getSnapshotFor(playerId) {
    const isWinner = winners.includes(playerId);
    return {
      hand: over || isWinner ? [] : [...(hands.get(playerId) || [])],
      mySlot: initialSeatOrder.indexOf(playerId),
      totalSeats,
      circleRotation,
      opponents: seatOrder
        .filter((id) => id !== playerId)
        .map((id) => ({
          id,
          name: seatNames.get(id) || 'Player',
          count: (hands.get(id) || []).length,
          rank: winners.includes(id) ? winners.indexOf(id) + 1 : null,
          slot: initialSeatOrder.indexOf(id),
          avatarConfig: seatAvatars.get(id)
        })),
      discardTop: discardPile[discardPile.length - 1],
      discardAngle,
      discardVisuals: discardVisuals.map((v) => ({ ...v })),
      history: [...history],
      turnSeatId,
      turnExpiresAt,
      turnLimit: settings.turnTimeout,
      direction,
      activeColor,
      hasDrawn: turnSeatId === playerId ? hasDrawn : false,
      pendingDraw,
      unoCalled: unoCalledBy.has(playerId),
      postTurnUnoId,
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
    isUnoEligible,
    getPostTurnUnoId: () => postTurnUnoId,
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
