import {
  DEFAULT_ROOM_SETTINGS,
  GAME_MODES,
  MISTAKE_MODES,
  RULE_PRESETS
} from './rules/rulePresets.js';

export { DEFAULT_ROOM_SETTINGS, GAME_MODES, MISTAKE_MODES, RULE_PRESETS };

export const UNO_COLORS = Object.freeze(['red', 'yellow', 'green', 'blue']);

export const UNO_HEX = Object.freeze({
  red: '#E53935',
  yellow: '#F7B500',
  green: '#43A047',
  blue: '#1E88E5',
  wild: '#191720',
  ink: '#1E202B'
});

export const SEATING_MODES = Object.freeze({
  RANDOMIZED: 'randomized',
  MANUAL: 'manual'
});

export const TURN_TIMEOUTS = Object.freeze([0, 15, 30, 45]);

export const GRAPHICS_MODES = Object.freeze(['eco', 'med', 'high']);

export const VOICE_MIC_STATES = Object.freeze({
  ACTIVE: 'active',
  MUTED: 'muted',
  HOST_MUTED: 'host_muted',
  DENIED: 'denied',
  NOT_FOUND: 'not_found',
  NO_INPUT: 'no_input',
  UNAVAILABLE: 'unavailable'
});

export const VOICE_LINK_STATES = Object.freeze({
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RELAY: 'relay',
  RECONNECTING: 'reconnecting',
  FAILED: 'failed'
});

export const DEFAULT_ICE_SERVERS = Object.freeze([
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
]);

export const SINGLE_TAB_LOCK = true;

export const LIMITS = Object.freeze({
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 10,
  MIN_STARTING_CARDS: 3,
  MAX_STARTING_CARDS: 15,
  DECK_DEAL_CAP: 74,
  ROOM_CODE_LEN: 5,
  ROOM_TTL_MS: 48 * 60 * 60 * 1000,
  RECENT_ROOMS_LIMIT: 3,
  NAME_MAX_LEN: 12,
  PENALTY_CARDS: 2,
  MAX_VISUAL_DISCARD: 14,
  VOTE_WINDOW_MS: 20000,
  VOTE_COOLDOWN_MS: 60000,
  VOTE_THRESHOLD: 0.5,
  GAZE_HZ: 12,
  GAZE_DEADBAND_DEG: 2,
  VOICE_MONITOR_MS: 4000
});
