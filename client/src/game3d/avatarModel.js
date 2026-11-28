import * as THREE from 'three';
import { sanitizeAvatarConfig } from '@uno/shared';
import { getAvatarGeos } from './avatarGeos.js';
import { createColorBatcher } from './batchUtils.js';

const LOCKS_SWOOP = [
  [0.035, 0.205, 0.098, [0.115, 0.058, 0.095], [0.18, -0.22, -0.18]],
  [-0.088, 0.185, 0.092, [0.088, 0.054, 0.082], [0.22, 0.28, 0.34]],
  [0.135, 0.145, 0.048, [0.072, 0.058, 0.078], [0.08, -0.2, -0.35]],
  [-0.138, 0.138, 0.042, [0.068, 0.056, 0.076], [0.08, 0.2, 0.35]],
  [0.0, 0.222, -0.035, [0.132, 0.058, 0.122], [-0.14, 0, 0]]
];

const LOCKS_SHORT = [
  [-0.06, 0.195, 0.092, [0.085, 0.05, 0.075], [0.15, 0.2, 0.2]],
  [0.06, 0.195, 0.092, [0.085, 0.05, 0.075], [0.15, -0.2, -0.2]],
  [0.0, 0.22, -0.02, [0.135, 0.05, 0.125], [-0.1, 0, 0]]
];

const LOCKS_BOB = [
  [-0.18, -0.02, 0.01, [0.078, 0.135, 0.085], [0, 0, 0.1]],
  [0.18, -0.02, 0.01, [0.078, 0.135, 0.085], [0, 0, -0.1]],
  [-0.12, -0.05, -0.13, [0.088, 0.135, 0.088], [0.1, 0, 0]],
  [0.12, -0.05, -0.13, [0.088, 0.135, 0.088], [0.1, 0, 0]],
  [0.0, -0.05, -0.16, [0.105, 0.135, 0.088], [0.12, 0, 0]],
  [0.0, 0.19, 0.095, [0.135, 0.052, 0.082], [0.18, 0, 0]]
];

const LOCKS_SPIKY = [
  [0.0, 0.285, 0.02, [0.065, 0.145, 0.065], [0.08, 0, 0]],
  [-0.1, 0.245, 0.06, [0.058, 0.13, 0.058], [0.24, 0, 0.35]],
  [0.1, 0.245, 0.06, [0.058, 0.13, 0.058], [0.24, 0, -0.35]],
  [-0.08, 0.235, -0.07, [0.06, 0.13, 0.06], [-0.25, 0, 0.3]],
  [0.08, 0.235, -0.07, [0.06, 0.13, 0.06], [-0.25, 0, -0.3]]
];

function scaleHex(cssHex, mult) {
  return new THREE.Color(cssHex).multiplyScalar(mult).getHex();
}

