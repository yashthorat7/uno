import * as THREE from 'three';

function toFlat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  if (g !== geo) geo.dispose();
  return g;
}

function makeLathe(pairs, segs = 10) {
  return toFlat(new THREE.LatheGeometry(pairs.map(([r, y]) => new THREE.Vector2(r, y)), segs));
}

function makeTube(pts, rStart, rEnd, steps = 4, radial = 7) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const rings = [];
  const basePts = [];
  const baseRad = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    basePts.push(curve.getPoint(t));
    baseRad.push(THREE.MathUtils.lerp(rStart, rEnd, t));
  }

  const t0 = curve.getTangent(0).normalize();
  const tn = curve.getTangent(1).normalize();
  rings.push({ p: basePts[0].clone().addScaledVector(t0, -rStart * 0.88), r: 0.002, t: t0 });
  rings.push({ p: basePts[0].clone().addScaledVector(t0, -rStart * 0.56), r: rStart * 0.74, t: t0 });
  for (let i = 0; i <= steps; i++) {
    rings.push({ p: basePts[i], r: baseRad[i], t: curve.getTangent(i / steps).normalize() });
  }
  rings.push({ p: basePts[steps].clone().addScaledVector(tn, rEnd * 0.56), r: rEnd * 0.74, t: tn });
  rings.push({ p: basePts[steps].clone().addScaledVector(tn, rEnd * 0.88), r: 0.002, t: tn });

  const frames = [];
  const up = Math.abs(rings[0].t.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  let N = new THREE.Vector3().crossVectors(up, rings[0].t).normalize();
  for (let i = 0; i < rings.length; i++) {
    const T = rings[i].t;
    if (i > 0) N = N.clone().addScaledVector(T, -N.dot(T)).normalize();
    frames.push({ N: N.clone(), B: new THREE.Vector3().crossVectors(T, N).normalize() });
  }

  const pos = [];
  const idx = [];
  const stride = radial + 1;
  for (let i = 0; i < rings.length; i++) {
    const { p, r } = rings[i];
    const { N: nVec, B: bVec } = frames[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r;
      pos.push(
        p.x + nVec.x * ca + bVec.x * sa,
        p.y + nVec.y * ca + bVec.y * sa,
        p.z + nVec.z * ca + bVec.z * sa
      );
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const v00 = i * stride + j;
      const v01 = v00 + 1;
      const v10 = (i + 1) * stride + j;
      const v11 = v10 + 1;
      idx.push(v00, v01, v11, v00, v11, v10);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return toFlat(geo);
}

let cachedGeos = null;

export function getAvatarGeos() {
  if (cachedGeos) return cachedGeos;

  cachedGeos = {
    ico: toFlat(new THREE.IcosahedronGeometry(1, 1)),
    icoLo: toFlat(new THREE.IcosahedronGeometry(1, 0)),
    box: toFlat(new THREE.BoxGeometry(1, 1, 1)),
    cyl: toFlat(new THREE.CylinderGeometry(1, 1, 1, 8)),
    cone4: toFlat(new THREE.ConeGeometry(1, 1, 4)),
    head: makeLathe(
      [
        [0.002, -0.195],
        [0.105, -0.175],
        [0.185, -0.105],
        [0.208, -0.015],
        [0.202, 0.082],
        [0.168, 0.162],
        [0.095, 0.208],
        [0.002, 0.22]
      ],
      10
    ),
    hairCap: makeLathe(
      [
        [0.214, 0.036],
        [0.232, 0.088],
        [0.216, 0.168],
        [0.148, 0.226],
        [0.058, 0.25],
        [0.002, 0.254]
      ],
      10
    ),
    capDome: toFlat(new THREE.SphereGeometry(0.224, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    capBrim: toFlat(new THREE.CylinderGeometry(0.185, 0.196, 0.02, 10, 1, false, -0.72, 1.44)),
    beanieBand: toFlat(new THREE.TorusGeometry(0.214, 0.032, 5, 12)),
    torso: makeLathe(
      [
        [0.002, 0.0],
        [0.202, 0.016],
        [0.224, 0.11],
        [0.21, 0.275],
        [0.184, 0.402],
        [0.118, 0.452],
        [0.068, 0.468],
        [0.002, 0.468]
      ],
      10
    ),
    neck: toFlat(new THREE.CylinderGeometry(0.056, 0.068, 0.135, 8)),
    collar: toFlat(new THREE.TorusGeometry(0.088, 0.019, 5, 10)),
    hoodCollar: toFlat(new THREE.TorusGeometry(0.104, 0.032, 5, 10)),
    cuff: toFlat(new THREE.TorusGeometry(0.049, 0.011, 5, 8)),
    shoe: makeLathe(
      [
        [0.002, -0.076],
        [0.044, -0.068],
        [0.056, -0.016],
        [0.054, 0.042],
        [0.038, 0.074],
        [0.002, 0.084]
      ],
      8
    ),
    thighR: makeTube(
      [
        [-0.105, 0.098, -0.012],
        [-0.228, 0.104, 0.086],
        [-0.298, 0.106, 0.175]
      ],
      0.092,
      0.078,
      4,
      7
    ),
    shinR: makeTube(
      [
        [-0.298, 0.106, 0.175],
        [-0.132, 0.102, 0.282],
        [0.062, 0.082, 0.315]
      ],
      0.076,
      0.055,
      5,
      7
    ),
    thighL: makeTube(
      [
        [0.105, 0.092, -0.012],
        [0.228, 0.092, 0.072],
        [0.298, 0.088, 0.148]
      ],
      0.092,
      0.078,
      4,
      7
    ),
    shinL: makeTube(
      [
        [0.298, 0.088, 0.148],
        [0.142, 0.076, 0.205],
        [-0.036, 0.068, 0.202]
      ],
      0.076,
      0.055,
      5,
      7
    ),
    armL: makeTube(
      [
        [0.194, 0.376, 0.0],
        [0.268, 0.242, 0.064],
        [0.236, 0.116, 0.172]
      ],
      0.066,
      0.047,
      5,
      7
    ),
    armR: makeTube(
      [
        [-0.194, 0.376, 0.0],
        [-0.268, 0.242, 0.064],
        [-0.236, 0.116, 0.172]
      ],
      0.066,
      0.047,
      5,
      7
    ),
    sleeveL: makeTube(
      [
        [0.194, 0.376, 0.0],
        [0.245, 0.29, 0.04]
      ],
      0.069,
      0.06,
      3,
      7
    ),
    sleeveR: makeTube(
      [
        [-0.194, 0.376, 0.0],
        [-0.245, 0.29, 0.04]
      ],
      0.069,
      0.06,
      3,
      7
    ),
    forearmL: makeTube(
      [
        [0.242, 0.295, 0.038],
        [0.268, 0.242, 0.064],
        [0.236, 0.116, 0.172]
      ],
      0.054,
      0.043,
      4,
      7
    ),
    forearmR: makeTube(
      [
        [-0.242, 0.295, 0.038],
        [-0.268, 0.242, 0.064],
        [-0.236, 0.116, 0.172]
      ],
      0.054,
      0.043,
      4,
      7
    ),
    smile: toFlat(new THREE.TorusGeometry(0.03, 0.0068, 5, 8, Math.PI * 0.84)),
    glassRim: toFlat(new THREE.TorusGeometry(0.042, 0.0065, 5, 10)),
    glassLens: new THREE.CircleGeometry(0.039, 10),
    strap: toFlat(new THREE.TorusGeometry(0.048, 0.012, 5, 8)),
    shadowPlane: new THREE.PlaneGeometry(1.06, 0.94)
  };

  return cachedGeos;
}

export function getAvatarSharedSet() {
  return new Set(Object.values(getAvatarGeos()));
}

export function createSoftShadowTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
  g.addColorStop(0, 'rgba(20, 24, 42, 0.26)');
  g.addColorStop(0.56, 'rgba(20, 24, 42, 0.09)');
  g.addColorStop(1, 'rgba(20, 24, 42, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
