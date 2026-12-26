import { useEffect, useRef, useState } from 'react';
import { EVENTS, MISTAKE_MODES } from '@uno/shared';
import { GameHud } from '@/components/game/GameHud.jsx';
import {
  MoveHistoryModal,
  OppActionModal,
  VoteKickModal,
  WildColorPicker
} from '@/components/game/GameModals.jsx';
import { WinnerOverlay } from '@/components/game/WinnerOverlay.jsx';
import { CaughtSticker, UnoSticker } from '@/components/icons/index.js';
import { Spinner } from '@/components/ui/Spinner.jsx';
import { emitSocket } from '@/net/socket.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';

export function GamePage() {
  const tickTurnTimer = useGameStore((s) => s.tickTurnTimer);
  const startVoteKick = useGameStore((s) => s.startVoteKick);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [oppAction, setOppAction] = useState(null);
  const [unoPopup, setUnoPopup] = useState(null);
  const [caughtPopup, setCaughtPopup] = useState(null);
  const [sceneReady, setSceneReady] = useState(false);
  const sceneRef = useRef(null);

  useEffect(() => {
    const room = useRoomStore.getState().currentRoom;
    const game = useGameStore.getState();
    if (!room || room.isBotMatch || game.hand.length > 0 || game.over) return undefined;
    const timer = setTimeout(() => {
      const g = useGameStore.getState();
      if (g.hand.length === 0 && g.opponents.length === 0 && !g.over) {
        emitSocket(EVENTS.GAME_SYNC);
      }
    }, 250);
    return () => clearTimeout(timer);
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
    let activeT = null;
    let activeKind = null;
    let popupSeq = 0;
    const queue = [];

    function showNext() {
      const next = queue.shift();
      if (!next) {
        activeKind = null;
        setUnoPopup(null);
        setCaughtPopup(null);
        return;
      }
      activeKind = next.kind;
      if (next.kind === 'uno') {
        setCaughtPopup(null);
        setUnoPopup({ playerName: next.playerName, key: next.key });
      } else {
        setUnoPopup(null);
        setCaughtPopup({
          catcherName: next.catcherName,
          targetName: next.targetName,
          key: next.key
        });
      }
      activeT = setTimeout(() => {
        activeT = null;
        showNext();
      }, next.duration);
    }

    function enqueue(item) {
      if (!activeKind) {
        queue.push(item);
        showNext();
      } else {
        queue.push(item);
      }
    }

    const unsubSnap = eventBus.on('game:snapshot', (payload) => {
      if (payload?.history?.length > 0 || payload?.podium?.length > 0) return;
      clearTimeout(activeT);
      activeT = null;
      activeKind = null;
      queue.length = 0;
      setUnoPopup(null);
      setCaughtPopup(null);
    });
    const unsubUno = eventBus.on('game:uno', (payload) => {
      enqueue({
        kind: 'uno',
        playerName: payload?.playerName || 'Player',
        key: ++popupSeq,
        duration: 1400
      });
    });
    const unsubCaught = eventBus.on('game:caught', (payload) => {
      enqueue({
        kind: 'caught',
        catcherName: payload?.catcherName || 'Player',
        targetName: payload?.targetName || 'Player',
        key: ++popupSeq,
        duration: 2000
      });
    });
    return () => {
      clearTimeout(activeT);
      queue.length = 0;
      unsubSnap();
      unsubUno();
      unsubCaught();
    };
  }, []);

  function handleCatch() {
    const { opponents, history, unoVulnerableId, catchUno } = useGameStore.getState();
    const myId = useRoomStore.getState().myId;
    const room = useRoomStore.getState().currentRoom;
    const mode = room?.settings?.mistakeMode;
    if (mode !== MISTAKE_MODES.FULL_FREEDOM || (unoVulnerableId && unoVulnerableId !== myId)) {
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
      <WinnerOverlay />
    </main>
  );
}
