import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { Spinner } from '@/components/ui/Spinner.jsx';
import { useAppSession } from '@/hooks/useAppSession.js';
import { AvatarPage } from '@/pages/AvatarPage.jsx';
import { CreateRoomPage } from '@/pages/CreateRoomPage.jsx';
import { HomePage } from '@/pages/HomePage.jsx';
import { JoinRoomPage } from '@/pages/JoinRoomPage.jsx';
import { PasscodePage } from '@/pages/PasscodePage.jsx';
import { RoomSession } from '@/pages/RoomSession.jsx';

export default function App() {
  const {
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
  } = useAppSession();

  if (tabDisplaced) {
    return (
      <main className="relative w-full h-[100dvh] px-6 overflow-hidden flex flex-col items-center justify-center bg-[#F6F7FB] text-[#1E202B]">
        <PatternBackdrop variant="light" />
        <div className="relative z-10 w-full max-w-xs flex flex-col items-center gap-4 text-center">
          <p className="text-[18px] font-medium leading-snug">Opened in another tab</p>
          <PushButton color="blue" onClick={reclaimTab}>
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
        <Spinner delayMs={180} className="relative z-10 w-7 h-7 text-[#1E202B]/55" />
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
