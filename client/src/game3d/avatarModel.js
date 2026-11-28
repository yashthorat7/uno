import * as THREE from 'three';
import { FACE_META, HEAD_META, isEyesHiddenByFace, sanitizeAvatarConfig } from '@uno/shared';
import { getAvatarGeos } from './avatarGeos.js';
import { createColorBatcher } from './batchUtils.js';

const LOCKS_SWOOP = [
  [0.035, 0.205, 0.098, [0.115, 0.056, 0.095], [0.18, -0.22, -0.18]],
  [-0.088, 0.185, 0.092, [0.088, 0.052, 0.082], [0.22, 0.28, 0.34]],
  [0.135, 0.145, 0.048, [0.072, 0.056, 0.078], [0.08, -0.2, -0.35]],
  [-0.138, 0.138, 0.042, [0.068, 0.054, 0.076], [0.08, 0.2, 0.35]],
  [0.0, 0.222, -0.035, [0.132, 0.056, 0.122], [-0.14, 0, 0]]
];

const LOCKS_SHORT = [
  [-0.06, 0.195, 0.092, [0.085, 0.048, 0.075], [0.15, 0.2, 0.2]],
  [0.06, 0.195, 0.092, [0.085, 0.048, 0.075], [0.15, -0.2, -0.2]],
  [0.0, 0.22, -0.02, [0.135, 0.048, 0.125], [-0.1, 0, 0]]
];

const LOCKS_CURLY = [
  [0.0, 0.235, 0.02, [0.13, 0.085, 0.12], [0, 0, 0]],
  [-0.12, 0.2, 0.06, [0.085, 0.08, 0.085], [0, 0, 0]],
  [0.12, 0.2, 0.06, [0.085, 0.08, 0.085], [0, 0, 0]],
  [-0.17, 0.12, -0.02, [0.08, 0.085, 0.085], [0, 0, 0]],
  [0.17, 0.12, -0.02, [0.08, 0.085, 0.085], [0, 0, 0]],
  [-0.1, 0.17, -0.13, [0.095, 0.09, 0.095], [0, 0, 0]],
  [0.1, 0.17, -0.13, [0.095, 0.09, 0.095], [0, 0, 0]],
  [0.0, 0.19, -0.16, [0.1, 0.09, 0.095], [0, 0, 0]]
];

const LOCKS_TOUSLED = [
  [0.0, 0.265, 0.02, [0.062, 0.105, 0.068], [0.12, 0, 0]],
  [-0.095, 0.235, 0.055, [0.058, 0.092, 0.062], [0.22, 0, 0.36]],
  [0.095, 0.235, 0.055, [0.058, 0.092, 0.062], [0.22, 0, -0.36]],
  [-0.075, 0.225, -0.07, [0.06, 0.092, 0.062], [-0.25, 0, 0.3]],
  [0.075, 0.225, -0.07, [0.06, 0.092, 0.062], [-0.25, 0, -0.3]],
  [0.02, 0.195, 0.115, [0.078, 0.042, 0.062], [0.3, -0.15, -0.12]]
];

const LOCKS_BOB_LOWER = [
  [-0.185, -0.025, 0.012, [0.074, 0.125, 0.082], [0, 0, 0.1]],
  [0.185, -0.025, 0.012, [0.074, 0.125, 0.082], [0, 0, -0.1]],
  [-0.125, -0.05, -0.13, [0.086, 0.125, 0.086], [0.1, 0, 0]],
  [0.125, -0.05, -0.13, [0.086, 0.125, 0.086], [0.1, 0, 0]],
  [0.0, -0.05, -0.16, [0.104, 0.125, 0.086], [0.12, 0, 0]]
];

const LOCKS_BANGS_SIDE = [
  [-0.085, 0.152, 0.125, [0.075, 0.042, 0.065], [0.28, 0.24, 0.35]],
  [0.085, 0.152, 0.125, [0.075, 0.042, 0.065], [0.28, -0.24, -0.35]]
];

function scaleHex(cssHex, mult) {
  return new THREE.Color(cssHex).multiplyScalar(mult).getHex();
}

