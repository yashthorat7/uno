import * as THREE from 'three';
import { SHARED_GEOS } from '../../core/scratch.js';
import { addGroupedPart, addLampBloom } from '../roomHelpers.js';
import { createArtPrintTexture } from '../roomTextures.js';

export function buildAlcoveAndSofa(lambertBatch, D) {
  const pm = new THREE.Matrix4().makeTranslation(0, 0, -D / 2 + 0.025);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_PLANE, 0x7c6050, 0, 0.74, 0, 2.24, 1.48, 1);
  const alcArchGeo = new THREE.CircleGeometry(1.12, 10, 0, Math.PI);
  const archTrimGeo = new THREE.TorusGeometry(1.12, 0.036, 5, 10, Math.PI);
  addGroupedPart(lambertBatch, pm, alcArchGeo, 0x7c6050, 0, 1.48, 0, 1, 1, 1);
  addGroupedPart(lambertBatch, pm, archTrimGeo, 0x3c2518, 0, 1.48, 0.025, 1, 1, 1);
  [-1.12, 1.12].forEach((px) => {
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_BOX,
      0x3c2518,
      px,
      0.74,
      0.025,
      0.072,
      1.48,
      0.058
    );
  });
  alcArchGeo.dispose();
  archTrimGeo.dispose();

  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0x4b301f,
    0,
    1.48,
    0.09,
    1.42,
    0.042,
    0.18
  );
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_CYL,
    0xb85e40,
    -0.44,
    1.56,
    0.09,
    0.052,
    0.11,
    0.052
  );
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_DODECA0,
    0x528d5d,
    -0.44,
    1.64,
    0.09,
    0.068,
    0.056,
    0.068
  );
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0xc96444,
    0.34,
    1.525,
    0.09,
    0.22,
    0.048,
    0.14,
    0,
    0.14,
    0
  );
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0x4a685d,
    0.36,
    1.565,
    0.09,
    0.18,
    0.036,
    0.12,
    0,
    -0.1,
    0
  );

  pm.makeTranslation(0, 0, -2.54);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_BOX, 0x6b5a52, 0, 0.24, 0, 2.16, 0.24, 0.84);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_BOX, 0x3c2518, 0, 0.115, 0, 2.14, 0.045, 0.8);
  [
    [-0.96, -0.33, 0.08, -0.08],
    [-0.96, 0.33, -0.08, -0.08],
    [0.96, -0.33, 0.08, 0.08],
    [0.96, 0.33, -0.08, 0.08]
  ].forEach(([lx, lz, rx, rz]) => {
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_CYL,
      0x3c2518,
      lx,
      0.06,
      lz,
      0.028,
      0.13,
      0.028,
      rx,
      0,
      rz
    );
  });

  const cushionTopGeo = new THREE.CylinderGeometry(0.46, 0.56, 0.16, 6);
  [-0.48, 0.48].forEach((cx) => {
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_BOX,
      0x7c695f,
      cx,
      0.41,
      0.03,
      0.92,
      0.15,
      0.76
    );
    addGroupedPart(
      lambertBatch,
      pm,
      cushionTopGeo,
      0x857166,
      cx,
      0.485,
      0.03,
      0.82,
      0.22,
      0.68,
      0,
      Math.PI / 6,
      0
    );
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_BOX,
      0x7c695f,
      cx,
      0.66,
      -0.26,
      0.9,
      0.46,
      0.22,
      -0.14,
      0,
      0
    );
  });
  cushionTopGeo.dispose();

  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_BOX, 0x6b5a52, 0, 0.6, -0.37, 2.18, 0.56, 0.16);
  [-1.06, 1.06].forEach((ax) => {
    addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_BOX, 0x6b5a52, ax, 0.44, 0, 0.22, 0.34, 0.84);
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_CYL,
      0x6b5a52,
      ax,
      0.61,
      0,
      0.115,
      0.84,
      0.115,
      Math.PI / 2,
      0,
      0
    );
  });

  [
    { x: -0.74, y: 0.61, z: -0.05, col: 0xc96444, rz: 0.22, ry: 0.28 },
    { x: 0.02, y: 0.6, z: -0.08, col: 0xd9a848, rz: -0.08, ry: 0.04 },
    { x: 0.72, y: 0.61, z: -0.06, col: 0x56776a, rz: -0.24, ry: -0.25 }
  ].forEach((p) => {
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_DODECA0,
      p.col,
      p.x,
      p.y,
      p.z,
      0.21,
      0.19,
      0.095,
      -0.18,
      p.ry,
      p.rz
    );
  });

  [
    [0xb85c3e, 1.04, 0.725, 0.05, 0.34, 0.05, 0.56, -0.1],
    [0xa85035, 1.19, 0.48, 0.05, 0.05, 0.46, 0.54, 0.05],
    [0xb85c3e, 0.91, 0.58, 0.05, 0.05, 0.26, 0.52, -0.08],
    [0xe3d3bc, 1.2, 0.23, 0.05, 0.045, 0.04, 0.54, 0.05]
  ].forEach(([col, x, y, z, sx, sy, sz, rz]) => {
    addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_BOX, col, x, y, z, sx, sy, sz, 0, 0, rz);
  });
}

export function buildArcLampAndWallArt(lambertBatch, basicBatch, scene, bloomTex, D) {
  const pm = new THREE.Matrix4().makeTranslation(1.76, 0, -2.55);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_CYL, 0x3c2518, 0, 0.03, 0, 0.2, 0.06, 0.2);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_CYL, 0xd9aa52, 0, 0.88, 0, 0.022, 1.72, 0.022);
  const aCurveGeo = new THREE.TorusGeometry(0.36, 0.018, 5, 8, Math.PI * 0.85);
  addGroupedPart(lambertBatch, pm, aCurveGeo, 0xd9aa52, -0.36, 1.72, 0.14, 1, 1, 1, 0, -0.35, 0);
  aCurveGeo.dispose();
  const aShadeGeo = new THREE.CylinderGeometry(0.11, 0.22, 0.23, 8);
  addGroupedPart(basicBatch, pm, aShadeGeo, 0xffd185, -0.62, 1.74, 0.24, 1, 1, 1);
  aShadeGeo.dispose();
  addLampBloom(scene, bloomTex, 1.76 - 0.62, 1.72, -2.55 + 0.24, 1.18, 0xffd188, 0.55);

  [
    [-1.82, 1.66, 0],
    [1.82, 1.66, 1]
  ].forEach(([px, py, v]) => {
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3c2518, px, py, -D / 2 + 0.03, 0.54, 0.7, 0.036);
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0xeae0cf, px, py, -D / 2 + 0.044, 0.48, 0.64, 0.012);
    const art = new THREE.Mesh(
      SHARED_GEOS.UNIT_PLANE,
      new THREE.MeshLambertMaterial({ map: createArtPrintTexture(v) })
    );
    art.scale.set(0.41, 0.56, 1);
    art.position.set(px, py, -D / 2 + 0.052);
    scene.add(art);
  });
}
