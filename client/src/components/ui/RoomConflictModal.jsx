import { DialogModal } from '@/components/ui/DialogModal.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { tapHaptic } from '@/utils/haptics.js';

function getUnavailableTitle(targetRoom) {
  if (targetRoom?.error === 'Room full') return 'New room is full';
  if (targetRoom?.error === 'Match in progress') return 'New game already started';
  if (targetRoom?.error === 'Kicked from room') return 'Kicked from new room';
  return 'New room not found';
}

export function RoomConflictModal({ conflict, onSwitch, onRejoin, onLeave }) {
  const activeRoom = conflict?.activeRoom;
  const targetRoom = conflict?.targetRoom;
  const open = Boolean(activeRoom?.code && targetRoom?.code);
  if (!open) return null;

  const canJoinTarget = Boolean(targetRoom.joinable);
  const inGame = activeRoom.status === 'playing';
  const title = canJoinTarget
    ? inGame
      ? 'Leave current game?'
      : 'Leave current lobby?'
    : getUnavailableTitle(targetRoom);
  const rejoinLabel = inGame ? 'Rejoin Game' : 'Rejoin Lobby';

  function handleLeave() {
    tapHaptic(6);
    onLeave?.();
  }

  return (
    <DialogModal
      open={open}
      zClass="z-50"
      ariaLabel={title}
      cardClassName="p-5 pt-6 pb-5 mland:p-4"
    >
      <div className="flex flex-col items-center gap-1">
        <span className="text-[19px] mland:text-[17px] font-medium tracking-tight leading-tight text-[#1E202B]">
          {title}
        </span>
        <span className="text-[13px] font-medium tracking-[0.06em] text-[#1E202B]/55">
          {canJoinTarget ? `${activeRoom.code} → ${targetRoom.code}` : `In ${activeRoom.code}`}
        </span>
      </div>

      {canJoinTarget ? (
        <div className="w-full flex flex-col items-center gap-2.5 mland:gap-2">
          <PushButton color="green" immediate onClick={onSwitch}>
            Join New
          </PushButton>
          <PushButton color="blue" immediate onClick={onRejoin}>
            {rejoinLabel}
          </PushButton>
        </div>
      ) : (
        <div className="w-full flex flex-col items-center gap-2 mland:gap-1.5">
          <PushButton color="blue" immediate onClick={onRejoin}>
            {rejoinLabel}
          </PushButton>
          <button
            type="button"
            onClick={handleLeave}
            className="px-4 py-1 text-[14px] font-medium text-[#1E202B]/50 cursor-pointer outline-none active:scale-95 transition-transform duration-100"
          >
            Leave
          </button>
        </div>
      )}
    </DialogModal>
  );
}
