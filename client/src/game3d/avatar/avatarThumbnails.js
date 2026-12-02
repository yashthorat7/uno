import * as THREE from 'three';
import { getAvailableColors, sanitizeAvatarConfig } from '@uno/shared';
import { buildSharedGeoSet, disposeSceneObject } from '../core/scratch.js';
import { createWebGLViewport } from '../core/viewport.js';
import { getAvatarSharedSet } from './avatarGeos.js';
import { buildStylizedAvatar } from './avatarModel.js';
import presets from './data/avatarPresets.json' with { type: 'json' };

const THUMB_SIZE = 224;
const MAX_CACHE_ENTRIES = 320;
const THUMB_CACHE = new Map();
const { neutralThumbBase: NEUTRAL_BASE, thumbFraming: FRAMING } = presets;

export function getThumbCameraFraming(catId, styleIdx) {
  if (catId === 'skin') return FRAMING.skin;
  if (catId === 'head') {
    if (styleIdx === 6 || styleIdx === 8 || styleIdx === 10) return FRAMING.headBack;
    if (styleIdx === 21) return FRAMING.headBackCap;
    if (styleIdx === 16 || styleIdx === 17) return FRAMING.headSide;
    if (
      styleIdx === 4 ||
      styleIdx === 19 ||
      styleIdx === 20 ||
      styleIdx === 22 ||
      styleIdx === 23 ||
      styleIdx === 24
    ) {
      return FRAMING.headTall;
    }
    if (styleIdx === 12) return FRAMING.headMask;
    if (styleIdx === 13 || styleIdx === 14) return FRAMING.headPhones;
    return FRAMING.headDefault;
  }
  if (catId === 'face') {
    if (styleIdx === 11) return FRAMING.faceOxygen;
    if (styleIdx === 13) return FRAMING.faceWizard;
    if (styleIdx === 10 || styleIdx === 12 || styleIdx >= 20) return FRAMING.faceMask;
    return FRAMING.faceDefault;
  }
  if (catId === 'body') {
    if (styleIdx === 14) return FRAMING.bodyCape;
    if (styleIdx === 11) return FRAMING.bodyHoodUp;
    return FRAMING.body;
  }
  if (catId === 'wrist') {
    return styleIdx === 6 || styleIdx === 7 || styleIdx === 10
      ? FRAMING.wristDual
      : FRAMING.wristDefault;
  }
  return FRAMING.legs;
}

function getThumbViewDir(catId, styleIdx) {
  if (catId === 'head') {
    if (styleIdx === 6 || styleIdx === 10) return [0.84, 0.24, -0.44];
    if (styleIdx === 25) return [0.76, 0.2, 0.6];
    if (styleIdx === 8 || styleIdx === 29 || styleIdx === 31) return [0.72, 0.22, 0.66];
    if (styleIdx === 21) return [0.82, 0.24, -0.45];
    if (styleIdx === 16 || styleIdx === 17) return [0.76, 0.26, 0.56];
    if (styleIdx === 13 || styleIdx === 14) return [0.54, 0.22, 0.82];
    if (styleIdx === 26 || styleIdx === 27 || styleIdx === 30) return [0.34, 0.18, 0.92];
    return [0.36, 0.22, 0.9];
  }
  if (catId === 'face') {
    if (styleIdx === 11) return [0.56, 0.12, 0.82];
    if (styleIdx === 13) return [0.32, 0.1, 0.94];
    return [0.26, 0.1, 0.96];
  }
  if (catId === 'body') {
    if (styleIdx === 14) return [-0.82, 0.24, 0.52];
    return [0.28, 0.18, 0.94];
  }
  if (catId === 'wrist') {
    const dual = styleIdx === 6 || styleIdx === 7 || styleIdx === 10;
    return dual ? [0, 0.34, 0.94] : [0.58, 0.34, 0.74];
  }
  return [0.2, 0.6, 0.78];
}

function resolveThumbColor(catId, styleIdx, preferredColor) {
  const palette = getAvailableColors(catId, styleIdx);
  if (!palette.length) return '#1E202B';
  const norm = typeof preferredColor === 'string' ? preferredColor.toUpperCase() : '';
  if (norm && palette.includes(norm)) return norm;
  if (catId === 'head' && styleIdx >= 9 && styleIdx !== 16 && styleIdx !== 17 && styleIdx !== 18) {
    return palette[2] || palette[0];
  }
  if (catId === 'legs' && styleIdx === 7) return '#60A5FA';
  return palette[0];
}

