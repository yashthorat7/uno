import { CloseIcon, ClothesIcon, MicIcon, SoundIcon } from '@/components/icons/index.js';
import { tapHaptic } from '@/utils/haptics.js';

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
  onOpenClothes
}) {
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
          if (!isDropTarget) return null;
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

        const isMe = seat.id === myId;
        const hostMuted = Boolean(seat.hostMuted || voice.hostMutedIds?.[seat.id]);
        const muted =
          Boolean(voiceCall) &&
          (hostMuted || (isMe ? voice.muted : Boolean(voice.mutedPeers?.[seat.id])));
        const peerStatus = voiceCall && !isMe ? voice.peerStates?.[seat.id] : null;
        const peerDegraded =
          seat.connected !== false &&
          (peerStatus === 'connecting' || peerStatus === 'reconnecting');
        const speaking = Boolean(voiceCall && voice.speakers[seat.id] && !muted);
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
                style={{
                  left: `${pt.x}px`,
                  top: `${pt.y}px`,
                  width: `${layout.hitSize + 12}px`,
                  height: `${layout.hitSize + 12}px`,
                  borderColor: speakColor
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
                } ${muted || seat.connected === false ? 'text-[#1E202B]/45' : 'text-[#1E202B]'}`}
              >
                <span>{seat.name}</span>
                {peerDegraded && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#F7B500] animate-pulse"
                    aria-hidden="true"
                  />
                )}
                {muted && (
                  <span className="text-[#1E202B]/45">
                    {isMe || hostMuted ? (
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

            {isSelected && (isMe || voiceCall || (isHost && !isMe)) && (
              <div
                data-seat-actions={seat.id}
                style={{ left: `${popX}px`, top: `${popY}px` }}
                className="pop-in pointer-events-auto absolute z-40 flex items-center gap-1.5 p-1.5 rounded-full bg-white border-2 border-[#1E202B]/12 shadow-[0_8px_20px_rgba(0,0,0,0.12)]"
              >
                {voiceCall && (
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
                    {isMe || isHost || hostMuted ? (
                      <MicIcon muted={muted} className="w-[18px] h-[18px]" />
                    ) : (
                      <SoundIcon muted={muted} className="w-[18px] h-[18px]" />
                    )}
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
                      kickPlayer(seat.id);
                    }}
                    aria-label={`Kick ${seat.name}`}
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
