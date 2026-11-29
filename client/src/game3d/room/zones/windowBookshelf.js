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

export function buildWindowAndBookshelf({
  structLambertBatch,
  structBasicBatch,
  decorLambertBatch,
  decorBasicBatch,
  decorGroup,
  highGroup,
  structParent,
  bloomTex,
  moonHazeTex,
  sparkTex,
  W
}) {
  const winGrp = new THREE.Group();
  winGrp.position.set(-W / 2 + 0.04, 1.7, -0.15);
  winGrp.rotation.y = Math.PI / 2;
  winGrp.updateMatrix();
  const fm = winGrp.matrix;

  addGroupedPart(structBasicBatch, fm, SHARED_GEOS.UNIT_PLANE, 0x0d1730, 0, 0, 0.015, 2.02, 1.44, 1);
  addGroupedPart(
    structBasicBatch,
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
    structBasicBatch,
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
  addGroupedPart(structBasicBatch, fm, moonGeo, 0xfff1bd, 0.52, 0.34, 0.042);
  moonGeo.dispose();

  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, 0.765, 0.1, 2.24, 0.09, 0.2);
  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, -0.765, 0.14, 2.34, 0.09, 0.28);
  [-1.06, 1.06].forEach((jx) => {
    addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, jx, 0, 0.1, 0.09, 1.436, 0.2);
  });
  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, 0.06, 0.085, 2.02, 0.042, 0.05);
  [-0.35, 0.35].forEach((mx) => {
    addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, mx, 0, 0.068, 0.042, 1.43, 0.05);
  });

  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xc36544, -0.68, -0.655, 0.19, 0.06, 0.13, 0.06);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_DODECA0, 0x4f915b, -0.68, -0.54, 0.19, 0.09, 0.08, 0.09);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xf2e4cc, 0.58, -0.665, 0.19, 0.036, 0.11, 0.036);
  addGroupedPart(decorBasicBatch, fm, SHARED_GEOS.UNIT_CONE4, 0xffc663, 0.58, -0.58, 0.19, 0.022, 0.055, 0.022);
  addLampBloom(decorGroup, bloomTex, -W / 2 + 0.25, 1.13, -0.73, 0.45, 0xffbe55, 0.65);
  const candleHdr = new THREE.Mesh(
    SHARED_GEOS.UNIT_CONE4,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc864).multiplyScalar(2.6) })
  );
  candleHdr.position.set(-W / 2 + 0.23, 1.12, -0.73);
  candleHdr.scale.set(0.028, 0.068, 0.028);
  highGroup.add(candleHdr);

  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xdca94f, 0, 0.93, 0.2, 0.02, 2.95, 0.02, 0, 0, Math.PI / 2);
  [-1.24, 1.24].forEach((cx) => {
    [-0.125, 0, 0.125].forEach((pl, i) => {
      addGroupedPart(
        decorLambertBatch,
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
  structParent.add(winGrp);

  const moonHdr = new THREE.Mesh(
    new THREE.CircleGeometry(0.15, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1bd).multiplyScalar(2.5) })
  );
  moonHdr.position.set(-W / 2 + 0.088, 2.04, -0.67);
  moonHdr.rotation.y = Math.PI / 2;
  highGroup.add(moonHdr);

  const hazeMat = new THREE.MeshBasicMaterial({
    map: moonHazeTex,
    color: 0x8fc0ff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const hazeConfigs = [
    [-2.58, 1.12, -0.15, 3.15, 1.75, 0, -0.58],
    [-2.48, 1.08, -0.45, 3.05, 1.55, 0.18, -0.56],
    [-2.48, 1.08, 0.15, 3.05, 1.55, -0.18, -0.56],
    [-2.35, 1.24, -0.15, 3.25, 1.45, 0.42, -0.52],
    [-2.35, 0.96, -0.15, 3.25, 1.45, -0.42, -0.62]
  ];
  for (const [hx, hy, hz, hw, hh, ry, rz] of hazeConfigs) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(hw, hh), hazeMat);
    beam.position.set(hx, hy, hz);
    beam.rotation.set(0, ry, rz);
    beam.renderOrder = 5;
    highGroup.add(beam);
  }

  const floorMoonPool = new THREE.Mesh(
    SHARED_GEOS.UNIT_PLANE,
    new THREE.MeshBasicMaterial({
      map: sparkTex,
      color: 0x7cb4ff,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  floorMoonPool.rotation.x = -Math.PI / 2;
  floorMoonPool.position.set(-2.1, 0.012, -0.15);
  floorMoonPool.scale.set(2.55, 2.1, 1);
  highGroup.add(floorMoonPool);

  const moteCount = 90;
  const moteBase = new Float32Array(moteCount * 3);
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const t = (i + 0.5) / moteCount;
    moteBase[i * 3] = -3.65 + t * 2.45;
    moteBase[i * 3 + 1] = 2.02 - t * 1.65 + (((i * 7) % 5) - 2) * 0.18;
    moteBase[i * 3 + 2] = -0.95 + ((i * 17) % 15) * 0.125;
    motePos[i * 3] = moteBase[i * 3];
    motePos[i * 3 + 1] = moteBase[i * 3 + 1];
    motePos[i * 3 + 2] = moteBase[i * 3 + 2];
  }
  const moteGeo = new THREE.BufferGeometry();
  const moteAttr = new THREE.BufferAttribute(motePos, 3);
  moteGeo.setAttribute('position', moteAttr);
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      map: sparkTex,
      color: new THREE.Color(0xc8e3ff).multiplyScalar(1.95),
      size: 0.052,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  highGroup.add(motes);

  function updateMoonHaze(sec) {
    const arr = moteAttr.array;
    for (let i = 0; i < moteCount; i++) {
      const idx = i * 3;
      arr[idx] = moteBase[idx] + Math.sin(sec * 0.45 + i * 1.3) * 0.08;
      arr[idx + 1] = moteBase[idx + 1] + Math.cos(sec * 0.6 + i * 0.9) * 0.07;
      arr[idx + 2] = moteBase[idx + 2] + Math.sin(sec * 0.35 + i * 2.1) * 0.08;
    }
    moteAttr.needsUpdate = true;
  }

  const shelfGrp = new THREE.Group();
  shelfGrp.position.set(-3.42, 0, -2.62);
  shelfGrp.rotation.y = Math.PI / 2;
  shelfGrp.updateMatrix();
  const sm = shelfGrp.matrix;

  addGroupedPart(decorLambertBatch, sm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, 0.84, -0.21, 1.1, 1.66, 0.035);
  [-0.525, 0.525].forEach((sx) => {
    addGroupedPart(decorLambertBatch, sm, SHARED_GEOS.UNIT_BOX, 0x6b442b, sx, 0.84, 0, 0.05, 1.66, 0.38);
  });
  [0.08, 0.49, 0.9, 1.31, 1.645].forEach((sy) => {
    addGroupedPart(decorLambertBatch, sm, SHARED_GEOS.UNIT_BOX, 0x6b442b, 0, sy, 0, 0.996, 0.042, 0.37);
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
  decorGroup.add(shelfGrp);
  return updateMoonHaze;
}
