import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tmpColorA, tmpE1, tmpM4, tmpQ1, tmpScale, tmpV1 } from './scratch.js';

function prepareColoredPart(geo, matrix, hexColor) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(matrix);

  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  tmpColorA.setHex(hexColor);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = tmpColorA.r;
    colors[i * 3 + 1] = tmpColorA.g;
    colors[i * 3 + 2] = tmpColorA.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export function createColorBatcher() {
  const parts = [];

  function add(geo, hexColor, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    tmpV1.set(x, y, z);
    tmpE1.set(rx, ry, rz);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(sx, sy, sz);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    parts.push(prepareColoredPart(geo, tmpM4, hexColor));
  }

  function addTransformed(geo, hexColor, matrix) {
    parts.push(prepareColoredPart(geo, matrix, hexColor));
  }

  function buildMesh(material) {
    if (parts.length === 0) return null;
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    parts.length = 0;
    return new THREE.Mesh(merged, material);
  }

  return { add, addTransformed, buildMesh };
}
