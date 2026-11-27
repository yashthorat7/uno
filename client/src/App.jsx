import { useEffect, useState } from 'react';
import { verifySession, wakeServer } from '@/net/api.js';
import { connectSocket, disconnectSocket } from '@/net/socket.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { AvatarStudio } from '@/ui/entry/AvatarStudio.jsx';
import { HomeScreen } from '@/ui/entry/HomeScreen.jsx';
import { PasscodeScreen } from '@/ui/entry/PasscodeScreen.jsx';
import { SettingsModal } from '@/ui/entry/SettingsModal.jsx';
import { CreateRoomModal } from '@/ui/lobby/CreateRoomModal.jsx';
import { JoinRoomModal } from '@/ui/lobby/JoinRoomModal.jsx';
import { RoomSession } from '@/ui/lobby/RoomSession.jsx';
import { WakeupLoader } from '@/ui/shared/WakeupLoader.jsx';

export default function App() {
  const sessionToken = useProfileStore((s) => s.sessionToken);
  const clearSession = useProfileStore((s) => s.clearSession);
  const currentRoom = useRoomStore((s) => s.currentRoom);

  const [checking, setChecking] = useState(true);
  const [screen, setScreen] = useState('home');
  const [modal, setModal] = useState(null);

  useEffect(() => {
    let alive = true;

    async function validateOnLaunch() {
      await wakeServer();
      const storedToken = useProfileStore.getState().sessionToken;
      if (storedToken) {
        const valid = await verifySession(storedToken);
        if (alive && !valid) clearSession();
      }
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
    if (checking) return;
    if (sessionToken) {
      connectSocket(sessionToken);
    } else {
      disconnectSocket();
      useRoomStore.getState().clearCurrentRoom();
    }
  }, [checking, sessionToken]);

  if (checking) return <WakeupLoader />;
  if (!sessionToken) return <PasscodeScreen />;

  return (
    <>
      {currentRoom ? (
        <RoomSession />
      ) : screen === 'avatar' ? (
        <AvatarStudio onBack={() => setScreen('home')} />
      ) : (
        <HomeScreen
          onMakeRoom={() => setModal('create')}
          onJoinRoom={() => setModal('join')}
          onOpenAvatar={() => setScreen('avatar')}
          onOpenSettings={() => setModal('settings')}
        />
      )}

      {modal === 'settings' && <SettingsModal onClose={() => setModal(null)} />}
      {modal === 'create' && <CreateRoomModal onClose={() => setModal(null)} />}
      {modal === 'join' && <JoinRoomModal onClose={() => setModal(null)} />}
    </>
  );
}
