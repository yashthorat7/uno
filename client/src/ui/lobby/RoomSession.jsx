import { useRoomStore } from '@/store/useRoomStore.js';
import { LobbyView } from '@/ui/lobby/LobbyView.jsx';
import { GameView } from '@/ui/game/GameView.jsx';
import { VoiceBar } from '@/ui/game/VoiceBar.jsx';

export function RoomSession({ onOpenSettings }) {
  const status = useRoomStore((s) => s.currentRoom?.status);

  return (
    <div className="relative min-h-dvh w-full">
      <VoiceBar />
      {status === 'playing' ? <GameView onOpenSettings={onOpenSettings} /> : <LobbyView />}
    </div>
  );
}
