import * as THREE from 'three';
import { createColorBatcher } from './batchUtils.js';
import {
  createArtPrintTexture,
  createCreativeRugTexture,
  createMirrorGlassTexture,
  createOakFloorTexture,
  createWarmGlowTexture
} from './roomTextures.js';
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

  // corner timber posts frame the low-poly room cleanly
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

  // layered 8-sided low-poly pendant lamp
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

function buildAlcoveAndSofa(lambertBatch, D) {
  // faceted low-poly arch alcove with projecting wooden frame & floating display ledge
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

  // alcove floating shelf + tiny low-poly decor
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

  // plush low-poly mid-century sofa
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

  // faceted low-poly throw pillows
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

  // draped low-poly throw blanket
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
    0xa85035,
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
  addGroupedPart(
    lambertBatch,
    pm,
    SHARED_GEOS.UNIT_BOX,
    0xe3d3bc,
    1.2,
    0.23,
    0.05,
    0.045,
    0.04,
    0.54,
    0,
    0,
    0.05
  );
}

function buildArcLampAndWallArt(lambertBatch, basicBatch, scene, bloomTex, D) {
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

function buildWindowAndBookshelf(lambertBatch, basicBatch, scene, W) {
  const winGrp = new THREE.Group();
  winGrp.position.set(-W / 2 + 0.032, 1.56, -0.55);
  winGrp.rotation.y = Math.PI / 2;
  winGrp.updateMatrix();
  const winMat = winGrp.matrix;

  addGroupedPart(basicBatch, winMat, SHARED_GEOS.UNIT_PLANE, 0x0c142a, 0, 0, 0, 1.56, 1.28, 1);
  // low-poly mountain silhouette + faceted moon inside window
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
      0.022,
      fw,
      fh,
      0.065
    )
  );
  // projecting wooden window sill + tiny low-poly cactus pot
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

  // brass curtain rod + finials + pleated low-poly curtain drapes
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

  // upgraded bookshelf with tapered legs, books, and diamond-leaf cascading plant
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

  const bkCols = [0xc24a40, 0xd8a13f, 0x4b7d5b, 0x456d99, 0x855c9e, 0xce7548];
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
      tmpColorA.setHex(bkCols[(i + row * 2) % bkCols.length]);
      booksInst.setColorAt(bIdx, tmpColorA);
      bIdx++;
    }
  });
  booksInst.instanceMatrix.needsUpdate = true;
  if (booksInst.instanceColor) booksInst.instanceColor.needsUpdate = true;
  shelf.add(booksInst);

  const leafCoords = [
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
  const leafInst = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_CONE4,
    new THREE.MeshLambertMaterial({ color: 0x458b52 }),
    leafCoords.length
  );
  leafCoords.forEach(([lx, ly, lz, lr, rot], idx) => {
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

function buildSideboardMirrorAndCornerPlant(lambertBatch, basicBatch, scene, bloomTex, W) {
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

  // faceted glowing crystal salt lamp cluster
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

  // low-poly snake plant with faceted upright blade leaves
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

  // retro low-poly turntable radio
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

  // faceted low-poly brass mirror with sky-reflection glass facing -X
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

  // cozy corner low-poly fiddle-leaf floor plant in right-back corner (outside 10-player ring)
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

  // woven outer fringe tassels replace inner repetitive dotted circle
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