function addPart(
  target,
  geo,
  colHex,
  x = 0,
  y = 0,
  z = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0
) {
  if (target.batch) {
    target.batch.add(geo, colHex, x, y, z, sx, sy, sz, rx, ry, rz);
    return;
  }
  const mesh = new THREE.Mesh(geo, target.mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  target.group.add(mesh);
}

function emitLockList(emit, key, list, geo) {
  for (const [x, y, z, sc, rt] of list) {
    emit(key, geo, x, y, z, sc[0], sc[1], sc[2], rt[0], rt[1], rt[2]);
  }
}

function populateHead(emit, style, geos) {
  if (style === 0) return 0.23;

  if (style >= 1 && style <= 8) {
    emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.98, -0.22, 0, 0);
    if (style === 1) emitLockList(emit, 'head', LOCKS_SWOOP, geos.sphere);
    else if (style === 2) emitLockList(emit, 'head', LOCKS_SHORT, geos.sphere);
    else if (style === 3) emitLockList(emit, 'head', LOCKS_CURLY, geos.sphere);
    else if (style === 4) emitLockList(emit, 'head', LOCKS_TOUSLED, geos.sphere);
    else if (style === 5) {
      emitLockList(emit, 'head', LOCKS_BOB_LOWER, geos.sphere);
      emit('head', geos.sphere, 0, 0.192, 0.095, 0.135, 0.048, 0.078, 0.18, 0, 0);
    } else if (style === 6) {
      emit('head', geos.ponyTail, 0, 0, 0, 1, 1, 1);
      emit('headTrim', geos.strap, 0, 0.082, -0.205, 0.9, 0.9, 1.3, 0.35, 0, 0);
      emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphere);
    } else if (style === 7) {
      [-0.195, 0.195].forEach((px) => {
        emit('head', geos.sphere, px, 0.185, -0.025, 0.095, 0.095, 0.095);
        emit(
          'headTrim',
          geos.strap,
          px * 0.88,
          0.155,
          -0.02,
          0.85,
          0.85,
          1.1,
          0,
          0,
          px > 0 ? -0.6 : 0.6
        );
      });
      emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphere);
    } else if (style === 8) {
      emit('head', geos.longHairShell, 0, 0.02, 0, 1, 1, 1);
      emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphere);
    }
    return style === 4 ? 0.28 : 0.255;
  }

  if (style === 9 || style === 10) {
    emit('head', geos.capDome, 0, 0.048, -0.004, 1, 1, 1, -0.06, 0, 0);
    emit('headTrim', geos.capBrim, 0, 0.092, 0.122, 1, 1, 1, 0.1, 0, 0);
    emit('headTrim', geos.sphereLo, 0, 0.274, -0.018, 0.02, 0.012, 0.02);
    if (style === 9) {
      emit('underHair', geos.sphere, 0, 0.108, 0.145, 0.095, 0.024, 0.05, 0.2, 0, 0);
    } else {
      emit('underHair', geos.ponyTail, 0, 0, 0, 1, 1, 1);
      emit('headTrim', geos.strap, 0, 0.082, -0.205, 0.9, 0.9, 1.3, 0.35, 0, 0);
      emitLockList(emit, 'underHair', LOCKS_BANGS_SIDE, geos.sphere);
    }
    return 0.28;
  }

  if (style === 11) {
    emit('head', geos.capDome, 0, 0.056, -0.01, 1.02, 1.1, 1.01, -0.08, 0, 0);
    emit('headTrim', geos.beanieBand, 0, 0.096, -0.006, 1, 1, 1, Math.PI / 2 - 0.1, 0, 0);
    emit('headTrim', geos.sphere, 0, 0.295, -0.025, 0.046, 0.046, 0.046);
    emitLockList(emit, 'underHair', LOCKS_BANGS_SIDE, geos.sphere);
    return 0.32;
  }

  if (style === 12) {
    emit('head', geos.monkeyCap, 0, 0, 0, 1, 1, 1);
    emit('headTrim', geos.monkeyRing, 0, 0.002, 0.202, 1.02, 0.84, 1.18, 0, 0, 0);
    emit('headTrim', geos.monkeyNeck, 0, -0.212, 0, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('headTrim', geos.sphere, 0, 0.278, -0.01, 0.054, 0.054, 0.054);
    return 0.33;
  }

  if (style === 13 || style === 14) {
    emit('underHair', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.98, -0.22, 0, 0);
    if (style === 13) {
      emitLockList(emit, 'underHair', LOCKS_SWOOP, geos.sphere);
    } else {
      emitLockList(emit, 'underHair', LOCKS_BOB_LOWER, geos.sphere);
      emitLockList(emit, 'underHair', LOCKS_BANGS_SIDE, geos.sphere);
    }
    emit('head', geos.headband, 0, 0.014, -0.008, 1, 1, 1, 0, 0, 0);
    [-1, 1].forEach((side) => {
      emit('head', geos.earcup, side * 0.236, 0.006, -0.008, 1, 1, 1, 0, 0, Math.PI / 2);
      emit('dark', geos.earpad, side * 0.218, 0.006, -0.008, 1, 1, 1, 0, Math.PI / 2, 0);
      emit('headTrim', geos.sphereLo, side * 0.256, 0.006, -0.008, 0.012, 0.042, 0.042);
    });
    if (style === 14) {
      [-1, 1].forEach((side) => {
        emit('head', geos.cone, side * 0.16, 0.256, -0.008, 0.05, 0.086, 0.04, 0, 0, -side * 0.36);
        emit(
          'headTrim',
          geos.cone,
          side * 0.16,
          0.25,
          0.006,
          0.028,
          0.054,
          0.024,
          0,
          0,
          -side * 0.36
        );
      });
    }
    return 0.285;
  }

  if (style === 15) {
    emit('head', geos.bucketCrown, 0, 0.168, -0.008, 1, 1, 1, -0.08, 0, 0);
    emit('headTrim', geos.bucketBrim, 0, 0.114, -0.002, 1, 1, 1, -0.08, 0, 0);
    emit('headTrim', geos.beanieBand, 0, 0.128, -0.004, 0.99, 0.99, 0.55, Math.PI / 2 - 0.08, 0, 0);
    emitLockList(emit, 'underHair', LOCKS_BANGS_SIDE, geos.sphere);
    return 0.26;
  }

  return 0.255;
}

