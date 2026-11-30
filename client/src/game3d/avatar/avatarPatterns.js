import * as THREE from 'three';

const CANVAS_CACHE = new Map();

function shadeHex(hex, factor) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}

function drawPolygon(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function paintSpiderMask(ctx, size, baseHex) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // center web hub sits near nose bridge (u=0.5, v from bottom=0.41 => y=0.59)
  const cx = size * 0.5;
  const cy = size * 0.59;
  ctx.strokeStyle = '#14151D';
  ctx.lineWidth = 2.4;

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * size * 0.8, cy + Math.sin(a) * size * 0.8);
    ctx.stroke();
  }

  for (const r of [0.11, 0.21, 0.32, 0.44, 0.58]) {
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rad = r * size * (i % 2 === 0 ? 1 : 0.94);
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // bold angular white comic lenses aligned to eye centers (u=0.5 +- 0.144, y=0.49)
  const eyeY = size * 0.5;
  for (const side of [-1, 1]) {
    const ex = cx + side * size * 0.155;
    const pts = [
      [ex - side * size * 0.078, eyeY + size * 0.024],
      [ex - side * size * 0.015, eyeY - size * 0.068],
      [ex + side * size * 0.105, eyeY - size * 0.092],
      [ex + side * size * 0.082, eyeY + size * 0.048],
      [ex - side * size * 0.025, eyeY + size * 0.062]
    ];
    drawPolygon(ctx, pts);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#14151D';
    ctx.stroke();
  }
}

function paintLuchadorMask(ctx, size, baseHex) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const accent = baseHex.toUpperCase() === '#E59F1F' ? '#EAE6DD' : '#F4C430';
  const cx = size * 0.5;

  // forehead flame / crown stripes
  ctx.fillStyle = accent;
  drawPolygon(ctx, [
    [cx, size * 0.12],
    [cx + size * 0.065, size * 0.28],
    [cx + size * 0.14, size * 0.2],
    [cx + size * 0.095, size * 0.37],
    [cx, size * 0.34],
    [cx - size * 0.095, size * 0.37],
    [cx - size * 0.14, size * 0.2],
    [cx - size * 0.065, size * 0.28]
  ]);
  ctx.fill();

  // eye trims & dark eye masks
  const eyeY = size * 0.48;
  for (const side of [-1, 1]) {
    const ex = cx + side * size * 0.15;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, size * 0.088, size * 0.064, side * -0.18, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, size * 0.06, size * 0.042, side * -0.18, 0, Math.PI * 2);
    ctx.fillStyle = '#181A24';
    ctx.fill();
  }

  // mouth band trim
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(cx, size * 0.72, size * 0.115, size * 0.048, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#181A24';
  ctx.beginPath();
  ctx.ellipse(cx, size * 0.72, size * 0.08, size * 0.028, 0, 0, Math.PI * 2);
  ctx.fill();
}

function paintKitsuneMask(ctx, size, accentHex) {
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  ctx.fillStyle = accentHex;

  // forehead diamond
  drawPolygon(ctx, [
    [cx, size * 0.16],
    [cx + size * 0.055, size * 0.25],
    [cx, size * 0.34],
    [cx - size * 0.055, size * 0.25]
  ]);
  ctx.fill();

  // whisker & cheek flame markings + slanted fox eye slits
  const eyeY = size * 0.48;
  for (const side of [-1, 1]) {
    const ex = cx + side * size * 0.155;
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - side * size * 0.04, eyeY - size * 0.045);
    ctx.lineTo(ex + side * size * 0.11, eyeY - size * 0.095);
    ctx.stroke();

    ctx.fillStyle = '#181A24';
    drawPolygon(ctx, [
      [ex - side * size * 0.07, eyeY + size * 0.015],
      [ex + side * size * 0.08, eyeY - size * 0.045],
      [ex + side * size * 0.05, eyeY + size * 0.025]
    ]);
    ctx.fill();

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 5;
    for (let k = 0; k < 2; k++) {
      const y = size * (0.63 + k * 0.055);
      ctx.beginPath();
      ctx.moveTo(cx + side * size * 0.14, y);
      ctx.lineTo(cx + side * size * 0.29, y - size * 0.025);
      ctx.stroke();
    }
  }
}

