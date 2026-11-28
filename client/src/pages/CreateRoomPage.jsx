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
  const [dots, setDots] = useState(0);

  useEffect(() => {
    if (roomError) setBusy(false);
  }, [roomError]);

  useEffect(() => {
    if (!busy) {
      setDots(0);
      return undefined;
    }
    setDots(1);
    const id = setInterval(() => {
      setDots((d) => (d + 1) % 4);
    }, 350);
    return () => clearInterval(id);
  }, [busy]);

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
    if (!createRoom(draft, profile)) {
      setBusy(false);
    }
  }

  const baseLabel = isBots ? 'Start Game' : 'Enter the Lobby';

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
          <PushButton color={isBots ? 'red' : 'blue'} onClick={handleSubmit}>
            <span className="relative">
              {baseLabel}
              {busy && dots > 0 && (
                <span className="absolute left-full top-0">{'.'.repeat(dots)}</span>
              )}
            </span>
          </PushButton>
        </div>
      </PageShell>
    </div>
  );
}
