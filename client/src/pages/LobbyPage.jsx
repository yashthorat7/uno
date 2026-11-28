import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_ROOM_SETTINGS, LIMITS, SEATING_MODES } from '@uno/shared';
import {
  CheckIcon,
  CloseIcon,
  InfoIcon,
  MicIcon,
  ShareIcon,
  SoundIcon
} from '@/components/Icons.jsx';
import { LobbyBackdrop } from '@/components/LobbyBackdrop.jsx';
import { HeaderBar, PageShell } from '@/components/PageShell.jsx';
import { PushButton } from '@/components/PushButton.jsx';
import { RoomSettingsFields } from '@/components/RoomSettingsFields.jsx';
import { useRoomStore } from '@/store/useRoomStore.js';
import { requestGameFullscreen } from '@/utils/fullscreen.js';
import { tapHaptic } from '@/utils/haptics.js';

const THEMES = [
  {
    top: '#4F6DF5',
    bot: '#3B57E0',
    dot: 'rgba(18, 28, 94, 0.22)',
    ray: 'rgba(255, 255, 255, 0.055)',
    ripple: 'rgba(255, 255, 255, 0.05)',
    nav: '#FFFFFF',
    speak: '#FFE047'
  },
  {
    top: '#F7C11A',
    bot: '#E5A400',
    dot: 'rgba(122, 74, 0, 0.16)',
    ray: 'rgba(255, 255, 255, 0.09)',
    ripple: 'rgba(255, 255, 255, 0.075)',
    nav: '#1E202B',
    speak: '#1E202B'
  },
  {
    top: '#F25C9A',
    bot: '#D93F7E',
    dot: 'rgba(104, 15, 56, 0.2)',
    ray: 'rgba(255, 255, 255, 0.06)',
    ripple: 'rgba(255, 255, 255, 0.055)',
    nav: '#FFFFFF',
    speak: '#FFE047'
  },
  {
    top: '#18B8CC',
    bot: '#0C99AE',
    dot: 'rgba(8, 66, 82, 0.2)',
    ray: 'rgba(255, 255, 255, 0.065)',
    ripple: 'rgba(255, 255, 255, 0.06)',
    nav: '#FFFFFF',
    speak: '#FFE047'
  },
  {
    top: '#8B5CF6',
    bot: '#6D3CE0',
    dot: 'rgba(42, 16, 108, 0.22)',
    ray: 'rgba(255, 255, 255, 0.055)',
    ripple: 'rgba(255, 255, 255, 0.05)',
    nav: '#FFFFFF',
    speak: '#FFE047'
  }
];

function pickLobbyTheme() {
  let prevIdx = -1;
  try {
    prevIdx = Number(window.sessionStorage.getItem('uno_lobby_theme'));
  } catch {
    // ignore sessionStorage failure
  }
  const pool = THEMES.map((_, i) => i).filter((i) => i !== prevIdx);
  const nextIdx = pool[Math.floor(Math.random() * pool.length)] ?? 0;
  try {
    window.sessionStorage.setItem('uno_lobby_theme', String(nextIdx));
  } catch {
    // ignore sessionStorage failure
  }
  return THEMES[nextIdx];
}

function getLobbyLayout(w, h, n) {
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.min(w * 0.365, h * 0.36, 196);
  const idealR = 110 + Math.max(0, n - 2) * 11;
  const r = Math.max(108, Math.min(idealR, maxR));
  const mobile = w < 440;
  const seatScale = n >= 8 ? (mobile ? 84 : 96) : n >= 6 ? (mobile ? 96 : 110) : mobile ? 106 : 122;
  const hitSize = Math.round(seatScale * 0.8);
  const labelOffset = hitSize * 0.54 + 16;

  const coords = Array.from({ length: n }, (_, i) => {
    const theta = (i / n) * Math.PI * 2 + Math.PI / 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const x = cx + r * cos;
    const y = cy + r * sin;
    const rawLx = cx + (r + labelOffset) * cos;
    const rawLy = cy + (r + labelOffset * 0.94) * sin;
    const lx = Math.min(w - 46, Math.max(46, rawLx));
    const ly = Math.min(h - 18, Math.max(18, rawLy));
    const rotY = Math.atan2(-cos, -sin);
    return { x, y, lx, ly, cos, sin, rotY };
  });

  return { w, h, cx, cy, r, seatScale, hitSize, coords };
}

