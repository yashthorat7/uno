import { useEffect, useState } from 'react';
import { HeaderBar, PageShell } from '@/components/PageShell.jsx';
import { PatternBackdrop } from '@/components/PatternBackdrop.jsx';
import { PushButton } from '@/components/PushButton.jsx';
import { RoomSettingsFields } from '@/components/RoomSettingsFields.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';

export function CreateRoomPage({ mode = 'multiplayer', onBack }) {
  const isBots = mode === 'bots';
  const name = useProfileStore((s) => s.name);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const roomPrefs = useProfileStore((s) => s.roomPrefs);
  const updateRoomPrefs = useProfileStore((s) => s.updateRoomPrefs);
  const createRoom = useRoomStore((s) => s.createRoom);
  const startBotsMatch = useRoomStore((s) => s.startBotsMatch);
  const roomError = useRoomStore((s) => s.roomError);

  const [draft, setDraft] = useState(() => ({ ...roomPrefs }));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (roomError) setBusy(false);
  }, [roomError]);

  function handlePatch(patch) {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      updateRoomPrefs(patch);
      return next;
    });
  }

  function handleSubmit() {
    if (busy) return;
    setBusy(true);
    const profile = { name, avatarConfig };
    if (isBots) {
      startBotsMatch({ ...draft, voiceCall: false }, profile);
      return;
    }
    createRoom(draft, profile);
  }

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#F6F7FB] text-[#1E202B]">
      <PatternBackdrop variant="light" />

      <PageShell>
        <HeaderBar onBack={onBack} />

        <section className="no-scroll flex-1 min-h-0 overflow-y-auto py-2 flex items-start sm:items-center justify-center">
          <div className="w-full max-w-lg">
            <RoomSettingsFields settings={draft} onChange={handlePatch} isBots={isBots} />
          </div>
        </section>

        <div className="relative z-20 max-w-sm mx-auto w-full shrink-0 pt-2">
          <PushButton color={isBots ? 'red' : 'blue'} disabled={busy} onClick={handleSubmit}>
            {isBots ? 'Start Game' : 'Enter the Lobby'}
          </PushButton>
        </div>
      </PageShell>
    </div>
  );
}
