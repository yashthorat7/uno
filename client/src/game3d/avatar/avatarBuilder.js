import * as THREE from 'three';
import { sanitizeAvatarConfig } from '@uno/shared';
import {
  HIT_PLANE_MAT,
  SHARED_GEOS,
  buildSharedGeoSet,
  disposeSceneObject
} from '../core/scratch.js';
import { createWebGLViewport, startVisibilityRaf, stepBlink } from '../core/viewport.js';
import { createEmoteSystem } from '../interaction/emoteSystem.js';
import { createSoftShadowTex, getAvatarSharedSet } from './avatarGeos.js';
import { buildStylizedAvatar } from './avatarModel.js';
import presets from './data/avatarPresets.json' with { type: 'json' };

export function createPaperCap(rank) {
  const pal = presets.paperCapPalettes[rank];
  if (!pal) return null;
  const capM = new THREE.MeshLambertMaterial({
    color: pal.color,
    emissive: pal.emissive,
    emissiveIntensity: 0.45,
    side: THREE.DoubleSide
  });
  return new THREE.Mesh(SHARED_GEOS.PAPER_CROWN, capM);
}

export function createFriendAvatar(seat, { withGameAttachments = true } = {}) {
  const cfg = sanitizeAvatarConfig(seat.avatarConfig);
  const rig = buildStylizedAvatar(cfg, { batched: true, pose: 'hold' });
  const root = rig.root;
  root.position.set(seat.x || 0, 0, seat.z || 0);
  root.rotation.y = seat.rotY || 0;
  if (seat.scale) root.scale.setScalar(seat.scale);

  const capTopY = rig.capY - 0.155;
  const chestBadgeY = 0.32;
  const chestBadgeZ = 0.3;

  const capMount = new THREE.Group();
  capMount.position.set(0, Math.max(0.145, capTopY - 0.075), -0.008);
  capMount.rotation.set(-0.04, 0.18, -0.06);
  capMount.scale.setScalar(0.001);
  capMount.visible = false;
  rig.headCenterGrp.add(capMount);

  let wildOrb = null;
  let unoBadge = null;
  if (withGameAttachments) {
    wildOrb = new THREE.Sprite(
      new THREE.SpriteMaterial({
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false
      })
    );
    wildOrb.scale.set(0.22, 0.22, 1);
    wildOrb.position.set(0, chestBadgeY, chestBadgeZ);
    wildOrb.visible = false;
    wildOrb.renderOrder = 60;
    rig.upper.add(wildOrb);

    unoBadge = new THREE.Sprite(
      new THREE.SpriteMaterial({
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false
      })
    );
    unoBadge.scale.set(0.28, 0.28, 1);
    unoBadge.position.set(0, chestBadgeY, chestBadgeZ);
    unoBadge.visible = false;
    unoBadge.renderOrder = 62;
    rig.upper.add(unoBadge);
  }

  const cardFanGrp = new THREE.Group();
  cardFanGrp.position.set(0, -0.145, 0.266);
  rig.armPivot.add(cardFanGrp);

  let hitMesh = null;
  if (withGameAttachments && seat.id) {
    hitMesh = new THREE.Mesh(SHARED_GEOS.UNIT_CYL, HIT_PLANE_MAT);
    hitMesh.scale.set(0.32, 0.98, 0.32);
    hitMesh.position.set(0, 0.52, 0);
    hitMesh.userData = { isOpponent: true, opponentId: seat.id, opponentName: seat.name };
    root.add(hitMesh);
  }

  return {
    id: seat.id,
    name: seat.name,
    seatIndex: seat.seatIndex || 0,
    ringAngle: seat.ringAngle || 0,
    root,
    legsGrp: rig.legsGrp,
    upper: rig.upper,
    headGrp: rig.headGrp,
    armsGrp: rig.armsGrp,
    armPivot: rig.armPivot,
    eyeGrps: rig.eyeGrps,
    faceRig: rig.faceRig,
    cardFanGrp,
    setCardHold: rig.setCardHold,
    updateArms: rig.updateArms,
    setFaceOnly: rig.setFaceOnly,
    updateCelebration: rig.updateCelebration,
    capMount,
    wildOrb,
    unoBadge,
    chestBadgeY,
    hitMesh,
    capPop: 0,
    hasCap: false,
    wildTimerSec: 0,
    wildTargetAlpha: 0,
    wildAlpha: 0,
    unoDelaySec: 0,
    unoTimerSec: 0,
    unoAlpha: 0,
    pendingBadge: null,
    pendingBadgeDelaySec: 0,
    phase: (seat.seatIndex || 0) * 1.9,
    lean: 0,
    nextBlink: 1.5 + Math.random() * 3.0,
    blinkProg: 0,
    remoteLookYaw: 0,
    remoteLookPitch: 0,
    hasRemoteLook: false,
    gazeYaw: 0,
    gazePitch: 0,
    gazeRoll: 0,
    emojiTimer: 0,
    emoteId: null,
    emoteHeadYaw: 0,
    emoteHeadPitch: 0,
    emoteHeadRoll: 0,
    emoteLockGaze: false,
    speakLevel: 0,
    speakPhase: 0
  };
}

