import { useEffect, useRef, useState } from 'react';
import { Loader } from '@/components/Loader.jsx';
import { PatternBackdrop } from '@/components/PatternBackdrop.jsx';
import { submitPasscode, wakeServer } from '@/net/api.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { sanitizeCodeInput } from '@/utils/text.js';

export function PasscodePage() {
  const setSessionToken = useProfileStore((s) => s.setSessionToken);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [shaking, setShaking] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (e.target !== inputRef.current && !busy) inputRef.current?.focus();
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [busy]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy || !code) return;
    setBusy(true);
    let result = await submitPasscode(code);
    if (!result.ok) {
      const awake = await wakeServer();
      if (awake) result = await submitPasscode(code);
    }
    setBusy(false);
    if (result.ok && result.token) {
      setSessionToken(result.token);
      return;
    }
    setCode('');
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <main className="relative w-full h-[100dvh] px-5 overflow-hidden flex flex-col items-center justify-center bg-[#14151F] text-white">
      <PatternBackdrop variant="dark" />

      <form onSubmit={handleSubmit} className="relative z-10 flex flex-col items-center gap-5">
        <input
          ref={inputRef}
          type="text"
          inputMode="text"
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus
          readOnly={busy}
          aria-label="Passcode"
          value={code}
          onChange={(e) => sanitizeCodeInput(e.target, 12, setCode)}
          onAnimationEnd={() => setShaking(false)}
          className={`w-[260px] sm:w-[288px] max-w-full h-16 px-5 rounded-[18px] bg-[#0E0F17] border-2 border-[#252738] shadow-[inset_0_2px_0_rgba(0,0,0,0.35),0_1px_0_rgba(255,255,255,0.04)] outline-none text-center font-medium text-[26px] sm:text-[28px] tracking-[0.1em] indent-[0.1em] uppercase text-white caret-white select-text ${
            shaking ? 'animate-comic-shake border-[#E53935]/70' : ''
          }`}
        />

        {busy && <Loader className="h-7" />}
      </form>
    </main>
  );
}
