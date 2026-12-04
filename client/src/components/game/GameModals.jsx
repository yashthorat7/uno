import { UNO_COLORS, UNO_HEX, getHistoryLimit } from '@uno/shared';
import { buildHistoryTurnGroups } from '@/components/game/historyFormat.js';
import { MiniUnoCard } from '@/components/icons/index.js';
import { GlassModal } from '@/components/ui/GlassModal.jsx';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';

export function MoveHistoryModal({ open, onClose }) {
  const history = useGameStore((s) => s.history);
  const opponents = useGameStore((s) => s.opponents);
  const myId = useRoomStore((s) => s.myId);
  const myName = useProfileStore((s) => s.name);

  const visible = history.slice(0, getHistoryLimit(opponents.length + 1));
  const groups = buildHistoryTurnGroups(visible, { myId, myName });

  return (
    <GlassModal open={open} onClose={onClose} ariaLabel="Move History">
      <div className="max-h-[60dvh] mland:max-h-[76dvh] overflow-y-auto no-scrollbar divide-y divide-white/[0.12]">
        {groups.map((group) => (
          <div
            key={group.id}
            className={`pt-2 pb-0 flex flex-col ${
              group.isMe ? 'bg-[#1E88E5]/[0.18]' : ''
            }`}
          >
            <span
              className={`px-4 text-[13px] leading-tight truncate ${
                group.isTable
                  ? 'font-medium text-white/55'
                  : group.isMe
                    ? 'font-bold text-white'
                    : 'font-medium text-white/95'
              }`}
            >
              {group.player}
            </span>
            <div className="mt-0.5 flex flex-col divide-y divide-white/[0.06]">
              {group.rows.map((row) =>
                row.kind === 'win' ? (
                  <div
                    key={row.id}
                    className={`px-4 py-2 flex items-center justify-center gap-1.5 text-[13px] ${
                      PODIUM_TONE[row.rank] || 'text-white/65 font-medium'
                    }`}
                  >
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor">
                      <path d="M8 1.5l2.06 4.18 4.61.67-3.34 3.25.79 4.6L8 12.02l-4.12 2.18.79-4.6L1.33 6.35l4.61-.67L8 1.5Z" />
                    </svg>
                    <span>{row.text}</span>
                  </div>
                ) : (
                  <div key={row.id} className="px-4 pt-1 flex items-end justify-between gap-3">
                    <span
                      className={`min-w-0 flex-1 text-[13px] font-normal leading-tight pb-1.5 truncate ${
                        row.kind === 'wrong' || row.kind === 'penalty' || row.kind === 'caught'
                          ? 'text-[#FF8A8A]'
                          : 'text-white/70'
                      }`}
                    >
                      {row.unoSafe ? `${row.text} · UNO` : row.text}
                    </span>
                    <MiniUnoCard item={row.item} />
                  </div>
                )
              )}
            </div>
          </div>
        ))}
      </div>
    </GlassModal>
  );
}

export function WildColorPicker() {
  const pendingWildCardIds = useGameStore((s) => s.pendingWildCardIds);
  const pickWildColor = useGameStore((s) => s.pickWildColor);
  const cancelWildPick = useGameStore((s) => s.cancelWildPick);

  if (!pendingWildCardIds) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pick Wild Color"
      onClick={cancelWildPick}
      className="fixed inset-0 z-40 flex items-center justify-center pl-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] bg-black/35 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="hud-glass animate-comic-pop flex items-center gap-3 rounded-full px-4 py-3"
      >
        {UNO_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={color}
            onClick={() => pickWildColor(color)}
            style={{ backgroundColor: UNO_HEX[color] }}
            className="w-11 h-11 rounded-full border-2 border-white/80 cursor-pointer outline-none active:scale-90 transition-transform"
          />
        ))}
      </div>
    </div>
  );
}

