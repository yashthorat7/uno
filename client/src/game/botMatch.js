import {
  CUTE_ANIMAL_NAMES,
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  MISTAKE_MODES,
  UNO_COLORS,
  canTwinMerge,
  clampInt,
  createRandomAvatarConfig,
  createSeat,
  createUnoMatchState,
  isLegalPlay,
  isStackPlayable
} from '@uno/shared';
import { eventBus } from '@/utils/eventBus.js';

function pickUniqueBotNames(count, excludeName) {
  const blocked = (excludeName || '').trim().toLowerCase();
  const pool = CUTE_ANIMAL_NAMES.filter((n) => n.toLowerCase() !== blocked);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Array.from({ length: count }, (_, i) => pool[i % pool.length]);
}

function pickBotWildColor(hand) {
  const tally = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of hand) {
    if (c.color !== 'wild') tally[c.color]++;
  }
  return UNO_COLORS.reduce((best, col) => (tally[col] > tally[best] ? col : best), 'red');
}

function pickBotPlay(hand, top, activeColor, fullFreedom) {
  const legal = hand.filter((c) => (fullFreedom ? true : isLegalPlay(c, top, activeColor)));
  if (legal.length === 0) return null;

  const colored = legal.filter((c) => c.color !== 'wild');
  if (colored.length > 0) {
    for (const card of colored) {
      const twin = hand.find((c) => canTwinMerge(card, c));
      if (twin) return { card, ids: [card.id, twin.id] };
    }
    return { card: colored[0], ids: [colored[0].id] };
  }

  const regularWild = legal.find((c) => c.value === 'wild');
  const chosen = regularWild || legal[0];
  return { card: chosen, ids: [chosen.id] };
}

let activeBotMatch = null;

export function getActiveBotMatch() {
  return activeBotMatch;
}

export function stopBotMatch() {
  activeBotMatch?.dispose();
  activeBotMatch = null;
}

