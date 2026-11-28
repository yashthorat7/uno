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

function createOakFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#40291b';
  ctx.fillRect(0, 0, 256, 256);
  const shades = ['#482e1e', '#3d2618', '#4f3322', '#432b1c'];
  for (let r = 0; r < 8; r++) {
    const y = r * 32;
    ctx.fillStyle = shades[r % 4];
    ctx.fillRect(0, y, 256, 31);
    ctx.fillStyle = 'rgba(18, 9, 3, 0.22)';
    for (let g = 0; g < 4; g++) ctx.fillRect(0, y + 4 + g * 6, 256, 1.5);
    ctx.fillStyle = '#24140b';
    ctx.fillRect(0, y + 31, 256, 1);
    ctx.fillRect(((r * 93 + 45) % 210) + 22, y, 1.5, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = 4;
  return tex;
}

function createBohoRugTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  const bands = [
    [128, '#9e6a4a'],
    [121, '#e2d2bb'],
    [109, '#b3553c'],
    [99, '#e6d8c3'],
    [82, '#4a685d'],
    [71, '#decbb0'],
    [51, '#c68f45'],
    [43, '#e3d4be']
  ];
  for (const [r, col] of bands) {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(55,34,20,0.08)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createArtPrintTexture(variant) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 176;
  const ctx = c.getContext('2d');
  ctx.scale(0.8, 0.8);
  if (variant === 0) {
    ctx.fillStyle = '#e7dac6';
    ctx.fillRect(0, 0, 160, 220);
    ctx.fillStyle = '#c45b3e';
    ctx.beginPath();
    ctx.arc(80, 118, 48, Math.PI, 0);
    ctx.lineTo(128, 185);
    ctx.lineTo(32, 185);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f2c15a';
    ctx.beginPath();
    ctx.arc(80, 62, 22, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#25313e';
    ctx.fillRect(0, 0, 160, 220);
    ctx.fillStyle = '#f3d9a4';
    ctx.beginPath();
    ctx.arc(84, 72, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#25313e';
    ctx.beginPath();
    ctx.arc(98, 65, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5b7d6c';
    ctx.beginPath();
    ctx.moveTo(0, 175);
    ctx.quadraticCurveTo(60, 125, 160, 165);
    ctx.lineTo(160, 220);
    ctx.lineTo(0, 220);
    ctx.fill();
    ctx.fillStyle = '#b96548';
    ctx.beginPath();
    ctx.moveTo(0, 195);
    ctx.quadraticCurveTo(95, 155, 160, 195);
    ctx.lineTo(160, 220);
    ctx.lineTo(0, 220);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWarmGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 224, 166, 0.95)');
  g.addColorStop(0.35, 'rgba(255, 188, 108, 0.42)');
  g.addColorStop(0.75, 'rgba(255, 150, 72, 0.10)');
  g.addColorStop(1, 'rgba(255, 140, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addLampBloom(parent, tex, x, y, z, scale, colorHex, opacity = 0.65) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      color: colorHex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  sprite.position.set(x, y, z);
  sprite.scale.set(scale, scale, 1);
  parent.add(sprite);
}

function addGroupedPart(
  batch,
  parentMatrix,
  geo,
  hex,
  x,
  y,
  z,
  sx,
  sy,
  sz,
  rx = 0,
  ry = 0,
  rz = 0
) {
  tmpV1.set(x, y, z);
  tmpE1.set(rx, ry, rz);
  tmpQ1.setFromEuler(tmpE1);
  tmpScale.set(sx, sy, sz);
  tmpM4.compose(tmpV1, tmpQ1, tmpScale).premultiply(parentMatrix);
  batch.addTransformed(geo, hex, tmpM4);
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
    new THREE.CircleGeometry(2.15, 42),
    new THREE.MeshLambertMaterial({ map: createBohoRugTexture() })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.002, 0.1);
  rug.receiveShadow = true;
  scene.add(rug);

  const dashInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_PLANE,
    new THREE.MeshBasicMaterial({ color: 0xb3553c }),
    24
  );
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    tmpV1.set(Math.cos(a) * 1.52, 0.0035, 0.1 + Math.sin(a) * 1.52);
    tmpE1.set(-Math.PI / 2, 0, -a);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(0.065, 0.065, 1);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    dashInst.setMatrixAt(i, tmpM4);
  }
  dashInst.instanceMatrix.needsUpdate = true;
  scene.add(dashInst);

  const wallPlaneBack = new THREE.PlaneGeometry(W, H);
  const wallPlaneSide = new THREE.PlaneGeometry(D, H);
  [
    { x: 0, z: -D / 2, ry: 0, g: wallPlaneBack, w: W, c: 0x624a3f },
    { x: 0, z: D / 2, ry: Math.PI, g: wallPlaneBack, w: W, c: 0x6b5347 },
    { x: -W / 2, z: 0, ry: Math.PI / 2, g: wallPlaneSide, w: D, c: 0x6b5347 },
    { x: W / 2, z: 0, ry: -Math.PI / 2, g: wallPlaneSide, w: D, c: 0x6b5347 }
  ].forEach((s) => {
    lambertBatch.add(s.g, s.c, s.x, H / 2, s.z, 1, 1, 1, 0, s.ry, 0);
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3c2518, s.x, 0.065, s.z, s.w, 0.13, 0.05, 0, s.ry, 0);
  });
  wallPlaneBack.dispose();
  wallPlaneSide.dispose();

  const ceilGeo = new THREE.PlaneGeometry(W, D);
  lambertBatch.add(ceilGeo, 0x352923, 0, H, 0, 1, 1, 1, Math.PI / 2, 0, 0);
  ceilGeo.dispose();

  lambertBatch.add(SHARED_GEOS.UNIT_CYL, 0x3c2518, 0, H - 0.17, 0.05, 0.012, 0.34, 0.012);
  const shadeGeo = new THREE.CylinderGeometry(0.24, 0.32, 0.22, 12, 1, true);
  basicBatch.add(shadeGeo, 0xffd596, 0, H - 0.36, 0.05);
  shadeGeo.dispose();
  addLampBloom(scene, bloomTex, 0, H - 0.36, 0.05, 1.45, 0xffd596, 0.45);

  const pm = new THREE.Matrix4().makeTranslation(0, 0, -D / 2 + 0.025);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_PLANE, 0x7a5e4f, 0, 0.74, 0, 2.24, 1.48, 1);
  const alcArchGeo = new THREE.CircleGeometry(1.12, 22, 0, Math.PI);
  const archTrimGeo = new THREE.TorusGeometry(1.12, 0.034, 6, 22, Math.PI);
  addGroupedPart(lambertBatch, pm, alcArchGeo, 0x7a5e4f, 0, 1.48, 0, 1, 1, 1);
  addGroupedPart(lambertBatch, pm, archTrimGeo, 0x3c2518, 0, 1.48, 0.015, 1, 1, 1);
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0x3c2518,
    -1.12,
    0.74,
    0.015,
    0.068,
    1.48,
    0.045
  );
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0x3c2518,
    1.12,
    0.74,
    0.015,
    0.068,
    1.48,
    0.045
  );
  alcArchGeo.dispose();
  archTrimGeo.dispose();

  pm.makeTranslation(0, 0, -2.54);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_BOX, 0x6b5a52, 0, 0.24, 0, 2.14, 0.24, 0.84);
  [-0.96, 0.96].forEach((lx) => {
    [-0.33, 0.33].forEach((lz) =>
      addGroupedPart(
        lambertBatch,
        pm,
        SHARED_GEOS.UNIT_CYL,
        0x3c2518,
        lx,
        0.07,
        lz,
        0.028,
        0.14,
        0.028
      )
    );
  });
  [-0.48, 0.48].forEach((cx) => {
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_BOX,
      0x7a685e,
      cx,
      0.42,
      0.03,
      0.92,
      0.16,
      0.76
    );
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_BOX,
      0x7a685e,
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
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_BOX, 0x6b5a52, 0, 0.6, -0.37, 2.16, 0.56, 0.16);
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
    { x: -0.74, y: 0.6, z: -0.06, col: 0xc96444, rz: 0.22, ry: 0.28 },
    { x: 0.02, y: 0.59, z: -0.09, col: 0xd9a848, rz: -0.08, ry: 0.04 },
    { x: 0.72, y: 0.6, z: -0.07, col: 0x56776a, rz: -0.24, ry: -0.25 }
  ].forEach((p) => {
    addGroupedPart(
      lambertBatch,
      pm,
      SHARED_GEOS.UNIT_BOX,
      p.col,
      p.x,
      p.y,
      p.z,
      0.32,
      0.3,
      0.13,
      -0.18,
      p.ry,
      p.rz
    );
  });
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0xb85c3e,
    1.04,
    0.725,
    0.05,
    0.34,
    0.05,
    0.56,
    0,
    0,
    -0.1
  );
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0xb85c3e,
    1.19,
    0.48,
    0.05,
    0.05,
    0.46,
    0.54,
    0,
    0,
    0.05
  );
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0xb85c3e,
    0.91,
    0.58,
    0.05,
    0.05,
    0.26,
    0.52,
    0,
    0,
    -0.08
  );

  pm.makeTranslation(1.76, 0, -2.55);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_CYL, 0x3c2518, 0, 0.025, 0, 0.19, 0.05, 0.19);
  addGroupedPart(lambertBatch, pm, SHARED_GEOS.UNIT_CYL, 0xd9aa52, 0, 0.88, 0, 0.02, 1.72, 0.02);
  const aCurveGeo = new THREE.TorusGeometry(0.36, 0.017, 6, 12, Math.PI * 0.85);
  addGroupedPart(lambertBatch, pm, aCurveGeo, 0xd9aa52, -0.36, 1.72, 0.14, 1, 1, 1, 0, -0.35, 0);
  aCurveGeo.dispose();
  const aShadeGeo = new THREE.CylinderGeometry(0.13, 0.21, 0.22, 10);
  addGroupedPart(basicBatch, pm, aShadeGeo, 0xffcf82, -0.62, 1.74, 0.24, 1, 1, 1);
  aShadeGeo.dispose();
  addLampBloom(scene, bloomTex, 1.76 - 0.62, 1.72, -2.55 + 0.24, 1.15, 0xffd188, 0.55);

  [
    [-1.82, 1.66, 0],
    [1.82, 1.66, 1]
  ].forEach(([px, py, v]) => {
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3c2518, px, py, -D / 2 + 0.028, 0.52, 0.68, 0.032);
    const art = new THREE.Mesh(
      SHARED_GEOS.UNIT_PLANE,
      new THREE.MeshLambertMaterial({ map: createArtPrintTexture(v) })
    );
    art.scale.set(0.45, 0.61, 1);
    art.position.set(px, py, -D / 2 + 0.046);
    scene.add(art);
  });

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

  const winGrp = new THREE.Group();
  winGrp.position.set(-W / 2 + 0.03, 1.56, -0.55);
  winGrp.rotation.y = Math.PI / 2;
  winGrp.updateMatrix();
  const winMat = winGrp.matrix;
  addGroupedPart(basicBatch, winMat, SHARED_GEOS.UNIT_PLANE, 0x0c142a, 0, 0, 0, 1.56, 1.28, 1);
  const moonGeo = new THREE.CircleGeometry(0.125, 14);
  addGroupedPart(basicBatch, winMat, moonGeo, 0xfff0b8, 0.36, 0.3, 0.01, 1, 1, 1);
  moonGeo.dispose();

  const starCoords = [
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
  const starInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_PLANE,
    new THREE.MeshBasicMaterial({ color: 0xf7f1d4 }),
    starCoords.length
  );
  starCoords.forEach(([sx, sy], idx) => {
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
      0.02,
      fw,
      fh,
      0.055
    )
  );
  addGroupedPart(
    lambertBatch,
    winMat,
    SHARED_GEOS.UNIT_CYL,
    0xd9aa52,
    0,
    0.78,
    0.08,
    0.018,
    2.25,
    0.018,
    0,
    0,
    Math.PI / 2
  );
  addGroupedPart(
    lambertBatch,
    winMat,
    SHARED_GEOS.UNIT_BOX,
    0x8f7462,
    -0.94,
    -0.08,
    0.07,
    0.32,
    1.72,
    0.11
  );
  addGroupedPart(
    lambertBatch,
    winMat,
    SHARED_GEOS.UNIT_BOX,
    0x8f7462,
    0.94,
    -0.08,
    0.07,
    0.32,
    1.72,
    0.11
  );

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
    0.66,
    -0.17,
    0.96,
    1.32,
    0.03
  );
  addGroupedPart(
    lambertBatch,
    sm,
    SHARED_GEOS.UNIT_BOX,
    0x68432b,
    -0.46,
    0.66,
    0,
    0.045,
    1.32,
    0.36
  );
  addGroupedPart(
    lambertBatch,
    sm,
    SHARED_GEOS.UNIT_BOX,
    0x68432b,
    0.46,
    0.66,
    0,
    0.045,
    1.32,
    0.36
  );
  [0.08, 0.48, 0.88, 1.3].forEach((sy) =>
    addGroupedPart(lambertBatch, sm, SHARED_GEOS.UNIT_BOX, 0x68432b, 0, sy, 0, 0.94, 0.04, 0.35)
  );
  addGroupedPart(
    lambertBatch,
    sm,
    SHARED_GEOS.UNIT_CYL,
    0xb85e40,
    0.24,
    1.39,
    0.02,
    0.084,
    0.14,
    0.084
  );

  const bkCols = [0xc24a40, 0xd8a13f, 0x4b7d5b, 0x456d99, 0x855c9e, 0xce7548];
  const booksInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_BOX,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    21
  );
  let bIdx = 0;
  [0.1, 0.5, 0.9].forEach((sy, row) => {
    for (let i = 0; i < 7; i++) {
      const bh = 0.19 + ((i + row) % 3) * 0.04;
      const lean = i === 6 && row === 1;
      tmpV1.set(-0.34 + i * 0.085 + (lean ? 0.04 : 0), sy + bh / 2, 0.02);
      tmpE1.set(0, 0, lean ? 0.24 : 0);
      tmpQ1.setFromEuler(tmpE1);
      tmpScale.set(0.056, bh, 0.21);
      tmpM4.compose(tmpV1, tmpQ1, tmpScale);
      booksInst.setMatrixAt(bIdx, tmpM4);
      tmpColorA.setHex(bkCols[(i + row * 2) % bkCols.length]);
      booksInst.setColorAt(bIdx, tmpColorA);
      bIdx++;
    }
  });
  booksInst.instanceMatrix.needsUpdate = true;
  if (booksInst.instanceColor) booksInst.instanceColor.needsUpdate = true;
  shelf.add(booksInst);

  const leafCoords = [
    [0.24, 1.49, 0.02, 0.068],
    [0.16, 1.48, 0.06, 0.058],
    [0.32, 1.47, 0.05, 0.06],
    [0.39, 1.36, 0.12, 0.052],
    [0.43, 1.22, 0.16, 0.05],
    [0.45, 1.07, 0.15, 0.048],
    [0.42, 0.92, 0.17, 0.044],
    [0.22, 1.35, 0.18, 0.046],
    [0.2, 1.19, 0.19, 0.042]
  ];
  const leafInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_DODECA0,
    new THREE.MeshLambertMaterial({ color: 0x40824c }),
    leafCoords.length
  );
  leafCoords.forEach(([lx, ly, lz, lr], idx) => {
    tmpV1.set(lx, ly, lz);
    tmpScale.set(lr * 1.15, lr * 0.65, lr * 1.15);
    tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
    leafInst.setMatrixAt(idx, tmpM4);
  });
  leafInst.instanceMatrix.needsUpdate = true;
  shelf.add(leafInst);
  scene.add(shelf);

  tmpV1.set(2.98, 0, -0.35);
  tmpE1.set(0, -Math.PI / 2, 0);
  tmpQ1.setFromEuler(tmpE1);
  tmpScale.set(1, 1, 1);
  const cm = new THREE.Matrix4().compose(tmpV1, tmpQ1, tmpScale);
  addGroupedPart(lambertBatch, cm, SHARED_GEOS.UNIT_BOX, 0x68432b, 0, 0.44, 0, 1.52, 0.44, 0.46);
  [-0.64, 0.64].forEach((lx) => {
    [-0.17, 0.17].forEach((lz) =>
      addGroupedPart(
        lambertBatch,
        cm,
        SHARED_GEOS.UNIT_CYL,
        0x3c2518,
        lx,
        0.11,
        lz,
        0.022,
        0.22,
        0.022
      )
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
  });
  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_CYL,
    0x3c2518,
    -0.46,
    0.68,
    -0.02,
    0.076,
    0.04,
    0.076
  );
  addGroupedPart(
    basicBatch,
    cm,
    SHARED_GEOS.UNIT_DODECA0,
    0xffa04a,
    -0.46,
    0.82,
    -0.02,
    0.1,
    0.155,
    0.1
  );
  addLampBloom(scene, bloomTex, 2.98 + 0.02, 0.82, -0.35 - 0.46, 0.72, 0xff9f45, 0.65);

  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_CYL,
    0xc26946,
    0.04,
    0.7,
    0.04,
    0.055,
    0.085,
    0.055
  );
  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_DODECA0,
    0x5c9665,
    0.04,
    0.76,
    0.04,
    0.068,
    0.052,
    0.068
  );
  addGroupedPart(
    lambertBatch,
    cm,
    SHARED_GEOS.UNIT_BOX,
    0x3c2518,
    0.46,
    0.755,
    0,
    0.32,
    0.19,
    0.17,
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
    0.086,
    0.27,
    0.13,
    0.016,
    0,
    -0.18,
    0
  );

  tmpV1.set(W / 2 - 0.035, 1.7, -0.35);
  const mm = new THREE.Matrix4().compose(tmpV1, tmpQ1, tmpScale);
  const mRingGeo = new THREE.TorusGeometry(0.44, 0.03, 8, 24);
  const mGlassGeo = new THREE.CircleGeometry(0.43, 24);
  addGroupedPart(lambertBatch, mm, mRingGeo, 0xd9aa52, 0, 0, 0, 1, 1, 1);
  addGroupedPart(lambertBatch, mm, mGlassGeo, 0x7b6a5e, 0, 0, -0.005, 1, 1, 1);
  mRingGeo.dispose();
  mGlassGeo.dispose();

  const roomSolidMesh = lambertBatch.buildMesh(
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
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
