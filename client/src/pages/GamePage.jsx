import { useEffect, useRef, useState } from 'react';
import { EVENTS, MISTAKE_MODES } from '@uno/shared';
import { GameHud } from '@/components/game/GameHud.jsx';
import {
  MoveHistoryModal,
  OppActionModal,
  PodiumModal,
  VoteKickModal,
  WildColorPicker
} from '@/components/game/GameModals.jsx';
import { CaughtSticker, UnoSticker } from '@/components/icons/index.js';
import { Spinner } from '@/components/ui/Spinner.jsx';
import { emitSocket } from '@/net/socket.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';

export function GamePage() {
  const tickTurnTimer = useGameStore((s) => s.tickTurnTimer);
  const startVoteKick = useGameStore((s) => s.startVoteKick);
  const pendingDraw = useGameStore((s) => s.pendingDraw);
  const over = useGameStore((s) => s.over);
  const podiumLen = useGameStore((s) => s.podium.length);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [oppAction, setOppAction] = useState(null);
  const [unoPopup, setUnoPopup] = useState(null);
  const [caughtPopup, setCaughtPopup] = useState(null);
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
        onTapDiscard: () => setHistoryOpen(true),
        onReady: () => {
          if (mounted) setSceneReady(true);
        }
      });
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
    let caughtT = null;
    const unsubSnap = eventBus.on('game:snapshot', () => {
      clearTimeout(unoT);
      clearTimeout(caughtT);
      setUnoPopup(null);
      setCaughtPopup(null);
    });
    const unsubUno = eventBus.on('game:uno', (payload) => {
      clearTimeout(unoT);
      clearTimeout(caughtT);
      setCaughtPopup(null);
      setUnoPopup({ playerName: payload?.playerName || 'Player', key: Date.now() });
      unoT = setTimeout(() => setUnoPopup(null), 1400);
    });
    const unsubCaught = eventBus.on('game:caught', (payload) => {
      clearTimeout(unoT);
      clearTimeout(caughtT);
      setUnoPopup(null);
      setCaughtPopup({
        catcherName: payload?.catcherName || 'Player',
        targetName: payload?.targetName || 'Player',
        key: Date.now()
      });
      caughtT = setTimeout(() => setCaughtPopup(null), 2000);
    });
    return () => {
      clearTimeout(unoT);
      clearTimeout(caughtT);
      unsubSnap();
      unsubUno();
      unsubCaught();
    };
  }, []);

  function handleCatch() {
    const { opponents, history, catchUno } = useGameStore.getState();
    const room = useRoomStore.getState().currentRoom;
    const mode = room?.settings?.mistakeMode;
    if (mode !== MISTAKE_MODES.FULL_FREEDOM) {
      catchUno();
      return;
    }
    const vulnerable = opponents.find((o) => o.count === 1);
    const target =
      vulnerable ||
      opponents.find((o) => o.id === history[0]?.playerId || o.name === history[0]?.player) ||
      (opponents.length === 1 ? opponents[0] : null);
    if (target) startVoteKick(target, 'penalty');
    else if (opponents.length > 0) setOppAction(opponents[0]);
  }

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#F6F7FB] text-white">
      <div
        ref={sceneRef}
        className={`fixed inset-0 h-full w-full touch-none transition-opacity duration-300 ${
          sceneReady ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        aria-hidden={sceneReady}
        className={`fixed inset-0 z-50 bg-[#F6F7FB] flex items-center justify-center transition-opacity duration-300 ${
          sceneReady ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <Spinner className="w-7 h-7 text-[#1E202B]/45" />
      </div>

      <GameHud onCatch={handleCatch} />

      {pendingDraw > 0 && !over && podiumLen === 0 && (
        <div className="pointer-events-none fixed top-3 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-1.5">
          <div className="hud-glass animate-comic-pop rounded-full px-3 py-1 text-[13px] font-semibold tabular-nums text-[#FFE047]">
            +{pendingDraw}
          </div>
        </div>
      )}

      {unoPopup && (
        <div
          key={unoPopup.key}
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4"
        >
          <div className="animate-comic-pop flex flex-col items-center gap-0.5 text-center">
            <span
              className="uno-font italic text-[24px] sm:text-[30px] font-black tracking-tight text-white leading-none -rotate-2"
              style={{
                WebkitTextStroke: '4px #1E202B',
                paintOrder: 'stroke fill',
                filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.55))'
              }}
            >
              {unoPopup.playerName} said
            </span>
            <UnoSticker className="w-[188px] h-[82px] sm:w-[228px] sm:h-[99px] drop-shadow-[0_10px_22px_rgba(0,0,0,0.52)]" />
          </div>
        </div>
      )}

      {caughtPopup && (
        <div
          key={caughtPopup.key}
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4"
        >
          <div className="animate-comic-pop flex flex-col items-center gap-0.5 text-center">
            <span
              className="uno-font italic text-[22px] sm:text-[26px] font-black tracking-tight text-white leading-none -rotate-2"
              style={{
                WebkitTextStroke: '4px #1E202B',
                paintOrder: 'stroke fill',
                filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.55))'
              }}
            >
              {caughtPopup.catcherName} has
            </span>
            <CaughtSticker className="w-[192px] h-[84px] sm:w-[228px] sm:h-[99px] drop-shadow-[0_10px_22px_rgba(0,0,0,0.52)]" />
            <span
              className="uno-font italic text-[24px] sm:text-[28px] font-black tracking-tight text-[#FFE047] leading-none -rotate-1"
              style={{
                WebkitTextStroke: '4px #1E202B',
                paintOrder: 'stroke fill',
                filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.55))'
              }}
            >
              {caughtPopup.targetName}
            </span>
          </div>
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
