import unoMark from '@/assets/svg/brand/uno-mark.svg';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';

export function HomeScreen({ onMakeRoom, onJoinRoom, onOpenAvatar, onOpenSettings }) {
  return (
    <main className="uno-bg relative flex min-h-dvh w-full flex-col items-center justify-center px-6 py-8">
      <div className="uno-grain pointer-events-none absolute inset-0" />

      <section className="relative flex w-full max-w-sm flex-col items-center gap-8">
        <img src={unoMark} alt="Uno" className="h-28 w-auto select-none sm:h-32" />

        <div className="flex w-full flex-col gap-3.5">
          <ComicButton
            variant="red"
            onClick={onMakeRoom}
            className="w-full rounded-2xl py-4.5 text-lg sm:py-5"
          >
            Make Room
          </ComicButton>

          <ComicButton
            variant="blue"
            onClick={onJoinRoom}
            className="w-full rounded-2xl py-4.5 text-lg sm:py-5"
          >
            Join Room
          </ComicButton>

          <ComicButton
            variant="yellow"
            onClick={onOpenAvatar}
            className="w-full rounded-2xl py-4.5 text-lg sm:py-5"
          >
            Avatar
          </ComicButton>

          <ComicButton
            variant="green"
            onClick={onOpenSettings}
            className="w-full rounded-2xl py-4.5 text-lg sm:py-5"
          >
            Settings
          </ComicButton>
        </div>
      </section>
    </main>
  );
}
