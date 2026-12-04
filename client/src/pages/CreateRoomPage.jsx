import { useEffect, useState } from 'react';
import { HeaderBar, PageShell } from '@/components/layout/PageShell.jsx';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { RoomSettingsFields } from '@/components/ui/RoomSettingsFields.jsx';
import { useCyclingDots } from '@/hooks/useCyclingDots.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';

export function CreateRoomPage({ mode = 'multiplayer', onBack }) {
  const isBots = mode === 'bots';
  const name = useProfileStore((s) => s.name);
  const nameVersion = useProfileStore((s) => s.nameVersion);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const roomPrefs = useProfileStore((s) => s.roomPrefs);
  const updateRoomPrefs = useProfileStore((s) => s.updateRoomPrefs);
  const createRoom = useRoomStore((s) => s.createRoom);
  const startBotsMatch = useRoomStore((s) => s.startBotsMatch);
  const roomError = useRoomStore((s) => s.roomError);
  const setRoomError = useRoomStore((s) => s.setRoomError);

  const [draft, setDraft] = useState(() => ({ ...roomPrefs }));
  const [busy, setBusy] = useState(false);
  const dots = useCyclingDots(busy);

  useEffect(() => {
    setRoomError(null);
  }, [setRoomError]);

  useEffect(() => {
    if (roomError) setBusy(false);
  }, [roomError]);

  function handlePatch(patch) {
    setDraft((prev) => ({ ...prev, ...patch }));
    updateRoomPrefs(patch);
  }

  function handleSubmit() {
    if (busy) return;
    setBusy(true);
    const profile = { name, nameVersion, avatarConfig };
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
      <PatternBackdrop />

      <PageShell>
        <HeaderBar onBack={onBack} />

        <section className="no-scrollbar flex-1 min-h-0 overflow-y-auto py-2 mland:py-1 flex items-start justify-center">
          <div className="w-full max-w-lg mland:max-w-3xl my-auto">
            <RoomSettingsFields settings={draft} onChange={handlePatch} isBots={isBots} />
          </div>
        </section>

        <div className="relative z-20 max-w-sm mx-auto w-full shrink-0 pt-2 mland:pt-1.5">
          <PushButton
            color={isBots ? 'red' : 'blue'}
            disabled={busy}
            keepOpacity
            onClick={handleSubmit}
          >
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
