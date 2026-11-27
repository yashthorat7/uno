import { useEffect } from 'react';
import { LIMITS, MISTAKE_MODES, SEATING_MODES, TURN_TIMEOUTS } from '@uno/shared';
import { useRoomStore } from '@/store/useRoomStore.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { FullscreenGate } from '@/ui/shared/FullscreenGate.jsx';
import { SeatList } from '@/ui/lobby/SeatList.jsx';

export function LobbyView() {
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const seats = useRoomStore((s) => s.seats);
  const myId = useRoomStore((s) => s.myId);
  const updateLiveSettings = useRoomStore((s) => s.updateLiveSettings);
  const reorderSeats = useRoomStore((s) => s.reorderSeats);
  const toggleReady = useRoomStore((s) => s.toggleReady);
  const startMatch = useRoomStore((s) => s.startMatch);

  useEffect(() => {
    const prefetch = () => import('@/game3d/engine.js');
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetch, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetch, 400);
    return () => clearTimeout(timer);
  }, []);

  if (!currentRoom) return null;

  const { code, hostId, settings } = currentRoom;
  const isHost = hostId === myId;
  const mySeat = seats.find((s) => s.id === myId);
  const allOthersReady =
    seats.length >= LIMITS.MIN_PLAYERS && seats.every((s) => s.isHost || s.ready);
  const twoDeckShoe = seats.length * settings.startingCards > LIMITS.TWO_DECK_THRESHOLD;

  return (
    <main className="uno-bg relative flex min-h-dvh w-full flex-col items-center px-4 pt-20 pb-8">
      <div className="uno-grain pointer-events-none absolute inset-0" />
      <FullscreenGate />

      <div className="relative flex w-full max-w-md flex-col gap-4">
        <div className="uno-panel flex items-center justify-between rounded-3xl px-5 py-4">
          <div className="text-2xl font-bold tracking-[0.18em] text-[#1D1D1F]">{code}</div>

          <div className="flex flex-wrap justify-end gap-2">
            <span className="uno-yellow rounded-full px-3.5 py-1 text-xs font-bold">
              {seats.length}/{settings.roomSize}
            </span>
            <span className="uno-blue rounded-full px-3.5 py-1 text-xs font-bold capitalize">
              {settings.seatingMode}
            </span>
          </div>
        </div>

        <section className="uno-panel flex flex-col gap-3 rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wider text-[#1D1D1F]/55 uppercase">
              Rules
            </span>
            {twoDeckShoe && (
              <span className="uno-yellow rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase">
                2 Decks
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!isHost}
              onClick={() =>
                updateLiveSettings({
                  mistakeMode:
                    settings.mistakeMode === MISTAKE_MODES.FREE_FORM
                      ? MISTAKE_MODES.STRICT
                      : MISTAKE_MODES.FREE_FORM
                })
              }
              className="uno-pill cursor-pointer rounded-2xl px-3 py-3 text-sm font-bold text-[#1D1D1F] disabled:cursor-default"
            >
              {settings.mistakeMode === MISTAKE_MODES.FREE_FORM ? 'Free-Form' : 'Strict'}
            </button>

            <button
              type="button"
              disabled={!isHost}
              onClick={() => {
                const idx = TURN_TIMEOUTS.indexOf(settings.turnTimeout);
                const next = TURN_TIMEOUTS[(idx + 1) % TURN_TIMEOUTS.length];
                updateLiveSettings({ turnTimeout: next });
              }}
              className="uno-pill cursor-pointer rounded-2xl px-3 py-3 text-sm font-bold text-[#1D1D1F] disabled:cursor-default"
            >
              {settings.turnTimeout === 0 ? 'Off' : `${settings.turnTimeout}s`}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="uno-pill flex items-center gap-3 rounded-2xl px-3.5 py-2">
              <span className="text-xs font-bold text-[#1D1D1F]">Cards</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    updateLiveSettings({
                      startingCards: Math.max(LIMITS.MIN_STARTING_CARDS, settings.startingCards - 1)
                    })
                  }
                  className="h-7 w-7 cursor-pointer rounded-lg bg-[#FAF7F0] text-sm font-bold text-[#1D1D1F] disabled:opacity-40"
                >
                  -
                </button>
                <span className="w-5 text-center text-sm font-bold text-[#1D1D1F]">
                  {settings.startingCards}
                </span>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    updateLiveSettings({
                      startingCards: Math.min(LIMITS.MAX_STARTING_CARDS, settings.startingCards + 1)
                    })
                  }
                  className="h-7 w-7 cursor-pointer rounded-lg bg-[#FAF7F0] text-sm font-bold text-[#1D1D1F] disabled:opacity-40"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={!isHost}
                onClick={() => updateLiveSettings({ stackDraw: !settings.stackDraw })}
                className={`uno-btn cursor-pointer rounded-2xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap ${
                  settings.stackDraw ? 'uno-green' : 'uno-cream text-[#1D1D1F]/65'
                }`}
              >
                Stack
              </button>

              <button
                type="button"
                disabled={!isHost}
                onClick={() =>
                  updateLiveSettings({ drawUntilPlayable: !settings.drawUntilPlayable })
                }
                className={`uno-btn cursor-pointer rounded-2xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap ${
                  settings.drawUntilPlayable ? 'uno-green' : 'uno-cream text-[#1D1D1F]/65'
                }`}
              >
                Auto-Draw
              </button>
            </div>
          </div>
        </section>

        <section className="uno-panel flex flex-col gap-2.5 rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wider text-[#1D1D1F]/55 uppercase">
              Seats
            </span>
            {settings.seatingMode === SEATING_MODES.MANUAL && (
              <span className="text-xs font-semibold text-[#007AFF]">Manual</span>
            )}
          </div>
          <SeatList
            seats={seats}
            manualMode={isHost && settings.seatingMode === SEATING_MODES.MANUAL}
            onReorder={reorderSeats}
          />
        </section>

        {isHost ? (
          <ComicButton
            variant="green"
            disabled={!allOthersReady}
            onClick={startMatch}
            className="w-full py-4.5 text-lg"
          >
            Start Match
          </ComicButton>
        ) : (
          <ComicButton
            variant={mySeat?.ready ? 'yellow' : 'green'}
            onClick={toggleReady}
            className="w-full py-4.5 text-lg"
          >
            {mySeat?.ready ? 'Ready' : 'Tap Ready'}
          </ComicButton>
        )}
      </div>
    </main>
  );
}
