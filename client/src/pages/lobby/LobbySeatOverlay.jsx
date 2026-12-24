import { useEffect, useRef } from 'react';
import { CloseIcon, ClothesIcon, MicIcon, SoundIcon } from '@/components/icons/index.js';
import { dampVoiceLevel, getVoiceLevel } from '@/net/voice/audioVad.js';
import { reconnectPeer } from '@/net/voiceClient.js';
import { tapHaptic } from '@/utils/haptics.js';

const BROKEN_MIC_STATES = new Set(['denied', 'not_found', 'no_input', 'unavailable']);

function getBrokenMicTitle(micState) {
  if (micState === 'no_input') return 'No audio';
  if (micState === 'not_found') return 'No mic';
  return 'Mic off';
}

function isSeatMuted(seat, myId, voiceCall, voice) {
  if (!voiceCall) return false;
  const hostMuted = Boolean(seat.hostMuted || voice.hostMutedIds?.[seat.id]);
  if (hostMuted) return true;
  return seat.id === myId ? Boolean(voice.muted) : Boolean(voice.mutedPeers?.[seat.id]);
}

export function LobbySeatOverlay({
  seatSlots,
  layout,
  dragState,
  selectedId,
  setSelectedId,
  myId,
  isHost,
  voice,
  voiceCall,
  speakColor,
  canManualDrag,
  stageRef,
  ptrSessionRef,
  toggleMute,
  togglePeerMute,
  toggleHostMute,
  kickPlayer,
  addBot,
  removeBot,
  onOpenClothes
}) {
  const ringRefs = useRef(new Map());
  const smoothLvls = useRef(new Map());

  const hasActiveSpeakers = Boolean(
    voiceCall &&
    seatSlots.some(
      (seat) =>
        seat && !seat.isBot && voice.speakers[seat.id] && !isSeatMuted(seat, myId, voiceCall, voice)
    )
  );

  useEffect(() => {
    if (!hasActiveSpeakers) {
      smoothLvls.current.clear();
      return undefined;
    }
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (!document.hidden) {
        for (const [id, el] of ringRefs.current) {
          const prev = smoothLvls.current.get(id);
          const cur = prev || 0;
          const next = dampVoiceLevel(cur, getVoiceLevel(id), dt);
          if (prev === undefined || Math.abs(next - cur) >= 0.001) {
            smoothLvls.current.set(id, next);
            el.style.setProperty('--speak-scale', (1 + next * 0.16).toFixed(3));
            el.style.setProperty('--speak-alpha', (0.64 + next * 0.36).toFixed(3));
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasActiveSpeakers]);

  function startPointerSession(e, seatId, fromIndex) {
    if (e.button !== undefined && e.button !== 0) return;
    const stageRect = stageRef.current.getBoundingClientRect();
    ptrSessionRef.current = {
      pointerId: e.pointerId,
      seatId,
      fromIndex,
      hoverIndex: fromIndex,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX - stageRect.left,
      curY: e.clientY - stageRect.top,
      stageRect,
      dragging: false
    };
  }

  return (
    <div className="absolute inset-0 z-20 pointer-events-none">
      {seatSlots.map((seat, i) => {
        const pt = layout.coords[i];
        const isDragging = dragState && dragState.fromIndex === i;
        const isDropTarget = dragState && dragState.hoverIndex === i && dragState.fromIndex !== i;

        if (!seat) {
          if (isDropTarget) {
            return (
              <span
                key={`drop-${i}`}
                style={{
                  left: `${pt.x}px`,
                  top: `${pt.y}px`,
                  width: `${layout.hitSize + 12}px`,
                  height: `${layout.hitSize + 12}px`,
                  transform: 'translate(-50%,-50%)'
                }}
                className="pointer-events-none absolute z-10 rounded-full border-2 border-dashed border-white bg-white/20"
              />
            );
          }
          if (!isHost || dragState) return null;
          const emptySize = Math.max(38, Math.round(layout.hitSize * 0.56));
          return (
            <button
              key={`empty-${i}`}
              type="button"
              aria-label="Add Bot"
              onClick={() => {
                tapHaptic(6);
                addBot?.(i);
              }}
              style={{
                left: `${pt.x}px`,
                top: `${pt.y}px`,
                width: `${emptySize}px`,
                height: `${emptySize}px`,
                transform: 'translate(-50%,-50%)'
              }}
              className="pointer-events-auto absolute z-20 rounded-full border-2 border-dashed border-white/55 bg-white/18 text-white/80 hover:bg-white/28 hover:text-white flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-all"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="w-4 h-4 shrink-0"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          );
        }

        const isBot = Boolean(seat.isBot);
        const isMe = !isBot && seat.id === myId;
        const hub = voiceCall && !isMe && !isBot ? voice.hubStates?.[seat.id] : null;
        const hubMicState = hub?.micState || null;
        const hostMuted = Boolean(
          !isBot && (seat.hostMuted || voice.hostMutedIds?.[seat.id] || hubMicState === 'host_muted')
        );
        const peerHubMuted = Boolean(
          !isBot && !isMe && (hub?.muted || hubMicState === 'muted' || hubMicState === 'host_muted')
        );
        const peerMicBroken = Boolean(
          !isBot &&
            !isMe &&
            hub &&
            BROKEN_MIC_STATES.has(hubMicState) &&
            (hubMicState !== 'unavailable' || Number(hub?.updatedAt) > 0) &&
            !peerHubMuted &&
            !hostMuted
        );
        const muted = isBot ? false : isSeatMuted(seat, myId, voiceCall, voice);
        const showMutedIcon = Boolean(!isBot && (muted || peerHubMuted || peerMicBroken));
        const peerStatus = voiceCall && !isMe && !isBot ? voice.peerStates?.[seat.id] : null;
        const peerConnecting = Boolean(
          !isBot &&
            !isMe &&
            seat.connected !== false &&
            !showMutedIcon &&
            (peerStatus === 'connecting' || peerStatus === 'reconnecting')
        );
        const peerFailed = Boolean(
          !isBot &&
            !isMe &&
            seat.connected !== false &&
            !muted &&
            !peerHubMuted &&
            (peerStatus === 'failed' || peerMicBroken)
        );
        const canReconnect = Boolean(
          voiceCall && !isMe && !isBot && (peerStatus === 'failed' || peerStatus === 'reconnecting')
        );
        const statusTitle = peerMicBroken
          ? getBrokenMicTitle(hubMicState)
          : peerStatus === 'failed'
            ? 'Connection failed'
            : peerConnecting
              ? 'Reconnecting'
              : '';
        const speaking = Boolean(!isBot && voiceCall && voice.speakers[seat.id] && !showMutedIcon);
        const muteLocked = Boolean(hostMuted && (isMe || !isHost));
        const isSelected = selectedId === seat.id && !dragState;
        const inwardDist = Math.max(48, layout.r - layout.hitSize * 0.56 - 18);
        let popX = Math.min(layout.w - 54, Math.max(54, layout.cx + inwardDist * pt.cos));
        let popY = Math.min(layout.h - 28, Math.max(28, layout.cy + inwardDist * pt.sin));
        // keep seat popover clear of the center room code pill
        if (Math.abs(popX - layout.cx) < 82 && Math.abs(popY - layout.cy) < 42) {
          const outDist = layout.r + layout.hitSize * 0.54 + 26;
          popX = Math.min(layout.w - 54, Math.max(54, layout.cx + outDist * pt.cos));
          popY = Math.min(layout.h - 28, Math.max(28, layout.cy + outDist * pt.sin));
        }

        return (
          <div key={seat.id}>
            {speaking && !isDragging && (
              <span
                ref={(el) => {
                  if (el) ringRefs.current.set(seat.id, el);
                  else ringRefs.current.delete(seat.id);
                }}
                style={{
                  left: `${pt.x}px`,
                  top: `${pt.y}px`,
                  width: `${layout.hitSize + 10}px`,
                  height: `${layout.hitSize + 10}px`,
                  transform: 'translate(-50%,-50%)'
                }}
                className="pointer-events-none absolute z-10"
              >
                <span
                  style={{
                    borderColor: speakColor,
                    transform: 'scale(var(--speak-scale, 1.03))',
                    opacity: 'var(--speak-alpha, 0.78)'
                  }}
                  className="absolute inset-0 rounded-full border-[3.5px]"
                />
                <span
                  style={{ borderColor: speakColor }}
                  className="speak-ripple absolute inset-0 rounded-full border-[2.5px]"
                />
                <span
                  style={{ borderColor: speakColor }}
                  className="speak-ripple speak-ripple-delay absolute inset-0 rounded-full border-[2.5px]"
                />
              </span>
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
                className="pointer-events-none absolute z-10 rounded-full border-2 border-dashed border-white bg-white/20"
              />
            )}

            <div
              data-seat-id={seat.id}
              onPointerDown={(e) => startPointerSession(e, seat.id, i)}
              style={{
                left: `${pt.x}px`,
                top: `${pt.y}px`,
                width: `${layout.hitSize}px`,
                height: `${layout.hitSize}px`,
                transform: 'translate(-50%,-50%)'
              }}
              className={`absolute pointer-events-auto rounded-full ${
                canManualDrag ? 'touch-none cursor-grab active:cursor-grabbing' : 'cursor-pointer'
              } ${isDragging ? 'z-40' : 'z-20'}`}
            />

            {!isDragging && (
              <button
                type="button"
                data-seat-id={seat.id}
                onPointerDown={(e) => startPointerSession(e, seat.id, i)}
                onClick={(e) => {
                  if (e.detail === 0) setSelectedId((prev) => (prev === seat.id ? null : seat.id));
                }}
                style={{
                  left: `${pt.lx}px`,
                  top: `${pt.ly}px`,
                  transform: 'translate(-50%,-50%)'
                }}
                className={`pointer-events-auto absolute z-30 flex items-center gap-1 whitespace-nowrap rounded-[10px] border-2 px-2.5 mland:px-2 py-0.5 text-[14px] mland:text-[12px] font-medium outline-none ${
                  canManualDrag ? 'touch-none cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                } ${
                  seat.isHost
                    ? isSelected
                      ? 'bg-[#FFE57F] border-[#1E202B] shadow-[0_0_0_2px_#FFFFFF,0_0_0_4px_#1E202B]'
                      : 'bg-[#FFE57F] border-[#D99B00] shadow-[0_0_0_2px_#FFFFFF,0_0_0_4px_#F7B500]'
                    : isSelected
                      ? 'bg-white border-[#1E202B]'
                      : 'bg-white border-[#1E202B]/12'
                } ${showMutedIcon || seat.connected === false ? 'text-[#1E202B]/45' : 'text-[#1E202B]'}`}
              >
                <span>{seat.name}</span>
                {isBot && (
                  <span className="text-[10px] font-semibold tracking-wide uppercase text-[#1E202B]/40">
                    BOT
                  </span>
                )}
                {!isBot && peerFailed && (
                  <span
                    title={statusTitle}
                    className="w-1.5 h-1.5 rounded-full bg-[#FF6B6B]"
                    aria-hidden="true"
                  />
                )}
                {!isBot && !peerFailed && peerConnecting && (
                  <span
                    title={statusTitle}
                    className="w-1.5 h-1.5 rounded-full bg-[#F7B500] animate-pulse"
                    aria-hidden="true"
                  />
                )}
                {!isBot && showMutedIcon && (
                  <span
                    title={
                      peerMicBroken
                        ? getBrokenMicTitle(hubMicState)
                        : peerHubMuted && !hostMuted
                          ? 'Mic off'
                          : undefined
                    }
                    className="text-[#1E202B]/45"
                  >
                    {isMe || hostMuted || peerHubMuted || peerMicBroken ? (
                      <MicIcon muted className="w-3.5 h-3.5" />
                    ) : (
                      <SoundIcon muted className="w-3.5 h-3.5" />
                    )}
                  </span>
                )}
                {!isBot && !seat.isHost && seat.ready && (
                  <span className="w-2 h-2 rounded-full bg-[#43A047]" aria-hidden="true" />
                )}
              </button>
            )}

            {isSelected && (isBot ? isHost : isMe || voiceCall || (isHost && !isMe)) && (
              <div
                data-seat-actions={seat.id}
                style={{ left: `${popX}px`, top: `${popY}px` }}
                className="pop-in pointer-events-auto absolute z-40 flex items-center gap-1.5 p-1.5 rounded-full bg-white border-2 border-[#1E202B]/12 shadow-[0_8px_20px_rgba(0,0,0,0.12)]"
              >
                {!isBot && voiceCall && (
                  <button
                    type="button"
                    disabled={muteLocked}
                    onClick={() => {
                      if (muteLocked) return;
                      tapHaptic(6);
                      if (isMe) toggleMute();
                      else if (isHost) toggleHostMute?.(seat.id);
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
                    className={`w-9 h-9 rounded-full flex items-center justify-center outline-none transition-colors ${
                      muteLocked
                        ? 'bg-[#F2F4F9] text-[#1E202B]/30 cursor-not-allowed'
                        : muted
                          ? 'bg-[#F2F4F9] text-[#1E202B]/45 cursor-pointer active:scale-90'
                          : 'bg-[#F2F4F9] text-[#1E202B] cursor-pointer active:scale-90'
                    }`}
                  >
                    {isMe || isHost || hostMuted || peerHubMuted || peerMicBroken ? (
                      <MicIcon muted={showMutedIcon} className="w-[18px] h-[18px]" />
                    ) : (
                      <SoundIcon muted={muted} className="w-[18px] h-[18px]" />
                    )}
                  </button>
                )}

                {canReconnect && (
                  <button
                    type="button"
                    title="Reconnect"
                    aria-label={`Reconnect ${seat.name}`}
                    onClick={() => {
                      tapHaptic(6);
                      reconnectPeer?.(seat.id);
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F2F4F9] cursor-pointer outline-none active:scale-90 transition-colors"
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        peerStatus === 'failed' ? 'bg-[#FF6B6B]' : 'bg-[#F7B500] animate-pulse'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                )}

                {isMe && (
                  <button
                    type="button"
                    onClick={() => {
                      tapHaptic(6);
                      setSelectedId(null);
                      onOpenClothes?.();
                    }}
                    aria-label="Clothes"
                    className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F2F4F9] text-[#1E202B] cursor-pointer outline-none active:scale-90 transition-colors"
                  >
                    <ClothesIcon className="w-[18px] h-[18px]" />
                  </button>
                )}

                {isHost && !isMe && (
                  <button
                    type="button"
                    onClick={() => {
                      tapHaptic(8);
                      setSelectedId(null);
                      if (isBot) removeBot?.(seat.id);
                      else kickPlayer(seat.id);
                    }}
                    aria-label={isBot ? `Remove ${seat.name}` : `Kick ${seat.name}`}
                    className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F2F4F9] text-[#E53935] cursor-pointer outline-none active:scale-90 transition-colors"
                  >
                    <CloseIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
