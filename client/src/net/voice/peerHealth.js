import { LIMITS } from '@uno/shared';

const STALL_THRESHOLD_MS = 10_000;
const RETRY_BASE_MS = 4000;
const RETRY_MAX_MS = 16_000;
const REBUILD_THRESHOLD = 3;
const RX_STALL_TICKS = 2;
const RX_RELAY_REBUILD_TICKS = 3;
const RX_RECOVERY_COOLDOWN_MS = 8000;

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

function parsePeerStats(stats, entry, prev) {
  let selectedPair = null;
  let bytesReceived = 0;
  let bytesSent = 0;
  const candidates = new Map();

  for (const report of stats.values()) {
    if (report.type === 'inbound-rtp' && (report.kind === 'audio' || report.mediaType === 'audio')) {
      bytesReceived += Number(report.bytesReceived) || 0;
    } else if (
      report.type === 'outbound-rtp' &&
      (report.kind === 'audio' || report.mediaType === 'audio')
    ) {
      bytesSent += Number(report.bytesSent) || 0;
    } else if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
      candidates.set(report.id, report);
    } else if (report.type === 'candidate-pair') {
      if (report.selected || (report.state === 'succeeded' && report.nominated)) {
        selectedPair = report;
      }
    } else if (report.type === 'transport' && report.selectedCandidatePairId && !selectedPair) {
      selectedPair = typeof stats.get === 'function' ? stats.get(report.selectedCandidatePairId) : null;
    }
  }

  let isRelay = Boolean(entry.isRelayOnly);
  let rttMs = null;
  if (selectedPair) {
    const localCand = candidates.get(selectedPair.localCandidateId);
    const remoteCand = candidates.get(selectedPair.remoteCandidateId);
    if (localCand?.candidateType === 'relay' || remoteCand?.candidateType === 'relay') {
      isRelay = true;
    }
    if (Number.isFinite(selectedPair.currentRoundTripTime)) {
      rttMs = Math.round(selectedPair.currentRoundTripTime * 1000);
    }
  }

  const hasPrev = Boolean(
    prev &&
      prev.entry === entry &&
      bytesReceived >= prev.bytesReceived &&
      bytesSent >= prev.bytesSent
  );
  const rxDelta = hasPrev ? bytesReceived - prev.bytesReceived : 0;
  const txDelta = hasPrev ? bytesSent - prev.bytesSent : 0;
  const rxActive = hasPrev ? rxDelta > 0 : bytesReceived > 0;
  const txActive = hasPrev ? txDelta > 0 : bytesSent > 0;
  const zeroRxTicks = rxActive ? 0 : (hasPrev ? prev.zeroRxTicks || 0 : 0) + 1;

  return {
    bytesReceived,
    bytesSent,
    rxActive,
    txActive,
    rttMs,
    zeroRxTicks,
    rxStalled: zeroRxTicks >= RX_STALL_TICKS,
    transport: isRelay ? 'relay' : 'direct',
    sampled: hasPrev || bytesReceived > 0 || bytesSent > 0
  };
}