export function createAvatarPreview(container, initialConfig) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 20);
  const renderer = createWebGLViewport({ alpha: true, pixelRatioCap: 2.25, exposure: 1.06 });
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xfffef9, 0xa0aec9, 1.4));
  const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
  keyLight.position.set(2.2, 3.6, 2.8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xd4e6ff, 0.85);
  rimLight.position.set(-2.5, 2.2, -1.8);
  scene.add(rimLight);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: createSoftShadowTex(),
    transparent: true,
    depthWrite: false,
    toneMapped: false
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.9), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.002, 0.1);
  scene.add(shadow);

  const sharedSet = buildSharedGeoSet(getAvatarSharedSet());
  const emotes = createEmoteSystem();
  const emoteState = {
    faceRig: null,
    emojiTimer: 0,
    emoteId: null,
    emoteHeadYaw: 0,
    emoteHeadPitch: 0,
    emoteHeadRoll: 0,
    emoteLockGaze: false
  };
  let rig = null;
  let currentCfg = sanitizeAvatarConfig(initialConfig);
  let popAmt = 0;

  function buildOrUpdate(cfg, pop = false) {
    currentCfg = sanitizeAvatarConfig(cfg);
    const nextKey = JSON.stringify([
      currentCfg.skin.s,
      currentCfg.head.s,
      currentCfg.eyes.s,
      currentCfg.face.s,
      currentCfg.body.s,
      currentCfg.wrist.s,
      currentCfg.legs.s
    ]);
    if (rig && rig.configKey === nextKey) {
      rig.setColors(currentCfg, 1);
    } else {
      if (rig) {
        scene.remove(rig.root);
        disposeSceneObject(rig.root, sharedSet);
      }
      rig = buildStylizedAvatar(currentCfg, { batched: false, pose: 'hold' });
      emoteState.faceRig = rig.faceRig;
      scene.add(rig.root);
    }
    if (pop) popAmt = 1;
  }

  buildOrUpdate(currentCfg, false);

  function fitCamera() {
    const w = container.clientWidth || 360;
    const h = container.clientHeight || 360;
    const aspect = w / h;
    const halfTanV = Math.tan(THREE.MathUtils.degToRad(15.5));
    const dist = Math.max(0.65 / halfTanV, 0.54 / (halfTanV * aspect)) * 1.12 + 0.34;
    camera.aspect = aspect;
    camera.position.set(0, 0.44 + dist * 0.16, 0.05 + dist);
    camera.lookAt(0, 0.44, 0.04);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
  }

  const ro = new ResizeObserver(fitCamera);
  ro.observe(container);
  fitCamera();

  const MAX_ROT = THREE.MathUtils.degToRad(165);
  let rotY = 0.22;
  let targetY = 0.22;
  let velY = 0;
  let dragging = false;
  let ptrId = null;
  let lastX = 0;
  const blinkState = { nextBlink: 2.2, blinkProg: 0 };

  const dom = renderer.domElement;
  const onDown = (e) => {
    dragging = true;
    ptrId = e.pointerId;
    lastX = e.clientX;
    velY = 0;
    dom.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging || e.pointerId !== ptrId) return;
    const delta = (e.clientX - lastX) * 0.0085;
    lastX = e.clientX;
    targetY = THREE.MathUtils.clamp(targetY + delta, -MAX_ROT, MAX_ROT);
    velY = delta * 18;
  };
  const stopDrag = (e) => {
    if (e.pointerId !== ptrId) return;
    dragging = false;
    ptrId = null;
  };
  const onDblClick = () => {
    targetY = 0;
    velY = 0;
  };

  dom.addEventListener('pointerdown', onDown);
  dom.addEventListener('pointermove', onMove);
  dom.addEventListener('pointerup', stopDrag);
  dom.addEventListener('pointercancel', stopDrag);
  dom.addEventListener('dblclick', onDblClick);

  renderer.render(scene, camera);
  const stopLoop = startVisibilityRaf((dt, sec) => {
    if (!dragging && Math.abs(velY) > 0.001) {
      targetY = THREE.MathUtils.clamp(targetY + velY * dt, -MAX_ROT, MAX_ROT);
      velY *= Math.exp(-8 * dt);
    }
    rotY = THREE.MathUtils.lerp(rotY, targetY, 1 - Math.exp(-12 * dt));

    if (rig) {
      rig.root.rotation.y = rotY;
      if (popAmt > 0.001) popAmt = Math.max(0, popAmt - dt * 5.2);
      const bounce = Math.sin(popAmt * Math.PI);
      rig.root.scale.set(1 + bounce * 0.05, 1 - bounce * 0.035, 1 + bounce * 0.05);

      emotes.update(dt, [emoteState]);
      const emoteActive = emoteState.emojiTimer > 0;
      rig.upper.scale.y = 1 + Math.sin(sec * 2.1) * 0.014;
      rig.upper.rotation.z = Math.sin(sec * 1.05) * 0.014;
      rig.headGrp.rotation.x = Math.sin(sec * 1.45) * 0.024 + emoteState.emoteHeadPitch;
      rig.headGrp.rotation.y = Math.sin(sec * 0.72) * 0.052 + emoteState.emoteHeadYaw;
      rig.headGrp.rotation.z = Math.cos(sec * 0.9) * 0.02 + emoteState.emoteHeadRoll;
      rig.updateArms?.(dt, sec);

      if (rig.hasEyesOpen && !emoteActive) stepBlink(blinkState, dt, rig.eyeGrps, 8.0);
    }

    renderer.render(scene, camera);
  });

  return {
    updateConfig: (cfg) => buildOrUpdate(cfg, true),
    triggerEmote(id) {
      if (!id || emoteState.emoteId === id) {
        emoteState.emojiTimer = 0;
        emotes.update(0, [emoteState]);
        return false;
      }
      emotes.triggerEmote(emoteState, { type: 'face', id });
      return true;
    },
    dispose() {
      stopLoop();
      emotes.dispose();
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerup', stopDrag);
      dom.removeEventListener('pointercancel', stopDrag);
      dom.removeEventListener('dblclick', onDblClick);
      disposeSceneObject(scene, sharedSet);
      renderer.dispose();
      dom.remove();
    }
  };
}
