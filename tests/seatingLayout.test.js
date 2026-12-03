import { describe, expect, it } from 'vitest';
import {
  BODY_W,
  DESKTOP_CONFIG,
  DRAW_RING_RADIUS,
  MOBILE_CONFIG,
  PILE_Z,
  computeCircleRadius,
  computeDrawPilePose,
  computeSeatingLayout,
  getResponsiveConfig
} from '../client/src/game3d/room/seatingLayout.js';

describe('computeSeatingLayout & responsive sizing', () => {
  it('places exactly 2 players in fixed world seats regardless of localId', () => {
    const seats = [
      { id: 'host', name: 'Host' },
      { id: 'sib', name: 'Sibling' }
    ];
    const hostView = computeSeatingLayout(seats, 'host');
    const sibView = computeSeatingLayout(seats, 'sib');
    expect(hostView).toHaveLength(2);
    expect(hostView.map((s) => s.id)).toEqual(['host', 'sib']);
    expect(hostView[0].x).toBeCloseTo(0, 5);
    expect(hostView[0].z).toBeGreaterThan(PILE_Z);
    expect(hostView[1].x).toBeCloseTo(0, 5);
    expect(hostView[1].z).toBeLessThan(PILE_Z);
    expect(sibView).toEqual(hostView);
  });

  it('returns only local seat when players list is empty', () => {
    const layout = computeSeatingLayout([], 'u_me');
    expect(layout).toHaveLength(1);
    expect(layout[0].id).toBe('u_me');
    expect(layout[0].seatIndex).toBe(0);
  });

  it('clamps mobile and desktop responsive configs cleanly by log-aspect', () => {
    const mob = getResponsiveConfig(390 / 844);
    const desk = getResponsiveConfig(1920 / 1080);
    const tab = getResponsiveConfig(1.0);

    expect(mob.fov).toBeCloseTo(MOBILE_CONFIG.fov, 5);
    expect(mob.handScale).toBeCloseTo(MOBILE_CONFIG.handScale, 5);
    expect(desk.fov).toBeCloseTo(DESKTOP_CONFIG.fov, 5);
    expect(desk.handScale).toBeCloseTo(DESKTOP_CONFIG.handScale, 5);
    expect(tab.fov).toBeLessThan(MOBILE_CONFIG.fov);
    expect(tab.fov).toBeGreaterThan(DESKTOP_CONFIG.fov);
  });

  it('keeps full 360-degree circle chord spacing clear across 3..10 players', () => {
    const cfg = getResponsiveConfig(0.46);
    for (let n = 3; n <= 10; n++) {
      const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
      const layout = computeSeatingLayout(seats, 'p0', cfg);
      const expectedRadius = computeCircleRadius(n, cfg);
      expect(layout).toHaveLength(n);
      for (let i = 0; i < n; i++) {
        const a = layout[i];
        const b = layout[(i + 1) % n];
        expect(Math.hypot(a.x, a.z - PILE_Z)).toBeCloseTo(expectedRadius, 5);
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        expect(dist).toBeGreaterThan(BODY_W);
      }
    }
  });

  it('places draw pile on top of the center ring at a fixed room pose across 2..10 seats', () => {
    for (const aspect of [390 / 844, 1.0, 1920 / 1080]) {
      const cfg = getResponsiveConfig(aspect);
      const expectedR = DRAW_RING_RADIUS * (0.85 + 0.15 * cfg.deckScale);
      for (let n = 2; n <= 10; n++) {
        const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
        const layoutA = computeSeatingLayout(seats, 'p0', cfg);
        const layoutB = computeSeatingLayout(seats, 'p1', cfg);
        const poseA = computeDrawPilePose(layoutA, cfg);
        const poseB = computeDrawPilePose(layoutB, cfg);

        expect(poseA.x).toBeCloseTo(poseB.x, 5);
        expect(poseA.z).toBeCloseTo(poseB.z, 5);
        expect(poseA.radius).toBeCloseTo(expectedR, 5);
        expect(Math.hypot(poseA.x, poseA.z - PILE_Z)).toBeCloseTo(expectedR, 5);
        for (const s of layoutA) {
          const dist = Math.hypot(poseA.x - s.x, poseA.z - s.z);
          expect(dist).toBeGreaterThanOrEqual(0.48);
        }
      }
    }
  });

  it('preserves fixed world angles and leaves an empty gap when a seat is kicked mid-game', () => {
    const cfg = getResponsiveConfig(1920 / 1080);
    const full = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, slot: i }));
    const before = computeSeatingLayout(full, 'p0', cfg, 6);

    const afterKick = computeSeatingLayout(
      full.filter((p) => p.id !== 'p2'),
      'p0',
      cfg,
      6
    );
    expect(afterKick).toHaveLength(5);
    for (const sAfter of afterKick) {
      const sBefore = before.find((b) => b.id === sAfter.id);
      expect(sAfter.x).toBeCloseTo(sBefore.x, 5);
      expect(sAfter.z).toBeCloseTo(sBefore.z, 5);
      expect(sAfter.ringAngle).toBeCloseTo(sBefore.ringAngle, 5);
    }
  });

  it('rotates the entire circle rigidly by any continuous circleRotation while keeping neighbor arrangement', () => {
    const cfg = getResponsiveConfig(1920 / 1080);
    const seats = [
      { id: 'p0', name: 'P0', slot: 0 },
      { id: 'p1', name: 'P1', slot: 1 },
      { id: 'p2', name: 'P2', slot: 2 },
      { id: 'p3', name: 'P3', slot: 3 },
      { id: 'p4', name: 'P4', slot: 4 }
    ];
    const base = computeSeatingLayout(seats, 'p0', cfg, 5, 0);
    const rot = 1.73;
    const rotated = computeSeatingLayout(seats, 'p0', cfg, 5, rot);

    expect(rotated[0].x).not.toBeCloseTo(0, 2);
    for (let i = 0; i < 5; i++) {
      const next = (i + 1) % 5;
      const baseChord = Math.hypot(base[i].x - base[next].x, base[i].z - base[next].z);
      const rotChord = Math.hypot(rotated[i].x - rotated[next].x, rotated[i].z - rotated[next].z);
      expect(rotChord).toBeCloseTo(baseChord, 5);

      const diff = Math.atan2(
        Math.sin(rotated[i].ringAngle - base[i].ringAngle),
        Math.cos(rotated[i].ringAngle - base[i].ringAngle)
      );
      expect(diff).toBeCloseTo(rot, 5);
    }
  });
});
