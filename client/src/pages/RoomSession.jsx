import { useEffect } from 'react';
import { joinVoiceRoom, leaveVoiceRoom } from '@/net/voiceClient.js';
import { GamePage } from '@/pages/GamePage.jsx';
import { LobbyPage } from '@/pages/LobbyPage.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';

export function RoomSession() {
  const roomCode = useRoomStore((s) => s.currentRoom?.code);
  const status = useRoomStore((s) => s.currentRoom?.status);
  const isBotMatch = useRoomStore((s) => Boolean(s.currentRoom?.isBotMatch));
  const voiceCall = useRoomStore((s) => Boolean(s.currentRoom?.settings?.voiceCall));
  const myId = useRoomStore((s) => s.myId);

  useEffect(() => {
    if (!roomCode || !voiceCall || isBotMatch) return undefined;
    const { sessionToken, name } = useProfileStore.getState();
    joinVoiceRoom({ roomCode, playerId: myId, name, sessionToken });
    return () => {
      leaveVoiceRoom();
    };
  }, [roomCode, voiceCall, isBotMatch, myId]);

  return status === 'playing' ? <GamePage /> : <LobbyPage />;
}
