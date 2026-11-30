import * as THREE from 'three';
import partData from './data/avatarPartData.json' with { type: 'json' };

const { latheProfiles: LP, tubeSpecs: TS, headScale: HEAD_SCALE } = partData;
const HEAD_PROFILE = LP.head;
const HEAD_SX = HEAD_SCALE[0];
const HEAD_SZ = HEAD_SCALE[2];

export const UPPER_ARM_LEN = 0.175;
export const FORE_ARM_LEN = 0.215;

export function getHeadSurfaceFrame(yRel, theta) {
  let r = HEAD_PROFILE[0][0];
  let drdy = 0;
  for (let i = 0; i < HEAD_PROFILE.length - 1; i++) {
    const [r0, y0] = HEAD_PROFILE[i];
    const [r1, y1] = HEAD_PROFILE[i + 1];
    if ((yRel >= y0 && yRel <= y1) || i === HEAD_PROFILE.length - 2) {
      const dy = Math.max(1e-5, y1 - y0);
      const t = THREE.MathUtils.clamp((yRel - y0) / dy, 0, 1);
      r = THREE.MathUtils.lerp(r0, r1, t);
      drdy = (r1 - r0) / dy;
      break;
    }
  }

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const pos = new THREE.Vector3(sinT * r * HEAD_SX, yRel, cosT * r * HEAD_SZ);
  const normal = new THREE.Vector3(sinT / HEAD_SX, -drdy, cosT / HEAD_SZ).normalize();

  const upRef = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(upRef, normal).normalize();
  const up = new THREE.Vector3().crossVectors(normal, right).normalize();
  const basis = new THREE.Matrix4().makeBasis(right, up, normal);
  const quat = new THREE.Quaternion().setFromRotationMatrix(basis);

  return { pos, normal, right, up, quat };
}

function makeLathe(pairs, segs = 22, phiStart = Math.PI, phiLength = Math.PI * 2) {
  const geo = new THREE.LatheGeometry(
    pairs.map(([r, y]) => new THREE.Vector2(Math.max(0.0008, r), y)),
    segs,
    phiStart,
    phiLength
  );
  geo.computeVertexNormals();
  return geo;
}

