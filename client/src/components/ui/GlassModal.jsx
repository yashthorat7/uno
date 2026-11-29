import { useEffect, useRef } from 'react';
import { CloseIcon } from '@/components/icons/index.js';

export function GlassModal({
  open,
  onClose,
  ariaLabel,
  maxWidth = 'w-[min(90vw,324px)]',
  showClose = true,
  children
}) {
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open || !onClose) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        if (wrapRef.current && !wrapRef.current.contains(e.target)) onClose?.();
      }}
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[3px]"
    >
      <div ref={wrapRef} className={`${maxWidth} animate-comic-pop flex flex-col items-end gap-2`}>
        {showClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="hud-glass w-8 h-8 rounded-full flex items-center justify-center text-white/85 cursor-pointer outline-none active:scale-90 transition-transform"
          >
            <CloseIcon className="w-3 h-3" />
          </button>
        )}
        <div className="hud-glass w-full rounded-[18px] overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
