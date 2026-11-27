import { useState } from 'react';
import { GRAPHICS_MODES } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { Icon } from '@/ui/shared/Icon.jsx';

const RING_CIRCUMFERENCE = 2 * Math.PI * 25;

export function GameHud({ onOpenHistory, onToggleEmotes }) {
  const hand = useGameStore((s) => s.hand);
  const turnSeatId = useGameStore((s) => s.turnSeatId);
  const turnSecondsLeft = useGameStore((s) => s.turnSecondsLeft);
  const turnLimit = useGameStore((s) => s.turnLimit);
  const hasDrawn = useGameStore((s) => s.hasDrawn);
  const mergeTwins = useGameStore((s) => s.mergeTwins);
  const podium = useGameStore((s) => s.podium);
  const over = useGameStore((s) => s.over);
  const passTurn = useGameStore((s) => s.passTurn);
  const toggleMergeTwins = useGameStore((s) => s.toggleMergeTwins);
  const callUno = useGameStore((s) => s.callUno);

  const myId = useRoomStore((s) => s.myId);
  const settings = useProfileStore((s) => s.settings);
  const updateSettings = useProfileStore((s) => s.updateSettings);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const [menuOpen, setMenuOpen] = useState(false);

  const ratio = turnLimit ? Math.max(0, Math.min(1, turnSecondsLeft / turnLimit)) : 1;
  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
  const isMyTurn = turnSeatId === myId && !over && podium.length === 0;
  const spectating = over || podium.length > 0 || hand.length === 0;

  function cycleGraphics() {
    const idx = GRAPHICS_MODES.indexOf(settings.graphics);
    updateSettings({ graphics: GRAPHICS_MODES[(idx + 1) % GRAPHICS_MODES.length] });
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      <div className="pointer-events-auto fixed top-3 right-3 flex flex-col items-end gap-2">
        <div className="relative flex h-[52px] w-[52px] items-center justify-center">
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
              stroke="rgba(255,232,200,0.16)"
              strokeWidth="3"
            />
            <circle
              cx="28"
              cy="28"
              r="25"
              fill="none"
              stroke={turnSecondsLeft <= 5 ? '#FF3B30' : '#fde68a'}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <button
            type="button"
            aria-label="Settings"
            onClick={() => setMenuOpen((v) => !v)}
            className="hud-glass flex h-11 w-11 cursor-pointer items-center justify-center rounded-full"
          >
            <Icon name="settings" className="h-5 w-5" />
          </button>
        </div>

        {menuOpen && (
          <div className="hud-glass animate-comic-pop grid grid-cols-3 gap-1.5 rounded-2xl p-1.5">
            <button
              type="button"
              aria-label="Discard History"
              onClick={() => {
                setMenuOpen(false);
                onOpenHistory();
              }}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl hover:bg-white/10"
            >
              <Icon name="history" className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              aria-label="Gyro"
              onClick={() => updateSettings({ gyro: !settings.gyro })}
              className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl ${
                settings.gyro ? 'bg-amber-200/25 text-amber-200' : 'hover:bg-white/10'
              }`}
            >
              <Icon name="gyro" className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              aria-label="Sound"
              onClick={() => updateSettings({ sfx: !settings.sfx })}
              className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl ${
                settings.sfx ? 'text-emerald-300 hover:bg-white/10' : 'opacity-50 hover:bg-white/10'
              }`}
            >
              <Icon name={settings.sfx ? 'sound-on' : 'sound-off'} className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              aria-label="Recenter"
              onClick={() => {
                eventBus.emit('game:recenter');
                setMenuOpen(false);
              }}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl hover:bg-white/10"
            >
              <Icon name="recenter" className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              aria-label="Graphics Quality"
              onClick={cycleGraphics}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[10px] font-bold uppercase hover:bg-white/10"
            >
              {settings.graphics}
            </button>

            <button
              type="button"
              aria-label="Leave Room"
              onClick={leaveRoom}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-rose-300 hover:bg-white/10"
            >
              <Icon name="logout" className="h-4.5 w-4.5" />
            </button>
          </div>
        )}
      </div>

      {!spectating && (
        <div className="pointer-events-auto fixed right-3.5 bottom-3.5 flex items-center gap-2">
          {hasDrawn && isMyTurn && (
            <button
              type="button"
              onClick={passTurn}
              className="hud-glass h-11 cursor-pointer rounded-full px-4 text-xs font-bold tracking-wider uppercase"
            >
              Pass
            </button>
          )}

          <button
            type="button"
            aria-label="Emotes"
            onClick={onToggleEmotes}
            className="hud-glass flex h-11 w-11 cursor-pointer items-center justify-center rounded-full"
          >
            <Icon name="emote" className="h-5 w-5" />
          </button>

          <button
            type="button"
            aria-label="Merge Twins"
            onClick={toggleMergeTwins}
            className={`hud-glass flex h-11 w-11 cursor-pointer items-center justify-center rounded-full ${
              mergeTwins ? 'bg-amber-300/30 text-amber-200 ring-1 ring-amber-200/60' : ''
            }`}
          >
            <Icon name="twins" className="h-5 w-5" />
          </button>

          <button
            type="button"
            aria-label="UNO"
            onClick={callUno}
            className="hud-glass h-11 cursor-pointer rounded-full px-5 text-xs font-black tracking-widest"
          >
            UNO
          </button>
        </div>
      )}
    </div>
  );
}
