import { LIMITS, SEATING_MODES, TURN_TIMEOUTS } from '../constants.js';
import {
  DEFAULT_ROOM_SETTINGS,
  GAME_MODES,
  MISTAKE_MODES,
  RULE_KEYS,
  RULE_PRESETS
} from './rulePresets.js';

export { DEFAULT_ROOM_SETTINGS, GAME_MODES, MISTAKE_MODES, RULE_KEYS, RULE_PRESETS };

const BOOLEAN_RULE_KEYS = RULE_KEYS.filter((k) => k !== 'mistakeMode');

export function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function matchesPreset(settings, preset) {
  for (const key of RULE_KEYS) {
    if (settings[key] !== preset[key]) return false;
  }
  return true;
}

export function resolveGameMode(settings = {}) {
  if (matchesPreset(settings, RULE_PRESETS[GAME_MODES.FREE_FORM])) return GAME_MODES.FREE_FORM;
  if (matchesPreset(settings, RULE_PRESETS[GAME_MODES.STRICT])) return GAME_MODES.STRICT;
  return GAME_MODES.CUSTOM;
}

export function applyGameModePreset(gameMode, current = DEFAULT_ROOM_SETTINGS) {
  const preset = RULE_PRESETS[gameMode];
  if (!preset) return { ...current, gameMode: GAME_MODES.CUSTOM };
  return {
    ...current,
    ...preset,
    gameMode,
    stackDraw: Boolean(preset.stackPlus2 || preset.stackPlus4 || preset.stackPlus4OnPlus2)
  };
}

export function sanitizeRoomSettings(
  raw = {},
  current = DEFAULT_ROOM_SETTINGS,
  minRoomSize = LIMITS.MIN_PLAYERS
) {
  const base = { ...DEFAULT_ROOM_SETTINGS, ...(current || {}) };
  const requestedPreset =
    raw.gameMode === GAME_MODES.FREE_FORM || raw.gameMode === GAME_MODES.STRICT
      ? raw.gameMode
      : null;

  const workingBase = requestedPreset ? { ...base, ...RULE_PRESETS[requestedPreset] } : base;

  const roomSize =
    raw.roomSize !== undefined
      ? clampInt(
          raw.roomSize,
          Math.max(LIMITS.MIN_PLAYERS, minRoomSize),
          LIMITS.MAX_PLAYERS,
          base.roomSize
        )
      : Math.max(LIMITS.MIN_PLAYERS, minRoomSize, base.roomSize);

  const seatingMode = Object.values(SEATING_MODES).includes(raw.seatingMode)
    ? raw.seatingMode
    : base.seatingMode;

  const mistakeMode = Object.values(MISTAKE_MODES).includes(raw.mistakeMode)
    ? raw.mistakeMode
    : workingBase.mistakeMode;

  const startingCards = clampInt(
    raw.startingCards ?? base.startingCards,
    LIMITS.MIN_STARTING_CARDS,
    LIMITS.MAX_STARTING_CARDS,
    base.startingCards
  );

  const turnTimeout = TURN_TIMEOUTS.includes(Number(raw.turnTimeout))
    ? Number(raw.turnTimeout)
    : base.turnTimeout;

  const voiceCall = raw.voiceCall !== undefined ? Boolean(raw.voiceCall) : Boolean(base.voiceCall);
  const replaceLeftWithBot =
    raw.replaceLeftWithBot !== undefined
      ? Boolean(raw.replaceLeftWithBot)
      : Boolean(base.replaceLeftWithBot);
  const endOnFirstWinner =
    raw.endOnFirstWinner !== undefined
      ? Boolean(raw.endOnFirstWinner)
      : Boolean(base.endOnFirstWinner);

  const nextRules = { mistakeMode };
  for (const key of BOOLEAN_RULE_KEYS) {
    nextRules[key] = raw[key] !== undefined ? Boolean(raw[key]) : Boolean(workingBase[key]);
  }

  const hasGranularStackPatch =
    (raw.stackPlus2 !== undefined && raw.stackPlus2 !== workingBase.stackPlus2) ||
    (raw.stackPlus4 !== undefined && raw.stackPlus4 !== workingBase.stackPlus4) ||
    (raw.stackPlus4OnPlus2 !== undefined &&
      raw.stackPlus4OnPlus2 !== workingBase.stackPlus4OnPlus2);
  if (raw.stackDraw !== undefined && !hasGranularStackPatch) {
    const stackOn = Boolean(raw.stackDraw);
    if (stackOn) {
      nextRules.stackPlus2 = true;
      nextRules.stackPlus4 = true;
    } else {
      nextRules.stackPlus2 = false;
      nextRules.stackPlus4 = false;
      nextRules.stackPlus4OnPlus2 = false;
    }
  }

  const stackDraw = Boolean(
    nextRules.stackPlus2 || nextRules.stackPlus4 || nextRules.stackPlus4OnPlus2
  );

  const detectedMode = resolveGameMode(nextRules);
  const touchedRule =
    hasGranularStackPatch ||
    raw.stackDraw !== undefined ||
    RULE_KEYS.some((k) => raw[k] !== undefined);

  let gameMode = detectedMode;
  if (raw.gameMode === GAME_MODES.CUSTOM) {
    gameMode = GAME_MODES.CUSTOM;
  } else if (!requestedPreset && !touchedRule && base.gameMode === GAME_MODES.CUSTOM) {
    gameMode = GAME_MODES.CUSTOM;
  }

  return {
    ...base,
    roomSize,
    seatingMode,
    startingCards,
    turnTimeout,
    voiceCall,
    replaceLeftWithBot,
    endOnFirstWinner,
    gameMode,
    ...nextRules,
    stackDraw
  };
}
