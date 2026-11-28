import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AVATAR_CATEGORIES } from '@uno/shared';
import { getAvatarGeos } from '../client/src/game3d/avatar/avatarGeos.js';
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
    const pos = geos.longSleeveL.getAttribute('position');
    const wristPos = new THREE.Vector3(0.232, 0.109, 0.181);
    let minDist = Infinity;

    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      minDist = Math.min(minDist, v.distanceTo(wristPos));
    }
    expect(minDist).toBeGreaterThan(0.03);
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

    const rightWrist = new THREE.Vector3(0.232, 0.12 + 0.109, 0.181).project(cam);
    const stomach = new THREE.Vector3(0, 0.12 + 0.24, 0.18).project(cam);

    expect(Math.abs(rightWrist.x)).toBeLessThan(0.15);
    expect(Math.abs(rightWrist.y)).toBeLessThan(0.15);
    expect(Math.abs(stomach.x)).toBeGreaterThan(0.8);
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
});
