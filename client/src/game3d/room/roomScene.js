import * as THREE from 'three';
import { createColorBatcher } from '../core/batchUtils.js';
import { SHARED_GEOS, tmpE1, tmpM4, tmpQ1, tmpScale, tmpV1 } from '../core/scratch.js';
import { addLampBloom } from './roomHelpers.js';
import {
  createArtPrintTexture,
  createCreativeRugTexture,
  createMoonHazeTexture,
  createOakFloorTexture,
  createSparkTexture,
  createWarmGlowTexture
} from './roomTextures.js';
import { PILE_Z } from './seatingLayout.js';
import { buildFeatureWallSofa } from './zones/alcoveSofa.js';
import { buildFireplaceWall } from './zones/fireplaceWall.js';
import { buildCredenzaDoorAndPlants } from './zones/sideboardDecor.js';
import { buildWindowAndBookshelf } from './zones/windowBookshelf.js';

function buildShellAndChandelier({
  structLambertBatch,
  structBasicBatch,
  decorGroup,
  highGroup,
  bloomTex,
  W,
  D,
  H
}) {
  const wallGeo = new THREE.PlaneGeometry(W, H);
  const span = W - 0.3;

  [
    [0, -D / 2, 0, 0x6d5245, 0, 1],
    [0, D / 2, Math.PI, 0x73584b, 0, -1],
    [-W / 2, 0, Math.PI / 2, 0x715648, 1, 0],
    [W / 2, 0, -Math.PI / 2, 0x6f5447, -1, 0]
  ].forEach(([x, z, ry, c, nx, nz]) => {
    structLambertBatch.add(wallGeo, c, x, H / 2, z, 1, 1, 1, 0, ry, 0);
    structLambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x341f14, x + nx * 0.03, 0.065, z + nz * 0.03, span, 0.13, 0.056, 0, ry, 0);
    structLambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x4d3324, x + nx * 0.018, 0.485, z + nz * 0.018, span, 0.704, 0.032, 0, ry, 0);
    structLambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3b2417, x + nx * 0.035, 0.87, z + nz * 0.035, span, 0.058, 0.068, 0, ry, 0);
    structLambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x432b1d, x + nx * 0.032, H - 0.052, z + nz * 0.032, span, 0.094, 0.062, 0, ry, 0);
  });
  wallGeo.dispose();

  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ].forEach(([sx, sz]) => {
    structLambertBatch.add(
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
  structLambertBatch.add(ceilGeo, 0x47352c, 0, H, 0, 1, 1, 1, Math.PI / 2, 0, 0);
  ceilGeo.dispose();

  [-2.1, PILE_Z, 2.2].forEach((bz) => {
    structLambertBatch.add(SHARED_GEOS.UNIT_BOX, 0x3d2618, 0, H - 0.115, bz, span, 0.22, 0.2);
  });

  structLambertBatch.add(SHARED_GEOS.UNIT_CYL, 0xdca94f, 0, H - 0.24, PILE_Z, 0.1, 0.038, 0.1);
  structLambertBatch.add(SHARED_GEOS.UNIT_CYL, 0x352014, 0, H - 0.46, PILE_Z, 0.015, 0.4, 0.015);

  const pendOuter = new THREE.CylinderGeometry(0.2, 0.4, 0.24, 10, 1, true);
  const pendRim = new THREE.TorusGeometry(0.4, 0.016, 6, 16);
  const pendBulb = new THREE.CylinderGeometry(0.14, 0.24, 0.16, 10);
  structLambertBatch.add(pendOuter, 0xd8a056, 0, H - 0.68, PILE_Z);
  structLambertBatch.add(pendRim, 0x4a2e1d, 0, H - 0.8, PILE_Z, 1, 1, 1, Math.PI / 2, 0, 0);
  structBasicBatch.add(pendBulb, 0xffe4ad, 0, H - 0.69, PILE_Z);
  const highBulb = new THREE.Mesh(
    pendBulb,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe4ad).multiplyScalar(2.45) })
  );
  highBulb.position.set(0, H - 0.69, PILE_Z);
  highGroup.add(highBulb);
  pendOuter.dispose();
  pendRim.dispose();
  addLampBloom(decorGroup, bloomTex, 0, H - 0.7, PILE_Z, 1.75, 0xffd596, 0.46);
  addLampBloom(highGroup, bloomTex, 0, H - 0.72, PILE_Z, 2.55, 0xffd596, 0.58);

  const volCone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 1.95, 2.45, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffe2ae,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  volCone.position.set(0, H - 1.94, PILE_Z);
  highGroup.add(volCone);
}

