import { useEffect, useRef, useState } from 'react';
import { EVENTS, MISTAKE_MODES, UNO_HEX } from '@uno/shared';
import { GameHud } from '@/components/game/GameHud.jsx';
import {
  MoveHistoryModal,
  OppActionModal,
  PodiumModal,
  VoteKickModal,
  WildColorPicker
} from '@/components/game/GameModals.jsx';
import { emitSocket } from '@/net/socket.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';

export function GamePage() {
  const tickTurnTimer = useGameStore((s) => s.tickTurnTimer);
  const startVoteKick = useGameStore((s) => s.startVoteKick);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [oppAction, setOppAction] = useState(null);
  const [unoBanner, setUnoBanner] = useState(null);
  const [wildCall, setWildCall] = useState(null);
  const [sceneReady, setSceneReady] = useState(false);
  const sceneRef = useRef(null);

  useEffect(() => {
    const room = useRoomStore.getState().currentRoom;
    const game = useGameStore.getState();
    if (room && !room.isBotMatch && game.hand.length === 0 && !game.over) {
      emitSocket(EVENTS.GAME_SYNC);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let engine = null;

    import('@/game3d/engine.js').then(({ createGameEngine }) => {
      if (!mounted || !sceneRef.current) return;
      engine = createGameEngine({
        container: sceneRef.current,
        onTapOpponent: (opp) => {
          const mode = useRoomStore.getState().currentRoom?.settings?.mistakeMode;
          if (mode === MISTAKE_MODES.FULL_FREEDOM) {
            setOppAction(opp);
          }
        },
        onTapDiscard: () => setHistoryOpen(true)
      });
      setSceneReady(true);
    });

    return () => {
      mounted = false;
      engine?.dispose();
    };
  }, []);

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

  function handleCatch() {
    const { opponents, history } = useGameStore.getState();
    const room = useRoomStore.getState().currentRoom;
    const mode = room?.settings?.mistakeMode;
    const vulnerable = opponents.find((o) => o.count === 1);
    const target =
      vulnerable ||
      opponents.find((o) => o.name === history[0]?.player) ||
      (opponents.length === 1 ? opponents[0] : null);

    if (mode === MISTAKE_MODES.FULL_FREEDOM) {
      if (target) startVoteKick(target, 'penalty');
      else if (opponents.length > 0) setOppAction(opponents[0]);
    }
  }

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#140f0d] text-white">
      <div
        ref={sceneRef}
        className={`fixed inset-0 h-full w-full touch-none transition-opacity duration-200 ${
          sceneReady ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <GameHud onCatch={handleCatch} />

      {unoBanner && (
        <div className="animate-comic-pop uno-font pointer-events-none fixed top-14 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[#E53935] border-2 border-white/80 px-4 py-1 text-[14px] font-black italic tracking-wider text-[#FFE047] uppercase shadow-lg">
          UNO · {unoBanner}
        </div>
      )}

      {wildCall && (
        <div className="hud-glass animate-comic-pop pointer-events-none fixed top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-1 text-[13px] font-medium">
          <span
            className="h-3 w-3 rounded-full"
            style={{ backgroundColor: UNO_HEX[wildCall.color] || UNO_HEX.red }}
          />
          <span>{wildCall.name}</span>
        </div>
      )}

      <WildColorPicker />
      <MoveHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <VoteKickModal />
      <OppActionModal opponent={oppAction} onClose={() => setOppAction(null)} />
      <PodiumModal />
    </main>
  );
}
