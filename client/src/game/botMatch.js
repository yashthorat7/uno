import {
  CUTE_ANIMAL_NAMES,
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  UNO_COLORS,
  canTwinMerge,
  clampInt,
  createRandomAvatarConfig,
  createSeat,
  createUnoMatchState,
  isLegalPlay,
  isStackPlayable,
  sanitizeRoomSettings
} from '@uno/shared';
import {
  createUuid,
  trackBotMatchEnd,
  trackBotMatchPing,
  trackBotMatchStart
} from '@/net/telemetry.js';
import { eventBus } from '@/utils/eventBus.js';

const THINK_BIASES = ['aggressive', 'saver', 'balanced'];

function pickUniqueBotNames(count, excludeName) {
  const blocked = (excludeName || '').trim().toLowerCase();
  const pool = CUTE_ANIMAL_NAMES.filter((n) => n.toLowerCase() !== blocked);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Array.from({ length: count }, (_, i) => pool[i % pool.length]);
}

function createBotTraits(seats) {
  const traits = new Map();
  for (const s of seats) {
    if (!s.isBot) continue;
    traits.set(s.id, {
      unoRemember: 0.62 + Math.random() * 0.24,
      catchChance: 0.5 + Math.random() * 0.32,
      catchDelayMs: 950 + Math.random() * 1450,
      paceMs: 950 + Math.random() * 1150,
      thinkBias: THINK_BIASES[Math.floor(Math.random() * THINK_BIASES.length)]
    });
  }
  return traits;
}

function maybeEmitBotEmote(botId, emoteId, chance = 0.35) {
  if (!botId || Math.random() >= chance) return;
  eventBus.emit('avatar:emote', { playerId: botId, id: emoteId });
}

function pickBotWildColor(hand) {
  const tally = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of hand) {
    if (c.color !== 'wild') tally[c.color]++;
  }
  let bestCount = -1;
  let tied = [];
  for (const col of UNO_COLORS) {
    if (tally[col] > bestCount) {
      bestCount = tally[col];
      tied = [col];
    } else if (tally[col] === bestCount) {
      tied.push(col);
    }
  }
  return tied[Math.floor(Math.random() * tied.length)] || 'red';
}

function pickBotStackCard(hand, top, pendingDraw, settings) {
  const stackable = hand.filter((c) => isStackPlayable(c, top, pendingDraw, settings));
  if (stackable.length === 0) return null;
  const plusTwo = stackable.find((c) => c.value === '+2');
  return plusTwo || stackable[0];
}

function cardNumericWeight(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 10;
}

function scorePlayCandidate(candidate, hand, { nextCount, activeCount, trait }) {
  const playedSet = new Set(candidate.ids);
  const remaining = hand.filter((c) => !playedSet.has(c.id));
  const card = candidate.card;

  if (remaining.length === 0) return 1000;

  let score = 0;
  if (candidate.ids.length === 2) score += 22;

  if (remaining.length === 1) {
    const last = remaining[0];
    if (last.color === 'wild') score += 35;
    else if (card.color !== 'wild' && last.color === card.color) score += 16;
  }

  const colorCounts = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of remaining) {
    if (c.color !== 'wild') colorCounts[c.color]++;
  }
  if (card.color !== 'wild') {
    score += colorCounts[card.color] * 3;
  }

  const isAttack = card.value === '+2' || card.value === 'wild4' || card.value === 'skip';
  const isEffectiveReverse = card.value === 'reverse' && activeCount === 2;
  if (nextCount <= 2) {
    if (card.value === 'wild4' || card.value === '+2') score += 38;
    else if (card.value === 'skip' || isEffectiveReverse) score += 30;
    else if (card.value === 'reverse' && activeCount > 2) score += 18;
  } else if (trait?.thinkBias === 'aggressive' && isAttack) {
    score += 10;
  } else if (trait?.thinkBias === 'saver') {
    if (card.color === 'wild') score -= 18;
    else if (isAttack) score -= 8;
  }

  if (card.value === 'wild4') score -= 10;
  else if (card.value === 'wild') score -= 6;
  else score += cardNumericWeight(card.value) * 0.6;

  return score + Math.random() * 2;
}

