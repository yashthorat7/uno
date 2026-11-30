import * as THREE from 'three';
import { buildSharedGeoSet, disposeSceneObject } from '../core/scratch.js';
import { createWebGLViewport, startVisibilityRaf } from '../core/viewport.js';
import { createSoftShadowTex, getAvatarGeos, getAvatarSharedSet } from './avatarGeos.js';
import { buildStylizedAvatar } from './avatarModel.js';
import presets from './data/avatarPresets.json' with { type: 'json' };

const { ghostConfig: GHOST_CFG } = presets;

export function createLobbyStage(container) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-180, 180, 180, -180, 1, 1000);
  camera.position.set(0, 420, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);

  const renderer = createWebGLViewport({ alpha: true, pixelRatioCap: 2.25, exposure: 1.08 });
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x6e7fa8, 1.35));
  const keyLight = new THREE.DirectionalLight(0xfff7ec, 1.9);
  keyLight.position.set(220, 440, -190);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xdbeaff, 0.85);
  rimLight.position.set(-220, 260, 210);
  scene.add(rimLight);

  const geos = getAvatarGeos();
  const sharedSet = buildSharedGeoSet(getAvatarSharedSet());
  const shadowTex = createSoftShadowTex();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  });
  const shadowGhostMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    toneMapped: false
  });

  const slots = Array.from({ length: 10 }, () => {
    const holder = new THREE.Group();
    const sh = new THREE.Mesh(geos.shadowPlane, shadowGhostMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(0, 0.004, 0.12);
    holder.add(sh);
    holder.visible = false;
    scene.add(holder);
    return {
      holder,
      sh,
      rig: null,
      signature: '',
      occupied: false,
      targetX: 0,
      targetZ: 0,
      curX: 0,
      curZ: 0,
      targetScale: 108,
      curScale: 108,
      targetRotY: 0,
      swayBlend: 0,
      seed: Math.random() * 6.28
    };
  });

  let snappedInitial = false;
  let stageCx = 0;
  let stageCy = 0;

  function resize(w, h) {
    const rw = Math.max(1, Math.round(w));
    const rh = Math.max(1, Math.round(h));
    camera.left = -rw / 2;
    camera.right = rw / 2;
    camera.top = rh / 2;
    camera.bottom = -rh / 2;
    camera.updateProjectionMatrix();
    renderer.setSize(rw, rh, false);
  }

  resize(container.clientWidth || 360, container.clientHeight || 420);

  function setDragPose(fromIndex, curX, curY) {
    const slot = slots[fromIndex];
    if (!slot || !slot.holder.visible) return;
    const x = curX - stageCx;
    const z = curY - stageCy;
    slot.targetX = x;
    slot.targetZ = z;
    slot.curX = x;
    slot.curZ = z;
  }

  function syncSeats(seatEntries, { cx, cy, seatScale, dragState }) {
    stageCx = cx;
    stageCy = cy;

    slots.forEach((slot, i) => {
      if (i >= seatEntries.length) {
        slot.holder.visible = false;
        return;
      }

      const { seat, pt, muted } = seatEntries[i];
      const isDragging = dragState && dragState.fromIndex === i;
      const isEmptyHover =
        dragState && dragState.hoverIndex === i && dragState.fromIndex !== i && !seat;
      const px = isDragging && dragState.curX !== undefined ? dragState.curX : pt.x;
      const py = isDragging && dragState.curY !== undefined ? dragState.curY : pt.y;
      const cfg = seat ? seat.avatarConfig : GHOST_CFG;
      const dim = seat && muted ? 0.72 : 1;
      const sig = `${Boolean(seat)}|${JSON.stringify(cfg)}|${dim}`;
      const occupancyChanged = slot.occupied !== Boolean(seat);

      if (slot.signature !== sig) {
        if (slot.rig) {
          slot.holder.remove(slot.rig.root);
          disposeSceneObject(slot.rig.root, sharedSet);
        }
        slot.rig = buildStylizedAvatar(cfg, {
          batched: true,
          mutedDim: dim,
          ghost: !seat,
          pose: 'relaxed'
        });
        slot.rig.root.position.set(0, 0, -0.08);
        slot.holder.add(slot.rig.root);
        slot.sh.material = seat ? shadowMat : shadowGhostMat;
        slot.occupied = Boolean(seat);
        slot.signature = sig;
      }

      slot.holder.visible = !isEmptyHover;
      slot.targetX = px - cx;
      slot.targetZ = py - cy;
      slot.targetRotY = pt.rotY;
      slot.targetScale = isDragging ? seatScale * 1.12 : seat ? seatScale : seatScale * 0.9;

      if (!snappedInitial || isDragging || occupancyChanged) {
        slot.curX = slot.targetX;
        slot.curZ = slot.targetZ;
        slot.curScale = slot.targetScale;
        if (occupancyChanged || !snappedInitial) slot.swayBlend = 0;
      }
      slot.holder.position.y = isDragging ? 40 : seat ? 4 : 0;
    });

    if (!snappedInitial) {
      snappedInitial = true;
      for (const slot of slots) {
        if (!slot.holder.visible) continue;
        slot.holder.position.x = slot.curX;
        slot.holder.position.z = slot.curZ;
        slot.holder.scale.setScalar(slot.curScale);
        slot.holder.rotation.y = slot.targetRotY;
      }
      renderer.render(scene, camera);
    }
  }

  const stopLoop = startVisibilityRaf((dt, sec) => {
    const k = 1 - Math.exp(-22 * dt);

    for (const slot of slots) {
      if (!slot.holder.visible || !slot.rig) continue;
      slot.curX = THREE.MathUtils.lerp(slot.curX, slot.targetX, k);
      slot.curZ = THREE.MathUtils.lerp(slot.curZ, slot.targetZ, k);
      slot.curScale = THREE.MathUtils.lerp(slot.curScale, slot.targetScale, k);
      slot.holder.position.x = slot.curX;
      slot.holder.position.z = slot.curZ;
      slot.holder.scale.setScalar(slot.curScale);
      slot.holder.rotation.y = slot.targetRotY;

      if (slot.occupied && snappedInitial) {
        slot.swayBlend = Math.min(1, slot.swayBlend + dt * 1.6);
        const breath = 1 + Math.sin(sec * 2.1 + slot.seed) * 0.018;
        slot.rig.upper.scale.set(breath, 1, breath);
        slot.rig.headGrp.rotation.y = Math.sin(sec * 0.85 + slot.seed) * 0.14 * slot.swayBlend;
        slot.rig.updateArms?.(dt, sec);
      } else {
        slot.swayBlend = 0;
        slot.rig.upper.scale.set(1, 1, 1);
        slot.rig.headGrp.rotation.y = 0;
      }
    }

    renderer.render(scene, camera);
  });

  return {
    resize,
    syncSeats,
    setDragPose,
    dispose() {
      stopLoop();
      disposeSceneObject(scene, sharedSet);
      shadowTex.dispose();
      shadowMat.dispose();
      shadowGhostMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