function buildThumbConfig(catId, styleIdx, colorHex) {
  const cfg = {
    skin: { ...NEUTRAL_BASE.skin },
    head: { s: 0, c: '#2C1D17' },
    eyes: { ...NEUTRAL_BASE.eyes },
    face: { s: 0, c: '#1B1D26' },
    body: { s: 1, c: '#CBD5E1' },
    wrist: { s: 0, c: '#E5A93B' },
    legs: { s: 1, c: '#64748B' }
  };

  cfg[catId] = { s: styleIdx, c: colorHex };
  return sanitizeAvatarConfig(cfg);
}

const TMP_BOX = new THREE.Box3();
const TMP_CENTER = new THREE.Vector3();
const TMP_DIR = new THREE.Vector3();
const TMP_RIGHT = new THREE.Vector3();
const TMP_UP = new THREE.Vector3();
const TMP_CORNER = new THREE.Vector3();
const TMP_HAND = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function fitCameraToBox(camera, box, dirTuple, fov = 26, padding = 1.0, centerOffset = null) {
  box.getCenter(TMP_CENTER);
  if (centerOffset) TMP_CENTER.add(centerOffset);
  TMP_DIR.set(...dirTuple).normalize();
  TMP_RIGHT.crossVectors(WORLD_UP, TMP_DIR);
  if (TMP_RIGHT.lengthSq() < 1e-5) TMP_RIGHT.set(1, 0, 0);
  else TMP_RIGHT.normalize();
  TMP_UP.crossVectors(TMP_DIR, TMP_RIGHT).normalize();

  let maxX = 0.01;
  let maxY = 0.01;
  let maxZ = 0.01;
  const { min, max } = box;
  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        TMP_CORNER.set(ix ? max.x : min.x, iy ? max.y : min.y, iz ? max.z : min.z).sub(TMP_CENTER);
        maxX = Math.max(maxX, Math.abs(TMP_CORNER.dot(TMP_RIGHT)));
        maxY = Math.max(maxY, Math.abs(TMP_CORNER.dot(TMP_UP)));
        maxZ = Math.max(maxZ, Math.abs(TMP_CORNER.dot(TMP_DIR)));
      }
    }
  }

  const halfTan = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
  const dist = (Math.max(maxX, maxY) * padding) / halfTan + maxZ;
  camera.fov = fov;
  camera.position.copy(TMP_CENTER).addScaledVector(TMP_DIR, dist);
  camera.lookAt(TMP_CENTER);
  camera.updateProjectionMatrix();
}

