export const CLIENT = Object.freeze({
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  ROOM_UPDATE_SETTINGS: 'room:update_settings',
  ROOM_UPDATE_PROFILE: 'room:update_profile',
  ROOM_REORDER_SEATS: 'room:reorder_seats',
  ROOM_SHUFFLE_SEATS: 'room:shuffle_seats',
  ROOM_KICK: 'room:kick',
  ROOM_SET_READY: 'room:set_ready',
  ROOM_START: 'room:start',
  ROOM_RETURN_LOBBY: 'room:return_lobby',
  ROOM_ACTIVE_CHECK: 'room:active_check',
  ROOM_RECENT: 'room:recent',
  GAME_PLAY: 'game:play',
  GAME_DRAW: 'game:draw',
  GAME_PASS: 'game:pass',
  GAME_CALL_UNO: 'game:call_uno',
  GAME_CATCH_UNO: 'game:catch_uno',
  GAME_PICK_WILD: 'game:pick_wild',
  GAME_SYNC: 'game:sync',
  VOTE_START: 'vote:start',
  VOTE_CAST: 'vote:cast',
  AVATAR_LOOK: 'avatar:look',
  AVATAR_EMOTE: 'avatar:emote',
  VOICE_JOIN: 'voice:join',
  VOICE_LEAVE: 'voice:leave',
  VOICE_SIGNAL: 'voice:signal',
  VOICE_RESET: 'voice:reset',
  VOICE_HEARTBEAT: 'voice:heartbeat',
  VOICE_HOST_MUTE: 'voice:host_mute'
});

export const SERVER = Object.freeze({
  ROOM_STATE: 'room:state',
  ROOM_RECENT: 'room:recent',
  ROOM_ERROR: 'room:error',
  ROOM_CLOSED: 'room:closed',
  GAME_SNAPSHOT: 'game:snapshot',
  GAME_DELTA: 'game:delta',
  GAME_REJECTED: 'game:rejected',
  GAME_UNO_BANNER: 'game:uno_banner',
  GAME_WILD_CALL: 'game:wild_call',
  GAME_OVER: 'game:over',
  VOTE_STATE: 'vote:state',
  PLAYER_KICKED: 'player:kicked',
  TAB_REPLACED: 'tab:replaced',
  AVATAR_LOOK: 'avatar:look',
  AVATAR_EMOTE: 'avatar:emote',
  VOICE_PEERS: 'voice:peers',
  VOICE_STATE: 'voice:state',
  VOICE_SIGNAL: 'voice:signal',
  VOICE_RESET: 'voice:reset'
});

export const EVENTS = Object.freeze({
  ...CLIENT,
  ...SERVER
});
