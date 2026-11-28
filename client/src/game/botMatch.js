import {
  AVATAR_PALETTE,
  LIMITS,
  MISTAKE_MODES,
  SKIN_PALETTE,
  UNO_COLORS,
  canTwinMerge,
  createShoe,
  isLegalPlay,
  sanitizeAvatarConfig,
  shuffleCards
} from '@uno/shared';
import { eventBus } from '@/utils/eventBus.js';

const BOT_NAMES = ['Koala', 'Otter', 'Milo', 'Fox', 'Luna', 'Pip', 'Bram', 'Zoe', 'Kai'];

function makeBotAvatar(idx) {
  return sanitizeAvatarConfig({
    head: { s: ((idx * 2) % 7) + 1, c: AVATAR_PALETTE[(idx * 3) % AVATAR_PALETTE.length] },
    eyes: { s: (idx % 6) + 1, c: '#1E202B' },
    face: { s: idx % 3 === 0 ? 2 : 1, c: '#EC407A' },
    body: { s: (idx % 6) + 1, c: AVATAR_PALETTE[(idx + 3) % (AVATAR_PALETTE.length - 1)] },
    legs: { s: (idx % 4) + 1, c: AVATAR_PALETTE[idx % 4] },
    wrist: { s: (idx % 4) + 1, c: '#F59E0B' },
    skin: { s: 1, c: SKIN_PALETTE[idx % SKIN_PALETTE.length] }
  });
}

let activeBotMatch = null;

export function getActiveBotMatch() {
  return activeBotMatch;
}

export function stopBotMatch() {
  activeBotMatch?.dispose();
  activeBotMatch = null;
}

