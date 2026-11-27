import { UNO_COLORS } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';

const COLOR_TONES = {
  red: 'uno-red',
  yellow: 'uno-yellow',
  green: 'uno-green',
  blue: 'uno-blue'
};

export function WildColorPicker() {
  const pendingWildCardIds = useGameStore((s) => s.pendingWildCardIds);
  const pickWildColor = useGameStore((s) => s.pickWildColor);
  const cancelWildPick = useGameStore((s) => s.cancelWildPick);

  if (!pendingWildCardIds) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pick Wild Color"
      onClick={cancelWildPick}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#1D1D1F]/25 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="uno-panel animate-comic-pop flex items-center gap-3.5 rounded-full px-5 py-4"
      >
        {UNO_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={color}
            onClick={() => pickWildColor(color)}
            className={`uno-btn ${COLOR_TONES[color]} h-13 w-13 cursor-pointer rounded-full p-0`}
          />
        ))}
      </div>
    </div>
  );
}
