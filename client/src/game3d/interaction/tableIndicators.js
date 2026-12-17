import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { UNO_HEX } from '@uno/shared';
import {
  ID_QUAT,
  SCALE_TABLE,
  tmpColorA,
  tmpColorB,
  tmpE1,
  tmpM4,
  tmpQ1,
  tmpScale,
  tmpV1
} from '../core/scratch.js';
import { PILE_Z } from '../room/seatingLayout.js';

const RING_IN = 0.372;
const RING_OUT = 0.444;
const RING_MID = (RING_IN + RING_OUT) / 2;
const DOT_COUNT = 6;
const TURN_HOLD_SEC = 0.24;
const TURN_SMOOTH_RATE = 7.5;
const TURN_MAX_RAD_PER_SEC = 4.2;
const POINTER_THRESHOLD = 0.005;
const CHEST_BADGE_DURATION_SEC = 5;
const UNO_POPUP_DELAY_SEC = 1.4;
const BADGE_DURATION_BY_KIND = Object.freeze({
  uno: CHEST_BADGE_DURATION_SEC,
  wild: CHEST_BADGE_DURATION_SEC,
  caught: CHEST_BADGE_DURATION_SEC,
  twin: CHEST_BADGE_DURATION_SEC,
  quad: CHEST_BADGE_DURATION_SEC,
  name: CHEST_BADGE_DURATION_SEC
});

const texCache = new Map();

function createStickerCanvas(drawFn) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.scale?.(256 / 112, 128 / 50);
  drawFn(ctx);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawPolygonPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo?.(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeVerticalGrad(ctx, y0, y1, topCol, botCol) {
  if (typeof ctx.createLinearGradient !== 'function') return topCol;
  const gr = ctx.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, topCol);
  gr.addColorStop(1, botCol);
  return gr;
}

