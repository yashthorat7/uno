import * as THREE from 'three';

export function createWebGLViewport({
  alpha = false,
  preserveDrawingBuffer = false,
  pixelRatioCap = 2.25,
  exposure = 1.06
} = {}) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha,
    preserveDrawingBuffer,
    powerPreference: 'high-performance'
  });
  if (pixelRatioCap !== null) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  if (alpha) renderer.setClearColor(0x000000, 0);
  return renderer;
}

export function startVisibilityRaf(onFrame) {
  let rafId = 0;
  let lastT = performance.now();
  let disposed = false;

  function loop(now = performance.now()) {
    if (disposed || document.hidden) return;
    rafId = requestAnimationFrame(loop);
    const rawDt = (now - lastT) / 1000 || 0.016;
    const dt = Math.min(0.05, rawDt);
    lastT = now;
    onFrame(dt, now * 0.001, rawDt, now);
  }

  function onVisibility() {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!rafId && !disposed) {
      lastT = performance.now();
      rafId = requestAnimationFrame(loop);
    }
  }

  document.addEventListener('visibilitychange', onVisibility);
  rafId = requestAnimationFrame(loop);

  return function disposeLoop() {
    disposed = true;
    cancelAnimationFrame(rafId);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export function stepBlink(state, dt, eyeGrps, speed = 7.5) {
  state.nextBlink -= dt;
  if (state.nextBlink <= 0) {
    state.blinkProg = 1;
    state.nextBlink = 2.6 + Math.random() * 3.0;
  }
  if (state.blinkProg > 0) {
    state.blinkProg = Math.max(0, state.blinkProg - dt * speed);
    const sy = 1 - Math.sin(state.blinkProg * Math.PI) * 0.9;
    for (let i = 0; i < eyeGrps.length; i++) eyeGrps[i].scale.y = sy;
  }
}
