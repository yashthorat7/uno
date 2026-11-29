import * as THREE from 'three';
import { LIMITS, canTwinMerge } from '@uno/shared';
import {
  HIT_PLANE_MAT,
  SCALE_TABLE,
  SHARED_GEOS,
  tmpE1,
  tmpM4,
  tmpQ1,
  tmpQ2,
  tmpV1,
  tmpV2,
  tmpV3
} from '../core/scratch.js';
import { DEFAULT_PITCH } from '../interaction/gazeController.js';
import { PILE_Z, getResponsiveConfig } from '../room/seatingLayout.js';
import { CARD_D, CARD_H, CARD_W } from './cardAtlas.js';
import { stepCardTweens } from './cardTweens.js';

const STACK_STEP = 0.004;
const MAX_OPP_CARDS = 200;
const HAND_RX = 0.16;

export function buildPlayerSlots(hand, mergeMode) {
  if (!mergeMode) {
    return hand.map((card) => ({ slotKey: String(card.id), cards: [card] }));
  }
  const slots = [];
  const twinMap = new Map();
  for (const card of hand) {
    if (card.color !== 'wild' && canTwinMerge(card, { ...card, id: -1 })) {
      const k = `${card.color}_${card.value}`;
      const existing = twinMap.get(k);
      if (existing && existing.cards.length === 1) {
        existing.cards.push(card);
        existing.slotKey = existing.cards.map((c) => c.id).join('_');
        continue;
      }
      const slot = { slotKey: String(card.id), cards: [card] };
      twinMap.set(k, slot);
      slots.push(slot);
    } else {
      slots.push({ slotKey: String(card.id), cards: [card] });
    }
  }
  return slots;
}

