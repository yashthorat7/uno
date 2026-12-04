import { useEffect, useRef, useState } from 'react';
import { GRAPHICS_MODES } from '@uno/shared';
import {
  FullscreenIcon,
  GraphicsIcon,
  GyroIcon,
  LeaveIcon,
  RecenterIcon,
  ResetIcon,
  SettingsIcon,
  SfxIcon
} from '@/components/icons/index.js';
import { disconnectSocket } from '@/net/socket.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { isFullscreen, subscribeFullscreen, toggleGameFullscreen } from '@/utils/fullscreen.js';
import { requestGyroPermission } from '@/utils/gyro.js';
import { tapHaptic } from '@/utils/haptics.js';
import { clearAllStorage } from '@/utils/storage.js';

const TURN_C = 2 * Math.PI * 22.5;

export function QuickSettings({
  variant = 'light',
  inGame = false,
  turnTimer = null,
  onLeave = null
}) {
  const settings = useProfileStore((s) => s.settings);
  const updateSettings = useProfileStore((s) => s.updateSettings);

  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(() => isFullscreen());
  const [gyroBlocked, setGyroBlocked] = useState(false);
  const wrapRef = useRef(null);
  const gyroTimerRef = useRef(null);
  const isGlass = variant === 'glass';

  useEffect(() => () => clearTimeout(gyroTimerRef.current), []);

  useEffect(() => subscribeFullscreen(() => setFull(isFullscreen())), []);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const gfxIdx = Math.max(0, GRAPHICS_MODES.indexOf(settings.graphics));
  const showTurnRing = Boolean(turnTimer?.active && !open);
  const turnOffset = turnTimer ? TURN_C * (1 - Math.max(0, Math.min(1, turnTimer.ratio))) : 0;

  async function handleResetAll() {
    tapHaptic(10);
    setOpen(false);
    disconnectSocket();
    useRoomStore.getState().clearCurrentRoom();
    useGameStore.getState().clearMatch();
    await Promise.race([clearAllStorage(), new Promise((r) => setTimeout(r, 150))]);
    useProfileStore.setState({ sessionToken: null });
    window.location.reload();
  }

  return (
    <div
      ref={wrapRef}
      className={
        isGlass
          ? 'fixed top-[max(12px,env(safe-area-inset-top))] right-[max(12px,env(safe-area-inset-right))] sm:top-[max(14px,env(safe-area-inset-top))] sm:right-[max(14px,env(safe-area-inset-right))] z-30 w-[38px] h-[38px]'
          : 'relative w-[46px] h-[46px] shrink-0'
      }
    >
      {isGlass && turnTimer && (
        <svg
          viewBox="0 0 50 50"
          aria-hidden="true"
          style={
            turnTimer.isMyTurn
              ? {
                  filter: turnTimer.urgent
                    ? 'drop-shadow(0 0 5px rgba(255, 59, 48, 0.55))'
                    : 'drop-shadow(0 0 4px rgba(247, 181, 0, 0.45))'
                }
              : undefined
          }
          className={`pointer-events-none absolute -top-[6px] -right-[6px] w-[50px] h-[50px] -rotate-90 transition-opacity duration-200 z-20 ${
            showTurnRing ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <circle
            cx="25"
            cy="25"
            r="22.5"
            fill="none"
            stroke="rgba(16, 18, 28, 0.28)"
            strokeWidth="2.6"
          />
          <circle
            cx="25"
            cy="25"
            r="22.5"
            fill="none"
            stroke={
              turnTimer.urgent
                ? '#FF3B30'
                : turnTimer.isMyTurn === false
                  ? 'rgba(255,255,255,0.78)'
                  : '#F7B500'
            }
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray={TURN_C.toFixed(2)}
            strokeDashoffset={turnOffset.toFixed(2)}
          />
        </svg>
      )}

      <div
        className={`${
          isGlass ? 'hud-glass qs-glass-shell' : 'qs-light-shell'
        } ${open ? 'open' : ''}`}
      >
        <div
          className={`absolute flex flex-col justify-between ${
            isGlass
              ? 'top-0 right-0 w-[134px] h-[160px] pb-[3px]'
              : 'top-[3px] right-[3px] w-[184px] h-[136px]'
          }`}
        >
          <div className={`flex items-center justify-between ${isGlass ? 'h-9 pl-[3px]' : ''}`}>
            <button
              type="button"
              aria-label="SFX"
              onClick={() => {
                tapHaptic(6);
                updateSettings({ sfx: !settings.sfx });
              }}
              className={`qs-reveal flex shrink-0 items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors duration-150 ${
                isGlass ? 'w-[30px] h-[30px] rounded-[9px]' : 'w-9 h-9 rounded-[11px]'
              } ${
                settings.sfx
                  ? 'bg-[#F7B500] text-[#1E202B]'
                  : isGlass
                    ? 'bg-white/10 text-white/50'
                    : 'bg-[#F2F4F9] text-[#1E202B]/45'
              }`}
            >
              <SfxIcon muted={!settings.sfx} className={isGlass ? 'w-4 h-4' : 'w-5 h-5'} />
            </button>

            <button
              type="button"
              aria-label="Fullscreen"
              onClick={() => {
                tapHaptic(6);
                toggleGameFullscreen();
              }}
              className={`qs-reveal flex shrink-0 items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors duration-150 ${
                isGlass ? 'w-[30px] h-[30px] rounded-[9px]' : 'w-9 h-9 rounded-[11px]'
              } ${
                full
                  ? 'bg-[#F7B500] text-[#1E202B]'
                  : isGlass
                    ? 'bg-white/10 text-white/80'
                    : 'bg-[#F2F4F9] text-[#1E202B]/70'
              }`}
            >
              <FullscreenIcon exit={full} className={isGlass ? 'w-4 h-4' : 'w-5 h-5'} />
            </button>

            {!inGame && (
              <button
                type="button"
                aria-label="Reset"
                onClick={handleResetAll}
                className="qs-reveal flex shrink-0 items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors duration-150 w-9 h-9 rounded-[11px] bg-[#F2F4F9] text-[#1E202B]/70"
              >
                <ResetIcon className="w-5 h-5" />
              </button>
            )}

            <button
              type="button"
              aria-label="Settings"
              aria-expanded={open}
              onClick={() => {
                tapHaptic(6);
                setOpen((v) => !v);
              }}
              className={`shrink-0 flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform ${
                isGlass
                  ? 'w-9 h-9 rounded-full text-white/90'
                  : 'w-9 h-9 rounded-[11px] bg-white text-[#1E202B]'
              }`}
            >
              <SettingsIcon
                className={`${isGlass ? 'w-4 h-4' : 'w-5 h-5'} transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  open ? 'rotate-45' : ''
                }`}
              />
            </button>
          </div>

          <div
            className={`qs-reveal flex items-center justify-between ${
              isGlass
                ? 'mx-[3px] h-[34px] rounded-[9px] bg-white/[0.06] pl-2.5 pr-1'
                : 'h-10 rounded-[11px] bg-[#F2F4F9] pl-3 pr-1'
            }`}
          >
            <span
              className={`text-[14px] font-medium ${
                gyroBlocked
                  ? 'text-[#FF4B4B]'
                  : isGlass
                    ? 'text-white/90'
                    : 'text-[#1E202B]'
              }`}
            >
              {gyroBlocked ? 'Blocked' : 'Gyro'}
            </span>
            <button
              type="button"
              aria-label="Gyro"
              onClick={async () => {
                tapHaptic(6);
                if (settings.gyro) {
                  updateSettings({ gyro: false });
                  return;
                }
                const ok = await requestGyroPermission();
                updateSettings({ gyro: ok });
                if (!ok) {
                  setGyroBlocked(true);
                  clearTimeout(gyroTimerRef.current);
                  gyroTimerRef.current = setTimeout(() => setGyroBlocked(false), 1800);
                }
              }}
              className={`shrink-0 flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors duration-150 ${
                isGlass ? 'w-7 h-[26px] rounded-[7px]' : 'w-9 h-8 rounded-[9px]'
              } ${
                settings.gyro
                  ? 'bg-[#F7B500] text-[#1E202B]'
                  : isGlass
                    ? 'bg-white/10 text-white/50'
                    : 'bg-white text-[#1E202B]/45'
              }`}
            >
              <GyroIcon className={isGlass ? 'w-4 h-4' : 'w-5 h-5'} />
            </button>
          </div>

          <div
            className={`qs-reveal relative grid grid-cols-3 p-1 ${
              isGlass
                ? 'mx-[3px] h-[34px] rounded-[9px] bg-white/[0.06]'
                : 'h-10 rounded-[11px] bg-[#F2F4F9]'
            }`}
          >
            <span
              aria-hidden="true"
              style={{ transform: `translate3d(${gfxIdx * 100}%,0,0)` }}
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] bg-[#F7B500] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isGlass ? 'rounded-[7px]' : 'rounded-[8px]'
              }`}
            />
            {GRAPHICS_MODES.map((mode) => {
              const active = settings.graphics === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-label={mode}
                  onClick={() => {
                    tapHaptic(6);
                    updateSettings({ graphics: mode });
                  }}
                  className={`relative z-10 flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors duration-150 ${
                    active ? 'text-[#1E202B]' : isGlass ? 'text-white/50' : 'text-[#1E202B]/45'
                  }`}
                >
                  <GraphicsIcon
                    mode={mode}
                    className={isGlass ? 'w-[14px] h-[14px]' : 'w-[18px] h-[18px]'}
                  />
                </button>
              );
            })}
          </div>

          {inGame && (
            <div className="qs-reveal mx-[3px] grid grid-cols-2 gap-1">
              <button
                type="button"
                aria-label="Recenter"
                onClick={() => {
                  tapHaptic(6);
                  eventBus.emit('game:recenter');
                  setOpen(false);
                }}
                className="h-8 rounded-[9px] bg-white/[0.08] text-white/85 flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform"
              >
                <RecenterIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                aria-label="Leave"
                onClick={() => {
                  tapHaptic(8);
                  onLeave?.();
                }}
                className="h-8 rounded-[9px] bg-white/[0.08] text-white/85 flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform"
              >
                <LeaveIcon className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