export function createBotMatch({
  settings,
  playerId,
  playerName,
  playerAvatar,
  onSnapshot,
  onDelta,
  onUno,
  onRejected
}) {
  stopBotMatch();

  const count = clampInt(
    settings.roomSize || DEFAULT_ROOM_SETTINGS.roomSize,
    LIMITS.MIN_PLAYERS,
    LIMITS.MAX_PLAYERS,
    DEFAULT_ROOM_SETTINGS.roomSize
  );
  const fullFreedom = settings.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;

  const seats = [
    createSeat({
      id: playerId,
      name: playerName || 'Panda',
      avatarConfig: playerAvatar,
      isHost: true,
      ready: true
    })
  ];
  const botNames = pickUniqueBotNames(count - 1, playerName);
  for (let i = 0; i < count - 1; i++) {
    seats.push(
      createSeat({
        id: `bot_${i + 1}`,
        name: botNames[i],
        avatarConfig: createRandomAvatarConfig(),
        isHost: false,
        isBot: true,
        ready: true
      })
    );
  }

  let botTimer = null;
  let unoTimer = null;

  function emitHumanDelta(res) {
    const clean = { ...res };
    delete clean.affectedIds;
    onDelta({
      ...clean,
      hand: [...match.getHand(playerId)],
      unoCalled: match.isUnoCalled(playerId)
    });
    if (res.kind === 'play' && res.card?.color === 'wild') {
      eventBus.emit('game:wild', {
        playerId: res.actorId,
        playerName: res.actorName,
        color: res.activeColor
      });
    }
  }

  function scheduleUnoReaction(res) {
    clearTimeout(unoTimer);
    unoTimer = null;
    const vulnId = res?.unoVulnerableId;
    if (!vulnId || match.isOver()) return;
    if (vulnId === playerId) {
      unoTimer = setTimeout(() => {
        if (match.isOver() || match.getUnoVulnerableId() !== playerId) return;
        const catcher = seats.find((s) => s.id !== playerId && match.getHand(s.id).length > 0);
        if (catcher) dispatchCatchUno(catcher.id);
      }, 0);
      return;
    }
    unoTimer = setTimeout(() => {
      if (match.isOver() || match.getUnoVulnerableId() !== vulnId) return;
      dispatchCallUno(vulnId);
    }, 1700);
  }

  function scheduleNextBotTurn(extraDelayMs = 0) {
    clearTimeout(botTimer);
    botTimer = null;
    if (match.isOver()) return;
    const turnId = match.getTurnSeatId();
    if (turnId && turnId !== playerId) {
      const pendingExtra = match.getPendingDraw() > 0 ? 750 : 0;
      botTimer = setTimeout(
        () => runBotTurn(turnId),
        1000 + Math.random() * 2600 + extraDelayMs + pendingExtra
      );
    }
  }

  const match = createUnoMatchState(seats, settings, {
    onTurnTimeout: (timeoutRes) => {
      emitHumanDelta(timeoutRes);
      scheduleNextBotTurn();
    }
  });

  function dispatchPlay(actorId, payload) {
    const res = match.playCards(actorId, payload);
    if (res.status === 'rejected') {
      if (actorId === playerId) {
        onRejected({ hand: match.getHand(playerId), unoCalled: match.isUnoCalled(playerId) });
      }
      return;
    }
    emitHumanDelta(res);
    scheduleUnoReaction(res);
    scheduleNextBotTurn(res.unoVulnerableId ? 1400 : 0);
  }

  function dispatchDraw(actorId) {
    const res = match.draw(actorId);
    if (!res) return null;
    emitHumanDelta(res);
    scheduleNextBotTurn();
    return res;
  }

  function dispatchPass(actorId) {
    const res = match.pass(actorId);
    if (!res) return;
    emitHumanDelta(res);
    scheduleNextBotTurn();
  }

  function dispatchCallUno(actorId) {
    const res = match.callUno(actorId);
    if (!res) return;
    const banner = res.kind === 'uno' ? res : res.unoBanner;
    if (banner) {
      const payload = {
        playerId: banner.playerId,
        playerName: banner.playerName,
        unoVulnerableId: banner.unoVulnerableId ?? null
      };
      onUno?.(payload);
      eventBus.emit('game:uno', payload);
    }
    if (res.kind === 'uno') return;
    emitHumanDelta(res);
  }

  function dispatchCatchUno(catcherId) {
    const res = match.catchUno(catcherId);
    if (res) emitHumanDelta(res);
  }

  function runBotTurn(botId) {
    if (match.isOver() || match.getTurnSeatId() !== botId) return;
    const hand = match.getHand(botId);
    const top = match.getTopCard();
    const activeColor = match.getActiveColor();
    const pendingDraw = match.getPendingDraw();

    if (pendingDraw > 0) {
      const stackCard = hand.find((c) => isStackPlayable(c, top, pendingDraw, settings));
      if (stackCard && Math.random() < 0.78) {
        if (hand.length === 2 && Math.random() < 0.88) dispatchCallUno(botId);
        dispatchPlay(botId, {
          cardIds: [stackCard.id],
          wildColor: stackCard.color === 'wild' ? pickBotWildColor(hand) : null
        });
        return;
      }
      dispatchDraw(botId);
      return;
    }

    const choice = pickBotPlay(hand, top, activeColor, fullFreedom);
    if (choice) {
      if (hand.length - choice.ids.length === 1 && Math.random() < 0.88) {
        dispatchCallUno(botId);
      }
      dispatchPlay(botId, {
        cardIds: choice.ids,
        wildColor: choice.card.color === 'wild' ? pickBotWildColor(hand) : null
      });
      return;
    }

    const drawnRes = dispatchDraw(botId);
    if (!match.isOver() && match.getTurnSeatId() === botId && drawnRes) {
      clearTimeout(botTimer);
      botTimer = setTimeout(() => {
        botTimer = null;
        if (match.isOver() || match.getTurnSeatId() !== botId) return;
        const updated = match.getHand(botId);
        const postChoice = pickBotPlay(
          updated,
          match.getTopCard(),
          match.getActiveColor(),
          fullFreedom
        );
        if (postChoice) {
          if (updated.length - postChoice.ids.length === 1 && Math.random() < 0.88) {
            dispatchCallUno(botId);
          }
          dispatchPlay(botId, {
            cardIds: postChoice.ids,
            wildColor: postChoice.card.color === 'wild' ? pickBotWildColor(updated) : null
          });
        } else {
          dispatchPass(botId);
        }
      }, 1000 + Math.random() * 2500);
    }
  }

  onSnapshot(match.getSnapshotFor(playerId), seats);
  scheduleNextBotTurn();

  activeBotMatch = {
    playCards: (payload) => dispatchPlay(playerId, payload),
    draw: () => dispatchDraw(playerId),
    pass: () => dispatchPass(playerId),
    callUno: () => dispatchCallUno(playerId),
    catchUno: () => dispatchCatchUno(playerId),
    penalizeTarget: (targetId) => {
      const victim = targetId || match.getLastActorId();
      if (!victim || victim === playerId) return;
      const res = match.applyPenalty(victim);
      if (res) emitHumanDelta(res);
    },
    dispose: () => {
      clearTimeout(botTimer);
      clearTimeout(unoTimer);
      botTimer = null;
      unoTimer = null;
      match.dispose();
    }
  };

  return activeBotMatch;
}
