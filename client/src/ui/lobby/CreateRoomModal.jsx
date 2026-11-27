import { useState } from 'react';
import {
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  MISTAKE_MODES,
  SEATING_MODES,
  TURN_TIMEOUTS
} from '@uno/shared';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { Icon } from '@/ui/shared/Icon.jsx';

export function CreateRoomModal({ onClose }) {
  const name = useProfileStore((s) => s.name);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const createRoom = useRoomStore((s) => s.createRoom);

  const [roomSize, setRoomSize] = useState(DEFAULT_ROOM_SETTINGS.roomSize);
  const [seatingMode, setSeatingMode] = useState(DEFAULT_ROOM_SETTINGS.seatingMode);
  const [startingCards, setStartingCards] = useState(DEFAULT_ROOM_SETTINGS.startingCards);
  const [turnTimeout, setTurnTimeout] = useState(DEFAULT_ROOM_SETTINGS.turnTimeout);
  const [mistakeMode, setMistakeMode] = useState(DEFAULT_ROOM_SETTINGS.mistakeMode);
  const [stackDraw, setStackDraw] = useState(DEFAULT_ROOM_SETTINGS.stackDraw);
  const [drawUntilPlayable, setDrawUntilPlayable] = useState(
    DEFAULT_ROOM_SETTINGS.drawUntilPlayable
  );

  const twoDeckShoe = roomSize * startingCards > LIMITS.TWO_DECK_THRESHOLD;

  function handleCreate() {
    createRoom(
      {
        roomSize,
        seatingMode,
        startingCards,
        turnTimeout,
        mistakeMode,
        stackDraw,
        drawUntilPlayable
      },
      { name, avatarConfig }
    );
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Make Room"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D1D1F]/25 p-4 backdrop-blur-sm"
    >
      <div className="uno-panel animate-comic-pop max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight text-[#1D1D1F]">Make Room</h2>
          <ComicButton
            variant="cream"
            onClick={onClose}
            aria-label="Close"
            className="h-10 w-10 rounded-full p-0"
          >
            <Icon name="close" className="h-5 w-5" />
          </ComicButton>
        </div>

        <div className="flex flex-col gap-4">
          <div className="uno-pill flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="text-base font-bold text-[#1D1D1F]">Players</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setRoomSize((v) => Math.max(LIMITS.MIN_PLAYERS, v - 1))}
                className="uno-pill h-9 w-9 cursor-pointer rounded-xl text-base font-bold text-[#1D1D1F]"
              >
                -
              </button>
              <span className="w-6 text-center text-base font-bold text-[#1D1D1F]">{roomSize}</span>
              <button
                type="button"
                onClick={() => setRoomSize((v) => Math.min(LIMITS.MAX_PLAYERS, v + 1))}
                className="uno-pill h-9 w-9 cursor-pointer rounded-xl text-base font-bold text-[#1D1D1F]"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-wider text-[#1D1D1F]/55 uppercase">
              Seating
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: SEATING_MODES.RANDOMIZED, label: 'Random' },
                { id: SEATING_MODES.MANUAL, label: 'Manual' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSeatingMode(opt.id)}
                  className={`uno-btn cursor-pointer rounded-2xl py-3 text-sm font-bold ${
                    seatingMode === opt.id ? 'uno-blue' : 'uno-cream'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="uno-pill flex items-center justify-between rounded-2xl px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-[#1D1D1F]">Cards</span>
              {twoDeckShoe && (
                <span className="uno-yellow rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase">
                  2 Decks
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStartingCards((v) => Math.max(LIMITS.MIN_STARTING_CARDS, v - 1))}
                className="uno-pill h-9 w-9 cursor-pointer rounded-xl text-base font-bold text-[#1D1D1F]"
              >
                -
              </button>
              <span className="w-6 text-center text-base font-bold text-[#1D1D1F]">
                {startingCards}
              </span>
              <button
                type="button"
                onClick={() => setStartingCards((v) => Math.min(LIMITS.MAX_STARTING_CARDS, v + 1))}
                className="uno-pill h-9 w-9 cursor-pointer rounded-xl text-base font-bold text-[#1D1D1F]"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-wider text-[#1D1D1F]/55 uppercase">
              Turn Timer
            </span>
            <div className="grid grid-cols-4 gap-2">
              {TURN_TIMEOUTS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setTurnTimeout(sec)}
                  className={`uno-btn cursor-pointer rounded-2xl py-2.5 text-sm font-bold ${
                    turnTimeout === sec ? 'uno-yellow' : 'uno-cream'
                  }`}
                >
                  {sec === 0 ? 'Off' : `${sec}s`}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-wider text-[#1D1D1F]/55 uppercase">
              Mistake Rule
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: MISTAKE_MODES.FREE_FORM, label: 'Free-Form' },
                { id: MISTAKE_MODES.STRICT, label: 'Strict' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMistakeMode(opt.id)}
                  className={`uno-btn cursor-pointer rounded-2xl py-3 text-sm font-bold ${
                    mistakeMode === opt.id ? 'uno-red' : 'uno-cream'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setStackDraw((v) => !v)}
              className={`uno-btn cursor-pointer rounded-2xl px-3 py-3 text-xs font-bold ${
                stackDraw ? 'uno-green' : 'uno-cream text-[#1D1D1F]/70'
              }`}
            >
              Stack +2 / +4
            </button>
            <button
              type="button"
              onClick={() => setDrawUntilPlayable((v) => !v)}
              className={`uno-btn cursor-pointer rounded-2xl px-3 py-3 text-xs font-bold ${
                drawUntilPlayable ? 'uno-green' : 'uno-cream text-[#1D1D1F]/70'
              }`}
            >
              Draw Until Playable
            </button>
          </div>

          <ComicButton
            variant="yellow"
            onClick={handleCreate}
            className="mt-1 w-full py-4 text-base"
          >
            Open Lobby
          </ComicButton>
        </div>
      </div>
    </div>
  );
}
