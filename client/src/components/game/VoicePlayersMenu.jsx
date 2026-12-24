import { LIMITS } from '@uno/shared';
import {
  ChevronDownIcon,
  CloseIcon,
  MicIcon,
  SoundIcon,
  UsersIcon
} from '@/components/icons/index.js';
import { reconnectPeer } from '@/net/voiceClient.js';
import { tapHaptic } from '@/utils/haptics.js';

const KICK_R = 10.5;
const KICK_C = 2 * Math.PI * KICK_R;
const BROKEN_MIC_STATES = new Set(['denied', 'not_found', 'no_input', 'unavailable']);

const shortName = (n) => (n && n.length > 9 ? `${n.slice(0, 9)}…` : n || 'Player');

function getBrokenMicTitle(micState) {
  if (micState === 'no_input') return 'No audio';
  if (micState === 'not_found') return 'No mic';
  return 'Mic off';
}

export function VoicePlayersMenu({
  opponents,
  voiceCall,
  isBotMatch,
  fullFreedom,
  myId,
  isHost,
  voice,
  kickVotes,
  hasIncomingKickVote,
  nowMs,
  open,
  onToggleOpen,
  wrapRef,
  toggleMute,
  toggleSpeakerMute,
  togglePeerMute,
  toggleHostMute,
  startVoteKick
}) {
  const listH = opponents.length ? Math.min(184, opponents.length * 32 + 4) : 0;
  const voiceHeight = open ? 38 + listH : 38;
  const selfHostMuted = Boolean(voice.hostMutedIds?.[myId]);
  const selfMuted = Boolean(voice.muted || selfHostMuted);

  return (
    <div
      ref={wrapRef}
      className={`pointer-events-auto fixed top-[max(12px,env(safe-area-inset-top))] left-[max(12px,env(safe-area-inset-left))] sm:top-[max(14px,env(safe-area-inset-top))] sm:left-[max(14px,env(safe-area-inset-left))] z-30 h-[38px] ${
        voiceCall ? 'w-[102px]' : 'w-[38px]'
      }`}
    >
      <div
        style={{ height: `${voiceHeight}px` }}
        className={`hud-glass voice-shell flex flex-col ${
          open ? 'open' : voiceCall ? 'w-[102px]' : 'w-[38px]'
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
                disabled={selfHostMuted}
                aria-label={selfMuted ? 'Unmute Mic' : 'Mute Mic'}
                onClick={() => {
                  if (selfHostMuted) return;
                  tapHaptic(6);
                  toggleMute();
                }}
                className={`w-[30px] h-[30px] shrink-0 rounded-full flex items-center justify-center outline-none transition-transform ${
                  selfHostMuted
                    ? 'text-white/25 cursor-not-allowed'
                    : selfMuted
                      ? 'text-white/35 cursor-pointer active:scale-90'
                      : 'text-white/90 cursor-pointer active:scale-90'
                }`}
              >
                <MicIcon muted={selfMuted} className="w-4 h-4" />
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
            aria-expanded={open}
            onClick={() => {
              tapHaptic(6);
              onToggleOpen();
            }}
            className={`relative ${
              voiceCall ? 'w-[30px] h-[30px]' : 'w-9 h-9'
            } shrink-0 rounded-full flex items-center justify-center text-white/85 cursor-pointer outline-none active:scale-90 transition-transform`}
          >
            {!open && hasIncomingKickVote && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF6B6B] animate-pulse"
              />
            )}
            {voiceCall || open ? (
              <ChevronDownIcon
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  open ? 'rotate-180' : ''
                }`}
              />
            ) : (
              <UsersIcon className="w-4 h-4" />
            )}
          </button>
        </div>

        {open && (
          <div className="min-h-0 flex-1 flex flex-col gap-1 px-[3px] pt-1 pb-[3px] overflow-y-auto no-scrollbar">
            {opponents.map((p) => {
              const isBot = Boolean(p.isBot);
              const hub = voiceCall && !isBot ? voice.hubStates?.[p.id] : null;
              const hubMicState = hub?.micState || null;
              const hostMuted = Boolean(
                !isBot && (p.hostMuted || voice.hostMutedIds?.[p.id] || hubMicState === 'host_muted')
              );
              const peerHubMuted = Boolean(
                !isBot && (hub?.muted || hubMicState === 'muted' || hubMicState === 'host_muted')
              );
              const peerMicBroken = Boolean(
                !isBot &&
                  hub &&
                  BROKEN_MIC_STATES.has(hubMicState) &&
                  (hubMicState !== 'unavailable' || Number(hub?.updatedAt) > 0) &&
                  !peerHubMuted &&
                  !hostMuted
              );
              const peerMuted = Boolean(!isBot && (hostMuted || voice.mutedPeers?.[p.id]));
              const peerLocked = Boolean(hostMuted && !isHost);
              const peerStatus = voiceCall && !isBot ? voice.peerStates?.[p.id] : null;
              const peerShowMutedIcon = Boolean(
                !isBot && (peerMuted || peerHubMuted || peerMicBroken)
              );
              const peerConnecting = Boolean(
                !isBot &&
                  voiceCall &&
                  !peerShowMutedIcon &&
                  (peerStatus === 'connecting' || peerStatus === 'reconnecting')
              );
              const peerFailed = Boolean(
                !isBot &&
                  voiceCall &&
                  !peerMuted &&
                  !peerHubMuted &&
                  (peerStatus === 'failed' || peerMicBroken)
              );
              const canReconnect = Boolean(
                !isBot && voiceCall && (peerStatus === 'failed' || peerStatus === 'reconnecting')
              );
              const statusTitle = peerMicBroken
                ? getBrokenMicTitle(hubMicState)
                : peerStatus === 'failed'
                  ? 'Connection failed'
                  : peerConnecting
                    ? 'Reconnecting'
                    : '';
              const peerSpeaking = Boolean(
                !isBot && voiceCall && voice.speakers?.[p.id] && !peerShowMutedIcon
              );
              const hasStatusDot = peerConnecting || peerFailed;
              const voteOnPeer = isBot
                ? null
                : kickVotes.find((v) => v.targetId === p.id && v.expiresAt > nowMs);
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
                    {hasStatusDot &&
                      (canReconnect ? (
                        <button
                          type="button"
                          title={statusTitle}
                          aria-label={`Reconnect ${p.name}`}
                          onClick={() => {
                            tapHaptic(6);
                            reconnectPeer?.(p.id);
                          }}
                          className="w-3 h-3 shrink-0 -mx-0.5 flex items-center justify-center rounded-full cursor-pointer outline-none active:scale-90"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              peerFailed ? 'bg-[#FF6B6B]' : 'bg-[#F7B500] animate-pulse'
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      ) : (
                        <span
                          title={statusTitle}
                          className={`w-1.5 h-1.5 shrink-0 rounded-full ${
                            peerFailed ? 'bg-[#FF6B6B]' : 'bg-[#F7B500] animate-pulse'
                          }`}
                          aria-hidden="true"
                        />
                      ))}
                    {peerSpeaking && !hasStatusDot && (
                      <span
                        className="w-1.5 h-1.5 shrink-0 rounded-full bg-white/85 animate-pulse"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`min-w-0 truncate text-[13px] leading-none font-normal ${
                        peerShowMutedIcon ? 'text-white/40' : 'text-white/90'
                      }`}
                    >
                      {shortName(p.name)}
                    </span>
                    {isBot && (
                      <span className="shrink-0 text-[9px] font-semibold tracking-wide uppercase text-white/40">
                        BOT
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!isBot && voiceCall && (
                      <button
                        type="button"
                        disabled={peerLocked}
                        title={
                          peerMicBroken
                            ? getBrokenMicTitle(hubMicState)
                            : peerHubMuted && !hostMuted
                              ? 'Mic off'
                              : undefined
                        }
                        aria-label={peerMuted ? `Unmute ${p.name}` : `Mute ${p.name}`}
                        onClick={() => {
                          if (peerLocked) return;
                          tapHaptic(6);
                          if (isHost) toggleHostMute?.(p.id);
                          else togglePeerMute(p.id);
                        }}
                        className={`w-[22px] h-[22px] shrink-0 rounded-full flex items-center justify-center outline-none transition-colors ${
                          peerLocked
                            ? 'text-white/25 cursor-not-allowed'
                            : peerShowMutedIcon
                              ? 'text-white/35 cursor-pointer active:scale-90'
                              : 'text-white/75 cursor-pointer active:scale-90'
                        }`}
                      >
                        {isHost || hostMuted || peerHubMuted || peerMicBroken ? (
                          <MicIcon muted={peerShowMutedIcon} className="w-3 h-3" />
                        ) : (
                          <SoundIcon muted={peerMuted} className="w-3 h-3" />
                        )}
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

                    {!isBot && !isBotMatch && (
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
  );
}
