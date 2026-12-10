import * as THREE from 'three';
import { FACE_META, sanitizeAvatarConfig } from '@uno/shared';
import { createColorBatcher } from '../core/batchUtils.js';
import { tmpV1, tmpV2, tmpV3, tmpV4 } from '../core/scratch.js';
import { FORE_ARM_LEN, UPPER_ARM_LEN, getAvatarGeos, getHeadSurfaceFrame } from './avatarGeos.js';
import { createPatternMaterial } from './avatarPatterns.js';
import presets from './data/avatarPresets.json' with { type: 'json' };
import { buildArticulatedArmSide, populateBody, populateLegs } from './parts/bodyParts.js';
import { populateDynamicFace, populateFace, populateHead } from './parts/headParts.js';
import { applyCelebrationPose } from './avatarDance.js';

const UP_Y = new THREE.Vector3(0, 1, 0);
const POLE_L = new THREE.Vector3(0.85, -0.55, -0.2).normalize();
const POLE_R = new THREE.Vector3(-0.85, -0.55, -0.2).normalize();
const TMP_WRIST = new THREE.Vector3();

function scaleHex(cssHex, mult) {
  return new THREE.Color(cssHex).multiplyScalar(mult).getHex();
}

function pickHeroCapeHex(bodyCss) {
  const c = new THREE.Color(bodyCss);
  if (c.r > 0.65 && c.g < 0.45) return '#1E202B';
  return '#DC3535';
}

function resolveAvatarColors(cfg, mutedDim, ghost, mannequin = false) {
  if (ghost) return presets.ghostColorsHex;
  const bodyCol = new THREE.Color(cfg.body.c);
  const lum = bodyCol.r * 0.299 + bodyCol.g * 0.587 + bodyCol.b * 0.114;
  const skinCss = mannequin ? '#C6CEDD' : cfg.skin.c;
  const noseMult = mannequin ? 0.94 : 0.94;
  return {
    skin: scaleHex(skinCss, mutedDim),
    nose: scaleHex(skinCss, mutedDim * noseMult),
    body: scaleHex(cfg.body.c, mutedDim),
    bodyTrim: scaleHex(cfg.body.c, mutedDim * (lum < 0.12 ? 0.72 : 0.84)),
    cord: scaleHex(lum > 0.55 ? '#262833' : '#F5F5F7', mutedDim),
    tie: scaleHex(lum < 0.25 ? '#DC3535' : '#1E202B', mutedDim),
    gold: scaleHex('#E5A93B', mutedDim),
    heroCape: scaleHex(pickHeroCapeHex(cfg.body.c), mutedDim),
    legs: scaleHex(cfg.legs.c, mutedDim),
    legsTrim: scaleHex(cfg.legs.c, mutedDim * 0.82),
    head: scaleHex(cfg.head.c, mutedDim),
    headTrim: scaleHex(cfg.head.c, mutedDim * 0.82),
    underHair: scaleHex(mannequin ? '#8C96A8' : '#2C1D17', mutedDim),
    eyes: scaleHex(cfg.eyes.c, mutedDim),
    face: scaleHex(cfg.face.c, mutedDim),
    faceTrim: scaleHex(cfg.face.c, mutedDim * 0.82),
    wrist: scaleHex(cfg.wrist.c, mutedDim),
    wristTrim: scaleHex(cfg.wrist.c, mutedDim * 0.8),
    sock: scaleHex('#F4F3EF', mutedDim),
    dark: scaleHex('#1E202B', mutedDim),
    white: scaleHex('#FFFFFF', mutedDim)
  };
}

function createEmitter(batched, batch, group, mats, colors) {
  return (key, geo, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    if (batched) {
      batch.add(geo, colors[key], x, y, z, sx, sy, sz, rx, ry, rz);
      return;
    }
    const mesh = new THREE.Mesh(geo, mats[key]);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    group.add(mesh);
  };
}

