import * as THREE from 'three';
import { createColorBatcher } from './batchUtils.js';
import {
  ID_QUAT,
  SHARED_GEOS,
  tmpColorA,
  tmpE1,
  tmpM4,
  tmpQ1,
  tmpScale,
  tmpV1
} from './scratch.js';
import { PILE_Z } from './seatingLayout.js';

function createPopcornStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  const sw = 128 / 12;
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d93832' : '#f7f0e4';
    ctx.fillRect(i * sw, 0, sw + 1, 64);
  }
  ctx.fillStyle = '#e8b948';
  ctx.fillRect(0, 0, 128, 6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(8, 4, 2, 0.56)');
  g.addColorStop(0.52, 'rgba(8, 4, 2, 0.28)');
  g.addColorStop(1, 'rgba(8, 4, 2, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function buildPropsAndShadows(scene, seatLayouts = []) {
  const popGrp = new THREE.Group();
  popGrp.position.set(-1.76, 0, 0.42);
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.082, 0.2, 8),
    new THREE.MeshLambertMaterial({ map: createPopcornStripeTexture(), flatShading: true })
  );
  bucket.position.y = 0.1;
  popGrp.add(bucket);

  const popInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_DODECA0,
    new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    16
  );
  for (let i = 0; i < 16; i++) {
    if (i < 14) {
      const a = (i / 14) * Math.PI * 2;
      const r = i < 5 ? 0.026 : 0.068;
      const sz = 0.031 + (i % 3) * 0.005;
      tmpV1.set(Math.cos(a) * r, 0.205 + (i < 5 ? 0.038 : 0.01) + (i % 2) * 0.012, Math.sin(a) * r);
      tmpE1.set(i * 0.6, i * 0.9, 0);
      tmpQ1.setFromEuler(tmpE1);
      tmpScale.setScalar(sz);
    } else {
      tmpV1.set(i === 14 ? 0.16 : 0.12, 0.017, i === 14 ? 0.08 : 0.15);
      tmpQ1.copy(ID_QUAT);
      tmpScale.setScalar(0.018);
    }
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    popInst.setMatrixAt(i, tmpM4);
    tmpColorA.setHex(i % 2 === 0 ? 0xffe494 : 0xfff3c8);
    popInst.setColorAt(i, tmpColorA);
  }
  popInst.instanceMatrix.needsUpdate = true;
  if (popInst.instanceColor) popInst.instanceColor.needsUpdate = true;
  popGrp.add(popInst);
  scene.add(popGrp);

  const propsBatch = createColorBatcher();

  // faceted 8-sided soda cans
  const canGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.12, 8);
  const canRimGeo = new THREE.CylinderGeometry(0.031, 0.035, 0.012, 8);
  [
    [0.64, -1.58, 0x26a69a],
    [0.78, -1.5, 0xd93832],
    [1.62, 0.42, 0xf57c00],
    [1.74, 0.3, 0xe53935]
  ].forEach(([cx, cz, col]) => {
    propsBatch.add(canGeo, col, cx, 0.06, cz);
    propsBatch.add(canRimGeo, 0xdbe2ea, cx, 0.126, cz);
  });
  canGeo.dispose();
  canRimGeo.dispose();

  // faceted ceramic bowl + tortilla chips
  const snackBowl = new THREE.Group();
  snackBowl.position.set(1.06, 0, 0.72);
  const bowlGeo = new THREE.CylinderGeometry(0.128, 0.078, 0.085, 8);
  propsBatch.add(bowlGeo, 0xc45e38, 1.06, 0.043, 0.72);
  bowlGeo.dispose();
  const chipInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_CONE4,
    new THREE.MeshLambertMaterial({ color: 0xebb94a, flatShading: true }),
    7
  );
  for (let i = 0; i < 7; i++) {
    tmpV1.set(((i % 3) - 1) * 0.032, 0.084 + i * 0.004, (Math.floor(i / 3) - 1) * 0.028);
    tmpE1.set(0.5 + i * 0.3, i * 1.1, 0.4);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(0.042, 0.012, 0.042);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    chipInst.setMatrixAt(i, tmpM4);
  }
  chipInst.instanceMatrix.needsUpdate = true;
  snackBowl.add(chipInst);
  scene.add(snackBowl);

  // low-poly cocoa mug + saucer + marshmallows
  const mugGeo = new THREE.CylinderGeometry(0.048, 0.044, 0.095, 8);
  const saucerGeo = new THREE.CylinderGeometry(0.074, 0.056, 0.014, 8);
  const handleGeo = new THREE.TorusGeometry(0.025, 0.007, 5, 7, Math.PI);
  const cocoaGeo = new THREE.CircleGeometry(0.042, 8);
  propsBatch.add(saucerGeo, 0xe8dfd1, -1.02, 0.007, 0.7);
  propsBatch.add(mugGeo, 0x497363, -1.02, 0.058, 0.7);
  propsBatch.add(handleGeo, 0x497363, -1.02 + 0.046, 0.06, 0.7, 1, 1, 1, 0, 0, -Math.PI / 2);
  propsBatch.add(cocoaGeo, 0x341c10, -1.02, 0.106, 0.7, 1, 1, 1, -Math.PI / 2, 0, 0);
  propsBatch.add(
    SHARED_GEOS.UNIT_BOX,
    0xfff8ee,
    -1.03,
    0.11,
    0.69,
    0.018,
    0.014,
    0.018,
    0.1,
    0.4,
    0
  );
  propsBatch.add(
    SHARED_GEOS.UNIT_BOX,
    0xfff8ee,
    -1.005,
    0.11,
    0.71,
    0.016,
    0.014,
    0.016,
    -0.1,
    -0.3,
    0.1
  );
  mugGeo.dispose();
  saucerGeo.dispose();
  handleGeo.dispose();
  cocoaGeo.dispose();

  // tufted low-poly octagonal floor pouf cushion
  const poufBaseGeo = new THREE.CylinderGeometry(0.24, 0.22, 0.13, 8);
  const poufCapGeo = new THREE.CylinderGeometry(0.17, 0.24, 0.04, 8);
  const poufPipingGeo = new THREE.TorusGeometry(0.236, 0.012, 5, 8);
  propsBatch.add(poufBaseGeo, 0xc2703a, -1.98, 0.068, -1.32, 1, 1, 1, 0, 0.52, 0);
  propsBatch.add(poufCapGeo, 0xcf7c46, -1.98, 0.153, -1.32, 1, 1, 1, 0, 0.52, 0);
  propsBatch.add(poufPipingGeo, 0xe8d9c3, -1.98, 0.133, -1.32, 1, 1, 1, Math.PI / 2, 0, 0.52);
  propsBatch.add(SHARED_GEOS.UNIT_CYL, 0xe8d9c3, -1.98, 0.174, -1.32, 0.028, 0.012, 0.028);
  poufBaseGeo.dispose();
  poufCapGeo.dispose();
  poufPipingGeo.dispose();

  const propsMesh = propsBatch.buildMesh(
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  );
  if (propsMesh) scene.add(propsMesh);

  const shadowSpecs = [
    { x: -0.2, z: PILE_Z, sx: 0.44, sz: 0.56 },
    { x: 0.2, z: PILE_Z, sx: 0.44, sz: 0.56 },
    { x: 0, z: -2.54, sx: 2.65, sz: 1.35 },
    { x: -3.0, z: -2.32, sx: 0.72, sz: 1.25 },
    { x: 2.96, z: -0.35, sx: 0.78, sz: 1.85 },
    { x: 1.76, z: -2.55, sx: 0.55, sz: 0.55 },
    { x: 2.74, z: -2.58, sx: 0.68, sz: 0.68 },
    { x: -1.76, z: 0.42, sx: 0.34, sz: 0.34 },
    { x: 1.06, z: 0.72, sx: 0.32, sz: 0.32 },
    { x: -1.02, z: 0.7, sx: 0.2, sz: 0.2 },
    { x: -1.98, z: -1.32, sx: 0.66, sz: 0.66 },
    { x: 0.71, z: -1.54, sx: 0.24, sz: 0.18 },
    { x: 1.68, z: 0.36, sx: 0.24, sz: 0.2 }
  ];

  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false
  });
  const shadowInst = new THREE.InstancedMesh(SHARED_GEOS.UNIT_PLANE, shadowMat, shadowSpecs.length);
  shadowInst.renderOrder = 2;
  tmpE1.set(-Math.PI / 2, 0, 0);
  tmpQ1.setFromEuler(tmpE1);
  shadowSpecs.forEach((sh, idx) => {
    tmpV1.set(sh.x, 0.0042, sh.z);
    tmpScale.set(sh.sx, sh.sz, 1);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    shadowInst.setMatrixAt(idx, tmpM4);
  });
  shadowInst.instanceMatrix.needsUpdate = true;
  scene.add(shadowInst);

  const seatShadowInst = new THREE.InstancedMesh(SHARED_GEOS.UNIT_PLANE, shadowMat, 10);
  seatShadowInst.renderOrder = 2;
  seatShadowInst.frustumCulled = false;
  scene.add(seatShadowInst);

  function updateSeatShadows(layouts = []) {
    let idx = 0;
    for (const s of layouts) {
      if (s.seatIndex === 0 || idx >= 10) continue;
      const sc = s.scale || 1;
      tmpV1.set(s.x, 0.0042, s.z + 0.08 * sc);
      tmpScale.set(0.96 * sc, 0.96 * sc, 1);
      tmpM4.compose(tmpV1, tmpQ1, tmpScale);
      seatShadowInst.setMatrixAt(idx++, tmpM4);
    }
    seatShadowInst.count = idx;
    seatShadowInst.instanceMatrix.needsUpdate = true;
  }

  updateSeatShadows(seatLayouts);
  return { updateSeatShadows };
}
