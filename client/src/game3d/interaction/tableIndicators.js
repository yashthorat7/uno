import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { UNO_HEX } from '@uno/shared';
import { SCALE_TABLE, tmpColorA, tmpColorB, tmpE1, tmpM4, tmpQ1, tmpV1 } from '../core/scratch.js';
import { PILE_Z } from '../room/seatingLayout.js';

const RING_IN = 0.36;
const RING_OUT = 0.455;
const RING_MID = (RING_IN + RING_OUT) / 2;
const DOT_COUNT = 6;
const HEAD_BADGE_DURATION_SEC = 10;
const UNO_POPUP_DELAY_SEC = 1.4;

const texCache = new Map();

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

function getUnoCircleTexture() {
  const key = 'uno_min_pill';
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d');

  const x = 22;
  const y = 52;
  const w = 148;
  const h = 88;
  const r = 44;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();

  ctx.fillStyle = '#E53935';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.stroke();

  ctx.save();
  ctx.translate(96, 98);
  ctx.rotate(-0.07);
  ctx.font = '900 italic 48px "Archivo", "Fredoka", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#1E202B';
  ctx.strokeText('UNO', 0, 0);
  ctx.fillStyle = '#FFE047';
  ctx.fillText('UNO', 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

function createTurnRingGeometry() {
  const rTip = 0.017;
  const tipCY = 0.535;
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
  shape.absarc(0, 0, RING_OUT, Math.PI / 2 + filletAng, Math.PI * 2 + Math.PI / 2 - filletAng, false);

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

function shortestAngleLerp(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export function createTableIndicators(scene, wildGlowLight) {
  const dirRingGroup = new THREE.Group();
  dirRingGroup.position.set(0, 0.006, PILE_Z);

  const ringMat = new THREE.MeshBasicMaterial({
    color: UNO_HEX.red,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const ringMesh = new THREE.Mesh(createTurnRingGeometry(), ringMat);
  ringMesh.renderOrder = 3;
  dirRingGroup.add(ringMesh);

  const trianglesGroup = new THREE.Group();
  trianglesGroup.position.set(0, 0.002, 0);
  const triMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const triMesh = new THREE.Mesh(createSpinCirclesGeometry(), triMat);
  triMesh.renderOrder = 4;
  trianglesGroup.add(triMesh);
  dirRingGroup.add(trianglesGroup);

  scene.add(dirRingGroup);

  let ringFlashRed = 0;
  let pointerAngle = 0;
  let spinAngle = 0;
  let spinElapsed = 0;
  let spinDur = 0;
  let spinFrom = 0;
  let spinTo = 0;
  let wildOwnerId = null;
  let ringScale = 1;

  function spinToStarter(targetAngle) {
    spinElapsed = 0;
    spinDur = 1.25;
    spinFrom = pointerAngle;
    let diff = ((targetAngle - pointerAngle + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    spinTo = pointerAngle + diff - Math.PI * 4;
  }

  function setDeckScale(ds) {
    ringScale = 0.85 + 0.15 * ds;
    dirRingGroup.scale.setScalar(ringScale);
  }

  function triggerRedFlash() {
    ringFlashRed = 1;
  }

  function showWildOrb(avatars, playerId, color) {
    for (const av of avatars) {
      av.wildTimerSec = 0;
      av.wildTargetAlpha = 0;
    }
    const target = avatars.find((a) => a.id === playerId);
    if (!target || !target.wildOrb) {
      wildOwnerId = null;
      return;
    }
    target.wildOrb.material.map = getWildCircleTexture(color);
    target.wildOrb.material.needsUpdate = true;
    target.wildOrb.visible = true;
    target.wildTimerSec = HEAD_BADGE_DURATION_SEC;
    target.wildTargetAlpha = 1;
    wildOwnerId = playerId;
    wildGlowLight?.color?.set(UNO_HEX[color] || UNO_HEX.red);
  }

  function clearWildOrbs(avatars) {
    wildOwnerId = null;
    for (const av of avatars) {
      av.wildTimerSec = 0;
      av.wildTargetAlpha = 0;
      av.unoDelaySec = 0;
      av.unoTimerSec = 0;
    }
  }

  function showUnoBadge(avatars, playerId, delaySec = UNO_POPUP_DELAY_SEC) {
    const target = avatars.find((a) => a.id === playerId);
    if (!target || !target.unoBadge) return;
    target.unoBadge.material.map = getUnoCircleTexture();
    target.unoBadge.material.needsUpdate = true;
    target.unoDelaySec = delaySec;
    target.unoTimerSec = HEAD_BADGE_DURATION_SEC;
  }

  function update(
    dt,
    sec,
    { activeColor, direction, targetAngle, activeSeatId, gameOver, avatars }
  ) {
    const smoothCam = 1 - Math.exp(-10 * dt);
    const smoothBadge = 1 - Math.exp(-8 * dt);
    if (ringFlashRed > 0.001) ringFlashRed = Math.max(0, ringFlashRed - dt * 2.8);

    tmpColorA.set(UNO_HEX[activeColor] || UNO_HEX.red);
    ringMat.color.copy(tmpColorA).lerp(tmpColorB, ringFlashRed);
    triMat.color.setHex(0xffffff);

    const spinActive = spinDur > 0 && spinElapsed < spinDur;
    if (spinActive) {
      spinElapsed = Math.min(spinDur, spinElapsed + dt);
      const u = 1 - Math.pow(1 - spinElapsed / spinDur, 3);
      pointerAngle = spinFrom + (spinTo - spinFrom) * u;
      if (spinElapsed >= spinDur) {
        spinDur = 0;
        pointerAngle = targetAngle;
      }
    } else {
      pointerAngle = shortestAngleLerp(pointerAngle, targetAngle, smoothCam);
    }
    spinAngle -= dt * (spinActive ? 2.4 : 0.55) * direction;

    dirRingGroup.scale.setScalar(ringScale);
    dirRingGroup.rotation.y = pointerAngle;
    ringMat.opacity = gameOver ? 0 : Math.min(0.45, 0.2 + ringFlashRed * 0.25);

    trianglesGroup.scale.set(direction, 1, 1);
    // subtract parent pointerAngle so spinning circles glide smoothly when turn pointer swings
    trianglesGroup.rotation.y = spinAngle - pointerAngle;
    triMat.opacity = gameOver ? 0 : 0.92;

    let activeWildAlpha = 0;
    let wildOwner = null;
    for (const av of avatars) {
      const isTurn = av.id === activeSeatId && !gameOver;
      if (av.turnArrow) {
        av.turnArrow.visible = isTurn;
        if (isTurn) {
          av.turnArrow.position.y = 1.38 + Math.sin(sec * 4.4) * 0.055;
          av.turnArrow.rotation.y = sec * 1.8;
        }
      }

      if ((av.wildTimerSec || 0) > 0) av.wildTimerSec = Math.max(0, av.wildTimerSec - dt);
      av.wildTargetAlpha = av.wildTimerSec > 0 ? 1 : 0;
      av.wildAlpha = THREE.MathUtils.lerp(av.wildAlpha || 0, av.wildTargetAlpha, smoothBadge);

      if ((av.unoDelaySec || 0) > 0) {
        av.unoDelaySec = Math.max(0, av.unoDelaySec - dt);
      } else if ((av.unoTimerSec || 0) > 0) {
        av.unoTimerSec = Math.max(0, av.unoTimerSec - dt);
      }
      const unoTarget = av.unoDelaySec === 0 && av.unoTimerSec > 0 ? 1 : 0;
      av.unoAlpha = THREE.MathUtils.lerp(av.unoAlpha || 0, unoTarget, smoothBadge);

      const badgeBaseY = (av.headBadgeY ?? 0.36) + (av.hasCap ? 0.095 : 0);
      const bothActive = av.wildAlpha > 0.02 && av.unoAlpha > 0.02;

      if (av.wildOrb) {
        if (av.wildAlpha > 0.01) {
          av.wildOrb.visible = true;
          av.wildOrb.material.opacity = av.wildAlpha;
          av.wildOrb.position.x = THREE.MathUtils.lerp(
            av.wildOrb.position.x,
            bothActive ? 0.115 : 0,
            smoothBadge
          );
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
          av.unoBadge.position.x = THREE.MathUtils.lerp(
            av.unoBadge.position.x,
            bothActive ? -0.115 : 0,
            smoothBadge
          );
          av.unoBadge.position.y = badgeBaseY + Math.sin(sec * 3.6 + av.phase) * 0.015;
          const us = 0.24 + av.unoAlpha * 0.04;
          av.unoBadge.scale.set(us, us, 1);
        } else {
          av.unoBadge.visible = false;
          av.unoBadge.material.opacity = 0;
          av.unoBadge.position.x = 0;
        }
      }
    }

    if (wildGlowLight) {
      if (wildOwner && activeWildAlpha > 0.01) {
        wildGlowLight.position.set(wildOwner.root.position.x, 1.15, wildOwner.root.position.z);
        wildGlowLight.intensity = activeWildAlpha * 2.4;
      } else {
        wildGlowLight.intensity = 0;
      }
    }
  }

  function dispose() {
    for (const tex of texCache.values()) tex.dispose();
    texCache.clear();
  }

  return {
    dirRingGroup,
    trianglesGroup,
    setDeckScale,
    spinToStarter,
    triggerRedFlash,
    showWildOrb,
    clearWildOrbs,
    showUnoBadge,
    update,
    dispose
  };
}
