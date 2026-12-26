import { useEffect, useRef, useState } from 'react';
import { FACE_EMOTES } from '@uno/shared';
import {
  CaughtSticker,
  EmoteTriggerIcon,
  TwinSticker,
  UnoSticker
} from '@/components/icons/index.js';
import { eventBus } from '@/utils/eventBus.js';
import { tapHaptic } from '@/utils/haptics.js';

const FLOAT_EMOTE_MS = 3400;

export function ActionDrawer({
  canEmote,
  showStickers,
  allowTwins,
  unoRuleOn,
  mergeTwins,
  canTwin,
  canCallUno,
  myId,
  open,
  onToggleOpen,
  onClose,
  wrapRef,
  sendEmote,
  toggleMergeTwins,
  callUno,
  onCatch
}) {
  const [activeFloat, setActiveFloat] = useState(null);
  const emoteTimerRef = useRef(null);

  useEffect(() => {
    return () => clearTimeout(emoteTimerRef.current);
  }, []);

  function spawnFloating(kind, glyph = null) {
    clearTimeout(emoteTimerRef.current);
    const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setActiveFloat({ uid, kind, glyph });
    emoteTimerRef.current = setTimeout(() => {
      setActiveFloat((cur) => (cur?.uid === uid ? null : cur));
    }, FLOAT_EMOTE_MS);
  }

  useEffect(() => {
    return eventBus.on('game:uno', (payload) => {
      if (payload?.playerId && payload.playerId === myId) {
        spawnFloating('uno');
      }
    });
  }, [myId]);

  if (!canEmote) return null;

  return (
    <>
      {activeFloat && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed right-[max(8px,calc(env(safe-area-inset-right)-4px))] bottom-[max(58px,calc(env(safe-area-inset-bottom)+46px))] sm:right-[max(10px,calc(env(safe-area-inset-right)-4px))] sm:bottom-[max(60px,calc(env(safe-area-inset-bottom)+46px))] z-30 w-[46px] flex justify-center"
        >
          <span
            key={activeFloat.uid}
            style={{ animationDuration: `${FLOAT_EMOTE_MS}ms` }}
            className="animate-emote-rise absolute bottom-0 inline-flex items-center justify-center select-none"
          >
            {activeFloat.kind === 'uno' ? (
              <UnoSticker className="animate-emote-pop w-[60px] h-[26px] sm:w-[66px] sm:h-[29px] shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]" />
            ) : (
              <span className="animate-emote-pop text-[36px] sm:text-[40px] leading-none">
                {activeFloat.glyph}
              </span>
            )}
          </span>
        </div>
      )}

      <div
        ref={wrapRef}
        className="pointer-events-auto fixed right-[max(12px,env(safe-area-inset-right))] bottom-[max(12px,env(safe-area-inset-bottom))] sm:right-[max(14px,env(safe-area-inset-right))] sm:bottom-[max(14px,env(safe-area-inset-bottom))] z-30 w-[38px] h-[38px]"
      >
        <div
          className={`hud-glass act-shell ${showStickers ? '' : 'emote-only '}${
            open ? 'open' : ''
          }`}
        >
          <div
            className={`absolute bottom-0 right-0 ${
              showStickers
                ? 'w-[144px] h-[314px] flex flex-col justify-between mland:w-[272px] mland:h-[172px] mland:grid mland:grid-cols-[132px_1fr] mland:grid-rows-[1fr_36px] mland:items-center'
                : 'w-[144px] h-[144px] flex flex-col justify-between'
            }`}
          >
            <div
              className={`act-reveal grid grid-cols-3 gap-1 px-1.5 pt-2 mland:pt-1.5 ${
                showStickers ? 'mland:col-start-2 mland:row-start-1 mland:self-start' : ''
              }`}
            >
              {FACE_EMOTES.map((face) => (
                <button
                  key={face.id}
                  type="button"
                  aria-label={face.id}
                  onClick={() => {
                    tapHaptic(6);
                    sendEmote({ type: 'face', id: face.id, glyph: face.glyph });
                    spawnFloating('emote', face.glyph);
                    onClose();
                  }}
                  className="h-7 rounded-[9px] bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform"
                >
                  <span aria-hidden="true" className="text-[19px] leading-none select-none">
                    {face.glyph}
                  </span>
                </button>
              ))}
            </div>

            {showStickers && (
              <div className="act-reveal flex flex-col gap-1 px-1.5 mland:col-start-1 mland:row-span-2 mland:pl-2 mland:pr-1">
                {allowTwins && (
                  <button
                    type="button"
                    aria-label="Twin"
                    aria-pressed={mergeTwins}
                    onClick={() => {
                      if (!canTwin && !mergeTwins) return;
                      toggleMergeTwins();
                      onClose();
                    }}
                    className="sticker-btn w-full h-[52px] mland:h-[50px] flex items-center justify-center cursor-pointer"
                  >
                    <TwinSticker className="w-full h-full" />
                  </button>
                )}

                {unoRuleOn && (
                  <>
                    <button
                      type="button"
                      aria-label="Caught"
                      onClick={() => {
                        tapHaptic(8);
                        onClose();
                        onCatch?.();
                      }}
                      className="sticker-btn w-full h-[52px] mland:h-[50px] flex items-center justify-center cursor-pointer"
                    >
                      <CaughtSticker className="w-full h-full" />
                    </button>

                    <button
                      type="button"
                      aria-label="UNO"
                      onClick={() => {
                        if (!canCallUno) return;
                        callUno();
                        onClose();
                      }}
                      className="sticker-btn w-full h-[52px] mland:h-[50px] flex items-center justify-center cursor-pointer"
                    >
                      <UnoSticker className="w-full h-full" />
                    </button>
                  </>
                )}
              </div>
            )}

            <div
              className={`flex items-center justify-end h-9 shrink-0 ${
                showStickers ? 'mland:col-start-2 mland:row-start-2' : ''
              }`}
            >
              <button
                type="button"
                aria-label="Emotes"
                aria-expanded={open}
                onClick={() => {
                  tapHaptic(6);
                  onToggleOpen();
                }}
                className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform text-white/90"
              >
                <EmoteTriggerIcon />
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