function solveArmIK(side, arm, wristTarget) {
  const pole = side > 0 ? POLE_L : POLE_R;
  const shoulder = arm.upperGrp.position;

  tmpV1.subVectors(wristTarget, shoulder);
  const rawDist = tmpV1.length();
  const maxReach = UPPER_ARM_LEN + FORE_ARM_LEN - 0.008;
  const dist = THREE.MathUtils.clamp(rawDist, 0.08, maxReach);
  if (rawDist > 1e-5) tmpV1.multiplyScalar(1 / rawDist);
  else tmpV1.set(0, -1, 0);

  const cosA = THREE.MathUtils.clamp(
    (UPPER_ARM_LEN * UPPER_ARM_LEN + dist * dist - FORE_ARM_LEN * FORE_ARM_LEN) /
      (2 * UPPER_ARM_LEN * dist),
    -1,
    1
  );
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  tmpV2.copy(pole).addScaledVector(tmpV1, -pole.dot(tmpV1));
  if (tmpV2.lengthSq() > 1e-6) tmpV2.normalize();
  else tmpV2.set(side, 0, 0);

  // tmpV3 = analytical elbow point E
  tmpV3
    .copy(shoulder)
    .addScaledVector(tmpV1, UPPER_ARM_LEN * cosA)
    .addScaledVector(tmpV2, UPPER_ARM_LEN * sinA);

  tmpV4.subVectors(tmpV3, shoulder).normalize();
  arm.upperGrp.quaternion.setFromUnitVectors(UP_Y, tmpV4);

  arm.foreGrp.position.copy(tmpV3);
  tmpV4.subVectors(wristTarget, tmpV3);
  if (tmpV4.lengthSq() > 1e-6) tmpV4.normalize();
  else tmpV4.set(0, 0, 1);
  arm.foreGrp.quaternion.setFromUnitVectors(UP_Y, tmpV4);
}

