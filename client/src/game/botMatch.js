import {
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

const BOT_NAMES = ['Koala', 'Otter', 'Milo', 'Fox', 'Luna', 'Pip', 'Bram', 'Zoe', 'Kai'];

function makeBotAvatar(idx) {
  let seed = (idx + 1) * 0.137;
  const rng = () => {
    seed = (seed * 9.301 + 0.49297) % 1;
    return seed;
  };
  return createRandomAvatarConfig(rng);
}

function pickBotWildColor(hand) {
  const tally = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of hand) {
    if (c.color !== 'wild') tally[c.color]++;
  }
  return UNO_COLORS.reduce((best, col) => (tally[col] > tally[best] ? col : best), 'red');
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
  for (let i = 0; i < count - 1; i++) {
    seats.push(
      createSeat({
        id: `bot_${i + 1}`,
        name: BOT_NAMES[i % BOT_NAMES.length],
        avatarConfig: makeBotAvatar(i),
        isHost: false,
        isBot: true,
        ready: true
      })
    );
  }

  let botTimer = null;

  function emitHumanDelta(res) {
    const clean = { ...res };
    delete clean.affectedIds;
    onDelta({
      ...clean,
      hand: match.getHand(playerId),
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

  function scheduleNextBotTurn() {
    clearTimeout(botTimer);
    botTimer = null;
    if (match.isOver()) return;
    const turnId = match.getTurnSeatId();
    if (turnId && turnId !== playerId) {
      botTimer = setTimeout(() => runBotTurn(turnId), 780 + Math.random() * 420);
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
    scheduleNextBotTurn();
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
    if (res.kind === 'uno') {
      eventBus.emit('game:uno', { playerId: res.playerId, playerName: res.playerName });
      return;
    }
    emitHumanDelta(res);
  }

  function runBotTurn(botId) {
    if (match.isOver() || match.getTurnSeatId() !== botId) return;
    const hand = match.getHand(botId);
    const top = match.getTopCard();
    const activeColor = match.getActiveColor();
    const pendingDraw = match.getPendingDraw();

    if (pendingDraw > 0) {
      const stackCard = hand.find((c) => isStackPlayable(c, top, pendingDraw, settings));
      if (stackCard) {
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

    const playable = hand.find((c) => (fullFreedom ? true : isLegalPlay(c, top, activeColor)));
    if (playable) {
      const twin = hand.find((c) => canTwinMerge(playable, c));
      const ids = twin ? [playable.id, twin.id] : [playable.id];
      if (hand.length - ids.length === 1 && Math.random() < 0.88) {
        dispatchCallUno(botId);
      }
      dispatchPlay(botId, {
        cardIds: ids,
        wildColor: playable.color === 'wild' ? pickBotWildColor(hand) : null
      });
      return;
    }

    const drawnRes = dispatchDraw(botId);
    if (!match.isOver() && match.getTurnSeatId() === botId && drawnRes) {
      const updated = match.getHand(botId);
      const newest = updated[updated.length - 1];
      if (newest && (fullFreedom || isLegalPlay(newest, top, activeColor))) {
        botTimer = setTimeout(() => {
          if (match.isOver() || match.getTurnSeatId() !== botId) return;
          if (updated.length === 2) dispatchCallUno(botId);
          dispatchPlay(botId, {
            cardIds: [newest.id],
            wildColor: newest.color === 'wild' ? pickBotWildColor(updated) : null
          });
        }, 420);
      } else {
        dispatchPass(botId);
      }
    }
  }

  onSnapshot(match.getSnapshotFor(playerId), seats);
  scheduleNextBotTurn();

  activeBotMatch = {
    playCards: (payload) => dispatchPlay(playerId, payload),
    draw: () => dispatchDraw(playerId),
    pass: () => dispatchPass(playerId),
    callUno: () => dispatchCallUno(playerId),
    penalizeTarget: (targetId) => {
      const victim = targetId || match.getLastActorId();
      if (!victim || victim === playerId) return;
      const res = match.applyPenalty(victim);
      if (res) emitHumanDelta(res);
    },
    dispose: () => {
      clearTimeout(botTimer);
      botTimer = null;
      match.dispose();
    }
  };

  return activeBotMatch;
}
