import { useState } from 'react';
import { submitPasscode } from '@/net/api.js';
import { useProfileStore } from '@/store/useProfileStore.js';

export function PasscodeScreen() {
  const setSessionToken = useProfileStore((s) => s.setSessionToken);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [shaking, setShaking] = useState(false);

  function triggerShake() {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    const result = await submitPasscode(code.trim());
    setBusy(false);
    if (result.ok && result.token) {
      setSessionToken(result.token);
      return;
    }
    setCode('');
    triggerShake();
  }

  return (
    <main className="uno-bg relative flex min-h-dvh w-full items-center justify-center p-6">
      <div className="uno-grain pointer-events-none absolute inset-0" />
      <form onSubmit={handleSubmit} className="relative w-full max-w-xs">
        <input
          type="password"
          inputMode="numeric"
          autoFocus
          disabled={busy}
          aria-label="Passcode"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onAnimationEnd={() => setShaking(false)}
          className={`uno-panel w-full rounded-2xl px-6 py-4.5 text-center text-2xl font-bold tracking-[0.35em] text-[#1D1D1F] outline-none focus:ring-4 focus:ring-[#007AFF]/25 ${
            shaking ? 'animate-comic-shake ring-4 ring-[#FF3B30]/45' : ''
          }`}
        />
      </form>
    </main>
  );
}