export function LobbyPage() {
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const seats = useRoomStore((s) => s.seats);
  const myId = useRoomStore((s) => s.myId);
  const voice = useRoomStore((s) => s.voice);
  const updateLiveSettings = useRoomStore((s) => s.updateLiveSettings);
  const kickPlayer = useRoomStore((s) => s.kickPlayer);
  const reorderSeats = useRoomStore((s) => s.reorderSeats);
  const toggleReady = useRoomStore((s) => s.toggleReady);
  const startMatch = useRoomStore((s) => s.startMatch);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const toggleMute = useRoomStore((s) => s.toggleMute);
  const togglePeerMute = useRoomStore((s) => s.togglePeerMute);

  const [theme] = useState(() => pickLobbyTheme());
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [dragState, setDragState] = useState(null);
  const [stageReady, setStageReady] = useState(false);
  const [dots, setDots] = useState(0);
  const [stageBox, setStageBox] = useState({ w: 360, h: 420, cx: 180, cy: 260, maxR: 600 });

  const stageRef = useRef(null);
  const canvasHostRef = useRef(null);
  const threeRef = useRef(null);
  const ptrSessionRef = useRef(null);
  const modalCardRef = useRef(null);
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

    import('@/game3d/lobbyStage.js').then(({ createLobbyStage }) => {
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
    updateRect();
    return () => ro.disconnect();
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
  const allReady = seats.every((s) => s.isHost || s.ready);
  const canStart = !needPlayers && allReady;
  const waitingLabel = needPlayers ? 'Waiting for players' : 'Waiting for ready';
  const canManualDrag = Boolean(isHost && settings?.seatingMode === SEATING_MODES.MANUAL);

  useEffect(() => {
    if (!isHost || canStart) {
      setDots(0);
      return undefined;
    }
    setDots(1);
    const id = setInterval(() => {
      setDots((d) => (d + 1) % 4);
    }, 350);
    return () => clearInterval(id);
  }, [isHost, canStart]);

  const layout = useMemo(
    () => getLobbyLayout(stageBox.w, stageBox.h, roomSize),
    [stageBox.w, stageBox.h, roomSize]
  );

  const seatSlots = useMemo(() => {
    return Array.from({ length: roomSize }, (_, i) => seats[i] || null);
  }, [roomSize, seats]);

  useEffect(() => {
    if (!stageReady || !threeRef.current) return;
    const entries = seatSlots.map((seat, i) => {
      const muted = seat
        ? seat.id === myId
          ? voice.muted
          : Boolean(voice.mutedPeers?.[seat.id])
        : false;
      return { seat, pt: layout.coords[i], muted };
    });
    threeRef.current.syncSeats(entries, {
      cx: layout.cx,
      cy: layout.cy,
      seatScale: layout.seatScale,
      dragState
    });
  }, [stageReady, seatSlots, layout, dragState, myId, voice.muted, voice.mutedPeers]);

  const handlePointerMove = useCallback(
    (e) => {
      const sess = ptrSessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;
      const dx = e.clientX - sess.startX;
      const dy = e.clientY - sess.startY;
      if (!sess.dragging && canManualDrag && Math.hypot(dx, dy) > 7) {
        sess.dragging = true;
        setSelectedId(null);
      }
      if (!sess.dragging) return;

      const curX = e.clientX - sess.stageRect.left;
      const curY = e.clientY - sess.stageRect.top;
      let hoverIndex = sess.fromIndex;
      let bestDist = 64;
      layout.coords.forEach((pt, idx) => {
        if (!seatSlots[idx]) return;
        const d = Math.hypot(curX - pt.x, curY - pt.y);
        if (d < bestDist) {
          bestDist = d;
          hoverIndex = idx;
        }
      });
      setDragState({ fromIndex: sess.fromIndex, curX, curY, hoverIndex });
    },
    [canManualDrag, layout.coords, seatSlots]
  );

  const handlePointerUp = useCallback(
    (e) => {
      const sess = ptrSessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;
      ptrSessionRef.current = null;
      if (sess.dragging) {
        justDraggedRef.current = true;
        setTimeout(() => {
          justDraggedRef.current = false;
        }, 50);
        setDragState((cur) => {
          if (cur && cur.hoverIndex !== cur.fromIndex) {
            const fromSeat = seatSlots[cur.fromIndex];
            const toSeat = seatSlots[cur.hoverIndex];
            if (fromSeat && toSeat) reorderSeats(fromSeat.id, toSeat.id);
          }
          return null;
        });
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
      className="relative w-full h-[100dvh] overflow-hidden text-[#1E202B]"
    >
      <LobbyBackdrop theme={theme} origin={stageBox} />

      <PageShell>
        <HeaderBar
          onBack={leaveRoom}
          backColor={theme.nav}
          rightSlot={
            <button
              type="button"
              aria-label="Room Settings"
              aria-expanded={modalOpen}
              onClick={() => {
                tapHaptic(6);
                setModalOpen(true);
              }}
              className="w-[46px] h-[46px] rounded-[16px] bg-white border-2 border-[#1E202B]/12 flex items-center justify-center text-[#1E202B] cursor-pointer outline-none active:scale-90 transition-transform duration-100"
            >
              <InfoIcon />
            </button>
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

          <div className="relative z-20 flex items-center h-11 sm:h-12 pl-3.5 pr-1.5 rounded-[15px] bg-white border-2 border-[#1E202B]/12">
            <span className="px-1.5 text-center font-medium text-[16px] sm:text-[17px] tracking-[0.14em] indent-[0.14em] uppercase text-[#1E202B]">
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

          <div className="absolute inset-0 z-20 pointer-events-none">
            {seatSlots.map((seat, i) => {
              const pt = layout.coords[i];
              const isDragging = dragState && dragState.fromIndex === i;
              const isDropTarget =
                dragState && dragState.hoverIndex === i && dragState.fromIndex !== i && seat;

              if (!seat) return null;

              const isMe = seat.id === myId;
              const muted = isMe ? voice.muted : Boolean(voice.mutedPeers?.[seat.id]);
              const speaking = Boolean(settings.voiceCall && voice.speakers[seat.id] && !muted);
              const isSelected = selectedId === seat.id && !dragState;
              const px = isDragging ? dragState.curX : pt.x;
              const py = isDragging ? dragState.curY : pt.y;
              const inwardDist = Math.max(54, layout.r - layout.hitSize * 0.56 - 20);
              const popX = Math.min(layout.w - 54, Math.max(54, layout.cx + inwardDist * pt.cos));
              const popY = Math.min(layout.h - 28, Math.max(28, layout.cy + inwardDist * pt.sin));

              return (
                <div key={seat.id}>
                  {speaking && !isDragging && (
                    <span
                      style={{
                        left: `${pt.x}px`,
                        top: `${pt.y}px`,
                        width: `${layout.hitSize + 12}px`,
                        height: `${layout.hitSize + 12}px`,
                        borderColor: theme.speak
                      }}
                      className="speak-ring pointer-events-none absolute z-10 rounded-full border-[3px]"
                    />
                  )}

                  {isDropTarget && (
                    <span
                      style={{
                        left: `${pt.x}px`,
                        top: `${pt.y}px`,
                        width: `${layout.hitSize + 12}px`,
                        height: `${layout.hitSize + 12}px`,
                        transform: 'translate(-50%,-50%)'
                      }}
                      className="pointer-events-none absolute z-10 rounded-full border-2 border-dashed border-white bg-white/15"
                    />
                  )}

                  <div
                    data-seat-id={seat.id}
                    onPointerDown={(e) => {
                      ptrSessionRef.current = {
                        pointerId: e.pointerId,
                        seatId: seat.id,
                        fromIndex: i,
                        startX: e.clientX,
                        startY: e.clientY,
                        stageRect: stageRef.current.getBoundingClientRect(),
                        dragging: false
                      };
                    }}
                    style={{
                      left: `${px}px`,
                      top: `${py}px`,
                      width: `${layout.hitSize}px`,
                      height: `${layout.hitSize}px`,
                      transform: 'translate(-50%,-50%)'
                    }}
                    className={`absolute pointer-events-auto rounded-full ${
                      canManualDrag
                        ? 'touch-none cursor-grab active:cursor-grabbing'
                        : 'cursor-pointer'
                    } ${isDragging ? 'z-40' : 'z-20'}`}
                  />

                  {!isDragging && (
                    <button
                      type="button"
                      data-seat-id={seat.id}
                      onClick={() => setSelectedId((prev) => (prev === seat.id ? null : seat.id))}
                      style={{
                        left: `${pt.lx}px`,
                        top: `${pt.ly}px`,
                        transform: 'translate(-50%,-50%)'
                      }}
                      className={`pointer-events-auto absolute z-30 flex items-center gap-1 whitespace-nowrap rounded-[10px] border-2 px-2.5 py-0.5 text-[14px] font-medium cursor-pointer outline-none ${
                        seat.isHost
                          ? isSelected
                            ? 'bg-[#FFE57F] border-[#1E202B] shadow-[0_0_0_2px_#FFFFFF,0_0_0_4px_#1E202B]'
                            : 'bg-[#FFE57F] border-[#D99B00] shadow-[0_0_0_2px_#FFFFFF,0_0_0_4px_#F7B500]'
                          : isSelected
                            ? 'bg-white border-[#1E202B]'
                            : 'bg-white border-[#1E202B]/12'
                      } ${muted ? 'text-[#1E202B]/45' : 'text-[#1E202B]'}`}
                    >
                      <span>{seat.name}</span>
                      {muted && (
                        <span className="text-[#1E202B]/45">
                          {isMe ? (
                            <MicIcon muted className="w-3.5 h-3.5" />
                          ) : (
                            <SoundIcon muted className="w-3.5 h-3.5" />
                          )}
                        </span>
                      )}
                      {!seat.isHost && seat.ready && (
                        <span className="w-2 h-2 rounded-full bg-[#43A047]" aria-hidden="true" />
                      )}
                    </button>
                  )}

                  {isSelected && (Boolean(settings?.voiceCall) || (isHost && !isMe)) && (
                    <div
                      data-seat-actions={seat.id}
                      style={{ left: `${popX}px`, top: `${popY}px` }}
                      className="pop-in pointer-events-auto absolute z-40 flex items-center gap-1.5 p-1.5 rounded-full bg-white border-2 border-[#1E202B]/12 shadow-[0_8px_20px_rgba(0,0,0,0.12)]"
                    >
                      {Boolean(settings?.voiceCall) && (
                        <button
                          type="button"
                          onClick={() => {
                            tapHaptic(6);
                            if (isMe) toggleMute();
                            else togglePeerMute(seat.id);
                          }}
                          aria-label={
                            isMe
                              ? muted
                                ? 'Unmute Mic'
                                : 'Mute Mic'
                              : muted
                                ? `Unmute ${seat.name}`
                                : `Mute ${seat.name}`
                          }
                          className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors ${
                            muted ? 'bg-[#F2F4F9] text-[#1E202B]/45' : 'bg-[#F2F4F9] text-[#1E202B]'
                          }`}
                        >
                          {isMe ? (
                            <MicIcon muted={muted} className="w-[18px] h-[18px]" />
                          ) : (
                            <SoundIcon muted={muted} className="w-[18px] h-[18px]" />
                          )}
                        </button>
                      )}

                      {isHost && !isMe && (
                        <button
                          type="button"
                          onClick={() => {
                            tapHaptic(8);
                            setSelectedId(null);
                            kickPlayer(seat.id);
                          }}
                          aria-label={`Kick ${seat.name}`}
                          className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F2F4F9] text-[#E53935] cursor-pointer outline-none active:scale-90 transition-colors"
                        >
                          <CloseIcon className="w-4 h-4" strokeWidth={2.2} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <div
          onClickCapture={() => requestGameFullscreen()}
          className="relative z-20 max-w-sm mx-auto w-full shrink-0 pt-2"
        >
          {isHost ? (
            <PushButton
              color="green"
              disabled={!canStart}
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
              color={mySeat?.ready ? 'yellow' : 'green'}
              shadowClass="bg-[rgba(15,20,48,0.22)]"
              onClick={toggleReady}
            >
              {mySeat?.ready ? 'Ready' : 'Tap Ready'}
            </PushButton>
          )}
        </div>
      </PageShell>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Room Settings"
          onPointerDown={(e) => {
            if (modalCardRef.current && !modalCardRef.current.contains(e.target)) {
              setModalOpen(false);
            }
          }}
          className="fixed inset-0 z-40 flex items-center justify-center p-5 bg-[#1E202B]/35"
        >
          <div
            ref={modalCardRef}
            className="no-scroll w-full max-w-lg rounded-[22px] bg-[#F6F7FB] border-2 border-[#E3E7F0] p-4 flex flex-col gap-3 max-h-[82dvh] overflow-y-auto animate-comic-pop"
          >
            <div className="flex items-center justify-between px-1">
              <span className="font-medium text-[18px]">Room Settings</span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-[10px] bg-white border-2 border-[#E3E7F0] flex items-center justify-center text-[#1E202B]/70 cursor-pointer outline-none active:scale-90 transition-transform"
              >
                <CloseIcon className="w-4 h-4" strokeWidth={2.1} />
              </button>
            </div>

            <RoomSettingsFields
              settings={settings}
              inLobby
              readOnly={!isHost}
              playerCount={seats.length}
              compact
              onChange={updateLiveSettings}
            />
          </div>
        </div>
      )}
    </div>
  );
}
