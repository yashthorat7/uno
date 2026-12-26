import * as THREE from 'three';
import { buildSharedGeoSet, disposeSceneObject } from '../core/scratch.js';
import { createWebGLViewport, startVisibilityRaf } from '../core/viewport.js';
import { createFriendAvatar, createPaperCap } from './avatarBuilder.js';
import { getAvatarSharedSet } from './avatarGeos.js';

export function resolveWinnerFaceMode(rank, totalCount) {
  if (totalCount >= 2 && rank === totalCount) return 'last';
  if (rank === 1) return 'first';
  if (rank === 2) return 'second';
  if (rank === 3) return 'third';
  return 'neutral';
}

export function isSingleWinnerFullBody(totalCount) {
  return totalCount === 1;
}

export function applyWinnerSlotCamera(camera, aspect, fullBody) {
  const safeAspect = aspect > 0 ? aspect : 1;
  camera.aspect = safeAspect;
  if (fullBody) {
    const halfTanV = Math.tan(THREE.MathUtils.degToRad(17));
    // fit seated legs, raised dancing arms, and gold crown bounce
    const dist = Math.max(0.68 / halfTanV, 0.56 / (halfTanV * safeAspect)) * 1.12;
    camera.position.set(0, 0.62, dist);
    camera.lookAt(0, 0.56, 0);
  } else {
    camera.position.set(0, 0.88, 1.9);
    camera.lookAt(0, 0.87, 0);
  }
  camera.updateProjectionMatrix();
}

export function createWinnerHeadsRenderer(canvasHost, entriesSpec) {
  if (!canvasHost || !Array.isArray(entriesSpec) || entriesSpec.length === 0) {
    return { dispose() {} };
  }

  let renderer = null;
  try {
    renderer = createWebGLViewport({ alpha: true, pixelRatioCap: 2.25, exposure: 1.08 });
  } catch {
    return { dispose() {} };
  }

  const dom = renderer.domElement;
  dom.style.width = '100%';
  dom.style.height = '100%';
  dom.style.display = 'block';
  canvasHost.appendChild(dom);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 10);
  camera.position.set(0, 0.88, 1.9);
  camera.lookAt(0, 0.87, 0);

  const sharedSet = buildSharedGeoSet(getAvatarSharedSet());
  const totalCount = entriesSpec.length;

  const slots = entriesSpec.map((spec, idx) => {
    const subScene = new THREE.Scene();
    subScene.add(new THREE.HemisphereLight(0xfffef9, 0xa8b4cc, 1.48));
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
    keyLight.position.set(2.2, 3.6, 2.8);
    subScene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xd4e6ff, 0.85);
    rimLight.position.set(-2.5, 2.2, -1.8);
    subScene.add(rimLight);

    const av = createFriendAvatar(
      {
        id: spec.id,
        name: spec.name,
        seatIndex: idx,
        avatarConfig: spec.avatarConfig || {},
        x: 0,
        z: 0,
        rotY: 0
      },
      { withGameAttachments: false }
    );
    const effectiveTotal = spec.totalCount ?? totalCount;
    const fullBody = isSingleWinnerFullBody(effectiveTotal);
    if (!fullBody) {
      av.setFaceOnly?.(true);
    }

    const rank = spec.rank || idx + 1;
    const isLeft = Boolean(spec.left);
    if (!isLeft && rank >= 1 && rank <= 3) {
      const cap = createPaperCap(rank);
      if (cap) {
        av.capMount.add(cap);
        av.capMount.visible = true;
        av.capMount.scale.setScalar(1);
        av.hasCap = true;
      }
    }

    if (isLeft) {
      av.root.traverse((n) => {
        if (!n.isMesh || !n.material) return;
        const mat = n.material.clone();
        if (mat.color) {
          const lum = mat.color.r * 0.299 + mat.color.g * 0.587 + mat.color.b * 0.114;
          const g = lum * 0.65 + 0.22;
          mat.color.setRGB(g, g, g);
        }
        if (mat.emissive) mat.emissive.setRGB(0, 0, 0);
        n.material = mat;
      });
    }

    subScene.add(av.root);
    return {
      el: spec.el,
      subScene,
      av,
      fullBody,
      mode: isLeft ? 'neutral' : resolveWinnerFaceMode(rank, effectiveTotal),
      phase: idx * 1.15
    };
  });

  function syncCanvasSize() {
    const w = Math.max(1, Math.round(canvasHost.clientWidth || 1));
    const h = Math.max(1, Math.round(canvasHost.clientHeight || 1));
    renderer.setSize(w, h, false);
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null;
  ro?.observe(canvasHost);
  syncCanvasSize();

  const stopLoop = startVisibilityRaf((_dt, sec) => {
    const hostRect = canvasHost.getBoundingClientRect();
    if (hostRect.width <= 0 || hostRect.height <= 0) return;

    renderer.setScissorTest(false);
    renderer.clear(true, true, false);
    renderer.setScissorTest(true);

    for (let i = 0; i < slots.length; i++) {
      const item = slots[i];
      const box = item.el?.getBoundingClientRect?.();
      if (!box || box.width <= 0 || box.height <= 0) continue;

      const x = box.left - hostRect.left;
      const y = hostRect.bottom - box.bottom;
      const w = box.width;
      const h = box.height;

      const sx = Math.max(0, x);
      const sy = Math.max(0, y);
      const sw = Math.min(hostRect.width, x + w) - sx;
      const sh = Math.min(hostRect.height, y + h) - sy;
      if (sw <= 0 || sh <= 0) continue;

      applyWinnerSlotCamera(camera, w / h, item.fullBody);
      renderer.setViewport(x, y, w, h);
      renderer.setScissor(sx, sy, sw, sh);
      item.av.updateCelebration?.(item.mode, sec, item.phase);
      renderer.render(item.subScene, camera);
    }

    renderer.setScissorTest(false);
  });

  return {
    dispose() {
      stopLoop();
      ro?.disconnect();
      for (const item of slots) {
        disposeSceneObject(item.subScene, sharedSet);
      }
      renderer.dispose();
      dom.remove();
    }
  };
}