function pickBotPlay(hand, top, activeColor, context) {
  const legal = hand.filter((c) => isLegalPlay(c, top, activeColor));
  if (legal.length === 0) return null;

  const candidates = [];
  const seenTwins = new Set();

  for (const card of legal) {
    if (card.color !== 'wild') {
      const twin = hand.find((c) => canTwinMerge(card, c));
      if (twin) {
        const key = `${card.color}_${card.value}`;
        if (!seenTwins.has(key)) {
          seenTwins.add(key);
          candidates.push({ card, ids: [card.id, twin.id] });
        }
      }
    }
    candidates.push({ card, ids: [card.id] });
  }

  let best = candidates[0];
  let bestScore = -Infinity;
  for (const cand of candidates) {
    const s = scorePlayCandidate(cand, hand, context);
    if (s > bestScore) {
      bestScore = s;
      best = cand;
    }
  }
  return best;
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
  playerNameVersion = 1,
  playerAvatar,
  onSnapshot,
  onDelta,
  onUno,
  onRejected
}) {
  stopBotMatch();

  const matchSettings = sanitizeRoomSettings(settings, DEFAULT_ROOM_SETTINGS);
  const count = clampInt(
    matchSettings.roomSize || DEFAULT_ROOM_SETTINGS.roomSize,
    LIMITS.MIN_PLAYERS,
    LIMITS.MAX_PLAYERS,
    DEFAULT_ROOM_SETTINGS.roomSize
  );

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

  const matchId = createUuid();
  const startedAtMs = Date.now();
  let matchEndedLogged = false;

  const botTraits = createBotTraits(seats);
  let currentDirection = 1;
  let botTimer = null;
  let unoTimer = null;

  function finalizeBotTelemetry({ finished, beacon = false }) {
    if (matchEndedLogged) return;
    matchEndedLogged = true;
    const durationSec = Math.max(0, Math.round((Date.now() - startedAtMs) / 1000));
    const podium = finished ? match.getSnapshotFor(playerId).podium : null;
    const humanEntry = podium?.find((p) => p.id === playerId) || null;
    const humanWon = Boolean(finished && podium?.[0]?.id === playerId);
    const rank = humanEntry?.rank ?? null;
    trackBotMatchEnd({
      matchId,
      name: playerName || 'Panda',
      nameVersion: playerNameVersion,
      durationSec,
      finished,
      humanWon,
      rank,
      endReason: finished ? 'podium' : 'left',
      roomSize: count,
      settings: matchSettings,
      beacon
    });
  }

  function emitHumanDelta(res) {
    if (res.direction !== undefined) currentDirection = res.direction;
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
    if (res.over) {
      finalizeBotTelemetry({ finished: true });
    }
  }

  function scheduleUnoReaction(res) {
    clearTimeout(unoTimer);
    unoTimer = null;
    const vulnId = res?.unoVulnerableId;
    if (!vulnId || match.isOver()) return;

    const candidates = seats.filter(
      (s) => s.isBot && s.id !== vulnId && match.getHand(s.id).length > 0
    );
    if (candidates.length === 0) return;

    // shuffle so a different bot notices each time instead of always bot_1
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const catcher = candidates.find((s) => {
      const trait = botTraits.get(s.id);
      return Math.random() < (trait?.catchChance ?? 0.65);
    });
    if (!catcher) return;

    const delay = (botTraits.get(catcher.id)?.catchDelayMs ?? 1400) + Math.random() * 550;
    unoTimer = setTimeout(() => {
      unoTimer = null;
      if (match.isOver() || match.getUnoVulnerableId() !== vulnId) return;
      dispatchCatchUno(catcher.id);
    }, delay);
  }

  function scheduleNextBotTurn(extraDelayMs = 0) {
    clearTimeout(botTimer);
    botTimer = null;
    if (match.isOver()) return;
    const turnId = match.getTurnSeatId();
    if (turnId && turnId !== playerId) {
      const trait = botTraits.get(turnId);
      const basePace = trait?.paceMs ?? 1400;
      const pendingExtra = match.getPendingDraw() > 0 ? 750 : 0;
      botTimer = setTimeout(
        () => runBotTurn(turnId),
        basePace + Math.random() * 1400 + extraDelayMs + pendingExtra
      );
    }
  }

  const match = createUnoMatchState(seats, matchSettings, {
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

    if (res.unoVulnerableId && res.unoVulnerableId !== playerId) {
      maybeEmitBotEmote(res.unoVulnerableId, 'sweat', 0.35);
    } else if (res.card?.value === 'wild4' && actorId !== playerId) {
      maybeEmitBotEmote(actorId, 'laugh', 0.3);
    }
    if (res.victimId && res.victimId !== playerId) {
      maybeEmitBotEmote(res.victimId, Math.random() < 0.5 ? 'angry' : 'sweat', 0.4);
    }

    scheduleUnoReaction(res);
    scheduleNextBotTurn(res.unoVulnerableId ? 1500 : 0);
  }

  function dispatchDraw(actorId) {
    const res = match.draw(actorId);
    if (!res) return null;
    emitHumanDelta(res);
    if (actorId !== playerId && res.drawnCount >= 2) {
      maybeEmitBotEmote(actorId, 'sweat', 0.35);
    }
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
        unoVulnerableId: banner.unoVulnerableId ?? null,
        postTurnUnoId: banner.postTurnUnoId ?? null
      };
      onUno?.(payload);
      eventBus.emit('game:uno', payload);
    }
    if (res.kind === 'uno') return;
    emitHumanDelta(res);
  }

  function dispatchCatchUno(catcherId) {
    const res = match.catchUno(catcherId);
    if (!res) return;
    emitHumanDelta(res);
    if (catcherId !== playerId) {
      maybeEmitBotEmote(catcherId, 'laugh', 0.45);
    }
    if (res.actorId && res.actorId !== playerId) {
      maybeEmitBotEmote(res.actorId, 'sweat', 0.5);
    }
  }

  function getBotPlayContext(botId) {
    const active = match.getActivePlayerIds();
    const idx = active.indexOf(botId);
    const nextId =
      idx >= 0 && active.length > 1
        ? active[(idx + currentDirection + active.length) % active.length]
        : null;
    return {
      nextCount: nextId ? match.getHand(nextId).length : 7,
      activeCount: active.length,
      trait: botTraits.get(botId)
    };
  }

  function maybeCallBotUno(botId, remainingCount) {
    if (remainingCount !== 1) return;
    const chance = botTraits.get(botId)?.unoRemember ?? 0.74;
    if (Math.random() < chance) dispatchCallUno(botId);
  }

  function executeBotChoice(botId, hand, choice) {
    const remaining = hand.filter((c) => !choice.ids.includes(c.id));
    maybeCallBotUno(botId, remaining.length);
    dispatchPlay(botId, {
      cardIds: choice.ids,
      wildColor: choice.card.color === 'wild' ? pickBotWildColor(remaining) : null
    });
  }

  function runBotTurn(botId) {
    if (match.isOver() || match.getTurnSeatId() !== botId) return;
    const hand = match.getHand(botId);
    const top = match.getTopCard();
    const activeColor = match.getActiveColor();
    const pendingDraw = match.getPendingDraw();

    if (pendingDraw > 0) {
      const stackCard = pickBotStackCard(hand, top, pendingDraw, matchSettings);
      if (stackCard) {
        executeBotChoice(botId, hand, { card: stackCard, ids: [stackCard.id] });
        return;
      }
      dispatchDraw(botId);
      return;
    }

    const context = getBotPlayContext(botId);
    const choice = pickBotPlay(hand, top, activeColor, context);
    if (choice) {
      executeBotChoice(botId, hand, choice);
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
          getBotPlayContext(botId)
        );
        if (postChoice) {
          executeBotChoice(botId, updated, postChoice);
        } else {
          dispatchPass(botId);
        }
      }, 900 + Math.random() * 1400);
    }
  }

  const initialSnap = match.getSnapshotFor(playerId);
  currentDirection = initialSnap.direction || 1;
  onSnapshot(initialSnap, seats);
  trackBotMatchStart({
    matchId,
    name: playerName || 'Panda',
    nameVersion: playerNameVersion,
    roomSize: count,
    settings: matchSettings
  });
  const onPageHide = () => finalizeBotTelemetry({ finished: match.isOver(), beacon: true });
  const onVisibilityChange = () => {
    if (
      !matchEndedLogged &&
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      trackBotMatchPing({ matchId, beacon: true });
    }
  };
  const pingTimer = setInterval(() => {
    if (matchEndedLogged) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    trackBotMatchPing({ matchId });
  }, 45_000);
  pingTimer.unref?.();

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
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
      const res = match.applyPenalty(victim, 'penalty', {
        historyExtra: { reason: 'table_vote' }
      });
      if (res) emitHumanDelta(res);
    },
    dispose: () => {
      clearInterval(pingTimer);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('beforeunload', onPageHide);
      }
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      finalizeBotTelemetry({ finished: match.isOver() });
      clearTimeout(botTimer);
      clearTimeout(unoTimer);
      botTimer = null;
      unoTimer = null;
      match.dispose();
    }
  };

  return activeBotMatch;
}
