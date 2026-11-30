import * as THREE from 'three';
import { isEyesHiddenByFace } from '@uno/shared';
import { getHeadSurfaceFrame } from '../avatarGeos.js';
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
    emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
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
      [-0.198, 0.198].forEach((px) => {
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
    emit('head', geos.capDome, 0, 0.036, -0.004, 1, 1, 0.96, -0.02, 0, 0);
    emit('headTrim', geos.capBrim, 0, 0.092, 0.122, 1, 1, 1, 0.1, 0, 0);
    emit('headTrim', geos.sphereLo, 0, 0.266, -0.014, 0.02, 0.012, 0.02);
    if (style === 9) {
      emit('underHair', geos.sphere, 0, 0.075, 0.172, 0.074, 0.014, 0.032, 0.22, 0, 0);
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
    emit('headTrim', geos.sphere, 0, 0.298, -0.025, 0.046, 0.046, 0.046);
    emitLockList(emit, 'underHair', LOCKS_BANGS_SIDE, geos.sphere);
    return 0.32;
  }

  if (style === 12) {
    emit('head', geos.monkeyCap, 0, 0, 0, 1, 1, 1);
    emit('headTrim', geos.monkeyRing, 0, 0.002, 0.2, 1.02, 0.84, 1.18, 0, 0, 0);
    emit('headTrim', geos.monkeyNeck, 0, -0.212, 0, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('headTrim', geos.sphere, 0, 0.28, -0.01, 0.054, 0.054, 0.054);
    return 0.33;
  }

  if (style === 13 || style === 14) {
    emit('underHair', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.96, -0.22, 0, 0);
    if (style === 13) {
      emitLockList(emit, 'underHair', LOCKS_SWOOP, geos.sphere);
    } else {
      emitLockList(emit, 'underHair', LOCKS_BOB_LOWER, geos.sphere);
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
    emitLockList(emit, 'underHair', LOCKS_BANGS_SIDE, geos.sphere);
    return 0.26;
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
    if (style === 8) {
      emit('face', geos.sphere, 0, -0.118, 0.173, 0.042, 0.034, 0.026, 0.35, 0, 0);
    }
  } else if (style === 9) {
    emit('face', geos.beardWrap, 0, -0.084, 0.004, 1, 1, 1);
    emit('face', geos.sphere, 0, -0.125, 0.145, 0.105, 0.06, 0.068, 0.25, 0, 0);
  } else if (style === 10) {
    emit('face', geos.lowerMask, 0, -0.056, 0.004, 1, 1, 1);
    emit('faceTrim', geos.box, 0, -0.006, 0.214, 0.115, 0.012, 0.012);
    [-1, 1].forEach((side) => {
      emit('white', geos.box, side * 0.168, -0.032, 0.088, 0.008, 0.007, 0.145, 0, -side * 0.56, 0);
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

export function populateDynamicFace(headCenterGrp, cfg, colors, mats, batched, geos) {
  const hidesEyes = isEyesHiddenByFace(cfg.face.s);
  const hidesMouth = cfg.face.s >= 10;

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
  const blushMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.85,
    metalness: 0,
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const sweatTintMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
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

  const eyeGrps = [];
  const eyes = [];
  const brows = [];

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

      const lidTop = new THREE.Mesh(geos.eyeLid, skinMat);
      lidTop.scale.set(1.04, 1.0, 1.08);
      lidTop.position.set(0, 0.006, 0.006);
      lidTop.visible = false;

      const lidBot = new THREE.Mesh(geos.eyeLid, skinMat);
      lidBot.scale.set(1.04, 1.0, 1.08);
      lidBot.position.set(0, -0.006, 0.006);
      lidBot.rotation.z = Math.PI;
      lidBot.visible = false;

      const arc = new THREE.Mesh(geos.eyeArc, darkMat);
      arc.position.set(0, -0.008, 0.005);
      arc.rotation.z = Math.PI * 0.075;
      arc.visible = false;

      eg.add(pill, sclera, pupil, lidTop, lidBot, arc);
      headCenterGrp.add(eg);
      eyeGrps.push(eg);
      eyes.push({ side, group: eg, pill, sclera, pupil, lidTop, lidBot, arc });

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
  if (!hidesMouth) {
    const mouthGrp = new THREE.Group();
    if (cfg.face.s === 9) mouthGrp.position.z = 0.018;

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
    for (const th of [-0.08, 0, 0.08]) {
      const f = getHeadSurfaceFrame(-0.074, th);
      const tick = new THREE.Mesh(geos.box, darkMat);
      tick.position.copy(f.pos).addScaledVector(f.normal, 0.0195);
      tick.quaternion.copy(f.quat);
      tick.scale.set(0.0032, 0.024, 0.005);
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

    mouthGrp.add(smile, frown, smirk, flat, wavy, teeth, laugh);
    headCenterGrp.add(mouthGrp);
    mouth = { group: mouthGrp, smile, frown, smirk, flat, wavy, teeth, laugh };
  }

  let cheekL = null;
  let cheekR = null;
  if (!hidesMouth) {
    cheekL = new THREE.Mesh(geos.cheekFlushL, blushMat);
    cheekR = new THREE.Mesh(geos.cheekFlushR, blushMat);
    cheekL.visible = false;
    cheekR.visible = false;
    headCenterGrp.add(cheekL, cheekR);
  }

  let foreheadTint = null;
  if (!hidesEyes) {
    foreheadTint = new THREE.Mesh(geos.foreheadTint, sweatTintMat);
    foreheadTint.visible = false;
    headCenterGrp.add(foreheadTint);
  }

  const sweatDrop = new THREE.Mesh(geos.sweatDrop, sweatDropMat);
  sweatDrop.position.set(-0.228, 0.09, 0.115);
  sweatDrop.rotation.z = 0.16;
  sweatDrop.visible = false;
  headCenterGrp.add(sweatDrop);

  let laughDropL = null;
  let laughDropR = null;
  if (!hidesEyes) {
    laughDropL = new THREE.Mesh(geos.sweatDrop, laughDropMat);
    laughDropL.position.set(0.112, -0.006, 0.184);
    laughDropL.rotation.z = 0.88;
    laughDropL.visible = false;

    laughDropR = new THREE.Mesh(geos.sweatDrop, laughDropMat);
    laughDropR.position.set(-0.112, -0.006, 0.184);
    laughDropR.rotation.z = -0.88;
    laughDropR.visible = false;

    headCenterGrp.add(laughDropL, laughDropR);
  }

  const faceRig = {
    hidesEyes,
    hidesMouth,
    hasEyesOpen: eyeGrps.length > 0,
    eyeGrps,
    eyes,
    brows,
    mouth,
    tints: { cheekL, cheekR, foreheadTint, blushMat, sweatTintMat },
    drops: { sweatDrop, sweatDropMat, laughDropL, laughDropR, laughDropMat }
  };

  return { eyeGrps, faceRig };
}