export function createPeerHealthMonitor({
  mesh,
  getLocalAudioTrack,
  getLocalStream,
  isHostMutedSelf,
  isMutedSelf,
  hasTurnConfigured,
  shouldExpectAudioFromPeer,
  onEmitHeartbeat,
  onEmitReset,
  onEnsureAudioPlaying,
  onStatesChange,
  onStatsUpdate
}) {
  let timer = null;
  let lastStates = {};
  const peerStats = new Map();
  const rxRecoveryAt = new Map();
  const statsInFlight = new Set();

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

  function buildTelemetry(connectedPeerIds) {
    const rxFrom = [];
    let anyRelay = false;
    let anySampled = false;
    let anyTx = false;

    for (const peerId of connectedPeerIds) {
      const entry = mesh.peers.get(peerId);
      const rawSt = peerStats.get(peerId);
      const st = rawSt?.entry === entry ? rawSt : null;
      if (entry?.isRelayOnly || st?.transport === 'relay') anyRelay = true;
      if (!st) continue;
      if (st.sampled) anySampled = true;
      if (st.rxActive) rxFrom.push(peerId);
      if (st.txActive) anyTx = true;
    }

    const canSend = Boolean(getLocalAudioTrack?.() && !isHostMutedSelf?.() && !isMutedSelf?.());
    const txActive = !canSend ? false : anySampled ? anyTx : null;
    const transport = connectedPeerIds.length > 0 && anyRelay ? 'relay' : 'direct';

    return { rxFrom, txActive, transport };
  }

  function samplePeerStats(peerId, entry) {
    if (typeof document !== 'undefined' && document.hidden) return;
    const pc = entry?.pc;
    if (
      !pc ||
      pc.iceConnectionState === 'closed' ||
      pc.connectionState === 'closed' ||
      typeof pc.getStats !== 'function' ||
      statsInFlight.has(peerId)
    ) {
      return;
    }
    statsInFlight.add(peerId);
    Promise.resolve()
      .then(() => pc.getStats())
      .then((stats) => {
        if (!stats || typeof stats.values !== 'function' || mesh.peers.get(peerId) !== entry) {
          return;
        }
        const existingStats = peerStats.get(peerId);
        if (existingStats && existingStats.entry !== entry) {
          peerStats.delete(peerId);
          rxRecoveryAt.delete(peerId);
        }
        const parsed = parsePeerStats(stats, entry, peerStats.get(peerId));
        peerStats.set(peerId, { entry, ...parsed });
        onStatsUpdate?.(peerId, parsed);
      })
      .catch(() => {
        // ignore getStats errors on closing peer connections
      })
      .finally(() => {
        statsInFlight.delete(peerId);
      });
  }

  function runCheck() {
    const now = Date.now();
    const localTrack = getLocalAudioTrack?.();
    const localStream = getLocalStream?.();
    const canSend = Boolean(localTrack && localStream && !isHostMutedSelf?.());
    const canTurn = Boolean(hasTurnConfigured?.() ?? mesh.hasTurnConfigured?.());
    const connectedPeerIds = [];
    let needsTrackAttach = false;

    for (const [peerId, st] of Array.from(peerStats.entries())) {
      if (mesh.peers.get(peerId) !== st.entry) {
        peerStats.delete(peerId);
        rxRecoveryAt.delete(peerId);
      }
    }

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
        samplePeerStats(peerId, entry);

        const st = peerStats.get(peerId);
        if (st?.rxStalled && (shouldExpectAudioFromPeer?.(peerId) ?? true)) {
          const lastRxAt = rxRecoveryAt.get(peerId) || 0;
          if (now - lastRxAt >= RX_RECOVERY_COOLDOWN_MS) {
            rxRecoveryAt.set(peerId, now);
            entry.lastRecoveryAt = now;
            if (st.zeroRxTicks >= RX_RELAY_REBUILD_TICKS && canTurn) {
              mesh.holdPeerSignals?.(peerId);
              mesh.rebuildPeer(peerId, { force: true, relayOnly: true });
              onEmitReset?.(peerId, { relayOnly: true });
            } else {
              mesh.restartPeerIce(peerId);
            }
            continue;
          }
        } else if (st && !st.rxStalled) {
          rxRecoveryAt.delete(peerId);
        }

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

      if (ice === 'closed' || conn === 'closed' || entry.recoveryAttempts >= REBUILD_THRESHOLD) {
        const nextRelay = canTurn && !entry.isRelayOnly;
        mesh.holdPeerSignals?.(peerId);
        mesh.rebuildPeer(peerId, { force: true, relayOnly: nextRelay });
        onEmitReset?.(peerId, { relayOnly: nextRelay });
      } else if (entry.recoveryAttempts === 2 && canTurn && !entry.isRelayOnly) {
        mesh.holdPeerSignals?.(peerId);
        mesh.rebuildPeer(peerId, { force: true, relayOnly: true });
        onEmitReset?.(peerId, { relayOnly: true });
      } else if (!pc.remoteDescription && !entry.isOfferer && entry.recoveryAttempts === 1) {
        onEmitReset?.(peerId, { relayOnly: false });
      } else {
        mesh.restartPeerIce(peerId);
      }
    }

    if (needsTrackAttach && localTrack && localStream) {
      void mesh.attachLocalTrackToPeers(localTrack, localStream);
    }

    const peerStates = publishStates();
    const { rxFrom, txActive, transport } = buildTelemetry(connectedPeerIds);

    onEmitHeartbeat?.({
      connectedPeerIds,
      hasMic: Boolean(localTrack),
      txActive,
      rxFrom,
      peerStates,
      transport
    });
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
    peerStats.clear();
    rxRecoveryAt.clear();
    statsInFlight.clear();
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
    const peerStates = publishStates();
    const { rxFrom, txActive, transport } = buildTelemetry(connectedPeerIds);
    onEmitHeartbeat?.({
      connectedPeerIds,
      hasMic: Boolean(localTrack),
      txActive,
      rxFrom,
      peerStates,
      transport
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
