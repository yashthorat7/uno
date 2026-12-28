import {
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  MISTAKE_MODES,
  clampInt,
  createBotTurnTracker,
  createRandomAvatarConfig,
  createSeat,
  createUnoMatchState,
  sanitizeRoomSettings
} from '@uno/shared';
import {
  createBotMemory,
  pickBotPlay,
  pickBotStackChoice,
  pickBotWildColor
} from '@/game/bots/botBrain.js';
import { createBotTraits, pickUniqueBotNames } from '@/game/bots/botProfiles.js';
import {
  createUuid,
  trackBotMatchEnd,
  trackBotMatchPing,
  trackBotMatchStart
} from '@/net/telemetry.js';
import { eventBus } from '@/utils/eventBus.js';

function maybeEmitBotEmote(botId, emoteId, chance = 0.35) {
  if (!botId || Math.random() >= chance) return;
  eventBus.emit('avatar:emote', { playerId: botId, id: emoteId });
}

const TALLY_MS = 4500;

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
  let humanRank = null;
  let humanFinishedAtMs = null;

  const botTraits = createBotTraits(seats);
  const memory = createBotMemory();
  const turnTracker = createBotTurnTracker();
  let currentDirection = 1;
  let botTimer = null;
  let unoTimer = null;
  let lateUnoTimer = null;
  let finishTimer = null;
  let tallyTimer = null;
  let disposed = false;
  let inFlight = false;
  let actionGen = 0;

  function isBotActive() {
    return !disposed && !match.isOver() && humanRank == null;
  }

  function clearBotTurnTimers() {
    actionGen++;
    clearTimeout(botTimer);
    clearTimeout(unoTimer);
    clearTimeout(lateUnoTimer);
    clearInterval(tallyTimer);
    botTimer = null;
    unoTimer = null;
    lateUnoTimer = null;
    tallyTimer = null;
  }

  function finalizeBotTelemetry({ finished = false, beacon = false } = {}) {
    if (matchEndedLogged) return;
    matchEndedLogged = true;
    const isOver = finished || match.isOver();
    const humanDone = isOver || humanRank != null;
    const endAt = humanFinishedAtMs ?? Date.now();
    const durationSec = Math.max(0, Math.round((endAt - startedAtMs) / 1000));
    const podium = isOver ? match.getSnapshotFor(playerId).podium : null;
    const humanEntry = podium?.find((p) => p.id === playerId) || null;
    const resolvedRank = humanEntry?.rank ?? humanRank ?? null;
    const humanWon = Boolean(humanDone && resolvedRank === 1);
    const endReason = isOver ? 'podium' : humanDone ? 'player_finished' : 'left';

    trackBotMatchEnd({
      matchId,
      name: playerName || 'Panda',
      nameVersion: playerNameVersion,
      durationSec,
      finished: humanDone,
      humanWon,
      rank: resolvedRank,
      endReason,
      roomSize: count,
      settings: matchSettings,
      beacon
    });
  }

  function emitHumanDelta(res) {
    if (res.direction !== undefined) currentDirection = res.direction;
    if (res.actorId === playerId && res.winnerRank != null && humanRank == null) {
      humanRank = res.winnerRank;
      humanFinishedAtMs = Date.now();
    }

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
      clearBotTurnTimers();
      finalizeBotTelemetry({ finished: true });
    } else if (humanRank != null && !finishTimer) {
      clearBotTurnTimers();
      finishTimer = setTimeout(() => {
        finishTimer = null;
        if (disposed || match.isOver()) return;
        const resolved = match.resolveRemainingPodium();
        emitHumanDelta(resolved);
      }, 850);
    }
  }

  function scheduleUnoReaction(res) {
    clearTimeout(unoTimer);
    clearTimeout(lateUnoTimer);
    unoTimer = null;
    lateUnoTimer = null;
    if (matchSettings.unoRule === false) return;
    const vulnId = res?.unoVulnerableId;
    if (!vulnId || match.isOver() || humanRank != null) return;

    if (vulnId !== playerId) {
      const vulnTrait = botTraits.get(vulnId);
      if (Math.random() < (vulnTrait?.lateUnoChance ?? 0.32)) {
        const lateMs = 650 + Math.random() * 650;
        lateUnoTimer = setTimeout(() => {
          lateUnoTimer = null;
          if (match.isOver() || match.getUnoVulnerableId() !== vulnId) return;
          dispatchCallUno(vulnId);
        }, lateMs);
      }
    }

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

  function scheduleNextBotTurn(extraDelayMs = 0, isPostDraw = false) {
    clearTimeout(botTimer);
    botTimer = null;
    const gen = ++actionGen;
    if (!isBotActive()) return;
    const turnId = match.getTurnSeatId();
    if (turnId && turnId !== playerId) {
      const trait = botTraits.get(turnId);
      const delayMs = isPostDraw
        ? 900 + Math.random() * 1400 + extraDelayMs
        : (trait?.paceMs ?? 1400) +
          Math.random() * 1400 +
          extraDelayMs +
          (match.getPendingDraw() > 0 ? 750 : 0);
      botTimer = setTimeout(() => runBotTurn(turnId, gen), delayMs);
    }
  }

  const match = createUnoMatchState(seats, matchSettings, {
    onTurnTimeout: (timeoutRes) => {
      emitHumanDelta(timeoutRes);
      scheduleNextBotTurn();
    }
  });

  function dispatchPlay(actorId, payload, turnState = null) {
    const res = match.playCards(actorId, payload);
    if (res.status === 'rejected') {
      if (actorId === playerId) {
        onRejected({ hand: match.getHand(playerId), unoCalled: match.isUnoCalled(playerId) });
      } else if (turnState) {
        turnState.rejectCount += 1;
      } else {
        scheduleNextBotTurn(350);
      }
      return res.status;
    }

    if (res.status === 'ok' && res.card?.color && res.card.color !== 'wild') {
      memory.notePlay(actorId, res.card.color);
    } else if (res.status === 'bounce' && actorId !== playerId) {
      if (turnState) turnState.mistakeUsed = true;
      maybeEmitBotEmote(actorId, 'stare', 0.6);
    }

    emitHumanDelta(res);

    if (res.unoVulnerableId && res.unoVulnerableId !== playerId) {
      maybeEmitBotEmote(res.unoVulnerableId, 'shock', 0.35);
    } else if (res.card?.value === 'wild4' && actorId !== playerId) {
      maybeEmitBotEmote(actorId, 'devil', 0.3);
    }
    if (res.victimId && res.victimId !== playerId) {
      maybeEmitBotEmote(res.victimId, Math.random() < 0.5 ? 'shock' : 'stare', 0.4);
    }

    scheduleUnoReaction(res);
    scheduleNextBotTurn(res.unoVulnerableId ? 1500 : 0, Boolean(res.hasDrawn));
    return res.status;
  }

  function dispatchDraw(actorId, turnState = null) {
    const curActiveColor = match.getActiveColor();
    const hadPending = match.getPendingDraw() > 0;
    const res = match.draw(actorId);
    if (!res) return null;
    if (turnState) turnState.didDraw = true;
    if (!hadPending) memory.noteDrawOrPass(actorId, curActiveColor);
    emitHumanDelta(res);
    if (actorId !== playerId && res.drawnCount >= 2) {
      maybeEmitBotEmote(actorId, 'shock', 0.35);
    }
    scheduleNextBotTurn(0, Boolean(res.hasDrawn));
    return res;
  }

  function dispatchPass(actorId) {
    const curActiveColor = match.getActiveColor();
    const res = match.pass(actorId);
    if (!res) return null;
    memory.noteDrawOrPass(actorId, curActiveColor);
    emitHumanDelta(res);
    scheduleNextBotTurn();
    return res;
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
      maybeEmitBotEmote(res.actorId, 'cry', 0.5);
    }
  }

  function getBotPlayContext(botId) {
    const active = match.getActivePlayerIds();
    const idx = active.indexOf(botId);
    const nextId =
      idx >= 0 && active.length > 1
        ? active[(idx + currentDirection + active.length) % active.length]
        : null;
    const prevId =
      idx >= 0 && active.length > 1
        ? active[(idx - currentDirection + active.length) % active.length]
        : null;
    const nextNextId =
      idx >= 0 && active.length > 2
        ? active[(idx + currentDirection * 2 + active.length) % active.length]
        : null;

    return {
      nextId,
      nextCount: nextId ? match.getHand(nextId).length : 7,
      prevCount: prevId ? match.getHand(prevId).length : 7,
      nextNextCount: nextNextId ? match.getHand(nextNextId).length : 7,
      activeCount: active.length,
      settings: matchSettings,
      trait: botTraits.get(botId),
      nextWeak: nextId ? memory.getWeak(nextId) : null,
      nextStrong: nextId ? memory.getStrong(nextId) : null
    };
  }

  function maybeCallBotUno(botId, remainingCount) {
    if (matchSettings.unoRule === false || remainingCount !== 1) return;
    const chance = botTraits.get(botId)?.unoRemember ?? 0.74;
    if (Math.random() < chance) dispatchCallUno(botId);
  }

  function executeBotChoice(botId, hand, choice, context, turnState) {
    const remaining = hand.filter((c) => !choice.ids.includes(c.id));
    if (!choice.isMistake) maybeCallBotUno(botId, remaining.length);
    return dispatchPlay(
      botId,
      {
        cardIds: choice.ids,
        wildColor:
          choice.card.color === 'wild'
            ? pickBotWildColor(remaining, {
                nextWeak: context?.nextWeak,
                nextStrong: context?.nextStrong
              })
            : null
      },
      turnState
    );
  }

  function runBotTurn(botId, gen) {
    if (gen !== undefined && gen !== actionGen) return;
    botTimer = null;
    if (!isBotActive() || inFlight || match.getTurnSeatId() !== botId) return;
    inFlight = true;
    try {
      const turnState = turnTracker.sync(botId, match.getTurnSeq?.() ?? 0);
      const hand = match.getHand(botId);
      const top = match.getTopCard();
      const activeColor = match.getActiveColor();
      const pendingDraw = match.getPendingDraw();
      const hasDrawnNow = Boolean(match.hasDrawn?.());
      const context = getBotPlayContext(botId);

      if (pendingDraw > 0) {
        const stackChoice = pickBotStackChoice(hand, top, pendingDraw, matchSettings, context);
        if (stackChoice) {
          const status = executeBotChoice(botId, hand, stackChoice, context, turnState);
          if (status === 'rejected') {
            if (turnState.rejectCount >= 2) dispatchDraw(botId, turnState);
            else scheduleNextBotTurn(350);
          }
          return;
        }
        const drawnRes = dispatchDraw(botId, turnState);
        if (!drawnRes) {
          turnState.rejectCount += 1;
          scheduleNextBotTurn(350);
        }
        return;
      }

      if (hasDrawnNow || turnState.didDraw) {
        const postChoice = pickBotPlay(hand, top, activeColor, {
          ...context,
          allowMistake: false
        });
        if (postChoice) {
          const status = executeBotChoice(botId, hand, postChoice, context, turnState);
          if (status === 'rejected') {
            if (turnState.rejectCount >= 2) dispatchPass(botId);
            else scheduleNextBotTurn(350);
          }
          return;
        }
        const passRes = dispatchPass(botId);
        if (!passRes) {
          turnState.rejectCount += 1;
          scheduleNextBotTurn(350);
        }
        return;
      }

      const choice = pickBotPlay(hand, top, activeColor, {
        ...context,
        allowMistake: !turnState.mistakeUsed
      });
      if (choice) {
        const status = executeBotChoice(botId, hand, choice, context, turnState);
        if (status === 'rejected') {
          if (turnState.rejectCount >= 2) {
            const drawnRes = dispatchDraw(botId, turnState);
            if (!drawnRes) dispatchPass(botId);
          } else {
            scheduleNextBotTurn(350);
          }
        }
        return;
      }

      // rare human-like slip: bot blurts UNO at 2 cards even when forced to draw
      if (
        matchSettings.unoRule !== false &&
        matchSettings.mistakeMode === MISTAKE_MODES.FREE_FORM &&
        hand.length === 2 &&
        !turnState.mistakeUsed &&
        Math.random() < (context.trait?.falseUnoChance ?? 0.02)
      ) {
        dispatchCallUno(botId);
      }

      const drawnRes = dispatchDraw(botId, turnState);
      if (!drawnRes) dispatchPass(botId);
    } catch {
      if (isBotActive() && match.getTurnSeatId() === botId) {
        scheduleNextBotTurn(350);
      }
    } finally {
      inFlight = false;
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
  tallyTimer = setInterval(() => {
    // safety net if a turn transition drops a bot timer
    if (!isBotActive() || inFlight || botTimer !== null) return;
    const turnId = match.getTurnSeatId();
    if (!turnId || turnId === playerId) return;
    scheduleNextBotTurn(0);
  }, TALLY_MS);
  tallyTimer.unref?.();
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
      if (disposed) return;
      disposed = true;
      clearInterval(pingTimer);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('beforeunload', onPageHide);
      }
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      finalizeBotTelemetry({ finished: match.isOver() });
      clearBotTurnTimers();
      clearTimeout(finishTimer);
      finishTimer = null;
      match.dispose();
    }
  };

  return activeBotMatch;
}
