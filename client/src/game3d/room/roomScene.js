import * as THREE from 'three';
import { createColorBatcher } from '../core/batchUtils.js';
import { ID_QUAT, SHARED_GEOS, tmpE1, tmpM4, tmpQ1, tmpScale, tmpV1 } from '../core/scratch.js';
import { addLampBloom } from './roomHelpers.js';
import {
  createCreativeRugTexture,
  createOakFloorTexture,
  createWarmGlowTexture
} from './roomTextures.js';
import { buildAlcoveAndSofa, buildArcLampAndWallArt } from './zones/alcoveSofa.js';
import { buildSideboardMirrorAndCornerPlant } from './zones/sideboardDecor.js';
import { buildWindowAndBookshelf } from './zones/windowBookshelf.js';

function buildWallShellAndCeiling(lambertBatch, basicBatch, scene, bloomTex, W, D, H) {
  const wallPlaneBack = new THREE.PlaneGeometry(W, H);
  const wallPlaneSide = new THREE.PlaneGeometry(D, H);
  [
    { x: 0, z: -D / 2, ry: 0, g: wallPlaneBack, w: W, c: 0x624a3f },
    { x: 0, z: D / 2, ry: Math.PI, g: wallPlaneBack, w: W, c: 0x6b5347 },
    { x: -W / 2, z: 0, ry: Math.PI / 2, g: wallPlaneSide, w: D, c: 0x6b5347 },
    { x: W / 2, z: 0, ry: -Math.PI / 2, g: wallPlaneSide, w: D, c: 0x6b5347 }
  ].forEach((s) => {
    lambertBatch.add(s.g, s.c, s.x, H / 2, s.z, 1, 1, 1, 0, s.ry, 0);
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3c2518, s.x, 0.065, s.z, s.w, 0.13, 0.055, 0, s.ry, 0);
    lambertBatch.add(
      SHARED_GEOS.UNIT_BOX,
      0x4b3123,
      s.x,
      H - 0.04,
      s.z,
      s.w,
      0.08,
      0.05,
      0,
      s.ry,
      0
    );
  });
  wallPlaneBack.dispose();
  wallPlaneSide.dispose();

  [
    [-W / 2 + 0.03, -D / 2 + 0.03],
    [W / 2 - 0.03, -D / 2 + 0.03],
    [-W / 2 + 0.03, D / 2 - 0.03],
    [W / 2 - 0.03, D / 2 - 0.03]
  ].forEach(([cx, cz]) => {
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3a2417, cx, H / 2, cz, 0.08, H, 0.08);
  });

  const ceilGeo = new THREE.PlaneGeometry(W, D);
  lambertBatch.add(ceilGeo, 0x352923, 0, H, 0, 1, 1, 1, Math.PI / 2, 0, 0);
  ceilGeo.dispose();

  lambertBatch.add(SHARED_GEOS.UNIT_CYL, 0xd9aa52, 0, H - 0.02, 0.05, 0.085, 0.04, 0.085);
  lambertBatch.add(SHARED_GEOS.UNIT_CYL, 0x3c2518, 0, H - 0.17, 0.05, 0.012, 0.3, 0.012);
  const outerShade = new THREE.CylinderGeometry(0.18, 0.34, 0.2, 8, 1, true);
  const innerDiffuser = new THREE.CylinderGeometry(0.13, 0.22, 0.15, 8);
  lambertBatch.add(outerShade, 0xd9a85f, 0, H - 0.36, 0.05);
  basicBatch.add(innerDiffuser, 0xffe0a6, 0, H - 0.365, 0.05);
  outerShade.dispose();
  innerDiffuser.dispose();
  addLampBloom(scene, bloomTex, 0, H - 0.37, 0.05, 1.48, 0xffd596, 0.45);
}

export function buildCozyLivingRoom(scene) {
  const W = 6.8;
  const D = 6.4;
  const H = 3.0;

  const lambertBatch = createColorBatcher();
  const basicBatch = createColorBatcher();
  const bloomTex = createWarmGlowTexture();

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshLambertMaterial({ map: createOakFloorTexture() })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(2.15, 36),
    new THREE.MeshLambertMaterial({ map: createCreativeRugTexture() })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.002, 0.1);
  rug.receiveShadow = true;
  scene.add(rug);

  const tasselCount = 36;
  const tasselInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_BOX,
    new THREE.MeshLambertMaterial({ color: 0xe6d7c0 }),
    tasselCount
  );
  for (let i = 0; i < tasselCount; i++) {
    const a = (i / tasselCount) * Math.PI * 2;
    const jitter = ((i % 3) - 1) * 0.04;
    tmpV1.set(Math.cos(a) * 2.18, 0.0025, 0.1 + Math.sin(a) * 2.18);
    tmpE1.set(0, -a + jitter, 0);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(0.11, 0.004, 0.026);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    tasselInst.setMatrixAt(i, tmpM4);
  }
  tasselInst.instanceMatrix.needsUpdate = true;
  scene.add(tasselInst);

  buildWallShellAndCeiling(lambertBatch, basicBatch, scene, bloomTex, W, D, H);
  buildAlcoveAndSofa(lambertBatch, D);
  buildArcLampAndWallArt(lambertBatch, basicBatch, scene, bloomTex, D);
  buildWindowAndBookshelf(lambertBatch, basicBatch, scene, W);
  buildSideboardMirrorAndCornerPlant(lambertBatch, basicBatch, scene, bloomTex, W);

  const fairyPts = [];
  const fairyData = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    const x = -2.95 + t * 5.9;
    const sag = Math.sin(((t * 2) % 1) * Math.PI) * 0.26;
    const y = 2.46 - sag;
    fairyPts.push(new THREE.Vector3(x, y, -D / 2 + 0.06));
    if (i > 0 && i < 32 && i % 2 === 0) {
      fairyData.push({ x, y: y - 0.025, z: -D / 2 + 0.075, phase: i * 0.72 });
    }
  }
  scene.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(fairyPts),
      new THREE.LineBasicMaterial({ color: 0x3b2c23 })
    )
  );
  const fairyInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_DODECA0,
    new THREE.MeshBasicMaterial({ color: 0xffda88 }),
    fairyData.length
  );
  fairyData.forEach((b, idx) => {
    tmpV1.set(b.x, b.y, b.z);
    tmpScale.setScalar(0.026);
    tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
    fairyInst.setMatrixAt(idx, tmpM4);
  });
  fairyInst.instanceMatrix.needsUpdate = true;
  scene.add(fairyInst);

  const roomSolidMesh = lambertBatch.buildMesh(
    new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      flatShading: true
    })
  );
  if (roomSolidMesh) scene.add(roomSolidMesh);

  const roomGlowMesh = basicBatch.buildMesh(
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  if (roomGlowMesh) scene.add(roomGlowMesh);

  return function updateRoomLights(sec) {
    for (let i = 0; i < fairyData.length; i++) {
      const b = fairyData[i];
      const sc = 0.026 * (0.84 + Math.sin(sec * 2.5 + b.phase) * 0.22);
      tmpV1.set(b.x, b.y, b.z);
      tmpScale.setScalar(sc);
      tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
      fairyInst.setMatrixAt(i, tmpM4);
    }
    fairyInst.instanceMatrix.needsUpdate = true;
  };
}
