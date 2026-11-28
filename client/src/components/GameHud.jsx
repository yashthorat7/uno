import { useEffect, useRef, useState } from 'react';
import { FACE_EMOTES, LIMITS, MISTAKE_MODES } from '@uno/shared';
import {
  CaughtSticker,
  ChevronDownIcon,
  CloseIcon,
  EmoteTriggerIcon,
  GameEmojiIcon,
  HandDrawIcon,
  MicIcon,
  SoundIcon,
  TwinSticker,
  UnoSticker,
  UsersIcon
} from '@/components/Icons.jsx';
import { QuickSettings } from '@/components/QuickSettings.jsx';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { tapHaptic } from '@/utils/haptics.js';

const KICK_R = 10.5;
const KICK_C = 2 * Math.PI * KICK_R;

const shortName = (n) => (n && n.length > 9 ? `${n.slice(0, 9)}…` : n || 'Player');

export function GameHud({ onCatch }) {
  const hand = useGameStore((s) => s.hand);
  const opponents = useGameStore((s) => s.opponents);
  const turnSeatId = useGameStore((s) => s.turnSeatId);
  const turnExpiresAt = useGameStore((s) => s.turnExpiresAt);
  const turnSecondsLeft = useGameStore((s) => s.turnSecondsLeft);
  const turnLimit = useGameStore((s) => s.turnLimit);
  const hasDrawn = useGameStore((s) => s.hasDrawn);
  const mergeTwins = useGameStore((s) => s.mergeTwins);
  const podium = useGameStore((s) => s.podium);
  const over = useGameStore((s) => s.over);
  const activeVote = useGameStore((s) => s.activeVote);
  const drawCard = useGameStore((s) => s.drawCard);
  const passTurn = useGameStore((s) => s.passTurn);
  const toggleMergeTwins = useGameStore((s) => s.toggleMergeTwins);
  const callUno = useGameStore((s) => s.callUno);
  const sendEmote = useGameStore((s) => s.sendEmote);
  const startVoteKick = useGameStore((s) => s.startVoteKick);
  const castVote = useGameStore((s) => s.castVote);

  const currentRoom = useRoomStore((s) => s.currentRoom);
  const myId = useRoomStore((s) => s.myId);
  const voice = useRoomStore((s) => s.voice);
  const toggleMute = useRoomStore((s) => s.toggleMute);
  const toggleSpeakerMute = useRoomStore((s) => s.toggleSpeakerMute);
  const togglePeerMute = useRoomStore((s) => s.togglePeerMute);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [drawPopKey, setDrawPopKey] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const voiceWrapRef = useRef(null);
  const actWrapRef = useRef(null);

  const voiceCall = Boolean(currentRoom?.settings?.voiceCall);
  const isBotMatch = Boolean(currentRoom?.isBotMatch);
  const fullFreedom = currentRoom?.settings?.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
  const isMyTurn = turnSeatId === myId && !over && podium.length === 0;
  const spectating = over || podium.length > 0 || hand.length === 0;

  useEffect(() => {
    const onDown = (e) => {
      if (voiceWrapRef.current && !voiceWrapRef.current.contains(e.target)) setVoiceOpen(false);
      if (actWrapRef.current && !actWrapRef.current.contains(e.target)) setActOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  useEffect(() => {
    const needTurnAnim = isMyTurn && turnLimit > 0 && turnExpiresAt;
    const needVoteAnim = voiceOpen && activeVote?.expiresAt;
    if (!needTurnAnim && !needVoteAnim) return undefined;

    let rafId = 0;
    const tick = () => {
      if (!document.hidden) setNowMs(Date.now());
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isMyTurn, turnLimit, turnExpiresAt, voiceOpen, activeVote]);

  const turnRatio =
    isMyTurn && turnLimit > 0 && turnExpiresAt
      ? Math.max(0, Math.min(1, (turnExpiresAt - nowMs) / (turnLimit * 1000)))
      : 1;

  const listH = opponents.length ? Math.min(184, opponents.length * 32 + 2) : 0;
  const voiceHeight = voiceOpen ? 38 + listH : 38;

  function handleDraw() {
    setDrawPopKey((k) => k + 1);
    drawCard();
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-30 text-[14px]">
      {/* top-left compact voice & players capsule */}
      <div
        ref={voiceWrapRef}
        className={`pointer-events-auto fixed top-[max(0.7rem,env(safe-area-inset-top))] left-[max(0.7rem,env(safe-area-inset-left))] sm:top-3.5 sm:left-3.5 z-30 h-[38px] ${
          voiceCall ? 'w-[102px]' : 'w-[38px]'
        }`}
      >
        <div
          style={{ height: `${voiceHeight}px` }}
          className={`hud-glass voice-shell flex flex-col p-[2.5px] ${
            voiceOpen ? 'open' : voiceCall ? 'w-[102px]' : 'w-[38px]'
          }`}
        >
          <div className="flex items-center justify-between gap-0.5 h-[30px] shrink-0">
            {voiceCall && (
              <>
                <button
                  type="button"
                  aria-label={voice.muted ? 'Unmute Mic' : 'Mute Mic'}
                  onClick={() => {
                    tapHaptic(6);
                    toggleMute();
                  }}
                  className={`w-[30px] h-[30px] shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform ${
                    voice.muted ? 'text-[#FF6B6B]' : 'text-white/90'
                  }`}
                >
                  <MicIcon muted={voice.muted} className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  aria-label={voice.speakerMuted ? 'Unmute Speaker' : 'Mute Speaker'}
                  onClick={() => {
                    tapHaptic(6);
                    toggleSpeakerMute();
                  }}
                  className={`w-[30px] h-[30px] shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform ${
                    voice.speakerMuted ? 'text-white/35' : 'text-white/90'
                  }`}
                >
                  <SoundIcon muted={voice.speakerMuted} className="w-4 h-4" strokeWidth={2} />
                </button>
              </>
            )}

            <button
              type="button"
              aria-label="Players"
              aria-expanded={voiceOpen}
              onClick={() => {
                tapHaptic(6);
                setVoiceOpen((v) => !v);
              }}
              className="w-[30px] h-[30px] shrink-0 rounded-full flex items-center justify-center text-white/85 cursor-pointer outline-none active:scale-90 transition-transform"
            >
              {voiceCall || voiceOpen ? (
                <ChevronDownIcon
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    voiceOpen ? 'rotate-180' : ''
                  }`}
                />
              ) : (
                <UsersIcon className="w-4 h-4" />
              )}
            </button>
          </div>

          {voiceOpen && (
            <div className="flex flex-col gap-1 pt-1.5 overflow-y-auto no-scrollbar">
              {opponents.map((p) => {
                const peerMuted = Boolean(voice.mutedPeers?.[p.id]);
                const voteOnPeer = activeVote?.targetId === p.id && activeVote.expiresAt > nowMs;
                const voteRatio = voteOnPeer
                  ? Math.max(0, (activeVote.expiresAt - nowMs) / LIMITS.VOTE_WINDOW_MS)
                  : 0;
                const voteOffset = KICK_C * (1 - voteRatio);

                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-1 h-7 px-1.5 rounded-[9px] bg-white/[0.06]"
                  >
                    <span
                      className={`min-w-0 flex-1 truncate text-[14px] leading-none font-normal ${
                        peerMuted ? 'text-white/40' : 'text-white/90'
                      }`}
                    >
                      {shortName(p.name)}
                    </span>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {voiceCall && (
                        <button
                          type="button"
                          aria-label={peerMuted ? `Unmute ${p.name}` : `Mute ${p.name}`}
                          onClick={() => {
                            tapHaptic(6);
                            togglePeerMute(p.id);
                          }}
                          className={`w-[22px] h-[22px] shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors ${
                            peerMuted ? 'text-[#FF6B6B]' : 'text-white/75'
                          }`}
                        >
                          <SoundIcon muted={peerMuted} className="w-3 h-3" strokeWidth={2} />
                        </button>
                      )}

                      {fullFreedom && (
                        <button
                          type="button"
                          aria-label={`Penalty ${p.name}`}
                          onClick={() => {
                            tapHaptic(6);
                            startVoteKick(p, 'penalty');
                          }}
                          className="h-[20px] px-1 rounded-[6px] bg-white/10 text-[11px] font-medium text-[#F7B500] cursor-pointer outline-none active:scale-90"
                        >
                          +2
                        </button>
                      )}

                      {!isBotMatch && (
                        <button
                          type="button"
                          aria-label={`Kick ${p.name}`}
                          onClick={() => {
                            tapHaptic(6);
                            if (voteOnPeer) castVote(true);
                            else startVoteKick(p, 'kick');
                          }}
                          className={`relative w-[22px] h-[22px] shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors ${
                            voteOnPeer ? 'text-[#FF6B6B]' : 'text-white/75'
                          }`}
                        >
                          {voteOnPeer && (
                            <svg
                              viewBox="0 0 24 24"
                              className="pointer-events-none absolute inset-0 w-full h-full -rotate-90"
                            >
                              <circle
                                cx="12"
                                cy="12"
                                r={KICK_R}
                                fill="none"
                                stroke="rgba(255,255,255,0.14)"
                                strokeWidth={2}
                              />
                              <circle
                                cx="12"
                                cy="12"
                                r={KICK_R}
                                fill="none"
                                stroke="#FF6B6B"
                                strokeWidth={2}
                                strokeLinecap="round"
                                strokeDasharray={KICK_C.toFixed(2)}
                                strokeDashoffset={voteOffset.toFixed(2)}
                              />
                            </svg>
                          )}
                          <CloseIcon className="w-2.5 h-2.5" strokeWidth={2.5} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* top-right compact glass settings + circular turn timer ring */}
      <div className="pointer-events-auto">
        <QuickSettings
          variant="glass"
          inGame
          turnTimer={{
            active: isMyTurn && turnLimit > 0,
            ratio: turnRatio,
            urgent: turnSecondsLeft <= 5
          }}
          onLeave={leaveRoom}
        />
      </div>

      {/* bottom-left naked geometric hand draw + optional pass pill */}
      {!spectating && (
        <div className="pointer-events-auto fixed left-[max(0.7rem,env(safe-area-inset-left))] bottom-[max(0.7rem,env(safe-area-inset-bottom))] sm:left-3.5 sm:bottom-3.5 z-30 flex items-center gap-2">
          <button
            key={drawPopKey}
            type="button"
            aria-label="Draw Card"
            onClick={handleDraw}
            style={{ filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.42))' }}
            className={`bg-transparent border-0 p-0.5 flex items-center justify-center cursor-pointer outline-none active:scale-[0.88] active:-rotate-6 transition-transform duration-150 ${
              drawPopKey > 0 ? 'draw-pop' : ''
            }`}
          >
            <HandDrawIcon />
          </button>

          {(hasDrawn || fullFreedom) && isMyTurn && (
            <button
              type="button"
              onClick={passTurn}
              className="hud-glass h-[34px] px-3.5 rounded-full text-[13px] font-medium tracking-wide cursor-pointer outline-none active:scale-95 transition-transform"
            >
              Pass
            </button>
          )}
        </div>
      )}

      {/* bottom-right compact glass stickers + 2-column emojis */}
      {!spectating && (
        <div
          ref={actWrapRef}
          className="pointer-events-auto fixed right-[max(0.7rem,env(safe-area-inset-right))] bottom-[max(0.7rem,env(safe-area-inset-bottom))] sm:right-3.5 sm:bottom-3.5 z-30 w-[38px] h-[38px]"
        >
          <div className={`hud-glass act-shell ${actOpen ? 'open' : ''}`}>
            <div className="absolute bottom-[2.5px] right-[2.5px] w-[96px] h-[264px] flex flex-col justify-between">
              <div className="act-reveal flex flex-col gap-1 px-0.5 pt-0.5">
                <button
                  type="button"
                  aria-label="UNO"
                  onClick={() => {
                    callUno();
                    setActOpen(false);
                  }}
                  className="sticker-btn w-full h-[39px] flex items-center justify-center cursor-pointer"
                >
                  <UnoSticker />
                </button>

                <button
                  type="button"
                  aria-label="Caught"
                  onClick={() => {
                    tapHaptic(8);
                    setActOpen(false);
                    onCatch?.();
                  }}
                  className="sticker-btn w-full h-[39px] flex items-center justify-center cursor-pointer"
                >
                  <CaughtSticker />
                </button>

                <button
                  type="button"
                  aria-label="Twin"
                  aria-pressed={mergeTwins}
                  onClick={toggleMergeTwins}
                  className={`sticker-btn w-full h-[39px] flex items-center justify-center cursor-pointer ${
                    mergeTwins ? 'twin-active' : ''
                  }`}
                >
                  <TwinSticker />
                </button>
              </div>

              <div className="act-reveal grid grid-cols-2 gap-1 px-0.5">
                {FACE_EMOTES.map((face) => (
                  <button
                    key={face.id}
                    type="button"
                    aria-label={face.id}
                    onClick={() => {
                      tapHaptic(6);
                      sendEmote({ type: 'face', id: face.id, glyph: face.glyph });
                      setActOpen(false);
                    }}
                    className="h-7 rounded-[9px] bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center text-white/85 cursor-pointer outline-none active:scale-90 transition-transform"
                  >
                    <GameEmojiIcon id={face.id} />
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-end h-[30px]">
                <button
                  type="button"
                  aria-label="Emotes"
                  aria-expanded={actOpen}
                  onClick={() => {
                    tapHaptic(6);
                    setActOpen((v) => !v);
                  }}
                  className="w-[30px] h-[30px] shrink-0 rounded-full flex items-center justify-center text-white/90 cursor-pointer outline-none active:scale-90 transition-transform"
                >
                  <EmoteTriggerIcon />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
