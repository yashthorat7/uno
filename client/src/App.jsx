import { useCallback, useEffect, useRef, useState } from 'react';
import { EVENTS, LIMITS } from '@uno/shared';
import { Loader } from '@/components/Loader.jsx';
import { PatternBackdrop } from '@/components/PatternBackdrop.jsx';
import { PushButton } from '@/components/PushButton.jsx';
import { resetPasscodeLengthCache, verifySession, wakeServer } from '@/net/api.js';
import { connectSocket, disconnectSocket, getSocket, verifyAuthFast } from '@/net/socket.js';
import { leaveVoiceRoom } from '@/net/voiceClient.js';
import { AvatarPage } from '@/pages/AvatarPage.jsx';
import { CreateRoomPage } from '@/pages/CreateRoomPage.jsx';
import { HomePage } from '@/pages/HomePage.jsx';
import { JoinRoomPage } from '@/pages/JoinRoomPage.jsx';
import { PasscodePage } from '@/pages/PasscodePage.jsx';
import { RoomSession } from '@/pages/RoomSession.jsx';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import {
  readPendingRoom,
  readRoomFromUrl,
  syncLobbyUrl,
  writePendingRoom
} from '@/utils/storage.js';
import { claimActiveTab, reclaimActiveTab } from '@/utils/tabLock.js';

