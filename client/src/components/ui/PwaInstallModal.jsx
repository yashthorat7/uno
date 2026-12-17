import { useEffect, useState, useSyncExternalStore } from 'react';
import { DialogModal } from '@/components/ui/DialogModal.jsx';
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

  useEffect(() => {
    if (!active || !canShowPrompt) {
      setOpen(false);
      return undefined;
    }
    const timer = setTimeout(() => setOpen(true), SETTLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [active, canShowPrompt]);

  if (!open || !canShowPrompt) return null;

  function handleDismiss() {
    if (isPrompting) return;
    tapHaptic(6);
    dismissPwaPrompt();
  }

  return (
    <DialogModal
      open={open}
      onClose={isPrompting ? undefined : handleDismiss}
      ariaLabel="Install UNO"
      cardClassName="p-5 pt-6 pb-4 mland:p-4 mland:pb-3"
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
    </DialogModal>
  );
}
