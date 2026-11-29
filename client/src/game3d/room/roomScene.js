import * as THREE from 'three';
import { createColorBatcher } from '../core/batchUtils.js';
import { SHARED_GEOS, tmpE1, tmpM4, tmpQ1, tmpScale, tmpV1 } from '../core/scratch.js';
import { addLampBloom } from './roomHelpers.js';
import {
  createArtPrintTexture,
  createCreativeRugTexture,
  createOakFloorTexture,
  createWarmGlowTexture
} from './roomTextures.js';
import { PILE_Z } from './seatingLayout.js';
import { buildFeatureWallSofa } from './zones/alcoveSofa.js';
import { buildFireplaceWall } from './zones/fireplaceWall.js';
import { buildCredenzaDoorAndPlants } from './zones/sideboardDecor.js';
import { buildWindowAndBookshelf } from './zones/windowBookshelf.js';

function buildShellAndChandelier(lambertBatch, basicBatch, scene, bloomTex, W, D, H) {
  const wallGeo = new THREE.PlaneGeometry(W, H);
  const span = W - 0.3;

  [
    [0, -D / 2, 0, 0x6d5245, 0, 1],
    [0, D / 2, Math.PI, 0x73584b, 0, -1],
    [-W / 2, 0, Math.PI / 2, 0x715648, 1, 0],
    [W / 2, 0, -Math.PI / 2, 0x6f5447, -1, 0]
  ].forEach(([x, z, ry, c, nx, nz]) => {
    lambertBatch.add(wallGeo, c, x, H / 2, z, 1, 1, 1, 0, ry, 0);
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x341f14, x + nx * 0.03, 0.065, z + nz * 0.03, span, 0.13, 0.056, 0, ry, 0);
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x4d3324, x + nx * 0.018, 0.485, z + nz * 0.018, span, 0.704, 0.032, 0, ry, 0);
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3b2417, x + nx * 0.035, 0.87, z + nz * 0.035, span, 0.058, 0.068, 0, ry, 0);
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x432b1d, x + nx * 0.032, H - 0.052, z + nz * 0.032, span, 0.094, 0.062, 0, ry, 0);
  });
  wallGeo.dispose();

  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ].forEach(([sx, sz]) => {
    lambertBatch.add(
      SHARED_GEOS.UNIT_BOX,
      0x3b2417,
      sx * (W / 2 - 0.072),
      (H - 0.004) / 2,
      sz * (D / 2 - 0.072),
      0.142,
      H - 0.004,
      0.142
    );
  });

  const ceilGeo = new THREE.PlaneGeometry(W, D);
  lambertBatch.add(ceilGeo, 0x47352c, 0, H, 0, 1, 1, 1, Math.PI / 2, 0, 0);
  ceilGeo.dispose();

  [-2.1, PILE_Z, 2.2].forEach((bz) => {
    lambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3d2618, 0, H - 0.115, bz, span, 0.22, 0.2);
  });

  lambertBatch.add(SHARED_GEOS.UNIT_CYL, 0xdca94f, 0, H - 0.24, PILE_Z, 0.1, 0.038, 0.1);
  lambertBatch.add(SHARED_GEOS.UNIT_CYL, 0x352014, 0, H - 0.46, PILE_Z, 0.015, 0.4, 0.015);

  const pendOuter = new THREE.CylinderGeometry(0.2, 0.4, 0.24, 10, 1, true);
  const pendRim = new THREE.TorusGeometry(0.4, 0.016, 6, 16);
  const pendBulb = new THREE.CylinderGeometry(0.14, 0.24, 0.16, 10);
  lambertBatch.add(pendOuter, 0xd8a056, 0, H - 0.68, PILE_Z);
  lambertBatch.add(pendRim, 0x4a2e1d, 0, H - 0.8, PILE_Z, 1, 1, 1, Math.PI / 2, 0, 0);
  basicBatch.add(pendBulb, 0xffe4ad, 0, H - 0.69, PILE_Z);
  pendOuter.dispose();
  pendRim.dispose();
  pendBulb.dispose();
  addLampBloom(scene, bloomTex, 0, H - 0.7, PILE_Z, 1.75, 0xffd596, 0.46);
}

export function buildCozyLivingRoom(scene) {
  const W = 7.8;
  const D = 7.8;
  const H = 3.25;

  const lambertBatch = createColorBatcher();
  const basicBatch = createColorBatcher();
  const bloomTex = createWarmGlowTexture();
  const artTextures = [0, 1, 2].map(createArtPrintTexture);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshLambertMaterial({ map: createOakFloorTexture() })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 40),
    new THREE.MeshLambertMaterial({ map: createCreativeRugTexture() })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.0025, PILE_Z);
  rug.receiveShadow = true;
  scene.add(rug);

  const tassels = new THREE.InstancedMesh(
    SHARED_GEOS.UNIT_BOX,
    new THREE.MeshLambertMaterial({ color: 0xe9dac3 }),
    40
  );
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    tmpV1.set(Math.cos(a) * 2.58, 0.003, PILE_Z + Math.sin(a) * 2.58);
    tmpE1.set(0, -a, 0);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(0.11, 0.004, 0.025);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    tassels.setMatrixAt(i, tmpM4);
  }
  tassels.instanceMatrix.needsUpdate = true;
  scene.add(tassels);

  buildShellAndChandelier(lambertBatch, basicBatch, scene, bloomTex, W, D, H);
  const updateFairyLights = buildFeatureWallSofa(
    lambertBatch,
    basicBatch,
    scene,
    bloomTex,
    artTextures,
    D
  );
  buildWindowAndBookshelf(lambertBatch, basicBatch, scene, bloomTex, W);
  const updateFireplace = buildFireplaceWall(lambertBatch, basicBatch, scene, bloomTex, W);
  buildCredenzaDoorAndPlants(lambertBatch, basicBatch, scene, bloomTex, artTextures, D);

  const roomSolidMesh = lambertBatch.buildMesh(
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true })
  );
  if (roomSolidMesh) scene.add(roomSolidMesh);

  const roomGlowMesh = basicBatch.buildMesh(
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  if (roomGlowMesh) scene.add(roomGlowMesh);

  return function updateRoomLights(sec, fireLight) {
    updateFairyLights(sec);
    updateFireplace(sec, fireLight);
  };
}
