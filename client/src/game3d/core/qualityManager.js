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
    if (composer && composerHigh === wantHigh && composerPanini === wantPanini) {
      composer.setPixelRatio(adaptiveDpr);
      return;
    }
    disposeComposer();
    const width = cw || container.clientWidth || window.innerWidth || 800;
    const height = ch || container.clientHeight || window.innerHeight || 600;
    const samples = renderer.capabilities.isWebGL2 && (wantHigh || currentGraphics !== 'eco') ? 4 : 0;
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(width * adaptiveDpr)),
      Math.max(1, Math.round(height * adaptiveDpr)),
      { type: THREE.HalfFloatType, samples }
    );
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(adaptiveDpr);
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
    syncComposer(paniniMetrics, cw, ch);
    if (!composer) return;
    composer.setSize(cw, ch);
    bloomPass?.resolution?.set(cw, ch);
    applyPaniniUniforms(paniniMetrics);
  }

  function applyGraphics(graphics, paniniMetrics, avatars) {
    currentGraphics = graphics || 'med';
    dprCap = Math.min(window.devicePixelRatio || 1, DPR_CAP[currentGraphics] || 2.25);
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
    syncComposer(paniniMetrics);
  }

  function recordFrame(rawDt) {
    if (rawDt <= 0 || rawDt >= 0.2) return;
    perfWindowSec += rawDt;
    perfWindowFrames++;
    if (perfWindowSec < 2.0) return;

    const avgMs = (perfWindowSec * 1000) / perfWindowFrames;
    const minDpr = currentGraphics === 'eco' ? 1.0 : 1.25;
    if (avgMs > 22) {
      slowWindows++;
      if (slowWindows >= 2 && adaptiveDpr > minDpr) {
        adaptiveDpr = Math.max(minDpr, Number((adaptiveDpr - 0.25).toFixed(2)));
        renderer.setPixelRatio(adaptiveDpr);
        composer?.setPixelRatio(adaptiveDpr);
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
