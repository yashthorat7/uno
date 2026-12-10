import { LIMITS } from '@uno/shared';
import {
  ChevronDownIcon,
  CloseIcon,
  MicIcon,
  SoundIcon,
  UsersIcon
} from '@/components/icons/index.js';
import { tapHaptic } from '@/utils/haptics.js';

const KICK_R = 10.5;
const KICK_C = 2 * Math.PI * KICK_R;

const shortName = (n) => (n && n.length > 9 ? `${n.slice(0, 9)}…` : n || 'Player');

export function VoicePlayersMenu({
  opponents,
  voiceCall,
  isBotMatch,
  fullFreedom,
  myId,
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
  startVoteKick
}) {
  const listH = opponents.length ? Math.min(184, opponents.length * 32 + 4) : 0;
  const voiceHeight = open ? 38 + listH : 38;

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
  );
}
