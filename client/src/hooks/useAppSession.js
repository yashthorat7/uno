import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from '@uno/shared';
import { wakeServer } from '@/net/api.js';
import { connectSocket, disconnectSocket, getSocket } from '@/net/socket.js';
import { leaveVoiceRoom } from '@/net/voiceClient.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import {
  clearLastRoom,
  readPendingRoom,
  readRoomFromUrl,
  syncGameUrl,
  syncLobbyUrl,
  writePendingRoom
} from '@/utils/storage.js';
import { claimActiveTab, reclaimActiveTab } from '@/utils/tabLock.js';

export function useAppSession() {
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const roomError = useRoomStore((s) => s.roomError);

  const [autoJoinCode, setAutoJoinCode] = useState(() => {
    const code = readRoomFromUrl(LIMITS.ROOM_CODE_LEN) || readPendingRoom(LIMITS.ROOM_CODE_LEN);
    if (code) writePendingRoom(code);
    return code;
  });
  const [joinInitialCode, setJoinInitialCode] = useState('');
  const [screen, setScreen] = useState('home');
  const [tabDisplaced, setTabDisplaced] = useState(false);
  const [roomConflict, setRoomConflict] = useState(null);

  const autoJoinedRef = useRef('');
  const autoJoinSourceRef = useRef(autoJoinCode ? 'url' : null);
  const autoJoinCodeRef = useRef(autoJoinCode);
  autoJoinCodeRef.current = autoJoinCode;
  const roomConflictRef = useRef(roomConflict);
  roomConflictRef.current = roomConflict;
  const activeCheckDoneRef = useRef(false);
  const activeCheckPromiseRef = useRef(null);

  const syncActiveRoomIfIdle = useCallback(
    ({ allowWithPendingUrl = false } = {}) => {
      if (
        tabDisplaced ||
        useRoomStore.getState().currentRoom ||
        roomConflictRef.current ||
        (!allowWithPendingUrl && autoJoinCodeRef.current)
      ) {
        return Promise.resolve();
      }
      if (activeCheckPromiseRef.current) return activeCheckPromiseRef.current;
      const promise = (async () => {
        const pendingTarget = autoJoinCodeRef.current || '';
        const active = await useRoomStore.getState().checkActiveRoom(pendingTarget);
        if (!active.failed) activeCheckDoneRef.current = true;
        if (useRoomStore.getState().currentRoom || roomConflictRef.current) return;
        const currentTarget = autoJoinCodeRef.current || '';
        if (active.exists && active.code) {
          if (currentTarget && currentTarget !== active.code) {
            const conflict = {
              activeRoom: {
                code: active.code,
                status: active.status || 'lobby',
                isHost: Boolean(active.isHost)
              },
              targetRoom: active.target || {
                code: currentTarget,
                exists: true,
                status: 'lobby',
                joinable: true,
                error: null
              }
            };
            autoJoinedRef.current = '';
            autoJoinSourceRef.current = null;
            autoJoinCodeRef.current = '';
            roomConflictRef.current = conflict;
            setAutoJoinCode('');
            setRoomConflict(conflict);
            return;
          }
          autoJoinedRef.current = '';
          autoJoinSourceRef.current = 'rejoin';
          writePendingRoom('');
          autoJoinCodeRef.current = active.code;
          setAutoJoinCode(active.code);
        } else if (!active.failed) {
          clearLastRoom();
        }
      })().finally(() => {
        if (activeCheckPromiseRef.current === promise) activeCheckPromiseRef.current = null;
      });
      activeCheckPromiseRef.current = promise;
      return promise;
    },
    [tabDisplaced]
  );

  useEffect(() => {
    const handleDisplaced = () => {
      leaveVoiceRoom({ immediate: true });
      useRoomStore.getState().clearCurrentRoom({ keepLastRoom: true });
      useGameStore.getState().clearMatch();
      disconnectSocket();
      activeCheckDoneRef.current = false;
      activeCheckPromiseRef.current = null;
      setScreen('home');
      setAutoJoinCode('');
      autoJoinSourceRef.current = null;
      writePendingRoom('');
      autoJoinedRef.current = '';
      roomConflictRef.current = null;
      setRoomConflict(null);
      setTabDisplaced(true);
    };

    const unclaim = claimActiveTab(handleDisplaced);
    const unsubBus = eventBus.on('tab:displaced', handleDisplaced);
    return () => {
      unclaim();
      unsubBus();
    };
  }, []);

  useEffect(() => {
    if (tabDisplaced) return undefined;
    let alive = true;

    async function connectAndSync() {
      const sock = connectSocket();
      void useRoomStore.getState().fetchRecentRooms();
      await wakeServer();
      if (!alive) return;
      if (sock) await syncActiveRoomIfIdle({ allowWithPendingUrl: true });
    }

    connectAndSync();
    return () => {
      alive = false;
    };
  }, [tabDisplaced, syncActiveRoomIfIdle]);

  useEffect(() => {
    if (tabDisplaced) return undefined;

    function handleVisibility() {
      if (document.hidden || tabDisplaced) return;
      const sock = connectSocket();
      if (sock?.disconnected) sock.connect();
      syncActiveRoomIfIdle();
    }

    const unsubConn = eventBus.on('socket:connected', () => {
      if (!activeCheckDoneRef.current) {
        syncActiveRoomIfIdle({ allowWithPendingUrl: true });
      }
    });

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      unsubConn();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [tabDisplaced, syncActiveRoomIfIdle]);

  useEffect(() => {
    function handlePopState() {
      const urlCode = readRoomFromUrl(LIMITS.ROOM_CODE_LEN);
      const room = useRoomStore.getState().currentRoom;
      const inGamePath = window.location.pathname === '/game';
      if (room && !room.isBotMatch) {
        if (room.status === 'playing') {
          if (!inGamePath) syncGameUrl({ push: false });
        } else if (urlCode !== room.code) {
          syncLobbyUrl(room.code, { push: false });
        }
        return;
      }
      if (room?.isBotMatch) {
        if (!inGamePath) syncGameUrl({ push: false });
        return;
      }
      if (!room && inGamePath) {
        syncLobbyUrl('');
        return;
      }
      if (urlCode && !room) {
        activeCheckDoneRef.current = false;
        roomConflictRef.current = null;
        setRoomConflict(null);
        autoJoinedRef.current = '';
        autoJoinSourceRef.current = 'url';
        writePendingRoom(urlCode);
        autoJoinCodeRef.current = urlCode;
        setAutoJoinCode(urlCode);
      }
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (currentRoom) {
      setScreen('home');
      setAutoJoinCode('');
      autoJoinSourceRef.current = null;
      writePendingRoom('');
      autoJoinedRef.current = '';
      roomConflictRef.current = null;
      setRoomConflict(null);
    }
  }, [currentRoom]);

  useEffect(() => {
    if (tabDisplaced) return;
    if (!currentRoom && !autoJoinCode && window.location.pathname === '/game') {
      syncLobbyUrl('');
    }
  }, [tabDisplaced, autoJoinCode, currentRoom]);

  useEffect(() => {
    if (tabDisplaced || !autoJoinCode || currentRoom) return undefined;
    let alive = true;
    let joinedSockId = null;

    const dispatchJoin = () => {
      if (!alive || useRoomStore.getState().currentRoom) return;
      const curSock = getSocket();
      if (curSock?.id && joinedSockId === curSock.id) return;
      joinedSockId = curSock?.id || 'pending';
      autoJoinedRef.current = autoJoinCode;
      const { name, nameVersion, avatarConfig } = useProfileStore.getState();
      useRoomStore.getState().joinRoom(autoJoinCode, { name, nameVersion, avatarConfig });
    };

    const handleConnect = () => {
      if (!activeCheckDoneRef.current && autoJoinSourceRef.current !== 'rejoin') {
        syncActiveRoomIfIdle({ allowWithPendingUrl: true }).then(() => {
          if (alive && autoJoinCodeRef.current === autoJoinCode && !roomConflictRef.current) {
            dispatchJoin();
          }
        });
        return;
      }
      dispatchJoin();
    };

    const unsubConn = eventBus.on('socket:connected', handleConnect);
    const sock = connectSocket();
    if (sock?.connected) handleConnect();

    return () => {
      alive = false;
      unsubConn();
    };
  }, [tabDisplaced, autoJoinCode, currentRoom, syncActiveRoomIfIdle]);

  useEffect(() => {
    if (!autoJoinCode || !roomError || roomError === 'Connection failed') return;
    const source = autoJoinSourceRef.current;
    if (source === 'rejoin') clearLastRoom(autoJoinCode);
    setJoinInitialCode(source === 'rejoin' ? '' : autoJoinCode);
    setAutoJoinCode('');
    autoJoinSourceRef.current = null;
    writePendingRoom('');
    autoJoinedRef.current = '';
    syncLobbyUrl('');
    setScreen(source === 'rejoin' ? 'home' : 'join');
  }, [autoJoinCode, roomError]);

  const openScreen = useCallback((nextScreen) => {
    setScreen(nextScreen);
  }, []);

  const reclaimTab = useCallback(() => {
    reclaimActiveTab();
    activeCheckDoneRef.current = false;
    activeCheckPromiseRef.current = null;
    setTabDisplaced(false);
  }, []);

  const confirmSwitchRoom = useCallback(() => {
    const conflict = roomConflictRef.current;
    const nextCode = conflict?.targetRoom?.code;
    if (!nextCode) return;
    activeCheckDoneRef.current = true;
    roomConflictRef.current = null;
    setRoomConflict(null);
    autoJoinedRef.current = '';
    autoJoinSourceRef.current = 'url';
    writePendingRoom(nextCode);
    autoJoinCodeRef.current = nextCode;
    setAutoJoinCode(nextCode);
  }, []);

  const rejoinActiveRoom = useCallback(() => {
    const conflict = roomConflictRef.current;
    const prevCode = conflict?.activeRoom?.code;
    if (!prevCode) return;
    activeCheckDoneRef.current = true;
    roomConflictRef.current = null;
    setRoomConflict(null);
    writePendingRoom('');
    syncLobbyUrl('');
    autoJoinedRef.current = '';
    autoJoinSourceRef.current = 'rejoin';
    autoJoinCodeRef.current = prevCode;
    setAutoJoinCode(prevCode);
  }, []);

  const leaveActiveRoom = useCallback(() => {
    const conflict = roomConflictRef.current;
    const activeCode = conflict?.activeRoom?.code || '';
    activeCheckDoneRef.current = true;
    roomConflictRef.current = null;
    setRoomConflict(null);
    writePendingRoom('');
    syncLobbyUrl('');
    autoJoinedRef.current = '';
    autoJoinSourceRef.current = null;
    autoJoinCodeRef.current = '';
    setAutoJoinCode('');
    if (activeCode) {
      useRoomStore.getState().leaveRoom({ code: activeCode });
    }
  }, []);

  return {
    currentRoom,
    autoJoinCode,
    joinInitialCode,
    setJoinInitialCode,
    screen,
    tabDisplaced,
    roomConflict,
    confirmSwitchRoom,
    rejoinActiveRoom,
    leaveActiveRoom,
    reclaimTab,
    openScreen
  };
}
