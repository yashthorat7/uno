import {
  canTwinMerge,
  createShoe,
  isPlayLegalForSettings,
  pullCardsFromShoe,
  shuffleCards
} from '../cards.js';
import { LIMITS, MISTAKE_MODES, UNO_COLORS } from '../constants.js';
import { clampInt, sanitizeRoomSettings } from '../rules/ruleSchema.js';
import { resolveCardEffects } from './cardEffects.js';
import { createHistoryTracker } from './historyTracker.js';
import { getActivePlayerIds, nextActiveSeat, resolveNextTurnOnRemoval } from './turnOrder.js';
import { createUnoCallTracker } from './unoCallTracker.js';

export function createUnoMatchState(
  seats,
  rawSettings,
  { onTurnTimeout, rng = Math.random, startSeatId = null } = {}
) {
  const settings = sanitizeRoomSettings(rawSettings);
  const startingCards = Number.isInteger(rawSettings?.startingCards)
    ? clampInt(rawSettings.startingCards, 1, LIMITS.MAX_STARTING_CARDS, settings.startingCards)
    : settings.startingCards;
  const fullFreedom = settings.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
  const deck = createShoe(seats.length, startingCards);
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
  const leftPlayers = [];

  const unoTracker = createUnoCallTracker({ enabled: settings.unoRule !== false });
  const history = createHistoryTracker(seatOrder, firstCard);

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
  let turnSeq = 1;

  const pullCards = (count) => pullCardsFromShoe(deck, discardPile, count);

  for (const id of seatOrder) {
    hands.set(id, pullCards(startingCards));
  }

  const getActiveIds = () => getActivePlayerIds(seatOrder, winners);
  const nextSeat = (fromId, steps = 1, dir = direction) =>
    nextActiveSeat(seatOrder, winners, fromId, steps, dir);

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

  function buildPodiumEntries(orderedActive) {
    const activeEntries = orderedActive.map((id, idx) => ({
      id,
      name: seatNames.get(id) || 'Player',
      rank: idx + 1,
      avatarConfig: seatAvatars.get(id)
    }));
    const totalCount = activeEntries.length + leftPlayers.length;
    const leftEntries = leftPlayers.map((id) => ({
      id,
      name: seatNames.get(id) || 'Player',
      rank: totalCount,
      left: true,
      avatarConfig: seatAvatars.get(id)
    }));
    return [...activeEntries, ...leftEntries];
  }

  function checkMatchOver() {
    if (settings.endOnFirstWinner && winners.length >= 1) {
      over = true;
      clearTimer();
      const id = winners[0];
      podium = [
        {
          id,
          name: seatNames.get(id) || 'Player',
          rank: 1,
          avatarConfig: seatAvatars.get(id)
        }
      ];
      return;
    }
    const active = getActiveIds();
    if (active.length <= 1) {
      over = true;
      clearTimer();
      podium = buildPodiumEntries([...winners, ...active]);
    }
  }

  function cardScoreValue(card) {
    if (!card) return 0;
    if (card.color === 'wild') return 50;
    const num = Number(card.value);
    return Number.isFinite(num) ? num : 20;
  }

  function resolveRemainingPodium() {
    if (over) {
      return {
        kind: 'sync',
        counts: countsMap(),
        podium,
        over: true,
        ...syncUnoFields(),
        affectedIds: []
      };
    }
    const active = getActiveIds();
    active.sort((a, b) => {
      const ha = hands.get(a) || [];
      const hb = hands.get(b) || [];
      if (ha.length !== hb.length) return ha.length - hb.length;
      const sa = ha.reduce((acc, c) => acc + cardScoreValue(c), 0);
      const sb = hb.reduce((acc, c) => acc + cardScoreValue(c), 0);
      if (sa !== sb) return sa - sb;
      return seatOrder.indexOf(a) - seatOrder.indexOf(b);
    });
    for (const id of active) {
      if (!winners.includes(id)) winners.push(id);
    }
    over = true;
    clearTimer();
    unoTracker.clearAllWindows();
    podium = buildPodiumEntries(winners);
    return {
      kind: 'sync',
      counts: countsMap(),
      podium,
      over: true,
      ...syncUnoFields(),
      affectedIds: []
    };
  }

  function countsMap() {
    const map = {};
    for (const id of seatOrder) {
      map[id] = (hands.get(id) || []).length;
    }
    return map;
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
      historyEntry: history.add(actorName, action, historyColor, historyValue, {
        playerId: actorId,
        ...historyExtra
      }),
      affectedIds: [actorId],
      ...rest
    };
  }

  function syncUnoFields() {
    return {
      postTurnUnoId: unoTracker.getPostTurnUnoId(),
      unoVulnerableId: unoTracker.getUnoVulnerableId()
    };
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
    const failedPen = unoTracker.consumeFailed(playerId, hand, pullCards);
    unoTracker.clearWindowFor(playerId);
    turnSeatId = nextSeat(playerId, 1);
    turnSeq++;
    resetTurnTimer();
    if (failedPen.length > 0) {
      const timeoutEntry = history.add(
        seatNames.get(playerId) || 'Player',
        'timeout',
        null,
        `+${drawn.length}`,
        { playerId, turnSeq: activeTurnSeq }
      );
      return makeDrawPayload(
        'uno_penalty',
        playerId,
        drawn.length + failedPen.length,
        'penalty',
        `+${failedPen.length}`,
        {
          turnSeatId,
          turnExpiresAt,
          hasDrawn,
          pendingDraw,
          ...syncUnoFields(),
          historyExtra: { reason: 'failed_uno', turnSeq: activeTurnSeq },
          extraHistoryEntries: [timeoutEntry]
        }
      );
    }
    return makeDrawPayload('draw', playerId, drawn.length, 'timeout', `+${drawn.length}`, {
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      ...syncUnoFields(),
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
    if (cards.length === 2 && !canTwinMerge(cards[0], cards[1], settings)) {
      return { status: 'rejected' };
    }

    const first = cards[0];
    const topCard = discardPile[discardPile.length - 1];
    if (!isPlayLegalForSettings(first, topCard, activeColor, pendingDraw, settings, hand)) {
      if (settings.mistakeMode === MISTAKE_MODES.STRICT) {
        return { status: 'rejected' };
      }
      const activeTurnSeq = turnSeq;
      const stackPenalty = pendingDraw > 0 ? pendingDraw : 0;
      const hadPreUno = unoTracker.hasPreCall(playerId);
      const failedUnoExtra = hadPreUno && unoTracker.isEnabled() ? LIMITS.PENALTY_CARDS : 0;
      const penalty = pullCards(LIMITS.PENALTY_CARDS + stackPenalty + failedUnoExtra);
      hand.push(...penalty);
      unoTracker.clearPreCall(playerId);
      unoTracker.clearWindowFor(playerId);
      if (stackPenalty > 0) {
        pendingDraw = 0;
        hasDrawn = settings.skipAfterDrawPenalty === false;
        if (settings.skipAfterDrawPenalty !== false) {
          turnSeatId = nextSeat(playerId, 1);
          turnSeq++;
        }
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
          ...syncUnoFields(),
          historyColor: first.color,
          historyValue: first.value,
          historyExtra: {
            turnSeq: activeTurnSeq,
            penalty: `+${penalty.length}`,
            ...(cards.length > 1 ? { twinCount: cards.length } : {}),
            ...(stackPenalty > 0 ? { stackPenalty } : {}),
            ...(hadPreUno && unoTracker.isEnabled() ? { reason: 'failed_uno' } : {})
          }
        })
      };
    }

    if (first.color === 'wild' && !UNO_COLORS.includes(wildColor)) {
      return { status: 'rejected' };
    }

    unoTracker.clearWindowExcept(playerId);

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

    const { wasUnoCalled, failedPen } = unoTracker.resolvePlayEnd(playerId, nextHand, pullCards);

    const effects = resolveCardEffects({
      lastCard,
      cardsCount: cards.length,
      playerId,
      settings,
      activeCount: getActiveIds().length,
      direction,
      pendingDraw,
      nextActiveSeat: nextSeat,
      pullCards,
      hands,
      unoTracker
    });
    direction = effects.direction;
    pendingDraw = effects.pendingDraw;

    let winnerRank = null;
    if (nextHand.length === 0 && !winners.includes(playerId)) {
      winners.push(playerId);
      winnerRank = winners.length;
      checkMatchOver();
    }

    if (!over) {
      turnSeatId = nextSeat(playerId, effects.steps, direction);
      if (
        effects.victimId &&
        effects.victimDrawnCount > 0 &&
        settings.skipAfterDrawPenalty === false &&
        turnSeatId === effects.victimId
      ) {
        hasDrawn = true;
      }
    } else {
      unoTracker.clearAllWindows();
    }
    turnSeq++;
    resetTurnTimer();

    const affectedIds = [playerId, ...effects.affectedIds];
    const actorName = seatNames.get(playerId) || 'Player';
    const entry = history.add(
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
      effects.victimId && effects.victimDrawnCount > 0
        ? history.add(
            seatNames.get(effects.victimId) || 'Player',
            'penalty',
            null,
            `+${effects.victimDrawnCount}`,
            {
              playerId: effects.victimId,
              turnSeq: null,
              reason: 'card_draw',
              byPlayer: actorName
            }
          )
        : null;
    const failedEntry =
      failedPen.length > 0
        ? history.add(actorName, 'penalty', null, `+${failedPen.length}`, {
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
      ...syncUnoFields(),
      victimId: effects.victimId,
      victimDrawnCount: effects.victimDrawnCount,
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
      hasDrawn = settings.skipAfterDrawPenalty === false;
      unoTracker.clearWindowFor(playerId);
      const failedPen = unoTracker.consumeFailed(playerId, hand, pullCards);
      if (settings.skipAfterDrawPenalty !== false) {
        turnSeatId = nextSeat(playerId, 1);
        turnSeq++;
      }
      resetTurnTimer();
      if (failedPen.length > 0) {
        const drewEntry = history.add(
          seatNames.get(playerId) || 'Player',
          'drew',
          null,
          `+${dealt.length}`,
          { playerId, turnSeq: activeTurnSeq }
        );
        return makeDrawPayload(
          'uno_penalty',
          playerId,
          dealt.length + failedPen.length,
          'penalty',
          `+${failedPen.length}`,
          {
            turnSeatId,
            turnExpiresAt,
            hasDrawn,
            pendingDraw,
            ...syncUnoFields(),
            historyExtra: { reason: 'failed_uno', turnSeq: activeTurnSeq },
            extraHistoryEntries: [drewEntry]
          }
        );
      }
      return makeDrawPayload('draw', playerId, dealt.length, 'drew', `+${dealt.length}`, {
        turnSeatId,
        turnExpiresAt,
        hasDrawn,
        pendingDraw,
        ...syncUnoFields(),
        historyExtra: { turnSeq: activeTurnSeq }
      });
    }

    const topCard = discardPile[discardPile.length - 1];
    let drawn = [];
    let foundPlayable = false;
    if (settings.drawUntilPlayable && !fullFreedom) {
      const maxPulls = Math.max(1, deck.length + Math.max(0, discardPile.length - 1));
      for (let i = 0; i < maxPulls; i++) {
        const pulled = pullCards(1);
        if (pulled.length === 0) break;
        const c = pulled[0];
        drawn.push(c);
        if (isPlayLegalForSettings(c, topCard, activeColor, 0, settings, [...hand, ...drawn])) {
          foundPlayable = true;
          break;
        }
      }
    } else {
      drawn = pullCards(1);
      if (drawn.length > 0) {
        foundPlayable = isPlayLegalForSettings(
          drawn[0],
          topCard,
          activeColor,
          0,
          settings,
          [...hand, ...drawn]
        );
      }
    }

    if (drawn.length === 0) {
      const activeTurnSeq = turnSeq;
      const failedPen = unoTracker.consumeFailed(playerId, hand, pullCards);
      hasDrawn = false;
      turnSeatId = nextSeat(playerId, 1);
      turnSeq++;
      resetTurnTimer();
      if (failedPen.length > 0) {
        return makeDrawPayload('uno_penalty', playerId, failedPen.length, 'penalty', `+${failedPen.length}`, {
          turnSeatId,
          turnExpiresAt,
          hasDrawn: false,
          pendingDraw,
          ...syncUnoFields(),
          historyExtra: { reason: 'failed_uno', turnSeq: activeTurnSeq }
        });
      }
      return makeDrawPayload('draw', playerId, 0, 'drew', '0', {
        turnSeatId,
        turnExpiresAt,
        hasDrawn: false,
        pendingDraw,
        ...syncUnoFields(),
        historyExtra: { turnSeq: activeTurnSeq }
      });
    }

    unoTracker.clearWindowFor(playerId);
    hand.push(...drawn);

    if (!fullFreedom && settings.playDrawnCard === false) {
      const activeTurnSeq = turnSeq;
      const failedPen = unoTracker.consumeFailed(playerId, hand, pullCards);
      hasDrawn = false;
      turnSeatId = nextSeat(playerId, 1);
      turnSeq++;
      resetTurnTimer();
      if (failedPen.length > 0) {
        const drewEntry = history.add(
          seatNames.get(playerId) || 'Player',
          'drew',
          null,
          `${drawn.length}`,
          { playerId, turnSeq: activeTurnSeq }
        );
        return makeDrawPayload(
          'uno_penalty',
          playerId,
          drawn.length + failedPen.length,
          'penalty',
          `+${failedPen.length}`,
          {
            turnSeatId,
            turnExpiresAt,
            hasDrawn,
            pendingDraw,
            ...syncUnoFields(),
            historyExtra: { reason: 'failed_uno', turnSeq: activeTurnSeq },
            extraHistoryEntries: [drewEntry]
          }
        );
      }
      return makeDrawPayload('draw', playerId, drawn.length, 'drew', `${drawn.length}`, {
        turnSeatId,
        turnExpiresAt,
        hasDrawn,
        pendingDraw,
        ...syncUnoFields(),
        historyExtra: { turnSeq: activeTurnSeq }
      });
    }

    if (settings.drawUntilPlayable && !fullFreedom && !foundPlayable) {
      const hasAnyPlayable = hand.some((c) =>
        isPlayLegalForSettings(c, topCard, activeColor, 0, settings, hand)
      );
      if (!hasAnyPlayable) {
        const activeTurnSeq = turnSeq;
        const failedPen = unoTracker.consumeFailed(playerId, hand, pullCards);
        hasDrawn = false;
        turnSeatId = nextSeat(playerId, 1);
        turnSeq++;
        resetTurnTimer();
        if (failedPen.length > 0) {
          const drewEntry = history.add(
            seatNames.get(playerId) || 'Player',
            'drew',
            null,
            `${drawn.length}`,
            { playerId, turnSeq: activeTurnSeq }
          );
          return makeDrawPayload(
            'uno_penalty',
            playerId,
            drawn.length + failedPen.length,
            'penalty',
            `+${failedPen.length}`,
            {
              turnSeatId,
              turnExpiresAt,
              hasDrawn,
              pendingDraw,
              ...syncUnoFields(),
              historyExtra: { reason: 'failed_uno', turnSeq: activeTurnSeq },
              extraHistoryEntries: [drewEntry]
            }
          );
        }
        return makeDrawPayload('draw', playerId, drawn.length, 'drew', `${drawn.length}`, {
          turnSeatId,
          turnExpiresAt,
          hasDrawn,
          pendingDraw,
          ...syncUnoFields(),
          historyExtra: { turnSeq: activeTurnSeq }
        });
      }
    }

    hasDrawn = true;
    resetTurnTimer();
    return makeDrawPayload('draw', playerId, drawn.length, 'drew', `${drawn.length}`, {
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      ...syncUnoFields(),
      historyExtra: { turnSeq }
    });
  }

  function pass(playerId) {
    if (over || turnSeatId !== playerId || pendingDraw > 0 || (!hasDrawn && !fullFreedom)) {
      return null;
    }
    const activeTurnSeq = turnSeq;
    const hand = hands.get(playerId) || [];
    const failedPen = unoTracker.consumeFailed(playerId, hand, pullCards);
    if (failedPen.length > 0) {
      unoTracker.clearWindowFor(playerId);
    }
    hasDrawn = false;
    turnSeatId = nextSeat(playerId, 1);
    turnSeq++;
    resetTurnTimer();
    if (failedPen.length > 0) {
      const passEntry = history.add(seatNames.get(playerId) || 'Player', 'passed', null, '', {
        playerId,
        turnSeq: activeTurnSeq
      });
      return makeDrawPayload('uno_penalty', playerId, failedPen.length, 'penalty', `+${failedPen.length}`, {
        turnSeatId,
        turnExpiresAt,
        hasDrawn: false,
        ...syncUnoFields(),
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
      ...syncUnoFields(),
      historyEntry: history.add(seatNames.get(playerId) || 'Player', 'passed', null, '', {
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
    unoTracker.clearPreCall(playerId);
    unoTracker.clearWindowFor(playerId);
    const { historyExtra = {}, ...rest } = extra;
    return makeDrawPayload('uno_penalty', playerId, pen.length, action, `+${pen.length}`, {
      ...syncUnoFields(),
      historyExtra: { turnSeq: null, ...historyExtra },
      ...rest
    });
  }

  function callUno(playerId) {
    const hand = hands.get(playerId);
    const verdict = unoTracker.evaluateCall(
      playerId,
      hand,
      turnSeatId,
      winners.includes(playerId),
      over
    );
    if (verdict.action === 'ignore') return null;
    if (verdict.action === 'false_penalty') {
      return applyPenalty(playerId, 'penalty', {
        historyExtra: { reason: 'false_uno', turnSeq: null }
      });
    }
    return {
      kind: 'uno',
      playerId,
      playerName: seatNames.get(playerId),
      ...syncUnoFields()
    };
  }

  function catchUno(catcherId) {
    if (!unoTracker.isEnabled() || over) return null;
    const targetId = unoTracker.getUnoVulnerableId();
    if (!targetId || targetId === catcherId) return null;
    const targetHand = hands.get(targetId);
    if (!targetHand || targetHand.length !== 1 || unoTracker.hasPreCall(targetId)) {
      unoTracker.clearVulnerable();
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
    const fallbackNext = wasTurn ? resolveNextTurnOnRemoval(seatOrder, winners, playerId, direction) : null;

    hands.delete(playerId);
    unoTracker.clearPreCall(playerId);
    unoTracker.clearWindowFor(playerId);
    const idx = seatOrder.indexOf(playerId);
    if (idx >= 0) seatOrder.splice(idx, 1);

    if (over) {
      return {
        counts: countsMap(),
        turnSeatId,
        turnExpiresAt,
        hasDrawn,
        pendingDraw,
        ...syncUnoFields(),
        podium,
        over: true,
        removedSeatId: playerId,
        removedCardCount,
        removedSlot,
        totalSeats,
        historyEntry: null
      };
    }

    const alreadyWon = winners.includes(playerId);
    if (!alreadyWon && !leftPlayers.includes(playerId)) {
      leftPlayers.push(playerId);
    }

    checkMatchOver();
    if (!over && wasTurn && seatOrder.length > 0) {
      hasDrawn = false;
      pendingDraw = 0;
      turnSeatId = fallbackNext && seatOrder.includes(fallbackNext) ? fallbackNext : nextSeat(seatOrder[0], 0);
      turnSeq++;
      resetTurnTimer();
    }

    const historyEntry =
      alreadyWon && reason !== 'kicked'
        ? null
        : history.add(removedName, reason === 'kicked' ? 'kicked' : 'left', null, '', {
            playerId,
            turnSeq: null
          });

    return {
      counts: countsMap(),
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      ...syncUnoFields(),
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
    const leftIdx = leftPlayers.indexOf(oldId);
    if (leftIdx >= 0) leftPlayers[leftIdx] = newId;
    unoTracker.renamePlayer(oldId, newId);
    if (turnSeatId === oldId) turnSeatId = newId;
    if (lastActorId === oldId) lastActorId = newId;
    history.renamePlayer(oldId, newId);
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
      history: [...history.list],
      turnSeatId,
      turnExpiresAt,
      turnLimit: settings.turnTimeout,
      direction,
      activeColor,
      hasDrawn: turnSeatId === playerId ? hasDrawn : false,
      pendingDraw,
      unoCalled: unoTracker.hasPreCall(playerId),
      ...syncUnoFields(),
      podium,
      over
    };
  }

  resetTurnTimer();

  return {
    getActivePlayerIds: getActiveIds,
    playCards,
    draw,
    pass,
    callUno,
    catchUno,
    applyPenalty,
    removePlayer,
    renamePlayer,
    resolveRemainingPodium,
    getSnapshotFor,
    getHand: (playerId) => hands.get(playerId) || [],
    isUnoCalled: (playerId) => unoTracker.hasPreCall(playerId),
    isUnoEligible: (playerId) =>
      unoTracker.isEligible(
        playerId,
        hands.get(playerId),
        turnSeatId,
        winners.includes(playerId),
        over
      ),
    getPostTurnUnoId: () => unoTracker.getPostTurnUnoId(),
    getUnoVulnerableId: () => unoTracker.getUnoVulnerableId(),
    isOver: () => over,
    isWinner: (playerId) => winners.includes(playerId),
    getTopCard: () => discardPile[discardPile.length - 1],
    getActiveColor: () => activeColor,
    getDirection: () => direction,
    getPendingDraw: () => pendingDraw,
    hasDrawn: () => hasDrawn,
    getTurnSeatId: () => turnSeatId,
    getTurnSeq: () => turnSeq,
    getLastActorId: () => lastActorId,
    dispose: clearTimer
  };
}
