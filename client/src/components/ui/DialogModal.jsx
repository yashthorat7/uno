import { useEffect, useRef } from 'react';

export function DialogModal({
  open,
  onClose,
  dismissOnBackdrop = Boolean(onClose),
  ariaLabel,
  zClass = 'z-40',
  cardClassName = 'p-5 pt-6 pb-5 mland:p-4',
  children
}) {
  const cardRef = useRef(null);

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
        if (dismissOnBackdrop && onClose && cardRef.current && !cardRef.current.contains(e.target)) {
          onClose();
        }
      }}
      className={`fixed inset-0 ${zClass} flex items-center justify-center pl-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))] bg-[#1E202B]/35`}
    >
      <div
        ref={cardRef}
        className={`relative w-[min(84vw,292px)] mland:w-[min(68vw,280px)] rounded-[22px] bg-white border-2 border-[#E3E7F0] flex flex-col items-center gap-4 mland:gap-3 text-center shadow-[0_14px_36px_rgba(30,32,43,0.12)] animate-comic-pop ${cardClassName}`}
      >
        {children}
      </div>
    </div>
  );
}
