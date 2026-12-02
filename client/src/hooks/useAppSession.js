import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from '@uno/shared';
import { resetPasscodeLengthCache, verifySessionStatus, wakeServer } from '@/net/api.js';
import { connectSocket, disconnectSocket, getSocket, verifyAuthFast } from '@/net/socket.js';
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
  const sessionToken = useProfileStore((s) => s.sessionToken);
  const clearSession = useProfileStore((s) => s.clearSession);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const roomError = useRoomStore((s) => s.roomError);

  const [checkedToken, setCheckedToken] = useState(null);
  const [autoJoinCode, setAutoJoinCode] = useState(() => {
    const code = readRoomFromUrl(LIMITS.ROOM_CODE_LEN) || readPendingRoom(LIMITS.ROOM_CODE_LEN);
    if (code) writePendingRoom(code);
    return code;
  });
  const [joinInitialCode, setJoinInitialCode] = useState('');
  const [screen, setScreen] = useState('home');
  const [pendingScreen, setPendingScreen] = useState(null);
  const [tabDisplaced, setTabDisplaced] = useState(false);

  const autoJoinedRef = useRef('');
  const autoJoinSourceRef = useRef(autoJoinCode ? 'url' : null);
  const autoJoinCodeRef = useRef(autoJoinCode);
  autoJoinCodeRef.current = autoJoinCode;
  const activeCheckDoneRef = useRef(false);
  const activeCheckPromiseRef = useRef(null);
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const checking = !tabDisplaced && Boolean(sessionToken) && checkedToken !== sessionToken;

  const invalidateToken = useCallback(() => {
    resetPasscodeLengthCache();
    clearSession();
  }, [clearSession]);

  const syncActiveRoomIfIdle = useCallback(
    ({ allowWithPendingUrl = false } = {}) => {
      if (
        tabDisplaced ||
        !useProfileStore.getState().sessionToken ||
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
      setCheckedToken(null);
      setScreen('home');
      setPendingScreen(null);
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

    async function validateAndCheckActive() {
      if (!sessionToken) {
        activeCheckDoneRef.current = false;
        setCheckedToken(null);
        wakeServer();
        return;
      }

      await wakeServer();
      if (!alive || useProfileStore.getState().sessionToken !== sessionToken) return;

      const authRes = await verifySessionStatus(sessionToken);
      if (!alive || useProfileStore.getState().sessionToken !== sessionToken) return;
      if (authRes.unauthorized) {
        invalidateToken();
        return;
      }

      const sock = connectSocket(sessionToken);
      if (authRes.ok && sock) {
        await syncActiveRoomIfIdle({ allowWithPendingUrl: true });
        if (!alive || useProfileStore.getState().sessionToken !== sessionToken) return;
      }

      if (alive) setCheckedToken(sessionToken);
    }

    validateAndCheckActive();
    return () => {
      alive = false;
    };
  }, [sessionToken, tabDisplaced, invalidateToken, syncActiveRoomIfIdle]);

  useEffect(() => {
    if (!sessionToken || tabDisplaced) return undefined;
    let alive = true;

    async function handleVisibility() {
      if (document.hidden || tabDisplaced) return;
      const storedToken = useProfileStore.getState().sessionToken;
      if (!storedToken) return;
      const authRes = await verifyAuthFast(storedToken);
      if (!alive || useProfileStore.getState().sessionToken !== storedToken) return;
      if (authRes.unauthorized) {
        invalidateToken();
        return;
      }
      const sock = connectSocket(storedToken);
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
      alive = false;
      unsubConn();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [sessionToken, tabDisplaced, invalidateToken, syncActiveRoomIfIdle]);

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
      setPendingScreen(null);
      setAutoJoinCode('');
      autoJoinSourceRef.current = null;
      writePendingRoom('');
      autoJoinedRef.current = '';
    }
  }, [currentRoom]);

  useEffect(() => {
    if (checking || tabDisplaced) return;
    if (!currentRoom && !autoJoinCode && window.location.pathname === '/game') {
      syncLobbyUrl('');
    }
    if (sessionToken) {
      connectSocket(sessionToken);
      if (!autoJoinCode && pendingScreen && !currentRoom) {
        setScreen(pendingScreen);
        setPendingScreen(null);
      }
      return;
    }
    if (screenRef.current !== 'home') {
      setPendingScreen((prev) => prev || screenRef.current);
    }
    setScreen('home');
    disconnectSocket();
    useRoomStore.getState().clearCurrentRoom();
    autoJoinedRef.current = '';
  }, [checking, sessionToken, tabDisplaced, autoJoinCode, pendingScreen, currentRoom]);

  useEffect(() => {
    if (checking || tabDisplaced || !sessionToken || !autoJoinCode || currentRoom) return undefined;
    let alive = true;
    let joinedSockId = null;

    const dispatchJoin = () => {
      if (!alive || useRoomStore.getState().currentRoom) return;
      const curSock = getSocket();
      if (curSock?.id && joinedSockId === curSock.id) return;
      joinedSockId = curSock?.id || 'pending';
      autoJoinedRef.current = autoJoinCode;
      const { name, avatarConfig } = useProfileStore.getState();
      useRoomStore.getState().joinRoom(autoJoinCode, { name, avatarConfig });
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

    (async () => {
      const sock = getSocket();
      const authRes = sock?.connected
        ? { ok: true, unauthorized: false }
        : await verifyAuthFast(sessionToken);
      if (!alive || useProfileStore.getState().sessionToken !== sessionToken) return;
      if (authRes.unauthorized) {
        invalidateToken();
        return;
      }
      const nextSock = connectSocket(sessionToken);
      if (nextSock?.connected) handleConnect();
    })();

    return () => {
      alive = false;
      unsubConn();
    };
  }, [
    checking,
    tabDisplaced,
    sessionToken,
    autoJoinCode,
    currentRoom,
    invalidateToken,
    syncActiveRoomIfIdle
  ]);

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

  const openProtectedScreen = useCallback(
    async (nextScreen) => {
      const token = useProfileStore.getState().sessionToken;
      if (!token) {
        setPendingScreen(nextScreen);
        return;
      }
      const authRes = await verifyAuthFast(token);
      if (authRes.unauthorized) {
        const currentToken = useProfileStore.getState().sessionToken;
        if (!currentToken || currentToken === token) {
          setPendingScreen(nextScreen);
          if (currentToken === token) invalidateToken();
        }
        return;
      }
      if (!activeCheckDoneRef.current) {
        await syncActiveRoomIfIdle();
        if (autoJoinCodeRef.current || useRoomStore.getState().currentRoom) return;
      }
      setScreen(nextScreen);
    },
    [invalidateToken, syncActiveRoomIfIdle]
  );

  const reclaimTab = useCallback(() => {
    reclaimActiveTab();
    activeCheckDoneRef.current = false;
    activeCheckPromiseRef.current = null;
    setCheckedToken(null);
    setTabDisplaced(false);
  }, []);

  return {
    sessionToken,
    currentRoom,
    checking,
    autoJoinCode,
    joinInitialCode,
    setJoinInitialCode,
    screen,
    tabDisplaced,
    reclaimTab,
    openProtectedScreen
  };
}
