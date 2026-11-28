import * as THREE from 'three';
import partData from '../data/avatarPartData.json' with { type: 'json' };

const {
  swoop: LOCKS_SWOOP,
  short: LOCKS_SHORT,
  curly: LOCKS_CURLY,
  tousled: LOCKS_TOUSLED,
  bobLower: LOCKS_BOB_LOWER,
  bangsSide: LOCKS_BANGS_SIDE
} = partData.hairLocks;

function emitLockList(emit, key, list, geo) {
  for (const [x, y, z, sc, rt] of list) {
    emit(key, geo, x, y, z, sc[0], sc[1], sc[2], rt[0], rt[1], rt[2]);
  }
}

export function populateHead(emit, style, geos) {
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

export function populateFace(emit, style, geos) {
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

export function populateEyesAndEyewear(headGrp, eyeS, colors, mats, batched, geos) {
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

  const sx = eyeS === 2 || eyeS === 6 ? 0.028 : 0.024;
  const sy = eyeS === 2 ? 0.035 : eyeS === 5 ? 0.019 : eyeS === 6 ? 0.022 : 0.03;

  [-1, 1].forEach((side) => {
    const eg = new THREE.Group();
    eg.position.set(side * 0.072, 0.012, 0.197);
    eg.rotation.y = side * 0.24;

    if (eyeS === 3) {
      eg.add(new THREE.Mesh(geos.eyeArc, irisMat));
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
      const rim = new THREE.Mesh(eyeS === 8 ? geos.squareRim : geos.glassRim, frameMat);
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
