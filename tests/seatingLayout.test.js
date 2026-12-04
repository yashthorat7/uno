import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  computePaniniMetrics,
  mapScreenNdcToWorldNdc
} from '../client/src/game3d/core/panini.js';
import {
  BODY_W,
  DESKTOP_CONFIG,
  DRAW_RING_RADIUS,
  MOBILE_CONFIG,
  PILE_Z,
  SHORT_LANDSCAPE_CONFIG,
  computeCircleRadius,
  computeDrawPilePose,
  computeSeatingLayout,
  getResponsiveConfig
} from '../client/src/game3d/room/seatingLayout.js';
import { getLobbyLayout } from '../client/src/pages/lobby/lobbyLayout.js';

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

    const shortLand = getResponsiveConfig(667 / 375, 375);
    expect(shortLand.fov).toBeCloseTo(SHORT_LANDSCAPE_CONFIG.fov, 5);
    expect(shortLand.handY).toBeCloseTo(SHORT_LANDSCAPE_CONFIG.handY, 5);

    const tallDesk = getResponsiveConfig(1280 / 800, 800);
    expect(tallDesk.fov).toBeCloseTo(getResponsiveConfig(1280 / 800).fov, 5);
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

  it('matches left (clockwise) and right (anticlockwise) neighbors between lobbyLayout and seatingLayout', () => {
    const cfg = getResponsiveConfig(1920 / 1080);
    for (const n of [3, 4, 6, 8]) {
      const lobby = getLobbyLayout(800, 800, n);
      const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, slot: i }));
      const game = computeSeatingLayout(seats, 'p0', cfg, n, 1.23);

      for (let i = 0; i < n; i++) {
        const leftIdx = (i + 1) % n;
        const rightIdx = (i - 1 + n) % n;

        // lobby screen coords (+x right, +y down), facing center from pt[i]
        const lCur = lobby.coords[i];
        const lInX = lobby.cx - lCur.x;
        const lInY = lobby.cy - lCur.y;
        const lRightX = -lInY;
        const lRightY = lInX;
        const lLeftDot =
          (lobby.coords[leftIdx].x - lCur.x) * lRightX + (lobby.coords[leftIdx].y - lCur.y) * lRightY;
        const lRightDot =
          (lobby.coords[rightIdx].x - lCur.x) * lRightX + (lobby.coords[rightIdx].y - lCur.y) * lRightY;
        expect(lLeftDot).toBeLessThan(0);
        expect(lRightDot).toBeGreaterThan(0);

        // 3D world coords (+x right, +z toward camera), facing center from game[i]
        const gCur = game[i];
        const gRightX = Math.cos(gCur.ringAngle);
        const gRightZ = -Math.sin(gCur.ringAngle);
        const gLeftDot = (game[leftIdx].x - gCur.x) * gRightX + (game[leftIdx].z - gCur.z) * gRightZ;
        const gRightDot = (game[rightIdx].x - gCur.x) * gRightX + (game[rightIdx].z - gCur.z) * gRightZ;
        expect(gLeftDot).toBeLessThan(0);
        expect(gRightDot).toBeGreaterThan(0);
      }
    }
  });

  it('activates panoramic Panini lens only on short landscape viewports and preserves exact corner mapping', () => {
    const desk = computePaniniMetrics(1280 / 800, 800, 54);
    expect(desk.active).toBe(false);
    expect(desk.worldFovDeg).toBeCloseTo(54, 5);

    const port = computePaniniMetrics(390 / 844, 844, 75);
    expect(port.active).toBe(false);

    const land = computePaniniMetrics(844 / 390, 390, 53);
    expect(land.active).toBe(true);
    expect(land.strength).toBe(1);
    expect(land.worldFovDeg).toBeGreaterThan(53);

    const out = new THREE.Vector2();
    mapScreenNdcToWorldNdc(0, 0, land, out);
    expect(out.x).toBeCloseTo(0, 6);
    expect(out.y).toBeCloseTo(0, 6);

    mapScreenNdcToWorldNdc(1, 1, land, out);
    expect(out.x).toBeCloseTo(1, 5);
    expect(out.y).toBeCloseTo(1, 5);
  });
});
