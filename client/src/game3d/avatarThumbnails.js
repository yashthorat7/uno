import * as THREE from 'three';
import { DEFAULT_AVATAR_CONFIG, getAvailableColors, sanitizeAvatarConfig } from '@uno/shared';
import { getAvatarSharedSet } from './avatarGeos.js';
import { buildIsolatedEyesPreview, buildStylizedAvatar } from './avatarModel.js';
import { disposeSceneObject } from './scratch.js';

const THUMB_SIZE = 160;
const STATIC_THUMB_CACHE = new Map();

const NEUTRAL_BASE = {
  skin: { s: 1, c: '#F2C8AA' },
  head: { s: 0, c: DEFAULT_AVATAR_CONFIG.head.c },
  eyes: { s: 1, c: '#1A1C24' },
  face: { s: 1, c: '#1E202B' },
  body: { s: 1, c: '#CBD5E1' },
  wrist: { s: 0, c: '#E5A93B' },
  legs: { s: 1, c: '#64748B' }
};

export function getThumbCameraFraming(catId, styleIdx) {
  if (catId === 'skin') {
    return { fov: 28, pos: [0.22, 0.76, 0.94], look: [0, 0.69, 0.02] };
  }

  if (catId === 'head') {
    if (styleIdx === 6 || styleIdx === 8 || styleIdx === 10) {
      return { fov: 28, pos: [0.7, 0.82, 0.78], look: [0, 0.71, -0.04] };
    }
    if (styleIdx === 12) {
      return { fov: 28, pos: [0.3, 0.78, 1.02], look: [0, 0.7, 0.01] };
    }
    if (styleIdx === 13 || styleIdx === 14) {
      return { fov: 28, pos: [0.46, 0.84, 0.94], look: [0, 0.74, 0] };
    }
    return { fov: 28, pos: [0.34, 0.84, 1.04], look: [0, 0.74, 0] };
  }

  if (catId === 'eyes') {
    if (styleIdx === 10) {
      return { fov: 25, pos: [0.18, 0.04, 0.98], look: [0, 0.012, 0.14] };
    }
    return { fov: 24, pos: [0.05, 0.024, 0.92], look: [0, 0.012, 0.2] };
  }

  if (catId === 'face') {
    if (styleIdx === 11) {
      return { fov: 28, pos: [0.24, 0.67, 0.96], look: [0, 0.62, 0.14] };
    }
    if (styleIdx >= 10) {
      return { fov: 27, pos: [0.24, 0.7, 0.92], look: [0, 0.66, 0.1] };
    }
    return { fov: 26, pos: [0.18, 0.68, 0.84], look: [0, 0.64, 0.14] };
  }

  if (catId === 'body') {
    return { fov: 29, pos: [0.28, 0.48, 1.28], look: [0, 0.35, 0.02] };
  }

  if (catId === 'wrist') {
    if (styleIdx === 6 || styleIdx === 7) {
      return { fov: 24, pos: [0, 0.36, 0.86], look: [0, 0.22, 0.18] };
    }
    return { fov: 20, pos: [0.58, 0.34, 0.56], look: [0.23, 0.22, 0.185] };
  }

  return { fov: 30, pos: [0.3, 0.44, 1.24], look: [0, 0.12, 0.12] };
}

function getShowcaseColor(catId, styleIdx) {
  const palette = getAvailableColors(catId, styleIdx);
  if (!palette.length) return '#1E202B';
  if (catId === 'head' && styleIdx >= 9) return palette[2] || palette[0];
  if (catId === 'body' && styleIdx === 10) return palette[0];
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
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance'
  });
  renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setClearColor(0x000000, 0);

  scene.add(new THREE.HemisphereLight(0xfffef9, 0xa0aec9, 1.4));
  const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
  keyLight.position.set(2.2, 3.6, 2.8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xd4e6ff, 0.85);
  rimLight.position.set(-2.5, 2.2, -1.8);
  scene.add(rimLight);

  const sharedSet = getAvatarSharedSet();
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
