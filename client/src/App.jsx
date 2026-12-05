import { useEffect, useState } from 'react';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { PwaInstallModal } from '@/components/ui/PwaInstallModal.jsx';
import { Spinner } from '@/components/ui/Spinner.jsx';
import { useAppSession } from '@/hooks/useAppSession.js';
import { trackAppOpen } from '@/net/telemetry.js';
import { AvatarPage } from '@/pages/AvatarPage.jsx';
import { CreateRoomPage } from '@/pages/CreateRoomPage.jsx';
import { HomePage } from '@/pages/HomePage.jsx';
import { JoinRoomPage } from '@/pages/JoinRoomPage.jsx';
import { RoomSession } from '@/pages/RoomSession.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { setPwaIdleHome } from '@/utils/pwa.js';

export default function App() {
  const [closedNotice, setClosedNotice] = useState(null);

  useEffect(() => {
    let timer = null;
    const unsub = eventBus.on('room:closed', (payload) => {
      setClosedNotice(payload?.reason || 'Room closed');
      clearTimeout(timer);
      timer = setTimeout(() => setClosedNotice(null), 3500);
    });
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, []);

  const {
    currentRoom,
    autoJoinCode,
    joinInitialCode,
    setJoinInitialCode,
    screen,
    tabDisplaced,
    reclaimTab,
    openScreen
  } = useAppSession();

  const isHomeScreen = !tabDisplaced && !autoJoinCode && !currentRoom && screen === 'home';

  useEffect(() => {
    setPwaIdleHome(isHomeScreen);
    return () => setPwaIdleHome(false);
  }, [isHomeScreen]);

  useEffect(() => {
    if (tabDisplaced) return;
    const { name, nameVersion } = useProfileStore.getState();
    trackAppOpen({ name, nameVersion });
  }, [tabDisplaced]);

  if (tabDisplaced) {
    return (
      <main className="relative w-full h-[100dvh] px-6 overflow-hidden flex flex-col items-center justify-center bg-[#F6F7FB] text-[#1E202B]">
        <PatternBackdrop />
        <div className="relative z-10 w-full max-w-xs flex flex-col items-center gap-4 text-center">
          <p className="text-[18px] font-medium leading-snug">Opened in another tab</p>
          <PushButton color="blue" onClick={reclaimTab}>
            Use This Tab
          </PushButton>
        </div>
      </main>
    );
  }

  if (autoJoinCode && !currentRoom) {
    return (
      <main className="relative w-full h-[100dvh] overflow-hidden flex items-center justify-center bg-[#F6F7FB]">
        <PatternBackdrop />
        <Spinner delayMs={180} className="relative z-10 w-7 h-7 text-[#1E202B]/55" />
      </main>
    );
  }

  if (currentRoom) return <RoomSession />;

  if (screen === 'avatar') return <AvatarPage onBack={() => openScreen('home')} />;
  if (screen === 'create')
    return <CreateRoomPage mode="multiplayer" onBack={() => openScreen('home')} />;
  if (screen === 'bots') return <CreateRoomPage mode="bots" onBack={() => openScreen('home')} />;
  if (screen === 'join')
    return <JoinRoomPage initialCode={joinInitialCode} onBack={() => openScreen('home')} />;

  return (
    <>
      <HomePage
        onPlayBots={() => openScreen('bots')}
        onCreateRoom={() => openScreen('create')}
        onJoinRoom={() => {
          setJoinInitialCode('');
          openScreen('join');
        }}
        onOpenAvatar={() => openScreen('avatar')}
      />
      <PwaInstallModal active={!closedNotice} />
      {closedNotice && (
        <div
          role="status"
          className="hud-glass animate-comic-pop pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-1.5 text-[13px] font-medium"
        >
          {closedNotice}
        </div>
      )}
    </>
  );
}
