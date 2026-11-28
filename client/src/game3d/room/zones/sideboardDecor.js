import * as THREE from 'three';
import { ID_QUAT, SHARED_GEOS, tmpE1, tmpQ1, tmpScale, tmpV1 } from '../../core/scratch.js';
import { addGroupedPart, addLampBloom } from '../roomHelpers.js';
import { createMirrorGlassTexture } from '../roomTextures.js';

export function buildSideboardMirrorAndCornerPlant(lambertBatch, basicBatch, scene, bloomTex, W) {
  tmpV1.set(2.98, 0, -0.35);
  tmpE1.set(0, -Math.PI / 2, 0);
  tmpQ1.setFromEuler(tmpE1);
  tmpScale.set(1, 1, 1);
  const cm = new THREE.Matrix4().compose(tmpV1, tmpQ1, tmpScale);

  addGroupedPart(lambertBatch, cm, SHARED_GEOS.UNIT_BOX, 0x68432b, 0, 0.44, 0, 1.54, 0.44, 0.46);
  addGroupedPart(lambertBatch, cm, SHARED_GEOS.UNIT_BOX, 0x774e33, 0, 0.668, 0, 1.58, 0.028, 0.49);
  [
    [-0.64, -0.17, 0.08, -0.08],
    [-0.64, 0.17, -0.08, -0.08],
    [0.64, -0.17, 0.08, 0.08],
    [0.64, 0.17, -0.08, 0.08]
  ].forEach(([lx, lz, rx, rz]) => {
    addGroupedPart(
      lambertBatch,
      cm,
      SHARED_GEOS.UNIT_CYL,
      0x3c2518,
      lx,
      0.11,
      lz,
      0.022,
      0.23,
      0.022,
      rx,
      0,
      rz
    );
  });
  [-0.48, 0, 0.48].forEach((dx) => {
    addGroupedPart(
      lambertBatch,
      cm,
      SHARED_GEOS.UNIT_BOX,
      0x3c2518,
      dx,
      0.44,
      0.225,
      0.44,
      0.36,
      0.03
    );
    addGroupedPart(
      lambertBatch,
      cm,
      SHARED_GEOS.UNIT_DODECA0,
      0xd9aa52,
      dx,
      0.48,
      0.252,
      0.018,
      0.018,
      0.018
    );
  });

  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_CYL,
    0x3c2518,
    -0.46,
    0.695,
    -0.02,
    0.078,
    0.035,
    0.078
  );
  addGroupedPart(
    basicBatch,
    cm,
    SHARED_GEOS.UNIT_CONE4,
    0xffa654,
    -0.46,
    0.83,
    -0.02,
    0.082,
    0.22,
    0.082,
    0,
    0.3,
    0
  );
  addGroupedPart(
    basicBatch,
    cm,
    SHARED_GEOS.UNIT_CONE4,
    0xff8d42,
    -0.5,
    0.78,
    0.02,
    0.054,
    0.14,
    0.054,
    0.25,
    0.8,
    0.28
  );
  addGroupedPart(
    basicBatch,
    cm,
    SHARED_GEOS.UNIT_CONE4,
    0xffbd75,
    -0.42,
    0.77,
    -0.04,
    0.048,
    0.13,
    0.048,
    -0.2,
    -0.5,
    -0.24
  );
  addLampBloom(scene, bloomTex, 2.98 + 0.02, 0.82, -0.35 - 0.46, 0.75, 0xff9f45, 0.68);

  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_CYL,
    0xc26946,
    0.04,
    0.73,
    0.04,
    0.064,
    0.1,
    0.064
  );
  [
    [0, 0, 0.19, 0, 0, 0x4f8c5b],
    [-0.024, 0.01, 0.16, 0.18, 0.22, 0x62a36c],
    [0.024, -0.01, 0.17, -0.15, -0.24, 0x437a4e],
    [0.01, 0.024, 0.15, -0.22, 0.12, 0x62a36c],
    [-0.015, -0.022, 0.14, 0.24, -0.14, 0x4f8c5b]
  ].forEach(([ox, oz, lh, rx, rz, col]) => {
    addGroupedPart(
      lambertBatch,
      cm,
      SHARED_GEOS.UNIT_CONE4,
      col,
      0.04 + ox,
      0.78 + lh * 0.42,
      0.04 + oz,
      0.024,
      lh,
      0.008,
      rx,
      0.4,
      rz
    );
  });

  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_BOX,
    0x3c2518,
    0.46,
    0.755,
    0,
    0.34,
    0.17,
    0.2,
    0,
    -0.18,
    0
  );
  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_BOX,
    0x262220,
    0.46,
    0.755,
    0.1,
    0.27,
    0.11,
    0.016,
    0,
    -0.18,
    0
  );
  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_CYL,
    0xd9aa52,
    0.56,
    0.72,
    0.112,
    0.016,
    0.014,
    0.016,
    Math.PI / 2,
    0,
    -0.18
  );
  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_CYL,
    0x1b191a,
    0.46,
    0.848,
    0,
    0.088,
    0.012,
    0.088,
    0,
    -0.18,
    0
  );

  tmpV1.set(W / 2 - 0.035, 1.72, -0.35);
  const mm = new THREE.Matrix4().compose(tmpV1, tmpQ1, tmpScale);
  const mRingGeo = new THREE.TorusGeometry(0.45, 0.034, 6, 12);
  addGroupedPart(lambertBatch, mm, mRingGeo, 0xd9aa52, 0, 0, 0, 1, 1, 1);
  mRingGeo.dispose();

  const mirrorGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.435, 12),
    new THREE.MeshBasicMaterial({ map: createMirrorGlassTexture() })
  );
  mirrorGlass.position.set(W / 2 - 0.04, 1.72, -0.35);
  mirrorGlass.rotation.y = -Math.PI / 2;
  scene.add(mirrorGlass);

  tmpV1.set(2.74, 0, -2.58);
  tmpQ1.copy(ID_QUAT);
  const pm = new THREE.Matrix4().compose(tmpV1, tmpQ1, tmpScale);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_CYL, 0xb86240, 0, 0.16, 0, 0.2, 0.32, 0.2);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_CYL, 0x9b4f31, 0, 0.31, 0, 0.215, 0.045, 0.215);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_CYL, 0x4f3222, 0, 0.56, 0, 0.025, 0.56, 0.025);
  [
    [0, 0.94, 0, 0.16, 0.26, 0.04, 0.25, 0.2, 0, 0x4c8a56],
    [-0.16, 0.82, 0.09, 0.14, 0.22, 0.04, 0.4, 0.8, 0.4, 0x5ba164],
    [0.16, 0.84, -0.06, 0.14, 0.22, 0.04, -0.3, -0.7, -0.45, 0x3f7848],
    [-0.08, 0.7, -0.14, 0.13, 0.2, 0.04, -0.5, 2.2, 0.2, 0x4c8a56],
    [0.1, 0.72, 0.15, 0.13, 0.2, 0.04, 0.55, -0.4, -0.3, 0x5ba164]
  ].forEach(([lx, ly, lz, sx, sy, sz, rx, ry, rz, col]) => {
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_CONE4,
      col,
      lx,
      ly,
      lz,
      sx,
      sy,
      sz,
      rx,
      ry,
      rz
    );
  });
}
