import { canTwinMerge, isPlayLegalForSettings, isStackPlayable } from '../cards.js';
import { MISTAKE_MODES, UNO_COLORS } from '../constants.js';

function emptyColorScore() {
  return { red: 0, yellow: 0, green: 0, blue: 0 };
}

export function createBotMemory() {
  const weakByPlayer = new Map();
  const strongByPlayer = new Map();

  function getBucket(map, id) {
    let b = map.get(id);
    if (!b) {
      b = emptyColorScore();
      map.set(id, b);
    }
    return b;
  }

  function noteDrawOrPass(playerId, activeColor) {
    if (!playerId || !UNO_COLORS.includes(activeColor)) return;
    const weak = getBucket(weakByPlayer, playerId);
    weak[activeColor] = Math.min(8, weak[activeColor] + 1.5);
    const strong = getBucket(strongByPlayer, playerId);
    strong[activeColor] = Math.max(0, strong[activeColor] - 0.5);
  }

  function notePlay(playerId, playedColor) {
    if (!playerId || !UNO_COLORS.includes(playedColor)) return;
    const strong = getBucket(strongByPlayer, playerId);
    strong[playedColor] = Math.min(8, strong[playedColor] + 1.4);
    const weak = getBucket(weakByPlayer, playerId);
    weak[playedColor] = Math.max(0, weak[playedColor] - 1.2);
  }

  return {
    noteDrawOrPass,
    notePlay,
    getWeak: (id) => weakByPlayer.get(id) || emptyColorScore(),
    getStrong: (id) => strongByPlayer.get(id) || emptyColorScore()
  };
}

function cardNumericWeight(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 14;
}

export function pickBotWildColor(hand, { nextWeak = null, nextStrong = null } = {}) {
  const tally = emptyColorScore();
  for (const c of hand) {
    if (c.color !== 'wild') tally[c.color]++;
  }
  let bestScore = -Infinity;
  let tied = [];
  for (const col of UNO_COLORS) {
    const score =
      tally[col] * 4 + (nextWeak?.[col] || 0) * 1.8 - (nextStrong?.[col] || 0) * 1.2;
    if (score > bestScore + 1e-6) {
      bestScore = score;
      tied = [col];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      tied.push(col);
    }
  }
  return tied[Math.floor(Math.random() * tied.length)] || 'red';
}

export function pickBotStackChoice(hand, top, pendingDraw, settings, context = {}) {
  const stackable = hand.filter((c) => isStackPlayable(c, top, pendingDraw, settings));
  if (stackable.length === 0) return null;

  const allowTwins = settings?.allowTwins !== false;
  const plusTwo = stackable.filter((c) => c.value === '+2');
  if (plusTwo.length > 0) {
    if (allowTwins) {
      for (const c of plusTwo) {
        const twin = plusTwo.find((other) => canTwinMerge(c, other, settings));
        if (twin && (context.nextCount <= 3 || context.trait?.thinkBias === 'aggressive' || hand.length <= 4)) {
          return { card: c, ids: [c.id, twin.id] };
        }
      }
    }
    return { card: plusTwo[0], ids: [plusTwo[0].id] };
  }

  const wild4 = stackable[0];
  // saver bots avoid burning wild4 on a small +2 unless next player is close to winning
  if (
    wild4.value === 'wild4' &&
    pendingDraw <= 2 &&
    context.nextCount > 3 &&
    hand.length > 3 &&
    context.trait?.thinkBias === 'saver' &&
    Math.random() < 0.45
  ) {
    return null;
  }
  return { card: wild4, ids: [wild4.id] };
}