export function VoteKickModal() {
  const activeVote = useGameStore((s) => s.activeVote);
  const castVote = useGameStore((s) => s.castVote);
  const myId = useRoomStore((s) => s.myId);

  if (!activeVote || activeVote.targetId === myId) return null;

  const isPenalty = activeVote.kind === 'penalty';
  const needed = activeVote.needed ?? Math.floor(activeVote.totalActive / 2) + 1;
  const votedYes = activeVote.yesIds.includes(myId);
  const votedNo = activeVote.noIds.includes(myId);

  return (
    <GlassModal
      open
      ariaLabel={isPenalty ? 'Vote Penalty' : 'Vote Kick'}
      maxWidth="w-[min(88vw,286px)]"
    >
      <div className="p-4 flex flex-col items-center gap-3 text-center">
        <span className="text-[16px] font-medium text-white/95">
          {isPenalty ? `Penalty ${activeVote.targetName}?` : `Kick ${activeVote.targetName}?`}
        </span>
        <span className="text-[13px] text-white/60 tabular-nums">
          {activeVote.yesIds.length} / {needed}
        </span>
        <div className="grid grid-cols-2 gap-2 w-full">
          <button
            type="button"
            onClick={() => castVote(false)}
            className={`h-10 rounded-[12px] text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform ${
              votedNo ? 'bg-[#1E88E5] text-white' : 'bg-white/10 text-white/85'
            }`}
          >
            {isPenalty ? 'Allow' : 'Keep'}
          </button>
          <button
            type="button"
            disabled={votedYes}
            onClick={() => castVote(true)}
            className={`h-10 rounded-[12px] text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform disabled:opacity-45 ${
              isPenalty ? 'bg-[#F7B500] text-[#1E202B]' : 'bg-[#E53935] text-white'
            }`}
          >
            {isPenalty ? '+2' : 'Kick'}
          </button>
        </div>
      </div>
    </GlassModal>
  );
}

export function OppActionModal({ opponent, onClose }) {
  const startVoteKick = useGameStore((s) => s.startVoteKick);

  return (
    <GlassModal
      open={Boolean(opponent)}
      onClose={onClose}
      ariaLabel="Player Action"
      maxWidth="w-[min(88vw,280px)]"
    >
      {opponent && (
        <div className="p-4 flex flex-col gap-3 text-center">
          <span className="text-[16px] font-medium text-white/95">{opponent.name}</span>
          <button
            type="button"
            onClick={() => {
              startVoteKick(opponent, 'penalty');
              onClose();
            }}
            className="h-10 w-full rounded-[12px] bg-[#F7B500] text-[#1E202B] text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform"
          >
            Penalty +2
          </button>
        </div>
      )}
    </GlassModal>
  );
}

const PODIUM_TONE = {
  1: 'text-[#FFE047] font-semibold',
  2: 'text-[#D4D9E2] font-medium',
  3: 'text-[#D98A4E] font-medium'
};

export function PodiumModal() {
  const podium = useGameStore((s) => s.podium);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const myId = useRoomStore((s) => s.myId);
  const startMatch = useRoomStore((s) => s.startMatch);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  if (!podium.length) return null;
  const isHost = currentRoom?.hostId === myId;

  return (
    <GlassModal open ariaLabel="Podium" maxWidth="w-[min(88vw,300px)]">
      <div className="flex flex-col">
        <ul className="max-h-[55dvh] mland:max-h-[calc(100dvh-96px)] overflow-y-auto no-scrollbar divide-y divide-white/[0.12]">
          {podium.map((entry) => {
            const tone = PODIUM_TONE[entry.rank] || 'text-white/55 font-normal';
            return (
              <li
                key={entry.id}
                className={`flex items-center gap-3 px-4 py-2.5 text-[14px] ${tone}`}
              >
                <span className="w-4 tabular-nums shrink-0">{entry.rank}</span>
                <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              </li>
            );
          })}
        </ul>
        <div
          className={`p-3 border-t border-white/[0.12] ${
            isHost ? 'grid grid-cols-2 gap-2' : 'flex justify-center'
          }`}
        >
          <button
            type="button"
            onClick={leaveRoom}
            className={`h-10 rounded-[12px] bg-white/10 text-white/90 text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform ${
              isHost ? '' : 'w-1/2'
            }`}
          >
            Leave
          </button>
          {isHost && (
            <button
              type="button"
              onClick={startMatch}
              className="h-10 rounded-[12px] bg-[#F7B500] text-[#1E202B] text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform"
            >
              Again
            </button>
          )}
        </div>
      </div>
    </GlassModal>
  );
}
