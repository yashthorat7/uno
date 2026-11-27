import { io } from 'socket.io-client';
import { EVENTS } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';

const TAB_ID_KEY = 'uno:tabId';

export function getClientId() {
  try {
    let id = window.sessionStorage.getItem(TAB_ID_KEY);
    if (!id) {
      id = `u_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
      window.sessionStorage.setItem(TAB_ID_KEY, id);
    }
    return id;
  } catch {
    return `u_${Math.random().toString(36).slice(2, 10)}`;
  }
}

let socket = null;

export function getSocket() {
  return socket;
}

export function emitSocket(event, payload) {
  if (socket?.connected) {
    socket.emit(event, payload);
    return true;
  }
  return false;
}

export function emitVolatile(event, payload) {
  if (socket?.connected) {
    socket.volatile.emit(event, payload);
    return true;
  }
  return false;
}

export function disconnectSocket() {
  if (!socket) return;
  socket.disconnect();
  socket = null;
}

export function connectSocket(token) {
  if (!token) return null;
  if (socket) {
    if (socket.auth?.token === token) return socket;
    socket.disconnect();
  }

  const clientId = getClientId();
  useRoomStore.getState().setMyId(clientId);

  socket = io({
    transports: ['websocket'],
    auth: { token, clientId }
  });

  socket.on('connect_error', (err) => {
    if (err?.message === 'unauthorized') {
      useProfileStore.getState().clearSession();
      disconnectSocket();
    }
  });

  socket.on(EVENTS.ROOMS_ACTIVE, (rooms) => {
    useRoomStore.getState().setActiveRooms(rooms || []);
  });

  socket.on(EVENTS.ROOM_STATE, (room) => {
    useRoomStore.getState().setRoomState(room);
  });

  socket.on(EVENTS.ROOM_ERROR, (err) => {
    useRoomStore.getState().setRoomError(err?.message || 'Error');
  });

  socket.on(EVENTS.PLAYER_KICKED, (payload) => {
    if (payload?.self) {
      useRoomStore.getState().clearCurrentRoom();
      useGameStore.getState().clearMatch();
    }
  });

  socket.on(EVENTS.GAME_SNAPSHOT, (snapshot) => {
    useGameStore.getState().applySnapshot(snapshot);
    eventBus.emit('game:snapshot', snapshot);
  });

  socket.on(EVENTS.GAME_DELTA, (delta) => {
    useGameStore.getState().applyDelta(delta);
  });

  socket.on(EVENTS.GAME_REJECTED, (payload) => {
    useGameStore.getState().rollbackRejected(payload);
  });

  socket.on(EVENTS.GAME_UNO_BANNER, (payload) => {
    eventBus.emit('game:uno', payload);
  });

  socket.on(EVENTS.GAME_WILD_CALL, (payload) => {
    eventBus.emit('game:wild', payload);
  });

  socket.on(EVENTS.GAME_OVER, (payload) => {
    useGameStore.getState().setPodium(payload?.podium || []);
  });

  socket.on(EVENTS.VOTE_STATE, (vote) => {
    useGameStore.getState().setActiveVote(vote || null);
  });

  socket.on(EVENTS.AVATAR_EMOTE, (payload) => {
    eventBus.emit('avatar:emote', payload);
  });

  socket.on(EVENTS.AVATAR_LOOK, (payload) => {
    eventBus.emit('avatar:look', payload);
  });

  return socket;
}