export function createThumbnailRenderer() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 10);
  const renderer = createWebGLViewport({
    alpha: true,
    preserveDrawingBuffer: true,
    pixelRatioCap: null,
    exposure: 1.06
  });
  renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
  renderer.setPixelRatio(1);

  scene.add(new THREE.HemisphereLight(0xfffef9, 0xa0aec9, 1.4));
  const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
  keyLight.position.set(2.2, 3.6, 2.8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xd4e6ff, 0.85);
  rimLight.position.set(-2.5, 2.2, -1.8);
  scene.add(rimLight);

  const sharedSet = buildSharedGeoSet(getAvatarSharedSet());
  let disposed = false;

  function getCachedPreset(catId, styleIdx, preferredColor = null) {
    if (disposed) return '';
    const effectiveColor = resolveThumbColor(catId, styleIdx, preferredColor);
    return THUMB_CACHE.get(`${catId}|${styleIdx}|${effectiveColor}`) || '';
  }

  function renderPreset(catId, styleIdx, preferredColor = null) {
    if (disposed) return '';
    const effectiveColor = resolveThumbColor(catId, styleIdx, preferredColor);
    const key = `${catId}|${styleIdx}|${effectiveColor}`;
    if (THUMB_CACHE.has(key)) return THUMB_CACHE.get(key);

    const rig = buildStylizedAvatar(buildThumbConfig(catId, styleIdx, effectiveColor), {
      batched: false,
      mannequin: true,
      mannequinPart: catId
    });
    const previewObj = rig.root;

    if (catId === 'wrist') {
      const dual = styleIdx === 6 || styleIdx === 7 || styleIdx === 10;
      if (!dual) {
        rig.armPivot.children[3].visible = false;
        rig.armPivot.children[4].visible = false;
        rig.armPivot.children[5].visible = false;
      }
    }

    scene.add(previewObj);
    previewObj.updateMatrixWorld(true);

    if (catId === 'wrist') {
      const dual = styleIdx === 6 || styleIdx === 7 || styleIdx === 10;
      if (dual) {
        TMP_BOX.setFromObject(rig.armPivot);
        fitCameraToBox(camera, TMP_BOX, getThumbViewDir(catId, styleIdx), 24, 0.88);
      } else {
        TMP_BOX.setFromObject(rig.armPivot.children[1]);
        TMP_BOX.expandByObject(rig.armPivot.children[2]);
        rig.hands[0].getWorldPosition(TMP_HAND);
        TMP_BOX.getCenter(TMP_CENTER);
        TMP_HAND.sub(TMP_CENTER).multiplyScalar(0.35);
        fitCameraToBox(camera, TMP_BOX, getThumbViewDir(catId, styleIdx), 23, 0.66, TMP_HAND);
      }
    } else if (catId === 'body') {
      TMP_BOX.setFromObject(previewObj);
      if (styleIdx !== 11 && styleIdx !== 14) {
        // crop above the collar so torso clothing fills the tile
        TMP_BOX.max.y = Math.min(TMP_BOX.max.y, 0.64);
      }
      const pad = styleIdx === 11 || styleIdx === 14 ? 0.94 : 0.86;
      fitCameraToBox(camera, TMP_BOX, getThumbViewDir(catId, styleIdx), 26, pad);
    } else if (catId === 'face') {
      TMP_BOX.setFromObject(previewObj);
      const isFull =
        styleIdx === 9 ||
        styleIdx === 10 ||
        styleIdx === 11 ||
        styleIdx === 12 ||
        styleIdx === 13 ||
        styleIdx >= 20;
      const offset = styleIdx === 13 ? null : new THREE.Vector3(0, 0.02, 0.05);
      const pad = isFull ? 0.88 : 0.74;
      fitCameraToBox(camera, TMP_BOX, getThumbViewDir(catId, styleIdx), 26, pad, offset);
    } else if (catId === 'head') {
      TMP_BOX.setFromObject(previewObj);
      const isLongHair =
        styleIdx === 8 ||
        styleIdx === 25 ||
        styleIdx === 26 ||
        styleIdx === 27 ||
        styleIdx === 29 ||
        styleIdx === 30 ||
        styleIdx === 31;
      if (!isLongHair) {
        // trim neck at bottom so hair/hat sits large and centered
        TMP_BOX.min.y = Math.max(TMP_BOX.min.y, 0.56);
      }
      const isTall =
        styleIdx === 4 ||
        styleIdx === 16 ||
        styleIdx === 19 ||
        styleIdx === 20 ||
        styleIdx === 22 ||
        styleIdx === 23 ||
        styleIdx === 24 ||
        styleIdx === 28;
      fitCameraToBox(
        camera,
        TMP_BOX,
        getThumbViewDir(catId, styleIdx),
        26,
        isTall ? 0.96 : isLongHair ? 0.92 : 0.88
      );
    } else {
      TMP_BOX.setFromObject(previewObj);
      fitCameraToBox(camera, TMP_BOX, getThumbViewDir(catId, styleIdx), 26, 0.84);
    }

    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');

    scene.remove(previewObj);
    disposeSceneObject(previewObj, sharedSet);

    if (THUMB_CACHE.size >= MAX_CACHE_ENTRIES) {
      const firstKey = THUMB_CACHE.keys().next().value;
      THUMB_CACHE.delete(firstKey);
    }
    THUMB_CACHE.set(key, url);
    return url;
  }

  function dispose() {
    disposed = true;
    disposeSceneObject(scene, sharedSet);
    renderer.dispose();
  }

  return { getCachedPreset, renderPreset, dispose };
}
