import { useEffect, useState } from 'react';
import { UNO_HEX } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';
import { Icon } from '@/ui/shared/Icon.jsx';

const RING_CIRCUMFERENCE = 2 * Math.PI * 25;

export function GameHud({ onOpenHistory, onToggleEmotes, onOpenSettings }) {
  const turnSeatId = useGameStore((s) => s.turnSeatId);
  const turnSecondsLeft = useGameStore((s) => s.turnSecondsLeft);
  const turnLimit = useGameStore((s) => s.turnLimit);
  const hasDrawn = useGameStore((s) => s.hasDrawn);
  const mergeTwins = useGameStore((s) => s.mergeTwins);
  const wildBanner = useGameStore((s) => s.wildBanner);
  const unoBanner = useGameStore((s) => s.unoBanner);
  const podium = useGameStore((s) => s.podium);
  const passTurn = useGameStore((s) => s.passTurn);
  const toggleMergeTwins = useGameStore((s) => s.toggleMergeTwins);
  const callUno = useGameStore((s) => s.callUno);
  const clearUnoBanner = useGameStore((s) => s.clearUnoBanner);
  const clearWildBanner = useGameStore((s) => s.clearWildBanner);

  const [wildSecLeft, setWildSecLeft] = useState(0);

  useEffect(() => {
    if (!unoBanner) return undefined;
    const timer = setTimeout(clearUnoBanner, 2800);
    return () => clearTimeout(timer);
  }, [unoBanner, clearUnoBanner]);

  useEffect(() => {
    if (!wildBanner) {
      setWildSecLeft(0);
      return undefined;
    }
    const update = () => {
      const left = Math.max(0, Math.ceil((wildBanner.expiresAt - Date.now()) / 1000));
      setWildSecLeft(left);
      if (left <= 0) clearWildBanner();
    };
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [wildBanner, clearWildBanner]);

  const ratio = turnLimit ? Math.max(0, Math.min(1, turnSecondsLeft / turnLimit)) : 1;
  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
  const isMyTurn = turnSeatId === 'you' && podium.length === 0;
  const spectating = podium.length > 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      <div className="pointer-events-auto fixed top-3 right-3 flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          aria-label="Discard History"
          onClick={onOpenHistory}
          className="uno-pill flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[#1D1D1F] sm:h-11 sm:w-11"
        >
          <Icon name="history" className="h-4 w-4 sm:h-5 sm:w-5" />
        </button>

        <button
          type="button"
          aria-label="Emotes"
          onClick={onToggleEmotes}
          className="uno-btn uno-yellow flex h-10 w-10 cursor-pointer items-center justify-center rounded-full p-0 sm:h-11 sm:w-11"
        >
          <Icon name="emote" className="h-4 w-4 sm:h-5 sm:w-5" />
        </button>

        <div className="relative flex h-[48px] w-[48px] items-center justify-center sm:h-[52px] sm:w-[52px]">
          <svg
            viewBox="0 0 56 56"
            className={`pointer-events-none absolute inset-0 h-full w-full -rotate-90 transition-opacity duration-200 ${
              isMyTurn && turnLimit ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <circle
              cx="28"
              cy="28"
              r="25"
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="4"
            />
            <circle
              cx="28"
              cy="28"
              r="25"
              fill="none"
              stroke={turnSecondsLeft <= 5 ? '#FF3B30' : '#FFCC00'}
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <button
            type="button"
            aria-label="Settings"
            onClick={onOpenSettings}
            className="uno-pill flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#1D1D1F] sm:h-10 sm:w-10"
          >
            <Icon name="settings" className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
        </div>
      </div>

      <div className="pointer-events-none fixed top-28 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 sm:top-16">
        {unoBanner && (
          <div className="uno-yellow animate-comic-pop rounded-full px-4 py-1.5 text-sm font-bold whitespace-nowrap">
            {unoBanner.player} said UNO!
          </div>
        )}

        {wildBanner && wildSecLeft > 0 && (
          <div className="uno-pill animate-comic-pop flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-bold whitespace-nowrap text-[#1D1D1F]">
            <span
              className="h-3.5 w-3.5 rounded-full"
              style={{ backgroundColor: UNO_HEX[wildBanner.color] }}
            />
            <span className="capitalize">{wildBanner.color}</span>
            <span className="text-[#1D1D1F]/55">{wildSecLeft}s</span>
          </div>
        )}
      </div>

      {!spectating && (
        <div className="pointer-events-auto fixed right-4 bottom-4 flex items-center gap-2.5">
          {hasDrawn && isMyTurn && (
            <button
              type="button"
              onClick={passTurn}
              className="uno-btn uno-blue cursor-pointer rounded-full px-5 py-3 text-xs font-bold tracking-wider uppercase"
            >
              Pass
            </button>
          )}

          <button
            type="button"
            aria-label="Merge Twins"
            onClick={toggleMergeTwins}
            className={`uno-btn flex h-12 w-12 cursor-pointer items-center justify-center rounded-full p-0 ${
              mergeTwins ? 'uno-yellow' : 'uno-cream'
            }`}
          >
            <Icon name="twins" className="h-5 w-5" />
          </button>

          <button
            type="button"
            aria-label="UNO"
            onClick={() => callUno('You')}
            className="uno-btn uno-red h-12 cursor-pointer rounded-full px-6 text-sm font-bold tracking-widest"
          >
            UNO
          </button>
        </div>
      )}
    </div>
  );
}