function populateFace(emit, style, geos) {
  if (style === 1) {
    emit('face', geos.smile, 0, -0.068, 0.188, 1, 1, 1, 0, 0, Math.PI + (Math.PI * 0.16) / 2);
  } else if (style === 2) {
    emit(
      'face',
      geos.smile,
      0.012,
      -0.068,
      0.188,
      0.86,
      0.86,
      1,
      0,
      0.14,
      Math.PI + (Math.PI * 0.16) / 2 + 0.22
    );
  } else if (style === 3) {
    emit('face', geos.openGrin, 0, -0.062, 0.194, 1.05, 0.9, 1, -0.15, 0, 0);
    emit('white', geos.box, 0, -0.066, 0.196, 0.044, 0.008, 0.005);
  } else if (style === 4) {
    emit('face', geos.sphere, -0.011, -0.068, 0.195, 0.018, 0.009, 0.009);
    emit('face', geos.sphere, 0.011, -0.068, 0.195, 0.018, 0.009, 0.009);
    emit('face', geos.sphere, 0, -0.08, 0.193, 0.022, 0.01, 0.01);
  } else if (style === 5) {
    emit('face', geos.eyeArc, -0.018, -0.074, 0.19, 0.72, 0.72, 1, 0, -0.1, Math.PI + 0.25);
    emit('face', geos.eyeArc, 0.018, -0.074, 0.19, 0.72, 0.72, 1, 0, 0.1, Math.PI + 0.25);
  } else if (style === 6) {
    [-1, 1].forEach((side) => {
      emit(
        'face',
        geos.box,
        side * 0.125,
        -0.036,
        0.178,
        0.058,
        0.006,
        0.006,
        0,
        side * 0.48,
        side * 0.14
      );
      emit(
        'face',
        geos.box,
        side * 0.125,
        -0.052,
        0.176,
        0.058,
        0.006,
        0.006,
        0,
        side * 0.48,
        -side * 0.1
      );
    });
    emit('dark', geos.smile, 0, -0.068, 0.188, 0.92, 0.92, 1, 0, 0, Math.PI + (Math.PI * 0.16) / 2);
  } else if (style === 7 || style === 8) {
    [-1, 1].forEach((side) => {
      emit(
        'face',
        geos.sphere,
        side * 0.028,
        -0.048,
        0.199,
        0.034,
        0.015,
        0.015,
        0,
        side * 0.18,
        -side * 0.26
      );
    });
    emit('dark', geos.smile, 0, -0.072, 0.187, 0.92, 0.92, 1, 0, 0, Math.PI + (Math.PI * 0.16) / 2);
    if (style === 8) {
      emit('face', geos.sphere, 0, -0.118, 0.173, 0.042, 0.034, 0.026, 0.35, 0, 0);
    }
  } else if (style === 9) {
    emit('face', geos.beardWrap, 0, -0.084, 0.004, 1, 1, 1);
    emit('face', geos.sphere, 0, -0.125, 0.145, 0.105, 0.06, 0.068, 0.25, 0, 0);
    emit(
      'white',
      geos.smile,
      0,
      -0.068,
      0.208,
      0.95,
      0.95,
      1,
      0,
      0,
      Math.PI + (Math.PI * 0.16) / 2
    );
  } else if (style === 10) {
    emit('face', geos.lowerMask, 0, -0.056, 0.004, 1, 1, 1);
    emit('faceTrim', geos.box, 0, -0.006, 0.214, 0.115, 0.012, 0.012);
    [-1, 1].forEach((side) => {
      emit('white', geos.box, side * 0.165, -0.032, 0.095, 0.01, 0.008, 0.14, 0, side * 0.45, 0);
    });
  } else if (style === 11) {
    emit('face', geos.oxygenCup, 0, -0.056, 0.186, 1.05, 1.05, 1.05, Math.PI / 2 - 0.16, 0, 0);
    emit('white', geos.cyl, 0, -0.048, 0.258, 0.028, 0.024, 0.028, Math.PI / 2, 0, 0);
    emit('faceTrim', geos.cyl, 0, -0.048, 0.272, 0.018, 0.01, 0.018, Math.PI / 2, 0, 0);
    emit('face', geos.oxygenTube, 0, 0, 0, 1, 1, 1);
    emit('white', geos.sphere, 0, -0.175, 0.235, 0.054, 0.066, 0.042, 0.2, 0, 0);
    emit('faceTrim', geos.cyl, 0, -0.125, 0.244, 0.022, 0.025, 0.022);
    emit('dark', geos.beanieBand, 0, -0.042, 0, 0.96, 0.96, 0.35, Math.PI / 2 + 0.12, 0, 0);
  } else if (style === 12) {
    emit('face', geos.fullMask, 0, -0.006, 0.006, 1, 1.02, 1.02);
    [-1, 1].forEach((side) => {
      emit(
        'faceTrim',
        geos.cone,
        side * 0.115,
        0.165,
        0.115,
        0.044,
        0.075,
        0.036,
        0.22,
        0,
        -side * 0.28
      );
      emit(
        'dark',
        geos.sphereLo,
        side * 0.068,
        0.012,
        0.215,
        0.026,
        0.012,
        0.01,
        0,
        side * 0.25,
        side * 0.15
      );
    });
  }
}