export default function App() {
  const sessionToken = useProfileStore((s) => s.sessionToken);
  const clearSession = useProfileStore((s) => s.clearSession);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const roomError = useRoomStore((s) => s.roomError);

  const [checking, setChecking] = useState(() => Boolean(useProfileStore.getState().sessionToken));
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
  const screenRef = useRef(screen);
  screenRef.current = screen;

  useEffect(() => {
    const handleDisplaced = () => {
      leaveVoiceRoom({ immediate: true });
      const room = useRoomStore.getState().currentRoom;
      const sock = getSocket();
      if (room && !room.isBotMatch && sock?.connected) {
        sock.emit(EVENTS.ROOM_LEAVE);
      }
      useRoomStore.getState().clearCurrentRoom({ keepLastRoom: true });
      useGameStore.getState().clearMatch();
      disconnectSocket();
      setScreen('home');
      setPendingScreen(null);
      setAutoJoinCode('');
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
    let alive = true;

    async function validateOnLaunch() {
      const storedToken = useProfileStore.getState().sessionToken;
      if (!storedToken) {
        wakeServer();
        if (alive) setChecking(false);
        return;
      }
      await wakeServer();
      const valid = await verifySession(storedToken);
      if (!alive) return;
      if (!valid) {
        resetPasscodeLengthCache();
        clearSession();
      } else {
        connectSocket(storedToken);
      }
      if (alive) setChecking(false);
    }

    validateOnLaunch();

    async function handleVisibility() {
      if (document.hidden || tabDisplaced) return;
      const storedToken = useProfileStore.getState().sessionToken;
      if (!storedToken) return;
      const valid = await verifyAuthFast(storedToken);
      if (!alive) return;
      if (useProfileStore.getState().sessionToken !== storedToken) return;
      if (!valid) {
        resetPasscodeLengthCache();
        clearSession();
      } else {
        connectSocket(storedToken);
      }
    }

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [clearSession, tabDisplaced]);

  useEffect(() => {
    function handlePopState() {
      const urlCode = readRoomFromUrl(LIMITS.ROOM_CODE_LEN);
      const room = useRoomStore.getState().currentRoom;
      if (!urlCode && room && !room.isBotMatch) {
        useRoomStore.getState().leaveRoom();
        return;
      }
      if (urlCode && !room) {
        autoJoinedRef.current = '';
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
      writePendingRoom('');
      autoJoinedRef.current = '';
    }
  }, [currentRoom]);

  useEffect(() => {
    if (checking || tabDisplaced) return;
    if (sessionToken) {
      connectSocket(sessionToken);
      if (!autoJoinCode && pendingScreen && !currentRoom) {
        setScreen(pendingScreen);
        setPendingScreen(null);
      }
    } else {
      if (screenRef.current !== 'home') {
        setPendingScreen((prev) => prev || screenRef.current);
      }
      setScreen('home');
      disconnectSocket();
      useRoomStore.getState().clearCurrentRoom();
      autoJoinedRef.current = '';
    }
  }, [checking, sessionToken, tabDisplaced, autoJoinCode, pendingScreen, currentRoom]);

  useEffect(() => {
    if (checking || tabDisplaced || !sessionToken || !autoJoinCode || currentRoom) return;
    if (autoJoinedRef.current === autoJoinCode) return;
    let alive = true;
    (async () => {
      const valid = await verifyAuthFast(sessionToken);
      if (!alive) return;
      if (useProfileStore.getState().sessionToken !== sessionToken) return;
      if (!valid) {
        resetPasscodeLengthCache();
        clearSession();
        return;
      }
      autoJoinedRef.current = autoJoinCode;
      connectSocket(sessionToken);
      const { name, avatarConfig } = useProfileStore.getState();
      useRoomStore.getState().joinRoom(autoJoinCode, { name, avatarConfig });
    })();
    return () => {
      alive = false;
    };
  }, [checking, tabDisplaced, sessionToken, autoJoinCode, currentRoom, clearSession]);

  useEffect(() => {
    if (!autoJoinCode || !roomError) return;
    setJoinInitialCode(autoJoinCode);
    setAutoJoinCode('');
    writePendingRoom('');
    autoJoinedRef.current = '';
    syncLobbyUrl('');
    setScreen('join');
  }, [autoJoinCode, roomError]);

  const openProtectedScreen = useCallback(
    async (nextScreen) => {
      const token = useProfileStore.getState().sessionToken;
      if (!token) {
        setPendingScreen(nextScreen);
        return;
      }
      const valid = await verifyAuthFast(token);
      if (!valid) {
        const currentToken = useProfileStore.getState().sessionToken;
        if (!currentToken || currentToken === token) {
          setPendingScreen(nextScreen);
          if (currentToken === token) {
            resetPasscodeLengthCache();
            clearSession();
          }
        }
        return;
      }
      setScreen(nextScreen);
    },
    [clearSession]
  );

  if (tabDisplaced) {
    return (
      <main className="relative w-full h-[100dvh] px-6 overflow-hidden flex flex-col items-center justify-center bg-[#F6F7FB] text-[#1E202B]">
        <PatternBackdrop variant="light" />
        <div className="relative z-10 w-full max-w-xs flex flex-col items-center gap-4 text-center">
          <p className="text-[18px] font-medium leading-snug">Opened in another tab</p>
          <PushButton
            color="blue"
            onClick={() => {
              reclaimActiveTab();
              setTabDisplaced(false);
              const token = useProfileStore.getState().sessionToken;
              if (token) connectSocket(token);
            }}
          >
            Use This Tab
          </PushButton>
        </div>
      </main>
    );
  }

  if (checking || (sessionToken && autoJoinCode && !currentRoom)) {
    return (
      <main className="relative w-full h-[100dvh] overflow-hidden flex items-center justify-center bg-[#F6F7FB]">
        <PatternBackdrop variant="light" />
        <Loader delayMs={180} className="relative z-10" />
      </main>
    );
  }

  if (!sessionToken) return <PasscodePage />;
  if (currentRoom) return <RoomSession />;

  if (screen === 'avatar') return <AvatarPage onBack={() => openProtectedScreen('home')} />;
  if (screen === 'create')
    return <CreateRoomPage mode="multiplayer" onBack={() => openProtectedScreen('home')} />;
  if (screen === 'bots')
    return <CreateRoomPage mode="bots" onBack={() => openProtectedScreen('home')} />;
  if (screen === 'join')
    return (
      <JoinRoomPage initialCode={joinInitialCode} onBack={() => openProtectedScreen('home')} />
    );

  return (
    <HomePage
      onPlayBots={() => openProtectedScreen('bots')}
      onCreateRoom={() => openProtectedScreen('create')}
      onJoinRoom={() => {
        setJoinInitialCode('');
        openProtectedScreen('join');
      }}
      onOpenAvatar={() => openProtectedScreen('avatar')}
    />
  );
}
