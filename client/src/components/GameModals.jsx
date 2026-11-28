import { UNO_COLORS, UNO_HEX } from '@uno/shared';
import { GlassModal } from '@/components/GlassModal.jsx';
import { CrownIcon, MiniUnoCard } from '@/components/Icons.jsx';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';

const COLOR_LABEL = { red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue' };
const VALUE_LABEL = {
  reverse: 'Reverse',
  skip: 'Skip',
  wild: 'Wild',
  wild4: 'Wild +4'
};

function formatMove(item) {
  const color = item.color ? `${COLOR_LABEL[item.color] || item.color} ` : '';
  const val = VALUE_LABEL[item.value] || item.value || '';
  if (item.action === 'open') return `Opened ${color}${val}`;
  if (item.action === 'drew') {
    const n = Number.parseInt(String(item.value).replace('+', ''), 10) || 1;
    return `Drew ${n} ${n === 1 ? 'card' : 'cards'}`;
  }
  if (item.action === 'penalty') return `Penalty ${item.value || '+2'}`;
  if (item.action === 'timeout') return `Timeout ${item.value || '+1'}`;
  if (item.action === 'passed') return 'Passed turn';
  if (item.action === 'wild') return `Played ${val}${item.color ? ` · ${COLOR_LABEL[item.color]}` : ''}`;
  if (item.action === 'twin') return `Twin ${color}${val}`;
  return `Played ${color}${val}`;
}

export function MoveHistoryModal({ open, onClose }) {
  const history = useGameStore((s) => s.history);
  const opponents = useGameStore((s) => s.opponents);
  const visible = history.slice(0, Math.max(5, opponents.length + 1));

  return (
    <GlassModal open={open} onClose={onClose} ariaLabel="Move History">
      <div className="max-h-[60dvh] overflow-y-auto no-scrollbar divide-y divide-white/[0.12]">
        {visible.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 flex flex-col gap-0.5">
              <span className="text-[14px] font-medium text-white/95 leading-snug truncate">
                {item.player}
              </span>
              <span className="text-[14px] font-normal text-white/60 leading-snug truncate">
                {formatMove(item)}
              </span>
            </div>
            <MiniUnoCard item={item} />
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
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/35 backdrop-blur-[2px]"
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
    <GlassModal open showClose={false} ariaLabel={isPenalty ? 'Vote Penalty' : 'Vote Kick'} maxWidth="w-[min(88vw,286px)]">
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
  const isBotMatch = useRoomStore((s) => Boolean(s.currentRoom?.isBotMatch));

  return (
    <GlassModal open={Boolean(opponent)} onClose={onClose} ariaLabel="Player Action" maxWidth="w-[min(88vw,280px)]">
      {opponent && (
        <div className="p-4 flex flex-col gap-3 text-center">
          <span className="text-[16px] font-medium text-white/95">{opponent.name}</span>
          <div className={`grid gap-2 ${isBotMatch ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <button
              type="button"
              onClick={() => {
                startVoteKick(opponent, 'penalty');
                onClose();
              }}
              className="h-10 rounded-[12px] bg-[#F7B500] text-[#1E202B] text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform"
            >
              Penalty +2
            </button>
            {!isBotMatch && (
              <button
                type="button"
                onClick={() => {
                  startVoteKick(opponent, 'kick');
                  onClose();
                }}
                className="h-10 rounded-[12px] bg-[#E53935] text-white text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform"
              >
                Kick
              </button>
            )}
          </div>
        </div>
      )}
    </GlassModal>
  );
}

export function PodiumModal() {
  const podium = useGameStore((s) => s.podium);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const myId = useRoomStore((s) => s.myId);
  const startMatch = useRoomStore((s) => s.startMatch);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  if (!podium.length) return null;
  const isHost = currentRoom?.hostId === myId;

  return (
    <GlassModal open showClose={false} ariaLabel="Podium" maxWidth="w-[min(88vw,300px)]">
      <div className="p-4 flex flex-col items-center gap-3">
        <div className="text-[#F7B500]">
          <CrownIcon />
        </div>
        <ul className="w-full divide-y divide-white/[0.1] rounded-[12px] bg-white/[0.05] overflow-hidden">
          {podium.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center justify-between px-3.5 py-2.5 text-[14px] font-medium text-white/92"
            >
              <span>
                #{entry.rank} {entry.name}
              </span>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2 w-full pt-1">
          <button
            type="button"
            onClick={leaveRoom}
            className="h-10 rounded-[12px] bg-white/10 text-white/90 text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform"
          >
            Leave
          </button>
          <button
            type="button"
            disabled={!isHost}
            onClick={startMatch}
            className="h-10 rounded-[12px] bg-[#F7B500] text-[#1E202B] text-[14px] font-medium cursor-pointer outline-none active:scale-95 transition-transform disabled:opacity-45"
          >
            Again
          </button>
        </div>
      </div>
    </GlassModal>
  );
}
