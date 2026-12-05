import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { tapHaptic } from '@/utils/haptics.js';
import {
  dismissPwaPrompt,
  getPwaSnapshot,
  subscribePwa,
  triggerPwaInstall
} from '@/utils/pwa.js';

const SETTLE_DELAY_MS = 700;

export function PwaInstallModal({ active = true }) {
  const { canShowPrompt, isPrompting } = useSyncExternalStore(
    subscribePwa,
    getPwaSnapshot,
    getPwaSnapshot
  );
  const [open, setOpen] = useState(false);
  const cardRef = useRef(null);

  useEffect(() => {
    if (!active || !canShowPrompt) {
      setOpen(false);
      return undefined;
    }
    const timer = setTimeout(() => setOpen(true), SETTLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [active, canShowPrompt]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !isPrompting) dismissPwaPrompt();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, isPrompting]);

  if (!open || !canShowPrompt) return null;

  function handleDismiss() {
    if (isPrompting) return;
    tapHaptic(6);
    dismissPwaPrompt();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install UNO"
      onPointerDown={(e) => {
        if (cardRef.current && !cardRef.current.contains(e.target)) handleDismiss();
      }}
      className="fixed inset-0 z-40 flex items-center justify-center pl-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))] bg-[#1E202B]/35"
    >
      <div
        ref={cardRef}
        className="w-[min(84vw,292px)] mland:w-[min(68vw,280px)] rounded-[22px] bg-white border-2 border-[#E3E7F0] p-5 pt-6 pb-4 mland:p-4 mland:pb-3 flex flex-col items-center gap-4 mland:gap-3 text-center shadow-[0_14px_36px_rgba(30,32,43,0.12)] animate-comic-pop"
      >
        <img
          src="/icons/icon-192.png"
          alt=""
          draggable={false}
          className="w-14 h-14 mland:w-12 mland:h-12 rounded-[15px] border border-[#E3E7F0] select-none pointer-events-none"
        />

        <span className="text-[19px] mland:text-[17px] font-medium tracking-tight leading-tight text-[#1E202B]">
          Install UNO
        </span>

        <div className="w-full flex flex-col items-center gap-2 mland:gap-1.5">
          <PushButton
            color="blue"
            disabled={isPrompting}
            keepOpacity
            immediate
            onClick={() => triggerPwaInstall()}
          >
            Install
          </PushButton>

          <button
            type="button"
            disabled={isPrompting}
            onClick={handleDismiss}
            className="px-4 py-1 text-[14px] font-medium text-[#1E202B]/50 cursor-pointer outline-none active:scale-95 transition-transform duration-100"
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
}
