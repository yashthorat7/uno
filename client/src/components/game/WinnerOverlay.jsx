import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { tapHaptic } from '@/utils/haptics.js';

export function WinnerOverlay() {
  const podium = useGameStore((s) => s.podium);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const myId = useRoomStore((s) => s.myId);
  const playAgain = useRoomStore((s) => s.playAgain);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  if (!podium.length) return null;
  const canPlayAgain = Boolean(currentRoom?.isBotMatch || currentRoom?.hostId === myId);

  return (
    <div
      role="region"
      aria-label="Winner Actions"
      className="pointer-events-none fixed inset-x-0 bottom-[max(18px,env(safe-area-inset-bottom))] mland:bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex justify-center px-4"
    >
      <div
        className={`pointer-events-auto animate-comic-pop w-full max-w-[280px] ${
          canPlayAgain ? 'grid grid-cols-2 gap-2.5' : 'flex justify-center'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            tapHaptic(8);
            leaveRoom();
          }}
          className={`hud-glass h-11 rounded-[15px] text-[15px] font-medium text-white/95 cursor-pointer outline-none active:scale-95 transition-transform ${
            canPlayAgain ? '' : 'w-1/2'
          }`}
        >
          Leave
        </button>

        {canPlayAgain && (
          <button
            type="button"
            onClick={() => {
              tapHaptic(10);
              playAgain();
            }}
            className="h-11 rounded-[15px] bg-[#F7B500] text-[#1E202B] text-[15px] font-medium shadow-[0_6px_18px_rgba(0,0,0,0.28)] cursor-pointer outline-none active:scale-95 transition-transform"
          >
            Again
          </button>
        )}
      </div>
    </div>
  );
}
