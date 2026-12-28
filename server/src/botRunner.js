import {
  MISTAKE_MODES,
  createBotMemory,
  createBotTraits,
  createBotTurnTracker,
  pickBotPlay,
  pickBotStackChoice,
  pickBotWildColor
} from '@uno/shared';

const TALLY_MS = 4500;

function scheduleTimer(fn, ms) {
  const timer = setTimeout(fn, ms);
  timer.unref?.();
  return timer;
}

export function attachBotRunner(room, { emitDelta, emitUno } = {}) {
  const match = room?.match;
  const getBotSeats = () => (room?.seats || []).filter((s) => s.isBot);
  const isBotSeat = (seatId) =>
    Boolean(seatId && (room?.seats || []).some((s) => s.id === seatId && s.isBot));
  if (!match || getBotSeats().length === 0) return null;

  const settings = room.settings || {};
  const traits = createBotTraits(room.seats);
  const memory = createBotMemory();
  const turnTracker = createBotTurnTracker();

  function getTrait(botId) {
    let trait = traits.get(botId);
    if (!trait) {
      const seat = (room?.seats || []).find((s) => s.id === botId);
      const created = createBotTraits(seat ? [seat] : [{ id: botId, isBot: true }]);
      trait = created.get(botId);
      if (trait) traits.set(botId, trait);
    }
    return trait;
  }

  let currentDirection = match.getDirection?.() || 1;
  let botTimer = null;
  let unoTimer = null;
  let lateUnoTimer = null;
  let tallyTimer = null;
  let inFlight = false;
  let actionGen = 0;
  let disposed = false;

  function clearAllTimers() {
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

  function ensureTallyTimer() {
    if (tallyTimer || !isActive()) return;
    tallyTimer = setInterval(() => {
      // safety net if an event path drops a turn transition
      if (!isActive() || inFlight || botTimer !== null) return;
      const turnId = match.getTurnSeatId();
      if (!turnId || !isBotSeat(turnId)) return;
      scheduleNextTurn(0);
    }, TALLY_MS);
    tallyTimer.unref?.();
  }

  function isActive() {
    return !disposed && room.match === match && !match.isOver();
  }

  function getPlayContext(botId) {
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
      settings,
      trait: getTrait(botId),
      nextWeak: nextId ? memory.getWeak(nextId) : null,
      nextStrong: nextId ? memory.getStrong(nextId) : null
    };
  }

  function dispatchCallUno(actorId) {
    if (!isActive()) return;
    const res = match.callUno(actorId);
    if (!res) return;
    const banner = res.kind === 'uno' ? res : res.unoBanner;
    if (banner) {
      emitUno?.(room, {
        playerId: banner.playerId,
        playerName: banner.playerName,
        unoVulnerableId: banner.unoVulnerableId ?? null,
        postTurnUnoId: banner.postTurnUnoId ?? null
      });
    }
    if (res.kind === 'uno') return;
    emitDelta?.(room, res);
  }

  function dispatchCatchUno(catcherId) {
    if (!isActive()) return;
    const res = match.catchUno(catcherId);
    if (res) emitDelta?.(room, res);
  }

  function maybeCallUno(botId, remainingCount) {
    if (settings.unoRule === false || remainingCount !== 1) return;
    const chance = getTrait(botId)?.unoRemember ?? 0.74;
    if (Math.random() < chance) dispatchCallUno(botId);
  }

  function scheduleUnoReaction(res) {
    clearTimeout(unoTimer);
    clearTimeout(lateUnoTimer);
    unoTimer = null;
    lateUnoTimer = null;
    if (settings.unoRule === false || !isActive()) return;
    const vulnId = res?.unoVulnerableId;
    if (!vulnId) return;

    if (isBotSeat(vulnId)) {
      const vulnTrait = getTrait(vulnId);
      if (Math.random() < (vulnTrait?.lateUnoChance ?? 0.32)) {
        const lateMs = 650 + Math.random() * 650;
        lateUnoTimer = scheduleTimer(() => {
          lateUnoTimer = null;
          if (!isActive() || match.getUnoVulnerableId() !== vulnId) return;
          dispatchCallUno(vulnId);
        }, lateMs);
      }
    }

    const candidates = getBotSeats().filter(
      (s) => s.id !== vulnId && match.getHand(s.id).length > 0
    );
    if (candidates.length === 0) return;

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const catcher = candidates.find(
      (s) => Math.random() < (getTrait(s.id)?.catchChance ?? 0.65)
    );
    if (!catcher) return;

    const delay = (getTrait(catcher.id)?.catchDelayMs ?? 1400) + Math.random() * 550;
    unoTimer = scheduleTimer(() => {
      unoTimer = null;
      if (!isActive() || match.getUnoVulnerableId() !== vulnId) return;
      dispatchCatchUno(catcher.id);
    }, delay);
  }

  function scheduleNextTurn(extraDelayMs = 0, isPostDraw = false) {
    clearTimeout(botTimer);
    botTimer = null;
    const gen = ++actionGen;
    if (!isActive()) return;
    const turnId = match.getTurnSeatId();
    if (!turnId || !isBotSeat(turnId)) return;
    const trait = getTrait(turnId);
    const delayMs = isPostDraw
      ? 900 + Math.random() * 1400 + extraDelayMs
      : (trait?.paceMs ?? 1400) +
        Math.random() * 1400 +
        extraDelayMs +
        (match.getPendingDraw() > 0 ? 750 : 0);
    botTimer = scheduleTimer(() => runBotTurn(turnId, gen), delayMs);
  }

  function executeBotChoice(botId, hand, choice, context, turnState) {
    const remaining = hand.filter((c) => !choice.ids.includes(c.id));
    if (!choice.isMistake) maybeCallUno(botId, remaining.length);
    const res = match.playCards(botId, {
      cardIds: choice.ids,
      wildColor:
        choice.card.color === 'wild'
          ? pickBotWildColor(remaining, {
              nextWeak: context?.nextWeak,
              nextStrong: context?.nextStrong
            })
          : null
    });
    if (res.status === 'rejected') {
      if (turnState) turnState.rejectCount += 1;
      return 'rejected';
    }
    if (res.status === 'bounce' && turnState) {
      turnState.mistakeUsed = true;
    }
    emitDelta?.(room, res);
    return res.status;
  }

  function doDrawFallback(botId, turnState) {
    const curActiveColor = match.getActiveColor();
    const hadPending = match.getPendingDraw() > 0;
    const drawnRes = match.draw(botId);
    if (!drawnRes) return null;
    if (turnState) turnState.didDraw = true;
    if (!hadPending) memory.noteDrawOrPass(botId, curActiveColor);
    emitDelta?.(room, drawnRes);
    return drawnRes;
  }

  function doPassFallback(botId) {
    const curActiveColor = match.getActiveColor();
    const passRes = match.pass(botId);
    if (!passRes) return null;
    memory.noteDrawOrPass(botId, curActiveColor);
    emitDelta?.(room, passRes);
    return passRes;
  }

  function runBotTurn(botId, gen) {
    if (gen !== undefined && gen !== actionGen) return;
    botTimer = null;
    if (!isActive() || inFlight || match.getTurnSeatId() !== botId) return;
    inFlight = true;
    try {
      const turnState = turnTracker.sync(botId, match.getTurnSeq?.() ?? 0);
      const hand = match.getHand(botId);
      const top = match.getTopCard();
      const activeColor = match.getActiveColor();
      const pendingDraw = match.getPendingDraw();
      const hasDrawnNow = Boolean(match.hasDrawn?.());
      const context = getPlayContext(botId);

      if (pendingDraw > 0) {
        const stackChoice = pickBotStackChoice(hand, top, pendingDraw, settings, context);
        if (stackChoice) {
          const status = executeBotChoice(botId, hand, stackChoice, context, turnState);
          if (status === 'rejected') {
            if (turnState.rejectCount >= 2) {
              const drawnRes = doDrawFallback(botId, turnState);
              if (drawnRes && isActive() && match.getTurnSeatId() === botId && botTimer === null) {
                scheduleNextTurn(0, true);
              }
            } else {
              scheduleNextTurn(350);
            }
          } else if (isActive() && match.getTurnSeatId() === botId && botTimer === null) {
            scheduleNextTurn(0, true);
          }
          return;
        }
        const drawnRes = doDrawFallback(botId, turnState);
        if (!drawnRes) turnState.rejectCount += 1;
        if (isActive() && match.getTurnSeatId() === botId && botTimer === null) {
          scheduleNextTurn(0, true);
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
            if (turnState.rejectCount >= 2) doPassFallback(botId);
            else scheduleNextTurn(350);
          } else if (isActive() && match.getTurnSeatId() === botId && botTimer === null) {
            scheduleNextTurn(0, true);
          }
          return;
        }
        const passRes = doPassFallback(botId);
        if (!passRes) {
          turnState.rejectCount += 1;
          if (isActive() && match.getTurnSeatId() === botId && botTimer === null) {
            scheduleNextTurn(350);
          }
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
            const drawnRes = doDrawFallback(botId, turnState);
            if (!drawnRes) doPassFallback(botId);
            else if (isActive() && match.getTurnSeatId() === botId && botTimer === null) {
              scheduleNextTurn(0, true);
            }
          } else {
            scheduleNextTurn(350);
          }
        } else if (isActive() && match.getTurnSeatId() === botId && botTimer === null) {
          scheduleNextTurn(0);
        }
        return;
      }

      if (
        settings.unoRule !== false &&
        settings.mistakeMode === MISTAKE_MODES.FREE_FORM &&
        hand.length === 2 &&
        !turnState.mistakeUsed &&
        Math.random() < (context.trait?.falseUnoChance ?? 0.02)
      ) {
        dispatchCallUno(botId);
      }

      const drawnRes = doDrawFallback(botId, turnState);
      if (!drawnRes) {
        doPassFallback(botId);
        return;
      }
      if (isActive() && match.getTurnSeatId() === botId && botTimer === null) {
        scheduleNextTurn(0, true);
      }
    } catch {
      if (isActive() && match.getTurnSeatId() === botId && botTimer === null) {
        scheduleNextTurn(350);
      }
    } finally {
      inFlight = false;
    }
  }

  function onAction(res) {
    if (!res) return;
    if (res.direction !== undefined) currentDirection = res.direction;
    if (res.over) {
      dispose();
      return;
    }
    if (res.kind === 'play' && res.status === 'ok' && res.card?.color && res.card.color !== 'wild') {
      memory.notePlay(res.actorId, res.card.color);
    } else if (res.kind === 'pass') {
      memory.noteDrawOrPass(res.actorId, match.getActiveColor());
    }
    if (res.kind === 'play') {
      scheduleUnoReaction(res);
      scheduleNextTurn(res.unoVulnerableId ? 1500 : 0, Boolean(res.hasDrawn));
    } else if (
      res.kind === 'bounce' ||
      res.kind === 'uno_penalty' ||
      res.kind === 'draw' ||
      res.kind === 'pass' ||
      res.kind === 'timeout' ||
      res.kind === 'sync' ||
      res.removedSeatId
    ) {
      scheduleNextTurn(0, Boolean(res.kind === 'draw' && res.hasDrawn));
    }
  }

  function onPlayerReclaimed(oldBotId) {
    if (disposed) return;
    actionGen++;
    if (oldBotId) {
      traits.delete(oldBotId);
    }
    clearTimeout(botTimer);
    clearTimeout(unoTimer);
    clearTimeout(lateUnoTimer);
    botTimer = null;
    unoTimer = null;
    lateUnoTimer = null;
    turnTracker.clear();
    if (getBotSeats().length === 0) {
      dispose();
      return;
    }
    scheduleNextTurn();
  }

  function start() {
    ensureTallyTimer();
    scheduleNextTurn();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearAllTimers();
    turnTracker.clear();
  }

  return {
    start,
    onAction,
    onPlayerReclaimed,
    stop: dispose,
    dispose
  };
}