export function buildStylizedAvatar(
  rawConfig,
  {
    batched = false,
    mutedDim = 1,
    ghost = false,
    mannequin = false,
    mannequinPart = null,
    pose = 'hold'
  } = {}
) {
  const cfg = sanitizeAvatarConfig(rawConfig);
  const geos = getAvatarGeos();
  const faceMeta = ghost ? null : FACE_META[cfg.face.s];
  const needsDoubleSide =
    !ghost && (cfg.head.s === 12 || cfg.body.s === 10 || cfg.body.s === 11 || cfg.body.s === 14);
  const colors = resolveAvatarColors(cfg, mutedDim, ghost, mannequin);

  const clay = (hex, roughness = 0.8, metalness = 0.02, extra = {}) =>
    new THREE.MeshStandardMaterial({ color: hex, roughness, metalness, ...extra });

  const mats = batched
    ? null
    : {
        skin: clay(colors.skin, 0.78),
        nose: clay(colors.nose, 0.78),
        body: clay(colors.body, 0.82, 0.02, {
          side: cfg.body.s === 10 || cfg.body.s === 11 ? THREE.DoubleSide : THREE.FrontSide
        }),
        bodyTrim: clay(colors.bodyTrim, 0.85),
        cord: clay(colors.cord, 0.82),
        tie: clay(colors.tie, 0.78),
        gold: clay(colors.gold, 0.45, 0.25),
        heroCape: clay(colors.heroCape, 0.82, 0.02, {
          side: cfg.body.s === 14 ? THREE.DoubleSide : THREE.FrontSide
        }),
        legs: clay(colors.legs, 0.84),
        legsTrim: clay(colors.legsTrim, 0.86),
        head: clay(colors.head, 0.82, 0.02, {
          side: cfg.head.s === 12 ? THREE.DoubleSide : THREE.FrontSide
        }),
        headTrim: clay(colors.headTrim, 0.85),
        underHair: clay(colors.underHair, 0.84),
        eyes: clay(colors.eyes, 0.55),
        face: clay(colors.face, 0.78),
        faceTrim: clay(colors.faceTrim, 0.82),
        wrist: clay(colors.wrist, 0.65),
        wristTrim: clay(colors.wristTrim, 0.72),
        sock: clay(colors.sock, 0.8),
        dark: clay(colors.dark, 0.68),
        white: clay(colors.white, 0.8)
      };

  const batchMat = batched
    ? new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.02,
        side: needsDoubleSide ? THREE.DoubleSide : THREE.FrontSide
      })
    : null;

  const armMatCache = new Map();
  const getArmMat = (key) => {
    if (!batched) return mats[key];
    if (armMatCache.has(key)) return armMatCache.get(key);
    const m = clay(colors[key], key === 'skin' ? 0.78 : 0.82);
    armMatCache.set(key, m);
    return m;
  };

  const root = new THREE.Group();
  const legsGrp = new THREE.Group();
  const upperGrp = new THREE.Group();
  upperGrp.position.set(0, 0.118, 0);

  const armPivot = new THREE.Group();
  armPivot.position.set(0, 0.376, 0);

  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.485, 0.005);
  headGrp.rotation.order = 'YXZ';

  const headCenterGrp = new THREE.Group();
  headCenterGrp.position.set(0, 0.155, 0);
  headGrp.add(headCenterGrp);

  const showLegs = !mannequinPart || mannequinPart === 'legs';
  const showTorso = !mannequinPart || mannequinPart === 'body';
  const showArms = !mannequinPart || mannequinPart === 'body' || mannequinPart === 'wrist';
  const showHead =
    !mannequinPart || mannequinPart === 'head' || mannequinPart === 'face' || mannequinPart === 'body';

  const legS = ghost ? 1 : cfg.legs.s;
  const bodyS = ghost ? 2 : mannequinPart === 'wrist' ? 10 : cfg.body.s;
  const wristS = ghost ? 0 : cfg.wrist.s;
  const headS = ghost || (mannequinPart && mannequinPart !== 'head') ? 0 : cfg.head.s;
  const faceS = ghost || (mannequinPart && mannequinPart !== 'face') ? 0 : cfg.face.s;

  const hasLegPattern = showLegs && !ghost && (legS === 8 || legS === 12);
  const bodyPatternKind =
    showTorso && !ghost && (bodyS === 13 ? 'hawaiian' : bodyS === 14 ? 'superhero' : null);
  const facePatternKind =
    showHead &&
    !ghost &&
    (faceS === 12 ? 'spiderMask' : faceS === 20 ? 'luchadorMask' : faceS === 21 ? 'kitsuneMask' : null);

  if (showLegs) {
    const legsBatch = batched ? createColorBatcher() : null;
    populateLegs(createEmitter(batched, legsBatch, legsGrp, mats, colors), legS, geos, {
      patterned: hasLegPattern
    });
    if (batched) {
      const m = legsBatch.buildMesh(batchMat);
      if (m) legsGrp.add(m);
    }
  }

  let legPatternMesh = null;
  if (hasLegPattern) {
    const legPatKind = legS === 8 ? 'boxers' : 'pajama';
    const legPatMat = createPatternMaterial(legPatKind, cfg.legs.c, mutedDim);
    const addPatLeg = (geo, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, legPatMat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      legsGrp.add(m);
      return m;
    };
    if (legS === 8) {
      legPatternMesh = addPatLeg(geos.sphere, 0, 0.09, -0.015, 0.214, 0.094, 0.178);
      addPatLeg(geos.wideBoxerL);
      addPatLeg(geos.wideBoxerR);
    } else {
      legPatternMesh = addPatLeg(geos.sphere, 0, 0.09, -0.015, 0.21, 0.092, 0.175);
      addPatLeg(geos.thighR);
      addPatLeg(geos.thighL);
      addPatLeg(geos.shinRSlices.full);
      addPatLeg(geos.shinLSlices.full);
    }
  }

  if (showTorso) {
    const torsoBatch = batched ? createColorBatcher() : null;
    populateBody(createEmitter(batched, torsoBatch, upperGrp, mats, colors), bodyS, geos, {
      patterned: Boolean(bodyPatternKind)
    });
    if (batched) {
      const m = torsoBatch.buildMesh(batchMat);
      if (m) upperGrp.add(m);
    }
  } else if (mannequinPart === 'head' || mannequinPart === 'face') {
    const neckEmit = createEmitter(false, null, upperGrp, mats, colors);
    neckEmit('skin', geos.neck, 0, 0.482, 0.005);
  }

  let bodyPatternMesh = null;
  if (bodyPatternKind) {
    bodyPatternMesh = new THREE.Mesh(
      geos.torso,
      createPatternMaterial(bodyPatternKind, cfg.body.c, mutedDim)
    );
    upperGrp.add(bodyPatternMesh);
  }

  const leftArm = buildArticulatedArmSide({ side: 1, bodyS, wristS, getMat: getArmMat, geos });
  const rightArm = buildArticulatedArmSide({ side: -1, bodyS, wristS, getMat: getArmMat, geos });
  if (showArms) {
    armPivot.add(
      leftArm.upperGrp,
      leftArm.foreGrp,
      leftArm.handGrp,
      rightArm.upperGrp,
      rightArm.foreGrp,
      rightArm.handGrp
    );
    upperGrp.add(armPivot);
  }

  let capY = 0.385;
  let dynamicFace = { eyeGrps: [], faceRig: null };
  let facePatternMesh = null;
  if (showHead) {
    const headBatch = batched ? createColorBatcher() : null;
    const headEmit = createEmitter(batched, headBatch, headCenterGrp, mats, colors);
    headEmit('skin', geos.head, 0, 0, 0);

    if (!(!ghost && (headS === 12 || headS === 13 || headS === 14))) {
      [-1, 1].forEach((side) => {
        headEmit('skin', geos.sphere, side * 0.205, -0.01, -0.006, 0.036, 0.044, 0.03, 0, 0, -side * 0.12);
      });
    }

    if (ghost || !faceMeta?.hidesNose) {
      const noseF = getHeadSurfaceFrame(-0.022, 0);
      headEmit(
        'nose',
        geos.sphereLo,
        noseF.pos.x + noseF.normal.x * 0.005,
        noseF.pos.y + noseF.normal.y * 0.005,
        noseF.pos.z + noseF.normal.z * 0.005,
        0.015,
        0.011,
        0.013
      );
    }
    if (!ghost && faceS !== 0) populateFace(headEmit, faceS, geos);
    capY = populateHead(headEmit, headS, geos) + 0.155;

    if (batched) {
      const m = headBatch.buildMesh(batchMat);
      if (m) headCenterGrp.add(m);
    }

    if (facePatternKind) {
      facePatternMesh = new THREE.Mesh(
        geos.frontMaskGeo,
        createPatternMaterial(facePatternKind, cfg.face.c, mutedDim, THREE.DoubleSide)
      );
      headCenterGrp.add(facePatternMesh);
    }

    if (!ghost && !mannequin) {
      dynamicFace = populateDynamicFace(headCenterGrp, cfg, colors, mats, batched, geos);
    }

    upperGrp.add(headGrp);
  }

  if (showLegs) root.add(legsGrp);
  if (showTorso || showArms || showHead) root.add(upperGrp);

  const armState = {
    poseBlend: pose === 'relaxed' ? 0 : 1,
    targetPose: pose === 'relaxed' ? 0 : 1,
    curSpread: 0.112,
    targetSpread: 0.112,
    curHandY: -0.166,
    targetHandY: -0.166,
    curHandZ: 0.236,
    targetHandZ: 0.236,
    curSlantZ: 0,
    targetSlantZ: 0,
    curTilt: 0.12,
    targetTilt: 0.12
  };

  function applyArmPositions(sec = 0) {
    const p = armState.poseBlend;
    const breathArm = Math.sin(sec * 2.0 - 0.5) * 0.014;
    armPivot.rotation.x = THREE.MathUtils.lerp(0.24, 0, p) + breathArm;

    const holdLX = armState.curSpread;
    const holdRX = -armState.curSpread;
    const holdY = armState.curHandY;
    const holdLZ = armState.curHandZ + armState.curSlantZ;
    const holdRZ = armState.curHandZ;

    const relX = 0.205;
    const relY = -0.255;
    const relZ = 0.145;

    // left wrist & hand
    const lx = THREE.MathUtils.lerp(relX, holdLX, p);
    const ly = THREE.MathUtils.lerp(relY, holdY, p);
    const lz = THREE.MathUtils.lerp(relZ, holdLZ, p);
    TMP_WRIST.set(lx + 0.011 * p, ly, lz - 0.014 * p);
    solveArmIK(1, leftArm, TMP_WRIST);
    leftArm.handGrp.position.set(lx, ly, lz);
    leftArm.handGrp.rotation.set(
      THREE.MathUtils.lerp(0.05, -0.16, p),
      THREE.MathUtils.lerp(-0.12, -0.24, p),
      THREE.MathUtils.lerp(0.05, 0.06 + armState.curTilt, p)
    );

    // right wrist & hand
    const rx = THREE.MathUtils.lerp(-relX, holdRX, p);
    const ry = THREE.MathUtils.lerp(relY, holdY, p);
    const rz = THREE.MathUtils.lerp(relZ, holdRZ, p);
    TMP_WRIST.set(rx - 0.011 * p, ry, rz - 0.014 * p);
    solveArmIK(-1, rightArm, TMP_WRIST);
    rightArm.handGrp.position.set(rx, ry, rz);
    rightArm.handGrp.rotation.set(
      THREE.MathUtils.lerp(0.05, -0.16, p),
      THREE.MathUtils.lerp(0.12, 0.24, p),
      THREE.MathUtils.lerp(-0.05, -(0.06 + armState.curTilt), p)
    );
  }

  function setCardHold(cardCount, cardScale = 0.52, immediate = false) {
    const n = Math.max(0, cardCount);
    const cs = cardScale || 0.52;
    const cW = 0.265 * cs;
    const fanN = Math.min(20, n);
    const stepX = fanN <= 1 ? 0 : Math.min(0.04 * (cs / 0.6), (0.36 * (cs / 0.6)) / (fanN - 1));
    const span = Math.max(0, (fanN - 1) * stepX);

    armState.targetPose = n === 0 && pose === 'relaxed' ? 0 : 1;
    armState.targetSpread =
      n === 0 ? 0.112 : THREE.MathUtils.clamp(span * 0.5 + cW * 0.44, 0.058, 0.232);
    armState.targetHandY = -0.178 - (n > 1 ? 0.006 : 0);
    armState.targetHandZ = 0.256;
    armState.targetSlantZ = Math.min(19, Math.max(0, n - 1)) * 0.004;
    armState.targetTilt = n <= 1 ? 0.04 : Math.min(0.2, (fanN - 1) * 0.014);

    if (immediate) {
      armState.poseBlend = armState.targetPose;
      armState.curSpread = armState.targetSpread;
      armState.curHandY = armState.targetHandY;
      armState.curHandZ = armState.targetHandZ;
      armState.curSlantZ = armState.targetSlantZ;
      armState.curTilt = armState.targetTilt;
      applyArmPositions(0);
    }
  }

  function updateArms(dt, sec) {
    const k = 1 - Math.exp(-9 * dt);
    armState.poseBlend = THREE.MathUtils.lerp(armState.poseBlend, armState.targetPose, k);
    armState.curSpread = THREE.MathUtils.lerp(armState.curSpread, armState.targetSpread, k);
    armState.curHandY = THREE.MathUtils.lerp(armState.curHandY, armState.targetHandY, k);
    armState.curHandZ = THREE.MathUtils.lerp(armState.curHandZ, armState.targetHandZ, k);
    armState.curSlantZ = THREE.MathUtils.lerp(armState.curSlantZ, armState.targetSlantZ, k);
    armState.curTilt = THREE.MathUtils.lerp(armState.curTilt, armState.targetTilt, k);
    applyArmPositions(sec);
  }

  function setFaceOnly(enabled) {
    const hideBody = Boolean(enabled);
    legsGrp.visible = !hideBody;
    armPivot.visible = !hideBody;
    for (const child of upperGrp.children) {
      if (child !== headGrp && child !== armPivot) {
        child.visible = !hideBody;
      }
    }
  }

  function updateCelebration(mode, sec, phase = 0) {
    return applyCelebrationPose({
      mode,
      sec,
      phase,
      upper: upperGrp,
      armPivot,
      leftArm,
      rightArm,
      headGrp,
      faceRig: dynamicFace.faceRig,
      solveArmIK,
      wristVec: TMP_WRIST
    });
  }

  applyArmPositions(0);

  function updatePatternMat(mesh, kind, cssHex, nextDim, side = THREE.FrontSide) {
    if (!mesh) return;
    const oldMat = mesh.material;
    mesh.material = createPatternMaterial(kind, cssHex, nextDim, side);
    oldMat.map?.dispose();
    oldMat.dispose();
  }

  function setColors(nextRaw, nextDim = 1) {
    if (!mats) return;
    const next = sanitizeAvatarConfig(nextRaw);
    const bodyCol = new THREE.Color(next.body.c);
    const lum = bodyCol.r * 0.299 + bodyCol.g * 0.587 + bodyCol.b * 0.114;

    mats.skin.color.set(next.skin.c).multiplyScalar(nextDim);
    mats.nose.color.set(next.skin.c).multiplyScalar(nextDim * 0.94);
    mats.body.color.set(next.body.c).multiplyScalar(nextDim);
    mats.bodyTrim.color.set(next.body.c).multiplyScalar(nextDim * (lum < 0.12 ? 0.72 : 0.84));
    mats.cord.color.set(lum > 0.55 ? '#262833' : '#F5F5F7').multiplyScalar(nextDim);
    mats.tie.color.set(lum < 0.25 ? '#DC3535' : '#1E202B').multiplyScalar(nextDim);
    mats.heroCape.color.set(pickHeroCapeHex(next.body.c)).multiplyScalar(nextDim);
    mats.legs.color.set(next.legs.c).multiplyScalar(nextDim);
    mats.legsTrim.color.set(next.legs.c).multiplyScalar(nextDim * 0.82);
    mats.head.color.set(next.head.c).multiplyScalar(nextDim);
    mats.headTrim.color.set(next.head.c).multiplyScalar(nextDim * 0.82);
    mats.eyes.color.set(next.eyes.c).multiplyScalar(nextDim);
    mats.face.color.set(next.face.c).multiplyScalar(nextDim);
    mats.faceTrim.color.set(next.face.c).multiplyScalar(nextDim * 0.82);
    mats.wrist.color.set(next.wrist.c).multiplyScalar(nextDim);
    mats.wristTrim.color.set(next.wrist.c).multiplyScalar(nextDim * 0.8);

    if (facePatternMesh && facePatternKind) {
      updatePatternMat(facePatternMesh, facePatternKind, next.face.c, nextDim, THREE.DoubleSide);
    }
    if (bodyPatternMesh && bodyPatternKind) {
      updatePatternMat(bodyPatternMesh, bodyPatternKind, next.body.c, nextDim);
    }
    if (legPatternMesh) {
      const legPatKind = legS === 8 ? 'boxers' : 'pajama';
      const newMat = createPatternMaterial(legPatKind, next.legs.c, nextDim);
      const oldMat = legPatternMesh.material;
      legsGrp.traverse((node) => {
        if (node.material === oldMat) node.material = newMat;
      });
      oldMat.map?.dispose();
      oldMat.dispose();
    }
  }

  return {
    root,
    legsGrp,
    upper: upperGrp,
    armsGrp: armPivot,
    armPivot,
    hands: [leftArm.handGrp, rightArm.handGrp],
    headGrp,
    headCenterGrp,
    eyeGrps: dynamicFace.eyeGrps,
    faceRig: dynamicFace.faceRig,
    capY,
    hasEyesOpen: Boolean(dynamicFace.faceRig?.hasEyesOpen),
    setColors,
    setCardHold,
    updateArms,
    setFaceOnly,
    updateCelebration,
    configKey: JSON.stringify([
      cfg.skin.s,
      cfg.head.s,
      cfg.eyes.s,
      cfg.face.s,
      cfg.body.s,
      cfg.wrist.s,
      cfg.legs.s
    ])
  };
}
