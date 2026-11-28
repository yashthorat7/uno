import * as THREE from 'three';

function makeLathe(pairs, segs = 16, phiStart = 0, phiLength = Math.PI * 2) {
  const geo = new THREE.LatheGeometry(
    pairs.map(([r, y]) => new THREE.Vector2(r, y)),
    segs,
    phiStart,
    phiLength
  );
  geo.computeVertexNormals();
  return geo;
}

function makeTube(pts, rStart, rEnd, steps = 6, radial = 10, capStart = true, capEnd = true) {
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
  if (capStart) {
    rings.push({ p: basePts[0].clone().addScaledVector(t0, -rStart * 0.85), r: 0.002, t: t0 });
    rings.push({
      p: basePts[0].clone().addScaledVector(t0, -rStart * 0.52),
      r: rStart * 0.74,
      t: t0
    });
  }
  for (let i = 0; i <= steps; i++) {
    rings.push({ p: basePts[i], r: baseRad[i], t: curve.getTangent(i / steps).normalize() });
  }
  if (capEnd) {
    rings.push({
      p: basePts[steps].clone().addScaledVector(tn, rEnd * 0.52),
      r: rEnd * 0.74,
      t: tn
    });
    rings.push({ p: basePts[steps].clone().addScaledVector(tn, rEnd * 0.85), r: 0.002, t: tn });
  }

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
  geo.computeVertexNormals();
  return geo;
}

function makeMonkeyCapGeo() {
  const profile = [
    [0.128, -0.235],
    [0.142, -0.185],
    [0.198, -0.125],
    [0.226, -0.045],
    [0.232, 0.025],
    [0.224, 0.095],
    [0.196, 0.16],
    [0.146, 0.212],
    [0.078, 0.238],
    [0.002, 0.246]
  ];
  const segs = 28;
  const rows = profile.length;
  const pos = [];
  const stride = segs + 1;

  for (let r = 0; r < rows; r++) {
    const [rad, y] = profile[r];
    for (let s = 0; s <= segs; s++) {
      const phi = (s / segs) * Math.PI * 2;
      pos.push(Math.sin(phi) * rad, y, Math.cos(phi) * rad * 0.98);
    }
  }

  const idx = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3] + pos[d * 3]) * 0.25;
      const cy = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1] + pos[d * 3 + 1]) * 0.25;
      const cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2] + pos[d * 3 + 2]) * 0.25;
      const inFaceCutout = cz > 0.04 && (cx / 0.114) ** 2 + ((cy - 0.002) / 0.094) ** 2 < 1;
      if (!inFaceCutout) idx.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeBanyanGeo() {
  const profile = [
    [0.214, 0.012],
    [0.232, 0.105],
    [0.222, 0.215],
    [0.214, 0.305],
    [0.194, 0.395],
    [0.148, 0.436]
  ];
  const segs = 24;
  const rows = profile.length;
  const pos = [];
  const stride = segs + 1;

  for (let r = 0; r < rows; r++) {
    const [rad, y] = profile[r];
    for (let s = 0; s <= segs; s++) {
      const phi = (s / segs) * Math.PI * 2;
      pos.push(Math.sin(phi) * rad * 1.04, y, Math.cos(phi) * rad * 0.86);
    }
  }

  const idx = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3] + pos[d * 3]) * 0.25;
      const cy = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1] + pos[d * 3 + 1]) * 0.25;
      const cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2] + pos[d * 3 + 2]) * 0.25;
      const scoop = cz > 0.03 && cy > 0.33 && Math.abs(cx) < 0.09;
      const tear1 = cz > 0.04 && ((cx + 0.075) / 0.052) ** 2 + ((cy - 0.13) / 0.055) ** 2 < 1;
      const tear2 = cz > 0.04 && ((cx - 0.095) / 0.045) ** 2 + ((cy - 0.26) / 0.042) ** 2 < 1;
      if (!scoop && !tear1 && !tear2) idx.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

let cachedGeos = null;

