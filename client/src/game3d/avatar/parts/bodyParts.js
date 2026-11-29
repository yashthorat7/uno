import * as THREE from 'three';
import { FORE_ARM_LEN, UPPER_ARM_LEN } from '../avatarGeos.js';

export function populateBody(emit, bodyS, geos) {
  if (bodyS === 10) {
    emit('skin', geos.torso, 0, 0, 0);
    emit('body', geos.banyanCloth, 0, 0, 0);
    emit('skin', geos.neck, 0, 0.482, 0.005);
    return;
  }

  const isOpenJacket = bodyS === 4 || bodyS === 8;
  emit(isOpenJacket ? 'white' : 'body', geos.torso, 0, 0, 0);

  if (bodyS === 2) {
    emit('bodyTrim', geos.hoodieHem, 0, 0.028, 0, 1.04, 0.87, 1.0, Math.PI / 2, 0, 0);
    emit('bodyTrim', geos.pocket, 0, 0, 0);
    emit('bodyTrim', geos.hoodCollar, 0, 0.442, -0.014, 1.02, 1.0, 1.0, Math.PI / 2 + 0.18, 0, 0);
    emit('bodyTrim', geos.sphere, 0, 0.382, -0.155, 0.14, 0.074, 0.08, -0.25, 0, 0);
    emit('cord', geos.cordL, 0, 0, 0);
    emit('cord', geos.cordR, 0, 0, 0);
    emit('cord', geos.sphereLo, 0.046, 0.254, 0.189, 0.0068, 0.009, 0.0068);
    emit('cord', geos.sphereLo, -0.046, 0.254, 0.189, 0.0068, 0.009, 0.0068);
  } else if (bodyS === 3) {
    emit('white', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('white', geos.box, 0, 0.24, 0.194, 0.022, 0.33, 0.022, -0.14, 0, 0);
  } else if (bodyS === 4 || bodyS === 8) {
    emit('body', geos.vestShell, 0, 0, 0, 1.05, 1.0, 0.89);
    emit('white', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    if (bodyS === 8) {
      emit('bodyTrim', geos.collar, 0, 0.43, 0.004, 1.18, 1.18, 1.4, Math.PI / 2, 0, 0);
    }
  } else if (bodyS === 5) {
    emit('bodyTrim', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('white', geos.torsoBand, 0, 0, 0, 1.05, 1.0, 0.88);
  } else if (bodyS === 6) {
    emit('white', geos.collar, 0, 0.442, 0.005, 1.04, 1.04, 1.18, Math.PI / 2, 0, 0);
    emit('white', geos.box, 0, 0.37, 0.18, 0.048, 0.105, 0.022, -0.18, 0, 0);
  } else if (bodyS === 7) {
    emit('white', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('bodyTrim', geos.vestShell, 0, 0, 0, 1.05, 0.72, 0.89);
    [-0.088, 0.088].forEach((sx) => {
      emit('bodyTrim', geos.box, sx, 0.365, 0.01, 0.045, 0.14, 0.28);
    });
  } else if (bodyS === 9) {
    emit('body', geos.cyl, 0, 0.462, 0.004, 0.072, 0.068, 0.072);
    emit('bodyTrim', geos.scarfRing, 0, 0.445, 0.008, 1.04, 1.04, 1.04, Math.PI / 2 + 0.08, 0, 0);
    emit('bodyTrim', geos.box, 0.055, 0.345, 0.185, 0.068, 0.145, 0.032, -0.22, 0.1, 0.06);
  } else {
    emit('bodyTrim', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
  }

  emit('skin', geos.neck, 0, 0.482, 0.005);
}

export function populateLegs(emit, legS, geos) {
  const isShorts = legS === 4 || legS === 5;
  const isTowel = legS === 7;
  const isUnderwear = legS === 8;
  const bareLegs = isShorts || isTowel || isUnderwear;
  const thighKey = bareLegs ? 'skin' : 'legs';
  const shinKey = bareLegs ? 'skin' : legS === 6 ? 'dark' : 'legs';

  emit(isTowel ? 'skin' : 'legs', geos.sphere, 0, 0.09, -0.015, 0.21, 0.092, 0.175);
  emit(thighKey, geos.thighR, 0, 0, 0);
  emit(thighKey, geos.thighL, 0, 0, 0);
  emit(shinKey, geos.shinR, 0, 0, 0);
  emit(shinKey, geos.shinL, 0, 0, 0);

  if (legS === 1 || legS === 2 || legS === 3) {
    emit('legsTrim', geos.cuff, 0.095, 0.072, 0.282, 1, 1, 1, 0, 1.24, 0);
    emit('legsTrim', geos.cuff, -0.085, 0.062, 0.194, 1, 1, 1, 0, -1.36, 0);
  } else if (isShorts) {
    emit('legs', geos.boxerL, 0, 0, 0);
    emit('legs', geos.boxerR, 0, 0, 0);
  } else if (legS === 6) {
    emit('legs', geos.skirtFlare, 0, 0.032, 0);
  } else if (isTowel) {
    emit('legs', geos.towelWrap, 0, 0.01, -0.01, 1.02, 1.0, 0.88);
    emit('legsTrim', geos.towelRoll, 0, 0.19, -0.01, 1.02, 0.88, 1.0, Math.PI / 2, 0, 0);
    emit('legsTrim', geos.box, 0.055, 0.105, 0.205, 0.095, 0.155, 0.025, 0.05, 0.22, 0.08);
  } else if (isUnderwear) {
    emit('legs', geos.boxerL, 0, 0, 0);
    emit('legs', geos.boxerR, 0, 0, 0);
    emit('white', geos.towelRoll, 0, 0.15, -0.01, 0.94, 0.84, 0.85, Math.PI / 2, 0, 0);
  }

  const isBarefoot = legS === 1 || legS === 4 || isTowel || isUnderwear;
  const footKey = isBarefoot ? 'skin' : 'sock';
  emit(footKey, geos.foot, 0.132, 0.048, 0.286, 0.88, 0.78, 0.9, Math.PI / 2 + 0.04, 1.15, -0.06);
  emit(footKey, geos.foot, -0.122, 0.044, 0.2, 0.88, 0.78, 0.9, Math.PI / 2 + 0.04, -1.24, 0.06);

  if (!isBarefoot) {
    if (legS === 2) {
      emit('sock', geos.cuff, 0.1, 0.07, 0.283, 0.95, 0.95, 0.95, 0, 1.24, 0);
      emit('sock', geos.cuff, -0.09, 0.06, 0.194, 0.95, 0.95, 0.95, 0, -1.36, 0);
    } else {
      emit('sock', geos.sockShinR, 0, 0, 0);
      emit('sock', geos.sockShinL, 0, 0, 0);
      const trimKey = legS === 5 ? 'dark' : 'sock';
      emit(trimKey, geos.cuff, -0.095, 0.09, 0.256, 1.14, 1.14, 1.14, 0, 1.4, 0);
      emit(trimKey, geos.cuff, 0.11, 0.07, 0.188, 1.14, 1.14, 1.14, 0, -1.52, 0);
    }
  }
}

function addBonePart(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function populateForearmWrist(foreGrp, side, style, getMat, geos) {
  if (style === 0) return;
  const wy = FORE_ARM_LEN - 0.022;

  const addWatch = (thick = 0.012, dialSize = 0.034, bandKey = 'wrist') => {
    addBonePart(foreGrp, geos.wristCuff, getMat(bandKey), 0, wy, 0, 1.04, 1.04, thick / 0.011, Math.PI / 2, 0, 0);
    addBonePart(foreGrp, geos.box, getMat('dark'), 0, wy + 0.002, -0.044, dialSize, dialSize, 0.016);
  };

  const addBeads = () => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addBonePart(
        foreGrp,
        geos.sphereLo,
        getMat('wrist'),
        Math.cos(a) * 0.046,
        wy,
        Math.sin(a) * 0.046,
        0.013,
        0.013,
        0.013
      );
    }
  };

  if (side > 0) {
    if (style === 1) addWatch(0.012, 0.032, 'wrist');
    else if (style === 2) {
      addWatch(0.014, 0.04, 'dark');
      addBonePart(foreGrp, geos.box, getMat('wrist'), 0, wy + 0.002, -0.046, 0.026, 0.026, 0.018);
    } else if (style === 3) addBeads();
    else if (style === 4) {
      addBonePart(foreGrp, geos.wristCuff, getMat('wrist'), 0, wy + 0.005, 0, 1.04, 1.04, 0.75, Math.PI / 2, 0, 0);
      addBonePart(foreGrp, geos.wristCuff, getMat('wristTrim'), 0, wy - 0.005, 0, 1.04, 1.04, 0.75, Math.PI / 2, 0, 0);
    } else if (style === 5) {
      addBonePart(foreGrp, geos.wristCuff, getMat('wrist'), 0, wy, 0, 1.08, 1.08, 1.7, Math.PI / 2, 0, 0);
    } else if (style === 6) {
      addBonePart(foreGrp, geos.wristCuff, getMat('wrist'), 0, wy, 0, 1.04, 1.04, 1.25, Math.PI / 2, 0, 0);
    } else if (style === 7) {
      addWatch(0.012, 0.032, 'wrist');
    }
  } else if (style === 6) {
    addBonePart(foreGrp, geos.wristCuff, getMat('wrist'), 0, wy, 0, 1.04, 1.04, 1.25, Math.PI / 2, 0, 0);
  } else if (style === 7) {
    addBeads();
  }
}

export function buildCardHoldingHand(skinMat, geos) {
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(geos.sphere, skinMat);
  palm.scale.set(0.044, 0.036, 0.032);
  hand.add(palm);
  return hand;
}

export function buildArticulatedArmSide({ side, bodyS, wristS, getMat, geos }) {
  const isSleeveless = bodyS === 10;
  const shortSleeves = bodyS === 1 || bodyS === 6 || bodyS === 7;
  const armKey = bodyS === 3 || bodyS === 8 ? 'white' : 'body';
  const skinMat = getMat('skin');
  const armMat = getMat(armKey);
  const trimMat = getMat('bodyTrim');

  const upperGrp = new THREE.Group();
  upperGrp.position.set(side * 0.175, 0, -0.006);
  if (isSleeveless) {
    addBonePart(upperGrp, geos.upperArmFull, skinMat);
  } else if (shortSleeves) {
    addBonePart(upperGrp, geos.upperArmSleeve, armMat);
    addBonePart(upperGrp, geos.upperArmBare, skinMat);
  } else {
    addBonePart(upperGrp, geos.upperArmFull, armMat);
  }
  addBonePart(
    upperGrp,
    geos.sphereLo,
    isSleeveless || shortSleeves ? skinMat : armMat,
    0,
    UPPER_ARM_LEN,
    0,
    0.055,
    0.055,
    0.055
  );

  const foreGrp = new THREE.Group();
  if (isSleeveless || shortSleeves) {
    addBonePart(foreGrp, geos.foreArmBare, skinMat);
  } else {
    addBonePart(foreGrp, geos.foreArmFull, armMat);
    addBonePart(foreGrp, geos.wristCuff, trimMat, 0, FORE_ARM_LEN - 0.032, 0, 1, 1, 1, Math.PI / 2, 0, 0);
    addBonePart(foreGrp, geos.foreArmWristSkin, skinMat);
  }
  populateForearmWrist(foreGrp, side, wristS, getMat, geos);

  const handGrp = buildCardHoldingHand(skinMat, geos);
  return { upperGrp, foreGrp, handGrp };
}
