import { ChevronLeftIcon } from '@/components/icons/index.js';
import { tapHaptic } from '@/utils/haptics.js';

export function HeaderBar({
  onBack,
  backColor,
  leftSlot = null,
  centerSlot = null,
  rightSlot = null
}) {
  return (
    <header className="relative z-30 h-[46px] mland:h-[38px] flex items-center justify-between shrink-0">
      {leftSlot ||
        (onBack ? (
          <button
            type="button"
            onClick={() => {
              tapHaptic(6);
              onBack();
            }}
            aria-label="Back"
            style={backColor ? { color: backColor } : undefined}
            className="w-[46px] h-[46px] mland:w-[38px] mland:h-[38px] flex items-center justify-start text-[#1E202B] cursor-pointer outline-none active:scale-90 transition-transform duration-100"
          >
            <ChevronLeftIcon className="w-6 h-6" />
          </button>
        ) : (
          <div className="w-[46px] h-[46px] mland:w-[38px] mland:h-[38px] shrink-0" aria-hidden="true" />
        ))}

      {centerSlot}

      {rightSlot || (
        <div className="w-[46px] h-[46px] mland:w-[38px] mland:h-[38px] shrink-0" aria-hidden="true" />
      )}
    </header>
  );
}

export function PageShell({
  children,
  className = '',
  pbClass = '',
  overflowClass = 'overflow-hidden'
}) {
  return (
    <main
      className={`relative z-10 w-full max-w-3xl mland:max-w-4xl mx-auto h-full ${overflowClass} flex flex-col justify-between pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(1.15rem,env(safe-area-inset-top))] mland:pt-[max(0.5rem,env(safe-area-inset-top))] ${
        pbClass || 'pb-[max(1.25rem,env(safe-area-inset-bottom))] mland:pb-[max(0.6rem,env(safe-area-inset-bottom))]'
      } ${className}`}
    >
      {children}
    </main>
  );
}
