import { FirstUserPointer } from '@/components/icons/index.js';
import { HeaderBar, PageShell } from '@/components/layout/PageShell.jsx';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { QuickSettings } from '@/components/ui/QuickSettings.jsx';
import { UnoLogoHero } from '@/components/ui/UnoLogoHero.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { requestGameFullscreen } from '@/utils/fullscreen.js';
import { tapHaptic } from '@/utils/haptics.js';

export function HomePage({ onPlayBots, onCreateRoom, onJoinRoom, onOpenAvatar }) {
  const name = useProfileStore((s) => s.name);
  const isFirstUser = useProfileStore((s) => s.isFirstUser);

  function handleLogoClick() {
    tapHaptic(8);
    requestGameFullscreen();
  }

  return (
    <div className="relative w-full h-[100dvh] overflow-clip bg-[#F6F7FB] text-[#1E202B]">
      <PatternBackdrop variant="light" />

      <PageShell overflowClass="overflow-visible">
        <HeaderBar
          leftSlot={
            <div className="relative flex items-center">
              <button
                type="button"
                onClick={() => {
                  tapHaptic(6);
                  onOpenAvatar();
                }}
                className="inline-block text-[22px] sm:text-[24px] font-medium tracking-tight leading-none pb-[3px] border-b-2 border-[#1E202B]/35 cursor-pointer outline-none active:scale-95 transition-transform duration-100"
              >
                {name}
              </button>
              {isFirstUser && (
                <div className="pointer-events-none absolute top-full left-1/2 -translate-x-2 mt-1 flex items-end gap-1.5 text-[#E53935] first-user-nudge">
                  <FirstUserPointer className="w-20 h-[72px] shrink-0" />
                  <span className="flex flex-col text-[19px] sm:text-[20px] leading-[1.12] font-medium whitespace-nowrap -rotate-6 origin-bottom-left pb-0.5">
                    <span>Customize</span>
                    <span>your character</span>
                  </span>
                </div>
              )}
            </div>
          }
          rightSlot={<QuickSettings variant="light" />}
        />

        <UnoLogoHero onClick={handleLogoClick} />

        <nav
          className="relative z-20 flex flex-col gap-3 sm:gap-3.5 shrink-0 max-w-sm mx-auto w-full"
          aria-label="Menu"
        >
          <PushButton color="red" onClick={onPlayBots}>
            Play with Bots
          </PushButton>

          <PushButton color="blue" onClick={onCreateRoom}>
            Create Room
          </PushButton>

          <PushButton color="green" onClick={onJoinRoom}>
            Join Room
          </PushButton>

          <div className="mt-1 sm:mt-2 h-9 shrink-0 flex items-center justify-center">
            <a
              href="https://github.com/yashthorat7"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => tapHaptic(6)}
              className="inline-flex items-center px-2 py-1 text-[14px] tracking-tight text-[#1E202B]/55 outline-none"
            >
              <span className="font-normal">made by&nbsp;</span>
              <span className="font-medium text-[#1E202B]/85">yashthorat7</span>
            </a>
          </div>
        </nav>
      </PageShell>
    </div>
  );
}
