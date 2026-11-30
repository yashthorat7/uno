import * as THREE from 'three';
import { FORE_ARM_LEN, UPPER_ARM_LEN } from '../avatarGeos.js';

export function populateBody(emit, bodyS, geos, { patterned = false } = {}) {
  if (bodyS === 10) {
    emit('skin', geos.torso, 0, 0, 0);
    emit('body', geos.banyanCloth, 0, 0, 0);
    emit('skin', geos.neck, 0, 0.482, 0.005);
    return;
  }

  const isOpenJacket = bodyS === 3 || bodyS === 4 || bodyS === 8 || bodyS === 12 || bodyS === 16;
  if (!(patterned && (bodyS === 13 || bodyS === 14))) {
    emit(isOpenJacket ? 'white' : 'body', geos.torso, 0, 0, 0);
  }

  if (bodyS === 2 || bodyS === 11) {
    emit('bodyTrim', geos.hoodieHem, 0, 0.028, 0, 1.04, 0.87, 1.0, Math.PI / 2, 0, 0);
    emit('bodyTrim', geos.pocket, 0, 0, 0);
    emit('bodyTrim', geos.hoodCollar, 0, 0.442, -0.014, 1.02, 1.0, 1.0, Math.PI / 2 + 0.18, 0, 0);
    if (bodyS === 11) {
      emit('body', geos.hoodUpShell, 0, 0.578, -0.02, 1.04, 1.06, 1.04, -0.18, 0, 0);
    } else {
      emit('bodyTrim', geos.sphere, 0, 0.382, -0.155, 0.14, 0.074, 0.08, -0.25, 0, 0);
    }
    emit('cord', geos.cordL, 0, 0, 0);
    emit('cord', geos.cordR, 0, 0, 0);
    emit('cord', geos.sphereLo, 0.046, 0.254, 0.189, 0.0068, 0.009, 0.0068);
    emit('cord', geos.sphereLo, -0.046, 0.254, 0.189, 0.0068, 0.009, 0.0068);
  } else if (bodyS === 3) {
    emit('body', geos.vestShell, 0, 0, 0, 1.05, 1.0, 0.89);
    emit('white', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('tie', geos.sphereLo, 0, 0.415, 0.142, 0.022, 0.02, 0.02);
    emit('tie', geos.cone, 0, 0.24, 0.194, 0.032, 0.24, 0.018, 3.0, 0, 0);
  } else if (bodyS === 12) {
    emit('body', geos.vestShell, 0, 0, 0, 1.05, 1.0, 0.89);
    emit('white', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('tie', geos.cone, -0.028, 0.415, 0.144, 0.026, 0.048, 0.016, 0, 0, -Math.PI / 2);
    emit('tie', geos.cone, 0.028, 0.415, 0.144, 0.026, 0.048, 0.016, 0, 0, Math.PI / 2);
    emit('tie', geos.sphereLo, 0, 0.415, 0.148, 0.014, 0.014, 0.014);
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
    emit('white', geos.collar, 0, 0.442, 0.005, 1.06, 1.06, 1.18, Math.PI / 2, 0, 0);
    emit('white', geos.box, 0, 0.365, 0.178, 0.028, 0.095, 0.018, -0.2, 0, 0);
  } else if (bodyS === 7) {
    emit('white', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('body', geos.vestShell, 0, 0, 0, 1.05, 0.72, 0.89);
    [-0.088, 0.088].forEach((sx) => {
      emit('body', geos.box, sx, 0.365, 0.01, 0.045, 0.14, 0.28);
      emit('gold', geos.sphereLo, sx * 0.9, 0.298, 0.184, 0.012, 0.012, 0.01);
    });
  } else if (bodyS === 9) {
    emit('body', geos.cyl, 0, 0.462, 0.004, 0.072, 0.068, 0.072);
    emit('bodyTrim', geos.scarfRing, 0, 0.445, 0.008, 1.04, 1.04, 1.04, Math.PI / 2 + 0.08, 0, 0);
    emit('bodyTrim', geos.box, 0.055, 0.345, 0.185, 0.068, 0.145, 0.032, -0.22, 0.1, 0.06);
  } else if (bodyS === 13) {
    emit('white', geos.collar, 0, 0.435, 0.012, 1.08, 1.08, 1.25, Math.PI / 2 + 0.14, 0, 0);
  } else if (bodyS === 14) {
    emit('heroCape', geos.collar, 0, 0.442, 0.005, 1.06, 1.06, 1.25, Math.PI / 2, 0, 0);
    emit('heroCape', geos.capeShell, 0, 0, 0);
    emit('gold', geos.box, 0, 0.068, 0.195, 0.068, 0.042, 0.018);
    emit('gold', geos.sphereLo, 0, 0.285, 0.188, 0.042, 0.042, 0.014, -0.14, 0, 0);
    [-0.088, 0.088].forEach((sx) => {
      emit('gold', geos.sphereLo, sx, 0.432, 0.072, 0.02, 0.02, 0.016);
    });
  } else if (bodyS === 15) {
    emit('bodyTrim', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('white', geos.apronFront, 0, 0, 0, 1.08, 0.8, 0.93);
    emit('white', geos.collar, 0, 0.425, 0.006, 1.15, 1.15, 1.15, Math.PI / 2 + 0.18, 0, 0);
    emit('white', geos.hoodieHem, 0, 0.125, 0, 1.1, 0.94, 0.8, Math.PI / 2, 0, 0);
    emit('bodyTrim', geos.box, 0, 0.14, 0.22, 0.11, 0.068, 0.012, -0.06, 0, 0);
  } else if (bodyS === 16) {
    emit('body', geos.vestShell, 0, 0, 0, 1.07, 1.0, 0.91);
    emit('bodyTrim', geos.scarfRing, 0, 0.435, 0.012, 1.06, 1.06, 1.2, Math.PI / 2 + 0.2, 0, 0);
    emit('bodyTrim', geos.hoodieHem, 0, 0.145, 0, 1.09, 0.92, 1.15, Math.PI / 2, 0, 0);
    emit('bodyTrim', geos.box, 0.045, 0.095, 0.214, 0.032, 0.095, 0.014, -0.1, 0, -0.18);
  } else {
    emit('bodyTrim', geos.collar, 0, 0.442, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
  }

  emit('skin', geos.neck, 0, 0.482, 0.005);
}

export function populateLegs(emit, legS, geos, { patterned = false } = {}) {
  const isShorts = legS === 4 || legS === 5;
  const isSkirt = legS === 6;
  const isTowel = legS === 7;
  const isBoxers = legS === 8;
  const isBriefs = legS === 9;
  const isPajama = legS === 12;

  const bareThigh = isShorts || isSkirt || isTowel || isBoxers || isBriefs;
  const thighKey = bareThigh ? 'skin' : 'legs';

  if (isBriefs) {
    emit('legs', geos.sphere, 0, 0.09, -0.015, 0.214, 0.096, 0.184);
    emit('white', geos.towelRoll, 0, 0.138, -0.01, 0.96, 0.88, 0.88, Math.PI / 2, 0, 0);
    emit('legsTrim', geos.box, 0, 0.088, 0.165, 0.056, 0.068, 0.018, 0.22, 0, 0);
    [-1, 1].forEach((side) => {
      emit('white', geos.cuff, side * 0.102, 0.088, 0.01, 1.72, 1.72, 0.7, 0, side * 0.62, 0.3);
    });
  } else if (isBoxers) {
    if (!patterned) {
      emit('legs', geos.sphere, 0, 0.09, -0.015, 0.214, 0.094, 0.178);
      emit('legs', geos.wideBoxerL, 0, 0, 0);
      emit('legs', geos.wideBoxerR, 0, 0, 0);
    }
    emit('white', geos.towelRoll, 0, 0.155, -0.01, 0.94, 0.84, 0.92, Math.PI / 2, 0, 0);
  } else if (isTowel) {
    emit('skin', geos.sphere, 0, 0.09, -0.015, 0.21, 0.092, 0.175);
    emit('legs', geos.towelWrap, 0, 0.01, -0.01, 1.02, 1.0, 0.88);
    emit('legsTrim', geos.towelRoll, 0, 0.19, -0.01, 1.02, 0.88, 1.0, Math.PI / 2, 0, 0);
    emit('legsTrim', geos.box, 0.055, 0.105, 0.205, 0.095, 0.155, 0.025, 0.05, 0.22, 0.08);
  } else if (isSkirt) {
    emit('legs', geos.sphere, 0, 0.09, -0.015, 0.21, 0.092, 0.175);
    emit('legs', geos.skirtFlare, 0, 0.032, 0);
  } else {
    if (!(patterned && isPajama)) {
      emit('legs', geos.sphere, 0, 0.09, -0.015, 0.21, 0.092, 0.175);
    }
    if (isShorts) {
      emit('legs', geos.boxerL, 0, 0, 0);
      emit('legs', geos.boxerR, 0, 0, 0);
    }
  }

  if (!(patterned && isPajama)) {
    emit(thighKey, geos.thighR, 0, 0, 0);
    emit(thighKey, geos.thighL, 0, 0, 0);
  }

  const sR = geos.shinRSlices;
  const sL = geos.shinLSlices;

  if (legS === 1) {
    emit('legs', sR.full, 0, 0, 0);
    emit('legs', sL.full, 0, 0, 0);
    emit('legsTrim', geos.cuff, 0.095, 0.072, 0.282, 1, 1, 1, 0, 1.24, 0);
    emit('legsTrim', geos.cuff, -0.085, 0.062, 0.194, 1, 1, 1, 0, -1.36, 0);
  } else if (legS === 2) {
    emit('legs', sR.anklePant, 0, 0, 0);
    emit('legs', sL.anklePant, 0, 0, 0);
    emit('sock', sR.ankleSock, 0, 0, 0);
    emit('sock', sL.ankleSock, 0, 0, 0);
  } else if (legS === 3) {
    emit('legs', sR.crewPant, 0, 0, 0);
    emit('legs', sL.crewPant, 0, 0, 0);
    emit('sock', sR.crewSock, 0, 0, 0);
    emit('sock', sL.crewSock, 0, 0, 0);
    emit('legs', sR.crewStripe, 0, 0, 0);
    emit('legs', sL.crewStripe, 0, 0, 0);
  } else if (legS === 4 || isTowel || isBoxers || isBriefs) {
    emit('skin', sR.full, 0, 0, 0);
    emit('skin', sL.full, 0, 0, 0);
  } else if (legS === 5) {
    emit('skin', sR.shortsBare, 0, 0, 0);
    emit('skin', sL.shortsBare, 0, 0, 0);
    emit('sock', sR.shortsSock, 0, 0, 0);
    emit('sock', sL.shortsSock, 0, 0, 0);
    emit('legs', sR.shortsStripe, 0, 0, 0);
    emit('legs', sL.shortsStripe, 0, 0, 0);
  } else if (isSkirt) {
    emit('skin', sR.skirtBare, 0, 0, 0);
    emit('skin', sL.skirtBare, 0, 0, 0);
    emit('sock', sR.skirtSock, 0, 0, 0);
    emit('sock', sL.skirtSock, 0, 0, 0);
    emit('legs', sR.skirtStripe, 0, 0, 0);
    emit('legs', sL.skirtStripe, 0, 0, 0);
  } else if (legS === 10) {
    emit('legs', sR.capriPant, 0, 0, 0);
    emit('legs', sL.capriPant, 0, 0, 0);
    emit('skin', sR.capriBare, 0, 0, 0);
    emit('skin', sL.capriBare, 0, 0, 0);
  } else if (legS === 11) {
    emit('legs', sR.capriPant, 0, 0, 0);
    emit('legs', sL.capriPant, 0, 0, 0);
    emit('skin', sR.capriMid, 0, 0, 0);
    emit('skin', sL.capriMid, 0, 0, 0);
    emit('sock', sR.capriSock, 0, 0, 0);
    emit('sock', sL.capriSock, 0, 0, 0);
    emit('legs', sR.capriStripe, 0, 0, 0);
    emit('legs', sL.capriStripe, 0, 0, 0);
  } else if (isPajama) {
    if (!patterned) {
      emit('legs', sR.full, 0, 0, 0);
      emit('legs', sL.full, 0, 0, 0);
    }
    emit('legsTrim', geos.cuff, 0.095, 0.072, 0.282, 1, 1, 1, 0, 1.24, 0);
    emit('legsTrim', geos.cuff, -0.085, 0.062, 0.194, 1, 1, 1, 0, -1.36, 0);
  }

  const isBarefoot =
    legS === 1 || legS === 4 || isTowel || isBoxers || isBriefs || legS === 10 || isPajama;
  const footKey = isBarefoot ? 'skin' : 'sock';
  emit(footKey, geos.foot, 0.132, 0.048, 0.286, 0.88, 0.78, 0.9, Math.PI / 2 + 0.04, 1.15, -0.06);
  emit(footKey, geos.foot, -0.122, 0.044, 0.2, 0.88, 0.78, 0.9, Math.PI / 2 + 0.04, -1.24, 0.06);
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

  const addBoxingWrap = () => {
    for (let k = 0; k < 4; k++) {
      addBonePart(
        foreGrp,
        geos.wristCuff,
        k % 2 === 0 ? getMat('wrist') : getMat('white'),
        0,
        wy - 0.036 + k * 0.017,
        0,
        1.06 + (3 - k) * 0.03,
        1.06 + (3 - k) * 0.03,
        0.82,
        Math.PI / 2 + (k % 2 === 0 ? 0.14 : -0.14),
        0,
        0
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
    } else if (style === 8) {
      addBonePart(foreGrp, geos.cyl, getMat('white'), 0, FORE_ARM_LEN * 0.54, 0, 0.062, 0.162, 0.062);
      addBonePart(foreGrp, geos.wristCuff, getMat('wrist'), 0, wy - 0.03, 0, 1.32, 1.32, 0.78, Math.PI / 2, 0, 0);
    } else if (style === 9) {
      addBonePart(foreGrp, geos.wristCuff, getMat('dark'), 0, wy, 0, 1.1, 1.1, 1.5, Math.PI / 2, 0, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addBonePart(
          foreGrp,
          geos.cone,
          getMat('wrist'),
          Math.cos(a) * 0.056,
          wy,
          Math.sin(a) * 0.056,
          0.014,
          0.032,
          0.014,
          0,
          -a,
          -Math.PI / 2
        );
      }
    } else if (style === 10) {
      addBoxingWrap();
    } else if (style === 11) {
      for (let i = 0; i < 3; i++) {
        addBonePart(
          foreGrp,
          geos.wristCuff,
          getMat(i === 1 ? 'wristTrim' : 'wrist'),
          0,
          wy - 0.014 + i * 0.012,
          0,
          1.12,
          1.12,
          0.55,
          Math.PI / 2,
          0,
          0
        );
      }
    } else if (style === 12) {
      addBonePart(foreGrp, geos.cyl, getMat('dark'), 0, FORE_ARM_LEN * 0.62, 0, 0.055, 0.115, 0.055);
      addBonePart(foreGrp, geos.box, getMat('wrist'), 0, FORE_ARM_LEN * 0.62, -0.05, 0.022, 0.095, 0.016);
      addBonePart(foreGrp, geos.wristCuff, getMat('wrist'), 0, wy + 0.008, 0, 1.12, 1.12, 0.7, Math.PI / 2, 0, 0);
    }
  } else if (style === 6) {
    addBonePart(foreGrp, geos.wristCuff, getMat('wrist'), 0, wy, 0, 1.04, 1.04, 1.25, Math.PI / 2, 0, 0);
  } else if (style === 7) {
    addBeads();
  } else if (style === 10) {
    addBoxingWrap();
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
  const shortSleeves = bodyS === 1 || bodyS === 6 || bodyS === 7 || bodyS === 13 || bodyS === 15;
  const armKey = bodyS === 8 ? 'white' : 'body';
  const skinMat = getMat('skin');
  const armMat = getMat(armKey);
  const trimMat = getMat(bodyS === 14 ? 'heroCape' : 'bodyTrim');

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
