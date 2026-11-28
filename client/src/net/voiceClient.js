import { fetchVoiceToken } from '@/net/api.js';
import { useRoomStore } from '@/store/useRoomStore.js';

let activeMeeting = null;
let joinSeq = 0;
let activeSpeakerTimer = null;

function clearSpeakerTimer() {
  if (activeSpeakerTimer) {
    clearTimeout(activeSpeakerTimer);
    activeSpeakerTimer = null;
  }
}

function applyAudioSuppression() {
  if (!activeMeeting?.participants?.joined) return;
  const { speakerMuted, mutedPeers } = useRoomStore.getState().voice;
  try {
    for (const participant of activeMeeting.participants.joined.values()) {
      const id = participant.customParticipantId || participant.id;
      const shouldMute = Boolean(speakerMuted || mutedPeers?.[id]);
      if (typeof participant.setAudioEnabled === 'function') {
        participant.setAudioEnabled(!shouldMute);
      } else if (participant.audioTrack) {
        participant.audioTrack.enabled = !shouldMute;
      }
    }
  } catch {
    // ignore unsupported per-peer playback suppression
  }
  try {
    document.querySelectorAll('audio').forEach((el) => {
      el.muted = Boolean(speakerMuted);
    });
  } catch {
    // ignore dom audio sync errors
  }
}

export async function leaveVoiceRoom() {
  joinSeq++;
  clearSpeakerTimer();
  const meeting = activeMeeting;
  activeMeeting = null;
  useRoomStore.getState().setVoiceState({ connected: false, speakers: {} });
  if (meeting) {
    try {
      await meeting.leave();
    } catch {
      // ignore teardown errors on disconnect
    }
  }
}

export async function setVoiceMuted(muted) {
  if (!activeMeeting?.self) return;
  try {
    if (muted) await activeMeeting.self.disableAudio();
    else await activeMeeting.self.enableAudio();
  } catch {
    // microphone permission denied or unavailable
  }
}

export function syncSpeakerSuppression() {
  applyAudioSuppression();
}

export async function joinVoiceRoom({ roomCode, playerId, name, sessionToken }) {
  const seq = ++joinSeq;
  await leaveVoiceRoom();
  if (seq !== joinSeq) return;
  joinSeq = seq;

  const res = await fetchVoiceToken({ token: sessionToken, roomCode, playerId, name });
  if (seq !== joinSeq) return;

  if (!res.enabled || !res.token) {
    useRoomStore.getState().setVoiceState({ connected: false, speakers: {} });
    return;
  }

  try {
    const { default: RealtimeKitClient } = await import('@cloudflare/realtimekit');
    if (seq !== joinSeq) return;

    const initialMuted = useRoomStore.getState().voice.muted;
    const meeting = await RealtimeKitClient.init({
      authToken: res.token,
      defaults: { audio: !initialMuted, video: false }
    });
    if (seq !== joinSeq) {
      await meeting.leave().catch(() => {});
      return;
    }

    activeMeeting = meeting;
    const resolvePlayerId = (peerId) => {
      const peer = meeting.participants.joined.get(peerId);
      return peer?.customParticipantId || peerId;
    };

    meeting.self.on('audioUpdate', ({ audioEnabled }) => {
      if (activeMeeting !== meeting) return;
      useRoomStore.getState().setVoiceState({ muted: !audioEnabled });
    });

    meeting.participants.on('activeSpeaker', ({ peerId }) => {
      if (activeMeeting !== meeting || !peerId) return;
      const mappedId = peerId === meeting.self.id ? playerId : resolvePlayerId(peerId);
      useRoomStore.getState().setVoiceState({
        speakers: { ...useRoomStore.getState().voice.speakers, [mappedId]: true }
      });
      clearSpeakerTimer();
      activeSpeakerTimer = setTimeout(() => {
        if (activeMeeting !== meeting) return;
        const next = { ...useRoomStore.getState().voice.speakers };
        delete next[mappedId];
        useRoomStore.getState().setVoiceState({ speakers: next });
      }, 900);
    });

    meeting.participants.joined.on('participantJoined', () => {
      if (activeMeeting === meeting) applyAudioSuppression();
    });

    meeting.participants.joined.on('audioUpdate', (participant, { audioEnabled }) => {
      if (activeMeeting !== meeting || !participant || audioEnabled) return;
      const mappedId = participant.customParticipantId || participant.id;
      const next = { ...useRoomStore.getState().voice.speakers };
      delete next[mappedId];
      useRoomStore.getState().setVoiceState({ speakers: next });
    });

    await meeting.join();
    if (seq !== joinSeq) {
      await meeting.leave().catch(() => {});
      return;
    }

    applyAudioSuppression();
    useRoomStore.getState().setVoiceState({
      connected: true,
      muted: !meeting.self?.audioEnabled
    });
  } catch {
    activeMeeting = null;
    useRoomStore.getState().setVoiceState({ connected: false, speakers: {} });
  }
}
