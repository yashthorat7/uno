import * as THREE from 'three';
import { UNO_COLORS, UNO_HEX } from '@uno/shared';

const COLS = 8;
const ROWS = 7;
const CELL_W = 256;
const CELL_H = 384;

const CARD_W = 0.265;
const CARD_H = 0.39;
const CARD_D = 0.0024;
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
  ctx.lineWidth = r * 0.28;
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
    ctx.beginPath();
    ctx.moveTo(-26, -12);
    ctx.lineTo(10, -12);
    ctx.lineTo(10, -25);
    ctx.lineTo(32, -5);
    ctx.lineTo(10, 15);
    ctx.lineTo(10, 2);
    ctx.lineTo(-26, 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
  ctx.restore();
}

function drawMiniCardFan(ctx, colors) {
  const offsets = [
    [-20, 10, -0.22, colors[0]],
    [-7, -6, -0.07, colors[1]],
    [7, 6, 0.08, colors[2]],
    [20, -10, 0.22, colors[3]]
  ];
  for (const [ox, oy, rot, col] of offsets) {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(rot);
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, -18, -26, 36, 52, 6);
    ctx.fill();
    ctx.fillStyle = col;
    roundRect(ctx, -14, -22, 28, 44, 4);
    ctx.fill();
    ctx.restore();
  }
}

function drawCardCell(ctx, ox, oy, key) {
  ctx.save();
  ctx.translate(ox, oy);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 256, 384);
  const pad = 14;

  if (key === 'back') {
    ctx.fillStyle = '#18151E';
    roundRect(ctx, pad, pad, 256 - pad * 2, 384 - pad * 2, 22);
    ctx.fill();

    ctx.save();
    ctx.translate(128, 192);
    ctx.rotate(-0.36);
    ctx.fillStyle = '#E53935';
    ctx.beginPath();
    ctx.ellipse(0, 0, 82, 128, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();
    ctx.rotate(0.18);
    ctx.font = `900 58px ${CARD_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 11;
    ctx.strokeStyle = '#16121A';
    ctx.strokeText('UNO', 2, 4);
    ctx.fillStyle = '#FFD54F';
    ctx.fillText('UNO', 0, 0);
    ctx.restore();
    ctx.restore();
    return;
  }

  const [color, val] = key.split('_');
  const bg = UNO_HEX[color] || '#18151E';
  ctx.fillStyle = bg;
  roundRect(ctx, pad, pad, 256 - pad * 2, 384 - pad * 2, 22);
  ctx.fill();

  ctx.save();
  ctx.translate(128, 192);
  ctx.rotate(-0.36);
  if (color === 'wild') {
    const qCols = [UNO_HEX.red, UNO_HEX.blue, UNO_HEX.yellow, UNO_HEX.green];
    for (let q = 0; q < 4; q++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.ellipse(0, 0, 78, 120, 0, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
      ctx.closePath();
      ctx.fillStyle = qCols[q];
      ctx.fill();
    }
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(0, 0, 78, 120, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(0, 0, 76, 118, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 82, 124, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(128, 192);
  if (val === 'skip') {
    drawSkipIcon(ctx, 42, bg);
  } else if (val === 'reverse') {
    drawReverseIcon(ctx, 1.35, bg);
  } else if (val === 'wild4') {
    drawMiniCardFan(ctx, [UNO_HEX.red, UNO_HEX.blue, UNO_HEX.yellow, UNO_HEX.green]);
  } else if (val === '+2') {
    drawMiniCardFan(ctx, [bg, bg, bg, bg].slice(0, 2).concat([bg, bg]));
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 9;
    ctx.font = `900 62px ${CARD_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText('+2', 0, 2);
    ctx.fillText('+2', 0, 0);
  } else if (val !== 'wild') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 120px ${CARD_FONT}`;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillText(val, 4, 6);
    ctx.fillStyle = bg;
    ctx.fillText(val, 0, 0);
    if (val === '6' || val === '9') {
      ctx.fillRect(-26, 58, 52, 9);
    }
  }
  ctx.restore();

  const corner =
    val === 'skip'
      ? '⊘'
      : val === 'reverse'
        ? '⇄'
        : val === 'wild'
          ? 'W'
          : val === 'wild4'
            ? '+4'
            : val;

  ctx.font = `900 40px ${CARD_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 5;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.strokeText(corner, 24, 22);
  ctx.fillText(corner, 24, 22);

  ctx.save();
  ctx.translate(232, 362);
  ctx.rotate(Math.PI);
  ctx.strokeText(corner, 0, 0);
  ctx.fillText(corner, 0, 0);
  ctx.restore();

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

  // fill unused cell 55 with card-edge paper color so edge faces share the single atlas material
  const edgeCell = 55;
  ctx.fillStyle = '#f4efe8';
  ctx.fillRect((edgeCell % COLS) * CELL_W, Math.floor(edgeCell / COLS) * CELL_H, CELL_W, CELL_H);

  const atlasTex = new THREE.CanvasTexture(canvas);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.anisotropy = anisotropy;
  atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
  atlasTex.magFilter = THREE.LinearFilter;

  const singleMat = new THREE.MeshLambertMaterial({
    map: atlasTex,
    emissive: 0x151110,
    emissiveIntensity: 0.23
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
