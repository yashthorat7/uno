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
import { tapHaptic } from '@/utils/haptics.js';
import { clearLastRoom } from '@/utils/storage.js';
import { sanitizeCodeInput } from '@/utils/text.js';

export function JoinRoomPage({ initialCode = '', onBack }) {
  const name = useProfileStore((s) => s.name);
  const nameVersion = useProfileStore((s) => s.nameVersion);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const roomError = useRoomStore((s) => s.roomError);
  const recentRooms = useRoomStore((s) => s.recentRooms);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const joinRecentRoom = useRoomStore((s) => s.joinRecentRoom);
  const setRoomError = useRoomStore((s) => s.setRoomError);

  const [code, setCode] = useState(() => normalizeRoomCode(initialCode || ''));
  const [busy, setBusy] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [joiningRecent, setJoiningRecent] = useState(null);
  const [lockedRooms, setLockedRooms] = useState({});
  const [caretPos, setCaretPos] = useState(() => code.length);
  const inputRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setRoomError(null);
    const el = inputRef.current;
    if (el && el.value) {
      const len = el.value.length;
      el.setSelectionRange?.(len, len);
      setCaretPos(len);
    }
    if (useRoomStore.getState().recentRooms.length === 0) {
      void useRoomStore.getState().fetchRecentRooms();
    }
  }, [setRoomError]);

  useEffect(() => {
    setLockedRooms((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [lockedCode, lockedKind] of Object.entries(prev)) {
        const room = recentRooms.find((r) => r.code === lockedCode);
        if (!room) continue;
        const stillLocked =
          (lockedKind === 'playing' && room.status === 'playing') ||
          (lockedKind === 'full' && room.status === 'lobby' && room.playerCount >= room.roomSize);
        if (!stillLocked) {
          delete next[lockedCode];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [recentRooms]);

  useEffect(() => {
    if (!roomError) return;
    setBusy(false);
    if (roomError === 'Room not found') {
      clearLastRoom(inputRef.current?.value);
    }
    if (code) setHasError(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [roomError, code]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (!e.target.closest('a, button, input') && !busy && !joiningRecent) {
        inputRef.current?.focus();
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [busy, joiningRecent]);

  function handleChange(e) {
    if (hasError) setHasError(false);
    if (roomError) setRoomError(null);
    sanitizeCodeInput(e.target, LIMITS.ROOM_CODE_LEN, setCode, setCaretPos);
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (busy || joiningRecent) return;
    if (code.length < LIMITS.ROOM_CODE_LEN) {
      setHasError(true);
      inputRef.current?.focus();
      return;
    }
    setHasError(false);
    setBusy(true);
    if (!joinRoom(code, { name, nameVersion, avatarConfig })) {
      setBusy(false);
      setHasError(true);
    }
  }

  async function handleRecentClick(room) {
    if (busy || joiningRecent || lockedRooms[room.code]) return;
    tapHaptic(8);
    setHasError(false);
    setRoomError(null);
    setJoiningRecent({ code: room.code, status: room.status });
    const res = await joinRecentRoom(room.code, { name, nameVersion, avatarConfig });
    if (!mountedRef.current) return;
    setJoiningRecent(null);
    if (res?.ok) return;
    if (res?.error === 'Match in progress') {
      setLockedRooms((prev) => ({ ...prev, [room.code]: 'playing' }));
    } else if (res?.error === 'Room full') {
      setLockedRooms((prev) => ({ ...prev, [room.code]: 'full' }));
    } else if (res?.error === 'Room not found') {
      setLockedRooms((prev) => ({ ...prev, [room.code]: 'missing' }));
      void useRoomStore.getState().fetchRecentRooms();
    }
  }

  const visibleRooms = recentRooms.slice(0, LIMITS.RECENT_ROOMS_LIMIT);

  return (
    <div
      onMouseDown={(e) => {
        if (!e.target.closest('a, button, input') && !busy && !joiningRecent) e.preventDefault();
      }}
      className="relative w-full h-[100dvh] overflow-hidden bg-[#F6F7FB] text-[#1E202B]"
    >
      <PatternBackdrop />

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

        <div className="shrink-0 min-h-[46px] mland:min-h-9 flex items-end justify-center">
          {visibleRooms.length > 0 && (
            <div className="max-w-[276px] w-full flex flex-col gap-2 mland:grid mland:grid-cols-3 mland:max-w-[420px]">
              {visibleRooms.map((room) => {
                const isLocked = Boolean(lockedRooms[room.code]);
                const isJoining = joiningRecent?.code === room.code;
                const isSlowJoining = isJoining && joiningRecent.status !== 'playing';
                const isDisabled = isLocked || busy || Boolean(joiningRecent);
                const indicatorClass = isLocked
                  ? 'bg-[#9CA3AF]/55'
                  : room.status === 'empty'
                    ? 'bg-[#9CA3AF]'
                    : room.status === 'lobby'
                      ? 'bg-[#43A047]'
                      : 'bg-[#E53935] animate-[spin_3.2s_linear_infinite]';

                return (
                  <button
                    key={room.code}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleRecentClick(room)}
                    className={`h-11 mland:h-10 px-4 mland:px-3 border-2 border-[#E3E7F0] rounded-[14px] flex items-center justify-between text-[15px] font-medium tracking-[0.14em] outline-none transition-[transform,background-color,color] duration-150 ${
                      isLocked
                        ? 'bg-[#ECEEF3] text-[#1E202B]/35 cursor-default'
                        : 'bg-white text-[#1E202B] cursor-pointer active:scale-[0.97]'
                    }`}
                  >
                    <span>{room.code}</span>
                    <span className="relative w-3.5 h-3.5 shrink-0 flex items-center justify-center">
                      <span
                        className={`w-3.5 h-3.5 rounded-[4px] ${indicatorClass} ${
                          isSlowJoining
                            ? 'opacity-0 transition-opacity duration-150 delay-[180ms]'
                            : ''
                        }`}
                      />
                      {isSlowJoining && (
                        <Spinner
                          delayMs={180}
                          className="absolute inset-0 w-3.5 h-3.5 text-[#1E202B]/55"
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </PageShell>
    </div>
  );
}