function paintBoxers(ctx, size, baseHex) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const dotCol = baseHex.toUpperCase() === '#EAE6DD' ? '#DC3535' : '#FFFDF8';
  ctx.fillStyle = dotCol;
  const step = size / 4;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = (col + (row % 2 === 0 ? 0.25 : 0.75)) * step;
      const y = (row + 0.5) * step;
      ctx.beginPath();
      ctx.arc(x, y, size * 0.052, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintPajama(ctx, size, baseHex) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  const col = new THREE.Color(baseHex);
  const lum = col.r * 0.299 + col.g * 0.587 + col.b * 0.114;
  ctx.fillStyle = lum < 0.42 ? '#EAE6DD' : shadeHex(baseHex, 0.52);
  const count = 10;
  const w = size / count;
  for (let i = 0; i < count; i += 2) {
    ctx.fillRect(i * w, 0, w * 0.36, size);
  }
}

function paintHawaiian(ctx, size, baseHex) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  const leaf = shadeHex(baseHex, 0.68);
  const petal = baseHex.toUpperCase() === '#E59F1F' ? '#FFFDF8' : '#FFE066';
  const spots = [
    [0.14, 0.16],
    [0.48, 0.14],
    [0.82, 0.18],
    [0.30, 0.46],
    [0.66, 0.44],
    [0.14, 0.74],
    [0.48, 0.78],
    [0.82, 0.72]
  ];
  for (const [fx, fy] of spots) {
    const x = fx * size;
    const y = fy * size;
    ctx.fillStyle = leaf;
    ctx.beginPath();
    ctx.ellipse(x + 7, y + 6, 8, 3.5, 0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = petal;
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.arc(x, y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintSuperhero(ctx, size, baseHex) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const col = new THREE.Color(baseHex);
  const lum = col.r * 0.299 + col.g * 0.587 + col.b * 0.114;
  const trim = lum < 0.2 ? shadeHex(baseHex, 1.8) : shadeHex(baseHex, 0.65);
  const cx = size * 0.5;

  // spandex chest V-panel seams
  ctx.strokeStyle = trim;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.26, size * 0.08);
  ctx.lineTo(cx, size * 0.46);
  ctx.lineTo(cx + size * 0.26, size * 0.08);
  ctx.stroke();

  // side rib athletic contour lines
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * size * 0.24, size * 0.22);
    ctx.quadraticCurveTo(cx + side * size * 0.16, size * 0.52, cx + side * size * 0.22, size * 0.78);
    ctx.stroke();
  }

  // gold/crimson hero chest shield emblem (front torso center u=0.5? wait: Lathe phiStart=PI puts +Z at u=0.5!)
  const ey = size * 0.36;
  drawPolygon(ctx, [
    [cx - size * 0.085, ey - size * 0.055],
    [cx + size * 0.085, ey - size * 0.055],
    [cx + size * 0.105, ey - size * 0.01],
    [cx, ey + size * 0.095],
    [cx - size * 0.105, ey - size * 0.01]
  ]);
  ctx.fillStyle = '#FFCC00';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#181A24';
  ctx.stroke();

  // utility belt band near waist (Lathe v=0.18..0.28 => canvas y=0.72..0.82)
  ctx.fillStyle = '#E59F1F';
  ctx.fillRect(0, size * 0.76, size, size * 0.085);
  ctx.strokeStyle = '#181A24';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(0, size * 0.76, size, size * 0.085);
}

function getPatternCanvas(kind, hexColor) {
  const key = `${kind}|${hexColor}`;
  if (CANVAS_CACHE.has(key)) return CANVAS_CACHE.get(key);

  const size = kind.includes('Mask') || kind === 'superhero' ? 256 : 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (kind === 'spiderMask') paintSpiderMask(ctx, size, hexColor);
  else if (kind === 'luchadorMask') paintLuchadorMask(ctx, size, hexColor);
  else if (kind === 'kitsuneMask') paintKitsuneMask(ctx, size, hexColor);
  else if (kind === 'boxers') paintBoxers(ctx, size, hexColor);
  else if (kind === 'pajama') paintPajama(ctx, size, hexColor);
  else if (kind === 'hawaiian') paintHawaiian(ctx, size, hexColor);
  else if (kind === 'superhero') paintSuperhero(ctx, size, hexColor);

  CANVAS_CACHE.set(key, canvas);
  return canvas;
}

export function createPatternMaterial(kind, cssHex, dim = 1, side = THREE.FrontSide) {
  if (typeof document === 'undefined') {
    const color = new THREE.Color(cssHex).multiplyScalar(dim);
    return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02, side });
  }
  const canvas = getPatternCanvas(kind, cssHex);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;

  const tint = new THREE.Color(0xffffff).multiplyScalar(dim);
  return new THREE.MeshStandardMaterial({
    map: tex,
    color: tint,
    roughness: 0.78,
    metalness: 0.02,
    side
  });
}
