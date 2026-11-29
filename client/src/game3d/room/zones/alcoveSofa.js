import * as THREE from 'three';
import { ID_QUAT, SHARED_GEOS, tmpM4, tmpScale, tmpV1 } from '../../core/scratch.js';
import { addGroupedPart, addLampBloom, makeRoomFrame } from '../roomHelpers.js';

export function buildFeatureWallSofa({
  structLambertBatch,
  decorLambertBatch,
  decorBasicBatch,
  decorGroup,
  highGroup,
  bloomTex,
  artTextures,
  D
}) {
  let fm = makeRoomFrame(0, 0, -D / 2 + 0.055, 0);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x4a3123, 0, 1.92, 0, 2.68, 1.96, 0.036);
  for (let i = -8; i <= 8; i++) {
    addGroupedPart(
      decorLambertBatch,
      fm,
      SHARED_GEOS.UNIT_BOX,
      i % 2 ? 0x623e27 : 0x6f472e,
      i * 0.155,
      1.92,
      0.04,
      0.072,
      1.9,
      0.04
    );
  }
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, 0, 1.96, 0.17, 1.76, 0.054, 0.21);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xc36544, -0.58, 2.048, 0.17, 0.058, 0.12, 0.058);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_DODECA0, 0x4d8c59, -0.58, 2.14, 0.17, 0.085, 0.075, 0.085);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x2e6478, 0.42, 2.018, 0.17, 0.24, 0.058, 0.16, 0, 0.15, 0);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0xd8a346, 0.44, 2.07, 0.17, 0.19, 0.044, 0.13, 0, -0.1, 0);

  [
    [-2.28, 1.84, 0],
    [2.28, 1.84, 1]
  ].forEach(([px, py, v]) => {
    decorLambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3b2417, px, py, -D / 2 + 0.045, 0.62, 0.8, 0.046);
    decorLambertBatch.add(SHARED_GEOS.UNIT_BOX, 0xefe5d5, px, py, -D / 2 + 0.075, 0.54, 0.72, 0.012);
    const art = new THREE.Mesh(
      SHARED_GEOS.UNIT_PLANE,
      new THREE.MeshLambertMaterial({ map: artTextures[v] })
    );
    art.scale.set(0.46, 0.64, 1);
    art.position.set(px, py, -D / 2 + 0.086);
    decorGroup.add(art);
  });

  fm = makeRoomFrame(0, 0, -3.14, 0);
  [-1.04, 1.04].forEach((lx) => {
    [-0.34, 0.34].forEach((lz) => {
      addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x352014, lx, 0.05, lz, 0.032, 0.1, 0.032);
    });
  });
  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x382216, 0, 0.125, 0, 2.2, 0.05, 0.84);
  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x5c4f49, 0, 0.246, 0.01, 2.2, 0.186, 0.86);
  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x5c4f49, 0, 0.621, -0.38, 2.2, 0.558, 0.14);
  [-0.73, 0, 0.73].forEach((cx) => {
    addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x76645a, cx, 0.422, 0.055, 0.7, 0.158, 0.76);
    addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x76645a, cx, 0.715, -0.225, 0.69, 0.44, 0.18, -0.14, 0, 0);
  });
  [-1.235, 1.235].forEach((ax) => {
    addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x5c4f49, ax, 0.33, 0, 0.24, 0.46, 0.9);
    addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x675850, ax, 0.562, 0, 0.122, 0.86, 0.122, Math.PI / 2, 0, 0);
  });
  [
    [-0.86, 0.62, -0.01, 0xd16845, 0.3, 0.22],
    [0.06, 0.6, -0.05, 0xe3af4b, 0.06, -0.08],
    [0.84, 0.62, -0.02, 0x527d6e, -0.28, -0.24]
  ].forEach(([x, y, z, col, ry, rz]) => {
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_DODECA0, col, x, y, z, 0.2, 0.18, 0.09, -0.18, ry, rz);
  });
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0xc3603f, 1.235, 0.7, 0.05, 0.27, 0.026, 0.52);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0xb05436, 1.376, 0.455, 0.05, 0.03, 0.47, 0.5);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0xb8583a, 1.094, 0.61, 0.05, 0.026, 0.16, 0.48);

  const shadeGeo = new THREE.CylinderGeometry(0.11, 0.18, 0.22, 10);
  const highShadeGeo = new THREE.CylinderGeometry(0.112, 0.182, 0.222, 10);
  const highShadeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xffd796).multiplyScalar(2.4)
  });
  [-1.82, 1.82].forEach((tx) => {
    fm = makeRoomFrame(tx, 0, -3.22, 0);
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x3b2417, 0, 0.025, 0, 0.2, 0.05, 0.2);
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x4b2f1e, 0, 0.285, 0, 0.055, 0.47, 0.055);
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x6c452c, 0, 0.545, 0, 0.28, 0.048, 0.28);
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xc97b55, 0, 0.67, 0, 0.078, 0.2, 0.078);
    addGroupedPart(decorBasicBatch, fm, shadeGeo, 0xffd796, 0, 0.87, 0);
    addLampBloom(decorGroup, bloomTex, tx, 0.88, -3.22, 0.95, 0xffcf82, 0.5);
    const highShade = new THREE.Mesh(highShadeGeo, highShadeMat);
    highShade.position.set(tx, 0.87, -3.22);
    highGroup.add(highShade);
    addLampBloom(highGroup, bloomTex, tx, 0.88, -3.22, 1.45, 0xffcf82, 0.52);
  });
  shadeGeo.dispose();

  const fairyPts = [];
  const fairyData = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    const x = -3.4 + t * 6.8;
    const y = 2.68 - Math.sin(((t * 2) % 1) * Math.PI) * 0.28;
    fairyPts.push(new THREE.Vector3(x, y, -D / 2 + 0.14));
    if (i > 0 && i < 32 && i % 2 === 0) {
      fairyData.push({ x, y: y - 0.028, z: -D / 2 + 0.16, p: i * 0.72 });
    }
  }
  decorGroup.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(fairyPts),
      new THREE.LineBasicMaterial({ color: 0x3b2c23 })
    )
  );
  const fairyInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_DODECA0,
    new THREE.MeshBasicMaterial({ color: 0xffdf8e }),
    fairyData.length
  );
  const highFairyInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_DODECA0,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffdf8e).multiplyScalar(2.7) }),
    fairyData.length
  );
  fairyData.forEach((b, idx) => {
    tmpV1.set(b.x, b.y, b.z);
    tmpScale.setScalar(0.028);
    tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
    fairyInst.setMatrixAt(idx, tmpM4);
    tmpScale.setScalar(0.036);
    tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
    highFairyInst.setMatrixAt(idx, tmpM4);
  });
  fairyInst.instanceMatrix.needsUpdate = true;
  highFairyInst.instanceMatrix.needsUpdate = true;
  decorGroup.add(fairyInst);
  highGroup.add(highFairyInst);

  return function updateFairyLights(sec, isHigh = false) {
    for (let i = 0; i < fairyData.length; i++) {
      const b = fairyData[i];
      tmpV1.set(b.x, b.y, b.z);
      const pulse = 0.84 + Math.sin(sec * 2.4 + b.p) * 0.22;
      tmpScale.setScalar(0.028 * pulse);
      tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
      fairyInst.setMatrixAt(i, tmpM4);
      if (isHigh) {
        tmpScale.setScalar(0.036 * pulse);
        tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
        highFairyInst.setMatrixAt(i, tmpM4);
      }
    }
    fairyInst.instanceMatrix.needsUpdate = true;
    if (isHigh) highFairyInst.instanceMatrix.needsUpdate = true;
  };
}
