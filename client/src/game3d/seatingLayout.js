import { LIMITS } from '@uno/shared';

export const PILE_Z = 0.12;
export const PLAYER_EYE_Y = 0.9;
export const PLAYER_SEAT_Z = 1.85;

const RUG_CENTER_Z = 0.16;

export function computeSeatingLayout(players, localId = 'you') {
  const list = Array.isArray(players) ? players.filter(Boolean) : [];
  if (list.length === 0) {
    return [
      {
        id: localId,
        name: 'You',
        seatIndex: 0,
        x: 0,
        z: PLAYER_SEAT_Z,
        rotY: Math.PI,
        ringAngle: 0,
        scale: 1
      }
    ];
  }

  const count = Math.min(LIMITS.MAX_PLAYERS, list.length);
  const localIdx = Math.max(
    0,
    list.findIndex((p) => p.id === localId)
  );
  const ordered = [];
  for (let i = 0; i < count; i++) {
    ordered.push(list[(localIdx + i) % count]);
  }

  const radius = count <= 4 ? 1.52 : count <= 7 ? 1.72 : 1.92;
  const avatarScale = count <= 5 ? 1 : count <= 8 ? 0.9 : 0.82;

  return ordered.map((player, idx) => {
    if (idx === 0) {
      return {
        ...player,
        seatIndex: 0,
        x: 0,
        z: PLAYER_SEAT_Z,
        rotY: Math.PI,
        ringAngle: 0,
        scale: 1
      };
    }

    const oppCount = count - 1;
    const t = oppCount === 1 ? 0.5 : (idx - 1) / (oppCount - 1);
    const spanRad = count <= 3 ? Math.PI * 0.72 : Math.PI * 1.18;
    const theta = Math.PI - spanRad * 0.5 + t * spanRad;
    const x = Math.sin(theta) * radius;
    const z = RUG_CENTER_Z + Math.cos(theta) * radius;
    const rotY = Math.atan2(-x, PILE_Z + 0.35 - z);
    const ringAngle = Math.atan2(x, z - PILE_Z);

    return {
      ...player,
      seatIndex: idx,
      x,
      z,
      rotY,
      ringAngle,
      scale: avatarScale
    };
  });
}
