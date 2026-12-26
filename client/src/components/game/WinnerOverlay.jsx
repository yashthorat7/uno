import { useEffect, useRef } from 'react';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';

const RANK_ORDINAL_COLOR = {
  1: 'text-[#D97706]',
  2: 'text-[#64748B]',
  3: 'text-[#C26A2B]'
};

const AURA_STYLES = {
  1: 'bg-[radial-gradient(circle,rgba(247,181,0,0.24)_0%,transparent_70%)]',
  2: 'bg-[radial-gradient(circle,rgba(148,163,184,0.18)_0%,transparent_70%)]',
  3: 'bg-[radial-gradient(circle,rgba(217,119,6,0.14)_0%,transparent_70%)]',
  last: 'bg-[radial-gradient(circle,rgba(59,130,246,0.15)_0%,transparent_70%)]',
  left: 'bg-[radial-gradient(circle,rgba(148,163,184,0.16)_0%,transparent_70%)]'
};

function formatOrdinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const mod10 = n % 10;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}

function getUniformHeadDims(totalCount, hasMiddleList) {
  if (totalCount === 1) {
    return {
      head: 'w-[280px] h-[300px] sm:w-[340px] sm:h-[360px] mland:w-[210px] mland:h-[210px]',
      box: 'w-[284px] sm:w-[344px] mland:w-[214px]'
    };
  }
  if (totalCount <= 2) {
    return {
      head: 'w-[210px] h-[210px] sm:w-[244px] sm:h-[244px] mland:w-[176px] mland:h-[176px]',
      box: 'w-[212px] sm:w-[246px] mland:w-[178px]'
    };
  }
  if (totalCount === 3) {
    return {
      head: 'w-[172px] h-[172px] sm:w-[212px] sm:h-[212px] mland:w-[156px] mland:h-[156px]',
      box: 'w-[172px] sm:w-[214px] mland:w-[158px]'
    };
  }
  if (!hasMiddleList) {
    return {
      head: 'w-[162px] h-[162px] sm:w-[198px] sm:h-[198px] mland:w-[148px] mland:h-[148px]',
      box: 'w-[162px] sm:w-[200px] mland:w-[150px]'
    };
  }
  if (totalCount <= 6) {
    return {
      head: 'w-[152px] h-[152px] sm:w-[186px] sm:h-[186px] mland:w-[136px] mland:h-[136px]',
      box: 'w-[152px] sm:w-[188px] mland:w-[138px]'
    };
  }
  return {
    head: 'w-[144px] h-[144px] sm:w-[174px] sm:h-[174px] mland:w-[126px] mland:h-[126px]',
    box: 'w-[144px] sm:w-[176px] mland:w-[128px]'
  };
}

const shortName = (n, max = 11) => (n && n.length > max ? `${n.slice(0, max)}…` : n || 'Player');

