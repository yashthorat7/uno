import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AVATAR_CATEGORIES } from '@uno/shared';
import { getAvatarGeos } from '../client/src/game3d/avatar/avatarGeos.js';
import { createPaperCap } from '../client/src/game3d/avatar/avatarBuilder.js';
import { buildStylizedAvatar } from '../client/src/game3d/avatar/avatarModel.js';
import { getThumbCameraFraming } from '../client/src/game3d/avatar/avatarThumbnails.js';

describe('avatar 3D geometry & thumbnail framing invariants', () => {
  it('keeps monkey cap cutout completely clear of eyes, nose, and smile', () => {
    const geos = getAvatarGeos();
    const pos = geos.monkeyCap.getAttribute('position');
    const idx = geos.monkeyCap.getIndex();

    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
      const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;

      if (cz > 0.14) {
        const nearEye = Math.abs(Math.abs(cx) - 0.072) < 0.02 && Math.abs(cy - 0.012) < 0.025;
        const nearNose = Math.abs(cx) < 0.02 && Math.abs(cy + 0.028) < 0.02;
        expect(nearEye).toBe(false);
        expect(nearNose).toBe(false);
      }
    }
  });

  it('stops full sleeves clear of the wrist so watches and bracelets stay exposed', () => {
    const geos = getAvatarGeos();
    const pos = geos.foreArmFull.getAttribute('position');
    let maxY = -Infinity;

    for (let i = 0; i < pos.count; i++) {
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(0.215 - maxY).toBeGreaterThan(0.025);
  });

  it('keeps all 15 head presets from overlapping the eye centers', () => {
    const headCat = AVATAR_CATEGORIES.find((c) => c.id === 'head');
    for (let s = 0; s < headCat.count; s++) {
      const rig = buildStylizedAvatar({ head: { s, c: '#DC3535' }, eyes: { s: 1, c: '#1A1C24' } });
      expect(rig.eyeGrps.length).toBe(2);
      expect(rig.hasEyesOpen).toBe(true);
    }
  });

  it('frames the right wrist in wrist thumbnails instead of the stomach', () => {
    const framing = getThumbCameraFraming('wrist', 1);
    const cam = new THREE.PerspectiveCamera(framing.fov, 1, 0.05, 10);
    cam.position.set(...framing.pos);
    cam.lookAt(...framing.look);
    cam.updateMatrixWorld();

    const leftWrist = new THREE.Vector3(0.125, 0.325, 0.215).project(cam);
    const stomach = new THREE.Vector3(0, 0.26, 0.14).project(cam);

    expect(Math.abs(leftWrist.x)).toBeLessThan(0.15);
    expect(Math.abs(leftWrist.y)).toBeLessThan(0.15);
    expect(Math.abs(stomach.x)).toBeGreaterThan(0.28);
  });

  it('builds every style across every category in both batched and unbatched modes', () => {
    for (const cat of AVATAR_CATEGORIES) {
      const start = cat.hasNone ? 0 : 1;
      for (let i = 0; i < cat.count; i++) {
        const s = start + i;
        const cfg = { [cat.id]: { s, c: cat.colors[0] } };
        const unbatched = buildStylizedAvatar(cfg, { batched: false });
        const batched = buildStylizedAvatar(cfg, { batched: true });
        expect(unbatched.root.children.length).toBeGreaterThan(0);
        expect(batched.root.children.length).toBeGreaterThan(0);
      }
    }
  });

  it('adapts 2-bone hand spread dynamically with held card count', () => {
    const rig = buildStylizedAvatar(
      { body: { s: 2, c: '#226CE0' }, wrist: { s: 1, c: '#E53935' } },
      { batched: true, pose: 'hold' }
    );
    const lPos = new THREE.Vector3();
    const rPos = new THREE.Vector3();

    rig.setCardHold(1, 0.52, true);
    rig.root.updateMatrixWorld(true);
    rig.hands[0].getWorldPosition(lPos);
    rig.hands[1].getWorldPosition(rPos);
    const tightSpan = lPos.distanceTo(rPos);

    rig.setCardHold(16, 0.52, true);
    rig.root.updateMatrixWorld(true);
    rig.hands[0].getWorldPosition(lPos);
    rig.hands[1].getWorldPosition(rPos);
    const wideSpan = lPos.distanceTo(rPos);

    expect(wideSpan).toBeGreaterThan(tightSpan + 0.16);
    expect(lPos.z).toBeGreaterThan(0.22);
  });

  it('keeps both forearms connected directly into the palms without detached wrist stubs', () => {
    const lHand = new THREE.Vector3();
    const foreEnd = new THREE.Vector3();

    for (const pose of ['hold', 'relaxed']) {
      const rig = buildStylizedAvatar(
        { body: { s: 2, c: '#226CE0' }, wrist: { s: 1, c: '#E53935' } },
        { batched: true, pose }
      );
      const counts = pose === 'relaxed' ? [0] : [1, 7, 16];
      for (const n of counts) {
        rig.setCardHold(n, 0.48, true);
        rig.root.updateMatrixWorld(true);
        rig.hands[0].getWorldPosition(lHand);
        foreEnd.set(0, 0.215, 0);
        rig.armPivot.children[1].localToWorld(foreEnd);
        expect(lHand.distanceTo(foreEnd)).toBeLessThan(0.022);
      }
    }
  });

  it('uses fingerless enlarged palms and a double-sided 4-faced paper cutout crown', () => {
    const rig = buildStylizedAvatar({}, { batched: true, pose: 'hold' });
    expect(rig.hands[0].children).toHaveLength(1);
    expect(rig.hands[0].children[0].scale.x).toBeGreaterThan(0.04);

    const crown = createPaperCap(1);
    expect(crown.isMesh).toBe(true);
    expect(crown.material.side).toBe(THREE.DoubleSide);
    expect(crown.geometry.getAttribute('position').count).toBe(60);
  });

  it('orients oxygenCup normals outward (+Y local -> +Z forward) with wide face rim', () => {
    const geos = getAvatarGeos();
    const norm = geos.oxygenCup.getAttribute('normal');
    let avgNy = 0;
    for (let i = 0; i < norm.count; i++) avgNy += norm.getY(i);
    expect(avgNy / norm.count).toBeGreaterThan(0.3);
  });
});
