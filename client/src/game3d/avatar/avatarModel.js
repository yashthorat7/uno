import * as THREE from 'three';
import { FACE_META, isEyesHiddenByFace, sanitizeAvatarConfig } from '@uno/shared';
import { createColorBatcher } from '../core/batchUtils.js';
import { getAvatarGeos } from './avatarGeos.js';
import presets from './data/avatarPresets.json' with { type: 'json' };
import { populateArms, populateBody, populateLegs } from './parts/bodyParts.js';
import { populateEyesAndEyewear, populateFace, populateHead } from './parts/headParts.js';

function scaleHex(cssHex, mult) {
  return new THREE.Color(cssHex).multiplyScalar(mult).getHex();
}

function resolveAvatarColors(cfg, mutedDim, ghost) {
  if (ghost) return presets.ghostColorsHex;
  return {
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

export function buildIsolatedEyesPreview(styleIdx, colorHex) {
  const geos = getAvatarGeos();
  const grp = new THREE.Group();
  const colors = { eyes: new THREE.Color(colorHex).getHex(), dark: 0x1e202b };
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
  const needsDoubleSide = !ghost && (cfg.head.s === 12 || cfg.body.s === 10);
  const colors = resolveAvatarColors(cfg, mutedDim, ghost);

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

  const legS = ghost ? 1 : cfg.legs.s;
  const bodyS = ghost ? 1 : cfg.body.s;
  const wristS = ghost ? 0 : cfg.wrist.s;
  const headS = ghost ? 0 : cfg.head.s;

  const legsBatch = batched ? createColorBatcher() : null;
  populateLegs(createEmitter(batched, legsBatch, legsGrp, mats, colors), legS, geos);
  if (batched) {
    const m = legsBatch.buildMesh(batchMat);
    if (m) legsGrp.add(m);
  }

  const torsoBatch = batched ? createColorBatcher() : null;
  populateBody(createEmitter(batched, torsoBatch, upperGrp, mats, colors), bodyS, geos);
  if (batched) {
    const m = torsoBatch.buildMesh(batchMat);
    if (m) upperGrp.add(m);
  }

  const armsBatch = batched ? createColorBatcher() : null;
  populateArms(createEmitter(batched, armsBatch, armsGrp, mats, colors), bodyS, wristS, geos);
  if (batched) {
    const m = armsBatch.buildMesh(batchMat);
    if (m) armsGrp.add(m);
  }
  upperGrp.add(armsGrp);

  const headBatch = batched ? createColorBatcher() : null;
  const headEmit = createEmitter(batched, headBatch, headGrp, mats, colors);
  headEmit('skin', geos.head, 0, 0, 0, 1, 1, 0.96);

  if (!(!ghost && (headS === 12 || headS === 13 || headS === 14))) {
    [-1, 1].forEach((side) => {
      headEmit(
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
    headEmit('nose', geos.nose, 0, -0.028, 0.203, 0.021, 0.016, 0.022);
  }
  if (!ghost) populateFace(headEmit, cfg.face.s, geos);
  const capY = populateHead(headEmit, headS, geos);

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