function makeTube({
  pts,
  rStart,
  rEnd,
  steps = 6,
  radial = 10,
  capStart = true,
  capEnd = true,
  tStart = 0,
  tEnd = 1,
  rOffset = 0
}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const rings = [];
  const basePts = [];
  const baseRad = [];
  const baseTs = [];

  for (let i = 0; i <= steps; i++) {
    const t = THREE.MathUtils.lerp(tStart, tEnd, i / steps);
    basePts.push(curve.getPoint(t));
    baseRad.push(Math.max(0.002, THREE.MathUtils.lerp(rStart, rEnd, t) + rOffset));
    baseTs.push(t);
  }

  const t0 = curve.getTangent(tStart).normalize();
  const tn = curve.getTangent(tEnd).normalize();
  if (capStart) {
    rings.push({
      p: basePts[0].clone().addScaledVector(t0, -baseRad[0] * 0.88),
      r: 0.001,
      t: t0,
      v: tStart
    });
    rings.push({
      p: basePts[0].clone().addScaledVector(t0, -baseRad[0] * 0.52),
      r: baseRad[0] * 0.72,
      t: t0,
      v: tStart
    });
  }
  for (let i = 0; i <= steps; i++) {
    rings.push({
      p: basePts[i],
      r: baseRad[i],
      t: curve.getTangent(baseTs[i]).normalize(),
      v: baseTs[i]
    });
  }
  if (capEnd) {
    rings.push({
      p: basePts[steps].clone().addScaledVector(tn, baseRad[steps] * 0.52),
      r: baseRad[steps] * 0.72,
      t: tn,
      v: tEnd
    });
    rings.push({
      p: basePts[steps].clone().addScaledVector(tn, baseRad[steps] * 0.88),
      r: 0.001,
      t: tn,
      v: tEnd
    });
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
  const uv = [];
  const idx = [];
  const stride = radial + 1;
  for (let i = 0; i < rings.length; i++) {
    const { p, r, v } = rings[i];
    const { N: nVec, B: bVec } = frames[i];
    for (let j = 0; j <= radial; j++) {
      const u = j / radial;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r;
      pos.push(
        p.x + nVec.x * ca + bVec.x * sa,
        p.y + nVec.y * ca + bVec.y * sa,
        p.z + nVec.z * ca + bVec.z * sa
      );
      uv.push(u, v);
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeExtrudedPillEye(rx = 0.02, ry = 0.035) {
  const h = Math.max(0.0005, ry - rx);
  const shape = new THREE.Shape();
  shape.moveTo(-rx, -h);
  shape.absarc(0, -h, rx, Math.PI, Math.PI * 2, false);
  shape.lineTo(rx, h);
  shape.absarc(0, h, rx, 0, Math.PI, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 10
  });
  geo.translate(0, 0, -0.011);
  geo.computeVertexNormals();
  return geo;
}

function makeSemicircleEyelid(rx = 0.028, ry = 0.032) {
  const shape = new THREE.Shape();
  shape.moveTo(-rx, 0);
  shape.lineTo(rx, 0);
  shape.absellipse(0, 0, rx, ry, 0, Math.PI, false, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 12
  });
  geo.translate(0, 0, -0.0055);
  geo.computeVertexNormals();
  return geo;
}

function makeHeadCurveTube(pairs, radius = 0.0064, steps = 12, normalOffset = 0.005) {
  const pts = pairs.map(([th, yRel]) => {
    const f = getHeadSurfaceFrame(yRel, th);
    const p = f.pos.clone().addScaledVector(f.normal, normalOffset);
    return [p.x, p.y, p.z];
  });
  return makeTube({ pts, rStart: radius, rEnd: radius, steps, radial: 8 });
}

function makeFlushSmileGeo() {
  return makeHeadCurveTube([
    [-0.22, -0.055],
    [-0.11, -0.072],
    [0.0, -0.078],
    [0.11, -0.072],
    [0.22, -0.055]
  ]);
}

function makeLaughMouthGeo() {
  const w = 0.044;
  const shape = new THREE.Shape();
  shape.moveTo(-w, 0.01);
  shape.lineTo(w, 0.01);
  shape.absarc(0, 0.01, w, 0, Math.PI, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 14
  });
  geo.translate(0, 0, -0.006);
  geo.scale(1, 0.85, 1);
  geo.computeVertexNormals();
  return geo;
}

function makeHeadPatchGeo(yMin, yMax, thetaCenter, thetaSpan, normalOffset = 0.0025) {
  const segsU = 10;
  const segsV = 8;
  const pos = [];
  const uv = [];
  const idx = [];
  const stride = segsU + 1;

  for (let v = 0; v <= segsV; v++) {
    const tv = v / segsV;
    const y = THREE.MathUtils.lerp(yMin, yMax, tv);
    const span = thetaSpan * (0.45 + 0.55 * Math.sin(tv * Math.PI));
    for (let u = 0; u <= segsU; u++) {
      const tuNorm = u / segsU;
      const tu = (tuNorm - 0.5) * 2;
      const th = thetaCenter + tu * span;
      const f = getHeadSurfaceFrame(y, th);
      const p = f.pos.addScaledVector(f.normal, normalOffset);
      pos.push(p.x, p.y, p.z);
      uv.push(tuNorm, tv);
    }
  }

  for (let v = 0; v < segsV; v++) {
    for (let u = 0; u < segsU; u++) {
      const a = v * stride + u;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makePillowBeardGeo({
  thMax = 1.08,
  yBotCenter = -0.205,
  yBotEdge = -0.105,
  yTopCenter = -0.104,
  yTopEdge = -0.024,
  thickness = 0.032,
  segsU = 22,
  segsV = 12
}) {
  const pos = [];
  const idx = [];
  const stride = segsU + 1;

  const buildLayer = (isOuter) => {
    const base = pos.length / 3;
    for (let v = 0; v <= segsV; v++) {
      const tv = v / segsV;
      for (let u = 0; u <= segsU; u++) {
        const tu = u / segsU;
        const s = (tu - 0.5) * 2;
        const th = s * thMax;
        const absS = Math.abs(s);
        const yBot = THREE.MathUtils.lerp(yBotCenter, yBotEdge, absS * absS);
        const yTop = THREE.MathUtils.lerp(yTopCenter, yTopEdge, Math.pow(absS, 1.35));
        const y = THREE.MathUtils.lerp(yBot, yTop, tv);
        const f = getHeadSurfaceFrame(y, th);
        const dome = Math.pow(Math.sin(tv * Math.PI), 0.46) * Math.pow(Math.cos(s * Math.PI * 0.5), 0.4);
        const off = isOuter ? -0.004 + thickness * dome : -0.004;
        const p = f.pos.addScaledVector(f.normal, off);
        pos.push(p.x, p.y, p.z);
      }
    }
    return base;
  };

  const frontB = buildLayer(true);
  const backB = buildLayer(false);

  for (let v = 0; v < segsV; v++) {
    for (let u = 0; u < segsU; u++) {
      const a = frontB + v * stride + u;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
      const ba = backB + v * stride + u;
      const bb = ba + 1;
      const bc = ba + stride;
      const bd = bc + 1;
      idx.push(ba, bd, bb, ba, bc, bd);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeWizardBeardGeo() {
  const segsU = 18;
  const segsV = 14;
  const pos = [];
  const idx = [];
  const stride = segsU + 1;

  const buildLayer = (isFront) => {
    const base = pos.length / 3;
    for (let v = 0; v <= segsV; v++) {
      const tv = v / segsV;
      const y = THREE.MathUtils.lerp(-0.105, -0.395, tv);
      const halfW = THREE.MathUtils.lerp(0.142, 0.018, Math.pow(tv, 1.3));
      const baseZ = 0.168 + Math.sin(tv * Math.PI * 0.8) * 0.068;
      const thick = Math.sin(tv * Math.PI) * 0.032 + (1 - tv) * 0.014;
      for (let u = 0; u <= segsU; u++) {
        const s = (u / segsU - 0.5) * 2;
        const roundX = Math.cos(s * Math.PI * 0.5);
        const wave = Math.cos(s * Math.PI * 2.5) * 0.004 * (1 - tv);
        const zCurve = baseZ - s * s * 0.062;
        const z = isFront ? zCurve + thick * roundX + wave : zCurve - 0.01 * roundX;
        pos.push(s * halfW, y, z);
      }
    }
    return base;
  };

  const frontB = buildLayer(true);
  const backB = buildLayer(false);

  for (let v = 0; v < segsV; v++) {
    for (let u = 0; u < segsU; u++) {
      const a = frontB + v * stride + u;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, d, b, a, c, d);
      const ba = backB + v * stride + u;
      const bb = ba + 1;
      const bc = ba + stride;
      const bd = bc + 1;
      idx.push(ba, bb, bd, ba, bd, bc);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeHeadShellGeo({
  yMin,
  yMax,
  thMax = 0.8,
  thickness = 0.014,
  innerOffset = -0.002,
  segsU = 16,
  segsV = 10,
  jawCurve = 0
}) {
  const pos = [];
  const uv = [];
  const idx = [];
  const stride = segsU + 1;

  const buildLayer = (isOuter) => {
    const base = pos.length / 3;
    for (let v = 0; v <= segsV; v++) {
      const tv = v / segsV;
      for (let u = 0; u <= segsU; u++) {
        const tu = u / segsU;
        const s = (tu - 0.5) * 2;
        const th = s * thMax;
        const yTop = jawCurve ? THREE.MathUtils.lerp(yMax, jawCurve, Math.pow(Math.abs(s), 1.5)) : yMax;
        const y = THREE.MathUtils.lerp(yMin, yTop, tv);
        const f = getHeadSurfaceFrame(y, th);
        const edgeFade = jawCurve ? 1 - Math.pow(Math.abs(s), 2.4) * 0.65 : 1;
        const chinBulge = jawCurve ? (1 - s * s) * (1 - tv) * 0.012 : 0;
        const off = isOuter ? innerOffset + thickness * edgeFade + chinBulge : innerOffset;
        const p = f.pos.addScaledVector(f.normal, off);
        pos.push(p.x, p.y, p.z);
        uv.push(tu, tv);
      }
    }
    return base;
  };

  const frontB = buildLayer(true);
  const backB = buildLayer(false);

  for (let v = 0; v < segsV; v++) {
    for (let u = 0; u < segsU; u++) {
      const a = frontB + v * stride + u;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
      const ba = backB + v * stride + u;
      const bb = ba + 1;
      const bc = ba + stride;
      const bd = bc + 1;
      idx.push(ba, bd, bb, ba, bc, bd);
    }
  }
  for (let u = 0; u < segsU; u++) {
    const ta = frontB + segsV * stride + u;
    const tb = ta + 1;
    const ba = backB + segsV * stride + u;
    const bb = ba + 1;
    idx.push(ta, tb, bb, ta, bb, ba);
    const da = frontB + u;
    const db = da + 1;
    const bda = backB + u;
    const bdb = bda + 1;
    idx.push(da, bdb, db, da, bda, bdb);
  }
  for (let v = 0; v < segsV; v++) {
    const la = frontB + v * stride;
    const lc = la + stride;
    const bla = backB + v * stride;
    const blc = bla + stride;
    idx.push(la, lc, blc, la, blc, bla);
    const ra = frontB + v * stride + segsU;
    const rc = ra + stride;
    const bra = backB + v * stride + segsU;
    const brc = bra + stride;
    idx.push(ra, brc, rc, ra, bra, brc);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeCurvedKangarooPocket() {
  const segsU = 10;
  const segsV = 5;
  const pos = [];
  const idx = [];
  const stride = segsU + 1;
  const halfAngle = 0.45;

  const buildLayer = (rOffset) => {
    const base = pos.length / 3;
    for (let v = 0; v <= segsV; v++) {
      const tv = v / segsV;
      const y = THREE.MathUtils.lerp(0.055, 0.168, tv);
      const span = halfAngle * (1.0 - 0.18 * tv);
      const rTorso = THREE.MathUtils.lerp(0.218, 0.21, tv) + rOffset;
      for (let u = 0; u <= segsU; u++) {
        const s = (u / segsU - 0.5) * 2;
        const phi = s * span;
        const bulge = (1 - s * s) * Math.sin(tv * Math.PI) * 0.012;
        const r = rTorso + bulge;
        pos.push(Math.sin(phi) * r * 1.04, y, Math.cos(phi) * r * 0.87);
      }
    }
    return base;
  };

  const frontB = buildLayer(0.012);
  const backB = buildLayer(-0.004);

  for (let v = 0; v < segsV; v++) {
    for (let u = 0; u < segsU; u++) {
      const a = frontB + v * stride + u;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
      const ba = backB + v * stride + u;
      const bb = ba + 1;
      const bc = ba + stride;
      const bd = bc + 1;
      idx.push(ba, bd, bb, ba, bc, bd);
    }
  }
  for (let u = 0; u < segsU; u++) {
    const ta = frontB + segsV * stride + u;
    const tb = ta + 1;
    const ba = backB + segsV * stride + u;
    const bb = ba + 1;
    idx.push(ta, tb, bb, ta, bb, ba);
    const da = frontB + u;
    const db = da + 1;
    const bda = backB + u;
    const bdb = bda + 1;
    idx.push(da, bdb, db, da, bda, bdb);
  }
  for (let v = 0; v < segsV; v++) {
    const la = frontB + v * stride;
    const lc = la + stride;
    const bla = backB + v * stride;
    const blc = bla + stride;
    idx.push(la, lc, blc, la, blc, bla);
    const ra = frontB + v * stride + segsU;
    const rc = ra + stride;
    const bra = backB + v * stride + segsU;
    const brc = bra + stride;
    idx.push(ra, brc, rc, ra, bra, brc);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeCapeGeo() {
  const segsU = 14;
  const segsV = 10;
  const pos = [];
  const idx = [];
  const stride = segsU + 1;

  for (let v = 0; v <= segsV; v++) {
    const tv = v / segsV;
    let y;
    let halfW;
    let backZ;
    if (tv < 0.18) {
      const st = tv / 0.18;
      y = THREE.MathUtils.lerp(0.435, 0.452, Math.sin(st * Math.PI * 0.5));
      halfW = THREE.MathUtils.lerp(0.095, 0.145, st);
      backZ = THREE.MathUtils.lerp(0.068, -0.115, st);
    } else {
      const dt = (tv - 0.18) / 0.82;
      y = THREE.MathUtils.lerp(0.448, 0.02, dt);
      halfW = THREE.MathUtils.lerp(0.145, 0.275, Math.pow(dt, 0.78));
      backZ = THREE.MathUtils.lerp(-0.115, -0.335, Math.pow(dt, 0.92));
    }
    for (let u = 0; u <= segsU; u++) {
      const s = (u / segsU - 0.5) * 2;
      const fold = tv >= 0.18 ? Math.cos(s * Math.PI * 2.5) * 0.012 * ((tv - 0.18) / 0.82) : 0;
      const curveZ = (1 - s * s) * -0.026 - Math.abs(s) * 0.018;
      pos.push(s * halfW, y, backZ + curveZ + fold);
    }
  }

  for (let v = 0; v < segsV; v++) {
    for (let u = 0; u < segsU; u++) {
      const a = v * stride + u;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, d, b, a, c, d);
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

function makeShinSlices(spec) {
  return {
    full: makeTube(spec),
    capriPant: makeTube({ ...spec, tStart: 0, tEnd: 0.48, rOffset: 0.005, capStart: true, capEnd: true }),
    capriBare: makeTube({ ...spec, tStart: 0.45, tEnd: 1, capStart: true, capEnd: true }),
    capriMid: makeTube({ ...spec, tStart: 0.45, tEnd: 0.68, capStart: true, capEnd: false }),
    capriSock: makeTube({ ...spec, tStart: 0.68, tEnd: 1, capStart: false, capEnd: true }),
    capriStripe: makeTube({
      ...spec,
      tStart: 0.68,
      tEnd: 0.74,
      rOffset: 0.0014,
      capStart: false,
      capEnd: false
    }),
    anklePant: makeTube({ ...spec, tStart: 0, tEnd: 0.88, rOffset: 0.005, capStart: true, capEnd: true }),
    ankleSock: makeTube({ ...spec, tStart: 0.85, tEnd: 1, capStart: true, capEnd: true }),
    crewPant: makeTube({ ...spec, tStart: 0, tEnd: 0.7, rOffset: 0.005, capStart: true, capEnd: true }),
    crewSock: makeTube({ ...spec, tStart: 0.67, tEnd: 1, capStart: true, capEnd: true }),
    crewStripe: makeTube({
      ...spec,
      tStart: 0.69,
      tEnd: 0.75,
      rOffset: 0.0014,
      capStart: false,
      capEnd: false
    }),
    shortsBare: makeTube({ ...spec, tStart: 0, tEnd: 0.54, capStart: true, capEnd: false }),
    shortsSock: makeTube({ ...spec, tStart: 0.54, tEnd: 1, capStart: false, capEnd: true }),
    shortsStripe: makeTube({
      ...spec,
      tStart: 0.54,
      tEnd: 0.6,
      rOffset: 0.0014,
      capStart: false,
      capEnd: false
    }),
    skirtBare: makeTube({ ...spec, tStart: 0, tEnd: 0.34, capStart: true, capEnd: false }),
    skirtSock: makeTube({ ...spec, tStart: 0.34, tEnd: 1, capStart: false, capEnd: true }),
    skirtStripe: makeTube({
      ...spec,
      tStart: 0.34,
      tEnd: 0.4,
      rOffset: 0.0014,
      capStart: false,
      capEnd: false
    })
  };
}

let cachedGeos = null;

export function getAvatarGeos() {
  if (cachedGeos) return cachedGeos;

  const tubes = Object.fromEntries(Object.entries(TS).map(([key, spec]) => [key, makeTube(spec)]));
  const shinRSlices = makeShinSlices(TS.shinR);
  const shinLSlices = makeShinSlices(TS.shinL);

  const headGeo = makeLathe(LP.head, 24, Math.PI, Math.PI * 2);
  headGeo.scale(HEAD_SX, 1.0, HEAD_SZ);
  headGeo.computeVertexNormals();

  const torsoGeo = makeLathe(LP.torso, 22, Math.PI, Math.PI * 2);
  torsoGeo.scale(1.04, 1.0, 0.87);
  torsoGeo.computeVertexNormals();

  cachedGeos = {
    sphere: new THREE.SphereGeometry(1, 14, 10),
    sphereHi: new THREE.SphereGeometry(1, 16, 12),
    sphereLo: new THREE.SphereGeometry(1, 10, 8),
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    cone: new THREE.ConeGeometry(1, 1, 12),
    torus: new THREE.TorusGeometry(1, 0.16, 8, 16),

    head: headGeo,
    nose: new THREE.SphereGeometry(1, 12, 10),
    eyePill: makeExtrudedPillEye(0.02, 0.035),
    eyeSclera: makeExtrudedPillEye(0.025, 0.036),
    eyePupil: makeExtrudedPillEye(0.013, 0.021),
    eyeLid: makeSemicircleEyelid(0.028, 0.032),
    browBar: makeTube({
      pts: [
        [-0.023, 0, 0],
        [0, 0.003, 0.002],
        [0.023, 0, 0]
      ],
      rStart: 0.0052,
      rEnd: 0.0052,
      steps: 4,
      radial: 8
    }),
    smile: makeFlushSmileGeo(),
    mouthFrown: makeHeadCurveTube([
      [-0.18, -0.082],
      [-0.09, -0.066],
      [0.0, -0.06],
      [0.09, -0.066],
      [0.18, -0.082]
    ]),
    mouthFlat: makeHeadCurveTube(
      [
        [-0.17, -0.072],
        [0.0, -0.073],
        [0.17, -0.072]
      ],
      0.0062,
      8
    ),
    mouthSmirk: makeHeadCurveTube(
      [
        [-0.13, -0.077],
        [0.01, -0.074],
        [0.12, -0.062],
        [0.2, -0.048]
      ],
      0.0062,
      10
    ),
    mouthWavy: makeHeadCurveTube(
      [
        [-0.2, -0.074],
        [-0.1, -0.063],
        [0.0, -0.075],
        [0.1, -0.063],
        [0.2, -0.074]
      ],
      0.006,
      14
    ),
    mouthTeethRim: makeHeadCurveTube(
      [
        [-0.185, -0.071],
        [-0.095, -0.074],
        [0.0, -0.075],
        [0.095, -0.074],
        [0.185, -0.071]
      ],
      0.0185,
      12,
      0.001
    ),
    mouthTeethBar: makeHeadCurveTube(
      [
        [-0.168, -0.071],
        [-0.084, -0.074],
        [0.0, -0.075],
        [0.084, -0.074],
        [0.168, -0.071]
      ],
      0.0135,
      12,
      0.009
    ),
    mouthTeethBite: makeHeadCurveTube(
      [
        [-0.172, -0.071],
        [-0.084, -0.074],
        [0.0, -0.075],
        [0.084, -0.074],
        [0.172, -0.071]
      ],
      0.0018,
      12,
      0.0222
    ),
    mouthLaughCavity: makeLaughMouthGeo(),
    sweatDrop: makeLathe(
      [
        [0.001, -0.028],
        [0.015, -0.022],
        [0.02, -0.008],
        [0.014, 0.012],
        [0.005, 0.028],
        [0.001, 0.038]
      ],
      12
    ),
    foreheadTint: makeHeadPatchGeo(0.026, 0.12, 0, 0.66, 0.0028),
    hairCap: makeLathe(LP.hairCap, 26),
    bowlCut: makeLathe(LP.bowlCut, 24),
    bobShell: makeLathe(LP.bobShell, 28, Math.PI * 0.42, Math.PI * 1.16),
    longHairShell: makeLathe(LP.longHairShell, 28, Math.PI * 0.42, Math.PI * 1.16),

    capDome: new THREE.SphereGeometry(0.23, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.43),
    capBrim: new THREE.CylinderGeometry(0.205, 0.214, 0.02, 16, 1, false, -0.78, 1.56),
    beanieBand: new THREE.TorusGeometry(0.224, 0.026, 8, 20),
    bucketCrown: new THREE.CylinderGeometry(0.2, 0.23, 0.115, 16),
    bucketBrim: new THREE.CylinderGeometry(0.222, 0.3, 0.02, 16),
    chefPuff: makeLathe(LP.chefPuff, 20),
    monkeyCap: makeProfileCutoutGeo(
      LP.monkeyCap,
      28,
      1.01,
      0.95,
      (cx, cy, cz) => cz > 0.04 && (cx / 0.118) ** 2 + ((cy - 0.002) / 0.096) ** 2 < 1
    ),
    monkeyRing: new THREE.TorusGeometry(0.122, 0.02, 8, 22),
    monkeyNeck: new THREE.TorusGeometry(0.142, 0.024, 8, 16),
    headband: new THREE.TorusGeometry(0.244, 0.016, 8, 20, Math.PI),
    earcup: new THREE.CylinderGeometry(0.068, 0.068, 0.042, 14),
    earpad: new THREE.TorusGeometry(0.066, 0.018, 8, 14),

    torso: torsoGeo,
    hoodieHem: new THREE.TorusGeometry(0.208, 0.017, 8, 22),
    pocket: makeCurvedKangarooPocket(),
    hoodCollar: new THREE.TorusGeometry(0.114, 0.036, 10, 20),
    hoodUpShell: new THREE.SphereGeometry(0.258, 18, 12, Math.PI * 0.85, Math.PI * 1.3, 0, Math.PI * 0.62),
    capeShell: makeCapeGeo(),
    banyanCloth: makeProfileCutoutGeo(LP.banyan, 24, 1.04, 0.87, (cx, cy, cz) => {
      const scoop = cz > 0.03 && cy > 0.32 && Math.abs(cx) < 0.09;
      const tear1 = cz > 0.04 && ((cx + 0.075) / 0.052) ** 2 + ((cy - 0.13) / 0.055) ** 2 < 1;
      const tear2 = cz > 0.04 && ((cx - 0.095) / 0.045) ** 2 + ((cy - 0.25) / 0.042) ** 2 < 1;
      return scoop || tear1 || tear2;
    }),
    torsoBand: makeLathe(LP.torsoBand, 18),
    vestShell: makeLathe(LP.vestShell, 18, Math.PI * 0.14, Math.PI * 1.72),
    apronFront: makeLathe(LP.vestShell, 18, -Math.PI * 0.42, Math.PI * 0.84),
    skirtFlare: makeLathe(LP.skirtFlare, 16),
    towelWrap: makeLathe(LP.towelWrap, 16),
    towelRoll: new THREE.TorusGeometry(0.244, 0.022, 8, 18),
    neck: new THREE.CylinderGeometry(0.056, 0.068, 0.12, 14),
    collar: new THREE.TorusGeometry(0.088, 0.019, 8, 14),
    scarfRing: new THREE.TorusGeometry(0.104, 0.036, 8, 16),
    cuff: new THREE.TorusGeometry(0.055, 0.012, 7, 14),
    wristCuff: new THREE.TorusGeometry(0.046, 0.011, 7, 14),
    foot: makeLathe(LP.foot, 14, Math.PI),
    oxygenCup: makeLathe(LP.oxygenCup, 14),
    ...tubes,
    shinRSlices,
    shinLSlices,

    eyeArc: new THREE.TorusGeometry(0.024, 0.0065, 6, 12, Math.PI * 0.85),
    surgicalMaskShell: makeHeadShellGeo({
      yMin: -0.142,
      yMax: -0.008,
      thMax: 0.66,
      thickness: 0.011,
      innerOffset: 0.001,
      segsU: 12,
      segsV: 8
    }),
    beardShell: makePillowBeardGeo({
      thMax: 1.08,
      yBotCenter: -0.205,
      yBotEdge: -0.105,
      yTopCenter: -0.104,
      yTopEdge: -0.024,
      thickness: 0.032
    }),
    goateeShell: makePillowBeardGeo({
      thMax: 0.4,
      yBotCenter: -0.202,
      yBotEdge: -0.145,
      yTopCenter: -0.104,
      yTopEdge: -0.115,
      thickness: 0.026,
      segsU: 14,
      segsV: 10
    }),
    wizardBeardFull: makeWizardBeardGeo(),
    frontMaskGeo: makeHeadShellGeo({
      yMin: -0.185,
      yMax: 0.215,
      thMax: 1.12,
      thickness: 0.014,
      innerOffset: 0.002,
      segsU: 18,
      segsV: 14
    }),
    strap: new THREE.TorusGeometry(0.048, 0.012, 7, 12),
    shadowPlane: new THREE.PlaneGeometry(1.02, 0.88)
  };

  return cachedGeos;
}

export function getAvatarSharedSet() {
  const geos = getAvatarGeos();
  const set = new Set();
  for (const val of Object.values(geos)) {
    if (val?.isBufferGeometry) set.add(val);
    else if (val && typeof val === 'object') {
      for (const sub of Object.values(val)) {
        if (sub?.isBufferGeometry) set.add(sub);
      }
    }
  }
  return set;
}

export function createSoftShadowTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
  g.addColorStop(0, 'rgba(30, 32, 43, 0.22)');
  g.addColorStop(0.55, 'rgba(30, 32, 43, 0.08)');
  g.addColorStop(1, 'rgba(30, 32, 43, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
