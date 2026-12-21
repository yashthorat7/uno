import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_ROOM_SETTINGS, LIMITS, buildSeatSlots } from '@uno/shared';
import { CheckIcon, InfoIcon, ShareIcon, ShuffleIcon } from '@/components/icons/index.js';
import { LobbyBackdrop } from '@/components/layout/LobbyBackdrop.jsx';
import { HeaderBar, PageShell } from '@/components/layout/PageShell.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { PwaInstallModal } from '@/components/ui/PwaInstallModal.jsx';
import { useCyclingDots } from '@/hooks/useCyclingDots.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { requestGameFullscreen } from '@/utils/fullscreen.js';
import { tapHaptic } from '@/utils/haptics.js';
import { getLobbyLayout, pickLobbyTheme } from './lobby/lobbyLayout.js';
import { LobbySeatOverlay } from './lobby/LobbySeatOverlay.jsx';
import { LobbySettingsModal } from './lobby/LobbySettingsModal.jsx';

export function LobbyPage({ onOpenClothes, initialTheme }) {
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const seats = useRoomStore((s) => s.seats);
  const myId = useRoomStore((s) => s.myId);
  const voice = useRoomStore((s) => s.voice);
  const updateLiveSettings = useRoomStore((s) => s.updateLiveSettings);
  const kickPlayer = useRoomStore((s) => s.kickPlayer);
  const addBot = useRoomStore((s) => s.addBot);
  const removeBot = useRoomStore((s) => s.removeBot);
  const reorderSeats = useRoomStore((s) => s.reorderSeats);
  const shuffleSeats = useRoomStore((s) => s.shuffleSeats);
  const toggleReady = useRoomStore((s) => s.toggleReady);
  const startMatch = useRoomStore((s) => s.startMatch);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const toggleMute = useRoomStore((s) => s.toggleMute);
  const togglePeerMute = useRoomStore((s) => s.togglePeerMute);
  const toggleHostMute = useRoomStore((s) => s.toggleHostMute);

  const [theme] = useState(() => initialTheme || pickLobbyTheme());
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [dragState, setDragState] = useState(null);
  const [stageReady, setStageReady] = useState(false);
  const [stageBox, setStageBox] = useState({ w: 360, h: 420, cx: 180, cy: 260, maxR: 600 });

  const stageRef = useRef(null);
  const canvasHostRef = useRef(null);
  const threeRef = useRef(null);
  const ptrSessionRef = useRef(null);
  const justDraggedRef = useRef(false);

  useEffect(() => {
    const prefetch = () => import('@/game3d/engine.js');
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetch, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetch, 400);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    let stage = null;

    import('@/game3d/avatar/lobbyStage.js').then(({ createLobbyStage }) => {
      if (!mounted || !canvasHostRef.current) return;
      stage = createLobbyStage(canvasHostRef.current);
      threeRef.current = stage;
      const r = stageRef.current?.getBoundingClientRect();
      if (r?.width && r?.height) stage.resize(r.width, r.height);
      setStageReady(true);
    });

    return () => {
      mounted = false;
      threeRef.current = null;
      stage?.dispose();
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;

    const updateRect = () => {
      const r = el.getBoundingClientRect();
      const w = r.width || 360;
      const h = r.height || 420;
      const cx = r.left + w / 2;
      const cy = r.top + h / 2;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxR = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy)) + 96;
      setStageBox({ w, h, cx, cy, maxR });
      threeRef.current?.resize(w, h);
    };

    const ro = new ResizeObserver(updateRect);
    ro.observe(el);
    window.addEventListener('resize', updateRect);
    document.addEventListener('fullscreenchange', updateRect);
    document.addEventListener('webkitfullscreenchange', updateRect);
    updateRect();
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateRect);
      document.removeEventListener('fullscreenchange', updateRect);
      document.removeEventListener('webkitfullscreenchange', updateRect);
    };
  }, []);

  useEffect(() => {
    const onOutside = (e) => {
      if (
        selectedId &&
        !e.target.closest('[data-seat-id]') &&
        !e.target.closest('[data-seat-actions]')
      ) {
        setSelectedId(null);
      }
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [selectedId]);

  const roomSize = currentRoom?.settings?.roomSize || DEFAULT_ROOM_SETTINGS.roomSize;
  const settings = currentRoom?.settings;
  const isHost = currentRoom?.hostId === myId;
  const mySeat = seats.find((s) => s.id === myId);
  const needPlayers = seats.length < LIMITS.MIN_PLAYERS;
  const humans = seats.filter((s) => !s.isBot);
  const hasHuman = humans.length > 0;
  const allConnected = hasHuman && humans.every((s) => s.connected !== false);
  const allReady = hasHuman && humans.every((s) => s.connected !== false && (s.isHost || s.ready));
  const canStart = !needPlayers && allReady;
  const waitingLabel = needPlayers || !allConnected ? 'Waiting for players' : 'Waiting for ready';
  const canManualDrag = Boolean(isHost);
  const micModalActive = Boolean(
    settings?.voiceCall && voice.micError && !voice.micPromptDismissed
  );
  const dots = useCyclingDots(isHost && !canStart);

  const layout = useMemo(
    () => getLobbyLayout(stageBox.w, stageBox.h, roomSize),
    [stageBox.w, stageBox.h, roomSize]
  );

  const seatSlots = useMemo(() => buildSeatSlots(seats, roomSize), [roomSize, seats]);

  useEffect(() => {
    if (!stageReady || !threeRef.current) return;
    const sess = ptrSessionRef.current;
    const syncDrag = dragState ? { ...dragState, curX: sess?.curX, curY: sess?.curY } : null;
    const voiceOn = Boolean(settings?.voiceCall);
    const entries = seatSlots.map((seat, i) => {
      const hostMuted = Boolean(seat?.hostMuted || (seat && voice.hostMutedIds?.[seat.id]));
      const muted =
        seat && !seat.isBot
          ? seat.connected === false ||
            (voiceOn &&
              (hostMuted || (seat.id === myId ? voice.muted : Boolean(voice.mutedPeers?.[seat.id]))))
          : false;
      return { seat, pt: layout.coords[i], muted };
    });
    threeRef.current.syncSeats(entries, {
      cx: layout.cx,
      cy: layout.cy,
      seatScale: layout.seatScale,
      dragState: syncDrag
    });
  }, [
    stageReady,
    seatSlots,
    layout,
    dragState,
    myId,
    settings?.voiceCall,
    voice.muted,
    voice.mutedPeers,
    voice.hostMutedIds
  ]);

  const handlePointerMove = useCallback(
    (e) => {
      const sess = ptrSessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;
      const dx = e.clientX - sess.startX;
      const dy = e.clientY - sess.startY;
      let justStarted = false;
      if (!sess.dragging && canManualDrag && Math.hypot(dx, dy) > 5) {
        sess.dragging = true;
        justStarted = true;
        try {
          stageRef.current?.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore synthetic events without capture support
        }
        setSelectedId(null);
        tapHaptic(6);
      }
      if (!sess.dragging) return;

      const curX = e.clientX - sess.stageRect.left;
      const curY = e.clientY - sess.stageRect.top;
      sess.curX = curX;
      sess.curY = curY;

      let hoverIndex = sess.fromIndex;
      let bestDist = Math.max(72, layout.hitSize * 0.95);
      layout.coords.forEach((pt, idx) => {
        const d = Math.hypot(curX - pt.x, curY - pt.y);
        if (d < bestDist) {
          bestDist = d;
          hoverIndex = idx;
        }
      });

      threeRef.current?.setDragPose?.(sess.fromIndex, curX, curY);
      if (justStarted || sess.hoverIndex !== hoverIndex) {
        sess.hoverIndex = hoverIndex;
        setDragState({ fromIndex: sess.fromIndex, hoverIndex });
      }
    },
    [canManualDrag, layout.coords, layout.hitSize]
  );

  const handlePointerUp = useCallback(
    (e) => {
      const sess = ptrSessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;
      ptrSessionRef.current = null;
      try {
        stageRef.current?.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore if pointer was not captured
      }
      if (sess.dragging) {
        justDraggedRef.current = true;
        setTimeout(() => {
          justDraggedRef.current = false;
        }, 50);
        setDragState(null);
        if (sess.hoverIndex !== undefined && sess.hoverIndex !== sess.fromIndex) {
          const fromSeat = seatSlots[sess.fromIndex];
          const toSeat = seatSlots[sess.hoverIndex];
          if (fromSeat) {
            tapHaptic(8);
            reorderSeats(fromSeat.id, toSeat ? toSeat.id : sess.hoverIndex);
          }
        }
        return;
      }
      setSelectedId((prev) => (prev === sess.seatId ? null : sess.seatId));
    },
    [reorderSeats, seatSlots]
  );

  useEffect(() => {
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [handlePointerMove, handlePointerUp]);

  if (!currentRoom) return null;

  function handleShare() {
    tapHaptic(8);
    const url = `${window.location.origin}/lobby?room=${encodeURIComponent(currentRoom.code)}`;
    const text = `Hey, I'm in the room ${currentRoom.code}, let's play Uno!\n${url}`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    const win = window.open(waUrl, '_blank');
    if (win) {
      try {
        win.opener = null;
      } catch {
        // ignore cross-origin opener restriction
      }
    } else {
      window.location.assign(waUrl);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  function handleLobbyClick(e) {
    if (modalOpen || justDraggedRef.current) return;
    if (
      e.target.closest('button, a, input, [role="dialog"], [data-seat-id], [data-seat-actions]')
    ) {
      return;
    }
    requestGameFullscreen();
  }

  return (
    <div
      onClick={handleLobbyClick}
      className="relative w-full h-full overflow-hidden text-[#1E202B]"
    >
      <LobbyBackdrop theme={theme} origin={stageBox} />

      <PageShell>
        <HeaderBar
          onBack={leaveRoom}
          backColor={theme.nav}
          rightSlot={
            <div className="relative flex flex-col items-end">
              <button
                type="button"
                aria-label="Room Settings"
                aria-expanded={modalOpen}
                onClick={() => {
                  tapHaptic(6);
                  setModalOpen(true);
                }}
                className="w-[46px] h-[46px] mland:w-[38px] mland:h-[38px] rounded-[16px] mland:rounded-[13px] bg-white border-2 border-[#1E202B]/12 flex items-center justify-center text-[#1E202B] cursor-pointer outline-none active:scale-90 transition-transform duration-100"
              >
                <InfoIcon />
              </button>
              {isHost && (
                <button
                  type="button"
                  aria-label="Shuffle"
                  onClick={() => {
                    tapHaptic(6);
                    shuffleSeats();
                  }}
                  className="absolute top-full right-0 mt-2.5 mland:mt-2 w-[46px] h-[46px] mland:w-[38px] mland:h-[38px] rounded-[16px] mland:rounded-[13px] bg-white border-2 border-[#1E202B]/12 flex items-center justify-center text-[#1E202B] cursor-pointer outline-none active:scale-90 transition-transform duration-100"
                >
                  <ShuffleIcon />
                </button>
              )}
            </div>
          }
        />

        <section
          ref={stageRef}
          className="relative flex-1 min-h-0 flex items-center justify-center overflow-visible"
        >
          <div
            ref={canvasHostRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 w-full h-full"
          />

          <div className="relative z-20 flex items-center h-11 sm:h-12 mland:h-10 pl-3.5 pr-1.5 rounded-[15px] mland:rounded-[13px] bg-white border-2 border-[#1E202B]/12">
            <span className="px-1.5 text-center font-medium text-[16px] sm:text-[17px] mland:text-[15px] tracking-[0.14em] indent-[0.14em] uppercase text-[#1E202B]">
              {currentRoom.code}
            </span>
            <button
              type="button"
              aria-label="Share Room"
              onClick={handleShare}
              className={`w-8 h-8 shrink-0 rounded-[10px] flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform ${
                copied ? 'text-[#43A047]' : 'text-[#1E202B]/70'
              }`}
            >
              {copied ? <CheckIcon /> : <ShareIcon />}
            </button>
          </div>

          <LobbySeatOverlay
            seatSlots={seatSlots}
            layout={layout}
            dragState={dragState}
            selectedId={selectedId}
            setSelectedId={setSelectedId}
            myId={myId}
            isHost={isHost}
            voice={voice}
            voiceCall={Boolean(settings?.voiceCall)}
            speakColor={theme.speak}
            canManualDrag={canManualDrag}
            stageRef={stageRef}
            ptrSessionRef={ptrSessionRef}
            toggleMute={toggleMute}
            togglePeerMute={togglePeerMute}
            toggleHostMute={toggleHostMute}
            kickPlayer={kickPlayer}
            addBot={addBot}
            removeBot={removeBot}
            onOpenClothes={onOpenClothes}
          />
        </section>

        <div
          onClickCapture={() => requestGameFullscreen()}
          className="relative z-20 max-w-sm mx-auto w-full shrink-0 pt-2 mland:pt-1"
        >
          {isHost ? (
            <PushButton
              color="green"
              disabled={!canStart}
              keepOpacity
              shadowClass="bg-[rgba(15,20,48,0.22)]"
              onClick={startMatch}
            >
              {canStart ? (
                'Start'
              ) : (
                <span className="relative">
                  {waitingLabel}
                  {dots > 0 && <span className="absolute left-full top-0">{'.'.repeat(dots)}</span>}
                </span>
              )}
            </PushButton>
          ) : (
            <PushButton
              color={mySeat?.ready ? 'gray' : 'green'}
              disabled={Boolean(mySeat?.ready)}
              keepOpacity
              shadowClass="bg-[rgba(15,20,48,0.22)]"
              onClick={toggleReady}
            >
              Ready
            </PushButton>
          )}
        </div>
      </PageShell>

      <LobbySettingsModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        settings={settings}
        isHost={isHost}
        playerCount={seats.length}
        onChange={updateLiveSettings}
      />
      <PwaInstallModal active={!modalOpen && !micModalActive} />
    </div>
  );
}
