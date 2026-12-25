import * as THREE from 'three';
import { UNO_COLORS, UNO_HEX } from '@uno/shared';

const COLS = 8;
const ROWS = 7;
const CELL_W = 256;
const CELL_H = 384;

export const CARD_W = 0.265;
export const CARD_H = 0.39;
export const CARD_D = 0.0024;
const CARD_R = 0.022;
const CARD_FONT = '"Archivo", "Fredoka", sans-serif';

const VALUES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', '+2'];

const SLOT_INDEX = new Map();
{
  let idx = 0;
  for (const color of UNO_COLORS) {
    for (const val of VALUES) {
      SLOT_INDEX.set(`${color}_${val}`, idx++);
    }
  }
  SLOT_INDEX.set('wild_wild', idx++);
  SLOT_INDEX.set('wild_wild4', idx++);
  SLOT_INDEX.set('back', idx);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSkipIcon(ctx, r, strokeCol) {
  ctx.save();
  ctx.lineWidth = r * 0.27;
  ctx.strokeStyle = strokeCol;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(-Math.PI / 4);
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.stroke();
  ctx.restore();
}

function drawReverseIcon(ctx, scale, col) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = col;
  [-1, 1].forEach((dir) => {
    ctx.save();
    if (dir === -1) ctx.rotate(Math.PI);
    // curved matte-style uno reverse arrow sweeping across the diagonal
    ctx.beginPath();
    ctx.moveTo(-26, -3);
    ctx.quadraticCurveTo(-24, -22, -2, -22);
    ctx.lineTo(10, -22);
    ctx.lineTo(10, -32);
    ctx.lineTo(31, -15);
    ctx.lineTo(10, 2);
    ctx.lineTo(10, -8);
    ctx.lineTo(-2, -8);
    ctx.quadraticCurveTo(-13, -8, -14, 1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
  ctx.restore();
}

function drawCornerWildCircle(ctx, x, y) {
  const qCols = [UNO_HEX.red, UNO_HEX.blue, UNO_HEX.yellow, UNO_HEX.green];
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#120F17';
  ctx.beginPath();
  ctx.arc(2, 2.5, 15.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(-0.34);
  for (let q = 0; q < 4; q++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 15, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
    ctx.closePath();
    ctx.fillStyle = qCols[q];
    ctx.fill();
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawCornerGlyph(ctx, val) {
  const cx = 41;
  const cy = 44;
  if (val === 'skip') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.save();
    ctx.translate(2, 2.5);
    drawSkipIcon(ctx, 14.5, '#120F17');
    ctx.restore();
    drawSkipIcon(ctx, 14.5, '#FFFFFF');
    ctx.restore();
    return;
  }
  if (val === 'reverse') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.45);
    ctx.save();
    ctx.translate(2, 2.5);
    drawReverseIcon(ctx, 0.52, '#120F17');
    ctx.restore();
    drawReverseIcon(ctx, 0.52, '#FFFFFF');
    ctx.restore();
    return;
  }
  const isTwoChar = val === '+2' || val === 'wild4';
  const label = val === 'wild4' ? '+4' : val;
  ctx.save();
  ctx.font = `italic 900 42px ${CARD_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const tx = isTwoChar ? 43 : cx;
  const ty = cy + 1;
  ctx.fillStyle = '#120F17';
  ctx.fillText(label, tx + 2.5, ty + 3.5);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#120F17';
  ctx.strokeText(label, tx, ty);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(label, tx, ty);
  if (val === '6' || val === '9') {
    // translate to bar center before shear so underline stays directly under the digit
    ctx.save();
    ctx.translate(cx - 1.5, cy + 20.5);
    ctx.transform(1, 0, -0.18, 1, 0, 0);
    ctx.fillStyle = '#120F17';
    roundRect(ctx, -9.5, -0.5, 22, 4.8, 2.2);
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#120F17';
    roundRect(ctx, -11, -2.5, 22, 4.8, 2.2);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawRoundedMiniCard(ctx, x, y, rot, w, h, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = '#120F17';
  roundRect(ctx, -w / 2 + 4, -h / 2 + 5, w, h, 7);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, -w / 2, -h / 2, w, h, 7);
  ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 4.5);
  ctx.fill();
  ctx.restore();
}

function drawDrawTwoIcon(ctx, col) {
  drawRoundedMiniCard(ctx, -14, 15, -0.06, 44, 66, col);
  drawRoundedMiniCard(ctx, 14, -15, 0.08, 44, 66, col);
}

function drawWildFourIcon(ctx) {
  const layout = [
    [-23, 14, -0.1, UNO_HEX.yellow],
    [-8, -14, -0.04, UNO_HEX.red],
    [9, 13, 0.05, UNO_HEX.blue],
    [24, -14, 0.1, UNO_HEX.green]
  ];
  for (const [ox, oy, rot, col] of layout) {
    drawRoundedMiniCard(ctx, ox, oy, rot, 36, 54, col);
  }
}

function drawCardFaceGrad(ctx, bg, pad) {
  const grad = ctx.createLinearGradient(0, pad, 0, 384 - pad);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#000000');
  ctx.fillStyle = bg;
  roundRect(ctx, pad, pad, 256 - pad * 2, 384 - pad * 2, 24);
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

function drawCardCell(ctx, ox, oy, key) {
  ctx.save();
  ctx.translate(ox, oy);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 256, 384);
  const pad = 11;

  if (key === 'back') {
    drawCardFaceGrad(ctx, '#14121B', pad);

    ctx.save();
    ctx.translate(128, 192);
    ctx.rotate(-0.38);
    ctx.fillStyle = '#E53935';
    ctx.beginPath();
    ctx.ellipse(0, 0, 86, 134, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.stroke();
    ctx.rotate(0.2);
    ctx.font = `italic 900 62px ${CARD_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 11;
    ctx.strokeStyle = '#120F17';
    ctx.strokeText('UNO', 3, 5);
    ctx.fillStyle = '#FFD43B';
    ctx.fillText('UNO', 0, 0);
    ctx.restore();
    ctx.restore();
    return;
  }

  const [color, val] = key.split('_');
  const isWild = color === 'wild';
  const bg = isWild ? '#14121B' : UNO_HEX[color] || '#14121B';
  drawCardFaceGrad(ctx, bg, pad);

  ctx.save();
  ctx.translate(128, 192);
  ctx.rotate(-0.38);
  if (val === 'wild') {
    const qCols = [UNO_HEX.red, UNO_HEX.blue, UNO_HEX.yellow, UNO_HEX.green];
    for (let q = 0; q < 4; q++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.ellipse(0, 0, 84, 128, 0, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
      ctx.closePath();
      ctx.fillStyle = qCols[q];
      ctx.fill();
    }
    ctx.lineWidth = 7.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(0, 0, 84, 128, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(0, 0, 84, 126, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(128, 192);
  if (val === 'skip') {
    ctx.save();
    ctx.translate(5, 7);
    drawSkipIcon(ctx, 45, '#120F17');
    ctx.restore();
    drawSkipIcon(ctx, 45, '#FFFFFF');
  } else if (val === 'reverse') {
    ctx.save();
    ctx.rotate(-0.45);
    ctx.save();
    ctx.translate(5, 7);
    drawReverseIcon(ctx, 1.5, '#120F17');
    ctx.restore();
    drawReverseIcon(ctx, 1.5, '#FFFFFF');
    ctx.restore();
  } else if (val === 'wild4') {
    drawWildFourIcon(ctx);
  } else if (val === '+2') {
    drawDrawTwoIcon(ctx, bg);
  } else if (val !== 'wild') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 900 136px ${CARD_FONT}`;
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#120F17';
    ctx.fillText(val, 6, 9);
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#120F17';
    ctx.strokeText(val, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(val, 0, 0);
    if (val === '6' || val === '9') {
      ctx.save();
      ctx.transform(1, 0, -0.18, 1, 0, 0);
      ctx.fillStyle = '#120F17';
      roundRect(ctx, -22, 70, 56, 11, 4);
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#120F17';
      roundRect(ctx, -27, 64, 56, 11, 4);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();

  if (val === 'wild') {
    drawCornerWildCircle(ctx, 41, 44);
    drawCornerWildCircle(ctx, 215, 340);
  } else {
    drawCornerGlyph(ctx, val);
    ctx.save();
    ctx.translate(256, 384);
    ctx.rotate(Math.PI);
    drawCornerGlyph(ctx, val);
    ctx.restore();
  }

  ctx.restore();
}

function buildRoundedCardBase() {
  const hw = CARD_W / 2;
  const hh = CARD_H / 2;
  const r = CARD_R;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: CARD_D,
    bevelEnabled: false,
    curveSegments: 4
  });
  raw.translate(0, 0, -CARD_D / 2);
  if (!raw.index) return raw;
  const nonIdx = raw.toNonIndexed();
  raw.dispose();
  return nonIdx;
}

export function createCardAtlas(anisotropy = 8) {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * CELL_W;
  canvas.height = ROWS * CELL_H;
  const ctx = canvas.getContext('2d');

  for (const [key, idx] of SLOT_INDEX.entries()) {
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    drawCardCell(ctx, col * CELL_W, row * CELL_H, key);
  }

  // unused cell 55 shares card-edge paper color
  const edgeCell = 55;
  ctx.fillStyle = '#f4efe8';
  ctx.fillRect((edgeCell % COLS) * CELL_W, Math.floor(edgeCell / COLS) * CELL_H, CELL_W, CELL_H);

  const atlasTex = new THREE.CanvasTexture(canvas);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.anisotropy = anisotropy;
  atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
  atlasTex.magFilter = THREE.LinearFilter;

  const singleMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: atlasTex,
    emissiveMap: atlasTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.15
  });

  const baseGeo = buildRoundedCardBase();
  const basePos = baseGeo.attributes.position;
  const baseNorm = baseGeo.attributes.normal;
  const triCount = basePos.count / 3;

  const frontTris = [];
  const backTris = [];
  const edgeTris = [];
  for (let t = 0; t < triCount; t++) {
    const nz = baseNorm.getZ(t * 3);
    if (nz > 0.5) frontTris.push(t);
    else if (nz < -0.5) backTris.push(t);
    else edgeTris.push(t);
  }

  const ordered = [...frontTris, ...backTris, ...edgeTris];
  const sortedPos = new Float32Array(basePos.count * 3);
  const sortedNorm = new Float32Array(basePos.count * 3);

  ordered.forEach((triIdx, outIdx) => {
    for (let v = 0; v < 3; v++) {
      const src = triIdx * 3 + v;
      const dst = outIdx * 3 + v;
      sortedPos[dst * 3] = basePos.getX(src);
      sortedPos[dst * 3 + 1] = basePos.getY(src);
      sortedPos[dst * 3 + 2] = basePos.getZ(src);
      sortedNorm[dst * 3] = baseNorm.getX(src);
      sortedNorm[dst * 3 + 1] = baseNorm.getY(src);
      sortedNorm[dst * 3 + 2] = baseNorm.getZ(src);
    }
  });
  baseGeo.dispose();

  const frontVerts = frontTris.length * 3;
  const backVerts = backTris.length * 3;
  const edgeVerts = edgeTris.length * 3;

  const geoCache = new Map();
  const backSlot = SLOT_INDEX.get('back');
  const edgeU = ((edgeCell % COLS) * CELL_W + CELL_W * 0.5) / canvas.width;
  const edgeV = 1 - (Math.floor(edgeCell / COLS) * CELL_H + CELL_H * 0.5) / canvas.height;

  function writeRectUVs(uvArr, startVert, vertCount, slotIdx, mirrorX) {
    const col = slotIdx % COLS;
    const row = Math.floor(slotIdx / COLS);
    const u0 = (col * CELL_W + 1) / canvas.width;
    const u1 = ((col + 1) * CELL_W - 1) / canvas.width;
    const v1 = 1 - (row * CELL_H + 1) / canvas.height;
    const v0 = 1 - ((row + 1) * CELL_H - 1) / canvas.height;

    for (let i = 0; i < vertCount; i++) {
      const vi = startVert + i;
      const nx = sortedPos[vi * 3] / CARD_W + 0.5;
      const ny = sortedPos[vi * 3 + 1] / CARD_H + 0.5;
      const fx = mirrorX ? 1 - nx : nx;
      uvArr[vi * 2] = u0 + fx * (u1 - u0);
      uvArr[vi * 2 + 1] = v0 + ny * (v1 - v0);
    }
  }

  function getCardGeometry(key) {
    if (geoCache.has(key)) return geoCache.get(key);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(sortedPos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(sortedNorm, 3));
    const uvs = new Float32Array((sortedPos.length / 3) * 2);
    const frontSlot = SLOT_INDEX.has(key) ? SLOT_INDEX.get(key) : backSlot;
    writeRectUVs(uvs, 0, frontVerts, frontSlot, false);
    writeRectUVs(uvs, frontVerts, backVerts, backSlot, true);
    for (let i = 0; i < edgeVerts; i++) {
      const vi = frontVerts + backVerts + i;
      uvs[vi * 2] = edgeU;
      uvs[vi * 2 + 1] = edgeV;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geoCache.set(key, geo);
    return geo;
  }

  function makeCardMesh(card, scaleVec, showFront = true) {
    const key = showFront ? `${card.color}_${card.value}` : 'back';
    const mesh = new THREE.Mesh(getCardGeometry(key), singleMat);
    mesh.scale.copy(scaleVec);
    return mesh;
  }

  function dispose() {
    for (const g of geoCache.values()) g.dispose();
    geoCache.clear();
    singleMat.dispose();
    atlasTex.dispose();
  }

  return {
    makeCardMesh,
    getBackGeometry: () => getCardGeometry('back'),
    getBackMaterials: () => singleMat,
    dispose
  };
}
