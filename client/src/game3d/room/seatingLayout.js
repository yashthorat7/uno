import * as THREE from 'three';
import { LIMITS } from '@uno/shared';

export const PILE_Z = 0.08;
export const BODY_W = 0.62;
export const PLAYER_EYE_Y = 0.89;
export const PLAYER_SEAT_Z = PILE_Z + 1.12;
export const DRAW_RING_RADIUS = 0.47;
export const DRAW_RING_ANGLE = -Math.PI * 0.58;

export const MOBILE_CONFIG = Object.freeze({
  expandThreshold: 2,
  radiusOffset: -0.03,
  gapRatio: 0.4,
  fov: 75,
  camDepth: -0.07,
  eyeY: 0.89,
  deckScale: 1.0,
  handScale: 1.4,
  oppCardScale: 0.55,
  yawFollow: 0.08,
  pitchParallax: -0.3,
  handY: -0.36,
  handDist: 0.6,
  cardStep: 0.04
});

export const DESKTOP_CONFIG = Object.freeze({
  expandThreshold: 2,
  radiusOffset: 0.0,
  gapRatio: 0.42,
  fov: 54,
  camDepth: 0.0,
  eyeY: 0.89,
  deckScale: 0.8,
  handScale: 1.14,
  oppCardScale: 0.48,
  yawFollow: 0.22,
  pitchParallax: -0.32,
  handY: -0.29,
  handDist: 0.54,
  cardStep: 0.034
});

export const SHORT_LANDSCAPE_CONFIG = Object.freeze({
  ...DESKTOP_CONFIG,
  fov: 53,
  camDepth: 0.0,
  deckScale: 0.82,
  handScale: 1.38,
  oppCardScale: 0.49,
  handY: -0.285,
  handDist: 0.54,
  cardStep: 0.039
});

export function getResponsiveConfig(aspect, viewportHeight = null) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const t = THREE.MathUtils.clamp(
    Math.log(Math.max(0.35, safeAspect) / 0.5) / Math.log(1.65 / 0.5),
    0,
    1
  );
  const u = t * t * (3 - 2 * t);
  const out = {};
  for (const k in MOBILE_CONFIG) {
    out[k] = THREE.MathUtils.lerp(MOBILE_CONFIG[k], DESKTOP_CONFIG[k], u);
  }
  if (
    Number.isFinite(viewportHeight) &&
    viewportHeight > 0 &&
    viewportHeight < 520 &&
    safeAspect > 1.15
  ) {
    const hBlend = THREE.MathUtils.clamp((520 - viewportHeight) / 140, 0, 1);
    for (const k in SHORT_LANDSCAPE_CONFIG) {
      out[k] = THREE.MathUtils.lerp(out[k], SHORT_LANDSCAPE_CONFIG[k], hBlend);
    }
  }
  out.expandThreshold = Math.round(out.expandThreshold);
  return out;
}

export function computeCircleRadius(playerCount, cfg = null) {
  const resolved = cfg || getResponsiveConfig(16 / 9);
  const n = Math.max(2, Math.min(LIMITS.MAX_PLAYERS, Math.round(playerCount)));
  const chordR = (BODY_W * (1 + resolved.gapRatio)) / (2 * Math.sin(Math.PI / n));
  const baseR =
    n === 2
      ? 0.96
      : n <= resolved.expandThreshold
        ? n === 3
          ? 1.08
          : 1.18
        : Math.max(n === 3 ? 1.02 : 1.12, chordR);
  return Math.max(0.76, baseR + resolved.radiusOffset);
}

export function computeSeatingLayout(
  players,
  localId = 'you',
  cfg = null,
  fixedTotalSeats = 0,
  circleRotation = 0
) {
  const list = Array.isArray(players) ? players.filter(Boolean) : [];
  const rotOffset = Number.isFinite(circleRotation) ? circleRotation : 0;
  if (list.length === 0) {
    const radius = computeCircleRadius(2, cfg);
    const x = Math.sin(rotOffset) * radius;
    const z = PILE_Z + Math.cos(rotOffset) * radius;
    return [
      {
        id: localId,
        name: 'You',
        seatIndex: 0,
        x,
        z,
        rotY: Math.atan2(-x, PILE_Z - z),
        ringAngle: Math.atan2(x, z - PILE_Z),
        scale: 1
      }
    ];
  }

  const useExplicitSlots =
    fixedTotalSeats >= 2 && list.every((p) => Number.isInteger(p.slot) && p.slot >= 0);
  const maxSlot = useExplicitSlots ? Math.max(...list.map((p) => p.slot)) : list.length - 1;
  const count = Math.min(
    LIMITS.MAX_PLAYERS,
    useExplicitSlots ? Math.max(fixedTotalSeats, maxSlot + 1, list.length) : list.length
  );
  const radius = computeCircleRadius(count, cfg);

  return list.slice(0, count).map((player, arrIdx) => {
    const idx = useExplicitSlots ? player.slot : arrIdx;
    const angle = rotOffset - (idx / count) * Math.PI * 2;
    const x = Math.sin(angle) * radius;
    const z = PILE_Z + Math.cos(angle) * radius;
    const rotY = Math.atan2(-x, PILE_Z - z);
    const ringAngle = Math.atan2(x, z - PILE_Z);

    return {
      ...player,
      seatIndex: idx,
      x,
      z,
      rotY,
      ringAngle,
      scale: 1
    };
  });
}

// fixed world coordinates for shared draw spot
export function computeDrawPilePose(_seatLayouts = [], cfg = null) {
  const ds = cfg?.deckScale ?? DESKTOP_CONFIG.deckScale;
  const ringScale = 0.85 + 0.15 * ds;
  const radius = DRAW_RING_RADIUS * ringScale;
  const x = Math.sin(DRAW_RING_ANGLE) * radius;
  const z = PILE_Z + Math.cos(DRAW_RING_ANGLE) * radius;
  return {
    x,
    z,
    rotY: 0.12,
    radius,
    angle: DRAW_RING_ANGLE
  };
}