function getStickerTexture(kind = 'uno') {
  const key = `head_sticker_${kind}`;
  if (texCache.has(key)) return texCache.get(key);
  const tex = createStickerCanvas((ctx) => {
    if (kind === 'twin' || kind === 'quad') {
      const isQuad = kind === 'quad';
      const label = isQuad ? 'QUAD' : 'TWIN';
      const topCol = isQuad ? '#26C6DA' : '#42A5F5';
      const botCol = isQuad ? '#00838F' : '#1565C0';

      ctx.save();
      ctx.translate(50, 21);
      ctx.rotate((-8 * Math.PI) / 180);
      drawRoundedRectPath(ctx, -37, -15, 74, 30, 9);
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(61, 28);
      ctx.rotate((4.5 * Math.PI) / 180);
      drawRoundedRectPath(ctx, -37.5, -15, 75, 30, 9);
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(50, 21);
      ctx.rotate((-8 * Math.PI) / 180);
      drawRoundedRectPath(ctx, -37, -15, 74, 30, 9);
      ctx.fillStyle = topCol;
      ctx.fill();
      ctx.lineWidth = 2.3;
      ctx.strokeStyle = '#1E202B';
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(61, 28);
      ctx.rotate((4.5 * Math.PI) / 180);
      drawRoundedRectPath(ctx, -37.5, -15, 75, 30, 9);
      ctx.fillStyle = makeVerticalGrad(ctx, -15, 15, topCol, botCol);
      ctx.fill();
      ctx.lineWidth = 2.3;
      ctx.strokeStyle = '#1E202B';
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(57, 29);
      ctx.rotate((-2 * Math.PI) / 180);
      ctx.font = 'italic 900 20px "Archivo", "Fredoka", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4.4;
      ctx.strokeStyle = '#1E202B';
      ctx.strokeText(label, 1.5, 1.8);
      ctx.lineWidth = 2.6;
      ctx.strokeText(label, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, 0, 0);
      ctx.restore();

      drawPolygonPath(ctx, [
        [95, 4],
        [90.5, 11.5],
        [95, 11.5],
        [92.5, 18.5],
        [101, 10],
        [96.5, 10]
      ]);
      ctx.fillStyle = '#FFE047';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#1E202B';
      ctx.stroke();
    } else if (kind === 'caught') {
      const pts = [
        [9, 12],
        [28, 9],
        [38, 4],
        [54, 9],
        [71, 4],
        [81, 10],
        [103, 8],
        [96, 20],
        [106, 30],
        [92, 37],
        [96, 46],
        [74, 41],
        [58, 47],
        [43, 41],
        [22, 46],
        [25, 36],
        [7, 31],
        [16, 22]
      ];
      ctx.save();
      ctx.translate(56, 25);
      ctx.rotate((2.5 * Math.PI) / 180);
      ctx.translate(-56, -25);
      drawPolygonPath(ctx, pts);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.fillStyle = makeVerticalGrad(ctx, 4, 47, '#FFEE58', '#FF9800');
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#1E202B';
      ctx.stroke();
      ctx.font = 'italic 900 15.5px "Archivo", "Fredoka", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#1E202B';
      ctx.strokeText('CAUGHT!', 56.5, 27.5);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeText('CAUGHT!', 55.5, 25.8);
      ctx.fillStyle = '#E53935';
      ctx.fillText('CAUGHT!', 55.5, 25.8);
      ctx.restore();
    } else {
      const pts = [
        [15, 12],
        [33, 9],
        [45, 4],
        [58, 9],
        [75, 5],
        [84, 12],
        [102, 12],
        [96, 24],
        [103, 36],
        [87, 40],
        [78, 46],
        [61, 41],
        [45, 46],
        [33, 40],
        [14, 41],
        [18, 29],
        [9, 21]
      ];
      ctx.save();
      ctx.translate(56, 25);
      ctx.rotate((-3.5 * Math.PI) / 180);
      ctx.translate(-56, -25);
      drawPolygonPath(ctx, pts);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.fillStyle = makeVerticalGrad(ctx, 4, 46, '#FF4742', '#C62828');
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#1E202B';
      ctx.stroke();

      ctx.font = 'italic 900 22.5px "Archivo", "Fredoka", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.6;
      ctx.strokeStyle = '#1E202B';
      ctx.strokeText('UNO!', 57, 27.5);
      ctx.lineWidth = 2.8;
      ctx.strokeText('UNO!', 55.2, 25.5);
      ctx.fillStyle = makeVerticalGrad(ctx, 15, 35, '#FFF066', '#F59E0B');
      ctx.fillText('UNO!', 55.2, 25.5);

      drawPolygonPath(ctx, [
        [99, 5],
        [100.8, 9],
        [105, 10.8],
        [100.8, 12.6],
        [99, 16.5],
        [97.2, 12.6],
        [93, 10.8],
        [97.2, 9]
      ]);
      ctx.fillStyle = '#FFE047';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#1E202B';
      ctx.stroke();
      ctx.restore();
    }
  });
  texCache.set(key, tex);
  return tex;
}

function getNameBadgeTexture(name = 'Player') {
  const clean =
    String(name || 'Player')
      .trim()
      .slice(0, 14) || 'Player';
  const key = `name_badge_${clean}`;
  if (texCache.has(key)) return texCache.get(key);
  const tex = createStickerCanvas((ctx) => {
    drawRoundedRectPath(ctx, 6, 7, 100, 36, 17);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.fillStyle = makeVerticalGrad(ctx, 7, 43, '#2B2F42', '#171923');
    ctx.fill();
    ctx.lineWidth = 2.3;
    ctx.strokeStyle = '#1E202B';
    ctx.stroke();

    ctx.font = '700 15px "Fredoka", "Archivo", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(clean, 56, 25.5);
  });
  texCache.set(key, tex);
  return tex;
}

