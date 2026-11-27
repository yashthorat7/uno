import { useEffect, useState } from 'react';
import { UNO_HEX, canTwinMerge } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { Icon } from '@/ui/shared/Icon.jsx';
import { DiscardHistoryDrawer } from '@/ui/game/DiscardHistoryDrawer.jsx';
import { EmoteWheel } from '@/ui/game/EmoteWheel.jsx';
import { GameHud } from '@/ui/game/GameHud.jsx';
import { VoteKickModal } from '@/ui/game/VoteKickModal.jsx';
import { WildColorPicker } from '@/ui/game/WildColorPicker.jsx';

const CARD_TONE = {
  red: 'uno-red',
  yellow: 'uno-yellow',
  green: 'uno-green',
  blue: 'uno-blue',
  wild: 'bg-[#1D1D1F] text-white shadow-[0_8px_22px_rgba(29,29,31,0.28)]'
};

function cardLabel(value) {
  if (value === 'wild') return 'W';
  if (value === 'wild4') return '+4';
  if (value === 'skip') return '⊘';
  if (value === 'reverse') return '⇄';
  return value;
}

export function GameView({ onOpenSettings }) {
  const hand = useGameStore((s) => s.hand);
  const opponents = useGameStore((s) => s.opponents);
  const discardTop = useGameStore((s) => s.discardTop);
  const activeColor = useGameStore((s) => s.activeColor);
  const mergeTwins = useGameStore((s) => s.mergeTwins);
  const lastEmote = useGameStore((s) => s.lastEmote);
  const podium = useGameStore((s) => s.podium);
  const playCard = useGameStore((s) => s.playCard);
  const drawCard = useGameStore((s) => s.drawCard);
  const startVoteKick = useGameStore((s) => s.startVoteKick);
  const resetDummyMatch = useGameStore((s) => s.resetDummyMatch);
  const tickTurnTimer = useGameStore((s) => s.tickTurnTimer);
  const returnToLobby = useRoomStore((s) => s.returnToLobby);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [emotesOpen, setEmotesOpen] = useState(false);

  useEffect(() => {
    const timer = setInterval(tickTurnTimer, 1000);
    return () => clearInterval(timer);
  }, [tickTurnTimer]);

  const twinIds = new Set();
  if (mergeTwins) {
    for (let i = 0; i < hand.length; i++) {
      for (let j = i + 1; j < hand.length; j++) {
        if (canTwinMerge(hand[i], hand[j])) {
          twinIds.add(hand[i].id);
          twinIds.add(hand[j].id);
        }
      }
    }
  }

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-between overflow-hidden bg-gradient-to-b from-[#493226] via-[#37241B] to-[#271812] px-4 pt-18 pb-22 sm:pt-24">
      <div
        id="scene-container"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div
          className="h-72 w-72 rounded-full border-4 border-[#FFCC00]/30 bg-[#5C3F30]/55 sm:h-96 sm:w-96"
          style={{
            boxShadow: `0 0 0 6px ${UNO_HEX[activeColor]}66, 0 0 90px rgba(255,216,155,0.22)`
          }}
        />
      </div>

      <section className="relative z-10 flex flex-wrap items-center justify-center gap-2.5 sm:mt-4">
        {opponents.map((opp) => (
          <button
            key={opp.id}
            type="button"
            onClick={() => startVoteKick(opp)}
            className="uno-pill flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-[#1D1D1F]"
          >
            <span>{opp.name}</span>
            <span className="uno-yellow rounded-full px-2 py-0.5 text-[11px]">{opp.count}</span>
          </button>
        ))}
      </section>

      <section className="relative z-10 flex items-center gap-6">
        <button
          type="button"
          onClick={drawCard}
          aria-label="Draw Card"
          className="uno-btn flex h-30 w-21 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-white bg-[#1D1D1F] shadow-[0_10px_28px_rgba(0,0,0,0.35)]"
        >
          <span className="uno-red rounded-full px-2.5 py-0.5 text-xs font-bold">UNO</span>
        </button>

        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          aria-label="Discard Pile"
          className={`uno-btn ${CARD_TONE[discardTop.color] || CARD_TONE.wild} flex h-30 w-21 cursor-pointer items-center justify-center rounded-2xl border-2 border-white text-3xl font-bold`}
        >
          {cardLabel(discardTop.value)}
        </button>
      </section>

      <section className="relative z-10 flex w-full flex-col items-center gap-2">
        {lastEmote && (
          <div className="uno-pill animate-comic-pop rounded-full px-3.5 py-1 text-xs font-bold text-[#1D1D1F]">
            {lastEmote.glyph || lastEmote.label}
          </div>
        )}

        <div className="no-scrollbar w-full overflow-x-auto px-2 py-2">
          <div className="mx-auto flex w-max items-end gap-1.5">
            {hand.map((card) => {
              const isTwin = twinIds.has(card.id);
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => playCard(card.id)}
                  className={`uno-btn ${CARD_TONE[card.color] || CARD_TONE.wild} flex h-20 w-13 shrink-0 cursor-pointer items-center justify-center rounded-2xl border-2 border-white text-lg font-bold sm:h-24 sm:w-16 sm:text-xl ${
                    isTwin ? '-translate-y-1.5 ring-3 ring-[#FFCC00]' : ''
                  }`}
                >
                  {cardLabel(card.value)}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <GameHud
        onOpenHistory={() => setHistoryOpen(true)}
        onToggleEmotes={() => setEmotesOpen((v) => !v)}
        onOpenSettings={onOpenSettings}
      />

      <WildColorPicker />
      <EmoteWheel open={emotesOpen} onClose={() => setEmotesOpen(false)} />
      <DiscardHistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <VoteKickModal />

      {podium.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Podium"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D1D1F]/35 p-4 backdrop-blur-sm"
        >
          <div className="uno-panel animate-comic-pop flex w-full max-w-xs flex-col items-center gap-3 rounded-3xl p-6">
            <div className="text-[#FFCC00]">
              <Icon name="crown" className="h-10 w-10" />
            </div>
            <ul className="flex w-full flex-col gap-2">
              {podium.map((entry) => (
                <li
                  key={entry.id}
                  className="uno-pill flex items-center justify-between rounded-2xl px-4 py-2.5 text-sm font-bold text-[#1D1D1F]"
                >
                  <span>
                    #{entry.rank} {entry.name}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-2 grid w-full grid-cols-2 gap-2.5">
              <ComicButton variant="cream" onClick={returnToLobby} className="py-3 text-sm">
                Lobby
              </ComicButton>
              <ComicButton variant="yellow" onClick={resetDummyMatch} className="py-3 text-sm">
                Again
              </ComicButton>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
