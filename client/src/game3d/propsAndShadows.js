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

function addBox(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(SHARED_GEOS.UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
}

function addCyl(parent, r, h, mat, x, y, z) {
  const m = new THREE.Mesh(SHARED_GEOS.UNIT_CYL, mat);
  m.scale.set(r, h, r);
  m.position.set(x, y, z);
  parent.add(m);
}

export function buildPropsAndShadows(scene, seatLayouts = []) {
  const popGrp = new THREE.Group();
  popGrp.position.set(-1.76, 0, 0.42);
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.082, 0.2, 10),
    new THREE.MeshLambertMaterial({ map: createPopcornStripeTexture() })
  );
  bucket.position.y = 0.1;
  popGrp.add(bucket);

  const popInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_DODECA0,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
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

  const silverM = new THREE.MeshLambertMaterial({
    color: 0xdbe2ea,
    emissive: 0x2a313b,
    emissiveIntensity: 0.3
  });
  [
    [0.64, -1.58, 0x26a69a],
    [0.78, -1.5, 0xd93832],
    [1.62, 0.42, 0xf57c00],
    [1.74, 0.3, 0xe53935]
  ].forEach(([cx, cz, col]) => {
    const can = new THREE.Group();
    can.position.set(cx, 0, cz);
    addCyl(can, 0.036, 0.12, new THREE.MeshLambertMaterial({ color: col }), 0, 0.06, 0);
    addCyl(can, 0.034, 0.01, silverM, 0, 0.122, 0);
    scene.add(can);
  });

  const snackBowl = new THREE.Group();
  snackBowl.position.set(1.06, 0, 0.72);
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.125, 0.078, 0.085, 9),
    new THREE.MeshLambertMaterial({ color: 0xc45e38 })
  );
  bowl.position.y = 0.043;
  snackBowl.add(bowl);
  const chipInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_CONE4,
    new THREE.MeshLambertMaterial({ color: 0xebb94a }),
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

  const mug = new THREE.Group();
  mug.position.set(-1.02, 0, 0.7);
  const mugM = new THREE.MeshLambertMaterial({ color: 0x497363 });
  addCyl(mug, 0.048, 0.095, mugM, 0, 0.048, 0);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 5, 8, Math.PI), mugM);
  handle.position.set(0.046, 0.05, 0);
  handle.rotation.z = -Math.PI / 2;
  const cocoa = new THREE.Mesh(
    new THREE.CircleGeometry(0.042, 8),
    new THREE.MeshBasicMaterial({ color: 0x341c10 })
  );
  cocoa.rotation.x = -Math.PI / 2;
  cocoa.position.y = 0.096;
  mug.add(handle, cocoa);
  scene.add(mug);

  addBox(
    scene,
    0.42,
    0.14,
    0.4,
    new THREE.MeshLambertMaterial({ color: 0xc2703a }),
    -1.98,
    0.072,
    -1.32,
    0.06,
    0.52,
    -0.05
  );

  const shadowSpecs = [
    { x: -0.2, z: PILE_Z, sx: 0.44, sz: 0.56 },
    { x: 0.2, z: PILE_Z, sx: 0.44, sz: 0.56 },
    { x: 0, z: -2.54, sx: 2.65, sz: 1.35 },
    { x: -3.0, z: -2.32, sx: 0.72, sz: 1.25 },
    { x: 2.96, z: -0.35, sx: 0.78, sz: 1.85 },
    { x: 1.76, z: -2.55, sx: 0.55, sz: 0.55 },
    { x: -1.76, z: 0.42, sx: 0.34, sz: 0.34 },
    { x: 1.06, z: 0.72, sx: 0.32, sz: 0.32 },
    { x: -1.02, z: 0.7, sx: 0.18, sz: 0.18 },
    { x: -1.98, z: -1.32, sx: 0.62, sz: 0.62 },
    { x: 0.71, z: -1.54, sx: 0.24, sz: 0.18 },
    { x: 1.68, z: 0.36, sx: 0.24, sz: 0.2 }
  ];

  for (const s of seatLayouts) {
    if (s.seatIndex === 0) continue;
    const sc = s.scale || 1;
    shadowSpecs.push({ x: s.x, z: s.z + 0.08 * sc, sx: 0.96 * sc, sz: 0.96 * sc });
  }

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
}
