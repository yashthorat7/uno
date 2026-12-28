import * as THREE from 'three';
import { isEyesHiddenByFace } from '@uno/shared';
import { getHeadSurfaceFrame } from '../avatarGeos.js';
import partData from '../data/avatarPartData.json' with { type: 'json' };

const {
  swoop: LOCKS_SWOOP,
  short: LOCKS_SHORT,
  tousled: LOCKS_TOUSLED,
  mohawk: LOCKS_MOHAWK,
  bangsSide: LOCKS_BANGS_SIDE
} = partData.hairLocks;

function emitLockList(emit, key, list, geo) {
  for (const [x, y, z, sc, rt] of list) {
    emit(key, geo, x, y, z, sc[0], sc[1], sc[2], rt[0], rt[1], rt[2]);
  }
}

function emitRibbonBow(emit, key, geos, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
  emit(key, geos.sphereHi, x, y, z, 0.022 * s, 0.022 * s, 0.018 * s, rx, ry, rz);
  emit(key, geos.cone, x - 0.036 * s, y, z, 0.024 * s, 0.052 * s, 0.016 * s, rx, ry, rz - Math.PI / 2);
  emit(key, geos.cone, x + 0.036 * s, y, z, 0.024 * s, 0.052 * s, 0.016 * s, rx, ry, rz + Math.PI / 2);
}

function emitBraidSide(emit, hairKey, tieKey, geos, side) {
  const pts = [
    [side * 0.192, 0.04, -0.042, 0.04],
    [side * 0.214, -0.028, -0.032, 0.038],
    [side * 0.214, -0.095, -0.014, 0.036],
    [side * 0.204, -0.158, 0.004, 0.033],
    [side * 0.192, -0.212, 0.018, 0.029],
    [side * 0.178, -0.256, 0.028, 0.023]
  ];
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z, r] = pts[i];
    emit(hairKey, geos.sphereHi, x, y, z, r * 0.92, r * 1.15, r * 0.92, 0.18, 0, -side * 0.12);
  }
  emit(tieKey, geos.strap, side * 0.182, -0.236, 0.022, 0.62, 0.62, 0.9, Math.PI / 2 - 0.18, 0, 0);
  emit(hairKey, geos.sphereHi, side * 0.174, -0.274, 0.032, 0.026, 0.032, 0.024, 0.2, 0, 0);
}

