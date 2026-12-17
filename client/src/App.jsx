import { useEffect, useRef, useState } from 'react';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { PwaInstallModal } from '@/components/ui/PwaInstallModal.jsx';
import { RoomConflictModal } from '@/components/ui/RoomConflictModal.jsx';
import { Spinner } from '@/components/ui/Spinner.jsx';
import { useAppSession } from '@/hooks/useAppSession.js';
import { trackAppOpen, trackPageOpen } from '@/net/telemetry.js';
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
    roomConflict,
    confirmSwitchRoom,
    rejoinActiveRoom,
    leaveActiveRoom,
    reclaimTab,
    openScreen
  } = useAppSession();

  const isHomeScreen =
    !tabDisplaced && !autoJoinCode && !currentRoom && !roomConflict && screen === 'home';

  useEffect(() => {
    setPwaIdleHome(isHomeScreen);
    return () => setPwaIdleHome(false);
  }, [isHomeScreen]);

  const appOpenCalledRef = useRef(false);

  useEffect(() => {
    if (tabDisplaced || appOpenCalledRef.current) return;
    appOpenCalledRef.current = true;
    const { name, nameVersion } = useProfileStore.getState();
    const initPage = autoJoinCode
      ? '/lobby'
      : screen === 'avatar'
        ? '/avatar'
        : screen === 'create'
          ? '/create'
          : screen === 'bots'
            ? '/bots'
            : screen === 'join'
              ? '/join'
              : '/';
    const initRoom = autoJoinCode || (screen === 'bots' ? 'BOTS' : null);
    trackAppOpen({ name, nameVersion, page: initPage, room: initRoom });
  }, [tabDisplaced, autoJoinCode, screen]);

  useEffect(() => {
    if (tabDisplaced || autoJoinCode || currentRoom) return;
    const { name, nameVersion } = useProfileStore.getState();
    const page =
      screen === 'avatar'
        ? '/avatar'
        : screen === 'create'
          ? '/create'
          : screen === 'bots'
            ? '/bots'
            : screen === 'join'
              ? '/join'
              : '/';
    const room = screen === 'bots' ? 'BOTS' : null;
    trackPageOpen({ page, room, name, nameVersion });
  }, [tabDisplaced, autoJoinCode, currentRoom, screen]);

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
      <PwaInstallModal active={!closedNotice && !roomConflict} />
      <RoomConflictModal
        conflict={roomConflict}
        onSwitch={confirmSwitchRoom}
        onRejoin={rejoinActiveRoom}
        onLeave={leaveActiveRoom}
      />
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
