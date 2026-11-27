import { useEffect } from 'react';
import { joinVoiceRoom, leaveVoiceRoom } from '@/net/voiceClient.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { LobbyView } from '@/ui/lobby/LobbyView.jsx';
import { GameView } from '@/ui/game/GameView.jsx';
import { VoiceBar } from '@/ui/game/VoiceBar.jsx';

export function RoomSession() {
  const roomCode = useRoomStore((s) => s.currentRoom?.code);
  const status = useRoomStore((s) => s.currentRoom?.status);
  const myId = useRoomStore((s) => s.myId);

  useEffect(() => {
    if (!roomCode) return undefined;
    const { sessionToken, name } = useProfileStore.getState();
    joinVoiceRoom({ roomCode, playerId: myId, name, sessionToken });
    return () => {
      leaveVoiceRoom();
    };
  }, [roomCode, myId]);

  return (
    <div className="relative min-h-dvh w-full">
      <VoiceBar />
      {status === 'playing' ? <GameView /> : <LobbyView />}
    </div>
  );
}
