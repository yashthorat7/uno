import * as THREE from 'three';
import { tmpE1, tmpM4, tmpQ1, tmpScale, tmpV1 } from '../core/scratch.js';

export function addLampBloom(parent, tex, x, y, z, scale, colorHex, opacity = 0.65) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      color: colorHex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  sprite.position.set(x, y, z);
  sprite.scale.set(scale, scale, 1);
  parent.add(sprite);
}

export function addGroupedPart(
  batch,
  parentMatrix,
  geo,
  hex,
  x,
  y,
  z,
  sx,
  sy,
  sz,
  rx = 0,
  ry = 0,
  rz = 0
) {
  tmpV1.set(x, y, z);
  tmpE1.set(rx, ry, rz);
  tmpQ1.setFromEuler(tmpE1);
  tmpScale.set(sx, sy, sz);
  tmpM4.compose(tmpV1, tmpQ1, tmpScale).premultiply(parentMatrix);
  batch.addTransformed(geo, hex, tmpM4);
}
