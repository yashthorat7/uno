import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { UNO_HEX } from '@uno/shared';
import { tmpColorA, tmpColorB, tmpE1, tmpM4, tmpQ1, tmpScale, tmpV1 } from './scratch.js';
import { PILE_Z } from './seatingLayout.js';

const texCache = new Map();

function getWildCircleTexture(color) {
  const key = `wild_orb_${color}`;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const col = UNO_HEX[color] || UNO_HEX.red;

  const halo = ctx.createRadialGradient(64, 64, 30, 64, 64, 62);
  halo.addColorStop(0, `${col}bb`);
  halo.addColorStop(0.65, `${col}33`);
  halo.addColorStop(1, `${col}00`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.72)';
  ctx.beginPath();
  ctx.arc(64, 64, 41, 0, Math.PI * 2);
  ctx.stroke();

  const core = ctx.createRadialGradient(53, 50, 5, 64, 64, 35);
  core.addColorStop(0, '#ffffff');
  core.addColorStop(0.24, col);
  core.addColorStop(1, col);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(64, 64, 34, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  ctx.arc(64, 64, 34, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

function getUnoCircleTexture() {
  const key = 'uno_badge_circle';
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d');

  const halo = ctx.createRadialGradient(96, 96, 42, 96, 96, 92);
  halo.addColorStop(0, 'rgba(255, 196, 61, 0.85)');
  halo.addColorStop(0.6, 'rgba(229, 57, 53, 0.35)');
  halo.addColorStop(1, 'rgba(229, 57, 53, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(96, 96, 92, 0, Math.PI * 2);
  ctx.fill();

  const bg = ctx.createRadialGradient(82, 75, 9, 96, 96, 57);
  bg.addColorStop(0, '#ff5f52');
  bg.addColorStop(0.55, '#d9322c');
  bg.addColorStop(1, '#9b1c1c');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(96, 96, 56, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(96, 96, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(96, 98);
  ctx.rotate(-0.1);
  ctx.font = '900 41px "Comic Neue", "Comic Sans MS", "Comic Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#1a1114';
  ctx.strokeText('UNO', 0, 1);
  ctx.fillStyle = '#ffe066';
  ctx.fillText('UNO', 0, 1);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

function shortestAngleLerp(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export function createTableIndicators(scene, wildGlowLight) {
  const dirRingGroup = new THREE.Group();
  dirRingGroup.position.set(0, 0.006, PILE_Z);

  const dirRingMat = new THREE.MeshBasicMaterial({
    color: 0xe53935,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide
  });
  const ringRaw = new THREE.RingGeometry(0.49, 0.535, 36);
  const ringGeo = ringRaw.index ? ringRaw.toNonIndexed() : ringRaw;
  if (ringGeo !== ringRaw) ringRaw.dispose();
  ringGeo.rotateX(-Math.PI / 2);

  const flowRaw = new THREE.ConeGeometry(0.036, 0.088, 3);
  const flowBase = flowRaw.index ? flowRaw.toNonIndexed() : flowRaw;
  if (flowBase !== flowRaw) flowRaw.dispose();

  const ringParts = [ringGeo];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const part = flowBase.clone();
    tmpV1.set(Math.cos(a) * 0.512, 0.003, Math.sin(a) * 0.512);
    tmpE1.set(Math.PI / 2, 0, a);
    tmpQ1.setFromEuler(tmpE1);
    tmpScale.set(1, 1, 1);
    tmpM4.compose(tmpV1, tmpQ1, tmpScale);
    part.applyMatrix4(tmpM4);
    ringParts.push(part);
  }
  flowBase.dispose();
  const mergedRingGeo = mergeGeometries(ringParts, false);
  for (const p of ringParts) p.dispose();
  dirRingGroup.add(new THREE.Mesh(mergedRingGeo, dirRingMat));
  scene.add(dirRingGroup);

  const turnPointerPivot = new THREE.Group();
  turnPointerPivot.position.set(0, 0.01, PILE_Z);
  const turnPointerMat = new THREE.MeshBasicMaterial({
    color: 0xffd54f,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide
  });
  const ptrCone = new THREE.Mesh(new THREE.ConeGeometry(0.074, 0.165, 3), turnPointerMat);
  ptrCone.rotation.x = Math.PI / 2;
  ptrCone.scale.set(1, 1, 0.16);
  ptrCone.position.set(0, 0.003, 0.63);
  turnPointerPivot.add(ptrCone);
  scene.add(turnPointerPivot);

  let ringFlashRed = 0;
  let pointerAngle = 0;
  let wildOwnerId = null;

  function triggerRedFlash() {
    ringFlashRed = 1;
  }

  function showWildOrb(avatars, playerId, color) {
    for (const av of avatars) {
      if (av.wildOrb) av.wildTargetAlpha = 0;
    }
    const target = avatars.find((a) => a.id === playerId);
    if (!target || !target.wildOrb) {
      wildOwnerId = null;
      return;
    }
    target.wildOrb.material.map = getWildCircleTexture(color);
    target.wildOrb.material.needsUpdate = true;
    target.wildOrb.visible = true;
    target.wildTargetAlpha = 1;
    wildOwnerId = playerId;
    wildGlowLight.color.set(UNO_HEX[color] || UNO_HEX.red);
  }

  function clearWildOrbs(avatars) {
    wildOwnerId = null;
    for (const av of avatars) {
      if (av.wildOrb) av.wildTargetAlpha = 0;
    }
  }

  function showUnoBadge(avatars, playerId) {
    const target = avatars.find((a) => a.id === playerId);
    if (!target || !target.unoBadge) return;
    target.unoBadge.material.map = getUnoCircleTexture();
    target.unoBadge.material.needsUpdate = true;
    target.unoBadge.visible = true;
    target.unoTimerSec = 3.5;
  }

  function update(
    dt,
    sec,
    { activeColor, direction, targetAngle, activeSeatId, gameOver, avatars }
  ) {
    const smoothCam = 1 - Math.exp(-10 * dt);
    if (ringFlashRed > 0.001) ringFlashRed = Math.max(0, ringFlashRed - dt * 2.8);
    tmpColorA.set(UNO_HEX[activeColor] || UNO_HEX.red);
    dirRingMat.color.copy(tmpColorA).lerp(tmpColorB, ringFlashRed);
    dirRingGroup.scale.x = direction;
    dirRingGroup.rotation.y -= dt * 0.52 * direction;

    pointerAngle = shortestAngleLerp(pointerAngle, targetAngle, smoothCam);
    turnPointerPivot.rotation.y = pointerAngle;
    turnPointerMat.opacity = gameOver ? 0 : 0.76 + Math.sin(sec * 4.2) * 0.2;

    let activeWildAlpha = 0;
    for (const av of avatars) {
      const isTurn = av.id === activeSeatId && !gameOver;
      if (av.turnArrow) {
        av.turnArrow.visible = isTurn;
        if (isTurn) {
          av.turnArrow.position.y = 1.38 + Math.sin(sec * 4.4) * 0.055;
          av.turnArrow.rotation.y = sec * 1.8;
        }
      }

      if (av.wildOrb) {
        av.wildAlpha = THREE.MathUtils.lerp(
          av.wildAlpha,
          av.wildTargetAlpha,
          1 - Math.exp(-7 * dt)
        );
        if (av.wildAlpha > 0.01) {
          av.wildOrb.visible = true;
          av.wildOrb.material.opacity = av.wildAlpha;
          av.wildOrb.position.y = 0.22 + Math.sin(sec * 3.4 + av.phase) * 0.022;
          const s = 0.26 + av.wildAlpha * 0.04;
          av.wildOrb.scale.set(s, s, 1);
          if (wildOwnerId === av.id) activeWildAlpha = av.wildAlpha;
        } else {
          av.wildOrb.visible = false;
          av.wildOrb.material.opacity = 0;
        }
      }

      if (av.unoBadge) {
        if (av.unoTimerSec > 0) av.unoTimerSec = Math.max(0, av.unoTimerSec - dt);
        av.unoAlpha = THREE.MathUtils.lerp(
          av.unoAlpha,
          av.unoTimerSec > 0 ? 1 : 0,
          1 - Math.exp(-8 * dt)
        );
        if (av.unoAlpha > 0.01) {
          av.unoBadge.visible = true;
          av.unoBadge.material.opacity = av.unoAlpha;
          av.unoBadge.position.y = 0.24 + Math.sin(sec * 4 + av.phase) * 0.024;
          const us = 0.28 + av.unoAlpha * 0.07;
          av.unoBadge.scale.set(us, us, 1);
        } else {
          av.unoBadge.visible = false;
          av.unoBadge.material.opacity = 0;
        }
      }
    }

    wildGlowLight.intensity = activeWildAlpha * 4.8;
  }

  function dispose() {
    for (const tex of texCache.values()) tex.dispose();
    texCache.clear();
  }

  return {
    triggerRedFlash,
    showWildOrb,
    clearWildOrbs,
    showUnoBadge,
    update,
    dispose
  };
}