function addPart(target, geo, colHex, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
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

function populateHeadgear(emit, style, geos) {
  if (style === 0) return 0.23;

  if (style === 6) {
    emit('head', geos.capDome, 0, 0.036, 0, 1, 1, 1, -0.1, 0, 0);
    emit('headTrim', geos.capBrim, 0, 0.068, 0.115, 1, 1, 1, 0.12, 0, 0);
    return 0.27;
  }

  if (style === 7) {
    emit('head', geos.capDome, 0, 0.032, -0.01, 1, 1.04, 1, -0.14, 0, 0);
    emit('headTrim', geos.beanieBand, 0, 0.058, -0.005, 1, 1, 1, Math.PI / 2 - 0.14, 0, 0);
    emit('headTrim', geos.icoLo, 0, 0.272, -0.02, 0.05, 0.05, 0.05);
    return 0.31;
  }

  emit('head', geos.hairCap, 0, 0.006, -0.008, 1.0, 1.0, 0.98, -0.22, 0, 0);

  if (style === 4) {
    [-0.21, 0.21].forEach((px) => {
      emit('head', geos.ico, px, 0.17, -0.03, 0.105, 0.105, 0.105);
    });
    return 0.25;
  }

  if (style === 5) {
    LOCKS_SPIKY.forEach(([x, y, z, sc, rt]) => {
      emit('head', geos.cone4, x, y, z, sc[0], sc[1], sc[2], rt[0], rt[1], rt[2]);
    });
    return 0.28;
  }

  const locks = style === 2 ? LOCKS_SHORT : style === 3 ? LOCKS_BOB : LOCKS_SWOOP;
  locks.forEach(([x, y, z, sc, rt]) => {
    emit('head', geos.icoLo, x, y, z, sc[0], sc[1], sc[2], rt[0], rt[1], rt[2]);
  });
  return 0.255;
}

function populateFace(emit, style, geos) {
  if (style === 0) return;

  if (style === 1 || style === 4 || style === 7) {
    [-1, 1].forEach((side) => {
      emit('face', geos.icoLo, side * 0.118, -0.042, 0.164, 0.038, 0.02, 0.011, 0, side * 0.45, 0);
    });
  }

  if (style === 4) {
    emit('face', geos.icoLo, 0, -0.022, 0.205, 0.02, 0.014, 0.014);
  }

  if (style === 5) {
    emit('face', geos.box, 0.108, -0.032, 0.178, 0.05, 0.02, 0.01, 0, 0.42, -0.18);
  }

  if (style === 6) {
    [-1, 1].forEach((side) => {
      emit('dark', geos.box, side * 0.125, -0.036, 0.176, 0.056, 0.006, 0.006, 0, side * 0.48, 0.1);
      emit('dark', geos.box, side * 0.125, -0.052, 0.174, 0.056, 0.006, 0.006, 0, side * 0.48, -0.08);
    });
  }

  if (style === 2 || style === 3 || style === 7) {
    [-0.072, 0.072].forEach((gx) => {
      emit('dark', geos.glassRim, gx, 0.008, 0.198, 1, 1, 1, 0, gx > 0 ? 0.2 : -0.2, 0);
      if (style === 3) {
        emit('dark', geos.glassLens, gx, 0.008, 0.201, 1, 1, 1, 0, gx > 0 ? 0.2 : -0.2, 0);
      }
    });
    emit('dark', geos.box, 0, 0.011, 0.203, 0.055, 0.007, 0.007);
  }
}

function populateWrist(emit, style, geos) {
  if (style === 0) return;

  const addRightWatch = (thick = 0.012, dialSize = 0.038, bandKey = 'wrist') => {
    emit(bandKey, geos.strap, 0.232, 0.109, 0.181, 1, 1, thick / 0.012, 0.72, -0.36, 0.24);
    emit('dark', geos.box, 0.232, 0.145, 0.155, dialSize, dialSize, 0.018, 0.72, -0.36, 0.24);
  };

  if (style === 1) addRightWatch(0.012, 0.036, 'wrist');
  else if (style === 2) emit('wrist', geos.strap, 0.232, 0.112, 0.178, 1.04, 1.04, 1.7, 0.72, -0.36, 0.24);
  else if (style === 3) {
    emit('wrist', geos.strap, 0.234, 0.114, 0.176, 1.02, 1.02, 0.75, 0.72, -0.36, 0.24);
    emit('dark', geos.strap, 0.228, 0.104, 0.186, 1.02, 1.02, 0.75, 0.72, -0.36, 0.24);
  } else if (style === 4) {
    addRightWatch(0.014, 0.044, 'dark');
    emit('wrist', geos.box, 0.232, 0.147, 0.154, 0.03, 0.03, 0.022, 0.72, -0.36, 0.24);
  } else if (style === 5) {
    emit('wrist', geos.strap, 0.232, 0.11, 0.18, 1.02, 1.02, 1.2, 0.72, -0.36, 0.24);
    emit('wrist', geos.strap, -0.232, 0.11, 0.18, 1.02, 1.02, 1.2, 0.72, 0.36, -0.24);
  } else if (style === 6) {
    addRightWatch(0.016, 0.048, 'wrist');
  } else if (style === 7) {
    addRightWatch(0.012, 0.036, 'wrist');
    emit('wrist', geos.strap, -0.232, 0.11, 0.18, 1.02, 1.02, 1.1, 0.72, 0.36, -0.24);
  }
}

export function buildStylizedAvatar(rawConfig, { batched = false, mutedDim = 1 } = {}) {
  const cfg = sanitizeAvatarConfig(rawConfig);
  const geos = getAvatarGeos();

  const colors = {
    skin: scaleHex(cfg.skin.c, mutedDim),
    body: scaleHex(cfg.body.c, mutedDim),
    bodyTrim: scaleHex(cfg.body.c, mutedDim * 0.84),
    legs: scaleHex(cfg.legs.c, mutedDim),
    head: scaleHex(cfg.head.c, mutedDim),
    headTrim: scaleHex(cfg.head.c, mutedDim * 0.8),
    eyes: scaleHex(cfg.eyes.c, mutedDim),
    face: scaleHex(cfg.face.c, mutedDim),
    wrist: scaleHex(cfg.wrist.c, mutedDim),
    sock: scaleHex('#F4F2EE', mutedDim),
    sole: scaleHex('#D7DCE6', mutedDim),
    dark: scaleHex('#1E202B', mutedDim),
    white: scaleHex('#FFFFFF', mutedDim)
  };

  const mats = batched
    ? null
    : {
        skin: new THREE.MeshLambertMaterial({ color: colors.skin }),
        body: new THREE.MeshLambertMaterial({ color: colors.body }),
        bodyTrim: new THREE.MeshLambertMaterial({ color: colors.bodyTrim }),
        legs: new THREE.MeshLambertMaterial({ color: colors.legs }),
        head: new THREE.MeshLambertMaterial({ color: colors.head }),
        headTrim: new THREE.MeshLambertMaterial({ color: colors.headTrim }),
        eyes: new THREE.MeshLambertMaterial({ color: colors.eyes }),
        face: new THREE.MeshLambertMaterial({
          color: colors.face,
          transparent: cfg.face.s === 1,
          opacity: cfg.face.s === 1 ? 0.56 : 1
        }),
        wrist: new THREE.MeshLambertMaterial({ color: colors.wrist }),
        sock: new THREE.MeshLambertMaterial({ color: colors.sock }),
        sole: new THREE.MeshLambertMaterial({ color: colors.sole }),
        dark: new THREE.MeshLambertMaterial({ color: colors.dark }),
        white: new THREE.MeshLambertMaterial({ color: colors.white })
      };

  const batchMat = batched ? new THREE.MeshLambertMaterial({ vertexColors: true }) : null;

  const root = new THREE.Group();
  const legsGrp = new THREE.Group();
  const upperGrp = new THREE.Group();
  upperGrp.position.set(0, 0.12, 0);
  const armsGrp = new THREE.Group();
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.7, 0.008);

  const emitTo = (batch, group, key, geo, x, y, z, sx, sy, sz, rx, ry, rz) => {
    addPart(batched ? { batch } : { group, mat: mats[key] }, geo, colors[key], x, y, z, sx, sy, sz, rx, ry, rz);
  };

  const legsBatch = batched ? createColorBatcher() : null;
  const legS = cfg.legs.s;
  const shinKey = legS === 3 ? 'skin' : 'legs';
  const shoeTopKey = legS === 2 ? 'body' : legS === 5 ? 'dark' : legS === 7 ? 'bodyTrim' : 'sock';
  const shoeSoleKey = legS === 5 ? 'dark' : 'sole';

  emitTo(legsBatch, legsGrp, 'legs', geos.ico, 0, 0.095, -0.015, 0.214, 0.098, 0.178);
  emitTo(legsBatch, legsGrp, 'legs', geos.thighR, 0, 0, 0, 1, 1, 1);
  emitTo(legsBatch, legsGrp, 'legs', geos.thighL, 0, 0, 0, 1, 1, 1);
  emitTo(legsBatch, legsGrp, shinKey, geos.shinR, 0, 0, 0, 1, 1, 1);
  emitTo(legsBatch, legsGrp, shinKey, geos.shinL, 0, 0, 0, 1, 1, 1);
  if (legS === 2 || legS === 6) {
    emitTo(legsBatch, legsGrp, 'bodyTrim', geos.cuff, 0.062, 0.082, 0.315, 1.05, 1.05, 1.05, 0, 1.12, 0);
    emitTo(legsBatch, legsGrp, 'bodyTrim', geos.cuff, -0.036, 0.068, 0.202, 1.05, 1.05, 1.05, 0, -1.24, 0);
  }
  [
    [0.108, 0.062, 0.322, 0.06, 1.12, -0.12],
    [-0.088, 0.052, 0.2, 0.05, -1.24, 0.1]
  ].forEach(([fx, fy, fz, rx, ry, rz]) => {
    emitTo(legsBatch, legsGrp, shoeTopKey, geos.shoe, fx, fy, fz, 0.92, 0.72, 1.0, Math.PI / 2 + rx, ry, rz);
    emitTo(legsBatch, legsGrp, shoeSoleKey, geos.shoe, fx, fy - 0.028, fz, 0.98, 0.28, 1.04, Math.PI / 2 + rx, ry, rz);
  });
  if (batched) {
    const m = legsBatch.buildMesh(batchMat);
    if (m) legsGrp.add(m);
  }

  const torsoBatch = batched ? createColorBatcher() : null;
  const bodyS = cfg.body.s;
  const torsoBaseKey = bodyS === 4 ? 'bodyTrim' : 'body';

  emitTo(torsoBatch, upperGrp, torsoBaseKey, geos.torso, 0, 0, 0, 1.04, 1.0, 0.86);
  if (bodyS === 3) {
    emitTo(torsoBatch, upperGrp, 'bodyTrim', geos.hoodCollar, 0, 0.454, -0.018, 1, 1, 1, Math.PI / 2 + 0.18, 0, 0);
    emitTo(torsoBatch, upperGrp, 'bodyTrim', geos.box, 0, 0.12, 0.205, 0.2, 0.11, 0.04, -0.1, 0, 0);
  } else {
    emitTo(torsoBatch, upperGrp, 'bodyTrim', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
  }
  if (bodyS === 4 || bodyS === 7) {
    emitTo(torsoBatch, upperGrp, 'body', geos.box, 0, 0.25, 0.01, 0.36, 0.34, 0.34);
  } else if (bodyS === 5) {
    emitTo(torsoBatch, upperGrp, 'white', geos.box, 0, 0.27, 0.008, 0.43, 0.075, 0.37);
  } else if (bodyS === 6) {
    emitTo(torsoBatch, upperGrp, 'white', geos.box, 0, 0.38, 0.185, 0.055, 0.11, 0.03);
  }
  emitTo(torsoBatch, upperGrp, 'skin', geos.neck, 0, 0.495, 0.004, 1, 1, 1);
  if (batched) {
    const m = torsoBatch.buildMesh(batchMat);
    if (m) upperGrp.add(m);
  }

  const armsBatch = batched ? createColorBatcher() : null;
  const shortSleeves = bodyS === 2 || bodyS === 4;
  if (shortSleeves) {
    emitTo(armsBatch, armsGrp, 'body', geos.sleeveL, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'body', geos.sleeveR, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'skin', geos.forearmL, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'skin', geos.forearmR, 0, 0, 0, 1, 1, 1);
  } else {
    emitTo(armsBatch, armsGrp, 'body', geos.armL, 0, 0, 0, 1, 1, 1);
    emitTo(armsBatch, armsGrp, 'body', geos.armR, 0, 0, 0, 1, 1, 1);
    [-1, 1].forEach((side) => {
      emitTo(armsBatch, armsGrp, 'bodyTrim', geos.cuff, side * 0.236, 0.116, 0.172, 1, 1, 1, 0.75, -side * 0.35, 0.25);
    });
  }
  [-1, 1].forEach((side) => {
    emitTo(armsBatch, armsGrp, 'skin', geos.icoLo, side * 0.222, 0.094, 0.198, 0.048, 0.036, 0.056, 0.28, -side * 0.42, 0);
    emitTo(armsBatch, armsGrp, 'skin', geos.icoLo, side * 0.188, 0.09, 0.21, 0.022, 0.021, 0.032, 0.28, side * 0.13, 0);
  });
  populateWrist((k, g, ...args) => emitTo(armsBatch, armsGrp, k, g, ...args), cfg.wrist.s, geos);
  if (batched) {
    const m = armsBatch.buildMesh(batchMat);
    if (m) armsGrp.add(m);
  }
  upperGrp.add(armsGrp);

  const headBatch = batched ? createColorBatcher() : null;
  emitTo(headBatch, headGrp, 'skin', geos.head, 0, 0, 0, 1, 1, 0.96);
  [-1, 1].forEach((side) => {
    emitTo(headBatch, headGrp, 'skin', geos.icoLo, side * 0.208, -0.018, -0.008, 0.028, 0.044, 0.036, 0, 0, -side * 0.14);
  });
  emitTo(headBatch, headGrp, 'dark', geos.smile, 0, -0.064, 0.186, 1, 1, 1, 0, 0, Math.PI + (Math.PI * 0.16) / 2);

  if (cfg.skin.s === 2 || cfg.skin.s === 5) {
    [-1, 1].forEach((side) => {
      emitTo(headBatch, headGrp, 'skin', geos.icoLo, side * 0.115, -0.032, 0.162, 0.032, 0.016, 0.01, 0, side * 0.45, 0);
    });
  }

  populateFace((k, g, ...args) => emitTo(headBatch, headGrp, k, g, ...args), cfg.face.s, geos);
  const capY = populateHeadgear((k, g, ...args) => emitTo(headBatch, headGrp, k, g, ...args), cfg.head.s, geos);

  if (batched) {
    const m = headBatch.buildMesh(batchMat);
    if (m) headGrp.add(m);
  }

  const eyeGrps = [];
  const eyeMat = batched ? new THREE.MeshLambertMaterial({ color: colors.eyes }) : mats.eyes;
  const shineMat = batched ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : mats.white;
  const eyeS = cfg.eyes.s;
  const sx = eyeS === 2 ? 0.027 : eyeS === 6 ? 0.026 : 0.023;
  const sy = eyeS === 0 ? 0.005 : eyeS === 2 ? 0.034 : eyeS === 5 ? 0.018 : eyeS === 6 ? 0.026 : 0.03;

  [-1, 1].forEach((side) => {
    const eg = new THREE.Group();
    eg.position.set(side * 0.072, 0.006, 0.193);
    eg.rotation.y = side * 0.24;
    if (eyeS === 3) eg.rotation.z = side * 0.14;
    if (eyeS === 4) eg.rotation.z = -side * 0.16;

    const eye = new THREE.Mesh(geos.ico, eyeMat);
    eye.scale.set(sx, sy, 0.012);
    eg.add(eye);

    if (eyeS === 2 || eyeS === 7) {
      const glint = new THREE.Mesh(geos.icoLo, shineMat);
      glint.scale.set(0.0085, 0.0085, 0.0085);
      glint.position.set(0.007, 0.009, 0.01);
      eg.add(glint);
    }

    headGrp.add(eg);
    eyeGrps.push(eg);
  });

  upperGrp.add(headGrp);
  root.add(legsGrp, upperGrp);

  function setColors(nextRaw, nextDim = 1) {
    if (!mats) return;
    const next = sanitizeAvatarConfig(nextRaw);
    mats.skin.color.set(next.skin.c).multiplyScalar(nextDim);
    mats.body.color.set(next.body.c).multiplyScalar(nextDim);
    mats.bodyTrim.color.set(next.body.c).multiplyScalar(nextDim * 0.84);
    mats.legs.color.set(next.legs.c).multiplyScalar(nextDim);
    mats.head.color.set(next.head.c).multiplyScalar(nextDim);
    mats.headTrim.color.set(next.head.c).multiplyScalar(nextDim * 0.8);
    mats.eyes.color.set(next.eyes.c).multiplyScalar(nextDim);
    mats.face.color.set(next.face.c).multiplyScalar(nextDim);
    mats.wrist.color.set(next.wrist.c).multiplyScalar(nextDim);
    mats.sock.color.setHex(0xf4f2ee).multiplyScalar(nextDim);
    mats.sole.color.setHex(0xd7dce6).multiplyScalar(nextDim);
  }

  return {
    root,
    legsGrp,
    upper: upperGrp,
    armsGrp,
    headGrp,
    eyeGrps,
    capY,
    hasEyesOpen: eyeS !== 0,
    setColors,
    configKey: JSON.stringify([cfg.head.s, cfg.eyes.s, cfg.face.s, cfg.body.s, cfg.legs.s, cfg.wrist.s, cfg.skin.s])
  };
}
