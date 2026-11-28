import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from '@uno/shared';
import { ChevronRightIcon } from '@/components/Icons.jsx';
import { Loader } from '@/components/Loader.jsx';
import { HeaderBar, PageShell } from '@/components/PageShell.jsx';
import { PatternBackdrop } from '@/components/PatternBackdrop.jsx';
import { PushButton } from '@/components/PushButton.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { clearLastRoom, readLastRoom } from '@/utils/storage.js';
import { sanitizeCodeInput } from '@/utils/text.js';

export function JoinRoomPage({ initialCode = '', onBack }) {
  const name = useProfileStore((s) => s.name);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const roomError = useRoomStore((s) => s.roomError);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const setRoomError = useRoomStore((s) => s.setRoomError);

  const [code, setCode] = useState(() =>
    String(initialCode || readLastRoom()?.code || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, LIMITS.ROOM_CODE_LEN)
  );
  const [busy, setBusy] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [focused, setFocused] = useState(false);
  const [caretPos, setCaretPos] = useState(() => code.length);
  const inputRef = useRef(null);

  useEffect(() => {
    setRoomError(null);
    const el = inputRef.current;
    setFocused(document.activeElement === el);
    if (el && el.value) {
      const len = el.value.length;
      el.setSelectionRange?.(len, len);
      setCaretPos(len);
    }
  }, [setRoomError]);

  const syncCaret = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setCaretPos(start === end ? start : null);
  }, []);

  useEffect(() => {
    if (!roomError) return;
    setBusy(false);
    setHasError(true);
    if (roomError === 'Room not found') clearLastRoom(inputRef.current?.value);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [roomError]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (!e.target.closest('a, button, input') && !busy) inputRef.current?.focus();
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [busy]);

  function handleChange(e) {
    if (hasError) setHasError(false);
    if (roomError) setRoomError(null);
    sanitizeCodeInput(e.target, LIMITS.ROOM_CODE_LEN, setCode, setCaretPos);
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    if (code.length < LIMITS.ROOM_CODE_LEN) {
      setHasError(true);
      inputRef.current?.focus();
      return;
    }
    setHasError(false);
    setBusy(true);
    if (!joinRoom(code, { name, avatarConfig })) {
      setBusy(false);
      setHasError(true);
    }
  }

  const cursorIndex = caretPos ?? code.length;
  const indentInputClass = code ? 'indent-[0.14em]' : '';
  const indentMirrorClass = code ? 'pl-[0.14em]' : '';

  return (
    <div
      onMouseDown={(e) => {
        if (!e.target.closest('a, button, input') && !busy) e.preventDefault();
      }}
      className="relative w-full h-[100dvh] overflow-hidden bg-[#F6F7FB] text-[#1E202B]"
    >
      <PatternBackdrop variant="light" />

      <PageShell>
        <HeaderBar onBack={onBack} />

        <section className="flex-1 min-h-0 flex flex-col items-center justify-center">
          <form onSubmit={handleSubmit} className="w-full max-w-[276px] flex items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <input
                ref={inputRef}
                type="text"
                inputMode="text"
                enterKeyHint="go"
                maxLength={LIMITS.ROOM_CODE_LEN}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                autoFocus
                readOnly={busy}
                aria-label="Room Code"
                value={code}
                onChange={handleChange}
                onFocus={() => {
                  setFocused(true);
                  syncCaret();
                }}
                onBlur={() => setFocused(false)}
                onSelect={syncCaret}
                onKeyUp={syncCaret}
                onClick={(e) => {
                  e.stopPropagation();
                  syncCaret();
                }}
                className={`w-full h-16 px-4 rounded-[18px] bg-white border-2 ${
                  hasError ? 'border-[#E53935]' : 'border-[#E3E7F0]'
                } outline-none no-underline text-center font-medium text-[26px] sm:text-[28px] leading-none tracking-[0.14em] ${indentInputClass} uppercase text-transparent caret-transparent cursor-default select-text`}
              />

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 px-4 flex items-center justify-center overflow-hidden"
              >
                <span
                  className={`relative inline-flex items-center font-medium text-[26px] sm:text-[28px] leading-none tracking-[0.14em] ${indentMirrorClass} uppercase whitespace-pre text-[#1E202B]`}
                >
                  <span>{code.slice(0, cursorIndex)}</span>
                  {focused && caretPos !== null && (
                    <span className="relative flex items-center w-0 h-[1.08em]">
                      <span className="absolute -left-[0.75px] w-[1.5px] h-full rounded-full bg-[#1E202B]/45" />
                    </span>
                  )}
                  <span>{code.slice(cursorIndex)}</span>
                </span>
              </div>
            </div>

            {busy ? (
              <div className="w-16 h-16 shrink-0 flex items-center justify-center">
                <Loader compact />
              </div>
            ) : (
              <PushButton
                type="submit"
                color="green"
                aria-label="Join Room"
                className="w-16 h-16 shrink-0"
                topClassName="w-16 !h-16"
              >
                <ChevronRightIcon className="w-6 h-6" />
              </PushButton>
            )}
          </form>
        </section>

        <div className="h-[46px] shrink-0" aria-hidden="true" />
      </PageShell>
    </div>
  );
}
