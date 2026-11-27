import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { Icon } from '@/ui/shared/Icon.jsx';

export function VoteKickModal() {
  const activeVote = useGameStore((s) => s.activeVote);
  const castVote = useGameStore((s) => s.castVote);
  const closeVote = useGameStore((s) => s.closeVote);
  const kickSeat = useRoomStore((s) => s.kickSeat);

  if (!activeVote) return null;

  const needed = Math.floor(activeVote.totalActive / 2) + 1;

  function handleKickVote() {
    castVote(true);
    kickSeat(activeVote.targetId);
    closeVote();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vote Kick"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D1D1F]/25 p-4 backdrop-blur-sm"
    >
      <div className="uno-panel animate-comic-pop w-full max-w-xs rounded-3xl p-6 text-center">
        <div className="uno-red mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full">
          <Icon name="kick" className="h-6 w-6" />
        </div>

        <h2 className="text-lg font-bold text-[#1D1D1F]">Kick {activeVote.targetName}?</h2>
        <p className="mt-1 text-xs font-semibold text-[#1D1D1F]/55">
          {activeVote.yesIds.length} / {needed}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <ComicButton variant="cream" onClick={closeVote} className="py-3 text-sm">
            Keep
          </ComicButton>
          <ComicButton variant="red" onClick={handleKickVote} className="py-3 text-sm">
            Kick
          </ComicButton>
        </div>
      </div>
    </div>
  );
}
