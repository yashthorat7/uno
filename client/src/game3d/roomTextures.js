import * as THREE from 'three';

export function createOakFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#40291b';
  ctx.fillRect(0, 0, 256, 256);

  const shades = ['#482e1e', '#3d2618', '#4f3322', '#432b1c'];
  for (let r = 0; r < 8; r++) {
    const y = r * 32;
    ctx.fillStyle = shades[r % 4];
    ctx.fillRect(0, y, 256, 31);
    ctx.fillStyle = 'rgba(18, 9, 3, 0.22)';
    for (let g = 0; g < 4; g++) ctx.fillRect(0, y + 4 + g * 6, 256, 1.5);
    ctx.fillStyle = '#24140b';
    ctx.fillRect(0, y + 31, 256, 1);
    ctx.fillRect(((r * 93 + 45) % 210) + 22, y, 1.5, 32);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = 4;
  return tex;
}

function drawPolygon(ctx, pts, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function createCreativeRugTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');
  const cx = 512;
  const cy = 512;
  const outerR = 508;

  ctx.fillStyle = '#dfd0b8';
  ctx.fillRect(0, 0, 1024, 1024);

  const sectors = 12;
  const step = (Math.PI * 2) / sectors;
  const innerR = 148;
  const rimR = 476;

  // radial geometric quilt sectors replace repetitive concentric circle rings
  for (let i = 0; i < sectors; i++) {
    const a0 = i * step - Math.PI / 2;
    const a1 = a0 + step;
    const amid = (a0 + a1) * 0.5;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, rimR, a0, a1);
    ctx.closePath();
    ctx.clip();

    if (i % 2 === 0) {
      ctx.fillStyle = i % 4 === 0 ? '#b4563d' : '#ca8f42';
      ctx.fillRect(0, 0, 1024, 1024);

      const chevrons = [
        [430, '#e5d6be'],
        [365, i % 4 === 0 ? '#d29845' : '#4a685d'],
        [302, '#e5d6be'],
        [244, i % 4 === 0 ? '#4a685d' : '#b4563d'],
        [194, '#e5d6be']
      ];
      for (const [r, col] of chevrons) {
        drawPolygon(
          ctx,
          [
            [cx + Math.cos(a0) * (r - 22), cy + Math.sin(a0) * (r - 22)],
            [cx + Math.cos(amid) * (r + 36), cy + Math.sin(amid) * (r + 36)],
            [cx + Math.cos(a1) * (r - 22), cy + Math.sin(a1) * (r - 22)],
            [cx + Math.cos(a1) * (r - 58), cy + Math.sin(a1) * (r - 58)],
            [cx + Math.cos(amid) * r, cy + Math.sin(amid) * r],
            [cx + Math.cos(a0) * (r - 58), cy + Math.sin(a0) * (r - 58)]
          ],
          col
        );
      }
    } else {
      const darkTile = i % 4 === 1 ? '#48675c' : '#3a545d';
      const accentTile = i % 4 === 1 ? '#3a545d' : '#48675c';
      ctx.fillStyle = darkTile;
      ctx.fillRect(0, 0, 1024, 1024);

      // kite diamond mosaic & stylized botanical leaf
      const dMid = 326;
      const dIn = 188;
      const dOut = 456;
      const aL = amid - step * 0.36;
      const aR = amid + step * 0.36;
      drawPolygon(
        ctx,
        [
          [cx + Math.cos(amid) * dOut, cy + Math.sin(amid) * dOut],
          [cx + Math.cos(aR) * dMid, cy + Math.sin(aR) * dMid],
          [cx + Math.cos(amid) * dIn, cy + Math.sin(amid) * dIn],
          [cx + Math.cos(aL) * dMid, cy + Math.sin(aL) * dMid]
        ],
        '#e5d6be'
      );
      drawPolygon(
        ctx,
        [
          [cx + Math.cos(amid) * (dOut - 38), cy + Math.sin(amid) * (dOut - 38)],
          [cx + Math.cos(amid + step * 0.2) * dMid, cy + Math.sin(amid + step * 0.2) * dMid],
          [cx + Math.cos(amid) * (dIn + 38), cy + Math.sin(amid) * (dIn + 38)],
          [cx + Math.cos(amid - step * 0.2) * dMid, cy + Math.sin(amid - step * 0.2) * dMid]
        ],
        accentTile
      );

      ctx.beginPath();
      ctx.arc(cx + Math.cos(amid) * dMid, cy + Math.sin(amid) * dMid, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#d49a45';
      ctx.fill();
    }

    ctx.restore();
  }

  // stitched divider seams between radial wedges
  ctx.strokeStyle = '#dfd0b8';
  ctx.lineWidth = 8;
  for (let i = 0; i < sectors; i++) {
    const a = i * step - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
    ctx.lineTo(cx + Math.cos(a) * rimR, cy + Math.sin(a) * rimR);
    ctx.stroke();
  }

  // calm 12-point faceted star medallion in center so uno piles & active ring read cleanly
  const starPts = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 182 : 146;
    starPts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  drawPolygon(ctx, starPts, '#e8dac4', '#b4563d', 6);

  // subtle geometric compass corners around center edge (inside card ring clear zone)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    drawPolygon(
      ctx,
      [
        [cx + Math.cos(a) * 164, cy + Math.sin(a) * 164],
        [cx + Math.cos(a + 0.09) * 144, cy + Math.sin(a + 0.09) * 144],
        [cx + Math.cos(a) * 126, cy + Math.sin(a) * 126],
        [cx + Math.cos(a - 0.09) * 144, cy + Math.sin(a - 0.09) * 144]
      ],
      i % 2 === 0 ? '#4a685d' : '#c98e42'
    );
  }

  // clean single hemmed outer trim with dashed blanket stitch
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 14, 0, Math.PI * 2);
  ctx.strokeStyle = '#9e4e38';
  ctx.lineWidth = 26;
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([12, 14]);
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 14, 0, Math.PI * 2);
  ctx.strokeStyle = '#e8dac4';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // subtle cross-hatch linen weave across the whole rug
  ctx.strokeStyle = 'rgba(48, 28, 16, 0.045)';
  ctx.lineWidth = 2;
  for (let p = 0; p < 1024; p += 8) {
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createArtPrintTexture(variant) {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 256;
  const ctx = c.getContext('2d');

  if (variant === 0) {
    ctx.fillStyle = '#eae0cf';
    ctx.fillRect(0, 0, 192, 256);
    ctx.fillStyle = '#c45b3e';
    drawPolygon(
      ctx,
      [
        [34, 212],
        [96, 118],
        [158, 212]
      ],
      '#c45b3e'
    );
    drawPolygon(
      ctx,
      [
        [72, 212],
        [124, 146],
        [170, 212]
      ],
      '#9b422b'
    );
    ctx.fillStyle = '#f2c15a';
    ctx.beginPath();
    ctx.arc(96, 78, 26, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#25313e';
    ctx.fillRect(0, 0, 192, 256);
    ctx.fillStyle = '#f3d9a4';
    ctx.beginPath();
    ctx.arc(102, 82, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#25313e';
    ctx.beginPath();
    ctx.arc(118, 74, 28, 0, Math.PI * 2);
    ctx.fill();
    drawPolygon(
      ctx,
      [
        [0, 206],
        [68, 146],
        [136, 194],
        [192, 168],
        [192, 256],
        [0, 256]
      ],
      '#5b7d6c'
    );
    drawPolygon(
      ctx,
      [
        [0, 224],
        [114, 184],
        [192, 220],
        [192, 256],
        [0, 256]
      ],
      '#b96548'
    );
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMirrorGlassTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 128, 128);
  g.addColorStop(0, '#a6c4db');
  g.addColorStop(0.45, '#7e99ab');
  g.addColorStop(1, '#586978');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(255, 245, 226, 0.32)';
  drawPolygon(
    ctx,
    [
      [18, 0],
      [48, 0],
      [0, 74],
      [0, 42]
    ],
    'rgba(255, 245, 226, 0.34)'
  );
  drawPolygon(
    ctx,
    [
      [62, 0],
      [76, 0],
      [0, 114],
      [0, 96]
    ],
    'rgba(255, 245, 226, 0.18)'
  );

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWarmGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 224, 166, 0.95)');
  g.addColorStop(0.35, 'rgba(255, 188, 108, 0.42)');
  g.addColorStop(0.75, 'rgba(255, 150, 72, 0.10)');
  g.addColorStop(1, 'rgba(255, 140, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
