import * as THREE from 'three';
import { SHARED_GEOS, tmpE1, tmpM4, tmpQ1, tmpScale, tmpV1 } from '../core/scratch.js';
import { createRadialGlowTexture } from './roomTextures.js';
import { PILE_Z, computeDrawPilePose } from './seatingLayout.js';

export function buildPropsAndShadows(scene, seatLayouts = [], localId = null) {
  const shadowMat = new THREE.MeshBasicMaterial({
    map: createRadialGlowTexture(
      [
        [0, 'rgba(10, 5, 2, 0.52)'],
        [0.55, 'rgba(10, 5, 2, 0.24)'],
        [1, 'rgba(10, 5, 2, 0)']
      ],
      false
    ),
    transparent: true,
    depthWrite: false
  });

  const seatShadowInst = new THREE.InstancedMesh(SHARED_GEOS.UNIT_PLANE, shadowMat, 10);
  const deckShadowInst = new THREE.InstancedMesh(SHARED_GEOS.UNIT_PLANE, shadowMat, 2);
  seatShadowInst.renderOrder = 2;
  deckShadowInst.renderOrder = 2;
  seatShadowInst.frustumCulled = false;
  scene.add(seatShadowInst, deckShadowInst);

  tmpE1.set(-Math.PI / 2, 0, 0);
  tmpQ1.setFromEuler(tmpE1);

  function updateDeckShadows(deckScale = 1, drawPose = null) {
    const pose = drawPose || computeDrawPilePose([], { deckScale });
    tmpScale.set(0.42 * deckScale, 0.54 * deckScale, 1);

    tmpE1.set(-Math.PI / 2, pose.rotY || 0, 0, 'YXZ');
    tmpQ1.setFromEuler(tmpE1);
    tmpV1.set(pose.x, 0.0045, pose.z);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    deckShadowInst.setMatrixAt(0, tmpM4);

    tmpE1.set(-Math.PI / 2, 0, 0, 'YXZ');
    tmpQ1.setFromEuler(tmpE1);
    tmpV1.set(0, 0.0045, PILE_Z);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    deckShadowInst.setMatrixAt(1, tmpM4);

    deckShadowInst.instanceMatrix.needsUpdate = true;
  }

  function updateSeatShadows(layouts = [], skipId = localId) {
    tmpE1.set(-Math.PI / 2, 0, 0);
    tmpQ1.setFromEuler(tmpE1);
    let idx = 0;
    for (const s of layouts) {
      if ((skipId ? s.id === skipId : s.seatIndex === 0) || idx >= 10) continue;
      tmpV1.set(s.x, 0.0045, s.z);
      tmpScale.set(0.95, 0.95, 1);
      tmpM4.compose(tmpV1, tmpQ1, tmpScale);
      seatShadowInst.setMatrixAt(idx++, tmpM4);
    }
    seatShadowInst.count = idx;
    seatShadowInst.instanceMatrix.needsUpdate = true;
  }

  function setTableShadowsVisible(visible) {
    const show = Boolean(visible);
    seatShadowInst.visible = show;
    deckShadowInst.visible = show;
  }

  updateDeckShadows(1);
  updateSeatShadows(seatLayouts, localId);
  return { updateSeatShadows, updateDeckShadows, setTableShadowsVisible };
}
