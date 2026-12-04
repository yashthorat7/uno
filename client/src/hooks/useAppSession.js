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

  const autoJoinedRef = useRef('');
  const autoJoinSourceRef = useRef(autoJoinCode ? 'url' : null);
  const autoJoinCodeRef = useRef(autoJoinCode);
  autoJoinCodeRef.current = autoJoinCode;
  const activeCheckDoneRef = useRef(false);
  const activeCheckPromiseRef = useRef(null);

  const syncActiveRoomIfIdle = useCallback(
    ({ allowWithPendingUrl = false } = {}) => {
      if (
        tabDisplaced ||
        useRoomStore.getState().currentRoom ||
        (!allowWithPendingUrl && autoJoinCodeRef.current)
      ) {
        return Promise.resolve();
      }
      if (activeCheckPromiseRef.current) return activeCheckPromiseRef.current;
      const promise = (async () => {
        const active = await useRoomStore.getState().checkActiveRoom();
        if (!active.failed) activeCheckDoneRef.current = true;
        if (useRoomStore.getState().currentRoom) return;
        if (active.exists && active.code) {
          autoJoinedRef.current = '';
          autoJoinSourceRef.current = 'rejoin';
          writePendingRoom('');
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
        autoJoinedRef.current = '';
        autoJoinSourceRef.current = 'url';
        writePendingRoom(urlCode);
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
          if (alive && autoJoinCodeRef.current === autoJoinCode) dispatchJoin();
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

  return {
    currentRoom,
    autoJoinCode,
    joinInitialCode,
    setJoinInitialCode,
    screen,
    tabDisplaced,
    reclaimTab,
    openScreen
  };
}