export function buildPlayCandidates(hand, top, activeColor, settings) {
  const legal = hand.filter((c) =>
    isPlayLegalForSettings(c, top, activeColor, 0, settings, hand)
  );
  if (legal.length === 0) return [];

  const candidates = [];
  const seenTwins = new Set();

  for (const card of legal) {
    if (settings?.allowTwins !== false && card.color !== 'wild') {
      const twin = hand.find((c) => canTwinMerge(card, c, settings));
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
  return candidates;
}

export function scorePlayCandidate(candidate, hand, context = {}) {
  const {
    nextCount = 7,
    prevCount = 7,
    nextNextCount = 7,
    activeCount = 4,
    settings = {},
    trait = null,
    nextWeak = null,
    nextStrong = null
  } = context;

  const playedSet = new Set(candidate.ids);
  const remaining = hand.filter((c) => !playedSet.has(c.id));
  const card = candidate.card;
  const isTwin = candidate.ids.length === 2;

  if (remaining.length === 0) return 1000;

  let score = 0;
  if (isTwin) score += 24;

  if (remaining.length === 1) {
    const last = remaining[0];
    if (last.color === 'wild') score += 38;
    else if (card.color !== 'wild' && last.color === card.color) score += 18;
  }

  const colorCounts = emptyColorScore();
  for (const c of remaining) {
    if (c.color !== 'wild') colorCounts[c.color]++;
  }
  if (card.color !== 'wild') {
    score += colorCounts[card.color] * 3.2;
    if (nextCount <= 3) {
      score += (nextWeak?.[card.color] || 0) * 3.4;
      score -= (nextStrong?.[card.color] || 0) * 2.4;
    }
  }

  const twoPlayerReverse = activeCount === 2 && settings.reverseAsSkipInTwo !== false;
  const isAttack = card.value === '+2' || card.value === 'wild4' || card.value === 'skip';
  const effectiveReverseSkip = card.value === 'reverse' && twoPlayerReverse;

  if (card.value === 'reverse' && activeCount > 2) {
    if (isTwin) {
      if (nextCount <= 2) score -= 12;
    } else if (prevCount <= 2 && nextCount > prevCount) {
      // avoid reversing turn right back into a 1-2 card opponent
      score -= 36;
    } else if (nextCount <= 2 && prevCount >= 3) {
      score += 24;
    }
  }

  if (card.value === 'skip' && activeCount > 2) {
    const landedCount = isTwin ? (activeCount === 3 ? prevCount : 7) : nextNextCount;
    if (landedCount <= 1 && nextCount > 2) score -= 14;
  }

  if (nextCount <= 2) {
    if (card.value === 'wild4' || card.value === '+2') {
      score += isTwin ? 48 : 38;
    } else if (card.value === 'skip' || effectiveReverseSkip) {
      score += 32;
    }
  } else if (trait?.thinkBias === 'aggressive' && isAttack) {
    score += 10;
  } else if (trait?.thinkBias === 'saver') {
    if (card.color === 'wild') score -= 18;
    else if (isAttack) score -= 8;
  }

  if (card.value === 'wild4') score -= 10;
  else if (card.value === 'wild') score -= 6;
  else score += cardNumericWeight(card.value) * 0.65;

  return score + Math.random() * 1.5;
}

const LOOKALIKE_PAIRS = {
  '6': '9',
  '9': '6',
  '+2': '2',
  '2': '+2',
  skip: 'reverse',
  reverse: 'skip'
};

function pickPlausibleWrongCard(hand, top, activeColor, settings) {
  const illegal = hand.filter(
    (c) => c.color !== 'wild' && !isPlayLegalForSettings(c, top, activeColor, 0, settings, hand)
  );
  if (illegal.length === 0) return null;
  const lookalikeVal = LOOKALIKE_PAIRS[top?.value];
  const lookalike =
    illegal.find((c) => c.value === lookalikeVal) ||
    illegal.find((c) => c.color === top?.color) ||
    illegal[Math.floor(Math.random() * illegal.length)];
  return lookalike ? { card: lookalike, ids: [lookalike.id], isMistake: true } : null;
}

export function createBotTurnTracker() {
  let key = null;
  let state = { mistakeUsed: false, didDraw: false, rejectCount: 0 };

  function sync(botId, turnSeq) {
    const nextKey = `${botId}:${turnSeq ?? 0}`;
    if (key !== nextKey) {
      key = nextKey;
      state = { mistakeUsed: false, didDraw: false, rejectCount: 0 };
    }
    return state;
  }

  function clear() {
    key = null;
    state = { mistakeUsed: false, didDraw: false, rejectCount: 0 };
  }

  return { sync, clear };
}

export function pickBotPlay(hand, top, activeColor, context = {}) {
  const settings = context.settings || {};
  const trait = context.trait;
  const allowMistake = context.allowMistake !== false;

  if (
    allowMistake &&
    settings.mistakeMode === MISTAKE_MODES.FREE_FORM &&
    hand.length >= 3 &&
    Math.random() < (trait?.mistakeChance ?? 0.04)
  ) {
    const blunder = pickPlausibleWrongCard(hand, top, activeColor, settings);
    if (blunder) return blunder;
  }

  const candidates = buildPlayCandidates(hand, top, activeColor, settings);
  if (candidates.length === 0) return null;

  const scored = candidates.map((cand) => ({
    cand,
    score: scorePlayCandidate(cand, hand, context)
  }));
  scored.sort((a, b) => b.score - a.score);

  // in strict mode bots occasionally pick the second-best legal play instead of optimal
  if (
    allowMistake &&
    settings.mistakeMode === MISTAKE_MODES.STRICT &&
    scored.length > 1 &&
    scored[0].score < 900 &&
    Math.random() < (trait?.mistakeChance ?? 0.04)
  ) {
    return scored[1].cand;
  }

  return scored[0].cand;
}
