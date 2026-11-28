import { useCallback, useEffect, useRef, useState } from 'react';
import { PatternBackdrop } from '@/components/PatternBackdrop.jsx';
import { getPasscodeLength, submitPasscode, wakeServer } from '@/net/api.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { requestGameFullscreen } from '@/utils/fullscreen.js';

const RESET_OVER_LEN = 8;

export function PasscodePage() {
  const setSessionToken = useProfileStore((s) => s.setSessionToken);
  const [code, setCode] = useState('');
  const [passcodeLength, setPasscodeLength] = useState(0);
  const [focused, setFocused] = useState(false);
  const [caretPos, setCaretPos] = useState(0);
  const inputRef = useRef(null);
  const attemptIdRef = useRef(0);
  const lastCheckedRef = useRef('');

  useEffect(() => {
    setFocused(document.activeElement === inputRef.current);
    let alive = true;
    getPasscodeLength({ fresh: true }).then((len) => {
      if (alive && len) setPasscodeLength(len);
    });
    return () => {
      alive = false;
    };
  }, []);

  const syncCaret = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setCaretPos(start === end ? start : null);
  }, []);

  const checkPasscode = useCallback(
    async (candidate) => {
      if (!candidate) return;
      const attemptId = ++attemptIdRef.current;
      let result = await submitPasscode(candidate);
      if (!result.ok && !result.reachable) {
        const awake = await wakeServer();
        if (awake) result = await submitPasscode(candidate);
      }
      if (attemptId !== attemptIdRef.current) return;
      if (result.ok && result.token) {
        setSessionToken(result.token);
      }
    },
    [setSessionToken]
  );

  useEffect(() => {
    if (passcodeLength > 0 && code.length === passcodeLength && lastCheckedRef.current !== code) {
      lastCheckedRef.current = code;
      checkPasscode(code);
    }
  }, [code, passcodeLength, checkPasscode]);

  function handleChange(e) {
    const el = e.target;
    const pos = el.selectionStart ?? el.value.length;
    const raw = el.value;
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const maxLen = Math.max(RESET_OVER_LEN, passcodeLength || 0);

    if (clean.length > maxLen) {
      lastCheckedRef.current = '';
      setCode('');
      setCaretPos(0);
      return;
    }

    if (clean.length !== passcodeLength) {
      lastCheckedRef.current = '';
    }

    if (raw !== clean) {
      const removed = raw.slice(0, pos).replace(/[A-Za-z0-9]/g, '').length;
      const nextPos = Math.max(0, pos - removed);
      setCode(clean);
      setCaretPos(nextPos);
      requestAnimationFrame(() => {
        el.setSelectionRange?.(nextPos, nextPos);
      });
      return;
    }

    setCode(clean);
    setCaretPos(pos);
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!code) return;
    if (!passcodeLength || code.length === passcodeLength) {
      lastCheckedRef.current = code;
      checkPasscode(code);
    }
  }

  const cursorIndex = caretPos ?? code.length;
  const indentInputClass = code ? 'indent-[0.1em]' : '';
  const indentMirrorClass = code ? 'pl-[0.1em]' : '';

  return (
    <main
      onMouseDown={(e) => {
        if (e.target !== inputRef.current) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target !== inputRef.current) requestGameFullscreen();
      }}
      className="relative w-full h-[100dvh] px-5 overflow-hidden flex flex-col items-center justify-center bg-[#14151F] text-white cursor-default select-none"
    >
      <PatternBackdrop variant="dark" />

      <form onSubmit={handleSubmit} className="relative z-10 flex flex-col items-center">
        <div className="relative w-[260px] sm:w-[288px] max-w-full">
          <input
            ref={inputRef}
            type="text"
            inputMode="text"
            enterKeyHint="done"
            autoComplete="one-time-code"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            autoFocus
            aria-label="Passcode"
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
            className={`w-full h-16 px-5 rounded-[18px] bg-[#0E0F17] border-2 border-[#252738] shadow-[inset_0_2px_0_rgba(0,0,0,0.35),0_1px_0_rgba(255,255,255,0.04)] outline-none no-underline text-center font-medium text-[26px] sm:text-[28px] leading-none tracking-[0.1em] ${indentInputClass} uppercase text-transparent caret-transparent cursor-default select-text`}
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 px-5 flex items-center justify-center overflow-hidden"
          >
            <span
              className={`relative inline-flex items-center font-medium text-[26px] sm:text-[28px] leading-none tracking-[0.1em] ${indentMirrorClass} uppercase whitespace-pre text-white`}
            >
              <span>{code.slice(0, cursorIndex)}</span>
              {focused && caretPos !== null && (
                <span className="relative flex items-center w-0 h-[1.08em]">
                  <span className="absolute -left-[0.75px] w-[1.5px] h-full rounded-full bg-white/45" />
                </span>
              )}
              <span>{code.slice(cursorIndex)}</span>
            </span>
          </div>
        </div>
      </form>
    </main>
  );
}
