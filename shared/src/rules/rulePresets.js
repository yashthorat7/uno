export const GAME_MODES = Object.freeze({
  FREE_FORM: 'free-form',
  STRICT: 'strict',
  CUSTOM: 'custom'
});

export const MISTAKE_MODES = Object.freeze({
  FREE_FORM: 'free-form',
  STRICT: 'strict',
  FULL_FREEDOM: 'full-freedom'
});

export const RULE_PRESETS = Object.freeze({
  [GAME_MODES.FREE_FORM]: Object.freeze({
    mistakeMode: MISTAKE_MODES.FREE_FORM,
    unoRule: true,
    allowTwins: true,
    stackPlus2: true,
    stackPlus4: true,
    stackPlus4OnPlus2: false,
    skipAfterDrawPenalty: true,
    playDrawnCard: true,
    drawUntilPlayable: false,
    reverseAsSkipInTwo: true,
    restrictWild4: false,
    showTurnRing: true
  }),
  [GAME_MODES.STRICT]: Object.freeze({
    mistakeMode: MISTAKE_MODES.STRICT,
    unoRule: true,
    allowTwins: false,
    stackPlus2: false,
    stackPlus4: false,
    stackPlus4OnPlus2: false,
    skipAfterDrawPenalty: true,
    playDrawnCard: true,
    drawUntilPlayable: false,
    reverseAsSkipInTwo: true,
    restrictWild4: true,
    showTurnRing: true
  })
});

export const RULE_KEYS = Object.freeze(Object.keys(RULE_PRESETS[GAME_MODES.FREE_FORM]));

export const DEFAULT_ROOM_SETTINGS = Object.freeze({
  roomSize: 4,
  seatingMode: 'randomized',
  startingCards: 7,
  turnTimeout: 0,
  voiceCall: false,
  replaceLeftWithBot: false,
  endOnFirstWinner: false,
  gameMode: GAME_MODES.FREE_FORM,
  ...RULE_PRESETS[GAME_MODES.FREE_FORM],
  stackDraw: true
});