export function buildCozyLivingRoom(scene) {
  const W = 7.8;
  const D = 7.8;
  const H = 3.25;

  const ecoGroup = new THREE.Group();
  const ecoWalls = new THREE.Mesh(
    new THREE.BoxGeometry(W, H + 0.04, D),
    new THREE.MeshLambertMaterial({ color: 0x5c3e2c, side: THREE.BackSide })
  );
  ecoWalls.position.set(0, H / 2, 0);
  const ecoFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshLambertMaterial({ color: 0x4b3121 })
  );
  ecoFloor.rotation.x = -Math.PI / 2;
  const ecoCarpet = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 36),
    new THREE.MeshLambertMaterial({ color: 0xf4f3ef })
  );
  ecoCarpet.rotation.x = -Math.PI / 2;
  ecoCarpet.position.set(0, 0.0025, PILE_Z);
  ecoGroup.add(ecoWalls, ecoFloor, ecoCarpet);
  ecoGroup.visible = false;
  scene.add(ecoGroup);

  const richGroup = new THREE.Group();
  const decorGroup = new THREE.Group();
  const highGroup = new THREE.Group();
  highGroup.visible = false;
  richGroup.add(decorGroup);
  scene.add(richGroup, highGroup);

  const structLambertBatch = createColorBatcher();
  const structBasicBatch = createColorBatcher();
  const decorLambertBatch = createColorBatcher();
  const decorBasicBatch = createColorBatcher();

  const bloomTex = createWarmGlowTexture();
  const moonHazeTex = createMoonHazeTexture();
  const sparkTex = createSparkTexture();
  const artTextures = [0, 1, 2].map(createArtPrintTexture);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshLambertMaterial({ map: createOakFloorTexture() })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  richGroup.add(floor);

  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 40),
    new THREE.MeshLambertMaterial({ map: createCreativeRugTexture() })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.0025, PILE_Z);
  rug.receiveShadow = true;
  richGroup.add(rug);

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
  decorGroup.add(tassels);

  const ctx = {
    structLambertBatch,
    structBasicBatch,
    decorLambertBatch,
    decorBasicBatch,
    decorGroup,
    highGroup,
    structParent: richGroup,
    bloomTex,
    moonHazeTex,
    sparkTex,
    artTextures,
    W,
    D,
    H
  };

  buildShellAndChandelier(ctx);
  const updateFairyLights = buildFeatureWallSofa(ctx);
  const updateMoonHaze = buildWindowAndBookshelf(ctx);
  const updateFireplace = buildFireplaceWall(ctx);
  buildCredenzaDoorAndPlants(ctx);

  const structSolidMesh = structLambertBatch.buildMesh(
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true })
  );
  if (structSolidMesh) {
    structSolidMesh.receiveShadow = true;
    richGroup.add(structSolidMesh);
  }

  const structGlowMesh = structBasicBatch.buildMesh(
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  if (structGlowMesh) richGroup.add(structGlowMesh);

  const decorSolidMesh = decorLambertBatch.buildMesh(
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true })
  );
  if (decorSolidMesh) {
    decorSolidMesh.receiveShadow = true;
    decorGroup.add(decorSolidMesh);
  }

  const roomDustCount = 80;
  const dustBase = new Float32Array(roomDustCount * 3);
  const dustPos = new Float32Array(roomDustCount * 3);
  for (let i = 0; i < roomDustCount; i++) {
    const angle = i * 2.39996;
    const rad = 0.35 + ((i * 19) % 29) * 0.095;
    dustBase[i * 3] = Math.cos(angle) * rad;
    dustBase[i * 3 + 1] = 0.38 + ((i * 11) % 23) * 0.088;
    dustBase[i * 3 + 2] = PILE_Z + Math.sin(angle) * rad;
    dustPos[i * 3] = dustBase[i * 3];
    dustPos[i * 3 + 1] = dustBase[i * 3 + 1];
    dustPos[i * 3 + 2] = dustBase[i * 3 + 2];
  }
  const dustGeo = new THREE.BufferGeometry();
  const dustAttr = new THREE.BufferAttribute(dustPos, 3);
  dustGeo.setAttribute('position', dustAttr);
  const roomDust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      map: sparkTex,
      color: new THREE.Color(0xffe0aa).multiplyScalar(1.5),
      size: 0.044,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  highGroup.add(roomDust);

  const decorGlowMesh = decorBasicBatch.buildMesh(
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  if (decorGlowMesh) decorGroup.add(decorGlowMesh);

  return {
    decorGroup,
    setGraphicsMode(mode = 'med') {
      const isEco = mode === 'eco';
      const isHigh = mode === 'high';
      ecoGroup.visible = isEco;
      richGroup.visible = !isEco;
      decorGroup.visible = !isEco;
      highGroup.visible = isHigh;
    },
    updateLights(sec, fireLight, mode = 'med') {
      if (mode !== 'eco') {
        updateFairyLights(sec, mode === 'high');
        if (mode === 'high') {
          updateMoonHaze(sec);
          const arr = dustAttr.array;
          for (let i = 0; i < roomDustCount; i++) {
            const idx = i * 3;
            arr[idx] = dustBase[idx] + Math.sin(sec * 0.35 + i * 1.7) * 0.09;
            arr[idx + 1] = dustBase[idx + 1] + Math.cos(sec * 0.45 + i * 1.1) * 0.08;
            arr[idx + 2] = dustBase[idx + 2] + Math.sin(sec * 0.3 + i * 2.3) * 0.09;
          }
          dustAttr.needsUpdate = true;
        }
      }
      updateFireplace(sec, fireLight, mode);
    }
  };
}
