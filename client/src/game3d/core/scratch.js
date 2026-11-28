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
export const SCALE_HAND = new THREE.Vector3(0.4, 0.405, 0.84);
export const SCALE_AI = new THREE.Vector3(0.623, 0.628, 1.25);

function makeFlatGeo(geo) {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  nonIdx.computeVertexNormals();
  if (nonIdx !== geo) geo.dispose();
  return nonIdx;
}

export const SHARED_GEOS = {
  UNIT_BOX: new THREE.BoxGeometry(1, 1, 1),
  UNIT_SPHERE: makeFlatGeo(new THREE.SphereGeometry(1, 8, 6)),
  UNIT_HEAD: new THREE.IcosahedronGeometry(1, 1),
  UNIT_DODECA0: new THREE.DodecahedronGeometry(1, 0),
  UNIT_DODECA1: new THREE.DodecahedronGeometry(1, 1),
  UNIT_CYL: makeFlatGeo(new THREE.CylinderGeometry(1, 1, 1, 9)),
  UNIT_CONE4: new THREE.ConeGeometry(1, 1, 4),
  UNIT_PLANE: new THREE.PlaneGeometry(1, 1),
  HIT_SINGLE: new THREE.PlaneGeometry(0.122, 0.188),
  HIT_TWIN: new THREE.PlaneGeometry(0.146, 0.208)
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
