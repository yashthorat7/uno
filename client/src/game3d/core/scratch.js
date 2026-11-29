import * as THREE from 'three';

export const tmpV1 = new THREE.Vector3();
export const tmpV2 = new THREE.Vector3();
export const tmpV3 = new THREE.Vector3();
export const tmpV4 = new THREE.Vector3();
export const tmpScale = new THREE.Vector3();
export const tmpQ1 = new THREE.Quaternion();
export const tmpQ2 = new THREE.Quaternion();
export const ID_QUAT = new THREE.Quaternion();
export const tmpE1 = new THREE.Euler(0, 0, 0, 'YXZ');
export const tmpM4 = new THREE.Matrix4();
export const tmpColorA = new THREE.Color();
export const tmpColorB = new THREE.Color(0xff1e27);
export const hitCandidates = [];

export const SCALE_TABLE = new THREE.Vector3(1, 1, 1);

function makeFlatGeo(geo) {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  nonIdx.computeVertexNormals();
  if (nonIdx !== geo) geo.dispose();
  return nonIdx;
}

function makePaperCrownGeo(halfW = 0.156, bandH = 0.042, peakH = 0.106) {
  const pos = [];
  const zBot = halfW;
  const zBand = halfW * 1.04;
  const zTop = halfW * 1.12;
  const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, rotY) => {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    pos.push(
      ax * c + az * s, ay, -ax * s + az * c,
      bx * c + bz * s, by, -bx * s + bz * c,
      cx * c + cz * s, cy, -cx * s + cz * c
    );
  };

  for (let f = 0; f < 4; f++) {
    const rotY = (f * Math.PI) / 2;
    pushTri(-zBot, 0, zBot, zBot, 0, zBot, zBand, bandH, zBand, rotY);
    pushTri(-zBot, 0, zBot, zBand, bandH, zBand, -zBand, bandH, zBand, rotY);
    const step = (zBand * 2) / 6;
    const topStep = (zTop * 2) / 6;
    for (let p = 0; p < 3; p++) {
      const x0 = -zBand + p * step * 2;
      const x1 = x0 + step * 2;
      const xMid = -zTop + (p * 2 + 1) * topStep;
      pushTri(x0, bandH, zBand, x1, bandH, zBand, xMid, peakH, zTop, rotY);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

export const SHARED_GEOS = {
  UNIT_BOX: new THREE.BoxGeometry(1, 1, 1),
  UNIT_SPHERE: makeFlatGeo(new THREE.SphereGeometry(1, 8, 6)),
  UNIT_HEAD: new THREE.IcosahedronGeometry(1, 1),
  UNIT_DODECA0: new THREE.DodecahedronGeometry(1, 0),
  UNIT_DODECA1: new THREE.DodecahedronGeometry(1, 1),
  UNIT_CYL: makeFlatGeo(new THREE.CylinderGeometry(1, 1, 1, 10)),
  UNIT_CONE4: new THREE.ConeGeometry(1, 1, 4),
  UNIT_CONE6: new THREE.ConeGeometry(1, 1, 6),
  UNIT_PLANE: new THREE.PlaneGeometry(1, 1),
  HIT_SINGLE: new THREE.PlaneGeometry(0.265, 0.39),
  HIT_TWIN: new THREE.PlaneGeometry(0.305, 0.425),
  PAPER_CROWN: makePaperCrownGeo()
};

export const HIT_PLANE_MAT = new THREE.MeshBasicMaterial({
  visible: false,
  side: THREE.DoubleSide
});

export function buildSharedGeoSet(...extraSets) {
  const set = new Set(Object.values(SHARED_GEOS));
  for (const extra of extraSets) {
    if (!extra) continue;
    for (const g of extra) set.add(g);
  }
  return set;
}

export function disposeSceneObject(root, sharedSet) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  root.traverse((node) => {
    if (node.geometry && !sharedSet?.has(node.geometry)) {
      geometries.add(node.geometry);
    }
    const mat = node.material;
    if (!mat) return;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const m of list) {
      if (m === HIT_PLANE_MAT) continue;
      materials.add(m);
      if (m.map) textures.add(m.map);
    }
  });

  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
}
