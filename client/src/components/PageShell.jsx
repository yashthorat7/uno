import { ChevronLeftIcon } from '@/components/Icons.jsx';
import { tapHaptic } from '@/utils/haptics.js';

export function HeaderBar({
  onBack,
  backColor,
  leftSlot = null,
  centerSlot = null,
  rightSlot = null
}) {
  return (
    <header className="relative z-30 h-[46px] flex items-center justify-between shrink-0">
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
            className="w-[46px] h-[46px] flex items-center justify-start text-[#1E202B] cursor-pointer outline-none active:scale-90 transition-transform duration-100"
          >
            <ChevronLeftIcon className="w-6 h-6" strokeWidth={backColor ? 2.2 : 2} />
          </button>
        ) : (
          <div className="w-[46px] h-[46px] shrink-0" aria-hidden="true" />
        ))}

      {centerSlot}

      {rightSlot || <div className="w-[46px] h-[46px] shrink-0" aria-hidden="true" />}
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
      className={`relative z-10 w-full max-w-3xl mx-auto h-[100dvh] ${overflowClass} flex flex-col justify-between px-5 sm:px-6 pt-[max(1.15rem,env(safe-area-inset-top))] ${
        pbClass || 'pb-[max(1.25rem,env(safe-area-inset-bottom))]'
      } ${className}`}
    >
      {children}
    </main>
  );
}
