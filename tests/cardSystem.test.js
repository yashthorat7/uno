import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCardSystem } from '../client/src/game3d/cards/cardSystem.js';
import { PILE_Z, computeDrawPilePose, computeSeatingLayout, getResponsiveConfig } from '../client/src/game3d/room/seatingLayout.js';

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

describe('cardSystem 1.html hand spacing', () => {
  it('preserves constant cardStep angular spacing even at 30 and 40 cards', () => {
    const scene = new THREE.Scene();
    const atlas = createMockAtlas();
    const sys = createCardSystem(scene, atlas, new THREE.Vector3(0, 0.89, 1.2));

    for (const aspect of [390 / 844, 1920 / 1080]) {
      const cfg = getResponsiveConfig(aspect);
      sys.setFraming(cfg);

      const hand = Array.from({ length: 40 }, (_, i) => ({
        id: i + 1,
        color: ['red', 'yellow', 'green', 'blue'][i % 4],
        value: String(i % 10)
      }));
      sys.syncPlayerHand(hand, false, true);

      const slots = sys.getSlots();
      expect(slots).toHaveLength(40);

      const visualGroup = sys.handPivot.children[0].children[0];
      expect(visualGroup.children).toHaveLength(40);

      const expectedStep = cfg.cardStep;
      for (let i = 1; i < visualGroup.children.length; i++) {
        const a = visualGroup.children[i - 1].position;
        const b = visualGroup.children[i].position;
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        expect(b.x - a.x).toBeCloseTo(expectedStep, 5);
        expect(dist).toBeGreaterThanOrEqual(expectedStep * 0.98);
      }
      const midY = visualGroup.children[20].position.y;
      expect(midY).toBeGreaterThan(visualGroup.children[0].position.y);
      expect(midY).toBeGreaterThan(visualGroup.children[39].position.y);
    }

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
});
