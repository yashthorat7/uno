import { useEffect, useRef, useState } from 'react';
import { MISTAKE_MODES, hasTwinPair } from '@uno/shared';
import { HandDrawIcon } from '@/components/icons/index.js';
import { QuickSettings } from '@/components/ui/QuickSettings.jsx';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { ActionDrawer } from './ActionDrawer.jsx';
import { VoicePlayersMenu } from './VoicePlayersMenu.jsx';

export function GameHud({ onCatch }) {
  const hand = useGameStore((s) => s.hand);
  const opponents = useGameStore((s) => s.opponents);
  const turnSeatId = useGameStore((s) => s.turnSeatId);
  const turnExpiresAt = useGameStore((s) => s.turnExpiresAt);
  const turnSecondsLeft = useGameStore((s) => s.turnSecondsLeft);
  const turnLimit = useGameStore((s) => s.turnLimit);
  const hasDrawn = useGameStore((s) => s.hasDrawn);
  const pendingDraw = useGameStore((s) => s.pendingDraw);
  const mergeTwins = useGameStore((s) => s.mergeTwins);
  const postTurnUnoId = useGameStore((s) => s.postTurnUnoId);
  const unoVulnerableId = useGameStore((s) => s.unoVulnerableId);
  const podium = useGameStore((s) => s.podium);
  const over = useGameStore((s) => s.over);
  const activeVote = useGameStore((s) => s.activeVote);
  const passTurn = useGameStore((s) => s.passTurn);
  const toggleMergeTwins = useGameStore((s) => s.toggleMergeTwins);
  const callUno = useGameStore((s) => s.callUno);
  const sendEmote = useGameStore((s) => s.sendEmote);
  const startVoteKick = useGameStore((s) => s.startVoteKick);

  const currentRoom = useRoomStore((s) => s.currentRoom);
  const myId = useRoomStore((s) => s.myId);
  const voice = useRoomStore((s) => s.voice);
  const toggleMute = useRoomStore((s) => s.toggleMute);
  const toggleSpeakerMute = useRoomStore((s) => s.toggleSpeakerMute);
  const togglePeerMute = useRoomStore((s) => s.togglePeerMute);
  const toggleHostMute = useRoomStore((s) => s.toggleHostMute);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const returnToLobby = useRoomStore((s) => s.returnToLobby);

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const voiceWrapRef = useRef(null);
  const actWrapRef = useRef(null);

  const voiceCall = Boolean(currentRoom?.settings?.voiceCall);
  const isBotMatch = Boolean(currentRoom?.isBotMatch);
  const isHostLobby = !isBotMatch && currentRoom?.hostId === myId;
  const roomSettings = currentRoom?.settings;
  const fullFreedom = roomSettings?.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
  const unoRuleOn = roomSettings?.unoRule !== false;
  const allowTwins = roomSettings?.allowTwins !== false;
  const isMyTurn = turnSeatId === myId && !over && podium.length === 0;
  const hasTurnTimer = turnLimit > 0 && Boolean(turnExpiresAt) && !over && podium.length === 0;
  const gameEnded = over || podium.length > 0;
  const spectating = gameEnded || hand.length === 0;
  const showStickers = !spectating && (allowTwins || unoRuleOn);
  const canEmote = !gameEnded && (hand.length > 0 || opponents.length > 0);
  const canCallUno =
    unoRuleOn &&
    !over &&
    ((hand.length === 2 && turnSeatId === myId) ||
      (hand.length === 1 && postTurnUnoId === myId && unoVulnerableId === myId));
  const canTwin = allowTwins && !over && hasTwinPair(hand, roomSettings);

  useEffect(() => {
    const onDown = (e) => {
      if (voiceWrapRef.current && !voiceWrapRef.current.contains(e.target)) setVoiceOpen(false);
      if (actWrapRef.current && !actWrapRef.current.contains(e.target)) setActOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  const activeVotes = activeVote?.votes || (activeVote?.targetId ? [activeVote] : []);
  const kickVotes = activeVotes.filter((v) => v.kind !== 'penalty');
  const hasIncomingKickVote = kickVotes.some(
    (v) => v.targetId !== myId && v.expiresAt > nowMs
  );

  useEffect(() => {
    const votes = activeVote?.votes || (activeVote?.targetId ? [activeVote] : []);
    const needVoteAnim =
      voiceOpen && votes.some((v) => v.kind !== 'penalty' && v.expiresAt > Date.now());
    if (!hasTurnTimer && !needVoteAnim) return undefined;
    setNowMs(Date.now());

    let rafId = 0;
    const tick = () => {
      if (!document.hidden) setNowMs(Date.now());
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasTurnTimer, voiceOpen, activeVote]);

  const turnRatio = hasTurnTimer
    ? Math.max(0, Math.min(1, (turnExpiresAt - nowMs) / (turnLimit * 1000)))
    : 1;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 text-[14px]">
      <VoicePlayersMenu
        opponents={opponents}
        voiceCall={voiceCall}
        isBotMatch={isBotMatch}
        fullFreedom={fullFreedom}
        myId={myId}
        isHost={isHostLobby}
        voice={voice}
        kickVotes={kickVotes}
        hasIncomingKickVote={hasIncomingKickVote}
        nowMs={nowMs}
        open={voiceOpen}
        onToggleOpen={() => setVoiceOpen((v) => !v)}
        wrapRef={voiceWrapRef}
        toggleMute={toggleMute}
        toggleSpeakerMute={toggleSpeakerMute}
        togglePeerMute={togglePeerMute}
        toggleHostMute={toggleHostMute}
        startVoteKick={startVoteKick}
      />

      <div className="pointer-events-auto">
        <QuickSettings
          variant="glass"
          inGame
          turnTimer={{
            active: hasTurnTimer,
            isMyTurn,
            ratio: turnRatio,
            urgent: isMyTurn && turnSecondsLeft <= 5
          }}
          onLeave={leaveRoom}
          onReturnLobby={isHostLobby ? returnToLobby : null}
        />
      </div>

      {!spectating && isMyTurn && pendingDraw === 0 && (hasDrawn || fullFreedom) && (
        <div className="pointer-events-auto fixed left-[max(0.7rem,env(safe-area-inset-left))] bottom-[max(0.7rem,env(safe-area-inset-bottom))] sm:left-[max(14px,env(safe-area-inset-left))] sm:bottom-[max(14px,env(safe-area-inset-bottom))] z-30">
          <button
            type="button"
            aria-label="Pass"
            onClick={passTurn}
            style={{ filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.42))' }}
            className="animate-comic-pop bg-transparent border-0 p-0.5 flex items-center justify-center cursor-pointer outline-none active:scale-[0.88] active:-rotate-6 transition-transform duration-150"
          >
            <HandDrawIcon />
          </button>
        </div>
      )}

      <ActionDrawer
        canEmote={canEmote}
        showStickers={showStickers}
        allowTwins={allowTwins}
        unoRuleOn={unoRuleOn}
        mergeTwins={mergeTwins}
        canTwin={canTwin}
        canCallUno={canCallUno}
        myId={myId}
        open={actOpen}
        onToggleOpen={() => setActOpen((v) => !v)}
        onClose={() => setActOpen(false)}
        wrapRef={actWrapRef}
        sendEmote={sendEmote}
        toggleMergeTwins={toggleMergeTwins}
        callUno={callUno}
        onCatch={onCatch}
      />
    </div>
  );
}