function getWildCircleTexture(color) {
  const key = `wild_min_${color}`;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const col = UNO_HEX[color] || UNO_HEX.red;

  ctx.beginPath();
  ctx.arc(64, 64, 42, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(64, 64, 38, 0, Math.PI * 2);
  ctx.fillStyle = col;
  ctx.fill();

  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

function createTurnRingGeometry() {
  const rTip = 0.017;
  const tipCY = 0.525;
  const baseAng = 0.18;
  const filletAng = 0.22;

  const shX = RING_OUT * Math.sin(baseAng);
  const shY = RING_OUT * Math.cos(baseAng);
  const dx = shX;
  const dy = shY - tipCY;
  const beta = Math.atan2(dy, dx) + Math.acos(rTip / Math.hypot(dx, dy));
  const tanX = rTip * Math.cos(beta);
  const tanY = tipCY + rTip * Math.sin(beta);

  const arcX = RING_OUT * Math.sin(filletAng);
  const arcY = RING_OUT * Math.cos(filletAng);
  const flankX = THREE.MathUtils.lerp(shX, tanX, 0.16);
  const flankY = THREE.MathUtils.lerp(shY, tanY, 0.16);

  const shape = new THREE.Shape();
  shape.moveTo(arcX, arcY);
  shape.quadraticCurveTo(shX, shY, flankX, flankY);
  shape.lineTo(tanX, tanY);
  shape.absarc(0, tipCY, rTip, beta, Math.PI - beta, false);
  shape.lineTo(-flankX, flankY);
  shape.quadraticCurveTo(-shX, shY, -arcX, arcY);
  shape.absarc(
    0,
    0,
    RING_OUT,
    Math.PI / 2 + filletAng,
    Math.PI * 2 + Math.PI / 2 - filletAng,
    false
  );

  const hole = new THREE.Path();
  hole.absarc(0, 0, RING_IN, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ShapeGeometry(shape, 48);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createSpinCirclesGeometry() {
  const raw = new THREE.CircleGeometry(0.0185, 18);
  const base = raw.index ? raw.toNonIndexed() : raw;
  if (base !== raw) raw.dispose();
  base.rotateX(-Math.PI / 2);

  const parts = [];
  for (let i = 0; i < DOT_COUNT; i++) {
    const a = (i / DOT_COUNT) * Math.PI * 2;
    const part = base.clone();
    tmpV1.set(Math.sin(a) * RING_MID, 0, Math.cos(a) * RING_MID);
    tmpE1.set(0, a, 0);
    tmpQ1.setFromEuler(tmpE1);
    tmpM4.compose(tmpV1, tmpQ1, SCALE_TABLE);
    part.applyMatrix4(tmpM4);
    parts.push(part);
  }
  base.dispose();

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

const TAU = Math.PI * 2;

function shortestAngleDiff(from, to) {
  let diff = ((to - from + Math.PI) % TAU) - Math.PI;
  if (diff < -Math.PI) diff += TAU;
  return diff;
}

function directionalAngleDiff(from, to, direction) {
  let diff = (to - from) % TAU;
  if (diff < 0) diff += TAU;
  if (direction < 0) return diff;
  return diff === 0 ? 0 : diff - TAU;
}

const SPEAK_VERT = `
attribute float aAlpha;
varying float vAlpha;
void main() {
  vAlpha = aAlpha;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

const SPEAK_FRAG = `
varying float vAlpha;
void main() {
  gl_FragColor = vec4(1.0, 1.0, 1.0, vAlpha);
}
`;

export function createTableIndicators(scene, wildGlowLight) {
  const dirRingGroup = new THREE.Group();
  dirRingGroup.position.set(0, 0.0075, PILE_Z);

  const ringMat = new THREE.MeshBasicMaterial({
    color: UNO_HEX.red,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false
  });
  const ringMesh = new THREE.Mesh(createTurnRingGeometry(), ringMat);
  ringMesh.renderOrder = 3;
  dirRingGroup.add(ringMesh);

  const trianglesGroup = new THREE.Group();
  trianglesGroup.position.set(0, 0.0025, 0);
  const triMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false
  });
  const triMesh = new THREE.Mesh(createSpinCirclesGeometry(), triMat);
  triMesh.renderOrder = 4;
  trianglesGroup.add(triMesh);
  dirRingGroup.add(trianglesGroup);

  const speakGeo = new THREE.RingGeometry(0.375, 0.445, 36);
  speakGeo.rotateX(-Math.PI / 2);
  const speakData = new Float32Array(20);
  const speakAttr = new THREE.InstancedBufferAttribute(speakData, 1);
  speakAttr.setUsage(THREE.DynamicDrawUsage);
  speakGeo.setAttribute('aAlpha', speakAttr);
  const speakMat = new THREE.ShaderMaterial({
    vertexShader: SPEAK_VERT,
    fragmentShader: SPEAK_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const speakRippleInst = new THREE.InstancedMesh(speakGeo, speakMat, 20);
  speakRippleInst.renderOrder = 2;
  speakRippleInst.frustumCulled = false;
  speakRippleInst.count = 0;
  speakRippleInst.visible = false;

  scene.add(dirRingGroup, speakRippleInst);

  let ringErrorSec = 0;
  let ringErrorDur = 1.5;
  let ringShakePhase = 0;
  let pointerAngle = 0;
  let queuedTargetAngle = 0;
  let holdRemainingSec = 0;
  let spinAngle = 0;
  let spinElapsed = 0;
  let spinDur = 0;
  let spinFrom = 0;
  let spinTo = 0;
  let wildOwnerId = null;
  let ringScale = 1;

  function snapPointerAngle(angle) {
    spinElapsed = 0;
    spinDur = 0;
    pointerAngle = Number.isFinite(angle) ? angle : 0;
    queuedTargetAngle = pointerAngle;
    holdRemainingSec = 0;
    dirRingGroup.rotation.y = pointerAngle;
  }

  function spinToStarter(targetAngle) {
    spinElapsed = 0;
    spinDur = 1.85;
    spinFrom = pointerAngle;
    queuedTargetAngle = Number.isFinite(targetAngle) ? targetAngle : 0;
    holdRemainingSec = 0;
    const diff = shortestAngleDiff(pointerAngle, targetAngle);
    spinTo = pointerAngle + diff - Math.PI * 2;
  }

  function setDeckScale(ds) {
    ringScale = 0.85 + 0.15 * ds;
    dirRingGroup.scale.setScalar(ringScale);
  }

  function triggerRedFlash(durationSec = 1.5) {
    ringErrorDur = Math.max(1.0, durationSec);
    ringErrorSec = ringErrorDur;
    ringShakePhase = 0;
  }

  function clearWildOrb(av) {
    av.wildTimerSec = 0;
    av.wildTargetAlpha = 0;
    av.wildAlpha = 0;
    if (av.wildOrb) {
      av.wildOrb.visible = false;
      av.wildOrb.material.opacity = 0;
      av.wildOrb.position.x = 0;
    }
    if (wildOwnerId === av.id) {
      wildOwnerId = null;
      if (wildGlowLight) wildGlowLight.intensity = 0;
    }
  }

  function clearStickerBadge(av) {
    av.unoDelaySec = 0;
    av.unoTimerSec = 0;
    av.unoAlpha = 0;
    if (av.unoBadge) {
      av.unoBadge.visible = false;
      av.unoBadge.material.opacity = 0;
      av.unoBadge.position.x = 0;
    }
  }

  function clearAllChestBadges(av) {
    const hadVisible = Boolean(
      (av.wildOrb?.visible && (av.wildAlpha || 0) > 0.01) ||
      (av.unoBadge?.visible && (av.unoAlpha || 0) > 0.01)
    );
    clearWildOrb(av);
    clearStickerBadge(av);
    av.pendingBadge = null;
    av.pendingBadgeDelaySec = 0;
    return hadVisible;
  }

  function setStickerBadge(av, tex, durationSec, delaySec = 0, immediate = false) {
    if (!av.unoBadge) return;
    av.unoBadge.material.map = tex;
    av.unoBadge.material.needsUpdate = true;
    av.unoDelaySec = delaySec;
    av.unoTimerSec = durationSec;
    av.unoBadge.position.x = 0;
    if (immediate) {
      av.unoAlpha = 1;
      av.unoBadge.visible = true;
      av.unoBadge.material.opacity = 1;
    }
  }

  function showWildOrb(avatars, playerId, color) {
    for (const av of avatars) clearWildOrb(av);
    const target = avatars.find((a) => a.id === playerId);
    if (!target || !target.wildOrb) {
      wildOwnerId = null;
      return;
    }
    clearStickerBadge(target);
    target.pendingBadge = null;
    target.pendingBadgeDelaySec = 0;
    target.wildOrb.material.map = getWildCircleTexture(color);
    target.wildOrb.material.needsUpdate = true;
    target.wildOrb.visible = true;
    target.wildOrb.position.x = 0;
    target.wildTimerSec = BADGE_DURATION_BY_KIND.wild;
    target.wildTargetAlpha = 1;
    wildOwnerId = playerId;
    wildGlowLight?.color?.set(UNO_HEX[color] || UNO_HEX.red);
  }

  function clearWildOrbs(avatars) {
    wildOwnerId = null;
    if (wildGlowLight) wildGlowLight.intensity = 0;
    for (const av of avatars) clearAllChestBadges(av);
  }

  function showUnoBadge(avatars, playerId, badgeType = 'uno', delaySec = UNO_POPUP_DELAY_SEC) {
    const target = avatars.find((a) => a.id === playerId);
    if (!target) return;
    target.pendingBadge = null;
    target.pendingBadgeDelaySec = 0;
    if (delaySec <= 0) clearWildOrb(target);
    const duration = BADGE_DURATION_BY_KIND[badgeType] ?? CHEST_BADGE_DURATION_SEC;
    setStickerBadge(target, getStickerTexture(badgeType), duration, delaySec, false);
  }

  function showNameBadge(avatars, playerId, name, durationSec = BADGE_DURATION_BY_KIND.name) {
    const target = avatars.find((a) => a.id === playerId);
    if (!target) return;
    const hadVisible = clearAllChestBadges(target);
    const tex = getNameBadgeTexture(name || target.name || 'Player');
    if (hadVisible) {
      // remove existing chest ui first, then pop name on next beat
      target.pendingBadge = { tex, durationSec };
      target.pendingBadgeDelaySec = 0.08;
      return;
    }
    setStickerBadge(target, tex, durationSec, 0, true);
  }

  function updateSpeakRipples(gameOver, voiceCall, avatars) {
    let speakIdx = 0;
    if (!gameOver && voiceCall && Array.isArray(avatars)) {
      for (const av of avatars) {
        const lvl = av?.speakLevel || 0;
        if (lvl <= 0.01 || speakIdx + 2 > 20) continue;
        const clamped = Math.min(1, lvl);
        const s = 0.98 + clamped * 0.15;
        tmpV1.set(av.root.position.x, 0.0052, av.root.position.z);
        tmpScale.set(s, 1, s);
        tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
        speakRippleInst.setMatrixAt(speakIdx, tmpM4);
        speakData[speakIdx] = 0.24 + clamped * 0.17;
        speakIdx += 1;

        const phase = av.speakPhase || 0;
        const rs = s * (1 + phase * 0.24);
        tmpScale.set(rs, 1, rs);
        tmpM4.compose(tmpV1, ID_QUAT, tmpScale);
        speakRippleInst.setMatrixAt(speakIdx, tmpM4);
        speakData[speakIdx] = (1 - phase) * (0.21 + clamped * 0.15);
        speakIdx += 1;
      }
    }
    speakRippleInst.count = speakIdx;
    speakRippleInst.visible = speakIdx > 0;
    if (speakIdx > 0) {
      speakRippleInst.instanceMatrix.needsUpdate = true;
      speakAttr.needsUpdate = true;
    }
  }

  function update(
    dt,
    sec,
    {
      activeColor,
      direction,
      targetAngle,
      gameOver,
      showTurnRing = true,
      voiceCall = false,
      avatars
    }
  ) {
    const smoothPtr = 1 - Math.exp(-TURN_SMOOTH_RATE * dt);
    const smoothBadge = 1 - Math.exp(-9 * dt);
    if (ringErrorSec > 0) {
      ringErrorSec = Math.max(0, ringErrorSec - dt);
      ringShakePhase += dt;
    }
    const redBlend = ringErrorSec > 0 ? Math.min(1, ringErrorSec / 0.25) : 0;

    tmpColorA.set(UNO_HEX[activeColor] || UNO_HEX.red);
    ringMat.color.copy(tmpColorA).lerp(tmpColorB, redBlend);
    triMat.color.setHex(0xffffff);

    const spinActive = spinDur > 0 && spinElapsed < spinDur;
    if (spinActive) {
      spinElapsed = Math.min(spinDur, spinElapsed + dt);
      const u = 1 - Math.pow(1 - spinElapsed / spinDur, 3);
      pointerAngle = spinFrom + (spinTo - spinFrom) * u;
      if (spinElapsed >= spinDur) {
        spinDur = 0;
        pointerAngle = targetAngle;
        queuedTargetAngle = targetAngle;
        holdRemainingSec = 0;
      }
    } else {
      const targetDiff = shortestAngleDiff(queuedTargetAngle, targetAngle);
      if (Math.abs(targetDiff) > POINTER_THRESHOLD) {
        if (
          holdRemainingSec <= 0 &&
          Math.abs(shortestAngleDiff(pointerAngle, targetAngle)) > POINTER_THRESHOLD
        ) {
          holdRemainingSec = TURN_HOLD_SEC;
        }
        queuedTargetAngle = targetAngle;
      }

      if (holdRemainingSec > 0) {
        holdRemainingSec = Math.max(0, holdRemainingSec - dt);
      } else if (Math.abs(shortestAngleDiff(pointerAngle, queuedTargetAngle)) < POINTER_THRESHOLD) {
        pointerAngle = queuedTargetAngle;
      } else {
        const rem = directionalAngleDiff(pointerAngle, queuedTargetAngle, direction);
        const rawStep = rem * smoothPtr;
        const maxStep = TURN_MAX_RAD_PER_SEC * dt;
        const step = Math.abs(rawStep) > maxStep ? Math.sign(rem) * maxStep : rawStep;
        pointerAngle += step;
        if (Math.abs(shortestAngleDiff(pointerAngle, queuedTargetAngle)) < POINTER_THRESHOLD) {
          pointerAngle = queuedTargetAngle;
        }
      }
    }
    spinAngle -= dt * (spinActive ? 2.4 : 0.55) * direction;

    const shakeNorm =
      ringErrorSec > 0 ? Math.min(1, ringErrorSec / Math.max(0.4, ringErrorDur * 0.5)) : 0;
    const shakeAmp = shakeNorm * 0.026;
    const shakeX = shakeAmp > 0 ? Math.sin(ringShakePhase * 46) * shakeAmp : 0;
    const shakeZ = shakeAmp > 0 ? Math.cos(ringShakePhase * 34) * shakeAmp * 0.45 : 0;
    const shakeRot = shakeAmp > 0 ? Math.sin(ringShakePhase * 52) * shakeNorm * 0.07 : 0;

    dirRingGroup.visible = !gameOver && (showTurnRing || ringErrorSec > 0);
    dirRingGroup.position.set(shakeX, 0.006, PILE_Z + shakeZ);
    dirRingGroup.scale.setScalar(ringScale);
    dirRingGroup.rotation.y = pointerAngle + shakeRot;
    ringMat.opacity = gameOver
      ? 0
      : showTurnRing
        ? Math.min(0.92, 0.52 + redBlend * 0.4)
        : redBlend * 0.9;

    trianglesGroup.scale.set(direction, 1, 1);
    // counter parent rotation so circles glide smoothly
    trianglesGroup.rotation.y = spinAngle - pointerAngle;
    triMat.opacity = gameOver || !showTurnRing ? 0 : 0.4;

    let activeWildAlpha = 0;
    let wildOwner = null;
    for (const av of avatars) {
      let promotedNow = false;
      if (av.pendingBadge) {
        av.pendingBadgeDelaySec = Math.max(0, (av.pendingBadgeDelaySec || 0) - dt);
        if (av.pendingBadgeDelaySec === 0) {
          const next = av.pendingBadge;
          av.pendingBadge = null;
          clearWildOrb(av);
          setStickerBadge(av, next.tex, next.durationSec, 0, true);
          promotedNow = true;
        }
      }

      if ((av.wildTimerSec || 0) > 0) av.wildTimerSec = Math.max(0, av.wildTimerSec - dt);
      av.wildTargetAlpha = av.wildTimerSec > 0 ? 1 : 0;
      av.wildAlpha = THREE.MathUtils.lerp(av.wildAlpha || 0, av.wildTargetAlpha, smoothBadge);

      if ((av.unoDelaySec || 0) > 0) {
        av.unoDelaySec = Math.max(0, av.unoDelaySec - dt);
        if (av.unoDelaySec === 0 && (av.unoTimerSec || 0) > 0) clearWildOrb(av);
      } else if (!promotedNow && (av.unoTimerSec || 0) > 0) {
        av.unoTimerSec = Math.max(0, av.unoTimerSec - dt);
      }
      const unoTarget = av.unoDelaySec === 0 && av.unoTimerSec > 0 ? 1 : 0;
      av.unoAlpha = THREE.MathUtils.lerp(av.unoAlpha || 0, unoTarget, smoothBadge);

      const badgeBaseY = av.chestBadgeY ?? 0.32;

      if (av.wildOrb) {
        if (av.wildAlpha > 0.01) {
          av.wildOrb.visible = true;
          av.wildOrb.material.opacity = av.wildAlpha;
          av.wildOrb.position.x = 0;
          av.wildOrb.position.y = badgeBaseY + Math.sin(sec * 3.2 + av.phase) * 0.015;
          const s = 0.2 + av.wildAlpha * 0.03;
          av.wildOrb.scale.set(s, s, 1);
          if (wildOwnerId === av.id) {
            activeWildAlpha = av.wildAlpha;
            wildOwner = av;
          }
        } else {
          av.wildOrb.visible = false;
          av.wildOrb.material.opacity = 0;
          av.wildOrb.position.x = 0;
        }
      }

      if (av.unoBadge) {
        if (av.unoAlpha > 0.01) {
          av.unoBadge.visible = true;
          av.unoBadge.material.opacity = av.unoAlpha;
          av.unoBadge.position.x = 0;
          av.unoBadge.position.y = badgeBaseY + Math.sin(sec * 3.6 + av.phase) * 0.015;
          const us = 0.24 + av.unoAlpha * 0.04;
          av.unoBadge.scale.set(us * 1.82, us * 0.91, 1);
        } else {
          av.unoBadge.visible = false;
          av.unoBadge.material.opacity = 0;
          av.unoBadge.position.x = 0;
        }
      }
    }

    if (wildGlowLight) {
      if (wildOwner && activeWildAlpha > 0.01) {
        wildGlowLight.position.set(wildOwner.root.position.x, 0.72, wildOwner.root.position.z);
        wildGlowLight.intensity = activeWildAlpha * 2.4;
      } else {
        wildGlowLight.intensity = 0;
      }
    }

    updateSpeakRipples(gameOver, voiceCall, avatars);
  }

  function dispose() {
    for (const tex of texCache.values()) tex.dispose();
    texCache.clear();
    speakGeo.dispose();
    speakMat.dispose();
  }

  return {
    dirRingGroup,
    trianglesGroup,
    speakRippleInst,
    setDeckScale,
    snapPointerAngle,
    spinToStarter,
    triggerRedFlash,
    showWildOrb,
    clearWildOrbs,
    showUnoBadge,
    showNameBadge,
    update,
    dispose
  };
}
