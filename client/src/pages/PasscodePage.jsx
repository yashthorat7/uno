import { useCallback, useEffect, useRef, useState } from 'react';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { CodeMirrorInput } from '@/components/ui/CodeMirrorInput.jsx';
import { getPasscodeLength, submitPasscode, wakeServer } from '@/net/api.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { requestGameFullscreen } from '@/utils/fullscreen.js';
import { sanitizeCodeInput } from '@/utils/text.js';

const RESET_OVER_LEN = 8;

export function PasscodePage() {
  const setSessionToken = useProfileStore((s) => s.setSessionToken);
  const [code, setCode] = useState('');
  const [passcodeLength, setPasscodeLength] = useState(0);
  const [caretPos, setCaretPos] = useState(0);
  const inputRef = useRef(null);
  const attemptIdRef = useRef(0);
  const lastCheckedRef = useRef('');

  useEffect(() => {
    let alive = true;
    getPasscodeLength({ fresh: true }).then((len) => {
      if (alive && len) setPasscodeLength(len);
    });
    return () => {
      alive = false;
    };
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
    const maxLen = Math.max(RESET_OVER_LEN, passcodeLength || 0);
    const reset = sanitizeCodeInput(
      e.target,
      maxLen,
      (next) => {
        if (next.length !== passcodeLength) lastCheckedRef.current = '';
        setCode(next);
      },
      setCaretPos,
      { resetOnOverflow: true }
    );
    if (reset) lastCheckedRef.current = '';
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!code) return;
    if (!passcodeLength || code.length === passcodeLength) {
      lastCheckedRef.current = code;
      checkPasscode(code);
    }
  }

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
        <CodeMirrorInput
          inputRef={inputRef}
          code={code}
          caretPos={caretPos}
          onCaretChange={setCaretPos}
          onChange={handleChange}
          ariaLabel="Passcode"
          enterKeyHint="done"
          autoComplete="one-time-code"
          trackingClass="tracking-[0.1em]"
          indentInputClass={code ? 'indent-[0.1em]' : ''}
          indentMirrorClass={code ? 'pl-[0.1em]' : ''}
          wrapperClassName="relative w-[260px] sm:w-[288px] max-w-full"
          inputBoxClassName="px-5 bg-[#0E0F17] border-[#252738] shadow-[inset_0_2px_0_rgba(0,0,0,0.35),0_1px_0_rgba(255,255,255,0.04)]"
          mirrorBoxClassName="px-5"
          mirrorTextColor="text-white"
          caretBgClass="bg-white/45"
        />
      </form>
    </main>
  );
}
