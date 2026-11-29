import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNO_HEX } from '@uno/shared';
import { createFriendAvatar } from '../client/src/game3d/avatar/avatarBuilder.js';
import { createTableIndicators } from '../client/src/game3d/interaction/tableIndicators.js';
import { useGameStore } from '../client/src/store/useGameStore.js';
import { eventBus } from '../client/src/utils/eventBus.js';

function installMockCanvasDocument() {
  const noop = () => {};
  const ctx = {
    beginPath: noop,
    arc: noop,
    arcTo: noop,
    moveTo: noop,
    closePath: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    strokeText: noop,
    fillText: noop
  };
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx })
  });
}

describe('tableIndicators ring redesign & head badge timings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useGameStore.getState().clearMatch();
  });

  it('colors enlarged 20% opacity main ring by active turn color while white child circles spin', () => {
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);

    const ringMesh = indicators.dirRingGroup.children[0];
    const triGroup = indicators.trianglesGroup;
    expect(triGroup.parent).toBe(indicators.dirRingGroup);
    expect(triGroup.position.y).toBeGreaterThan(0);

    expect(ringMesh.material.color.getHex()).toBe(new THREE.Color(UNO_HEX.red).getHex());
    expect(ringMesh.material.opacity).toBeCloseTo(0.2, 2);

    const ringBox = new THREE.Box3().setFromObject(ringMesh);
    expect(ringBox.max.z).toBeGreaterThan(0.52);
    expect(ringBox.min.y).toBeCloseTo(ringBox.max.y, 4);

    const triMesh = triGroup.children[0];
    expect(triMesh.material.color.getHex()).toBe(0xffffff);
    const triPos = triMesh.geometry.getAttribute('position');
    let minR = Infinity;
    let maxR = 0;
    for (let i = 0; i < triPos.count; i++) {
      const r = Math.hypot(triPos.getX(i), triPos.getZ(i));
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
    }
    expect(minR).toBeGreaterThan(0.36);
    expect(maxR).toBeLessThan(0.455);

    indicators.update(0.05, 0.05, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p1',
      gameOver: false,
      avatars: []
    });
    expect(ringMesh.material.color.getHex()).toBe(new THREE.Color(UNO_HEX.blue).getHex());
    expect(ringMesh.material.opacity).toBeCloseTo(0.2, 2);
    expect(triMesh.material.color.getHex()).toBe(0xffffff);
    expect(indicators.dirRingGroup.rotation.y).toBeCloseTo(0, 5);
    const spinCw0 = triGroup.rotation.y;

    indicators.update(0.2, 0.25, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p1',
      gameOver: false,
      avatars: []
    });
    expect(indicators.dirRingGroup.rotation.y).toBeCloseTo(0, 5);
    expect(triGroup.rotation.y).toBeLessThan(spinCw0);
    expect(triGroup.scale.x).toBe(1);

    indicators.update(0.2, 0.45, {
      activeColor: 'green',
      direction: -1,
      targetAngle: Math.PI / 2,
      activeSeatId: 'p2',
      gameOver: false,
      avatars: []
    });
    expect(ringMesh.material.color.getHex()).toBe(new THREE.Color(UNO_HEX.green).getHex());
    expect(triMesh.material.color.getHex()).toBe(0xffffff);
    expect(indicators.dirRingGroup.rotation.y).toBeGreaterThan(0.5);
    expect(triGroup.scale.x).toBe(-1);

    indicators.spinToStarter(Math.PI);
    for (let i = 0; i < 6; i++) {
      indicators.update(0.25, 0.7 + i * 0.25, {
        activeColor: 'green',
        direction: -1,
        targetAngle: Math.PI,
        activeSeatId: 'p2',
        gameOver: false,
        avatars: []
      });
    }
    expect(indicators.dirRingGroup.rotation.y).toBeCloseTo(Math.PI, 4);

    indicators.dispose();
  });

  it('positions wild and UNO badges above head for 10s (after UNO popup) without overlap', () => {
    installMockCanvasDocument();
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);
    const av = createFriendAvatar({ id: 'p2', name: 'Otter', seatIndex: 1 }, { withGameAttachments: true });

    expect(av.wildOrb.position.x).toBe(0);
    expect(av.unoBadge.position.x).toBe(0);
    expect(av.headBadgeY).toBeGreaterThanOrEqual(0.35);

    indicators.showWildOrb([av], 'p2', 'yellow');
    indicators.showUnoBadge([av], 'p2');

    // during the 1.4s center pop-up window, UNO badge waits before appearing on head
    indicators.update(0.5, 0.5, {
      activeColor: 'yellow',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p1',
      gameOver: false,
      avatars: [av]
    });
    expect(av.wildOrb.visible).toBe(true);
    expect(av.unoBadge.visible).toBe(false);

    // after the pop-up finishes, UNO joins wild badge above head and separates horizontally
    indicators.update(1.0, 1.5, {
      activeColor: 'yellow',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p1',
      gameOver: false,
      avatars: [av]
    });
    expect(av.unoBadge.visible).toBe(true);
    expect(av.wildOrb.visible).toBe(true);
    expect(av.wildOrb.position.y).toBeGreaterThanOrEqual(0.33);
    expect(av.unoBadge.position.y).toBeGreaterThanOrEqual(0.33);
    expect(Math.abs(av.wildOrb.position.x - av.unoBadge.position.x)).toBeGreaterThan(0.05);

    // after 9s total, wild (which started at t=0) is still within 10s
    for (let i = 0; i < 15; i++) {
      indicators.update(0.5, 2.0 + i * 0.5, {
        activeColor: 'yellow',
        direction: 1,
        targetAngle: 0,
        activeSeatId: 'p1',
        gameOver: false,
        avatars: [av]
      });
    }
    expect(av.wildTimerSec).toBeGreaterThan(0);
    expect(av.unoTimerSec).toBeGreaterThan(0);

    // past 10s, both timers expire and fade out cleanly
    for (let i = 0; i < 10; i++) {
      indicators.update(0.5, 10 + i * 0.5, {
        activeColor: 'yellow',
        direction: 1,
        targetAngle: 0,
        activeSeatId: 'p1',
        gameOver: false,
        avatars: [av]
      });
    }
    expect(av.wildTimerSec).toBe(0);
    expect(av.unoTimerSec).toBe(0);
    expect(av.wildOrb.visible).toBe(false);
    expect(av.unoBadge.visible).toBe(false);

    indicators.dispose();
  });

  it('emits structured game:caught payload with catcherName and targetName on caught delta', () => {
    const caughtEvents = [];
    const unsub = eventBus.on('game:caught', (p) => caughtEvents.push(p));

    useGameStore.getState().applyDelta({
      kind: 'uno_penalty',
      actorId: 'p2',
      catcherId: 'p1',
      catcherName: 'Panda',
      targetName: 'Otter',
      drawnCount: 2,
      counts: { p1: 4, p2: 3 },
      historyEntry: { id: 'h1', player: 'Otter', action: 'caught', color: null, value: '+2' }
    });

    expect(caughtEvents).toHaveLength(1);
    expect(caughtEvents[0]).toMatchObject({
      catcherId: 'p1',
      catcherName: 'Panda',
      targetId: 'p2',
      targetName: 'Otter',
      drawnCount: 2
    });
    unsub();
  });
});
