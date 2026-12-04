import { useCallback, useEffect, useRef, useState } from 'react';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { CodeMirrorInput } from '@/components/ui/CodeMirrorInput.jsx';
import { getPasscodeLength, getPasscodeStatus, submitPasscode, wakeServer } from '@/net/api.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { requestGameFullscreen } from '@/utils/fullscreen.js';
import { readStorage, removeStorage, writeStorage } from '@/utils/storage.js';
import { sanitizeCodeInput } from '@/utils/text.js';

const RESET_OVER_LEN = 8;
const FREE_ATTEMPTS = 3;
const RATE_LIMIT_DELAYS_MS = [10_000, 20_000, 30_000, 15 * 60_000, 20 * 60_000];
const RATE_LIMIT_KEY = 'passcodeRateLimit';

function readSavedRateLimit() {
  const saved = readStorage(RATE_LIMIT_KEY, null);
  const failures = Number(saved?.failures) > 0 ? Number(saved.failures) : 0;
  const blockedUntil = Number(saved?.blockedUntil) > Date.now() ? Number(saved.blockedUntil) : 0;
  return { failures, blockedUntil };
}

export function PasscodePage() {
  const setSessionToken = useProfileStore((s) => s.setSessionToken);
  const [code, setCode] = useState('');
  const [passcodeLength, setPasscodeLength] = useState(0);
  const [caretPos, setCaretPos] = useState(0);
  const [blockedUntil, setBlockedUntil] = useState(() => readSavedRateLimit().blockedUntil);
  const inputRef = useRef(null);
  const attemptIdRef = useRef(0);
  const lastCheckedRef = useRef('');
  const failuresRef = useRef(readSavedRateLimit().failures);

  const isRateLimited = blockedUntil > Date.now();

  useEffect(() => {
    let alive = true;
    getPasscodeLength({ fresh: true }).then((len) => {
      if (alive && len) setPasscodeLength(len);
    });
    getPasscodeStatus().then((status) => {
      if (!alive || !status.blocked || !status.retryAfterMs) return;
      const until = Date.now() + status.retryAfterMs;
      setBlockedUntil((prev) => {
        const next = Math.max(prev, until);
        writeStorage(RATE_LIMIT_KEY, { failures: failuresRef.current, blockedUntil: next });
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!blockedUntil) return;
    const remaining = blockedUntil - Date.now();
    if (remaining <= 0) {
      setBlockedUntil(0);
      writeStorage(RATE_LIMIT_KEY, { failures: failuresRef.current, blockedUntil: 0 });
      return;
    }
    const timer = setTimeout(() => {
      setBlockedUntil(0);
      writeStorage(RATE_LIMIT_KEY, { failures: failuresRef.current, blockedUntil: 0 });
    }, remaining);
    return () => clearTimeout(timer);
  }, [blockedUntil]);

  const checkPasscode = useCallback(
    async (candidate) => {
      if (!candidate || blockedUntil > Date.now()) return;
      const attemptId = ++attemptIdRef.current;
      let result = await submitPasscode(candidate);
      if (!result.ok && !result.reachable) {
        const awake = await wakeServer();
        if (awake) result = await submitPasscode(candidate);
      }
      if (attemptId !== attemptIdRef.current) return;
      if (result.ok && result.token) {
        failuresRef.current = 0;
        removeStorage(RATE_LIMIT_KEY);
        setSessionToken(result.token);
        return;
      }
      if (result.reachable) {
        const failures = failuresRef.current + 1;
        failuresRef.current = failures;
        let localDelayMs = 0;
        if (failures > FREE_ATTEMPTS) {
          const idx = Math.min(failures - FREE_ATTEMPTS - 1, RATE_LIMIT_DELAYS_MS.length - 1);
          localDelayMs = RATE_LIMIT_DELAYS_MS[idx];
        }
        const delayMs = Math.max(
          result.retryAfterMs || 0,
          localDelayMs,
          result.rateLimited ? RATE_LIMIT_DELAYS_MS[0] : 0
        );
        const nextUntil = delayMs > 0 ? Date.now() + delayMs : 0;
        writeStorage(RATE_LIMIT_KEY, { failures, blockedUntil: nextUntil });
        if (nextUntil > 0) setBlockedUntil(nextUntil);
      }
    },
    [blockedUntil, setSessionToken]
  );

  useEffect(() => {
    if (isRateLimited) return;
    if (passcodeLength > 0 && code.length === passcodeLength && lastCheckedRef.current !== code) {
      lastCheckedRef.current = code;
      checkPasscode(code);
    }
  }, [code, passcodeLength, isRateLimited, checkPasscode]);

  function handleChange(e) {
    if (isRateLimited) return;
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
    if (!code || isRateLimited) return;
    if (!passcodeLength || code.length === passcodeLength) {
      lastCheckedRef.current = code;
      checkPasscode(code);
    }
  }

  return (
    <main
      onMouseDown={(e) => {
        if (isRateLimited || e.target !== inputRef.current) e.preventDefault();
      }}
      onClick={(e) => {
        if (isRateLimited || e.target !== inputRef.current) requestGameFullscreen();
      }}
      className="relative w-full h-[100dvh] pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] py-[max(1rem,env(safe-area-inset-top))] overflow-hidden flex flex-col items-center justify-center bg-[#14151F] text-white cursor-default select-none"
    >
      <PatternBackdrop variant="dark" />

      <form onSubmit={handleSubmit} className="relative z-10 flex flex-col items-center">
        <CodeMirrorInput
          inputRef={inputRef}
          code={code}
          caretPos={caretPos}
          onCaretChange={setCaretPos}
          onChange={handleChange}
          locked={isRateLimited}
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
