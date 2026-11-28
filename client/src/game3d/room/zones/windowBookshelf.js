import * as THREE from 'three';
import {
  SHARED_GEOS,
  tmpColorA,
  tmpE1,
  tmpM4,
  tmpQ1,
  tmpScale,
  tmpV1
} from '../../core/scratch.js';
import { addGroupedPart } from '../roomHelpers.js';

const STAR_COORDS = [
  [-0.54, 0.42],
  [-0.42, 0.32],
  [-0.15, 0.44],
  [-0.56, -0.05],
  [0.05, 0.14],
  [0.48, -0.1],
  [-0.2, -0.28],
  [0.18, -0.34],
  [-0.32, 0.12],
  [0.08, 0.42],
  [0.56, 0.12],
  [-0.06, -0.45]
];

const BOOK_COLS = [0xc24a40, 0xd8a13f, 0x4b7d5b, 0x456d99, 0x855c9e, 0xce7548];

const LEAF_COORDS = [
  [0.24, 1.51, 0.02, 0.068, 0.2],
  [0.16, 1.5, 0.06, 0.058, -0.4],
  [0.32, 1.49, 0.05, 0.06, 0.5],
  [0.39, 1.38, 0.12, 0.052, 0.8],
  [0.43, 1.24, 0.16, 0.05, 1.1],
  [0.45, 1.09, 0.15, 0.048, 0.9],
  [0.42, 0.94, 0.17, 0.044, 1.2],
  [0.22, 1.37, 0.18, 0.046, 0.7],
  [0.2, 1.21, 0.19, 0.042, 1.0]
];

