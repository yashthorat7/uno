import * as THREE from 'three';

function makeCanvas(w, h, fn) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(c.getContext('2d'), w, h);
  return c;
}

function makeTexture(canvas, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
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

export function createOakFloorTexture() {
  const tex = makeTexture(
    makeCanvas(512, 512, (ctx) => {
      ctx.scale(2, 2);
      ctx.fillStyle = '#472f1f';
      ctx.fillRect(0, 0, 256, 256);

      const shades = ['#523624', '#462d1d', '#593b27', '#4c3221'];
      for (let r = 0; r < 8; r++) {
        const y = r * 32;
        ctx.fillStyle = shades[r % 4];
        ctx.fillRect(0, y, 256, 31);
        ctx.fillStyle = 'rgba(20, 10, 4, 0.18)';
        for (let g = 0; g < 4; g++) ctx.fillRect(0, y + 4 + g * 6, 256, 1.4);
        ctx.fillStyle = '#29170c';
        ctx.fillRect(0, y + 31, 256, 1);
        ctx.fillRect(((r * 93 + 45) % 210) + 22, y, 1.5, 32);
      }
    })
  );
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.anisotropy = 4;
  return tex;
}

export function createCreativeRugTexture() {
  const tex = makeTexture(
    makeCanvas(1024, 1024, (ctx) => {
      const cx = 512;
      const cy = 512;
      const step = Math.PI / 6;
      ctx.fillStyle = '#e5d7c1';
      ctx.fillRect(0, 0, 1024, 1024);

      for (let i = 0; i < 12; i++) {
        const a0 = i * step - Math.PI / 2;
        const a1 = a0 + step;
        const am = (a0 + a1) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 476, a0, a1);
        ctx.closePath();
        ctx.clip();

        if (i % 2 === 0) {
          ctx.fillStyle = i % 4 === 0 ? '#b95a3f' : '#cf9545';
          ctx.fillRect(0, 0, 1024, 1024);
          const chevrons = [
            [430, '#e8dac4'],
            [365, i % 4 === 0 ? '#d49b48' : '#4d6e62'],
            [302, '#e8dac4'],
            [244, i % 4 === 0 ? '#4d6e62' : '#b95a3f'],
            [194, '#e8dac4']
          ];
          for (const [r, c] of chevrons) {
            drawPolygon(
              ctx,
              [
                [cx + Math.cos(a0) * (r - 22), cy + Math.sin(a0) * (r - 22)],
                [cx + Math.cos(am) * (r + 36), cy + Math.sin(am) * (r + 36)],
                [cx + Math.cos(a1) * (r - 22), cy + Math.sin(a1) * (r - 22)],
                [cx + Math.cos(a1) * (r - 58), cy + Math.sin(a1) * (r - 58)],
                [cx + Math.cos(am) * r, cy + Math.sin(am) * r],
                [cx + Math.cos(a0) * (r - 58), cy + Math.sin(a0) * (r - 58)]
              ],
              c
            );
          }
        } else {
          ctx.fillStyle = i % 4 === 1 ? '#4b6c60' : '#3d5963';
          ctx.fillRect(0, 0, 1024, 1024);
          const aL = am - step * 0.36;
          const aR = am + step * 0.36;
          drawPolygon(
            ctx,
            [
              [cx + Math.cos(am) * 456, cy + Math.sin(am) * 456],
              [cx + Math.cos(aR) * 326, cy + Math.sin(aR) * 326],
              [cx + Math.cos(am) * 188, cy + Math.sin(am) * 188],
              [cx + Math.cos(aL) * 326, cy + Math.sin(aL) * 326]
            ],
            '#e8dac4'
          );
          ctx.beginPath();
          ctx.arc(cx + Math.cos(am) * 326, cy + Math.sin(am) * 326, 22, 0, Math.PI * 2);
          ctx.fillStyle = '#d49a45';
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.strokeStyle = '#e5d7c1';
      ctx.lineWidth = 8;
      for (let i = 0; i < 12; i++) {
        const a = i * step - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 148, cy + Math.sin(a) * 148);
        ctx.lineTo(cx + Math.cos(a) * 476, cy + Math.sin(a) * 476);
        ctx.stroke();
      }

      drawPolygon(
        ctx,
        Array.from({ length: 24 }, (_, i) => {
          const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
          const r = i % 2 ? 146 : 182;
          return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
        }),
        '#ece0cc',
        '#b95a3f',
        6
      );

      ctx.beginPath();
      ctx.arc(cx, cy, 494, 0, Math.PI * 2);
      ctx.strokeStyle = '#9e4e38';
      ctx.lineWidth = 26;
      ctx.stroke();
    })
  );
  tex.anisotropy = 4;
  return tex;
}

export function createArtPrintTexture(variant) {
  return makeTexture(
    makeCanvas(192, 256, (ctx) => {
      if (variant === 0) {
        ctx.fillStyle = '#efe5d5';
        ctx.fillRect(0, 0, 192, 256);
        drawPolygon(ctx, [[26, 214], [96, 110], [166, 214]], '#c85e40');
        drawPolygon(ctx, [[78, 214], [130, 144], [176, 214]], '#9c432b');
        ctx.fillStyle = '#f3c55c';
        ctx.beginPath();
        ctx.arc(96, 76, 26, 0, Math.PI * 2);
        ctx.fill();
      } else if (variant === 1) {
        ctx.fillStyle = '#243242';
        ctx.fillRect(0, 0, 192, 256);
        ctx.fillStyle = '#f4dba5';
        ctx.beginPath();
        ctx.arc(102, 82, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#243242';
        ctx.beginPath();
        ctx.arc(118, 74, 28, 0, Math.PI * 2);
        ctx.fill();
        drawPolygon(
          ctx,
          [[0, 206], [68, 146], [136, 194], [192, 168], [192, 256], [0, 256]],
          '#5d8270'
        );
        drawPolygon(
          ctx,
          [[0, 224], [114, 184], [192, 220], [192, 256], [0, 256]],
          '#c0684a'
        );
      } else {
        ctx.fillStyle = '#e9dec9';
        ctx.fillRect(0, 0, 192, 256);
        ctx.fillStyle = '#4c7063';
        ctx.beginPath();
        ctx.arc(96, 136, 54, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#d47c4a';
        ctx.beginPath();
        ctx.arc(96, 136, 54, 0, Math.PI);
        ctx.fill();
        ctx.fillStyle = '#243242';
        ctx.fillRect(58, 132, 76, 8);
      }
    })
  );
}

export function createRadialGlowTexture(stops, srgb = true) {
  return makeTexture(
    makeCanvas(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 63);
      for (const [offset, col] of stops) g.addColorStop(offset, col);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }),
    srgb
  );
}

export function createWarmGlowTexture() {
  return createRadialGlowTexture([
    [0, 'rgba(255, 228, 172, 0.95)'],
    [0.35, 'rgba(255, 186, 104, 0.4)'],
    [0.75, 'rgba(255, 144, 68, 0.1)'],
    [1, 'rgba(255, 130, 56, 0)']
  ]);
}

export function createMoonHazeTexture() {
  return makeTexture(
    makeCanvas(256, 256, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 256, 0);
      grad.addColorStop(0, 'rgba(190, 222, 255, 0.92)');
      grad.addColorStop(0.32, 'rgba(150, 196, 255, 0.48)');
      grad.addColorStop(0.72, 'rgba(122, 178, 255, 0.16)');
      grad.addColorStop(1, 'rgba(110, 168, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      // fade edges so haze beams stay soft
      ctx.globalCompositeOperation = 'destination-in';
      const vMask = ctx.createLinearGradient(0, 0, 0, 256);
      vMask.addColorStop(0, 'rgba(0,0,0,0)');
      vMask.addColorStop(0.22, 'rgba(0,0,0,1)');
      vMask.addColorStop(0.78, 'rgba(0,0,0,1)');
      vMask.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = vMask;
      ctx.fillRect(0, 0, 256, 256);
    })
  );
}

export function createSparkTexture() {
  return createRadialGlowTexture([
    [0, 'rgba(255, 255, 255, 1)'],
    [0.35, 'rgba(255, 255, 255, 0.55)'],
    [1, 'rgba(255, 255, 255, 0)']
  ]);
}