export function createCardSystem(scene, cardAtlas, camPos) {
  const handPivot = new THREE.Group();
  handPivot.rotation.order = 'YXZ';
  const handAnchor = new THREE.Group();
  const handVisualGroup = new THREE.Group();
  const handHitGroup = new THREE.Group();

  handPivot.position.copy(camPos);
  handAnchor.add(handVisualGroup, handHitGroup);
  handPivot.add(handAnchor);

  const drawPileGroup = new THREE.Group();
  drawPileGroup.position.set(-0.4, 0.011, PILE_Z);

  const backGeo = cardAtlas.getBackGeometry();
  const backMats = cardAtlas.getBackMaterials();
  const drawInst = new THREE.InstancedMesh(backGeo, backMats, LIMITS.MAX_VISUAL_DISCARD - 1);
  for (let i = 0; i < LIMITS.MAX_VISUAL_DISCARD - 1; i++) {
    tmpV1.set((Math.random() - 0.5) * 0.005, i * STACK_STEP + 0.002, (Math.random() - 0.5) * 0.005);
    tmpE1.set(-Math.PI / 2, 0, (Math.random() - 0.5) * 0.07);
    tmpQ1.setFromEuler(tmpE1);
    tmpM4.compose(tmpV1, tmpQ1, SCALE_TABLE);
    drawInst.setMatrixAt(i, tmpM4);
  }
  drawInst.instanceMatrix.needsUpdate = true;
  drawPileGroup.add(drawInst);

  const drawTopBaseY = (LIMITS.MAX_VISUAL_DISCARD - 1) * STACK_STEP + 0.002;
  const drawTopCard = new THREE.Mesh(backGeo, backMats);
  drawTopCard.rotation.set(-Math.PI / 2, 0, 0.02);
  drawTopCard.position.set(0, drawTopBaseY, 0);
  drawPileGroup.add(drawTopCard);

  const drawHitbox = new THREE.Mesh(SHARED_GEOS.UNIT_BOX, HIT_PLANE_MAT);
  drawHitbox.scale.set(0.38, 0.16, 0.5);
  drawHitbox.position.set(0, 0.06, 0);
  drawHitbox.userData = { isDrawPile: true };
  drawPileGroup.add(drawHitbox);

  const discardGroup = new THREE.Group();
  discardGroup.position.set(0, 0.011, PILE_Z);

  const discardHitbox = new THREE.Mesh(SHARED_GEOS.UNIT_BOX, HIT_PLANE_MAT);
  discardHitbox.scale.set(0.42, 0.18, 0.54);
  discardHitbox.position.set(0, 0.06, 0);
  discardHitbox.userData = { isDiscardPile: true };
  discardGroup.add(discardHitbox);

  const discardCardsGroup = new THREE.Group();
  discardGroup.add(discardCardsGroup);

  const oppCardsInst = new THREE.InstancedMesh(backGeo, backMats, MAX_OPP_CARDS);
  oppCardsInst.count = 0;
  oppCardsInst.frustumCulled = false;

  scene.add(handPivot, drawPileGroup, discardGroup, oppCardsInst);

  const scaleTableVec = new THREE.Vector3(1, 1, 1);
  const scaleHandVec = new THREE.Vector3(0.45, 0.45, 0.65);
  const scaleOppVec = new THREE.Vector3(0.55, 0.55, 0.85);
  let currentCfg = getResponsiveConfig(16 / 9);
  let handYaw = 0;
  let handPitch = DEFAULT_PITCH;
  let handRoll = 0;

  const playerCardMeshes = new Map();
  const slotHitMeshes = new Map();
  const lastCardWorldCache = new Map();
  const hiddenFlyingIds = new Set();
  const activeTweens = [];
  const pendingTimers = new Set();
  let currentSlots = [];
  let drawRecoil = 0;
  let disposed = false;

  function scheduleDelayed(fn, delayMs) {
    if (disposed) return;
    if (delayMs <= 0) {
      fn();
      return;
    }
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      if (!disposed) fn();
    }, delayMs);
    pendingTimers.add(id);
  }

  function setDrawPilePose(pose) {
    if (!pose) return;
    drawPileGroup.position.set(pose.x, 0.011, pose.z);
    drawPileGroup.rotation.y = pose.rotY || 0;
    drawPileGroup.updateMatrixWorld(true);
  }

  function setFraming(cfg, drawPose = null) {
    currentCfg = cfg;
    const ds = cfg.deckScale;
    drawPileGroup.scale.setScalar(ds);
    if (drawPose) setDrawPilePose(drawPose);
    discardGroup.position.set(0, 0.011, PILE_Z);
    discardGroup.scale.setScalar(ds);
    discardGroup.updateMatrixWorld(true);
    scaleTableVec.set(ds, ds, 1);

    const sHand = 0.38 * cfg.handScale;
    scaleHandVec.set(sHand, sHand, 0.65);
    scaleOppVec.set(cfg.oppCardScale, cfg.oppCardScale, 0.85);

    for (const mesh of playerCardMeshes.values()) {
      mesh.scale.copy(scaleHandVec);
    }
    for (const hp of slotHitMeshes.values()) {
      hp.scale.set(sHand, sHand, 1);
    }
  }

  function clearDiscardPile() {
    while (discardCardsGroup.children.length > 0) {
      discardCardsGroup.remove(discardCardsGroup.children[0]);
    }
  }

  function pushDiscardCard(card, ox = 0, oz = 0, rotZ = 0) {
    while (discardCardsGroup.children.length >= LIMITS.MAX_VISUAL_DISCARD) {
      discardCardsGroup.remove(discardCardsGroup.children[0]);
      discardCardsGroup.children.forEach((child, idx) => {
        child.position.y = idx * STACK_STEP + 0.002;
      });
    }
    const y = discardCardsGroup.children.length * STACK_STEP + 0.002;
    const mesh = cardAtlas.makeCardMesh(card, SCALE_TABLE, true);
    mesh.position.set(ox, y, oz);
    tmpE1.set(-Math.PI / 2, 0, rotZ, 'YXZ');
    mesh.quaternion.setFromEuler(tmpE1);
    discardCardsGroup.add(mesh);
  }

  function getDiscardNextTransform(ox, oz, rotZ, outPos, outQuat) {
    discardGroup.updateMatrixWorld(true);
    const y = discardCardsGroup.children.length * STACK_STEP + 0.004;
    outPos.set(ox, y, oz);
    discardGroup.localToWorld(outPos);
    tmpE1.set(-Math.PI / 2, 0, rotZ, 'YXZ');
    outQuat.setFromEuler(tmpE1);
  }

  function getDrawPileTopTransform(outPos, outQuat) {
    drawPileGroup.updateMatrixWorld(true);
    outPos.set(0, drawTopBaseY + 0.008, 0);
    drawPileGroup.localToWorld(outPos);
    tmpE1.set(Math.PI / 2, drawPileGroup.rotation.y, 0, 'YXZ');
    outQuat.setFromEuler(tmpE1);
  }

  function syncPlayerHand(hand, mergeMode, snapImmediate = false) {
    const slots = buildPlayerSlots(hand, mergeMode);
    currentSlots = slots;

    const activeIds = new Set(hand.map((c) => c.id));
    const activeSlotKeys = new Set(slots.map((s) => s.slotKey));

    for (const [id, mesh] of playerCardMeshes.entries()) {
      if (!activeIds.has(id)) {
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        getPlayerCardWorld(id, pos, quat);
        lastCardWorldCache.set(id, { pos, quat });
        if (lastCardWorldCache.size > 32) {
          lastCardWorldCache.delete(lastCardWorldCache.keys().next().value);
        }
        handVisualGroup.remove(mesh);
        playerCardMeshes.delete(id);
      }
    }

    for (const [key, hp] of slotHitMeshes.entries()) {
      if (!activeSlotKeys.has(key)) {
        handHitGroup.remove(hp);
        slotHitMeshes.delete(key);
      }
    }

    const S = slots.length;
    if (!S) return;

    const s = 0.38 * currentCfg.handScale;
    const dist = currentCfg.handDist;
    const step = currentCfg.cardStep;
    const wC = CARD_W * s;
    const hC = CARD_H * s;
    const th = CARD_D * 0.65;
    const slopeLimit = 0.24;
    const archScaleX = 0.35;
    const archDepthGain = slopeLimit * archScaleX;
    const dTh = step / Math.max(0.35, dist);
    const need =
      wC * 0.5 * Math.sin(dTh) + hC * 0.5 * Math.sin(HAND_RX) * Math.sin(dTh) + th + 0.0018;
    const beta = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(need / Math.max(0.015, step), 0.1, 0.55)) - dTh * 0.5,
      0.08,
      0.34
    );

    slots.forEach((slot, sIdx) => {
      // constant linear x step keeps card-to-card spacing equal even past 30+ cards off-screen
      const u = (sIdx - (S - 1) / 2) * step;
      const archAng = Math.atan(u / Math.max(0.35, dist));
      const slopeAng = Math.atan(slopeLimit * Math.tanh(u / archScaleX));
      const tx = u;
      const tz = -dist + archDepthGain * Math.log(Math.cosh(u / archScaleX));
      const ty = currentCfg.handY - archAng * archAng * 0.042;
      const rY = -slopeAng + beta;
      const rZ = -archAng * 0.22;

      const isTwin = slot.cards.length === 2;
      tmpE1.set(HAND_RX, rY, rZ, 'YXZ');
      tmpQ1.setFromEuler(tmpE1);

      slot.cards.forEach((card, cPos) => {
        let ox = tx;
        let oy = ty;
        let oz = tz;
        if (cPos === 1) {
          tmpV1.set(-0.023 * (s / 0.4), 0.018 * (s / 0.4), -0.0022).applyQuaternion(tmpQ1);
          ox += tmpV1.x;
          oy += tmpV1.y;
          oz += tmpV1.z;
        }

        let mesh = playerCardMeshes.get(card.id);
        if (!mesh) {
          mesh = cardAtlas.makeCardMesh(card, scaleHandVec, true);
          mesh.rotation.order = 'YXZ';
          mesh.userData = {
            cardId: card.id,
            slotKey: slot.slotKey,
            currBaseX: ox,
            currBaseY: oy,
            currBaseZ: oz,
            targetBaseX: ox,
            targetBaseY: oy,
            targetBaseZ: oz,
            currRotY: rY,
            currRotZ: rZ,
            targetRotY: rY,
            targetRotZ: rZ,
            hoverAmt: 0
          };
          mesh.position.set(ox, oy, oz);
          mesh.rotation.set(HAND_RX, rY, rZ);
          handVisualGroup.add(mesh);
          playerCardMeshes.set(card.id, mesh);
        } else {
          mesh.scale.copy(scaleHandVec);
        }

        mesh.visible = !hiddenFlyingIds.has(card.id);
        mesh.renderOrder = (cPos === 1 ? 20 : 21) + sIdx * 2;
        mesh.userData.slotKey = slot.slotKey;
        mesh.userData.targetBaseX = ox;
        mesh.userData.targetBaseY = oy;
        mesh.userData.targetBaseZ = oz;
        mesh.userData.targetRotY = rY;
        mesh.userData.targetRotZ = rZ;

        if (snapImmediate) {
          mesh.userData.currBaseX = ox;
          mesh.userData.currBaseY = oy;
          mesh.userData.currBaseZ = oz;
          mesh.userData.currRotY = rY;
          mesh.userData.currRotZ = rZ;
          mesh.position.set(ox, oy, oz);
          mesh.rotation.set(HAND_RX, rY, rZ);
        }
      });

      let hp = slotHitMeshes.get(slot.slotKey);
      const wantGeom = isTwin ? SHARED_GEOS.HIT_TWIN : SHARED_GEOS.HIT_SINGLE;
      if (!hp) {
        hp = new THREE.Mesh(wantGeom, HIT_PLANE_MAT);
        hp.rotation.order = 'YXZ';
        hp.scale.set(s, s, 1);
        hp.userData = {
          isSlotHit: true,
          slotKey: slot.slotKey,
          cardIds: slot.cards.map((c) => c.id),
          currX: tx,
          currY: ty,
          currZ: tz,
          targetX: tx,
          targetY: ty,
          targetZ: tz,
          currRotY: rY,
          currRotZ: rZ,
          targetRotY: rY,
          targetRotZ: rZ
        };
        hp.position.set(tx, ty, tz);
        hp.rotation.set(HAND_RX, rY, rZ);
        handHitGroup.add(hp);
        slotHitMeshes.set(slot.slotKey, hp);
      } else {
        if (hp.geometry !== wantGeom) hp.geometry = wantGeom;
        hp.scale.set(s, s, 1);
      }

      tmpV1.set(
        isTwin ? -0.0115 * (s / 0.4) : 0,
        isTwin ? 0.009 * (s / 0.4) : 0,
        0.002
      ).applyQuaternion(tmpQ1);
      const hx = tx + tmpV1.x;
      const hy = ty + tmpV1.y;
      const hz = tz + tmpV1.z;

      hp.userData.cardIds = slot.cards.map((c) => c.id);
      hp.userData.targetX = hx;
      hp.userData.targetY = hy;
      hp.userData.targetZ = hz;
      hp.userData.targetRotY = rY;
      hp.userData.targetRotZ = rZ;

      if (snapImmediate) {
        hp.userData.currX = hx;
        hp.userData.currY = hy;
        hp.userData.currZ = hz;
        hp.userData.currRotY = rY;
        hp.userData.currRotZ = rZ;
        hp.position.set(hx, hy, hz);
        hp.rotation.set(HAND_RX, rY, rZ);
      }
    });
  }

  function updateOpponentFans(avatars, opponents, immediate = false) {
    const cs = currentCfg.oppCardScale;
    const cH = CARD_H * cs;
    scaleOppVec.set(cs, cs, 0.85);

    let instanceIdx = 0;
    for (const av of avatars) {
      const opp = opponents.find((o) => o.id === av.id);
      const rawCount = opp ? opp.count : 0;
      av.setCardHold?.(rawCount, cs, immediate);
      av.cardFanGrp.position.set(0, -0.145 + cH * 0.25, 0.28 + cH * 0.05);
      av.root.updateMatrixWorld(true);

      const n = Math.min(20, rawCount);
      if (n <= 0) continue;

      const stepX = n <= 1 ? 0 : Math.min(0.04 * (cs / 0.6), (0.36 * (cs / 0.6)) / (n - 1));
      const startX = -((n - 1) * stepX) / 2;

      for (let i = 0; i < n && instanceIdx < MAX_OPP_CARDS; i++) {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5;
        tmpV1.set(startX + i * stepX, -(t * t) * 0.034 * (cs / 0.6), i * 0.0042);
        av.cardFanGrp.localToWorld(tmpV1);

        tmpE1.set(-0.16, 0, -t * 0.36, 'YXZ');
        tmpQ1.setFromEuler(tmpE1);
        av.cardFanGrp.getWorldQuaternion(tmpQ2);
        tmpQ2.multiply(tmpQ1);

        tmpM4.compose(tmpV1, tmpQ2, scaleOppVec);
        oppCardsInst.setMatrixAt(instanceIdx++, tmpM4);
      }
    }
    oppCardsInst.count = instanceIdx;
    oppCardsInst.instanceMatrix.needsUpdate = true;
  }

  function spawnTween({
    card,
    fromScale = scaleTableVec,
    toScale = scaleTableVec,
    showFront = true,
    fromPos,
    fromQuat,
    toPos,
    toQuat,
    targetCardId = -1,
    arcHeight = 0.3,
    dur = 0.38,
    flipMidAir = false,
    bankAmt = 0.14,
    bounceIllegal = false,
    onMidPoint = null,
    onDone = null
  }) {
    const mesh = cardAtlas.makeCardMesh(card, fromScale, showFront);
    mesh.position.copy(fromPos);
    mesh.quaternion.copy(fromQuat);
    mesh.renderOrder = 48;
    scene.add(mesh);

    activeTweens.push({
      mesh,
      sPos: fromPos.clone(),
      sQuat: fromQuat.clone(),
      sScale: fromScale.clone(),
      ePos: toPos ? toPos.clone() : fromPos.clone(),
      eQuat: toQuat ? toQuat.clone() : fromQuat.clone(),
      eScale: toScale.clone(),
      targetCardId,
      arcHeight,
      dur,
      flipMidAir,
      bankAmt,
      bounceIllegal,
      onMidPoint,
      midFired: false,
      onDone,
      t: 0
    });
  }

  function getPlayerCardWorld(cardId, outPos, outQuat) {
    handPivot.updateMatrixWorld(true);
    const mesh = playerCardMeshes.get(cardId);
    if (mesh) {
      outPos.set(mesh.userData.targetBaseX, mesh.userData.targetBaseY, mesh.userData.targetBaseZ);
      handVisualGroup.localToWorld(outPos);
      tmpE1.set(HAND_RX, mesh.userData.targetRotY, mesh.userData.targetRotZ, 'YXZ');
      tmpQ1.setFromEuler(tmpE1);
      handVisualGroup.getWorldQuaternion(outQuat);
      outQuat.multiply(tmpQ1);
      return;
    }
    const cached = lastCardWorldCache.get(cardId);
    if (cached) {
      outPos.copy(cached.pos);
      outQuat.copy(cached.quat);
      return;
    }
    handVisualGroup.getWorldPosition(outPos);
    handVisualGroup.getWorldQuaternion(outQuat);
  }

  function animatePlayerPlay(card, bounceIllegal = false, onMidPoint = null, delayIdx = 0) {
    const launch = () => {
      getPlayerCardWorld(card.id, tmpV3, tmpQ1);
      lastCardWorldCache.delete(card.id);
      const ox = (Math.random() - 0.5) * 0.036;
      const oz = (Math.random() - 0.5) * 0.036;
      const rotZ = (Math.random() - 0.5) * 0.45;
      getDiscardNextTransform(ox, oz, rotZ, tmpV2, tmpQ2);

      if (bounceIllegal) {
        hiddenFlyingIds.add(card.id);
        const mesh = playerCardMeshes.get(card.id);
        if (mesh) mesh.visible = false;
        spawnTween({
          card,
          fromScale: scaleHandVec,
          toScale: scaleTableVec,
          showFront: true,
          fromPos: tmpV3,
          fromQuat: tmpQ1,
          toPos: tmpV2,
          toQuat: tmpQ2,
          arcHeight: 0.28,
          dur: 0.72,
          bounceIllegal: true,
          onMidPoint,
          onDone: () => {
            hiddenFlyingIds.delete(card.id);
            const m = playerCardMeshes.get(card.id);
            if (m) m.visible = true;
          }
        });
        return;
      }

      spawnTween({
        card,
        fromScale: scaleHandVec,
        toScale: scaleTableVec,
        showFront: true,
        fromPos: tmpV3,
        fromQuat: tmpQ1,
        toPos: tmpV2,
        toQuat: tmpQ2,
        arcHeight: 0.28 + delayIdx * 0.04,
        dur: 0.36,
        flipMidAir: true,
        onDone: () => pushDiscardCard(card, ox, oz, rotZ)
      });
    };

    scheduleDelayed(launch, delayIdx * 75);
  }

  function animateOpponentPlay(avatar, card, bounceIllegal = false, onMidPoint = null) {
    if (!avatar) {
      if (!bounceIllegal) pushDiscardCard(card);
      else onMidPoint?.();
      return;
    }
    avatar.cardFanGrp.updateMatrixWorld(true);
    avatar.cardFanGrp.getWorldPosition(tmpV3);
    avatar.cardFanGrp.getWorldQuaternion(tmpQ1);

    const ox = (Math.random() - 0.5) * 0.036;
    const oz = (Math.random() - 0.5) * 0.036;
    const rotZ = (Math.random() - 0.5) * 0.45;
    getDiscardNextTransform(ox, oz, rotZ, tmpV2, tmpQ2);

    if (bounceIllegal) {
      spawnTween({
        card,
        fromScale: scaleOppVec,
        toScale: scaleTableVec,
        showFront: true,
        fromPos: tmpV3,
        fromQuat: tmpQ1,
        toPos: tmpV2,
        toQuat: tmpQ2,
        arcHeight: 0.34,
        dur: 0.92,
        bounceIllegal: true,
        onMidPoint
      });
      return;
    }

    spawnTween({
      card,
      fromScale: scaleOppVec,
      toScale: scaleTableVec,
      showFront: true,
      fromPos: tmpV3,
      fromQuat: tmpQ1,
      toPos: tmpV2,
      toQuat: tmpQ2,
      arcHeight: 0.34,
      dur: 0.4,
      flipMidAir: true,
      onDone: () => pushDiscardCard(card, ox, oz, rotZ)
    });
  }

  function animateDrawToPlayer(card, delayIdx = 0) {
    hiddenFlyingIds.add(card.id);
    const existingMesh = playerCardMeshes.get(card.id);
    if (existingMesh) existingMesh.visible = false;

    scheduleDelayed(() => {
      drawRecoil = 1;
      getDrawPileTopTransform(tmpV3, tmpQ1);
      getPlayerCardWorld(card.id, tmpV2, tmpQ2);

      spawnTween({
        card,
        fromScale: scaleTableVec,
        toScale: scaleHandVec,
        showFront: true,
        fromPos: tmpV3,
        fromQuat: tmpQ1,
        toPos: tmpV2,
        toQuat: tmpQ2,
        targetCardId: card.id,
        arcHeight: 0.27,
        dur: 0.36,
        onDone: () => {
          hiddenFlyingIds.delete(card.id);
          const m = playerCardMeshes.get(card.id);
          if (m) m.visible = true;
        }
      });
    }, delayIdx * 110);
  }

  function animateDrawToOpponent(avatar, count = 1) {
    if (!avatar) return;
    for (let i = 0; i < count; i++) {
      scheduleDelayed(() => {
        drawRecoil = 1;
        avatar.lean = Math.max(avatar.lean || 0, 0.55);
        getDrawPileTopTransform(tmpV3, tmpQ1);
        avatar.cardFanGrp.updateMatrixWorld(true);
        avatar.cardFanGrp.getWorldPosition(tmpV2);
        avatar.cardFanGrp.getWorldQuaternion(tmpQ2);
        spawnTween({
          card: { id: -1, color: 'wild', value: 'wild' },
          fromScale: scaleTableVec,
          toScale: scaleOppVec,
          showFront: false,
          fromPos: tmpV3,
          fromQuat: tmpQ1,
          toPos: tmpV2,
          toQuat: tmpQ2,
          arcHeight: 0.28,
          dur: 0.36
        });
      }, i * 110);
    }
  }

  function update(
    dt,
    sec,
    {
      camPos: liveCamPos,
      baseYaw = 0,
      camYaw,
      prevCamYaw,
      camPitch,
      hoveredSlotKey,
      selectedTouchSlotKey,
      hoveringDraw
    }
  ) {
    const smoothH = 1 - Math.exp(-9.5 * dt);
    const smoothHand = 1 - Math.exp(-12 * dt);
    const smoothHov = 1 - Math.exp(-16 * dt);

    handPivot.position.copy(liveCamPos);
    const inspectingHand = Boolean(selectedTouchSlotKey || hoveredSlotKey);
    const hSmooth = inspectingHand ? Math.min(smoothH, 0.06) : smoothH;

    handYaw = THREE.MathUtils.lerp(handYaw, camYaw * currentCfg.yawFollow, hSmooth);
    handPitch = THREE.MathUtils.lerp(
      handPitch,
      camPitch + (camPitch - DEFAULT_PITCH) * currentCfg.pitchParallax,
      smoothH
    );
    const rollTarget = THREE.MathUtils.clamp(
      -((camYaw - prevCamYaw) / Math.max(0.004, dt)) * 0.02,
      -0.055,
      0.055
    );
    handRoll = THREE.MathUtils.lerp(handRoll, rollTarget, smoothH);
    handPivot.rotation.set(handPitch, baseYaw + handYaw, handRoll);
    handAnchor.position.y = Math.sin(sec * 1.9) * 0.0035;

    for (const hp of slotHitMeshes.values()) {
      const u = hp.userData;
      u.currX = THREE.MathUtils.lerp(u.currX, u.targetX, smoothHand);
      u.currY = THREE.MathUtils.lerp(u.currY, u.targetY, smoothHand);
      u.currZ = THREE.MathUtils.lerp(u.currZ, u.targetZ, smoothHand);
      u.currRotY = THREE.MathUtils.lerp(u.currRotY, u.targetRotY, smoothHand);
      u.currRotZ = THREE.MathUtils.lerp(u.currRotZ, u.targetRotZ, smoothHand);
      hp.position.set(u.currX, u.currY, u.currZ);
      hp.rotation.set(HAND_RX, u.currRotY, u.currRotZ);
    }

    for (const mesh of playerCardMeshes.values()) {
      const u = mesh.userData;
      u.currBaseX = THREE.MathUtils.lerp(u.currBaseX, u.targetBaseX, smoothHand);
      u.currBaseY = THREE.MathUtils.lerp(u.currBaseY, u.targetBaseY, smoothHand);
      u.currBaseZ = THREE.MathUtils.lerp(u.currBaseZ, u.targetBaseZ, smoothHand);
      u.currRotY = THREE.MathUtils.lerp(u.currRotY, u.targetRotY, smoothHand);
      u.currRotZ = THREE.MathUtils.lerp(u.currRotZ, u.targetRotZ, smoothHand);

      const isTouchSel = Boolean(
        selectedTouchSlotKey && u.slotKey === selectedTouchSlotKey && mesh.visible
      );
      const isMouseHov = Boolean(hoveredSlotKey && u.slotKey === hoveredSlotKey && mesh.visible);
      const targetLift = isTouchSel ? 0.046 : isMouseHov ? 0.028 : 0;
      u.hoverAmt = THREE.MathUtils.lerp(u.hoverAmt, targetLift, smoothHov);
      const lift = u.hoverAmt;

      tmpE1.set(HAND_RX, u.currRotY, u.currRotZ, 'YXZ');
      mesh.rotation.copy(tmpE1);
      tmpV1.set(0, 1, 0).applyEuler(tmpE1);
      mesh.position.set(
        u.currBaseX + tmpV1.x * lift,
        u.currBaseY + tmpV1.y * lift,
        u.currBaseZ + tmpV1.z * lift
      );
    }

    if (drawRecoil > 0.001) drawRecoil = Math.max(0, drawRecoil - dt * 6.5);
    const wantDrawY = drawTopBaseY + (hoveringDraw ? 0.014 : 0) - drawRecoil * 0.009;
    drawTopCard.position.y = THREE.MathUtils.lerp(drawTopCard.position.y, wantDrawY, smoothHov);

    stepCardTweens(activeTweens, dt, scene, getPlayerCardWorld);
  }

  function dispose() {
    disposed = true;
    for (const id of pendingTimers) clearTimeout(id);
    pendingTimers.clear();
    for (const tw of activeTweens) scene.remove(tw.mesh);
    activeTweens.length = 0;
  }

  return {
    handPivot,
    handHitGroup,
    drawPileGroup,
    discardGroup,
    drawHitbox,
    discardHitbox,
    hiddenFlyingIds,
    getSlots: () => currentSlots,
    setDrawPilePose,
    setFraming,
    clearDiscardPile,
    pushDiscardCard,
    syncPlayerHand,
    updateOpponentFans,
    animatePlayerPlay,
    animateOpponentPlay,
    animateDrawToPlayer,
    animateDrawToOpponent,
    update,
    dispose
  };
}
