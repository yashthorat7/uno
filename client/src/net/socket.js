import { io } from 'socket.io-client';
import { EVENTS } from '@uno/shared';
import { resetPasscodeLengthCache, verifySession } from '@/net/api.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { clearLastRoom, getClientId, readLastRoom } from '@/utils/storage.js';

export { getClientId };

let socket = null;

export function getSocket() {
  return socket;
}

export function emitSocket(event, payload) {
  if (!socket) {
    const token = useProfileStore.getState().sessionToken;
    if (token) connectSocket(token);
  }
  if (!socket) return false;
  if (socket.disconnected && !socket.active) socket.connect();
  socket.emit(event, payload);
  return true;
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

export async function verifyAuthFast(token) {
  if (!token) return false;
  const activeSocket = socket;
  if (activeSocket?.connected && activeSocket.auth?.token === token) {
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        activeSocket.off('disconnect', onFail);
        activeSocket.off(EVENTS.AUTH_INVALID, onFail);
      };
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(ok);
      };
      const onFail = () => finish(false);
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        verifySession(token).then(resolve);
      }, 1500);
      activeSocket.once('disconnect', onFail);
      activeSocket.once(EVENTS.AUTH_INVALID, onFail);
      activeSocket.emit(EVENTS.AUTH_CHECK, (res) => finish(Boolean(res?.ok)));
    });
  }
  return verifySession(token);
}

export function connectSocket(token) {
  if (!token) return null;
  if (socket) {
    if (socket.auth?.token === token) {
      if (socket.disconnected && !socket.active) socket.connect();
      return socket;
    }
    socket.disconnect();
  }

  const clientId = getClientId();
  useRoomStore.getState().setMyId(clientId);

  const currentSocket = io({
    transports: ['websocket'],
    auth: { token, clientId }
  });
  socket = currentSocket;

  currentSocket.on('connect_error', (err) => {
    if (err?.message === 'unauthorized') {
      if (useProfileStore.getState().sessionToken === token) {
        resetPasscodeLengthCache();
        useProfileStore.getState().clearSession();
      }
      if (socket === currentSocket) disconnectSocket();
      else currentSocket.disconnect();
      return;
    }
    if (!useRoomStore.getState().currentRoom) {
      useRoomStore.getState().setRoomError('Connection failed');
    }
  });

  socket.on(EVENTS.ROOMS_ACTIVE, (rooms) => {
    useRoomStore.getState().setActiveRooms(rooms || []);
  });

  socket.on(EVENTS.ROOM_STATE, (room) => {
    useRoomStore.getState().setRoomState(room);
  });

  socket.on(EVENTS.ROOM_ERROR, (err) => {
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

  socket.io.on('reconnect', () => {
    const room = useRoomStore.getState().currentRoom;
    if (!room || room.isBotMatch || !room.code) return;
    const { name, avatarConfig } = useProfileStore.getState();
    const lastRoom = readLastRoom();
    const hostKey = lastRoom?.code === room.code ? lastRoom.hostKey : null;
    socket.emit(EVENTS.ROOM_JOIN, { code: room.code, profile: { name, avatarConfig, hostKey } });
  });

  socket.on(EVENTS.PLAYER_KICKED, (payload) => {
    if (payload?.self) {
      clearLastRoom(useRoomStore.getState().currentRoom?.code);
      useRoomStore.getState().clearCurrentRoom();
      useGameStore.getState().clearMatch();
    }
  });

  socket.on(EVENTS.TAB_REPLACED, () => {
    eventBus.emit('tab:displaced');
  });

  socket.on(EVENTS.AUTH_INVALID, () => {
    if (useProfileStore.getState().sessionToken === token) {
      resetPasscodeLengthCache();
      useProfileStore.getState().clearSession();
    }
    if (socket === currentSocket) disconnectSocket();
    else currentSocket.disconnect();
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

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disconnectSocket();
  });
}
