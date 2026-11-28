import { useEffect, useState } from 'react';
import { LIMITS } from '@uno/shared';
import { Loader } from '@/components/Loader.jsx';
import { PatternBackdrop } from '@/components/PatternBackdrop.jsx';
import { verifySession, wakeServer } from '@/net/api.js';
import { connectSocket, disconnectSocket } from '@/net/socket.js';
import { AvatarPage } from '@/pages/AvatarPage.jsx';
import { CreateRoomPage } from '@/pages/CreateRoomPage.jsx';
import { HomePage } from '@/pages/HomePage.jsx';
import { JoinRoomPage } from '@/pages/JoinRoomPage.jsx';
import { PasscodePage } from '@/pages/PasscodePage.jsx';
import { RoomSession } from '@/pages/RoomSession.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';

function consumeRoomQuery() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('room') || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, LIMITS.ROOM_CODE_LEN);
    if (code) {
      window.history.replaceState(null, '', window.location.pathname);
      return code;
    }
  } catch {
    // ignore URL parsing errors
  }
  return '';
}

export default function App() {
  const sessionToken = useProfileStore((s) => s.sessionToken);
  const clearSession = useProfileStore((s) => s.clearSession);
  const currentRoom = useRoomStore((s) => s.currentRoom);

  const [checking, setChecking] = useState(() => Boolean(useProfileStore.getState().sessionToken));
  const [inviteCode] = useState(() => consumeRoomQuery());
  const [screen, setScreen] = useState(() => (inviteCode ? 'join' : 'home'));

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
      if (alive && !valid) clearSession();
      if (alive) setChecking(false);
    }

    validateOnLaunch();

    async function handleVisibility() {
      if (document.hidden) return;
      const storedToken = useProfileStore.getState().sessionToken;
      if (!storedToken) return;
      const valid = await verifySession(storedToken);
      if (alive && !valid) clearSession();
    }

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [clearSession]);

  useEffect(() => {
    if (currentRoom) setScreen('home');
  }, [currentRoom]);

  useEffect(() => {
    if (checking) return;
    if (sessionToken) {
      connectSocket(sessionToken);
    } else {
      disconnectSocket();
      useRoomStore.getState().clearCurrentRoom();
    }
  }, [checking, sessionToken]);

  if (checking) {
    return (
      <main className="relative w-full h-[100dvh] overflow-hidden flex items-center justify-center bg-[#F6F7FB]">
        <PatternBackdrop variant="light" />
        <Loader delayMs={180} className="relative z-10" />
      </main>
    );
  }

  if (!sessionToken) return <PasscodePage />;
  if (currentRoom) return <RoomSession />;

  if (screen === 'avatar') return <AvatarPage onBack={() => setScreen('home')} />;
  if (screen === 'create') return <CreateRoomPage mode="multiplayer" onBack={() => setScreen('home')} />;
  if (screen === 'bots') return <CreateRoomPage mode="bots" onBack={() => setScreen('home')} />;
  if (screen === 'join') return <JoinRoomPage initialCode={inviteCode} onBack={() => setScreen('home')} />;

  return (
    <HomePage
      onPlayBots={() => setScreen('bots')}
      onCreateRoom={() => setScreen('create')}
      onJoinRoom={() => setScreen('join')}
      onOpenAvatar={() => setScreen('avatar')}
    />
  );
}
