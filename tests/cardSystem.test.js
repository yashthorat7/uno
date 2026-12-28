import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCardSystem } from '../client/src/game3d/cards/cardSystem.js';
import { PILE_Z, computeDrawPilePose, computeSeatingLayout, getResponsiveConfig } from '../client/src/game3d/room/seatingLayout.js';
import { useGameStore } from '../client/src/store/useGameStore.js';

function createMockAtlas() {
  const geo = new THREE.BoxGeometry(0.265, 0.39, 0.0024);
  const mat = new THREE.MeshBasicMaterial();
  return {
    makeCardMesh: (_card, scaleVec) => {
      const m = new THREE.Mesh(geo, mat);
      m.scale.copy(scaleVec);
      return m;
    },
    getBackGeometry: () => geo,
    getBackMaterials: () => mat,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    }
  };
}

describe('cardSystem hand spacing, discard sync, bounce & draw arrival', () => {
  it('keeps exact cardStep for <= 20 cards and compresses span past 20 cards', () => {
    const scene = new THREE.Scene();
    const atlas = createMockAtlas();
    const sys = createCardSystem(scene, atlas, new THREE.Vector3(0, 0.89, 1.2));

    for (const aspect of [390 / 844, 1920 / 1080]) {
      const cfg = getResponsiveConfig(aspect);
      sys.setFraming(cfg);

      for (const count of [12, 20, 30, 40]) {
        const hand = Array.from({ length: count }, (_, i) => ({
          id: i + 1,
          color: ['red', 'yellow', 'green', 'blue'][i % 4],
          value: String(i % 10)
        }));
        sys.syncPlayerHand(hand, false, true);

        const slots = sys.getSlots();
        expect(slots).toHaveLength(count);

        const visualGroup = sys.handPivot.children[0].children[0];
        expect(visualGroup.children).toHaveLength(count);

        const expectedStep = count > 20 ? (19 * cfg.cardStep) / (count - 1) : cfg.cardStep;
        for (let i = 1; i < visualGroup.children.length; i++) {
          const a = visualGroup.children[i - 1].position;
          const b = visualGroup.children[i].position;
          expect(b.x - a.x).toBeCloseTo(expectedStep, 5);
        }

        const firstX = visualGroup.children[0].position.x;
        const lastX = visualGroup.children[count - 1].position.x;
        const expectedSpan = count > 20 ? 19 * cfg.cardStep : (count - 1) * cfg.cardStep;
        expect(lastX - firstX).toBeCloseTo(expectedSpan, 5);

        const midY = visualGroup.children[Math.floor(count / 2)].position.y;
        expect(midY).toBeGreaterThan(visualGroup.children[0].position.y);
        expect(midY).toBeGreaterThan(visualGroup.children[count - 1].position.y);
      }
    }

    sys.dispose();
    atlas.dispose();
  });

  it('tilts fallback discard cards within 1-5 deg of thrower angle and respects authoritative angle/ox/oz', () => {
    const scene = new THREE.Scene();
    const atlas = createMockAtlas();
    const sys = createCardSystem(scene, atlas, new THREE.Vector3(0, 0.89, 1.2));

    sys.pushDiscardCard({ id: 1, color: 'red', value: '5' });
    sys.pushDiscardCard({ id: 2, color: 'red', value: '8' });
    sys.pushDiscardCard({ id: 3, color: 'blue', value: '8' }, 0.012, -0.01, 0.42);

    const discardCards = sys.discardGroup.children[1].children;
    expect(discardCards).toHaveLength(3);

    const e1 = new THREE.Euler().setFromQuaternion(discardCards[1].quaternion, 'XYZ');
    const e2 = new THREE.Euler().setFromQuaternion(discardCards[2].quaternion, 'XYZ');

    let deg1 = THREE.MathUtils.radToDeg(e1.z);
    if (deg1 > 180) deg1 -= 360;
    if (deg1 < -180) deg1 += 360;
    expect(Math.abs(deg1)).toBeGreaterThanOrEqual(0.99);
    expect(Math.abs(deg1)).toBeLessThanOrEqual(5.01);

    expect(discardCards[2].position.x).toBeCloseTo(0.012, 5);
    expect(discardCards[2].position.z).toBeCloseTo(-0.01, 5);
    expect(e2.z).toBeCloseTo(0.42, 5);

    sys.dispose();
    atlas.dispose();
  });

  it('leaves drawn cards visible after flight and restores bounced card even after mid-tween hand sync', () => {
    const scene = new THREE.Scene();
    const atlas = createMockAtlas();
    const camPos = new THREE.Vector3(0, 0.89, 1.2);
    const sys = createCardSystem(scene, atlas, camPos);
    const cfg = getResponsiveConfig(1920 / 1080);
    sys.setFraming(cfg);

    const initial = [{ id: 10, color: 'green', value: '4' }];
    sys.syncPlayerHand(initial, false, true);

    const drawn = { id: 11, color: 'yellow', value: '7' };
    sys.animateDrawToPlayer(drawn, 0);
    sys.syncPlayerHand([...initial, drawn], false, false);

    const visualGroup = sys.handPivot.children[0].children[0];
    const drawnMesh = visualGroup.children.find((m) => m.userData.cardId === 11);
    expect(drawnMesh.visible).toBe(false);
    expect(sys.hiddenFlyingIds.has(11)).toBe(true);

    for (let i = 0; i < 12; i++) {
      sys.update(0.05, i * 0.05, {
        camPos,
        baseYaw: 0,
        camYaw: 0,
        prevCamYaw: 0,
        camPitch: -0.34,
        hoveredSlotKey: null,
        selectedTouchSlotKey: null,
        hoveringDraw: false
      });
    }
    expect(sys.hiddenFlyingIds.has(11)).toBe(true);

    sys.update(0.05, 0.6, {
      camPos,
      baseYaw: 0,
      camYaw: 0,
      prevCamYaw: 0,
      camPitch: -0.34,
      hoveredSlotKey: null,
      selectedTouchSlotKey: null,
      hoveringDraw: false
    });
    expect(sys.hiddenFlyingIds.has(11)).toBe(false);
    expect(drawnMesh.visible).toBe(true);

    let midFired = 0;
    sys.animatePlayerPlay(drawn, true, () => {
      midFired++;
    });
    expect(sys.hiddenFlyingIds.has(11)).toBe(true);
    expect(drawnMesh.visible).toBe(false);

    sys.syncPlayerHand(
      [...initial, drawn, { id: 12, color: 'red', value: '1' }, { id: 13, color: 'blue', value: '2' }],
      false,
      false
    );
    expect(drawnMesh.visible).toBe(false);

    for (let i = 0; i < 30; i++) {
      sys.update(0.05, 1 + i * 0.05, {
        camPos,
        baseYaw: 0,
        camYaw: 0,
        prevCamYaw: 0,
        camPitch: -0.34,
        hoveredSlotKey: null,
        selectedTouchSlotKey: null,
        hoveringDraw: false
      });
    }
    expect(midFired).toBe(1);
    expect(sys.hiddenFlyingIds.has(11)).toBe(false);
    expect(drawnMesh.visible).toBe(true);

    sys.dispose();
    atlas.dispose();
  });

  it('centers discard pile at (0, PILE_Z) and moves draw pile to computed circle pose', () => {
    const scene = new THREE.Scene();
    const atlas = createMockAtlas();
    const sys = createCardSystem(scene, atlas, new THREE.Vector3(0, 0.89, 1.2));
    const cfg = getResponsiveConfig(1920 / 1080);
    const layout = computeSeatingLayout(
      Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
      'p0',
      cfg
    );
    const drawPose = computeDrawPilePose(layout, cfg);

    sys.setFraming(cfg, drawPose);

    expect(sys.discardGroup.position.x).toBe(0);
    expect(sys.discardGroup.position.z).toBeCloseTo(PILE_Z, 5);
    expect(sys.drawPileGroup.position.x).toBeCloseTo(drawPose.x, 5);
    expect(sys.drawPileGroup.position.z).toBeCloseTo(drawPose.z, 5);
    expect(sys.drawPileGroup.rotation.y).toBeCloseTo(drawPose.rotY, 5);

    sys.dispose();
    atlas.dispose();
  });

  it('clears pending staggered draws and hiddenFlyingIds cleanly on clearAnimations', () => {
    const scene = new THREE.Scene();
    const atlas = createMockAtlas();
    const camPos = new THREE.Vector3(0, 0.89, 1.2);
    const sys = createCardSystem(scene, atlas, camPos);
    sys.setFraming(getResponsiveConfig(16 / 9));

    const hand = [
      { id: 21, color: 'red', value: '5' },
      { id: 22, color: 'blue', value: '8' }
    ];
    sys.syncPlayerHand(hand, false, true);
    sys.animateDrawToPlayer(hand[1], 1);
    expect(sys.hiddenFlyingIds.has(22)).toBe(true);

    sys.clearAnimations();
    expect(sys.hiddenFlyingIds.size).toBe(0);

    const visualGroup = sys.handPivot.children[0].children[0];
    const mesh = visualGroup.children.find((m) => m.userData.cardId === 22);
    expect(mesh.visible).toBe(true);

    sys.dispose();
    atlas.dispose();
  });

  it('faces 1-2 card mobile hands straighter toward the player', () => {
    const scene = new THREE.Scene();
    const atlas = createMockAtlas();
    const camPos = new THREE.Vector3(0, 0.89, 1.2);
    const sys = createCardSystem(scene, atlas, camPos);
    sys.setFraming(getResponsiveConfig(390 / 844));

    sys.syncPlayerHand([{ id: 1, color: 'red', value: '5' }], false, true);
    const visualGroup = sys.handPivot.children[0].children[0];
    expect(visualGroup.children[0].rotation.y).toBeCloseTo(0, 5);

    sys.syncPlayerHand(
      [
        { id: 1, color: 'red', value: '5' },
        { id: 2, color: 'blue', value: '8' }
      ],
      false,
      true
    );
    const twoCardAvgYaw =
      (Math.abs(visualGroup.children[0].rotation.y) + Math.abs(visualGroup.children[1].rotation.y)) /
      2;

    sys.syncPlayerHand(
      [
        { id: 1, color: 'red', value: '5' },
        { id: 2, color: 'blue', value: '8' },
        { id: 3, color: 'green', value: '2' },
        { id: 4, color: 'yellow', value: '9' }
      ],
      false,
      true
    );
    const fourCardMidYaw = Math.abs(visualGroup.children[1].rotation.y);
    expect(twoCardAvgYaw).toBeLessThan(fourCardMidYaw * 0.6);

    sys.dispose();
    atlas.dispose();
  });

  it('previews gap shifts for neighboring slots during reorder drag and resets on cancel', () => {
    const scene = new THREE.Scene();
    const atlas = createMockAtlas();
    const camPos = new THREE.Vector3(0, 0.89, 1.2);
    const sys = createCardSystem(scene, atlas, camPos);
    const cfg = getResponsiveConfig(1920 / 1080);
    sys.setFraming(cfg);

    const hand = [
      { id: 1, color: 'red', value: '1' },
      { id: 2, color: 'blue', value: '2' },
      { id: 3, color: 'green', value: '3' },
      { id: 4, color: 'yellow', value: '4' }
    ];
    sys.syncPlayerHand(hand, false, true);

    const visualGroup = sys.handPivot.children[0].children[0];
    const m1 = visualGroup.children.find((m) => m.userData.cardId === 1);
    const m2 = visualGroup.children.find((m) => m.userData.cardId === 2);
    const m3 = visualGroup.children.find((m) => m.userData.cardId === 3);
    const m4 = visualGroup.children.find((m) => m.userData.cardId === 4);
    const origX1 = m1.userData.targetBaseX;
    const origX2 = m2.userData.targetBaseX;
    const origX3 = m3.userData.targetBaseX;
    const origX4 = m4.userData.targetBaseX;

    sys.setDraggedSlot('1', { x: 0.2, y: 0.02, z: 0, ready: false, mode: 'reorder', targetIdx: 2 });
    expect(m1.userData.targetBaseX).toBeCloseTo(origX1, 5);
    expect(m2.userData.targetBaseX).toBeCloseTo(origX1, 5);
    expect(m3.userData.targetBaseX).toBeCloseTo(origX2, 5);
    expect(m4.userData.targetBaseX).toBeCloseTo(origX4, 5);

    sys.setDraggedSlot(null);
    expect(m2.userData.targetBaseX).toBeCloseTo(origX2, 5);
    expect(m3.userData.targetBaseX).toBeCloseTo(origX3, 5);

    sys.dispose();
    atlas.dispose();
  });

  it('reorders single and twin slots together and preserves order across deltas and rollbacks', () => {
    const store = useGameStore.getState();
    const c1 = { id: 1, color: 'red', value: '5' };
    const c2 = { id: 2, color: 'red', value: '5' };
    const c3 = { id: 3, color: 'blue', value: '8' };
    const c4 = { id: 4, color: 'green', value: '2' };

    useGameStore.setState({ hand: [c1, c2, c3, c4], mergeTwins: false });
    store.reorderHand('4', 0);
    expect(useGameStore.getState().hand.map((c) => c.id)).toEqual([4, 1, 2, 3]);

    // twin slot moves both cards together as one contiguous block
    useGameStore.setState({ hand: [c1, c2, c3, c4], mergeTwins: true });
    store.reorderHand('1_2', 2);
    expect(useGameStore.getState().hand.map((c) => c.id)).toEqual([3, 4, 1, 2]);

    // applyDelta keeps custom order and appends only newly drawn cards
    const c5 = { id: 5, color: 'yellow', value: '9' };
    useGameStore.getState().applyDelta({ hand: [c1, c5, c2, c3, c4] });
    expect(useGameStore.getState().hand.map((c) => c.id)).toEqual([3, 4, 1, 2, 5]);

    // rollbackRejected preserves custom order when server sends unsorted hand
    useGameStore.setState({
      hand: [c3, c4, c1, c2, c5],
      optimisticRollback: { hand: [c3, c4, c1, c2, c5] }
    });
    useGameStore.getState().rollbackRejected({ hand: [c1, c2, c3, c4, c5] });
    expect(useGameStore.getState().hand.map((c) => c.id)).toEqual([3, 4, 1, 2, 5]);

    store.clearMatch();
  });
});
