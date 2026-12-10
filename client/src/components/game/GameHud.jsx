import { useEffect, useRef, useState } from 'react';
import { FACE_EMOTES, LIMITS, MISTAKE_MODES, hasTwinPair } from '@uno/shared';
import {
  CaughtSticker,
  ChevronDownIcon,
  CloseIcon,
  EmoteTriggerIcon,
  HandDrawIcon,
  MicIcon,
  SoundIcon,
  TwinSticker,
  UnoSticker,
  UsersIcon
} from '@/components/icons/index.js';
import { QuickSettings } from '@/components/ui/QuickSettings.jsx';
import { useGameStore } from '@/store/useGameStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { tapHaptic } from '@/utils/haptics.js';

const KICK_R = 10.5;
const KICK_C = 2 * Math.PI * KICK_R;
const FLOAT_EMOTE_MS = 3400;

const shortName = (n) => (n && n.length > 9 ? `${n.slice(0, 9)}…` : n || 'Player');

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
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [activeFloat, setActiveFloat] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const voiceWrapRef = useRef(null);
  const actWrapRef = useRef(null);
  const emoteTimerRef = useRef(null);

  const voiceCall = Boolean(currentRoom?.settings?.voiceCall);
  const isBotMatch = Boolean(currentRoom?.isBotMatch);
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

  useEffect(() => {
    return () => clearTimeout(emoteTimerRef.current);
  }, []);

  function spawnFloating(kind, glyph = null) {
    clearTimeout(emoteTimerRef.current);
    const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setActiveFloat({ uid, kind, glyph });
    emoteTimerRef.current = setTimeout(() => {
      setActiveFloat((cur) => (cur?.uid === uid ? null : cur));
    }, FLOAT_EMOTE_MS);
  }

  useEffect(() => {
    return eventBus.on('game:uno', (payload) => {
      if (payload?.playerId && payload.playerId === myId) {
        spawnFloating('uno');
      }
    });
  }, [myId]);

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

  const listH = opponents.length ? Math.min(184, opponents.length * 32 + 4) : 0;
  const voiceHeight = voiceOpen ? 38 + listH : 38;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 text-[14px]">
      {/* top-left compact voice & players capsule */}
      <div
        ref={voiceWrapRef}
        className={`pointer-events-auto fixed top-[max(12px,env(safe-area-inset-top))] left-[max(12px,env(safe-area-inset-left))] sm:top-[max(14px,env(safe-area-inset-top))] sm:left-[max(14px,env(safe-area-inset-left))] z-30 h-[38px] ${
          voiceCall ? 'w-[102px]' : 'w-[38px]'
        }`}
      >
        <div
          style={{ height: `${voiceHeight}px` }}
          className={`hud-glass voice-shell flex flex-col ${
            voiceOpen ? 'open' : voiceCall ? 'w-[102px]' : 'w-[38px]'
          }`}
        >
          <div
            className={`flex items-center justify-between h-9 shrink-0 ${
              voiceCall ? 'gap-0.5 px-[3px]' : ''
            }`}
          >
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
                    voice.muted ? 'text-white/35' : 'text-white/90'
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
                  <SoundIcon muted={voice.speakerMuted} className="w-4 h-4" />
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
              className={`relative ${
                voiceCall ? 'w-[30px] h-[30px]' : 'w-9 h-9'
              } shrink-0 rounded-full flex items-center justify-center text-white/85 cursor-pointer outline-none active:scale-90 transition-transform`}
            >
              {!voiceOpen && hasIncomingKickVote && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF6B6B] animate-pulse"
                />
              )}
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
            <div className="min-h-0 flex-1 flex flex-col gap-1 px-[3px] pt-1 pb-[3px] overflow-y-auto no-scrollbar">
              {opponents.map((p) => {
                const peerMuted = Boolean(voice.mutedPeers?.[p.id]);
                const voteOnPeer = kickVotes.find(
                  (v) => v.targetId === p.id && v.expiresAt > nowMs
                );
                const myVotedKick = Boolean(voteOnPeer?.yesIds?.includes(myId));
                const voteRatio = voteOnPeer
                  ? Math.max(0, (voteOnPeer.expiresAt - nowMs) / LIMITS.VOTE_WINDOW_MS)
                  : 0;
                const voteOffset = KICK_C * (1 - voteRatio);

                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-1.5 h-7 px-1.5 rounded-[9px] bg-white/[0.06]"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-1.5">
                      <span
                        className={`min-w-0 truncate text-[13px] leading-none font-normal ${
                          peerMuted ? 'text-white/40' : 'text-white/90'
                        }`}
                      >
                        {shortName(p.name)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {voiceCall && (
                        <button
                          type="button"
                          aria-label={peerMuted ? `Unmute ${p.name}` : `Mute ${p.name}`}
                          onClick={() => {
                            tapHaptic(6);
                            togglePeerMute(p.id);
                          }}
                          className={`w-[22px] h-[22px] shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors ${
                            peerMuted ? 'text-white/35' : 'text-white/75'
                          }`}
                        >
                          <SoundIcon muted={peerMuted} className="w-3 h-3" />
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
                          aria-pressed={myVotedKick}
                          onClick={() => {
                            tapHaptic(6);
                            startVoteKick(p, 'kick');
                          }}
                          className={`relative w-[22px] h-[22px] shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-colors ${
                            myVotedKick
                              ? 'bg-[#FF6B6B]/20 text-[#FF6B6B]'
                              : voteOnPeer
                                ? 'text-[#FF6B6B]'
                                : 'text-white/75'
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
                          <CloseIcon className="w-2.5 h-2.5" />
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
            active: hasTurnTimer,
            isMyTurn,
            ratio: turnRatio,
            urgent: isMyTurn && turnSecondsLeft <= 5
          }}
          onLeave={leaveRoom}
        />
      </div>

      {/* bottom-left pass hand button (only when drawn normally and able to pass) */}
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

      {/* bottom-right floating active self-emote or UNO */}
      {canEmote && activeFloat && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed right-[max(8px,calc(env(safe-area-inset-right)-4px))] bottom-[max(58px,calc(env(safe-area-inset-bottom)+46px))] sm:right-[max(10px,calc(env(safe-area-inset-right)-4px))] sm:bottom-[max(60px,calc(env(safe-area-inset-bottom)+46px))] z-30 w-[46px] flex justify-center"
        >
          <span
            key={activeFloat.uid}
            style={{ animationDuration: `${FLOAT_EMOTE_MS}ms` }}
            className="animate-emote-rise absolute bottom-0 inline-flex items-center justify-center select-none"
          >
            {activeFloat.kind === 'uno' ? (
              <UnoSticker className="animate-emote-pop w-[60px] h-[26px] sm:w-[66px] sm:h-[29px] shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]" />
            ) : (
              <span className="animate-emote-pop text-[36px] sm:text-[40px] leading-none">
                {activeFloat.glyph}
              </span>
            )}
          </span>
        </div>
      )}

      {/* bottom-right compact glass stickers + 2-column emojis */}
      {canEmote && (
        <div
          ref={actWrapRef}
          className="pointer-events-auto fixed right-[max(12px,env(safe-area-inset-right))] bottom-[max(12px,env(safe-area-inset-bottom))] sm:right-[max(14px,env(safe-area-inset-right))] sm:bottom-[max(14px,env(safe-area-inset-bottom))] z-30 w-[38px] h-[38px]"
        >
          <div
            className={`hud-glass act-shell ${showStickers ? '' : 'emote-only '}${
              actOpen ? 'open' : ''
            }`}
          >
            <div
              className={`absolute bottom-0 right-0 ${
                showStickers
                  ? 'w-[102px] h-[276px] flex flex-col justify-between mland:w-[188px] mland:h-[146px] mland:grid mland:grid-cols-[88px_1fr] mland:grid-rows-[1fr_36px] mland:items-center'
                  : 'w-[102px] h-[144px] mland:h-[136px] flex flex-col justify-between'
              }`}
            >
              <div
                className={`act-reveal grid grid-cols-2 gap-1 px-1.5 pt-2 mland:pt-1.5 ${
                  showStickers ? 'mland:col-start-2 mland:row-start-1 mland:self-start' : ''
                }`}
              >
                {FACE_EMOTES.map((face) => (
                  <button
                    key={face.id}
                    type="button"
                    aria-label={face.id}
                    onClick={() => {
                      tapHaptic(6);
                      sendEmote({ type: 'face', id: face.id, glyph: face.glyph });
                      spawnFloating('emote', face.glyph);
                      setActOpen(false);
                    }}
                    className="h-7 mland:h-[26px] rounded-[9px] bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform"
                  >
                    <span aria-hidden="true" className="text-[19px] leading-none select-none">
                      {face.glyph}
                    </span>
                  </button>
                ))}
              </div>

              {showStickers && (
                <div className="act-reveal flex flex-col gap-1 px-1 mland:col-start-1 mland:row-span-2 mland:pl-1.5 mland:pr-0.5">
                  {allowTwins && (
                    <button
                      type="button"
                      aria-label="Twin"
                      aria-pressed={mergeTwins}
                      onClick={() => {
                        if (!canTwin && !mergeTwins) return;
                        toggleMergeTwins();
                        setActOpen(false);
                      }}
                      className="sticker-btn w-full h-[39px] mland:h-[38px] flex items-center justify-center cursor-pointer"
                    >
                      <TwinSticker />
                    </button>
                  )}

                  {unoRuleOn && (
                    <>
                      <button
                        type="button"
                        aria-label="Caught"
                        onClick={() => {
                          tapHaptic(8);
                          setActOpen(false);
                          onCatch?.();
                        }}
                        className="sticker-btn w-full h-[39px] mland:h-[38px] flex items-center justify-center cursor-pointer"
                      >
                        <CaughtSticker />
                      </button>

                      <button
                        type="button"
                        aria-label="UNO"
                        onClick={() => {
                          if (!canCallUno) return;
                          callUno();
                          setActOpen(false);
                        }}
                        className="sticker-btn w-full h-[39px] mland:h-[38px] flex items-center justify-center cursor-pointer"
                      >
                        <UnoSticker />
                      </button>
                    </>
                  )}
                </div>
              )}

              <div
                className={`flex items-center justify-end h-9 shrink-0 ${
                  showStickers ? 'mland:col-start-2 mland:row-start-2' : ''
                }`}
              >
                <button
                  type="button"
                  aria-label="Emotes"
                  aria-expanded={actOpen}
                  onClick={() => {
                    tapHaptic(6);
                    setActOpen((v) => !v);
                  }}
                  className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-none active:scale-90 transition-transform text-white/90"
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