export function populateHead(emit, style, geos) {
  if (style === 0) return 0.23;

  if (style === 3) {
    emit('head', geos.afroDome, 0, 0, 0);
    return 0.27;
  }

  if (style >= 1 && style <= 8) {
    emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    if (style === 1) emitLockList(emit, 'head', LOCKS_SWOOP, geos.sphereHi);
    else if (style === 2) emitLockList(emit, 'head', LOCKS_SHORT, geos.sphereHi);
    else if (style === 4) emitLockList(emit, 'head', LOCKS_TOUSLED, geos.cone);
    else if (style === 5) {
      emit('head', geos.bobShell, 0, 0.015, 0, 1, 1, 1);
      emit('head', geos.sphereHi, 0, 0.19, 0.098, 0.132, 0.046, 0.075, 0.18, 0, 0);
      emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphereHi);
    } else if (style === 6) {
      emit('head', geos.ponyTail, 0, 0, 0, 1, 1, 1);
      emit('headTrim', geos.strap, 0, 0.168, -0.174, 1.08, 1.08, 1.4, 0.72, 0, 0);
      emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphereHi);
    } else if (style === 7) {
      [-0.195, 0.195].forEach((px) => {
        emit('head', geos.sphereHi, px, 0.192, -0.015, 0.105, 0.105, 0.105);
        emit(
          'headTrim',
          geos.strap,
          px * 0.85,
          0.162,
          -0.012,
          0.95,
          0.95,
          1.2,
          0,
          0,
          px > 0 ? -0.6 : 0.6
        );
      });
      emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphereHi);
    } else if (style === 8) {
      emit('head', geos.longHairShell, 0, 0.02, 0, 1, 1, 1);
      emit('head', geos.frontStrandL, 0, 0, 0);
      emit('head', geos.frontStrandR, 0, 0, 0);
      emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphereHi);
    }
    return style === 4 ? 0.31 : style === 6 ? 0.28 : 0.26;
  }

  if (style === 25) {
    emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    emit('head', geos.sidePony, 0, 0, 0);
    emit('headTrim', geos.strap, 0.16, 0.06, -0.135, 0.92, 0.92, 1.25, 0.2, 0.72, 0);
    emitLockList(emit, 'head', LOCKS_SHORT, geos.sphereHi);
    return 0.255;
  }

  if (style === 26) {
    emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    emit('head', geos.pigtailL, 0, 0, 0);
    emit('head', geos.pigtailR, 0, 0, 0);
    [-1, 1].forEach((side) => {
      emit('headTrim', geos.strap, side * 0.205, 0.095, -0.046, 0.9, 0.9, 1.2, 0, Math.PI / 2, 0);
    });
    emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphereHi);
    return 0.26;
  }

  if (style === 27) {
    emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    emitLockList(emit, 'head', LOCKS_SHORT, geos.sphereHi);
    emitBraidSide(emit, 'head', 'headTrim', geos, 1);
    emitBraidSide(emit, 'head', 'headTrim', geos, -1);
    return 0.255;
  }

  if (style === 28) {
    emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    emit('head', geos.sphereHi, 0, 0.278, -0.032, 0.112, 0.088, 0.112);
    emit('headTrim', geos.strap, 0, 0.232, -0.028, 1.85, 1.85, 1.2, Math.PI / 2, 0, 0);
    emit('head', geos.frontStrandL, 0, 0, 0);
    emit('head', geos.frontStrandR, 0, 0, 0);
    emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphereHi);
    return 0.36;
  }

  if (style === 29) {
    emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    emit('head', geos.longHairShell, 0, 0.02, 0, 1, 1, 1);
    emit('head', geos.halfUpTail, 0, 0, 0);
    emitRibbonBow(emit, 'headTrim', geos, 0, 0.215, -0.15, -0.4, 0, 0, 1.05);
    emit('head', geos.frontStrandL, 0, 0, 0);
    emit('head', geos.frontStrandR, 0, 0, 0);
    emitLockList(emit, 'head', LOCKS_BANGS_SIDE, geos.sphereHi);
    return 0.275;
  }

  if (style === 30) {
    emit('head', geos.afroDome, 0, 0, 0, 1.02, 0.98, 1.0);
    emit('head', geos.ringletShell, 0, 0, 0);
    return 0.275;
  }

  if (style === 31) {
    emit('underHair', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    emit('underHair', geos.longHairShell, 0, 0.02, 0, 1, 1, 1);
    emit('underHair', geos.frontStrandL, 0, 0, 0);
    emit('underHair', geos.frontStrandR, 0, 0, 0);
    emitLockList(emit, 'underHair', LOCKS_BANGS_SIDE, geos.sphereHi);
    emit('head', geos.headband, 0, 0.012, -0.004, 1.07, 1.07, 1.07, 0.22, 0, 0);
    emitRibbonBow(emit, 'head', geos, 0.145, 0.232, 0.048, 0.12, -0.18, -0.52, 1.15);
    return 0.305;
  }

  if (style === 16) {
    emitLockList(emit, 'head', LOCKS_MOHAWK, geos.cone);
    return 0.31;
  }

  if (style === 17) {
    emit('head', geos.sphereHi, 0, 0.226, 0.064, 0.068, 0.062, 0.132, 0.26, 0, 0);
    emit('head', geos.sphereHi, 0, 0.212, -0.036, 0.062, 0.052, 0.118, -0.18, 0, 0);
    return 0.29;
  }

  if (style === 18) {
    emit('head', geos.bowlCut, 0, 0.008, -0.002, 1.0, 1.0, 0.96, -0.05, 0, 0);
    return 0.258;
  }

  if (style === 9 || style === 10 || style === 21) {
    const isBack = style === 21;
    emit('head', geos.capDome, 0, 0.032, -0.004, 1, 1, 0.96, isBack ? 0.04 : -0.02, 0, 0);
    emit(
      'headTrim',
      geos.capBrim,
      0,
      0.088,
      isBack ? -0.124 : 0.122,
      1,
      1,
      1,
      isBack ? -0.1 : 0.1,
      isBack ? Math.PI : 0,
      0
    );
    emit('headTrim', geos.sphereLo, 0, 0.262, -0.008, 0.022, 0.014, 0.022);
    if (style === 9) {
      emit('underHair', geos.sphere, 0, 0.075, 0.172, 0.074, 0.014, 0.032, 0.22, 0, 0);
    } else if (style === 10) {
      emit('underHair', geos.ponyTail, 0, 0, 0, 1, 1, 1);
      emit('headTrim', geos.strap, 0, 0.168, -0.172, 1.05, 1.05, 1.4, 0.72, 0, 0);
    } else {
      emit('headTrim', geos.box, 0, 0.106, 0.194, 0.082, 0.02, 0.016);
      emit('underHair', geos.sphere, 0, 0.122, 0.184, 0.06, 0.028, 0.022);
    }
    return 0.28;
  }

  if (style === 11) {
    emit('head', geos.capDome, 0, 0.056, -0.01, 1.02, 1.12, 1.01, -0.08, 0, 0);
    emit('headTrim', geos.beanieBand, 0, 0.096, -0.008, 1.01, 0.96, 1.15, Math.PI / 2 - 0.1, 0, 0);
    emit('headTrim', geos.sphere, 0, 0.302, -0.025, 0.048, 0.048, 0.048);
    return 0.325;
  }

  if (style === 12) {
    emit('head', geos.monkeyCap, 0, 0, 0, 1, 1, 1);
    emit('headTrim', geos.monkeyRing, 0, 0.004, 0.194, 1.04, 0.86, 1.25, 0.08, 0, 0);
    emit('headTrim', geos.monkeyNeck, 0, -0.212, 0, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('headTrim', geos.sphere, 0, 0.28, -0.01, 0.054, 0.054, 0.054);
    return 0.33;
  }

  if (style === 13 || style === 14) {
    emit('underHair', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    if (style === 13) {
      emitLockList(emit, 'underHair', LOCKS_SWOOP, geos.sphere);
    } else {
      emit('underHair', geos.bobShell, 0, 0.015, 0, 0.98, 1, 0.98);
      emitLockList(emit, 'underHair', LOCKS_BANGS_SIDE, geos.sphere);
    }
    emit('head', geos.headband, 0, 0.014, -0.008, 1, 1, 1, 0, 0, 0);
    [-1, 1].forEach((side) => {
      emit('head', geos.earcup, side * 0.242, 0.006, -0.008, 1, 1, 1, 0, 0, Math.PI / 2);
      emit('dark', geos.earpad, side * 0.224, 0.006, -0.008, 1, 1, 1, 0, Math.PI / 2, 0);
      emit('headTrim', geos.sphereLo, side * 0.262, 0.006, -0.008, 0.012, 0.042, 0.042);
    });
    if (style === 14) {
      [-1, 1].forEach((side) => {
        emit('head', geos.cone, side * 0.16, 0.258, -0.008, 0.05, 0.086, 0.04, 0, 0, -side * 0.36);
        emit(
          'headTrim',
          geos.cone,
          side * 0.16,
          0.252,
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
    return 0.26;
  }

  if (style === 19) {
    emit('underHair', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    emitLockList(emit, 'underHair', LOCKS_SHORT, geos.sphere);
    emit('head', geos.headband, 0, 0.01, -0.008, 0.96, 1.0, 0.96, 0, 0, 0);
    emit('head', geos.sphere, -0.092, 0.335, 0.008, 0.048, 0.165, 0.03, 0.08, 0, 0.16);
    emit('headTrim', geos.sphere, -0.092, 0.332, 0.026, 0.028, 0.118, 0.014, 0.08, 0, 0.16);
    emit('head', geos.sphere, 0.098, 0.318, 0.028, 0.048, 0.16, 0.03, 0.36, 0, -0.24);
    emit('headTrim', geos.sphere, 0.098, 0.31, 0.046, 0.028, 0.115, 0.014, 0.36, 0, -0.24);
    return 0.44;
  }

  if (style === 20) {
    emit('headTrim', geos.headband, 0, 0.01, -0.008, 0.95, 1.0, 0.95, 0, 0, 0);
    emit('dark', geos.alienAntL, 0, 0, 0);
    emit('dark', geos.alienAntR, 0, 0, 0);
    emit('head', geos.sphere, 0.158, 0.352, 0.036, 0.042, 0.042, 0.042);
    emit('head', geos.sphere, -0.158, 0.352, 0.036, 0.042, 0.042, 0.042);
    return 0.38;
  }

  if (style === 22) {
    emit('headTrim', geos.beanieBand, 0, 0.155, -0.008, 0.88, 0.86, 1.35, Math.PI / 2 - 0.08, 0, 0);
    emit('head', geos.chefPuff, 0, 0.008, -0.012, 1, 1, 0.96, -0.08, 0, 0);
    return 0.43;
  }

  if (style === 23) {
    emit('head', geos.capDome, 0, 0.044, -0.006, 1.0, 1.05, 0.98, -0.04, 0, 0);
    emit('headTrim', geos.beanieBand, 0, 0.098, -0.006, 0.98, 0.96, 0.72, Math.PI / 2 - 0.06, 0, 0);
    emit('headTrim', geos.cyl, 0, 0.284, -0.014, 0.014, 0.046, 0.014);
    emit('white', geos.box, 0, 0.308, -0.014, 0.28, 0.01, 0.034, 0, 0.45, 0);
    emit('headTrim', geos.box, 0, 0.308, -0.014, 0.034, 0.01, 0.28, 0, 0.45, 0);
    emit('dark', geos.sphereLo, 0, 0.314, -0.014, 0.022, 0.022, 0.022);
    return 0.33;
  }

  if (style === 24) {
    emit('underHair', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    emitLockList(emit, 'underHair', LOCKS_SWOOP, geos.sphere);
    emit('dark', geos.headband, 0, 0.01, -0.008, 0.95, 1.0, 0.95, 0, 0, 0);
    [-1, 1].forEach((side) => {
      emit('head', geos.cone, side * 0.125, 0.248, 0.048, 0.042, 0.135, 0.042, -0.26, 0, -side * 0.46);
    });
    return 0.34;
  }

  return 0.255;
}

export function populateFace(emit, style, geos) {
  if (style === 6) {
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
  } else if (style === 7 || style === 8) {
    emit('face', geos.mustacheL, 0, 0, 0);
    emit('face', geos.mustacheR, 0, 0, 0);
    if (style === 8) {
      emit('face', geos.goateeShell, 0, 0, 0);
    }
  } else if (style === 9) {
    emit('face', geos.beardShell, 0, 0, 0);
    emit('face', geos.mustacheL, 0, 0, 0);
    emit('face', geos.mustacheR, 0, 0, 0);
  } else if (style === 13) {
    emit('face', geos.beardShell, 0, 0, 0);
    emit('face', geos.wizardBeardFull, 0, 0, 0);
    emit('face', geos.mustacheL, 0, 0, 0, 1.04, 1.06, 1.0);
    emit('face', geos.mustacheR, 0, 0, 0, 1.04, 1.06, 1.0);
  } else if (style === 14) {
    const noseF = getHeadSurfaceFrame(-0.022, 0);
    emit(
      'face',
      geos.sphere,
      noseF.pos.x + noseF.normal.x * 0.024,
      noseF.pos.y + noseF.normal.y * 0.024,
      noseF.pos.z + noseF.normal.z * 0.024,
      0.036,
      0.036,
      0.036
    );
  } else if (style === 15) {
    emit('face', geos.box, 0, -0.008, 0.21, 0.088, 0.026, 0.012, 0, 0, 0.12);
    emit('faceTrim', geos.box, 0, -0.008, 0.214, 0.032, 0.022, 0.008, 0, 0, 0.12);
  } else if (style === 11) {
    emit('face', geos.oxygenCup, 0, -0.056, 0.186, 1.05, 1.05, 1.05, Math.PI / 2 - 0.16, 0, 0);
    emit('white', geos.cyl, 0, -0.048, 0.256, 0.024, 0.02, 0.024, Math.PI / 2, 0, 0);
    emit('faceTrim', geos.cyl, 0, -0.048, 0.268, 0.016, 0.008, 0.016, Math.PI / 2, 0, 0);
    emit('face', geos.oxygenTube, 0, 0, 0, 1, 1, 1);
    emit('dark', geos.beanieBand, 0, -0.042, 0, 0.96, 0.96, 0.35, Math.PI / 2 + 0.12, 0, 0);
  } else if (style === 17) {
    emit('face', geos.box, 0, 0.016, 0.214, 0.042, 0.008, 0.008);
    [-1, 1].forEach((side) => {
      emit('face', geos.torus, side * 0.072, 0.014, 0.205, 0.046, 0.046, 0.046, 0, side * 0.28, 0);
      emit('face', geos.box, side * 0.158, 0.018, 0.125, 0.009, 0.009, 0.155, 0, -side * 0.48, 0);
    });
  } else if (style === 18) {
    emit('face', geos.sphere, -0.072, 0.014, 0.202, 0.048, 0.042, 0.022, 0, -0.32, 0);
    emit('dark', geos.beanieBand, 0, 0.056, 0, 0.9, 0.87, 0.3, Math.PI / 2 + 0.16, 0.28, 0.26);
  }
}

let cachedForeheadMaskTex = null;

function getForeheadMaskTex() {
  if (cachedForeheadMaskTex) return cachedForeheadMaskTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext?.('2d');
  if (typeof ctx?.createImageData !== 'function') return null;
  const img = ctx.createImageData(64, 64);
  for (let y = 0; y < 64; y++) {
    const v = 1 - y / 63;
    const fy = Math.pow(Math.sin(v * Math.PI), 1.4) * (0.35 + 0.65 * v);
    for (let x = 0; x < 64; x++) {
      const u = x / 63;
      const fx = Math.pow(Math.sin(u * Math.PI), 1.6);
      const a = Math.round(fx * fy * 255);
      const idx = (y * 64 + x) * 4;
      img.data[idx] = 255;
      img.data[idx + 1] = 255;
      img.data[idx + 2] = 255;
      img.data[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedForeheadMaskTex = tex;
  return tex;
}

export function populateDynamicFace(headCenterGrp, cfg, colors, mats, batched, geos) {
  const hidesEyes = isEyesHiddenByFace(cfg.face.s);
  const hidesMouth = cfg.face.s === 11;

  const skinMat = batched
    ? new THREE.MeshStandardMaterial({ color: colors.skin, roughness: 0.78, metalness: 0.02 })
    : mats.skin;
  const darkMat = batched
    ? new THREE.MeshStandardMaterial({ color: colors.dark, roughness: 0.68, metalness: 0.02 })
    : mats.dark;
  const whiteMat = batched
    ? new THREE.MeshStandardMaterial({ color: colors.white, roughness: 0.8, metalness: 0.02 })
    : mats.white;
  const maroonMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    roughness: 0.75,
    metalness: 0.02
  });
  const tongueMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    roughness: 0.72,
    metalness: 0.02
  });
  const foreheadMaskTex = getForeheadMaskTex();
  const sweatTintMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    map: foreheadMaskTex,
    roughness: 0.85,
    metalness: 0,
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const angryTintMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    map: foreheadMaskTex,
    roughness: 0.85,
    metalness: 0,
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const sweatDropMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.18,
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0
  });
  const laughDropMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.18,
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0
  });
  const tearWaveMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.42,
    roughness: 0.2,
    metalness: 0.05,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const spitDropMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.05,
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const joyTearMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.28,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0
  });
  const glintMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.85,
    roughness: 0.1,
    metalness: 0
  });
  const devilHornMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0x450a0a,
    emissiveIntensity: 0.25,
    roughness: 0.35,
    metalness: 0.08
  });

  const eyeGrps = [];
  const eyes = [];
  const brows = [];
  let eyeGlintL = null;
  let eyeGlintR = null;
  let joyTearL = null;
  let joyTearR = null;

  if (!hidesEyes) {
    [1, -1].forEach((side) => {
      const frame = getHeadSurfaceFrame(0.012, side * 0.34);
      const eg = new THREE.Group();
      eg.position.copy(frame.pos);
      eg.quaternion.copy(frame.quat);

      const pill = new THREE.Mesh(geos.eyePill, darkMat);
      const sclera = new THREE.Mesh(geos.eyeSclera, whiteMat);
      sclera.visible = false;
      const pupil = new THREE.Mesh(geos.eyePupil, darkMat);
      pupil.position.z = 0.007;
      pupil.visible = false;

      const glint = new THREE.Mesh(geos.sphereLo, glintMat);
      glint.position.set(0.0085, 0.01, 0.016);
      glint.scale.setScalar(0.0068);
      glint.visible = false;

      const joyTear = new THREE.Mesh(geos.joyTear, joyTearMat);
      joyTear.position.set(0, -0.012, 0.012);
      joyTear.visible = false;

      const lidTop = new THREE.Mesh(geos.eyeLid, skinMat);
      lidTop.scale.set(1.04, 1.0, 1.08);
      lidTop.position.set(0, 0.006, 0.01);
      lidTop.visible = false;

      const lidBot = new THREE.Mesh(geos.eyeLid, skinMat);
      lidBot.scale.set(1.04, 1.0, 1.08);
      lidBot.position.set(0, -0.006, 0.01);
      lidBot.rotation.z = Math.PI;
      lidBot.visible = false;

      const arc = new THREE.Mesh(geos.eyeArc, darkMat);
      arc.position.set(0, -0.008, 0.005);
      arc.rotation.z = Math.PI * 0.075;
      arc.visible = false;

      eg.add(pill, sclera, pupil, glint, joyTear, lidTop, lidBot, arc);
      headCenterGrp.add(eg);
      eyeGrps.push(eg);
      eyes.push({
        side,
        group: eg,
        basePos: frame.pos.clone(),
        pill,
        sclera,
        pupil,
        glint,
        joyTear,
        lidTop,
        lidBot,
        arc
      });
      if (side > 0) {
        eyeGlintL = glint;
        joyTearL = joyTear;
      } else {
        eyeGlintR = glint;
        joyTearR = joyTear;
      }

      const browFrame = getHeadSurfaceFrame(0.056, side * 0.34);
      const browPivot = new THREE.Group();
      browPivot.position.copy(browFrame.pos).addScaledVector(browFrame.normal, 0.007);
      browPivot.quaternion.copy(browFrame.quat);
      browPivot.visible = false;

      const browMesh = new THREE.Mesh(geos.browBar, darkMat);
      browPivot.add(browMesh);
      headCenterGrp.add(browPivot);
      brows.push({ side, pivot: browPivot, mesh: browMesh });
    });
  }

  let mouth = null;
  const spitDrops = [];
  if (!hidesMouth) {
    const mouthGrp = new THREE.Group();

    const smile = new THREE.Mesh(geos.smile, darkMat);
    const frown = new THREE.Mesh(geos.mouthFrown, darkMat);
    frown.visible = false;
    const smirk = new THREE.Mesh(geos.mouthSmirk, darkMat);
    smirk.visible = false;
    const flat = new THREE.Mesh(geos.mouthFlat, darkMat);
    flat.visible = false;
    const wavy = new THREE.Mesh(geos.mouthWavy, darkMat);
    wavy.visible = false;

    const teeth = new THREE.Group();
    teeth.visible = false;
    teeth.add(
      new THREE.Mesh(geos.mouthTeethRim, darkMat),
      new THREE.Mesh(geos.mouthTeethBar, whiteMat),
      new THREE.Mesh(geos.mouthTeethBite, darkMat)
    );
    for (const th of [-0.09, -0.03, 0.03, 0.09]) {
      const f = getHeadSurfaceFrame(-0.074, th);
      const tick = new THREE.Mesh(geos.box, darkMat);
      tick.position.copy(f.pos).addScaledVector(f.normal, 0.0218);
      tick.quaternion.copy(f.quat);
      tick.scale.set(0.003, 0.022, 0.004);
      teeth.add(tick);
    }

    const laugh = new THREE.Group();
    const mf = getHeadSurfaceFrame(-0.072, 0);
    laugh.position.copy(mf.pos).addScaledVector(mf.normal, 0.005);
    laugh.quaternion.copy(mf.quat);
    laugh.visible = false;

    const laughRim = new THREE.Mesh(geos.mouthLaughCavity, darkMat);
    laughRim.scale.set(1.12, 1.14, 0.85);
    laughRim.position.z = -0.001;
    const laughCavity = new THREE.Mesh(geos.mouthLaughCavity, maroonMat);
    const laughTeeth = new THREE.Mesh(geos.box, whiteMat);
    laughTeeth.scale.set(0.064, 0.009, 0.008);
    laughTeeth.position.set(0, 0.0035, 0.0065);
    const laughTongue = new THREE.Mesh(geos.sphereLo, tongueMat);
    laughTongue.scale.set(0.022, 0.011, 0.007);
    laughTongue.position.set(0, -0.014, 0.0065);
    laugh.add(laughRim, laughCavity, laughTeeth, laughTongue);

    const shock = new THREE.Group();
    shock.position.copy(mf.pos).addScaledVector(mf.normal, 0.005);
    shock.quaternion.copy(mf.quat);
    shock.visible = false;
    const shockRim = new THREE.Mesh(geos.mouthShockCavity, darkMat);
    shockRim.scale.set(1.16, 1.12, 0.85);
    shockRim.position.z = -0.001;
    const shockCavity = new THREE.Mesh(geos.mouthShockCavity, maroonMat);
    shock.add(shockRim, shockCavity);

    const tongue = new THREE.Group();
    tongue.position.copy(mf.pos).addScaledVector(mf.normal, 0.005);
    tongue.quaternion.copy(mf.quat);
    tongue.visible = false;
    const tongueMouthRim = new THREE.Mesh(geos.mouthLaughCavity, darkMat);
    tongueMouthRim.scale.set(1.02, 0.92, 0.85);
    tongueMouthRim.position.z = -0.001;
    const tongueMouthCavity = new THREE.Mesh(geos.mouthLaughCavity, maroonMat);
    tongueMouthCavity.scale.set(0.92, 0.82, 1);
    const tongueMesh = new THREE.Mesh(geos.tongueOut, tongueMat);
    tongueMesh.position.set(0, -0.004, 0.006);
    tongue.add(tongueMouthRim, tongueMouthCavity, tongueMesh);
    for (let i = 0; i < 4; i++) {
      const drop = new THREE.Mesh(geos.sphereLo, spitDropMat);
      drop.visible = false;
      tongue.add(drop);
      spitDrops.push(drop);
    }

    mouthGrp.add(smile, frown, smirk, flat, wavy, teeth, laugh, shock, tongue);
    headCenterGrp.add(mouthGrp);
    mouth = {
      group: mouthGrp,
      smile,
      frown,
      smirk,
      flat,
      wavy,
      teeth,
      laugh,
      shock,
      tongue,
      tongueMesh
    };
  }

  let foreheadTint = null;
  let angryTint = null;
  if (!hidesEyes) {
    foreheadTint = new THREE.Mesh(geos.foreheadTint, sweatTintMat);
    foreheadTint.visible = false;
    angryTint = new THREE.Mesh(geos.foreheadTint, angryTintMat);
    angryTint.visible = false;
    headCenterGrp.add(foreheadTint, angryTint);
  }

  const sweatDrop = new THREE.Mesh(geos.sweatDrop, sweatDropMat);
  sweatDrop.position.set(-0.228, 0.09, 0.115);
  sweatDrop.rotation.z = 0.16;
  sweatDrop.visible = false;
  headCenterGrp.add(sweatDrop);

  const dropZ = hidesEyes ? 0.228 : 0.184;
  const laughDropL = new THREE.Mesh(geos.sweatDrop, laughDropMat);
  laughDropL.position.set(0.112, -0.006, dropZ);
  laughDropL.rotation.z = 0.88;
  laughDropL.visible = false;

  const laughDropR = new THREE.Mesh(geos.sweatDrop, laughDropMat);
  laughDropR.position.set(-0.112, -0.006, dropZ);
  laughDropR.rotation.z = -0.88;
  laughDropR.visible = false;

  const tearWaveL = new THREE.Mesh(geos.tearWaveL, tearWaveMat);
  tearWaveL.visible = false;
  const tearWaveR = new THREE.Mesh(geos.tearWaveR, tearWaveMat);
  tearWaveR.visible = false;

  const devilHornL = new THREE.Mesh(geos.devilHornL, devilHornMat);
  devilHornL.visible = false;
  const devilHornR = new THREE.Mesh(geos.devilHornR, devilHornMat);
  devilHornR.visible = false;

  headCenterGrp.add(laughDropL, laughDropR, tearWaveL, tearWaveR, devilHornL, devilHornR);

  const faceRig = {
    hidesEyes,
    hidesMouth,
    hasEyesOpen: eyeGrps.length > 0,
    eyeGrps,
    eyes,
    brows,
    mouth,
    tints: { foreheadTint, sweatTintMat, angryTint, angryTintMat },
    drops: {
      sweatDrop,
      sweatDropMat,
      laughDropL,
      laughDropR,
      laughDropMat,
      tearWaveL,
      tearWaveR,
      tearWaveMat,
      spitDrops,
      spitDropMat,
      joyTearL,
      joyTearR,
      joyTearMat
    },
    extras: {
      eyeGlintL,
      eyeGlintR,
      devilHornL,
      devilHornR
    }
  };

  return { eyeGrps, faceRig };
}
