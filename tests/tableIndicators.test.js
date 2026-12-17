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

  it('colors enlarged 52% opacity main ring by active turn color while white child circles spin', () => {
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);

    const ringMesh = indicators.dirRingGroup.children[0];
    const triGroup = indicators.trianglesGroup;
    expect(triGroup.parent).toBe(indicators.dirRingGroup);
    expect(triGroup.position.y).toBeGreaterThan(0);

    expect(ringMesh.material.color.getHex()).toBe(new THREE.Color(UNO_HEX.red).getHex());
    expect(ringMesh.material.opacity).toBeCloseTo(0.52, 2);

    const ringBox = new THREE.Box3().setFromObject(ringMesh);
    expect(ringBox.max.z).toBeGreaterThan(0.52);
    expect(ringBox.min.y).toBeCloseTo(ringBox.max.y, 4);

    const triMesh = triGroup.children[0];
    expect(triMesh.material.color.getHex()).toBe(0xffffff);
    expect(triMesh.material.opacity).toBeCloseTo(0.4, 2);
    const triPos = triMesh.geometry.getAttribute('position');
    let minR = Infinity;
    let maxR = 0;
    for (let i = 0; i < triPos.count; i++) {
      const r = Math.hypot(triPos.getX(i), triPos.getZ(i));
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
    }
    expect(minR).toBeGreaterThan(0.372);
    expect(maxR).toBeLessThan(0.444);

    indicators.update(0.05, 0.05, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p1',
      gameOver: false,
      avatars: []
    });
    expect(ringMesh.material.color.getHex()).toBe(new THREE.Color(UNO_HEX.blue).getHex());
    expect(ringMesh.material.opacity).toBeCloseTo(0.52, 2);
    expect(triMesh.material.color.getHex()).toBe(0xffffff);
    expect(triMesh.material.opacity).toBeCloseTo(0.4, 2);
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

    indicators.update(0.18, 0.43, {
      activeColor: 'green',
      direction: -1,
      targetAngle: Math.PI / 2,
      activeSeatId: 'p2',
      gameOver: false,
      avatars: []
    });
    expect(ringMesh.material.color.getHex()).toBe(new THREE.Color(UNO_HEX.green).getHex());
    expect(triMesh.material.color.getHex()).toBe(0xffffff);
    expect(indicators.dirRingGroup.rotation.y).toBeCloseTo(0, 5);
    expect(triGroup.scale.x).toBe(-1);

    for (let i = 0; i < 4; i++) {
      indicators.update(0.1, 0.53 + i * 0.1, {
        activeColor: 'green',
        direction: -1,
        targetAngle: Math.PI / 2,
        activeSeatId: 'p2',
        gameOver: false,
        avatars: []
      });
    }
    expect(indicators.dirRingGroup.rotation.y).toBeGreaterThan(0.5);

    indicators.spinToStarter(Math.PI);
    for (let i = 0; i < 8; i++) {
      indicators.update(0.25, 1.0 + i * 0.25, {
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

  it('shows only one chest badge at a time ahead of cards for max 5s', () => {
    installMockCanvasDocument();
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);
    const av = createFriendAvatar(
      { id: 'p2', name: 'Otter', seatIndex: 1 },
      { withGameAttachments: true }
    );

    expect(av.wildOrb.parent).toBe(av.upper);
    expect(av.unoBadge.parent).toBe(av.upper);
    expect(av.wildOrb.material.depthTest).toBe(false);
    expect(av.unoBadge.material.depthTest).toBe(false);
    expect(av.wildOrb.position.x).toBe(0);
    expect(av.unoBadge.position.x).toBe(0);
    expect(av.wildOrb.position.z).toBeGreaterThanOrEqual(0.29);
    expect(av.chestBadgeY).toBeCloseTo(0.32, 2);
    if (av.turnArrow) expect(av.turnArrow.visible).toBe(false);

    indicators.showWildOrb([av], 'p2', 'yellow');
    indicators.showUnoBadge([av], 'p2');

    // UNO badge waits during center pop-up while wild orb shows alone
    indicators.update(0.5, 0.5, {
      activeColor: 'yellow',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p2',
      gameOver: false,
      avatars: [av]
    });
    if (av.turnArrow) expect(av.turnArrow.visible).toBe(false);
    expect(av.wildOrb.visible).toBe(true);
    expect(av.unoBadge.visible).toBe(false);
    expect(av.wildOrb.scale.x).toBeGreaterThanOrEqual(0.2);

    // UNO replaces wild orb so only one chest badge is shown at a time
    indicators.update(1.0, 1.5, {
      activeColor: 'yellow',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p1',
      gameOver: false,
      avatars: [av]
    });
    expect(av.unoBadge.visible).toBe(true);
    expect(av.wildOrb.visible).toBe(false);
    expect(av.unoBadge.position.x).toBe(0);
    expect(av.unoBadge.position.y).toBeGreaterThanOrEqual(0.3);
    expect(av.unoBadge.position.y).toBeLessThanOrEqual(0.35);
    expect(av.unoBadge.scale.x).toBeGreaterThanOrEqual(0.43);

    // past 5s chest badge expires
    for (let i = 0; i < 12; i++) {
      indicators.update(0.5, 2.0 + i * 0.5, {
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

  it('removes existing chest badge first before showing tapped player name for 5s locally', () => {
    installMockCanvasDocument();
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);
    const av = createFriendAvatar(
      { id: 'p2', name: 'Otter', seatIndex: 1 },
      { withGameAttachments: true }
    );

    indicators.showWildOrb([av], 'p2', 'blue');
    indicators.update(0.2, 0.2, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p1',
      gameOver: false,
      avatars: [av]
    });
    expect(av.wildOrb.visible).toBe(true);
    expect(av.unoBadge.visible).toBe(false);

    // existing wild orb clears immediately; name waits a beat before popping in
    indicators.showNameBadge([av], 'p2', 'Otter', 5);
    expect(av.wildOrb.visible).toBe(false);
    expect(av.wildTimerSec).toBe(0);
    expect(av.unoBadge.visible).toBe(false);
    expect(glow.intensity).toBe(0);

    indicators.update(0.1, 0.3, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      activeSeatId: 'p1',
      gameOver: false,
      avatars: [av]
    });
    expect(av.unoBadge.visible).toBe(true);
    expect(av.unoTimerSec).toBe(5);

    for (let i = 0; i < 6; i++) {
      indicators.update(0.5, 1 + i * 0.5, {
        activeColor: 'blue',
        direction: 1,
        targetAngle: 0,
        activeSeatId: 'p1',
        gameOver: false,
        avatars: [av]
      });
    }
    expect(av.unoTimerSec).toBeGreaterThan(0);
    expect(av.unoBadge.visible).toBe(true);

    for (let i = 0; i < 6; i++) {
      indicators.update(0.5, 4 + i * 0.5, {
        activeColor: 'blue',
        direction: 1,
        targetAngle: 0,
        activeSeatId: 'p1',
        gameOver: false,
        avatars: [av]
      });
    }
    expect(av.unoTimerSec).toBe(0);
    expect(av.unoBadge.visible).toBe(false);
    indicators.dispose();
  });

  it('turns center ring sharp red and shakes for 1.5s on error flash, then restores', () => {
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);
    const ringMesh = indicators.dirRingGroup.children[0];

    indicators.snapPointerAngle(Math.PI / 3);
    expect(indicators.dirRingGroup.rotation.y).toBeCloseTo(Math.PI / 3, 5);

    indicators.triggerRedFlash(1.5);
    let maxOffset = 0;
    for (let i = 0; i < 10; i++) {
      indicators.update(0.05, i * 0.05, {
        activeColor: 'blue',
        direction: 1,
        targetAngle: Math.PI / 3,
        gameOver: false,
        avatars: []
      });
      maxOffset = Math.max(maxOffset, Math.abs(indicators.dirRingGroup.position.x));
    }
    expect(maxOffset).toBeGreaterThan(0.005);
    expect(ringMesh.material.color.r).toBeGreaterThan(0.9);
    expect(ringMesh.material.color.b).toBeLessThan(0.25);

    for (let i = 0; i < 25; i++) {
      indicators.update(0.05, 0.5 + i * 0.05, {
        activeColor: 'blue',
        direction: 1,
        targetAngle: Math.PI / 3,
        gameOver: false,
        avatars: []
      });
    }
    expect(indicators.dirRingGroup.position.x).toBeCloseTo(0, 5);
    expect(ringMesh.material.color.getHex()).toBe(new THREE.Color(UNO_HEX.blue).getHex());
    indicators.dispose();
  });

  it('always rotates main ring in the active spin direction without taking reverse shortcuts', () => {
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);

    // anticlockwise (-1) from 0 to -pi/2 must sweep +3pi/2 instead of -pi/2
    indicators.snapPointerAngle(0);
    let prevY = indicators.dirRingGroup.rotation.y;
    let sawPositiveSweep = false;
    for (let i = 0; i < 30; i++) {
      indicators.update(0.08, i * 0.08, {
        activeColor: 'red',
        direction: -1,
        targetAngle: -Math.PI / 2,
        gameOver: false,
        avatars: []
      });
      const y = indicators.dirRingGroup.rotation.y;
      if (Math.abs(y - -Math.PI / 2) > 0.01 && y !== prevY) {
        expect(y).toBeGreaterThan(prevY);
        sawPositiveSweep = true;
      }
      prevY = y;
    }
    expect(sawPositiveSweep).toBe(true);
    expect(indicators.dirRingGroup.rotation.y).toBeCloseTo(-Math.PI / 2, 4);

    // clockwise (1) from 0 to +pi/2 must sweep -3pi/2 instead of +pi/2
    indicators.snapPointerAngle(0);
    prevY = indicators.dirRingGroup.rotation.y;
    let sawNegativeSweep = false;
    for (let i = 0; i < 30; i++) {
      indicators.update(0.08, 3 + i * 0.08, {
        activeColor: 'blue',
        direction: 1,
        targetAngle: Math.PI / 2,
        gameOver: false,
        avatars: []
      });
      const y = indicators.dirRingGroup.rotation.y;
      if (Math.abs(y - Math.PI / 2) > 0.01 && y !== prevY) {
        expect(y).toBeLessThan(prevY);
        sawNegativeSweep = true;
      }
      prevY = y;
    }
    expect(sawNegativeSweep).toBe(true);
    expect(indicators.dirRingGroup.rotation.y).toBeCloseTo(Math.PI / 2, 4);

    indicators.dispose();
  });

  it('hides the center turn ring when showTurnRing is false while preserving error flash', () => {
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);

    indicators.update(0.016, 0.5, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      gameOver: false,
      showTurnRing: false,
      avatars: []
    });

    const ringMesh = indicators.dirRingGroup.children[0];
    const triMesh = indicators.trianglesGroup.children[0];
    expect(indicators.dirRingGroup.visible).toBe(false);
    expect(ringMesh.material.opacity).toBe(0);
    expect(triMesh.material.opacity).toBe(0);

    indicators.triggerRedFlash(1.2);
    indicators.update(0.016, 0.52, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      gameOver: false,
      showTurnRing: false,
      avatars: []
    });
    expect(indicators.dirRingGroup.visible).toBe(true);
    expect(ringMesh.material.opacity).toBeGreaterThan(0.5);
    indicators.dispose();
  });

  it('renders subtle floor speaking ripples only under speaking seats during active voiceCall', () => {
    const scene = new THREE.Scene();
    const glow = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
    const indicators = createTableIndicators(scene, glow);
    const av1 = createFriendAvatar({ id: 'p2', name: 'Otter', seatIndex: 1, x: 0.9, z: -0.4 });
    const av2 = createFriendAvatar({ id: 'p3', name: 'Panda', seatIndex: 2, x: -0.9, z: -0.4 });

    av1.speakLevel = 0.25;
    av1.speakPhase = 0.35;
    av2.speakLevel = 0.9;
    av2.speakPhase = 0.7;

    indicators.update(0.016, 0.5, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      gameOver: false,
      voiceCall: false,
      avatars: [av1, av2]
    });
    expect(indicators.speakRippleInst.visible).toBe(false);
    expect(indicators.speakRippleInst.count).toBe(0);

    indicators.update(0.016, 0.52, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      gameOver: false,
      voiceCall: true,
      avatars: [av1, av2]
    });
    expect(indicators.speakRippleInst.visible).toBe(true);
    expect(indicators.speakRippleInst.count).toBe(4);

    const m0 = new THREE.Matrix4();
    const m1 = new THREE.Matrix4();
    const m2 = new THREE.Matrix4();
    const pos0 = new THREE.Vector3();
    const pos2 = new THREE.Vector3();
    const scale0 = new THREE.Vector3();
    const scale1 = new THREE.Vector3();
    const scale2 = new THREE.Vector3();
    const q = new THREE.Quaternion();
    indicators.speakRippleInst.getMatrixAt(0, m0);
    indicators.speakRippleInst.getMatrixAt(1, m1);
    indicators.speakRippleInst.getMatrixAt(2, m2);
    m0.decompose(pos0, q, scale0);
    m1.decompose(pos0, q, scale1);
    m2.decompose(pos2, q, scale2);

    expect(pos0.x).toBeCloseTo(0.9, 4);
    expect(pos0.z).toBeCloseTo(-0.4, 4);
    expect(pos0.y).toBeCloseTo(0.0052, 4);
    expect(scale1.x).toBeGreaterThan(scale0.x);
    expect(scale2.x).toBeGreaterThan(scale0.x);
    const alphas = indicators.speakRippleInst.geometry.getAttribute('aAlpha');
    expect(alphas.getX(0)).toBeCloseTo(0.2825, 3);
    expect(alphas.getX(2)).toBeCloseTo(0.393, 3);

    indicators.update(0.016, 0.54, {
      activeColor: 'blue',
      direction: 1,
      targetAngle: 0,
      gameOver: true,
      voiceCall: true,
      avatars: [av1, av2]
    });
    expect(indicators.speakRippleInst.visible).toBe(false);
    expect(indicators.speakRippleInst.count).toBe(0);
    indicators.dispose();
  });
});
