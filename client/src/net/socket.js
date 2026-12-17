import { io } from 'socket.io-client';
import { EVENTS, SINGLE_TAB_LOCK } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { clearLastRoom, getClientId, readLastRoom } from '@/utils/storage.js';

let socket = null;

export function getSocket() {
  return socket;
}

export function emitSocket(event, payload, ack) {
  if (!socket) connectSocket();
  if (!socket) return false;
  if (socket.disconnected && !socket.active) socket.connect();
  if (typeof ack === 'function') socket.emit(event, payload, ack);
  else socket.emit(event, payload);
  return true;
}

export function emitVolatile(event, payload) {
  if (!socket?.connected) return false;
  socket.volatile.emit(event, payload);
  return true;
}

export function disconnectSocket() {
  if (!socket) return;
  socket.disconnect();
  socket = null;
}

export function connectSocket() {
  if (socket) {
    if (socket.disconnected && !socket.active) socket.connect();
    return socket;
  }

  const clientId = getClientId();
  useRoomStore.getState().setMyId(clientId);

  const currentSocket = io({
    transports: ['websocket'],
    auth: { clientId }
  });
  socket = currentSocket;

  let hasConnectedOnce = false;
  let awaitingRoomRejoin = false;
  const rejoinCurrentRoom = () => {
    const room = useRoomStore.getState().currentRoom;
    if (!room || room.isBotMatch || !room.code) return;
    awaitingRoomRejoin = true;
    const { name, nameVersion, avatarConfig } = useProfileStore.getState();
    const lastRoom = readLastRoom();
    const hostKey = lastRoom?.code === room.code ? lastRoom.hostKey : null;
    currentSocket.emit(
      EVENTS.ROOM_JOIN,
      {
        code: room.code,
        profile: { name, nameVersion, avatarConfig, hostKey }
      },
      (res) => {
        if (res?.ok && awaitingRoomRejoin) {
          awaitingRoomRejoin = false;
          eventBus.emit('socket:room_joined', { code: res.code || room.code });
        }
      }
    );
  };

  currentSocket.on('connect', () => {
    eventBus.emit('socket:connected');
    if (!hasConnectedOnce) {
      hasConnectedOnce = true;
      if (useRoomStore.getState().currentRoom) rejoinCurrentRoom();
      return;
    }
    rejoinCurrentRoom();
  });

  currentSocket.on('disconnect', () => {
    eventBus.emit('socket:disconnected');
  });

  currentSocket.on('connect_error', () => {
    if (!useRoomStore.getState().currentRoom) {
      useRoomStore.getState().setRoomError('Connection failed');
    }
  });

  if (SINGLE_TAB_LOCK) {
    currentSocket.on(EVENTS.TAB_REPLACED, () => eventBus.emit('tab:displaced'));
  }
  currentSocket.on(EVENTS.ROOM_STATE, (room) => {
    useRoomStore.getState().setRoomState(room);
    if (awaitingRoomRejoin && room?.code && !room.isBotMatch) {
      awaitingRoomRejoin = false;
      eventBus.emit('socket:room_joined', { code: room.code });
    }
  });
  currentSocket.on(EVENTS.ROOM_RECENT, (payload) =>
    useRoomStore.getState().setRecentRooms(payload?.rooms || [])
  );

  currentSocket.on(EVENTS.ROOM_ERROR, (err) => {
    const msg = err?.message || 'Error';
    const room = useRoomStore.getState().currentRoom;
    if (msg === 'Room not found') {
      clearLastRoom(room?.code);
      if (room) {
        useRoomStore.getState().clearCurrentRoom();
        useGameStore.getState().clearMatch();
        return;
      }
    }
    useRoomStore.getState().setRoomError(msg);
  });

  currentSocket.on(EVENTS.PLAYER_KICKED, (payload) => {
    if (!payload?.self) return;
    clearLastRoom(useRoomStore.getState().currentRoom?.code);
    useRoomStore.getState().clearCurrentRoom();
    useGameStore.getState().clearMatch();
  });

  currentSocket.on(EVENTS.ROOM_CLOSED, (payload) => {
    clearLastRoom(payload?.code || useRoomStore.getState().currentRoom?.code);
    useRoomStore.getState().clearCurrentRoom();
    useGameStore.getState().clearMatch();
    eventBus.emit('room:closed', payload);
  });

  currentSocket.on(EVENTS.GAME_SNAPSHOT, (snapshot) => {
    useGameStore.getState().applySnapshot(snapshot);
    eventBus.emit('game:snapshot', snapshot);
  });
  currentSocket.on(EVENTS.GAME_DELTA, (delta) => useGameStore.getState().applyDelta(delta));
  currentSocket.on(EVENTS.GAME_REJECTED, (payload) =>
    useGameStore.getState().rollbackRejected(payload)
  );
  currentSocket.on(EVENTS.GAME_UNO_BANNER, (payload) => {
    useGameStore.getState().markUnoCalled(payload);
    eventBus.emit('game:uno', payload);
  });
  currentSocket.on(EVENTS.GAME_WILD_CALL, (payload) => eventBus.emit('game:wild', payload));
  currentSocket.on(EVENTS.GAME_OVER, (payload) =>
    useGameStore.getState().setPodium(payload?.podium || [])
  );
  currentSocket.on(EVENTS.VOTE_STATE, (vote) =>
    useGameStore.getState().setActiveVote(vote || null)
  );
  currentSocket.on(EVENTS.AVATAR_EMOTE, (payload) => eventBus.emit('avatar:emote', payload));
  currentSocket.on(EVENTS.AVATAR_LOOK, (payload) => eventBus.emit('avatar:look', payload));

  return currentSocket;
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disconnectSocket();
  });
}