export function getAvatarGeos() {
  if (cachedGeos) return cachedGeos;

  cachedGeos = {
    sphere: new THREE.SphereGeometry(1, 14, 10),
    sphereLo: new THREE.SphereGeometry(1, 10, 8),
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    cone: new THREE.ConeGeometry(1, 1, 12),

    head: makeLathe(
      [
        [0.002, -0.195],
        [0.108, -0.175],
        [0.186, -0.105],
        [0.208, -0.015],
        [0.202, 0.082],
        [0.168, 0.162],
        [0.095, 0.208],
        [0.002, 0.22]
      ],
      16
    ),
    nose: new THREE.SphereGeometry(1, 12, 10),
    hairCap: makeLathe(
      [
        [0.214, 0.056],
        [0.232, 0.102],
        [0.216, 0.172],
        [0.148, 0.226],
        [0.058, 0.25],
        [0.002, 0.254]
      ],
      16
    ),
    longHairShell: makeLathe(
      [
        [0.22, -0.16],
        [0.242, -0.08],
        [0.236, 0.04],
        [0.222, 0.14],
        [0.185, 0.19],
        [0.212, 0.08],
        [0.215, -0.08],
        [0.2, -0.16]
      ],
      14,
      Math.PI * 0.44,
      Math.PI * 1.12
    ),
    ponyTail: makeTube(
      [
        [0, 0.082, -0.202],
        [0, 0.062, -0.268],
        [0, -0.032, -0.305],
        [0, -0.145, -0.285]
      ],
      0.044,
      0.018,
      7,
      10
    ),

    capDome: new THREE.SphereGeometry(0.226, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    capBrim: new THREE.CylinderGeometry(0.192, 0.204, 0.018, 14, 1, false, -0.74, 1.48),
    beanieBand: new THREE.TorusGeometry(0.212, 0.028, 8, 16),
    bucketCrown: new THREE.CylinderGeometry(0.195, 0.224, 0.115, 16),
    bucketBrim: new THREE.CylinderGeometry(0.218, 0.295, 0.02, 16),
    monkeyCap: makeMonkeyCapGeo(),
    monkeyRing: new THREE.TorusGeometry(0.118, 0.02, 8, 22),
    monkeyNeck: new THREE.TorusGeometry(0.138, 0.024, 8, 16),
    headband: new THREE.TorusGeometry(0.246, 0.018, 8, 20, Math.PI),
    earcup: new THREE.CylinderGeometry(0.068, 0.068, 0.042, 14),
    earpad: new THREE.TorusGeometry(0.066, 0.018, 8, 14),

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
      16
    ),
    banyanCloth: makeBanyanGeo(),
    torsoBand: makeLathe(
      [
        [0.216, 0.205],
        [0.224, 0.24],
        [0.218, 0.295],
        [0.205, 0.34]
      ],
      16
    ),
    vestShell: makeLathe(
      [
        [0.212, 0.02],
        [0.236, 0.11],
        [0.224, 0.275],
        [0.196, 0.405],
        [0.128, 0.452]
      ],
      16,
      Math.PI * 0.14,
      Math.PI * 1.72
    ),
    skirtFlare: makeLathe(
      [
        [0.205, 0.19],
        [0.238, 0.135],
        [0.285, 0.055],
        [0.305, 0.005]
      ],
      16
    ),
    towelWrap: makeLathe(
      [
        [0.246, 0.185],
        [0.258, 0.11],
        [0.264, 0.02]
      ],
      16
    ),
    towelRoll: new THREE.TorusGeometry(0.246, 0.022, 8, 18),
    boxerL: makeTube(
      [
        [0.105, 0.092, -0.012],
        [0.218, 0.092, 0.064]
      ],
      0.098,
      0.088,
      3,
      10
    ),
    boxerR: makeTube(
      [
        [-0.105, 0.098, -0.012],
        [-0.218, 0.104, 0.078]
      ],
      0.098,
      0.088,
      3,
      10
    ),
    neck: new THREE.CylinderGeometry(0.056, 0.068, 0.135, 12),
    collar: new THREE.TorusGeometry(0.088, 0.019, 8, 14),
    hoodCollar: new THREE.TorusGeometry(0.106, 0.034, 8, 14),
    scarfRing: new THREE.TorusGeometry(0.104, 0.036, 8, 16),
    cuff: new THREE.TorusGeometry(0.049, 0.011, 7, 12),

    foot: makeLathe(
      [
        [0.002, -0.068],
        [0.038, -0.06],
        [0.048, -0.014],
        [0.045, 0.036],
        [0.032, 0.064],
        [0.002, 0.072]
      ],
      12
    ),
    sockShinR: makeTube(
      [
        [-0.105, 0.098, 0.29],
        [0.062, 0.082, 0.315]
      ],
      0.068,
      0.059,
      4,
      10
    ),
    sockShinL: makeTube(
      [
        [0.115, 0.075, 0.204],
        [-0.036, 0.068, 0.202]
      ],
      0.068,
      0.059,
      4,
      10
    ),

    thighR: makeTube(
      [
        [-0.105, 0.098, -0.012],
        [-0.228, 0.104, 0.086],
        [-0.298, 0.106, 0.175]
      ],
      0.092,
      0.078,
      5,
      10
    ),
    shinR: makeTube(
      [
        [-0.298, 0.106, 0.175],
        [-0.132, 0.102, 0.282],
        [0.062, 0.082, 0.315]
      ],
      0.076,
      0.055,
      6,
      10
    ),
    thighL: makeTube(
      [
        [0.105, 0.092, -0.012],
        [0.228, 0.092, 0.072],
        [0.298, 0.088, 0.148]
      ],
      0.092,
      0.078,
      5,
      10
    ),
    shinL: makeTube(
      [
        [0.298, 0.088, 0.148],
        [0.142, 0.076, 0.205],
        [-0.036, 0.068, 0.202]
      ],
      0.076,
      0.055,
      6,
      10
    ),

    armL: makeTube(
      [
        [0.194, 0.376, 0.0],
        [0.268, 0.242, 0.064],
        [0.236, 0.116, 0.172]
      ],
      0.066,
      0.047,
      6,
      10
    ),
    armR: makeTube(
      [
        [-0.194, 0.376, 0.0],
        [-0.268, 0.242, 0.064],
        [-0.236, 0.116, 0.172]
      ],
      0.066,
      0.047,
      6,
      10
    ),
    longSleeveL: makeTube(
      [
        [0.194, 0.376, 0.0],
        [0.268, 0.242, 0.064],
        [0.251, 0.166, 0.128]
      ],
      0.068,
      0.056,
      5,
      10
    ),
    longSleeveR: makeTube(
      [
        [-0.194, 0.376, 0.0],
        [-0.268, 0.242, 0.064],
        [-0.251, 0.166, 0.128]
      ],
      0.068,
      0.056,
      5,
      10
    ),
    wristSkinL: makeTube(
      [
        [0.254, 0.182, 0.115],
        [0.234, 0.108, 0.18]
      ],
      0.049,
      0.043,
      3,
      10
    ),
    wristSkinR: makeTube(
      [
        [-0.254, 0.182, 0.115],
        [-0.234, 0.108, 0.18]
      ],
      0.049,
      0.043,
      3,
      10
    ),
    sleeveL: makeTube(
      [
        [0.194, 0.376, 0.0],
        [0.245, 0.29, 0.04]
      ],
      0.069,
      0.06,
      4,
      10
    ),
    sleeveR: makeTube(
      [
        [-0.194, 0.376, 0.0],
        [-0.245, 0.29, 0.04]
      ],
      0.069,
      0.06,
      4,
      10
    ),
    forearmL: makeTube(
      [
        [0.242, 0.295, 0.038],
        [0.268, 0.242, 0.064],
        [0.236, 0.116, 0.172]
      ],
      0.054,
      0.043,
      5,
      10
    ),
    forearmR: makeTube(
      [
        [-0.242, 0.295, 0.038],
        [-0.268, 0.242, 0.064],
        [-0.236, 0.116, 0.172]
      ],
      0.054,
      0.043,
      5,
      10
    ),

    smile: new THREE.TorusGeometry(0.028, 0.0065, 6, 12, Math.PI * 0.84),
    eyeArc: new THREE.TorusGeometry(0.024, 0.006, 6, 12, Math.PI * 0.85),
    openGrin: new THREE.CircleGeometry(0.03, 12, Math.PI, Math.PI),
    glassRim: new THREE.TorusGeometry(0.042, 0.0065, 7, 14),
    glassLens: new THREE.CircleGeometry(0.039, 14),
    squareRim: new THREE.TorusGeometry(0.042, 0.0065, 7, 4),
    visorBand: new THREE.CylinderGeometry(0.218, 0.218, 0.066, 14, 1, false, -0.68, 1.36),
    lowerMask: new THREE.CylinderGeometry(0.214, 0.202, 0.112, 14, 1, false, -0.62, 1.24),
    oxygenCup: makeLathe(
      [
        [0.002, 0.0],
        [0.044, 0.006],
        [0.068, 0.032],
        [0.076, 0.072]
      ],
      14
    ),
    oxygenTube: makeTube(
      [
        [0, -0.058, 0.26],
        [0.035, -0.105, 0.275],
        [0, -0.155, 0.245]
      ],
      0.011,
      0.011,
      5,
      8
    ),
    beardWrap: new THREE.CylinderGeometry(0.214, 0.188, 0.115, 14, 1, false, -0.72, 1.44),
    fullMask: new THREE.SphereGeometry(
      0.218,
      14,
      10,
      Math.PI * 0.16,
      Math.PI * 0.68,
      Math.PI * 0.14,
      Math.PI * 0.66
    ),
    strap: new THREE.TorusGeometry(0.048, 0.012, 7, 12),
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