export function buildWindowAndBookshelf(lambertBatch, basicBatch, scene, W) {
  const winGrp = new THREE.Group();
  winGrp.position.set(-W / 2 + 0.032, 1.56, -0.55);
  winGrp.rotation.y = Math.PI / 2;
  winGrp.updateMatrix();
  const winMat = winGrp.matrix;

  addGroupedPart(basicBatch, winMat, SHARED_GEOS.UNIT_PLANE, 0x0c142a, 0, 0, 0, 1.56, 1.28, 1);
  addGroupedPart(
    basicBatch,
    winMat,
    SHARED_GEOS.UNIT_CONE4,
    0x162442,
    -0.35,
    -0.34,
    0.008,
    0.56,
    0.62,
    0.02,
    0,
    Math.PI / 4,
    0
  );
  addGroupedPart(
    basicBatch,
    winMat,
    SHARED_GEOS.UNIT_CONE4,
    0x1d2e50,
    0.25,
    -0.38,
    0.009,
    0.68,
    0.52,
    0.02,
    0,
    Math.PI / 4,
    0
  );
  const moonGeo = new THREE.CircleGeometry(0.125, 9);
  addGroupedPart(basicBatch, winMat, moonGeo, 0xfff0b8, 0.36, 0.3, 0.01, 1, 1, 1);
  moonGeo.dispose();

  const starInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_PLANE,
    new THREE.MeshBasicMaterial({ color: 0xf7f1d4 }),
    STAR_COORDS.length
  );
  STAR_COORDS.forEach(([sx, sy], idx) => {
    tmpV1.set(sx, sy, 0.012);
    tmpE1.set(0, 0, Math.PI / 4);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(0.024, 0.024, 1);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    starInst.setMatrixAt(idx, tmpM4);
  });
  starInst.instanceMatrix.needsUpdate = true;
  winGrp.add(starInst);
  scene.add(winGrp);

  [
    [0, 0.66, 1.68, 0.068],
    [0, -0.66, 1.68, 0.068],
    [-0.8, 0, 0.068, 1.38],
    [0.8, 0, 0.068, 1.38],
    [0, 0, 1.58, 0.038],
    [0, 0, 0.038, 1.28]
  ].forEach(([fx, fy, fw, fh]) =>
    addGroupedPart(
      lambertBatch,
      winMat,
      SHARED_GEOS.UNIT_BOX,
      0x3c2518,
      fx,
      fy,
      0.022,
      fw,
      fh,
      0.065
    )
  );
  addGroupedPart(
    lambertBatch,
    winMat,
    SHARED_GEOS.UNIT_BOX,
    0x4b301f,
    0,
    -0.71,
    0.08,
    1.82,
    0.045,
    0.18
  );
  addGroupedPart(
    lambertBatch,
    winMat,
    SHARED_GEOS.UNIT_CYL,
    0xc26946,
    -0.45,
    -0.64,
    0.09,
    0.042,
    0.085,
    0.042
  );
  addGroupedPart(
    lambertBatch,
    winMat,
    SHARED_GEOS.UNIT_CYL,
    0x4f8d58,
    -0.45,
    -0.56,
    0.09,
    0.024,
    0.11,
    0.024
  );

  addGroupedPart(
    lambertBatch,
    winMat,
    SHARED_GEOS.UNIT_CYL,
    0xd9aa52,
    0,
    0.78,
    0.085,
    0.018,
    2.28,
    0.018,
    0,
    0,
    Math.PI / 2
  );
  [-1.15, 1.15].forEach((fx) => {
    addGroupedPart(
      lambertBatch,
      winMat,
      SHARED_GEOS.UNIT_DODECA0,
      0xd9aa52,
      fx,
      0.78,
      0.085,
      0.034,
      0.034,
      0.034
    );
  });
  [-0.94, 0.94].forEach((cx) => {
    [-0.1, 0, 0.1].forEach((pleat, idx) => {
      addGroupedPart(
        lambertBatch,
        winMat,
        SHARED_GEOS.UNIT_CYL,
        idx % 2 === 0 ? 0x947664 : 0x846756,
        cx + pleat,
        -0.08,
        0.075 + (idx === 1 ? 0.02 : 0),
        0.065,
        1.72,
        0.055
      );
    });
  });

  const shelf = new THREE.Group();
  shelf.position.set(-3.04, 0, -2.32);
  shelf.rotation.y = Math.PI / 2;
  shelf.updateMatrix();
  const sm = shelf.matrix;

  addGroupedPart(
    lambertBatch,
    sm,
    SHARED_GEOS.UNIT_BOX,
    0x3c2518,
    0,
    0.71,
    -0.17,
    0.96,
    1.24,
    0.03
  );
  addGroupedPart(
    lambertBatch,
    sm,
    SHARED_GEOS.UNIT_BOX,
    0x68432b,
    -0.46,
    0.71,
    0,
    0.045,
    1.24,
    0.36
  );
  addGroupedPart(
    lambertBatch,
    sm,
    SHARED_GEOS.UNIT_BOX,
    0x68432b,
    0.46,
    0.71,
    0,
    0.045,
    1.24,
    0.36
  );
  [
    [-0.4, -0.13],
    [0.4, -0.13],
    [-0.4, 0.13],
    [0.4, 0.13]
  ].forEach(([lx, lz]) => {
    addGroupedPart(
      lambertBatch,
      sm,
      SHARED_GEOS.UNIT_CYL,
      0x3c2518,
      lx,
      0.05,
      lz,
      0.022,
      0.1,
      0.022
    );
  });
  [0.11, 0.51, 0.91, 1.32].forEach((sy) =>
    addGroupedPart(lambertBatch, sm, SHARED_GEOS.UNIT_BOX, 0x68432b, 0, sy, 0, 0.94, 0.04, 0.35)
  );
  addGroupedPart(
    lambertBatch,
    sm,
    SHARED_GEOS.UNIT_CYL,
    0xb85e40,
    0.24,
    1.41,
    0.02,
    0.084,
    0.14,
    0.084
  );
  addGroupedPart(
    lambertBatch,
    sm,
    SHARED_GEOS.UNIT_BOX,
    0xd9aa52,
    0.25,
    0.56,
    0.02,
    0.12,
    0.08,
    0.12,
    0,
    0.35,
    0
  );

  const booksInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_BOX,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    21
  );
  let bIdx = 0;
  [0.13, 0.53, 0.93].forEach((sy, row) => {
    for (let i = 0; i < 7; i++) {
      const bh = 0.19 + ((i + row) % 3) * 0.04;
      const lean = i === 6 && row === 1;
      tmpV1.set(-0.34 + i * 0.085 + (lean ? 0.04 : 0), sy + bh / 2, 0.02);
      tmpE1.set(0, 0, lean ? 0.24 : 0);
      tmpQ1.setFromEuler(tmpE1);
      tmpScale.set(0.056, bh, 0.21);
      tmpM4.compose(tmpV1, tmpQ1, tmpScale);
      booksInst.setMatrixAt(bIdx, tmpM4);
      tmpColorA.setHex(BOOK_COLS[(i + row * 2) % BOOK_COLS.length]);
      booksInst.setColorAt(bIdx, tmpColorA);
      bIdx++;
    }
  });
  booksInst.instanceMatrix.needsUpdate = true;
  if (booksInst.instanceColor) booksInst.instanceColor.needsUpdate = true;
  shelf.add(booksInst);

  const leafInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_CONE4,
    new THREE.MeshLambertMaterial({ color: 0x458b52 }),
    LEAF_COORDS.length
  );
  LEAF_COORDS.forEach(([lx, ly, lz, lr, rot], idx) => {
    tmpV1.set(lx, ly, lz);
    tmpE1.set(rot, idx * 0.6, rot * 0.4);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(lr * 1.15, lr * 1.5, lr * 0.55);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    leafInst.setMatrixAt(idx, tmpM4);
  });
  leafInst.instanceMatrix.needsUpdate = true;
  shelf.add(leafInst);
  scene.add(shelf);
}
