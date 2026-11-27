import { DANCE_EMOTES, FACE_EMOTES } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';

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
        className="uno-panel animate-comic-pop fixed top-18 right-3 w-64 rounded-3xl p-4"
      >
        <div className="mb-3 grid grid-cols-3 gap-2">
          {FACE_EMOTES.map((face) => (
            <button
              key={face.id}
              type="button"
              onClick={() => trigger({ type: 'face', id: face.id, glyph: face.glyph })}
              className="uno-pill flex h-12 cursor-pointer items-center justify-center rounded-2xl text-2xl"
            >
              {face.glyph}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {DANCE_EMOTES.map((dance) => (
            <button
              key={dance.id}
              type="button"
              onClick={() => trigger({ type: 'dance', id: dance.id, label: dance.label })}
              className="uno-btn uno-yellow cursor-pointer rounded-xl py-2.5 text-xs font-bold"
            >
              {dance.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
