import * as THREE from 'three';
import { getAvailableColors, sanitizeAvatarConfig } from '@uno/shared';
import { buildSharedGeoSet, disposeSceneObject } from '../core/scratch.js';
import { createWebGLViewport } from '../core/viewport.js';
import { getAvatarSharedSet } from './avatarGeos.js';
import { buildIsolatedEyesPreview, buildStylizedAvatar } from './avatarModel.js';
import presets from './data/avatarPresets.json' with { type: 'json' };

const THUMB_SIZE = 160;
const STATIC_THUMB_CACHE = new Map();
const { neutralThumbBase: NEUTRAL_BASE, thumbFraming: FRAMING } = presets;

export function getThumbCameraFraming(catId, styleIdx) {
  if (catId === 'skin') return FRAMING.skin;
  if (catId === 'head') {
    if (styleIdx === 6 || styleIdx === 8 || styleIdx === 10) return FRAMING.headBack;
    if (styleIdx === 12) return FRAMING.headMask;
    if (styleIdx === 13 || styleIdx === 14) return FRAMING.headPhones;
    return FRAMING.headDefault;
  }
  if (catId === 'eyes') return styleIdx === 10 ? FRAMING.eyesVisor : FRAMING.eyesDefault;
  if (catId === 'face') {
    if (styleIdx === 11) return FRAMING.faceOxygen;
    if (styleIdx >= 10) return FRAMING.faceMask;
    return FRAMING.faceDefault;
  }
  if (catId === 'body') return FRAMING.body;
  if (catId === 'wrist') {
    return styleIdx === 6 || styleIdx === 7 ? FRAMING.wristDual : FRAMING.wristDefault;
  }
  return FRAMING.legs;
}

function getShowcaseColor(catId, styleIdx) {
  const palette = getAvailableColors(catId, styleIdx);
  if (!palette.length) return '#1E202B';
  if (catId === 'head' && styleIdx >= 9) return palette[2] || palette[0];
  return palette[0];
}

function buildThumbConfig(catId, styleIdx) {
  const colorHex = getShowcaseColor(catId, styleIdx);
  const cfg = {
    skin: { ...NEUTRAL_BASE.skin },
    head: { ...NEUTRAL_BASE.head },
    eyes: { ...NEUTRAL_BASE.eyes },
    face: { ...NEUTRAL_BASE.face },
    body: { ...NEUTRAL_BASE.body },
    wrist: { ...NEUTRAL_BASE.wrist },
    legs: { ...NEUTRAL_BASE.legs }
  };

  if (catId === 'wrist') cfg.body = { s: 1, c: '#E2E8F0' };
  if (catId === 'body') cfg.legs = { s: 1, c: '#CBD5E1' };

  cfg[catId] = { s: styleIdx, c: colorHex };
  return sanitizeAvatarConfig(cfg);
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

  function renderPreset(catId, styleIdx) {
    if (disposed) return '';
    const key = `${catId}|${styleIdx}`;
    if (STATIC_THUMB_CACHE.has(key)) return STATIC_THUMB_CACHE.get(key);

    const previewObj =
      catId === 'eyes'
        ? buildIsolatedEyesPreview(styleIdx, getShowcaseColor(catId, styleIdx))
        : buildStylizedAvatar(buildThumbConfig(catId, styleIdx), { batched: false }).root;

    scene.add(previewObj);

    const framing = getThumbCameraFraming(catId, styleIdx);
    camera.fov = framing.fov;
    camera.position.set(...framing.pos);
    camera.lookAt(...framing.look);
    camera.updateProjectionMatrix();

    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');

    scene.remove(previewObj);
    disposeSceneObject(previewObj, sharedSet);
    STATIC_THUMB_CACHE.set(key, url);
    return url;
  }

  function dispose() {
    disposed = true;
    disposeSceneObject(scene, sharedSet);
    renderer.dispose();
  }

  return { renderPreset, dispose };
}
