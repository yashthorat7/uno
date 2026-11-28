export const CLIENT = Object.freeze({
  ROOMS_LIST: 'rooms:list',
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  ROOM_UPDATE_SETTINGS: 'room:update_settings',
  ROOM_REORDER_SEATS: 'room:reorder_seats',
  ROOM_KICK: 'room:kick',
  ROOM_SET_READY: 'room:set_ready',
  ROOM_START: 'room:start',
  GAME_PLAY: 'game:play',
  GAME_DRAW: 'game:draw',
  GAME_PASS: 'game:pass',
  GAME_CALL_UNO: 'game:call_uno',
  GAME_PICK_WILD: 'game:pick_wild',
  GAME_SYNC: 'game:sync',
  VOTE_START: 'vote:start',
  VOTE_CAST: 'vote:cast',
  AVATAR_LOOK: 'avatar:look',
  AVATAR_EMOTE: 'avatar:emote',
  VOICE_JOIN: 'voice:join',
  VOICE_LEAVE: 'voice:leave',
  VOICE_SIGNAL: 'voice:signal',
  AUTH_CHECK: 'auth:check'
});

export const SERVER = Object.freeze({
  ROOMS_ACTIVE: 'rooms:active',
  ROOM_STATE: 'room:state',
  ROOM_ERROR: 'room:error',
  GAME_SNAPSHOT: 'game:snapshot',
  GAME_DELTA: 'game:delta',
  GAME_REJECTED: 'game:rejected',
  GAME_UNO_BANNER: 'game:uno_banner',
  GAME_WILD_CALL: 'game:wild_call',
  GAME_OVER: 'game:over',
  VOTE_STATE: 'vote:state',
  PLAYER_KICKED: 'player:kicked',
  TAB_REPLACED: 'tab:replaced',
  AUTH_INVALID: 'auth:invalid',
  AVATAR_LOOK: 'avatar:look',
  AVATAR_EMOTE: 'avatar:emote',
  VOICE_PEERS: 'voice:peers',
  VOICE_SIGNAL: 'voice:signal'
});

export const EVENTS = Object.freeze({
  ...CLIENT,
  ...SERVER
});
