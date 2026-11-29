import * as THREE from 'three';
import { SHARED_GEOS } from '../../core/scratch.js';
import { addGroupedPart, addLampBloom } from '../roomHelpers.js';

export function buildFireplaceWall(lambertBatch, basicBatch, scene, bloomTex, W) {
  const fpG = new THREE.Group();
  fpG.position.set(W / 2 - 0.04, 0, -0.15);
  fpG.rotation.y = -Math.PI / 2;
  fpG.updateMatrix();
  const fm = fpG.matrix;

  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x544a45, 0, 0.07, 0.42, 1.92, 0.14, 0.72);
  [-0.64, 0.64].forEach((px) => {
    addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x8d5240, px, 0.551, 0.29, 0.46, 0.818, 0.46);
    [
      [px - 0.1, 0.28],
      [px + 0.1, 0.48],
      [px - 0.08, 0.68],
      [px + 0.09, 0.85]
    ].forEach(([bx, by]) => {
      addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0xa2624d, bx, by, 0.535, 0.18, 0.085, 0.024);
    });
  });

  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x9b5d49, 0, 1.106, 0.305, 1.78, 0.288, 0.49);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0xb06d56, 0, 1.106, 0.564, 0.22, 0.22, 0.022);
  addGroupedPart(basicBatch, fm, SHARED_GEOS.UNIT_BOX, 0x1a110e, 0, 0.551, 0.14, 0.8, 0.818, 0.16);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x452818, -0.06, 0.22, 0.34, 0.055, 0.46, 0.055, 0.2, 0.4, Math.PI / 2);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x3b2114, 0.06, 0.26, 0.31, 0.05, 0.44, 0.05, -0.15, -0.5, Math.PI / 2);
  addGroupedPart(basicBatch, fm, SHARED_GEOS.UNIT_DODECA0, 0xff5a22, 0, 0.19, 0.33, 0.25, 0.055, 0.15);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3f2618, 0, 1.302, 0.36, 1.98, 0.1, 0.6);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x694e43, 0, 2.298, 0.25, 1.54, 1.888, 0.38);

  const mirrorRimGeo = new THREE.TorusGeometry(0.47, 0.036, 6, 18);
  addGroupedPart(lambertBatch, fm, mirrorRimGeo, 0xdca94f, 0, 2.08, 0.478);
  mirrorRimGeo.dispose();

  const mirrorGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.455, 18),
    new THREE.MeshBasicMaterial({ color: 0x7e96a8 })
  );
  mirrorGlass.position.set(0, 2.08, 0.47);
  fpG.add(mirrorGlass);

  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x527d6e, -0.68, 1.454, 0.48, 0.075, 0.2, 0.075);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_DODECA0, 0x589b63, -0.68, 1.6, 0.48, 0.11, 0.1, 0.11);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0xe8d9c0, 0.68, 1.474, 0.48, 0.16, 0.24, 0.06, 0, -0.25, 0);

  const flames = [
    [0, 0.33, 0.13, 0.34, 0xff7b24, 0],
    [-0.12, 0.35, 0.09, 0.24, 0xffb336, 1.9],
    [0.11, 0.34, 0.085, 0.26, 0xffe066, 3.7]
  ].map(([x, z, sx, sy, col, ph]) => {
    const m = new THREE.Mesh(SHARED_GEOS.UNIT_CONE6, new THREE.MeshBasicMaterial({ color: col }));
    m.position.set(x, 0.36, z);
    m.scale.set(sx, sy, sx);
    fpG.add(m);
    return { m, sy, ph };
  });
  scene.add(fpG);

  const fireBloom = addLampBloom(scene, bloomTex, W / 2 - 0.38, 0.46, -0.15, 1.45, 0xff8b36, 0.62);

  return function updateFireplace(sec, fireLight) {
    const fl = 0.88 + Math.sin(sec * 7.3) * 0.08 + Math.sin(sec * 13.1) * 0.05;
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const s = 0.86 + Math.sin(sec * 8.5 + f.ph) * 0.18;
      f.m.scale.y = f.sy * s;
      f.m.position.y = 0.36 + (s - 1) * 0.08;
    }
    fireBloom.material.opacity = 0.54 * fl;
    if (fireLight) fireLight.intensity = 6.2 * fl;
  };
}