export function WinnerOverlay() {
  const podium = useGameStore((s) => s.podium);
  const opponents = useGameStore((s) => s.opponents);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const seats = useRoomStore((s) => s.seats);
  const myId = useRoomStore((s) => s.myId);
  const myAvatarConfig = useProfileStore((s) => s.avatarConfig);
  const playAgain = useRoomStore((s) => s.playAgain);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const canvasHostRef = useRef(null);
  const slotRefs = useRef(new Map());

  const totalCount = podium.length;
  const activeEntries = podium.filter((p) => !p.left);
  const leftEntries = podium.filter((p) => p.left);
  const hasLeft = leftEntries.length > 0;
  const happyCount = hasLeft
    ? Math.min(3, activeEntries.length)
    : totalCount > 1
      ? Math.min(3, totalCount - 1)
      : totalCount;
  const happyEntries = hasLeft ? activeEntries.slice(0, happyCount) : podium.slice(0, happyCount);
  const cryingEntry = hasLeft
    ? leftEntries[leftEntries.length - 1]
    : totalCount >= 2
      ? podium[totalCount - 1]
      : null;
  const middleEntries = hasLeft
    ? [...activeEntries.slice(happyCount), ...leftEntries.slice(0, -1)]
    : totalCount >= 5
      ? podium.slice(3, totalCount - 1)
      : [];
  const renderedHeadEntries = cryingEntry ? [...happyEntries, cryingEntry] : happyEntries;

  const avatarSignature = [...seats, ...opponents]
    .map((p) => `${p?.id || ''}:${JSON.stringify(p?.avatarConfig || null)}`)
    .join('|');
  const mySig = JSON.stringify(myAvatarConfig || null);
  const podiumKey = podium
    .map((p) => `${p.id}:${p.rank}:${p.name}:${p.left ? 1 : 0}`)
    .join('|');

  useEffect(() => {
    if (!renderedHeadEntries.length || !canvasHostRef.current) return undefined;
    const byId = new Map();
    if (myId && myAvatarConfig) byId.set(myId, myAvatarConfig);
    for (const p of [...opponents, ...seats, ...podium]) {
      if (p?.id && p.avatarConfig) byId.set(p.id, p.avatarConfig);
    }
    const specs = renderedHeadEntries.map((entry, idx) => ({
      id: entry.id,
      name: entry.name,
      rank: entry.rank || idx + 1,
      left: Boolean(entry.left),
      totalCount,
      avatarConfig: byId.get(entry.id) || {},
      el: slotRefs.current.get(entry.id) || null
    }));

    let active = true;
    let rendererCtrl = null;
    import('@/game3d/avatar/winnerHeadsRenderer.js').then(({ createWinnerHeadsRenderer }) => {
      if (!active || !canvasHostRef.current) return;
      rendererCtrl = createWinnerHeadsRenderer(canvasHostRef.current, specs);
    });
    return () => {
      active = false;
      rendererCtrl?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [podiumKey, avatarSignature, mySig, myId, myAvatarConfig]);

  if (!totalCount) return null;

  const canPlayAgain = Boolean(currentRoom?.isBotMatch || currentRoom?.hostId === myId);
  const { head: headSizeClass, box: slotWidthClass } = getUniformHeadDims(
    totalCount,
    middleEntries.length > 0
  );

  const first = happyEntries[0] || null;
  const secondThird = happyEntries.slice(1);

  function bindSlotRef(id) {
    return (el) => {
      if (el) slotRefs.current.set(id, el);
      else slotRefs.current.delete(id);
    };
  }

  function renderHeadSlot(entry, isCrying = false) {
    const rank = entry.rank || 1;
    const isLeft = Boolean(entry.left);
    const aura = isLeft ? AURA_STYLES.left : isCrying ? AURA_STYLES.last : AURA_STYLES[rank] || '';
    const ordColor = isLeft
      ? 'text-[#94A3B8]'
      : isCrying
        ? 'text-[#2563EB]'
        : RANK_ORDINAL_COLOR[rank] || 'text-[#64748B]';
    const nameColor = isLeft ? 'text-[#64748B]' : 'text-[#1E202B]';
    const ordText = formatOrdinal(rank);

    return (
      <div
        key={entry.id}
        data-winner-slot={rank}
        data-winner-left={isLeft ? 'true' : undefined}
        className={`relative flex flex-col items-center shrink-0 ${slotWidthClass} ${
          isLeft ? 'opacity-65' : ''
        }`}
      >
        {aura && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 ${headSizeClass} rounded-full ${aura}`}
          />
        )}
        <div
          ref={bindSlotRef(entry.id)}
          className={`relative ${headSizeClass} shrink-0`}
        />
        <div
          className={`relative ${
            totalCount === 1 ? 'mt-0 text-[18px] sm:text-[20px]' : '-mt-3 text-[15px] sm:text-[16px]'
          } w-full flex items-baseline justify-center gap-1 leading-tight`}
        >
          <span className={`font-semibold tracking-tight shrink-0 ${ordColor}`}>{ordText}</span>
          <span className={`truncate font-medium ${nameColor}`}>{shortName(entry.name)}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Match Results"
      className="fixed inset-0 z-40 bg-[#1E202B]/40 flex items-center justify-center p-4 sm:p-6 mland:p-4"
    >
      <div className="animate-comic-pop relative w-full h-full max-w-3xl rounded-[26px] bg-[#F6F7FB] border-2 border-[#E3E7F0] shadow-[0_24px_60px_rgba(16,18,28,0.28)] flex flex-col justify-between overflow-hidden p-4 sm:p-6 mland:p-3.5">
        <PatternBackdrop contained subtle />

        <div
          ref={canvasHostRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
        />

        <div className="no-scrollbar relative z-20 flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-evenly gap-2 sm:gap-3 mland:flex-row mland:flex-wrap mland:justify-center mland:content-evenly mland:gap-x-5 mland:gap-y-2 py-1">
          {first && (
            <div className="order-1 mland:order-1 flex justify-center">
              {renderHeadSlot(first, false)}
            </div>
          )}

          {secondThird.length > 0 && (
            <div className="order-2 mland:order-2 flex items-center justify-center gap-2 sm:gap-7 mland:gap-5">
              {secondThird.map((entry) => renderHeadSlot(entry, false))}
            </div>
          )}

          {middleEntries.length > 0 && (
            <div className="order-3 mland:order-4 mland:basis-full w-full max-w-[300px] sm:max-w-[380px] mland:max-w-[660px] flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 px-2 py-1 mx-auto">
              {middleEntries.map((entry) => {
                const rank = entry.rank;
                const isLeft = Boolean(entry.left);
                return (
                  <div
                    key={entry.id}
                    data-winner-list={rank}
                    data-winner-left={isLeft ? 'true' : undefined}
                    className={`flex items-baseline gap-1.5 text-[14.5px] sm:text-[15.5px] leading-snug ${
                      isLeft ? 'opacity-60' : ''
                    }`}
                  >
                    <span
                      className={`font-medium tabular-nums ${
                        isLeft ? 'text-[#94A3B8]' : 'text-[#64748B]'
                      }`}
                    >
                      {formatOrdinal(rank)}
                    </span>
                    <span className={`font-medium ${isLeft ? 'text-[#64748B]' : 'text-[#1E202B]/80'}`}>
                      {shortName(entry.name, 12)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {cryingEntry && (
            <div className="order-4 mland:order-3 flex justify-center">
              {renderHeadSlot(cryingEntry, true)}
            </div>
          )}
        </div>

        <div className="relative z-20 shrink-0 pt-2 sm:pt-3 mland:pt-1.5 max-w-sm mx-auto w-full">
          {canPlayAgain ? (
            <div className="grid grid-cols-2 gap-3">
              <PushButton color="red" onClick={leaveRoom}>
                Leave
              </PushButton>
              <PushButton color="blue" onClick={playAgain}>
                Again
              </PushButton>
            </div>
          ) : (
            <div className="max-w-[200px] mx-auto w-full">
              <PushButton color="red" onClick={leaveRoom}>
                Leave
              </PushButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
