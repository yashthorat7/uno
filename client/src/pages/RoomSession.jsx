import { useEffect, useState } from 'react';
import { MicPermissionModal } from '@/components/ui/MicPermissionModal.jsx';
import { trackPageOpen } from '@/net/telemetry.js';
import { joinVoiceRoom, leaveVoiceRoom } from '@/net/voiceClient.js';
import { AvatarPage } from '@/pages/AvatarPage.jsx';
import { GamePage } from '@/pages/GamePage.jsx';
import { LobbyPage } from '@/pages/LobbyPage.jsx';
import { pickLobbyTheme } from '@/pages/lobby/lobbyLayout.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';

export function RoomSession() {
  const roomCode = useRoomStore((s) => s.currentRoom?.code);
  const status = useRoomStore((s) => s.currentRoom?.status);
  const isBotMatch = useRoomStore((s) => Boolean(s.currentRoom?.isBotMatch));
  const voiceCall = useRoomStore((s) => Boolean(s.currentRoom?.settings?.voiceCall));
  const myId = useRoomStore((s) => s.myId);
  const name = useProfileStore((s) => s.name);
  const nameVersion = useProfileStore((s) => s.nameVersion);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [lobbyTheme] = useState(() => pickLobbyTheme());

  useEffect(() => {
    if (!roomCode || !voiceCall || isBotMatch) {
      leaveVoiceRoom({ immediate: true });
      useRoomStore.getState().resetMicPrompt();
      return undefined;
    }
    useRoomStore.getState().resetMicPrompt();
    joinVoiceRoom({ roomCode, playerId: myId });
    return () => {
      leaveVoiceRoom();
    };
  }, [roomCode, voiceCall, isBotMatch, myId]);

  useEffect(() => {
    if (status === 'playing') setEditingAvatar(false);
  }, [status]);

  useEffect(() => {
    if (!roomCode) return;
    const page = status === 'playing' ? '/game' : editingAvatar ? '/avatar' : '/lobby';
    const room = status === 'playing' && isBotMatch ? 'BOTS' : roomCode;
    const profile = useProfileStore.getState();
    trackPageOpen({ page, room, name: profile.name, nameVersion: profile.nameVersion });
  }, [roomCode, status, isBotMatch, editingAvatar]);

  useEffect(() => {
    if (!editingAvatar || status !== 'lobby') return undefined;
    const timer = setTimeout(() => {
      useRoomStore.getState().updateLobbyProfile({ name, nameVersion, avatarConfig });
    }, 150);
    return () => clearTimeout(timer);
  }, [editingAvatar, status, name, nameVersion, avatarConfig]);

  function handleCloseAvatar() {
    const profile = useProfileStore.getState();
    useRoomStore.getState().updateLobbyProfile({
      name: profile.name,
      nameVersion: profile.nameVersion,
      avatarConfig: profile.avatarConfig
    });
    setEditingAvatar(false);
  }

  const content =
    status === 'playing' ? (
      <GamePage />
    ) : editingAvatar ? (
      <AvatarPage onBack={handleCloseAvatar} />
    ) : (
      <LobbyPage initialTheme={lobbyTheme} onOpenClothes={() => setEditingAvatar(true)} />
    );

  return (
    <>
      {content}
      <MicPermissionModal />
    </>
  );
}
