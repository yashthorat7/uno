import * as THREE from 'three';

export const PANINI_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uAspect: { value: 1 },
    uCenterTanV: { value: 0.4986 },
    uInvWorldTanV: { value: 1 },
    uStrength: { value: 0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uAspect;
    uniform float uCenterTanV;
    uniform float uInvWorldTanV;
    uniform float uStrength;
    varying vec2 vUv;

    void main() {
      vec2 s = vUv * 2.0 - 1.0;
      float px = s.x * uAspect * uCenterTanV;
      float py = s.y * uCenterTanV;
      float t = px * 0.5;
      float denom = max(0.25, 1.0 - t * t);
      vec2 wPanini = vec2((2.0 * t) / denom, py / denom);
      vec2 w = mix(vec2(px, py), wPanini, uStrength);
      vec2 worldNdc = vec2((w.x * uInvWorldTanV) / uAspect, w.y * uInvWorldTanV);
      gl_FragColor = texture2D(tDiffuse, clamp(worldNdc * 0.5 + 0.5, 0.0, 1.0));
    }
  `
};

export function computePaniniMetrics(aspect, viewportHeight, baseFovDeg) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const vh = Number.isFinite(viewportHeight) ? viewportHeight : 800;
  const strength =
    vh > 0 && vh < 520 && safeAspect > 1.25
      ? THREE.MathUtils.clamp((520 - vh) / 100, 0, 1) *
        THREE.MathUtils.clamp((safeAspect - 1.25) / 0.35, 0, 1)
      : 0;
  const centerTanV = Math.tan(THREE.MathUtils.degToRad(baseFovDeg * 0.5));
  if (strength <= 0.001) {
    return {
      active: false,
      strength: 0,
      aspect: safeAspect,
      centerTanV,
      worldTanV: centerTanV,
      worldFovDeg: baseFovDeg
    };
  }
  const tMax = Math.min(0.82, safeAspect * centerTanV * 0.5);
  const paniniTanV = centerTanV / (1 - tMax * tMax);
  const worldTanV = THREE.MathUtils.lerp(centerTanV, paniniTanV, strength);
  return {
    active: true,
    strength,
    aspect: safeAspect,
    centerTanV,
    worldTanV,
    worldFovDeg: THREE.MathUtils.radToDeg(2 * Math.atan(worldTanV))
  };
}

export function mapScreenNdcToWorldNdc(sx, sy, metrics, out) {
  if (!metrics?.active) {
    out.set(sx, sy);
    return out;
  }
  const px = sx * metrics.aspect * metrics.centerTanV;
  const py = sy * metrics.centerTanV;
  const t = px * 0.5;
  const denom = Math.max(0.25, 1 - t * t);
  const wx = THREE.MathUtils.lerp(px, (2 * t) / denom, metrics.strength);
  const wy = THREE.MathUtils.lerp(py, py / denom, metrics.strength);
  const invWorldTanV = 1 / metrics.worldTanV;
  out.set((wx * invWorldTanV) / metrics.aspect, wy * invWorldTanV);
  return out;
}