function populateBody(emit, bodyS, geos) {
  if (bodyS === 10) {
    emit('skin', geos.torso, 0, 0, 0, 1.03, 1.0, 0.85);
    emit('body', geos.banyanCloth, 0, 0, 0, 1.0, 1.0, 1.0);
    emit('skin', geos.neck, 0, 0.495, 0.004, 1, 1, 1);
    return;
  }

  const isOpenJacket = bodyS === 4 || bodyS === 8;
  const torsoKey = isOpenJacket ? 'white' : 'body';

  emit(torsoKey, geos.torso, 0, 0, 0, 1.04, 1.0, 0.86);

  if (bodyS === 2) {
    emit('bodyTrim', geos.hoodCollar, 0, 0.454, -0.02, 1, 1, 1, Math.PI / 2 + 0.18, 0, 0);
    emit('bodyTrim', geos.sphere, 0, 0.365, -0.165, 0.135, 0.085, 0.08, -0.25, 0, 0);
    emit('bodyTrim', geos.box, 0, 0.115, 0.198, 0.2, 0.095, 0.032, -0.08, 0, 0);
    [-0.045, 0.045].forEach((dx) => {
      emit('white', geos.cyl, dx, 0.365, 0.182, 0.008, 0.09, 0.008, -0.14, 0, 0);
    });
  } else if (bodyS === 3) {
    emit('white', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('white', geos.box, 0, 0.25, 0.194, 0.022, 0.34, 0.022, -0.14, 0, 0);
  } else if (bodyS === 4 || bodyS === 8) {
    emit('body', geos.vestShell, 0, 0, 0, 1.05, 1.0, 0.88);
    emit('white', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    if (bodyS === 8) {
      emit('bodyTrim', geos.collar, 0, 0.44, 0.004, 1.18, 1.18, 1.4, Math.PI / 2, 0, 0);
    }
  } else if (bodyS === 5) {
    emit('bodyTrim', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('white', geos.torsoBand, 0, 0, 0, 1.05, 1.0, 0.87);
  } else if (bodyS === 6) {
    emit('white', geos.collar, 0, 0.452, 0.005, 1.04, 1.04, 1.18, Math.PI / 2, 0, 0);
    emit('white', geos.box, 0, 0.38, 0.18, 0.048, 0.105, 0.022, -0.18, 0, 0);
  } else if (bodyS === 7) {
    emit('white', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('bodyTrim', geos.vestShell, 0, 0, 0, 1.05, 0.72, 0.88);
    [-0.088, 0.088].forEach((sx) => {
      emit('bodyTrim', geos.box, sx, 0.375, 0.01, 0.045, 0.14, 0.28);
    });
  } else if (bodyS === 9) {
    emit('body', geos.cyl, 0, 0.472, 0.004, 0.072, 0.068, 0.072);
    emit('bodyTrim', geos.scarfRing, 0, 0.455, 0.008, 1.04, 1.04, 1.04, Math.PI / 2 + 0.08, 0, 0);
    emit('bodyTrim', geos.box, 0.055, 0.355, 0.185, 0.068, 0.145, 0.032, -0.22, 0.1, 0.06);
  } else {
    emit('bodyTrim', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
  }

  emit('skin', geos.neck, 0, 0.495, 0.004, 1, 1, 1);
}

function populateWrist(emit, style, geos) {
  if (style === 0) return;

  const addRightWatch = (thick = 0.012, dialSize = 0.038, bandKey = 'wrist') => {
    emit(bandKey, geos.strap, 0.232, 0.109, 0.181, 1, 1, thick / 0.012, 0.72, -0.36, 0.24);
    emit('dark', geos.box, 0.232, 0.145, 0.155, dialSize, dialSize, 0.018, 0.72, -0.36, 0.24);
  };

  const addBeadedBracelet = (side = 1) => {
    const cx = side * 0.232;
    const cy = 0.11;
    const cz = 0.18;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      emit(
        'wrist',
        geos.sphereLo,
        cx + Math.cos(a) * 0.042,
        cy + Math.sin(a) * 0.032,
        cz + Math.sin(a) * 0.024,
        0.014,
        0.014,
        0.014
      );
    }
  };

  if (style === 1) {
    addRightWatch(0.012, 0.036, 'wrist');
  } else if (style === 2) {
    addRightWatch(0.014, 0.044, 'dark');
    emit('wrist', geos.box, 0.232, 0.147, 0.154, 0.03, 0.03, 0.022, 0.72, -0.36, 0.24);
  } else if (style === 3) {
    addBeadedBracelet(1);
  } else if (style === 4) {
    emit('wrist', geos.strap, 0.234, 0.114, 0.176, 1.02, 1.02, 0.72, 0.72, -0.36, 0.24);
    emit('wristTrim', geos.strap, 0.228, 0.103, 0.186, 1.02, 1.02, 0.72, 0.72, -0.36, 0.24);
  } else if (style === 5) {
    emit('wrist', geos.strap, 0.232, 0.112, 0.178, 1.06, 1.06, 1.75, 0.72, -0.36, 0.24);
  } else if (style === 6) {
    emit('wrist', geos.strap, 0.232, 0.11, 0.18, 1.02, 1.02, 1.25, 0.72, -0.36, 0.24);
    emit('wrist', geos.strap, -0.232, 0.11, 0.18, 1.02, 1.02, 1.25, 0.72, 0.36, -0.24);
  } else if (style === 7) {
    addRightWatch(0.012, 0.036, 'wrist');
    addBeadedBracelet(-1);
  }
}

function populateEyesAndEyewear(headGrp, eyeS, colors, mats, batched, geos) {
  const eyeGrps = [];
  const isGlasses = eyeS === 7 || eyeS === 8;
  const isShades = eyeS === 9 || eyeS === 10;
  const irisMat = batched
    ? new THREE.MeshLambertMaterial({ color: isShades ? colors.dark : colors.eyes })
    : isShades
      ? mats.dark
      : mats.eyes;
  const frameMat = batched
    ? new THREE.MeshLambertMaterial({ color: isGlasses ? colors.dark : colors.eyes })
    : isGlasses
      ? mats.dark
      : mats.eyes;
  const shineMat = batched ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : mats.white;
  const darkMat = batched ? new THREE.MeshLambertMaterial({ color: colors.dark }) : mats.dark;

  if (eyeS === 10) {
    const visor = new THREE.Mesh(geos.visorBand, darkMat);
    visor.position.set(0, 0.012, 0.005);
    const strip = new THREE.Mesh(geos.visorBand, frameMat);
    strip.position.set(0, 0.012, 0.008);
    strip.scale.set(1.01, 0.34, 1.01);
    headGrp.add(visor, strip);
    return eyeGrps;
  }

  const sx = eyeS === 2 ? 0.028 : eyeS === 6 ? 0.028 : 0.024;
  const sy = eyeS === 2 ? 0.035 : eyeS === 5 ? 0.019 : eyeS === 6 ? 0.022 : 0.03;

  [-1, 1].forEach((side) => {
    const eg = new THREE.Group();
    eg.position.set(side * 0.072, 0.012, 0.197);
    eg.rotation.y = side * 0.24;

    if (eyeS === 3) {
      const arc = new THREE.Mesh(geos.eyeArc, irisMat);
      eg.add(arc);
      headGrp.add(eg);
      return;
    }

    if (eyeS === 6) eg.rotation.z = -side * 0.14;

    if (eyeS !== 9) {
      const eye = new THREE.Mesh(geos.sphere, irisMat);
      eye.scale.set(sx, sy, 0.014);
      eg.add(eye);

      if (eyeS === 1 || eyeS === 2 || eyeS === 4 || eyeS === 7 || eyeS === 8) {
        const glint = new THREE.Mesh(geos.sphereLo, shineMat);
        glint.scale.set(0.0085, 0.0085, 0.0085);
        glint.position.set(0.007, 0.009, 0.012);
        eg.add(glint);
      }

      if (eyeS === 4) {
        const lash = new THREE.Mesh(geos.box, darkMat);
        lash.scale.set(0.024, 0.0055, 0.006);
        lash.position.set(side * 0.018, 0.022, 0.01);
        lash.rotation.z = side * 0.35;
        eg.add(lash);
      }
    }

    headGrp.add(eg);
    eyeGrps.push(eg);
  });

  if (eyeS >= 7 && eyeS <= 9) {
    [-0.072, 0.072].forEach((gx) => {
      const rimGeo = eyeS === 8 ? geos.squareRim : geos.glassRim;
      const rim = new THREE.Mesh(rimGeo, frameMat);
      rim.position.set(gx, 0.012, 0.214);
      rim.rotation.y = gx > 0 ? 0.2 : -0.2;
      if (eyeS === 8) {
        rim.rotation.z = Math.PI / 4;
        rim.scale.set(1.05, 0.92, 1);
      }
      headGrp.add(rim);

      if (eyeS === 9) {
        const lens = new THREE.Mesh(geos.glassLens, darkMat);
        lens.position.set(gx, 0.012, 0.217);
        lens.rotation.y = gx > 0 ? 0.2 : -0.2;
        headGrp.add(lens);
      }
    });
    const bridge = new THREE.Mesh(geos.box, frameMat);
    bridge.position.set(0, 0.015, 0.219);
    bridge.scale.set(0.055, 0.007, 0.007);
    headGrp.add(bridge);
  }

  return eyeGrps;
}

export function buildIsolatedEyesPreview(styleIdx, colorHex) {
  const geos = getAvatarGeos();
  const grp = new THREE.Group();
  const colors = {
    eyes: new THREE.Color(colorHex).getHex(),
    dark: 0x1e202b
  };
  const mats = {
    eyes: new THREE.MeshLambertMaterial({ color: colors.eyes }),
    dark: new THREE.MeshLambertMaterial({ color: colors.dark }),
    white: new THREE.MeshBasicMaterial({ color: 0xffffff })
  };
  populateEyesAndEyewear(grp, styleIdx, colors, mats, false, geos);
  return grp;
}

export function buildStylizedAvatar(
  rawConfig,
  { batched = false, mutedDim = 1, ghost = false } = {}
) {
  const cfg = sanitizeAvatarConfig(rawConfig);
  const geos = getAvatarGeos();
  const faceMeta = FACE_META[cfg.face.s] || FACE_META[1];
  const headMeta = HEAD_META[cfg.head.s] || HEAD_META[0];
  const needsDoubleSide = !ghost && (cfg.head.s === 12 || cfg.body.s === 10);

  const colors = ghost
    ? {
        skin: 0xd8dfe9,
        nose: 0xcfd7e5,
        body: 0xcfd7e5,
        bodyTrim: 0xc3ccdc,
        legs: 0xc5cedf,
        legsTrim: 0xb9c4d6,
        head: 0xcfd7e5,
        headTrim: 0xc3ccdc,
        underHair: 0xcfd7e5,
        eyes: 0xb9c4d6,
        face: 0xb9c4d6,
        faceTrim: 0xb9c4d6,
        wrist: 0xc3ccdc,
        wristTrim: 0xb9c4d6,
        sock: 0xd8dfe9,
        dark: 0xb9c4d6,
        white: 0xd8dfe9
      }
    : {
        skin: scaleHex(cfg.skin.c, mutedDim),
        nose: scaleHex(cfg.skin.c, mutedDim * 0.9),
        body: scaleHex(cfg.body.c, mutedDim),
        bodyTrim: scaleHex(cfg.body.c, mutedDim * 0.82),
        legs: scaleHex(cfg.legs.c, mutedDim),
        legsTrim: scaleHex(cfg.legs.c, mutedDim * 0.8),
        head: scaleHex(cfg.head.c, mutedDim),
        headTrim: scaleHex(cfg.head.c, mutedDim * 0.8),
        underHair: scaleHex('#2C1D17', mutedDim),
        eyes: scaleHex(cfg.eyes.c, mutedDim),
        face: scaleHex(cfg.face.c, mutedDim),
        faceTrim: scaleHex(cfg.face.c, mutedDim * 0.82),
        wrist: scaleHex(cfg.wrist.c, mutedDim),
        wristTrim: scaleHex(cfg.wrist.c, mutedDim * 0.8),
        sock: scaleHex('#F4F2EE', mutedDim),
        dark: scaleHex('#1E202B', mutedDim),
        white: scaleHex('#FFFFFF', mutedDim)
      };

  const mats = batched
    ? null
    : {
        skin: new THREE.MeshLambertMaterial({ color: colors.skin }),
        nose: new THREE.MeshLambertMaterial({ color: colors.nose }),
        body: new THREE.MeshLambertMaterial({
          color: colors.body,
          side: cfg.body.s === 10 ? THREE.DoubleSide : THREE.FrontSide
        }),
        bodyTrim: new THREE.MeshLambertMaterial({ color: colors.bodyTrim }),
        legs: new THREE.MeshLambertMaterial({ color: colors.legs }),
        legsTrim: new THREE.MeshLambertMaterial({ color: colors.legsTrim }),
        head: new THREE.MeshLambertMaterial({
          color: colors.head,
          side: cfg.head.s === 12 ? THREE.DoubleSide : THREE.FrontSide
        }),
        headTrim: new THREE.MeshLambertMaterial({ color: colors.headTrim }),
        underHair: new THREE.MeshLambertMaterial({ color: colors.underHair }),
        eyes: new THREE.MeshLambertMaterial({ color: colors.eyes }),
        face: new THREE.MeshLambertMaterial({ color: colors.face }),
        faceTrim: new THREE.MeshLambertMaterial({ color: colors.faceTrim }),
        wrist: new THREE.MeshLambertMaterial({ color: colors.wrist }),
        wristTrim: new THREE.MeshLambertMaterial({ color: colors.wristTrim }),
        sock: new THREE.MeshLambertMaterial({ color: colors.sock }),
        dark: new THREE.MeshLambertMaterial({ color: colors.dark }),
        white: new THREE.MeshLambertMaterial({ color: colors.white })
      };

  const batchMat = batched
    ? new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: needsDoubleSide ? THREE.DoubleSide : THREE.FrontSide
      })
    : null;

  const root = new THREE.Group();
  const legsGrp = new THREE.Group();
  const upperGrp = new THREE.Group();
  upperGrp.position.set(0, 0.12, 0);
  const armsGrp = new THREE.Group();
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.7, 0.008);

  const emitTo = (batch, group, key, geo, x, y, z, sx, sy, sz, rx, ry, rz) => {
    addPart(
      batched ? { batch } : { group, mat: mats[key] },
      geo,
      colors[key],
      x,
      y,
      z,
      sx,
      sy,
      sz,
      rx,
      ry,
      rz
    );
  };

  const legsBatch = batched ? createColorBatcher() : null;
  const legS = ghost ? 1 : cfg.legs.s;
  const isTowel = legS === 7;
  const isUnderwear = legS === 8;
  const bareLegs = legS === 4 || legS === 5 || isTowel || isUnderwear;
  const thighKey = isTowel || isUnderwear ? 'skin' : 'legs';
  const shinKey = bareLegs ? 'skin' : legS === 6 ? 'dark' : 'legs';

  emitTo(
    legsBatch,
    legsGrp,
    isTowel ? 'skin' : 'legs',
    geos.sphere,
    0,
    0.095,
    -0.015,
    0.214,
    0.098,
    0.178
  );
  emitTo(legsBatch, legsGrp, thighKey, geos.thighR, 0, 0, 0, 1, 1, 1);
  emitTo(legsBatch, legsGrp, thighKey, geos.thighL, 0, 0, 0, 1, 1, 1);
  emitTo(legsBatch, legsGrp, shinKey, geos.shinR, 0, 0, 0, 1, 1, 1);
  emitTo(legsBatch, legsGrp, shinKey, geos.shinL, 0, 0, 0, 1, 1, 1);

  if (legS === 1 || legS === 2 || legS === 3) {
    emitTo(
      legsBatch,
      legsGrp,
      'legsTrim',
      geos.cuff,
      0.062,
      0.082,
      0.315,
      1.1,
      1.1,
      1.1,
      0,
      1.12,
      0
    );
    emitTo(
      legsBatch,
      legsGrp,
      'legsTrim',
      geos.cuff,
      -0.036,
      0.068,
      0.202,
      1.1,
      1.1,
      1.1,
      0,
      -1.24,
      0
    );
  } else if (legS === 6) {
    emitTo(legsBatch, legsGrp, 'legs', geos.skirtFlare, 0, 0.035, 0, 1, 1, 1);
  } else if (isTowel) {
    emitTo(legsBatch, legsGrp, 'legs', geos.towelWrap, 0, 0.01, -0.01, 1.02, 1.0, 0.88);
    emitTo(
      legsBatch,
      legsGrp,
      'legsTrim',
      geos.towelRoll,
      0,
      0.195,
      -0.01,
      1.02,
      0.88,
      1.0,
      Math.PI / 2,
      0,
      0
    );
    emitTo(
      legsBatch,
      legsGrp,
      'legsTrim',
      geos.box,
      0.055,
      0.108,
      0.215,
      0.095,
      0.155,
      0.025,
      0.05,
      0.22,
      0.08
    );
  } else if (isUnderwear) {
    emitTo(legsBatch, legsGrp, 'legs', geos.boxerL, 0, 0, 0, 1, 1, 1);
    emitTo(legsBatch, legsGrp, 'legs', geos.boxerR, 0, 0, 0, 1, 1, 1);
    emitTo(
      legsBatch,
      legsGrp,
      'white',
      geos.towelRoll,
      0,
      0.155,
      -0.01,
      0.94,
      0.84,
      0.85,
      Math.PI / 2,
      0,
      0
    );
  }

  const isBarefoot = legS === 1 || legS === 4 || isTowel || isUnderwear;
  const footKey = isBarefoot ? 'skin' : 'sock';
  [
    [0.096, 0.064, 0.32, 0.05, 1.12, -0.1],
    [-0.076, 0.054, 0.202, 0.04, -1.24, 0.08]
  ].forEach(([fx, fy, fz, rx, ry, rz]) => {
    emitTo(
      legsBatch,
      legsGrp,
      footKey,
      geos.foot,
      fx,
      fy,
      fz,
      0.86,
      0.72,
      0.92,
      Math.PI / 2 + rx,
      ry,
      rz
    );
  });

  if (!isBarefoot) {
    if (legS === 2) {
      emitTo(
        legsBatch,
        legsGrp,
        'sock',
        geos.cuff,
        0.068,
        0.08,
        0.316,
        1.05,
        1.05,
        1.05,
        0,
        1.12,
        0
      );
      emitTo(
        legsBatch,
        legsGrp,
        'sock',
        geos.cuff,
        -0.042,
        0.066,
        0.202,
        1.05,
        1.05,
        1.05,
        0,
        -1.24,
        0
      );
    } else {
      emitTo(legsBatch, legsGrp, 'sock', geos.sockShinR, 0, 0, 0, 1, 1, 1);
      emitTo(legsBatch, legsGrp, 'sock', geos.sockShinL, 0, 0, 0, 1, 1, 1);
      emitTo(
        legsBatch,
        legsGrp,
        legS === 5 ? 'dark' : 'sock',
        geos.cuff,
        -0.095,
        0.098,
        0.292,
        1.18,
        1.18,
        1.18,
        0,
        1.4,
        0
      );
      emitTo(
        legsBatch,
        legsGrp,
        legS === 5 ? 'dark' : 'sock',
        geos.cuff,
        0.105,
        0.075,
        0.204,
        1.18,
        1.18,
        1.18,
        0,
        -1.52,
        0
      );
    }
  }

  if (batched) {
    const m = legsBatch.buildMesh(batchMat);
    if (m) legsGrp.add(m);
  }

  const torsoBatch = batched ? createColorBatcher() : null;
  const bodyS = ghost ? 1 : cfg.body.s;
  populateBody((k, g, ...args) => emitTo(torsoBatch, upperGrp, k, g, ...args), bodyS, geos);
  if (batched) {
    const m = torsoBatch.buildMesh(batchMat);
    if (m) upperGrp.add(m);
  }

  const armsBatch = batched ? createColorBatcher() : null;
  const isSleeveless = bodyS === 10;
  const shortSleeves = bodyS === 1 || bodyS === 6 || bodyS === 7;
  const armKey = bodyS === 3 || bodyS === 8 ? 'white' : 'body';

  if (isSleeveless) {
    emitTo(armsBatch, armsGrp, 'skin', geos.armL, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'skin', geos.armR, 0, 0, 0, 1, 1, 1);
  } else if (shortSleeves) {
    emitTo(armsBatch, armsGrp, armKey, geos.sleeveL, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, armKey, geos.sleeveR, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'skin', geos.forearmL, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'skin', geos.forearmR, 0, 0, 0, 1, 1, 1);
  } else {
    emitTo(armsBatch, armsGrp, armKey, geos.longSleeveL, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, armKey, geos.longSleeveR, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'skin', geos.wristSkinL, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'skin', geos.wristSkinR, 0, 0, 0, 1, 1, 1);
  }

  [-1, 1].forEach((side) => {
    emitTo(
      armsBatch,
      armsGrp,
      'skin',
      geos.sphere,
      side * 0.222,
      0.094,
      0.198,
      0.046,
      0.034,
      0.054,
      0.28,
      -side * 0.42,
      0
    );
    emitTo(
      armsBatch,
      armsGrp,
      'skin',
      geos.sphereLo,
      side * 0.188,
      0.09,
      0.21,
      0.02,
      0.019,
      0.03,
      0.28,
      side * 0.13,
      0
    );
  });
  populateWrist(
    (k, g, ...args) => emitTo(armsBatch, armsGrp, k, g, ...args),
    ghost ? 0 : cfg.wrist.s,
    geos
  );
  if (batched) {
    const m = armsBatch.buildMesh(batchMat);
    if (m) armsGrp.add(m);
  }
  upperGrp.add(armsGrp);

  const headBatch = batched ? createColorBatcher() : null;
  emitTo(headBatch, headGrp, 'skin', geos.head, 0, 0, 0, 1, 1, 0.96);

  const hideEars = !ghost && (cfg.head.s === 12 || cfg.head.s === 13 || cfg.head.s === 14);
  if (!hideEars) {
    [-1, 1].forEach((side) => {
      emitTo(
        headBatch,
        headGrp,
        'skin',
        geos.sphereLo,
        side * 0.208,
        -0.018,
        -0.008,
        0.028,
        0.044,
        0.036,
        0,
        0,
        -side * 0.14
      );
    });
  }

  if (ghost || !faceMeta.hidesNose) {
    emitTo(headBatch, headGrp, 'nose', geos.nose, 0, -0.028, 0.203, 0.021, 0.016, 0.022);
  }

  if (!ghost) {
    populateFace((k, g, ...args) => emitTo(headBatch, headGrp, k, g, ...args), cfg.face.s, geos);
  }
  const capY = populateHead(
    (k, g, ...args) => emitTo(headBatch, headGrp, k, g, ...args),
    ghost ? 0 : cfg.head.s,
    geos
  );

  if (batched) {
    const m = headBatch.buildMesh(batchMat);
    if (m) headGrp.add(m);
  }

  const eyeGrps =
    ghost || isEyesHiddenByFace(cfg.face.s)
      ? []
      : populateEyesAndEyewear(headGrp, cfg.eyes.s, colors, mats, batched, geos);

  upperGrp.add(headGrp);
  root.add(legsGrp, upperGrp);

  function setColors(nextRaw, nextDim = 1) {
    if (!mats) return;
    const next = sanitizeAvatarConfig(nextRaw);
    mats.skin.color.set(next.skin.c).multiplyScalar(nextDim);
    mats.nose.color.set(next.skin.c).multiplyScalar(nextDim * 0.9);
    mats.body.color.set(next.body.c).multiplyScalar(nextDim);
    mats.bodyTrim.color.set(next.body.c).multiplyScalar(nextDim * 0.82);
    mats.legs.color.set(next.legs.c).multiplyScalar(nextDim);
    mats.legsTrim.color.set(next.legs.c).multiplyScalar(nextDim * 0.8);
    mats.head.color.set(next.head.c).multiplyScalar(nextDim);
    mats.headTrim.color.set(next.head.c).multiplyScalar(nextDim * 0.8);
    mats.eyes.color.set(next.eyes.c).multiplyScalar(nextDim);
    mats.face.color.set(next.face.c).multiplyScalar(nextDim);
    mats.faceTrim.color.set(next.face.c).multiplyScalar(nextDim * 0.82);
    mats.wrist.color.set(next.wrist.c).multiplyScalar(nextDim);
    mats.wristTrim.color.set(next.wrist.c).multiplyScalar(nextDim * 0.8);
  }

  return {
    root,
    legsGrp,
    upper: upperGrp,
    armsGrp,
    headGrp,
    eyeGrps,
    capY,
    hasEyesOpen: eyeGrps.length > 0 && cfg.eyes.s !== 9 && cfg.eyes.s !== 10,
    headKind: headMeta.kind,
    setColors,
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
