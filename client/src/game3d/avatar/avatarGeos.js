import * as THREE from 'three';
import partData from './data/avatarPartData.json' with { type: 'json' };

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

function makeTube({ pts, rStart, rEnd, steps = 6, radial = 10, capStart = true, capEnd = true }) {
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

function makeProfileCutoutGeo(profile, segs, scaleX, scaleZ, isCutout) {
  const rows = profile.length;
  const pos = [];
  const stride = segs + 1;

  for (let r = 0; r < rows; r++) {
    const [rad, y] = profile[r];
    for (let s = 0; s <= segs; s++) {
      const phi = (s / segs) * Math.PI * 2;
      pos.push(Math.sin(phi) * rad * scaleX, y, Math.cos(phi) * rad * scaleZ);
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
      if (!isCutout(cx, cy, cz)) idx.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const { latheProfiles: LP, tubeSpecs: TS } = partData;

let cachedGeos = null;

export function getAvatarGeos() {
  if (cachedGeos) return cachedGeos;

  const tubes = Object.fromEntries(Object.entries(TS).map(([key, spec]) => [key, makeTube(spec)]));

  cachedGeos = {
    sphere: new THREE.SphereGeometry(1, 14, 10),
    sphereLo: new THREE.SphereGeometry(1, 10, 8),
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    cone: new THREE.ConeGeometry(1, 1, 12),

    head: makeLathe(LP.head, 16),
    nose: new THREE.SphereGeometry(1, 12, 10),
    hairCap: makeLathe(LP.hairCap, 16),
    longHairShell: makeLathe(LP.longHairShell, 14, Math.PI * 0.44, Math.PI * 1.12),

    capDome: new THREE.SphereGeometry(0.226, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    capBrim: new THREE.CylinderGeometry(0.192, 0.204, 0.018, 14, 1, false, -0.74, 1.48),
    beanieBand: new THREE.TorusGeometry(0.212, 0.028, 8, 16),
    bucketCrown: new THREE.CylinderGeometry(0.195, 0.224, 0.115, 16),
    bucketBrim: new THREE.CylinderGeometry(0.218, 0.295, 0.02, 16),
    monkeyCap: makeProfileCutoutGeo(
      LP.monkeyCap,
      28,
      1,
      0.98,
      (cx, cy, cz) => cz > 0.04 && (cx / 0.114) ** 2 + ((cy - 0.002) / 0.094) ** 2 < 1
    ),
    monkeyRing: new THREE.TorusGeometry(0.118, 0.02, 8, 22),
    monkeyNeck: new THREE.TorusGeometry(0.138, 0.024, 8, 16),
    headband: new THREE.TorusGeometry(0.246, 0.018, 8, 20, Math.PI),
    earcup: new THREE.CylinderGeometry(0.068, 0.068, 0.042, 14),
    earpad: new THREE.TorusGeometry(0.066, 0.018, 8, 14),

    torso: makeLathe(LP.torso, 16),
    banyanCloth: makeProfileCutoutGeo(LP.banyan, 24, 1.04, 0.86, (cx, cy, cz) => {
      const scoop = cz > 0.03 && cy > 0.33 && Math.abs(cx) < 0.09;
      const tear1 = cz > 0.04 && ((cx + 0.075) / 0.052) ** 2 + ((cy - 0.13) / 0.055) ** 2 < 1;
      const tear2 = cz > 0.04 && ((cx - 0.095) / 0.045) ** 2 + ((cy - 0.26) / 0.042) ** 2 < 1;
      return scoop || tear1 || tear2;
    }),
    torsoBand: makeLathe(LP.torsoBand, 16),
    vestShell: makeLathe(LP.vestShell, 16, Math.PI * 0.14, Math.PI * 1.72),
    skirtFlare: makeLathe(LP.skirtFlare, 16),
    towelWrap: makeLathe(LP.towelWrap, 16),
    towelRoll: new THREE.TorusGeometry(0.246, 0.022, 8, 18),
    neck: new THREE.CylinderGeometry(0.056, 0.068, 0.135, 12),
    collar: new THREE.TorusGeometry(0.088, 0.019, 8, 14),
    hoodCollar: new THREE.TorusGeometry(0.106, 0.034, 8, 14),
    scarfRing: new THREE.TorusGeometry(0.104, 0.036, 8, 16),
    cuff: new THREE.TorusGeometry(0.049, 0.011, 7, 12),
    foot: makeLathe(LP.foot, 12),
    oxygenCup: makeLathe(LP.oxygenCup, 14),
    ...tubes,

    smile: new THREE.TorusGeometry(0.028, 0.0065, 6, 12, Math.PI * 0.84),
    eyeArc: new THREE.TorusGeometry(0.024, 0.006, 6, 12, Math.PI * 0.85),
    openGrin: new THREE.CircleGeometry(0.03, 12, Math.PI, Math.PI),
    glassRim: new THREE.TorusGeometry(0.042, 0.0065, 7, 14),
    glassLens: new THREE.CircleGeometry(0.039, 14),
    squareRim: new THREE.TorusGeometry(0.042, 0.0065, 7, 4),
    visorBand: new THREE.CylinderGeometry(0.218, 0.218, 0.066, 14, 1, false, -0.68, 1.36),
    lowerMask: new THREE.CylinderGeometry(0.214, 0.202, 0.112, 14, 1, false, -0.62, 1.24),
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
