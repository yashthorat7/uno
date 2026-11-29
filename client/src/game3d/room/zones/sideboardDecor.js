import * as THREE from 'three';
import { SHARED_GEOS } from '../../core/scratch.js';
import { addGroupedPart, addLampBloom, makeRoomFrame } from '../roomHelpers.js';

export function buildCredenzaDoorAndPlants({
  structLambertBatch,
  decorLambertBatch,
  decorBasicBatch,
  decorGroup,
  highGroup,
  bloomTex,
  artTextures,
  D
}) {
  let fm = makeRoomFrame(0, 0, D / 2 - 0.04, Math.PI);
  const cx = -0.72;
  const shadeGeo = new THREE.CylinderGeometry(0.11, 0.18, 0.22, 10);

  [cx - 0.96, cx + 0.96].forEach((lx) => {
    [0.16, 0.52].forEach((lz) => {
      addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x352014, lx, 0.09, lz, 0.028, 0.18, 0.028);
    });
  });
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x5d3b25, cx, 0.46, 0.34, 2.16, 0.56, 0.46);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3f2618, cx, 0.765, 0.34, 2.24, 0.05, 0.5);
  [-0.68, 0, 0.68].forEach((dx) => {
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x6b452c, cx + dx, 0.46, 0.582, 0.62, 0.46, 0.022);
    addGroupedPart(
      decorLambertBatch,
      fm,
      SHARED_GEOS.UNIT_CYL,
      0xdca94f,
      cx + dx + (dx < 0 ? 0.22 : -0.22),
      0.48,
      0.605,
      0.016,
      0.026,
      0.016,
      Math.PI / 2,
      0,
      0
    );
  });

  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xc36544, cx - 0.76, 0.89, 0.34, 0.072, 0.2, 0.072);
  addGroupedPart(decorBasicBatch, fm, shadeGeo, 0xffd796, cx - 0.76, 1.08, 0.34, 0.95, 0.95, 0.95);
  const highCredShade = new THREE.Mesh(
    shadeGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd796).multiplyScalar(2.4) })
  );
  highCredShade.position.set(-(cx - 0.76), 1.08, D / 2 - 0.38);
  highCredShade.scale.set(0.96, 0.96, 0.96);
  highGroup.add(highCredShade);
  shadeGeo.dispose();
  addLampBloom(decorGroup, bloomTex, -cx + 0.76, 1.09, D / 2 - 0.38, 0.92, 0xffcf82, 0.48);

  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x2d2420, cx + 0.04, 0.84, 0.34, 0.46, 0.09, 0.36);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x181516, cx + 0.04, 0.895, 0.34, 0.14, 0.014, 0.14);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x4d7367, cx + 0.76, 0.89, 0.34, 0.072, 0.2, 0.072);
  addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_DODECA0, 0x569660, cx + 0.76, 1.04, 0.34, 0.11, 0.1, 0.11);

  [
    [-0.62, 0],
    [0, 2],
    [0.62, 1]
  ].forEach(([ox, v]) => {
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, cx + ox, 1.84, 0.045, 0.52, 0.68, 0.044);
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0xefe5d5, cx + ox, 1.84, 0.074, 0.44, 0.6, 0.012);
    const art = new THREE.Mesh(
      SHARED_GEOS.UNIT_PLANE,
      new THREE.MeshLambertMaterial({ map: artTextures[v] })
    );
    art.scale.set(0.38, 0.54, 1);
    art.position.set(-(cx + ox), 1.84, D / 2 - 0.125);
    art.rotation.y = Math.PI;
    decorGroup.add(art);
  });

  [cx - 1.22, cx + 1.22].forEach((sx) => {
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xdca94f, sx, 1.86, 0.06, 0.048, 0.032, 0.048, Math.PI / 2, 0, 0);
    addGroupedPart(decorBasicBatch, fm, SHARED_GEOS.UNIT_CYL, 0xffe0a0, sx, 1.94, 0.11, 0.044, 0.14, 0.044);
    const highSconce = new THREE.Mesh(
      SHARED_GEOS.UNIT_CYL,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe0a0).multiplyScalar(2.4) })
    );
    highSconce.position.set(-sx, 1.94, D / 2 - 0.15);
    highSconce.scale.set(0.046, 0.145, 0.046);
    highGroup.add(highSconce);
    addLampBloom(decorGroup, bloomTex, -sx, 1.94, D / 2 - 0.16, 0.68, 0xffcf82, 0.5);
  });

  const dx = 1.95;
  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, dx, 2.24, 0.105, 1.18, 0.09, 0.11);
  [dx - 0.545, dx + 0.545].forEach((jx) => {
    addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x3b2417, jx, 1.095, 0.105, 0.09, 2.19, 0.11);
  });
  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x623e27, dx, 1.095, 0.092, 1.0, 2.19, 0.042);
  [
    [dx, 1.56, 0.68, 0.76],
    [dx, 0.56, 0.68, 0.72]
  ].forEach(([px, py, pw, ph]) => {
    addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_BOX, 0x52321e, px, py, 0.122, pw, ph, 0.016);
  });
  addGroupedPart(structLambertBatch, fm, SHARED_GEOS.UNIT_DODECA0, 0xdca94f, dx - 0.36, 1.02, 0.148, 0.036, 0.036, 0.036);

  [
    [3.15, -3.1, 1.15],
    [-3.15, 2.95, 1.02],
    [3.15, 2.95, 1.05]
  ].forEach(([px, pz, s]) => {
    fm = makeRoomFrame(px, 0, pz, 0);
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0xc36544, 0, 0.2 * s, 0, 0.23 * s, 0.4 * s, 0.23 * s);
    addGroupedPart(decorLambertBatch, fm, SHARED_GEOS.UNIT_CYL, 0x4d3020, 0, 0.66 * s, 0, 0.028 * s, 0.66 * s, 0.028 * s);
    [
      [0, 1.08, 0, 0.2, 0.3, 0.25, 0.2, 0, 0x4c8f58],
      [-0.18, 0.92, 0.12, 0.17, 0.26, 0.42, 0.85, 0.42, 0x5ca666],
      [0.19, 0.95, -0.08, 0.17, 0.26, -0.35, -0.75, -0.45, 0x3f7c4a],
      [-0.06, 0.84, -0.16, 0.16, 0.24, -0.45, 0.3, 0.2, 0x54985f],
      [0.12, 0.8, 0.18, 0.15, 0.22, 0.48, -0.4, -0.3, 0x458551]
    ].forEach(([lx, ly, lz, sx, sy, rx, ry, rz, c]) => {
      addGroupedPart(
        decorLambertBatch,
        fm,
        SHARED_GEOS.UNIT_CONE4,
        c,
        lx * s,
        ly * s,
        lz * s,
        sx * s,
        sy * s,
        0.05 * s,
        rx,
        ry,
        rz
      );
    });
  });

  const poufGeo = new THREE.CylinderGeometry(0.28, 0.26, 0.16, 10);
  decorLambertBatch.add(poufGeo, 0xc7743c, -2.75, 0.082, -1.55);
  decorLambertBatch.add(poufGeo, 0x4d7367, 2.75, 0.082, 1.55, 1.05, 0.95, 1.05);
  poufGeo.dispose();
}
