import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { PANINI_SHADER } from './panini.js';

const DPR_CAP = { eco: 1.25, med: 2.25, high: 3.0 };

export function setAvatarShadows(av, enabled) {
  av?.root?.traverse((n) => {
    if (n.isMesh && n !== av.hitMesh && n.material?.visible !== false) {
      n.castShadow = enabled;
    }
  });
}

export function createQualityManager({
  renderer,
  scene,
  camera,
  container,
  roomCtrl,
  overheadLight,
  initialGraphics = 'med'
}) {
  let currentGraphics = initialGraphics || 'med';
  let dprCap = 1.5;
  let adaptiveDpr = 1.5;
  let lastLandscape = null;
  let lastShortLandscape = false;
  let lastPaniniMetrics = null;
  let perfWindowSec = 0;
  let perfWindowFrames = 0;
  let slowWindows = 0;
  let composer = null;
  let renderPass = null;
  let bloomPass = null;
  let paniniPass = null;
  let outputPass = null;
  let composerHigh = false;
  let composerPanini = false;

  function resolveViewportMetrics(cw, ch) {
    const width = cw || container.clientWidth || window.innerWidth || 800;
    const height = ch || container.clientHeight || window.innerHeight || 600;
    const isLandscape = width > height;
    const isShortLandscape = isLandscape && height < 520;
    return { width, height, isLandscape, isShortLandscape };
  }

  function resolveTargetDpr(graphics, isShortLandscape) {
    const deviceDpr = window.devicePixelRatio || 1;
    if (isShortLandscape) {
      // keep short mobile landscape sharp despite fewer vertical css pixels
      const cap = graphics === 'eco' ? 1.75 : 3.0;
      return Math.min(deviceDpr, cap);
    }
    return Math.min(deviceDpr, DPR_CAP[graphics] || 2.25);
  }

  function resolveComposerDpr(paniniMetrics) {
    if (!paniniMetrics?.active) return adaptiveDpr;
    const boost = 1 + (paniniMetrics.strength || 0) * 0.22;
    return Math.min(3.5, Number((adaptiveDpr * boost).toFixed(2)));
  }

  function disposeComposer() {
    if (!composer) return;
    bloomPass?.dispose?.();
    paniniPass?.dispose?.();
    outputPass?.dispose?.();
    renderPass?.dispose?.();
    composer.dispose();
    composer = null;
    renderPass = null;
    bloomPass = null;
    paniniPass = null;
    outputPass = null;
    composerHigh = false;
    composerPanini = false;
  }

  function applyPaniniUniforms(paniniMetrics) {
    if (!paniniPass || !paniniMetrics) return;
    paniniPass.uniforms.uAspect.value = paniniMetrics.aspect;
    paniniPass.uniforms.uCenterTanV.value = paniniMetrics.centerTanV;
    paniniPass.uniforms.uInvWorldTanV.value = 1 / paniniMetrics.worldTanV;
    paniniPass.uniforms.uStrength.value = paniniMetrics.strength;
  }

  function syncComposer(paniniMetrics, cw, ch) {
    const wantHigh = currentGraphics === 'high';
    const wantPanini = Boolean(paniniMetrics?.active);
    if (!wantHigh && !wantPanini) {
      disposeComposer();
      return;
    }
    const { width, height } = resolveViewportMetrics(cw, ch);
    const composerDpr = resolveComposerDpr(paniniMetrics);
    if (composer && composerHigh === wantHigh && composerPanini === wantPanini) {
      composer.setPixelRatio(composerDpr);
      return;
    }
    disposeComposer();
    const samples = renderer.capabilities.isWebGL2 && (wantHigh || currentGraphics !== 'eco') ? 4 : 0;
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples
    });
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(composerDpr);
    composer.setSize(width, height);
    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    if (wantHigh) {
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.44, 0.62, 1.85);
      composer.addPass(bloomPass);
    }
    if (wantPanini) {
      paniniPass = new ShaderPass(PANINI_SHADER);
      applyPaniniUniforms(paniniMetrics);
      composer.addPass(paniniPass);
    }
    outputPass = new OutputPass();
    composer.addPass(outputPass);
    composerHigh = wantHigh;
    composerPanini = wantPanini;
  }

  function resize(paniniMetrics, cw, ch) {
    lastPaniniMetrics = paniniMetrics || null;
    const { width, height, isLandscape, isShortLandscape } = resolveViewportMetrics(cw, ch);
    const nextCap = resolveTargetDpr(currentGraphics, isShortLandscape);
    const orientationChanged = lastLandscape !== null && lastLandscape !== isLandscape;
    lastLandscape = isLandscape;
    lastShortLandscape = isShortLandscape;
    dprCap = nextCap;
    if (orientationChanged || adaptiveDpr > dprCap || isShortLandscape) {
      adaptiveDpr = dprCap;
      perfWindowSec = 0;
      perfWindowFrames = 0;
      slowWindows = 0;
    }
    renderer.setPixelRatio(adaptiveDpr);
    renderer.setSize(width, height);

    syncComposer(paniniMetrics, width, height);
    if (!composer) return;
    composer.setPixelRatio(resolveComposerDpr(paniniMetrics));
    composer.setSize(width, height);
    bloomPass?.resolution?.set(width, height);
    applyPaniniUniforms(paniniMetrics);
  }

  function applyGraphics(graphics, paniniMetrics, avatars) {
    lastPaniniMetrics = paniniMetrics || null;
    currentGraphics = graphics || 'med';
    const { width, height, isLandscape, isShortLandscape } = resolveViewportMetrics();
    lastLandscape = isLandscape;
    lastShortLandscape = isShortLandscape;
    dprCap = resolveTargetDpr(currentGraphics, isShortLandscape);
    adaptiveDpr = dprCap;
    perfWindowSec = 0;
    perfWindowFrames = 0;
    slowWindows = 0;
    renderer.setPixelRatio(adaptiveDpr);

    const high = currentGraphics === 'high';
    roomCtrl.setGraphicsMode(currentGraphics);

    renderer.shadowMap.enabled = high;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    overheadLight.castShadow = high;
    overheadLight.shadow.mapSize.set(high ? 1024 : 512, high ? 1024 : 512);
    overheadLight.shadow.radius = 2.5;
    for (const av of avatars) setAvatarShadows(av, high);
    if (high) {
      renderer.shadowMap.needsUpdate = true;
    } else if (overheadLight.shadow.map) {
      overheadLight.shadow.map.dispose();
      overheadLight.shadow.map = null;
    }
    syncComposer(paniniMetrics, width, height);
  }

  function recordFrame(rawDt) {
    if (rawDt <= 0 || rawDt >= 0.2) return;
    perfWindowSec += rawDt;
    perfWindowFrames++;
    if (perfWindowSec < 2.0) return;

    const avgMs = (perfWindowSec * 1000) / perfWindowFrames;
    const minDpr = lastShortLandscape
      ? Math.min(dprCap, currentGraphics === 'eco' ? 1.5 : 2.0)
      : currentGraphics === 'eco'
        ? 1.0
        : 1.25;
    if (avgMs > 22) {
      slowWindows++;
      if (slowWindows >= 2 && adaptiveDpr > minDpr) {
        adaptiveDpr = Math.max(minDpr, Number((adaptiveDpr - 0.25).toFixed(2)));
        renderer.setPixelRatio(adaptiveDpr);
        composer?.setPixelRatio(resolveComposerDpr(lastPaniniMetrics));
        slowWindows = 0;
      }
    } else {
      slowWindows = 0;
    }
    perfWindowSec = 0;
    perfWindowFrames = 0;
  }

  function render() {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  return {
    getGraphics: () => currentGraphics,
    resize,
    applyGraphics,
    recordFrame,
    render,
    dispose: disposeComposer
  };
}
