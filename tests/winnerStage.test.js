import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFriendAvatar } from '../client/src/game3d/avatar/avatarBuilder.js';
import { getAvatarSharedSet } from '../client/src/game3d/avatar/avatarGeos.js';
import { createWinnerStage } from '../client/src/game3d/avatar/winnerStage.js';
import {
  applyWinnerSlotCamera,
  isSingleWinnerFullBody,
  resolveWinnerFaceMode
} from '../client/src/game3d/avatar/winnerHeadsRenderer.js';
import { buildSharedGeoSet } from '../client/src/game3d/core/scratch.js';

function installMockCanvasDocument() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    beginPath: noop,
    arcTo: noop,
    moveTo: noop,
    closePath: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    fillText: noop,
    createLinearGradient: () => grad
  };
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx })
  });
}

describe('winnerStage 3D podium & celebration animations', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('places 1st-3rd with crowns and 4th+ as face-only busts with tiered celebration energy', () => {
    installMockCanvasDocument();
    const scene = new THREE.Scene();
    const sharedSet = buildSharedGeoSet(getAvatarSharedSet());
    const stage = createWinnerStage(scene, sharedSet);
    const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 30);

    const podium = [
      { id: 'p1', name: 'Panda', rank: 1 },
      { id: 'p2', name: 'Bear', rank: 2 },
      { id: 'p3', name: 'Fox', rank: 3 },
      { id: 'p4', name: 'Wolf', rank: 4 },
      { id: 'p5', name: 'Lynx', rank: 5 }
    ];
    const players = podium.map((p) => ({ id: p.id, name: p.name, avatarConfig: {} }));

    expect(stage.syncPodium(podium, players, 16 / 9, 800, false)).toBe(true);
    expect(stage.isActive()).toBe(true);

    const stageGroup = scene.children[0];
    // 5 avatars + 5 rank badge sprites
    expect(stageGroup.children).toHaveLength(10);

    const sprites = stageGroup.children.filter((c) => c.isSprite);
    expect(sprites).toHaveLength(5);

    stage.update(0.016, 0.23, camera, 16 / 9, 800);

    // 1st place dances highest, 2nd moderate, 3rd mild, 4th+ face-only
    const first = createFriendAvatar({ id: 'a1', name: 'A' }, { withGameAttachments: false });
    const second = createFriendAvatar({ id: 'a2', name: 'B' }, { withGameAttachments: false });
    const third = createFriendAvatar({ id: 'a3', name: 'C' }, { withGameAttachments: false });
    const fourth = createFriendAvatar({ id: 'a4', name: 'D' }, { withGameAttachments: false });
    fourth.setFaceOnly(true);

    first.updateCelebration('first', 0.23, 0);
    second.updateCelebration('second', 0.23, 0);
    third.updateCelebration('third', 0.23, 0);
    fourth.updateCelebration('last', 0.23, 0);

    expect(first.upper.position.y).toBeGreaterThan(second.upper.position.y);
    expect(second.upper.position.y).toBeGreaterThanOrEqual(third.upper.position.y);
    expect(fourth.legsGrp.visible).toBe(false);
    expect(fourth.armPivot.visible).toBe(false);
    expect(fourth.faceRig.drops.laughDropL.visible).toBe(false);
    expect(fourth.faceRig.drops.tearWaveL.visible).toBe(true);
    expect(fourth.faceRig.mouth.frown.visible).toBe(true);

    expect(resolveWinnerFaceMode(1, 5)).toBe('first');
    expect(resolveWinnerFaceMode(2, 5)).toBe('second');
    expect(resolveWinnerFaceMode(3, 5)).toBe('third');
    expect(resolveWinnerFaceMode(4, 5)).toBe('neutral');
    expect(resolveWinnerFaceMode(5, 5)).toBe('last');
    expect(resolveWinnerFaceMode(3, 3)).toBe('last');
    expect(resolveWinnerFaceMode(2, 3)).toBe('second');
    expect(resolveWinnerFaceMode(2, 2)).toBe('last');

    stage.clear();
    expect(stage.isActive()).toBe(false);
    expect(stageGroup.children).toHaveLength(0);
  });

  it('centers single winner cleanly in winnerStage and uses full-body camera framing in winnerHeadsRenderer', () => {
    installMockCanvasDocument();
    const scene = new THREE.Scene();
    const sharedSet = buildSharedGeoSet(getAvatarSharedSet());
    const stage = createWinnerStage(scene, sharedSet);

    expect(stage.syncPodium([{ id: 'p1', name: 'Solo', rank: 1 }], [{ id: 'p1', name: 'Solo' }], 16 / 9, 800, false)).toBe(true);
    const stageGroup = scene.children[0];
    expect(stageGroup.children).toHaveLength(2);
    const avatarRoot = stageGroup.children.find((c) => !c.isSprite);
    const badge = stageGroup.children.find((c) => c.isSprite);

    expect(avatarRoot.position.x).toBe(0);
    expect(avatarRoot.position.y).toBeCloseTo(0.08, 4);
    expect(badge.position.x).toBe(0);
    expect(badge.position.z).toBeCloseTo(avatarRoot.position.z + 0.34, 4);

    expect(isSingleWinnerFullBody(1)).toBe(true);
    expect(isSingleWinnerFullBody(2)).toBe(false);
    expect(resolveWinnerFaceMode(1, 1)).toBe('first');

    const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 10);
    applyWinnerSlotCamera(cam, 1, true);
    expect(cam.position.z).toBeGreaterThan(1.9);
    expect(cam.position.y).toBeCloseTo(0.62, 4);

    applyWinnerSlotCamera(cam, 1, false);
    expect(cam.position.z).toBeCloseTo(1.9, 4);
    expect(cam.position.y).toBeCloseTo(0.88, 4);

    stage.clear();
  });
});
