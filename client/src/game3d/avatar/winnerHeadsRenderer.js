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

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 10);
  camera.position.set(0, 0.87, 1.82);
  camera.lookAt(0, 0.86, 0);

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
    av.setFaceOnly?.(true);

    const rank = spec.rank || idx + 1;
    if (rank >= 1 && rank <= 3) {
      const cap = createPaperCap(rank);
      if (cap) {
        av.capMount.add(cap);
        av.capMount.visible = true;
        av.capMount.scale.setScalar(1);
        av.hasCap = true;
      }
    }

    subScene.add(av.root);
    return {
      el: spec.el,
      subScene,
      av,
      mode: resolveWinnerFaceMode(rank, spec.totalCount ?? totalCount),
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

      if (x + w <= 0 || y + h <= 0 || x >= hostRect.width || y >= hostRect.height) continue;

      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setViewport(x, y, w, h);
      renderer.setScissor(x, y, w, h);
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
