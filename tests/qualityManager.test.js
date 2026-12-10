import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computePaniniMetrics } from '../client/src/game3d/core/panini.js';
import { createQualityManager } from '../client/src/game3d/core/qualityManager.js';

function createMockRenderer() {
  let pixelRatio = 1;
  let size = { width: 390, height: 844 };
  return {
    capabilities: { isWebGL2: true },
    shadowMap: { enabled: false, type: null, needsUpdate: false },
    setPixelRatio: vi.fn((pr) => {
      pixelRatio = pr;
    }),
    getPixelRatio: () => pixelRatio,
    setSize: vi.fn((w, h) => {
      size = { width: w, height: h };
    }),
    getSize: (target) => target.set(size.width, size.height),
    render: vi.fn(),
    getDrawingBufferSize: (target) => target.set(size.width * pixelRatio, size.height * pixelRatio)
  };
}

describe('qualityManager landscape HD resolution & Panini supersampling', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('unlocks full native DPR and Panini supersampling in mobile landscape and keeps DPR floor >= 2', () => {
    vi.stubGlobal('window', {
      devicePixelRatio: 3,
      innerWidth: 390,
      innerHeight: 844
    });

    const renderer = createMockRenderer();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 390 / 844, 0.1, 30);
    const container = { clientWidth: 390, clientHeight: 844 };
    const roomCtrl = { setGraphicsMode: vi.fn() };
    const overheadLight = { castShadow: false, shadow: { mapSize: new THREE.Vector2(), radius: 1, map: null } };

    const qm = createQualityManager({
      renderer,
      scene,
      camera,
      container,
      roomCtrl,
      overheadLight,
      initialGraphics: 'med'
    });

    const portraitMetrics = computePaniniMetrics(390 / 844, 844, 75);
    qm.applyGraphics('med', portraitMetrics, []);
    expect(renderer.getPixelRatio()).toBe(2.25);

    container.clientWidth = 844;
    container.clientHeight = 390;
    const landscapeMetrics = computePaniniMetrics(844 / 390, 390, 53);
    expect(landscapeMetrics.active).toBe(true);
    qm.resize(landscapeMetrics, 844, 390);
    expect(renderer.getPixelRatio()).toBe(3);

    // even under repeated slow frame windows, short mobile landscape keeps sharp HD floor (>= 2)
    for (let i = 0; i < 6; i++) {
      for (let f = 0; f < 45; f++) qm.recordFrame(0.05);
    }
    expect(renderer.getPixelRatio()).toBeGreaterThanOrEqual(2);

    qm.dispose();
  });
});