export function createBotMatch({ settings, playerId, playerName, playerAvatar, onSnapshot, onDelta, onRejected }) {
  stopBotMatch();

  const count = Math.max(LIMITS.MIN_PLAYERS, Math.min(LIMITS.MAX_PLAYERS, settings.roomSize || 5));
  const fullFreedom = settings.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
  const seats = [
    {
      id: playerId,
      name: playerName || 'Panda',
      ready: true,
      isHost: true,
      avatarConfig: sanitizeAvatarConfig(playerAvatar)
    }
  ];

  for (let i = 0; i < count - 1; i++) {
    seats.push({
      id: `bot_${i + 1}`,
      name: BOT_NAMES[i % BOT_NAMES.length],
      ready: true,
      isHost: false,
      isBot: true,
      avatarConfig: makeBotAvatar(i)
    });
  }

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
  let botTimer = null;
  let turnExpiresAt = null;
  let lastActorId = null;

  const history = [
    {
      id: `h_open_${Date.now()}`,
      player: 'Table',
      action: 'open',
      color: firstCard.color,
      value: firstCard.value
    }
  ];

  function pullCards(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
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

  function activeIds() {
    return seatOrder.filter((id) => !winners.includes(id));
  }

  function nextSeat(fromId, steps = 1, dir = direction) {
    const active = activeIds();
    if (active.length <= 1) return active[0] || fromId;
    let idx = Math.max(0, seatOrder.indexOf(fromId));
    let rem = steps;
    let guard = 0;
    while (rem > 0 && guard < seatOrder.length * 4) {
      idx = (idx + dir + seatOrder.length) % seatOrder.length;
      if (!winners.includes(seatOrder[idx])) rem--;
      guard++;
    }
    return seatOrder[idx];
  }

  function countsMap() {
    const map = {};
    for (const id of seatOrder) map[id] = (hands.get(id) || []).length;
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

  function checkOver() {
    const active = activeIds();
    if (active.length <= 1) {
      over = true;
      clearTimers();
      podium = [...winners, ...active].map((id, i) => ({
        id,
        name: seatNames.get(id) || 'Player',
        rank: i + 1
      }));
    }
  }

  function clearTimers() {
    clearTimeout(turnTimer);
    clearTimeout(botTimer);
    turnTimer = null;
    botTimer = null;
  }

  function emitHumanDelta(res) {
    const payload = {
      ...res,
      hand: hands.get(playerId) || [],
      unoCalled: unoCalledBy.has(playerId)
    };
    onDelta(payload);
    if (res.kind === 'play' && res.card?.color === 'wild') {
      eventBus.emit('game:wild', {
        playerId: res.actorId,
        playerName: res.actorName,
        color: res.activeColor
      });
    }
  }

  function scheduleTurn() {
    clearTimers();
    if (over) return;

    if (settings.turnTimeout > 0) {
      turnExpiresAt = Date.now() + settings.turnTimeout * 1000;
      const expected = turnSeatId;
      turnTimer = setTimeout(() => {
        if (over || turnSeatId !== expected) return;
        const hand = hands.get(expected) || [];
        const drawn = pullCards(pendingDraw > 0 ? pendingDraw : 1);
        hand.push(...drawn);
        pendingDraw = 0;
        hasDrawn = false;
        unoCalledBy.delete(expected);
        turnSeatId = nextSeat(expected, 1);
        scheduleTurn();
        emitHumanDelta({
          kind: 'draw',
          actorId: expected,
          drawnCount: drawn.length,
          counts: countsMap(),
          turnSeatId,
          turnExpiresAt,
          hasDrawn,
          pendingDraw,
          historyEntry: addHistory(seatNames.get(expected), 'timeout', null, `+${drawn.length}`)
        });
      }, settings.turnTimeout * 1000);
    } else {
      turnExpiresAt = null;
    }

    if (turnSeatId !== playerId) {
      botTimer = setTimeout(() => runBotTurn(turnSeatId), 780 + Math.random() * 420);
    }
  }

  function isStackPlayable(card, top) {
    if (!settings.stackDraw || pendingDraw <= 0) return false;
    if (top.value === '+2') return card.value === '+2' || card.value === 'wild4';
    if (top.value === 'wild4') return card.value === 'wild4';
    return false;
  }

  function pickBotWildColor(hand) {
    const tally = { red: 0, yellow: 0, green: 0, blue: 0 };
    for (const c of hand) if (c.color !== 'wild') tally[c.color]++;
    return UNO_COLORS.reduce((best, col) => (tally[col] > tally[best] ? col : best), 'red');
  }

  function runBotTurn(botId) {
    if (over || turnSeatId !== botId) return;
    const hand = hands.get(botId) || [];
    const top = discardPile[discardPile.length - 1];

    if (pendingDraw > 0) {
      const stackCard = settings.stackDraw ? hand.find((c) => isStackPlayable(c, top)) : null;
      if (stackCard) {
        if (hand.length === 2 && Math.random() < 0.88) callUno(botId);
        playCards(botId, {
          cardIds: [stackCard.id],
          wildColor: stackCard.color === 'wild' ? pickBotWildColor(hand) : null
        });
        return;
      }
      draw(botId);
      return;
    }

    const playable = hand.find((c) => (fullFreedom ? true : isLegalPlay(c, top, activeColor)));
    if (playable) {
      const twin = hand.find((c) => canTwinMerge(playable, c));
      const ids = twin ? [playable.id, twin.id] : [playable.id];
      if (hand.length - ids.length === 1 && Math.random() < 0.88) {
        callUno(botId);
      }
      playCards(botId, {
        cardIds: ids,
        wildColor: playable.color === 'wild' ? pickBotWildColor(hand) : null
      });
      return;
    }

    const drawnRes = draw(botId);
    if (!over && turnSeatId === botId && drawnRes) {
      const updated = hands.get(botId) || [];
      const newest = updated[updated.length - 1];
      if (newest && (fullFreedom || isLegalPlay(newest, top, activeColor))) {
        botTimer = setTimeout(() => {
          if (over || turnSeatId !== botId) return;
          if (updated.length === 2) callUno(botId);
          playCards(botId, {
            cardIds: [newest.id],
            wildColor: newest.color === 'wild' ? pickBotWildColor(updated) : null
          });
        }, 420);
      } else {
        pass(botId);
      }
    }
  }

  function playCards(actorId, { cardIds = [], wildColor = null } = {}) {
    if (over || turnSeatId !== actorId) {
      if (actorId === playerId) onRejected({ hand: hands.get(playerId) || [], unoCalled: unoCalledBy.has(playerId) });
      return;
    }
    const hand = hands.get(actorId);
    const cards = cardIds.map((id) => hand?.find((c) => c.id === id)).filter(Boolean);
    if (!hand || cards.length !== cardIds.length || (cards.length === 2 && !canTwinMerge(cards[0], cards[1]))) {
      if (actorId === playerId) onRejected({ hand: hands.get(playerId) || [], unoCalled: unoCalledBy.has(playerId) });
      return;
    }

    const first = cards[0];
    const top = discardPile[discardPile.length - 1];
    const legal = fullFreedom
      ? true
      : pendingDraw > 0
        ? isStackPlayable(first, top)
        : isLegalPlay(first, top, activeColor);

    if (!legal) {
      if (settings.mistakeMode === MISTAKE_MODES.STRICT) {
        if (actorId === playerId) onRejected({ hand, unoCalled: unoCalledBy.has(playerId) });
        return;
      }
      const pen = pullCards(LIMITS.PENALTY_CARDS);
      hand.push(...pen);
      unoCalledBy.delete(actorId);
      emitHumanDelta({
        kind: 'bounce',
        actorId,
        card: first,
        drawnCount: pen.length,
        counts: countsMap(),
        historyEntry: addHistory(seatNames.get(actorId), 'penalty', null, '+2')
      });
      return;
    }

    const chosenWild = first.color === 'wild' ? (UNO_COLORS.includes(wildColor) ? wildColor : 'red') : null;
    const playedSet = new Set(cards.map((c) => c.id));
    const nextHand = hand.filter((c) => !playedSet.has(c.id));
    hands.set(actorId, nextHand);
    discardPile.push(...cards);
    lastActorId = actorId;

    const lastCard = cards[cards.length - 1];
    activeColor = lastCard.color === 'wild' ? chosenWild : lastCard.color;
    hasDrawn = false;

    let unoPenalty = false;
    if (nextHand.length === 1 && !unoCalledBy.has(actorId)) {
      nextHand.push(...pullCards(LIMITS.PENALTY_CARDS));
      unoPenalty = true;
    }
    if (nextHand.length !== 1) unoCalledBy.delete(actorId);

    let steps = 1;
    let victimId = null;
    let victimDrawnCount = 0;

    if (lastCard.value === 'reverse') {
      if (activeIds().length === 2) steps = 2;
      else direction = -direction;
    } else if (lastCard.value === 'skip') {
      steps = 2;
    } else if (lastCard.value === '+2' || lastCard.value === 'wild4') {
      const amt = lastCard.value === '+2' ? 2 : 4;
      if (settings.stackDraw) {
        pendingDraw += amt;
        steps = 1;
      } else {
        victimId = nextSeat(actorId, 1, direction);
        const dealt = pullCards(amt);
        (hands.get(victimId) || []).push(...dealt);
        unoCalledBy.delete(victimId);
        victimDrawnCount = dealt.length;
        steps = 2;
      }
    }

    let winnerRank = null;
    if (nextHand.length === 0 && !winners.includes(actorId)) {
      winners.push(actorId);
      winnerRank = winners.length;
      checkOver();
    }

    if (!over) turnSeatId = nextSeat(actorId, steps, direction);
    scheduleTurn();

    emitHumanDelta({
      kind: 'play',
      actorId,
      actorName: seatNames.get(actorId),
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
      historyEntry: addHistory(
        seatNames.get(actorId),
        lastCard.color === 'wild' ? 'wild' : cards.length > 1 ? 'twin' : 'played',
        activeColor,
        lastCard.value
      )
    });
  }

  function draw(actorId) {
    if (over || turnSeatId !== actorId || (hasDrawn && !fullFreedom)) return null;
    const hand = hands.get(actorId);
    if (!hand) return null;

    if (pendingDraw > 0) {
      const dealt = pullCards(pendingDraw);
      hand.push(...dealt);
      pendingDraw = 0;
      unoCalledBy.delete(actorId);
      if (fullFreedom) hasDrawn = true;
      else turnSeatId = nextSeat(actorId, 1);
      scheduleTurn();
      const res = {
        kind: 'draw',
        actorId,
        drawnCount: dealt.length,
        counts: countsMap(),
        turnSeatId,
        turnExpiresAt,
        hasDrawn,
        pendingDraw,
        historyEntry: addHistory(seatNames.get(actorId), 'drew', null, `+${dealt.length}`)
      };
      emitHumanDelta(res);
      return res;
    }

    const drawn = pullCards(1);
    if (!drawn.length) return null;
    hand.push(...drawn);
    unoCalledBy.delete(actorId);
    hasDrawn = true;
    scheduleTurn();
    const res = {
      kind: 'draw',
      actorId,
      drawnCount: 1,
      counts: countsMap(),
      turnSeatId,
      turnExpiresAt,
      hasDrawn,
      pendingDraw,
      historyEntry: addHistory(seatNames.get(actorId), 'drew', null, '1')
    };
    emitHumanDelta(res);
    return res;
  }

  function pass(actorId) {
    if (over || turnSeatId !== actorId || (!hasDrawn && !fullFreedom)) return;
    hasDrawn = false;
    turnSeatId = nextSeat(actorId, 1);
    scheduleTurn();
    emitHumanDelta({
      kind: 'pass',
      actorId,
      turnSeatId,
      turnExpiresAt,
      hasDrawn: false,
      historyEntry: addHistory(seatNames.get(actorId), 'passed', null, '')
    });
  }

  function callUno(actorId) {
    if (over || winners.includes(actorId)) return;
    const hand = hands.get(actorId);
    if (!hand) return;
    if (hand.length > 2) {
      const pen = pullCards(LIMITS.PENALTY_CARDS);
      hand.push(...pen);
      unoCalledBy.delete(actorId);
      emitHumanDelta({
        kind: 'uno_penalty',
        actorId,
        drawnCount: pen.length,
        counts: countsMap(),
        historyEntry: addHistory(seatNames.get(actorId), 'penalty', null, '+2')
      });
      return;
    }
    unoCalledBy.add(actorId);
    eventBus.emit('game:uno', { playerId: actorId, playerName: seatNames.get(actorId) });
  }

  function penalizeOpponent(targetId) {
    if (over || !targetId || targetId === playerId || winners.includes(targetId)) return;
    const hand = hands.get(targetId);
    if (!hand) return;
    const pen = pullCards(LIMITS.PENALTY_CARDS);
    hand.push(...pen);
    unoCalledBy.delete(targetId);
    emitHumanDelta({
      kind: 'uno_penalty',
      actorId: targetId,
      drawnCount: pen.length,
      counts: countsMap(),
      historyEntry: addHistory(seatNames.get(targetId), 'penalty', null, `+${pen.length}`)
    });
  }

  const snapshot = {
    hand: hands.get(playerId) || [],
    opponents: seatOrder
      .filter((id) => id !== playerId)
      .map((id) => ({
        id,
        name: seatNames.get(id) || 'Bot',
        count: (hands.get(id) || []).length,
        rank: null,
        avatarConfig: seatAvatars.get(id)
      })),
    discardTop: firstCard,
    history: [...history],
    turnSeatId,
    turnExpiresAt: settings.turnTimeout > 0 ? Date.now() + settings.turnTimeout * 1000 : null,
    turnLimit: settings.turnTimeout,
    direction,
    activeColor,
    hasDrawn,
    pendingDraw,
    unoCalled: false,
    podium,
    over
  };

  scheduleTurn();
  onSnapshot(snapshot, seats);

  activeBotMatch = {
    playCards: (payload) => playCards(playerId, payload),
    draw: () => draw(playerId),
    pass: () => pass(playerId),
    callUno: () => callUno(playerId),
    penalizeTarget: (targetId) => penalizeOpponent(targetId || lastActorId),
    dispose: clearTimers
  };

  return activeBotMatch;
}
