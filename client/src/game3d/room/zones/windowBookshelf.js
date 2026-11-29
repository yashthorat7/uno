import * as THREE from 'three';
import {
  ID_QUAT,
  SHARED_GEOS,
  tmpColorA,
  tmpE1,
  tmpM4,
  tmpQ1,
  tmpScale,
  tmpV1
} from '../../core/scratch.js';
import { addGroupedPart, addLampBloom } from '../roomHelpers.js';

const STAR_COORDS = [
  [-0.72, 0.46],
  [-0.48, 0.34],
  [-0.18, 0.48],
  [0.12, 0.38],
  [-0.66, 0.02],
  [-0.12, 0.18],
  [0.24, 0.1],
  [0.74, 0.05],
  [-0.26, -0.2],
  [0.15, -0.22],
  [0.68, -0.18],
  [-0.44, -0.26]
];

const BOOK_COLS = [0xc84e42, 0xdfa642, 0x4b805e, 0x4670a0, 0x8b60a6, 0xd47a4c];

export function buildWindowAndBookshelf(lambertBatch, basicBatch, scene, bloomTex, W) {
  const winGrp = new THREE.Group();
  winGrp.position.set(-W / 2 + 0.04, 1.7, -0.15);
  winGrp.rotation.y = Math.PI / 2;
  winGrp.updateMatrix();
  const fm = winGrp.matrix;

  addGroupedPart(basicBatch, fm, SHARED_GEOS.UNIT_PLANE, 0x0d1730, 0, 0, 0.015, 2.02, 1.44, 1);
  addGroupedPart(
    basicBatch,
    fm,
    SHARED_GEOS.UNIT_CONE4,
    0x16274a,
    -0.46,
    -0.38,
    0.028,
    0.72,
    0.7,
    0.016,
    0,
    Math.PI / 4,
    0
  );
  addGroupedPart(
    basicBatch,
    fm,
    SHARED_GEOS.UNIT_CONE4,
    0x1e355e,
    0.34,
    -0.42,
    0.036,
    0.86,
    0.58,
    0.016,
    0,
    Math.PI / 4,
    0
  );
  const moonGeo = new THREE.CircleGeometry(0.14, 12);
  addGroupedPart(basicBatch, fm, moonGeo, 0xfff1bd, 0.52, 0.34, 0.042);
  moonGeo.dispose();

  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, 0.765, 0.1, 2.24, 0.09, 0.2);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, -0.765, 0.14, 2.34, 0.09, 0.28);
  [-1.06, 1.06].forEach((jx) => {
    addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, jx, 0, 0.1, 0.09, 1.436, 0.2);
  });
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, 0.06, 0.085, 2.02, 0.042, 0.05);
  [-0.35, 0.35].forEach((mx) => {
    addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, mx, 0, 0.068, 0.042, 1.43, 0.05);
  });

  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xc36544, -0.68, -0.655, 0.19, 0.06, 0.13, 0.06);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_DODECA0, 0x4f915b, -0.68, -0.54, 0.19, 0.09, 0.08, 0.09);
  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xf2e4cc, 0.58, -0.665, 0.19, 0.036, 0.11, 0.036);
  addGroupedPart(basicBatch, fm, SHARED_GEOS.UNIT_CONE4, 0xffc663, 0.58, -0.58, 0.19, 0.022, 0.055, 0.022);
  addLampBloom(scene, bloomTex, -W / 2 + 0.25, 1.13, -0.73, 0.45, 0xffbe55, 0.65);

  addGroupedPart(lambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xdca94f, 0, 0.93, 0.2, 0.02, 2.95, 0.02, 0, 0, Math.PI / 2);
  [-1.24, 1.24].forEach((cx) => {
    [-0.125, 0, 0.125].forEach((pl, i) => {
      addGroupedPart(
        lambertBatch,
        fm,
        SHARED_GEOS.UNIT_CYL,
        i % 2 ? 0x8f6b57 : 0xa37c66,
        cx + pl,
        -0.09,
        0.2,
        0.062,
        2.02,
        0.058
      );
    });
  });

  const starInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_PLANE,
    new THREE.MeshBasicMaterial({ color: 0xfef5d8 }),
    STAR_COORDS.length
  );
  STAR_COORDS.forEach(([sx, sy], i) => {
    tmpV1.set(sx, sy, 0.044);
    tmpE1.set(0, 0, Math.PI / 4);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(0.028, 0.028, 1);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    starInst.setMatrixAt(i, tmpM4);
  });
  starInst.instanceMatrix.needsUpdate = true;
  winGrp.add(starInst);
  scene.add(winGrp);

  const shelfGrp = new THREE.Group();
  shelfGrp.position.set(-3.42, 0, -2.62);
  shelfGrp.rotation.y = Math.PI / 2;
  shelfGrp.updateMatrix();
  const sm = shelfGrp.matrix;

  addGroupedPart(lambertBatch, sm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, 0.84, -0.21, 1.1, 1.66, 0.035);
  [-0.525, 0.525].forEach((sx) => {
    addGroupedPart(lambertBatch, sm, SHARED_GEOS.UNIT_BOX, 0x6b442b, sx, 0.84, 0, 0.05, 1.66, 0.38);
  });
  [0.08, 0.49, 0.9, 1.31, 1.645].forEach((sy) => {
    addGroupedPart(lambertBatch, sm, SHARED_GEOS.UNIT_BOX, 0x6b442b, 0, sy, 0, 0.996, 0.042, 0.37);
  });

  const booksInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_BOX,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    24
  );
  let bi = 0;
  [0.105, 0.515, 0.925, 1.335].forEach((sy, r) => {
    for (let i = 0; i < 6; i++) {
      const bh = 0.21 + ((i + r) % 3) * 0.04;
      tmpV1.set(-0.36 + i * 0.11, sy + bh / 2, 0.02);
      tmpScale.set(0.068, bh, 0.24);
      tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
      booksInst.setMatrixAt(bi, tmpM4);
      tmpColorA.setHex(BOOK_COLS[(i + r * 2) % BOOK_COLS.length]);
      booksInst.setColorAt(bi++, tmpColorA);
    }
  });
  booksInst.instanceMatrix.needsUpdate = true;
  if (booksInst.instanceColor) booksInst.instanceColor.needsUpdate = true;
  shelfGrp.add(booksInst);
  scene.add(shelfGrp);
}
