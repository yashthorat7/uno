import { useEffect, useRef, useState } from 'react';
import { UNO_HEX } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { Icon } from '@/ui/shared/Icon.jsx';
import { DiscardHistoryDrawer } from '@/ui/game/DiscardHistoryDrawer.jsx';
import { EmoteWheel } from '@/ui/game/EmoteWheel.jsx';
import { GameHud } from '@/ui/game/GameHud.jsx';
import { VoteKickModal } from '@/ui/game/VoteKickModal.jsx';
import { WildColorPicker } from '@/ui/game/WildColorPicker.jsx';

export function GameView() {
  const podium = useGameStore((s) => s.podium);
  const startVoteKick = useGameStore((s) => s.startVoteKick);
  const tickTurnTimer = useGameStore((s) => s.tickTurnTimer);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const myId = useRoomStore((s) => s.myId);
  const startMatch = useRoomStore((s) => s.startMatch);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [emotesOpen, setEmotesOpen] = useState(false);
  const [unoBanner, setUnoBanner] = useState(null);
  const [wildCall, setWildCall] = useState(null);
  const sceneRef = useRef(null);

  const isHost = currentRoom?.hostId === myId;

  useEffect(() => {
    let mounted = true;
    let engine = null;

    import('@/game3d/engine.js').then(({ createGameEngine }) => {
      if (!mounted || !sceneRef.current) return;
      engine = createGameEngine({
        container: sceneRef.current,
        onTapOpponent: (opp) => startVoteKick(opp),
        onTapDiscard: () => setHistoryOpen(true)
      });
    });

    return () => {
      mounted = false;
      engine?.dispose();
    };
  }, [startVoteKick]);

  useEffect(() => {
    const timer = setInterval(tickTurnTimer, 1000);
    return () => clearInterval(timer);
  }, [tickTurnTimer]);

  useEffect(() => {
    let unoT = null;
    let wildT = null;
    const unsubUno = eventBus.on('game:uno', (payload) => {
      setUnoBanner(payload?.playerName || 'UNO');
      clearTimeout(unoT);
      unoT = setTimeout(() => setUnoBanner(null), 2600);
    });
    const unsubWild = eventBus.on('game:wild', (payload) => {
      setWildCall({ color: payload?.color || 'red', name: payload?.playerName || '' });
      clearTimeout(wildT);
      wildT = setTimeout(() => setWildCall(null), 3500);
    });
    return () => {
      clearTimeout(unoT);
      clearTimeout(wildT);
      unsubUno();
      unsubWild();
    };
  }, []);

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#140f0d]">
      <div id="scene-container" ref={sceneRef} className="fixed inset-0 h-full w-full touch-none" />

      <GameHud
        onOpenHistory={() => setHistoryOpen(true)}
        onToggleEmotes={() => setEmotesOpen((v) => !v)}
      />

      {unoBanner && (
        <div className="animate-comic-pop uno-red pointer-events-none fixed top-16 left-1/2 z-40 -translate-x-1/2 rounded-full px-5 py-2 text-sm font-black tracking-wider uppercase">
          UNO · {unoBanner}
        </div>
      )}

      {wildCall && (
        <div className="hud-glass animate-comic-pop pointer-events-none fixed top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold">
          <span
            className="h-3 w-3 rounded-full"
            style={{ backgroundColor: UNO_HEX[wildCall.color] || UNO_HEX.red }}
          />
          <span>{wildCall.name}</span>
        </div>
      )}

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
              <ComicButton variant="cream" onClick={leaveRoom} className="py-3 text-sm">
                Leave
              </ComicButton>
              <ComicButton
                variant="yellow"
                disabled={!isHost}
                onClick={startMatch}
                className="py-3 text-sm"
              >
                Again
              </ComicButton>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
