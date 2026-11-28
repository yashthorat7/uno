import { useEffect, useRef, useState } from 'react';
import { LIMITS } from '@uno/shared';
import { ChevronRightIcon } from '@/components/Icons.jsx';
import { HeaderBar, PageShell } from '@/components/PageShell.jsx';
import { PatternBackdrop } from '@/components/PatternBackdrop.jsx';
import { PushButton } from '@/components/PushButton.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { sanitizeCodeInput } from '@/utils/text.js';

export function JoinRoomPage({ initialCode = '', onBack }) {
  const name = useProfileStore((s) => s.name);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const roomError = useRoomStore((s) => s.roomError);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const setRoomError = useRoomStore((s) => s.setRoomError);

  const [code, setCode] = useState(() =>
    String(initialCode || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, LIMITS.ROOM_CODE_LEN)
  );
  const [busy, setBusy] = useState(false);
  const [shaking, setShaking] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    setRoomError(null);
  }, [setRoomError]);

  useEffect(() => {
    if (!roomError) return;
    setBusy(false);
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [roomError]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (!e.target.closest('a, button, input') && !busy) inputRef.current?.focus();
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [busy]);

  function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    if (code.length < LIMITS.ROOM_CODE_LEN) {
      setShaking(false);
      requestAnimationFrame(() => setShaking(true));
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    if (!joinRoom(code, { name, avatarConfig })) {
      setBusy(false);
    }
  }

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#F6F7FB] text-[#1E202B]">
      <PatternBackdrop variant="light" />

      <PageShell>
        <HeaderBar onBack={onBack} />

        <section className="flex-1 min-h-0 flex flex-col items-center justify-center">
          <form onSubmit={handleSubmit} className="w-full max-w-[276px] flex items-center gap-3">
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
              onChange={(e) => sanitizeCodeInput(e.target, LIMITS.ROOM_CODE_LEN, setCode)}
              onAnimationEnd={() => setShaking(false)}
              className={`flex-1 min-w-0 h-16 px-4 rounded-[18px] bg-white border-2 border-[#E3E7F0] outline-none text-center font-medium text-[26px] sm:text-[28px] tracking-[0.14em] indent-[0.14em] uppercase text-[#1E202B] caret-[#1E202B] select-text ${
                shaking ? 'animate-comic-shake border-[#E53935]/70' : ''
              }`}
            />

            <PushButton
              type="submit"
              color="green"
              disabled={busy}
              aria-label="Join Room"
              className="w-16 shrink-0"
              topClassName="w-16 h-16"
            >
              <ChevronRightIcon className="w-6 h-6" />
            </PushButton>
          </form>
        </section>

        <div className="h-[46px] shrink-0" aria-hidden="true" />
      </PageShell>
    </div>
  );
}
