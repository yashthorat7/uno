import { LIMITS } from '@uno/shared';

const STALL_THRESHOLD_MS = 10_000;
const RETRY_BASE_MS = 4000;
const RETRY_MAX_MS = 16_000;
const REBUILD_THRESHOLD = 3;

export function derivePeerStatus(entry) {
  if (!entry?.pc) return 'connecting';
  const ice = entry.pc.iceConnectionState;
  const conn = entry.pc.connectionState;
  if (conn === 'failed' || ice === 'failed' || ice === 'closed' || conn === 'closed') {
    return entry.recoveryAttempts >= REBUILD_THRESHOLD ? 'failed' : 'reconnecting';
  }
  if (ice === 'disconnected' || conn === 'disconnected') {
    return 'reconnecting';
  }
  if ((ice === 'connected' || ice === 'completed') && (!conn || conn === 'connected')) {
    return 'connected';
  }
  return entry.recoveryAttempts > 0 ? 'reconnecting' : 'connecting';
}

function mapsEqual(a, b) {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

export function createPeerHealthMonitor({
  mesh,
  getLocalAudioTrack,
  getLocalStream,
  isHostMutedSelf,
  onEmitHeartbeat,
  onEmitReset,
  onEnsureAudioPlaying,
  onStatesChange
}) {
  let timer = null;
  let lastStates = {};

  function publishStates() {
    const next = {};
    for (const [peerId, entry] of mesh.peers) {
      next[peerId] = derivePeerStatus(entry);
    }
    if (!mapsEqual(lastStates, next)) {
      lastStates = next;
      onStatesChange?.(next);
    }
    return next;
  }

  function runCheck() {
    const now = Date.now();
    const localTrack = getLocalAudioTrack?.();
    const localStream = getLocalStream?.();
    const canSend = Boolean(localTrack && localStream && !isHostMutedSelf?.());
    const connectedPeerIds = [];
    let needsTrackAttach = false;

    for (const [peerId, entry] of Array.from(mesh.peers.entries())) {
      const status = derivePeerStatus(entry);
      const { pc } = entry;
      const ice = pc.iceConnectionState;
      const conn = pc.connectionState;

      if (status === 'connected') {
        connectedPeerIds.push(peerId);
        entry.recoveryAttempts = 0;
        entry.lastConnectedAt = now;
        onEnsureAudioPlaying?.(peerId, entry);

        if (canSend) {
          const t = pc
            .getTransceivers?.()
            .find(
              (tr) => tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio'
            );
          const activeDir = t?.currentDirection || t?.direction;
          if (
            !t ||
            t.sender?.track !== localTrack ||
            (activeDir !== 'sendrecv' && activeDir !== 'sendonly')
          ) {
            needsTrackAttach = true;
          }
        }
        continue;
      }

      const ageMs = now - (entry.lastRecoveryAt || entry.createdAt || now);
      const failedNow =
        ice === 'failed' || conn === 'failed' || ice === 'closed' || conn === 'closed';
      const backoffMs = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * Math.max(1, entry.recoveryAttempts));

      if (!failedNow && ageMs < STALL_THRESHOLD_MS) continue;
      if (entry.recoveryAttempts > 0 && now - entry.lastRecoveryAt < backoffMs) continue;

      entry.recoveryAttempts += 1;
      entry.lastRecoveryAt = now;

      if (entry.recoveryAttempts >= REBUILD_THRESHOLD || ice === 'closed' || conn === 'closed') {
        mesh.rebuildPeer(peerId);
        onEmitReset?.(peerId);
      } else if (!pc.remoteDescription && !entry.isOfferer && entry.recoveryAttempts === 1) {
        onEmitReset?.(peerId);
      } else {
        mesh.restartPeerIce(peerId);
      }
    }

    if (needsTrackAttach && localTrack && localStream) {
      void mesh.attachLocalTrackToPeers(localTrack, localStream);
    }

    onEmitHeartbeat?.({
      connectedPeerIds,
      hasMic: Boolean(localTrack)
    });

    publishStates();
  }

  function start() {
    if (timer) return;
    publishStates();
    timer = setInterval(runCheck, LIMITS.VOICE_MONITOR_MS);
    timer.unref?.();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (Object.keys(lastStates).length > 0) {
      lastStates = {};
      onStatesChange?.({});
    }
  }

  function emitHeartbeatNow() {
    const localTrack = getLocalAudioTrack?.();
    const connectedPeerIds = [];
    for (const [peerId, entry] of mesh.peers) {
      if (derivePeerStatus(entry) === 'connected') connectedPeerIds.push(peerId);
    }
    onEmitHeartbeat?.({
      connectedPeerIds,
      hasMic: Boolean(localTrack)
    });
  }

  return {
    start,
    stop,
    runCheck,
    emitHeartbeatNow,
    publishStates
  };
}
