import { DANCE_EMOTES, FACE_EMOTES } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';
import { Icon } from '@/ui/shared/Icon.jsx';

export function EmoteWheel({ open, onClose }) {
  const sendEmote = useGameStore((s) => s.sendEmote);

  if (!open) return null;

  function trigger(payload) {
    sendEmote(payload);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="hud-glass animate-comic-pop fixed right-3.5 bottom-17 w-56 rounded-3xl p-3"
      >
        <div className="mb-2 grid grid-cols-3 gap-1.5">
          {FACE_EMOTES.map((face) => (
            <button
              key={face.id}
              type="button"
              aria-label={face.id}
              onClick={() => trigger({ type: 'face', id: face.id, glyph: face.glyph })}
              className="flex h-11 cursor-pointer items-center justify-center rounded-2xl bg-white/10 text-2xl transition-transform hover:bg-white/20 active:scale-90"
            >
              {face.glyph}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {DANCE_EMOTES.map((dance) => (
            <button
              key={dance.id}
              type="button"
              aria-label={dance.label}
              onClick={() => trigger({ type: 'dance', id: dance.id })}
              className="flex h-10 cursor-pointer items-center justify-center rounded-2xl bg-amber-300/20 text-amber-200 transition-transform hover:bg-amber-300/35 active:scale-90"
            >
              <Icon name={`dance-${dance.id}`} className="h-5 w-5" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
