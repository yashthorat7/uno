import { useEffect, useRef, useState } from 'react';
import { LIMITS, normalizeRoomCode } from '@uno/shared';
import { ChevronRightIcon } from '@/components/icons/index.js';
import { HeaderBar, PageShell } from '@/components/layout/PageShell.jsx';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { CodeMirrorInput } from '@/components/ui/CodeMirrorInput.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { Spinner } from '@/components/ui/Spinner.jsx';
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
    normalizeRoomCode(initialCode || readLastRoom()?.code || '')
  );
  const [busy, setBusy] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [caretPos, setCaretPos] = useState(() => code.length);
  const inputRef = useRef(null);

  useEffect(() => {
    setRoomError(null);
    const el = inputRef.current;
    if (el && el.value) {
      const len = el.value.length;
      el.setSelectionRange?.(len, len);
      setCaretPos(len);
    }
  }, [setRoomError]);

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
            <CodeMirrorInput
              inputRef={inputRef}
              code={code}
              caretPos={caretPos}
              onCaretChange={setCaretPos}
              onChange={handleChange}
              ariaLabel="Room Code"
              enterKeyHint="go"
              maxLength={LIMITS.ROOM_CODE_LEN}
              readOnly={busy}
              trackingClass="tracking-[0.14em]"
              indentInputClass={code ? 'indent-[0.14em]' : ''}
              indentMirrorClass={code ? 'pl-[0.14em]' : ''}
              wrapperClassName="relative flex-1 min-w-0"
              inputBoxClassName={`px-4 bg-white ${hasError ? 'border-[#E53935]' : 'border-[#E3E7F0]'}`}
              mirrorBoxClassName="px-4"
              mirrorTextColor="text-[#1E202B]"
              caretBgClass="bg-[#1E202B]/45"
            />

            <PushButton
              type="submit"
              color="green"
              disabled={busy}
              keepOpacity
              aria-label="Join Room"
              className="w-16 h-16 shrink-0"
              topClassName="w-16 !h-16"
            >
              {busy ? (
                <Spinner className="w-6 h-6 text-white" />
              ) : (
                <ChevronRightIcon className="w-6 h-6" />
              )}
            </PushButton>
          </form>
        </section>

        <div className="h-[46px] shrink-0" aria-hidden="true" />
      </PageShell>
    </div>
  );
}
