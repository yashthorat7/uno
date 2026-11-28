import * as THREE from 'three';
import { LIMITS, canTwinMerge } from '@uno/shared';
import {
  HIT_PLANE_MAT,
  SCALE_AI,
  SCALE_HAND,
  SCALE_TABLE,
  SHARED_GEOS,
  tmpE1,
  tmpM4,
  tmpQ1,
  tmpQ2,
  tmpV1,
  tmpV2
} from './scratch.js';
import { PILE_Z } from './seatingLayout.js';

const STACK_STEP = 0.0028;
const MAX_OPP_CARDS = 200;

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function evalCubicBezier(a, b, arcHeight, u, out) {
  const inv = 1 - u;
  const maxY = a.y > b.y ? a.y : b.y;
  const c1x = a.x + (b.x - a.x) * 0.3;
  const c1y = maxY + arcHeight;
  const c1z = a.z + (b.z - a.z) * 0.3;
  const c2x = a.x + (b.x - a.x) * 0.72;
  const c2y = maxY + arcHeight * 0.85;
  const c2z = a.z + (b.z - a.z) * 0.72;
  const b0 = inv * inv * inv;
  const b1 = 3 * inv * inv * u;
  const b2 = 3 * inv * u * u;
  const b3 = u * u * u;

  out.set(
    b0 * a.x + b1 * c1x + b2 * c2x + b3 * b.x,
    b0 * a.y + b1 * c1y + b2 * c2y + b3 * b.y,
    b0 * a.z + b1 * c1z + b2 * c2z + b3 * b.z
  );
}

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
  const handAnchor = new THREE.Group();
  const handVisualGroup = new THREE.Group();
  const handHitGroup = new THREE.Group();

  const HAND_LOCAL_REST = new THREE.Vector3(0, -0.395, -0.62);
  const HAND_LOCAL_LOW = new THREE.Vector3(0, -0.62, -0.55);
  let handSpanCap = 0.5;

  handPivot.position.copy(camPos);
  handAnchor.position.copy(HAND_LOCAL_REST);
  handAnchor.rotation.x = -0.28;
  handAnchor.add(handVisualGroup, handHitGroup);
  handPivot.add(handAnchor);

  const drawPileGroup = new THREE.Group();
  drawPileGroup.position.set(-0.2, 0.004, PILE_Z);

  const backGeo = cardAtlas.getBackGeometry();
  const backMats = cardAtlas.getBackMaterials();
  const drawInst = new THREE.InstancedMesh(backGeo, backMats, LIMITS.MAX_VISUAL_DISCARD - 1);
  for (let i = 0; i < LIMITS.MAX_VISUAL_DISCARD - 1; i++) {
    tmpV1.set((Math.random() - 0.5) * 0.004, i * STACK_STEP + 0.002, (Math.random() - 0.5) * 0.004);
    tmpE1.set(-Math.PI / 2, 0, (Math.random() - 0.5) * 0.055);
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
  drawHitbox.scale.set(0.38, 0.15, 0.5);
  drawHitbox.position.set(0, 0.055, 0);
  drawHitbox.userData = { isDrawPile: true };
  drawPileGroup.add(drawHitbox);

  const discardGroup = new THREE.Group();
  discardGroup.position.set(0.2, 0.004, PILE_Z);

  const discardHitbox = new THREE.Mesh(SHARED_GEOS.UNIT_BOX, HIT_PLANE_MAT);
  discardHitbox.scale.set(0.38, 0.15, 0.5);
  discardHitbox.position.set(0, 0.055, 0);
  discardHitbox.userData = { isDiscardPile: true };
  discardGroup.add(discardHitbox);

  const discardCardsGroup = new THREE.Group();
  discardGroup.add(discardCardsGroup);

  const oppCardsInst = new THREE.InstancedMesh(backGeo, backMats, MAX_OPP_CARDS);
  oppCardsInst.count = 0;
  oppCardsInst.frustumCulled = false;

  scene.add(handPivot, drawPileGroup, discardGroup, oppCardsInst);

  const playerCardMeshes = new Map();
  const slotHitMeshes = new Map();
  const hiddenFlyingIds = new Set();
  const activeTweens = [];
  let currentSlots = [];

  function setFraming(restVec, lowVec, spanCap, handScale = 1) {
    HAND_LOCAL_REST.copy(restVec);
    HAND_LOCAL_LOW.copy(lowVec);
    handSpanCap = spanCap;
    handAnchor.scale.setScalar(handScale);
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
    tmpE1.set(Math.PI / 2, 0, 0, 'YXZ');
    outQuat.setFromEuler(tmpE1);
  }

  function syncPlayerHand(hand, mergeMode, snapImmediate = false) {
    const slots = buildPlayerSlots(hand, mergeMode);
    currentSlots = slots;

    const activeIds = new Set(hand.map((c) => c.id));
    const activeSlotKeys = new Set(slots.map((s) => s.slotKey));

    for (const [id, mesh] of playerCardMeshes.entries()) {
      if (!activeIds.has(id)) {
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

    const span = Math.min(handSpanCap, Math.max(0.06, (S - 1) * 0.064));
    const archDrop = Math.min(0.065, Math.max(0.012, (S - 1) * 0.0085));
    const fanAngle = Math.min(0.42, (S - 1) * 0.056);

    slots.forEach((slot, sIdx) => {
      const norm = S === 1 ? 0 : sIdx / (S - 1) - 0.5;
      const tx = norm * span;
      const ty = -Math.pow(norm, 2) * archDrop;
      const tz = Math.pow(norm, 2) * (0.11 * span) + sIdx * 0.0055;
      const rY = -norm * 0.22;
      const rZ = -norm * fanAngle;

      const isTwin = slot.cards.length === 2;
      tmpE1.set(0, rY, rZ, 'YXZ');
      tmpQ1.setFromEuler(tmpE1);

      slot.cards.forEach((card, cPos) => {
        let ox = tx;
        let oy = ty;
        let oz = tz;
        if (cPos === 1) {
          tmpV1.set(-0.023, 0.018, -0.0022).applyQuaternion(tmpQ1);
          ox += tmpV1.x;
          oy += tmpV1.y;
          oz += tmpV1.z;
        }

        let mesh = playerCardMeshes.get(card.id);
        if (!mesh) {
          mesh = cardAtlas.makeCardMesh(card, SCALE_HAND, true);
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
          mesh.rotation.set(0, rY, rZ);
          handVisualGroup.add(mesh);
          playerCardMeshes.set(card.id, mesh);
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
          mesh.rotation.set(0, rY, rZ);
        }
      });

      let hp = slotHitMeshes.get(slot.slotKey);
      const wantGeom = isTwin ? SHARED_GEOS.HIT_TWIN : SHARED_GEOS.HIT_SINGLE;
      if (!hp) {
        hp = new THREE.Mesh(wantGeom, HIT_PLANE_MAT);
        hp.rotation.order = 'YXZ';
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
        hp.rotation.set(0, rY, rZ);
        handHitGroup.add(hp);
        slotHitMeshes.set(slot.slotKey, hp);
      } else if (hp.geometry !== wantGeom) {
        hp.geometry = wantGeom;
      }

      let hx = tx;
      let hy = ty;
      let hz = tz + 0.0012;
      if (isTwin) {
        tmpV1.set(-0.011, 0.009, 0).applyQuaternion(tmpQ1);
        hx += tmpV1.x;
        hy += tmpV1.y;
        hz += tmpV1.z;
      }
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
        hp.rotation.set(0, rY, rZ);
      }
    });
  }

  function updateOpponentFans(avatars, opponents) {
    let instanceIdx = 0;
    for (const av of avatars) {
      const opp = opponents.find((o) => o.id === av.id);
      const n = Math.min(18, opp ? opp.count : 0);
      if (n <= 0) continue;

      av.cardFanGrp.updateMatrixWorld(true);
      const stepX = n <= 1 ? 0 : Math.min(0.044, 0.3 / (n - 1));
      const startX = -((n - 1) * stepX) / 2;

      for (let i = 0; i < n && instanceIdx < MAX_OPP_CARDS; i++) {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5;
        tmpV1.set(startX + i * stepX, -(t * t) * 0.036, i * 0.0032);
        av.cardFanGrp.localToWorld(tmpV1);

        tmpE1.set(-0.18, 0, -t * 0.36, 'YXZ');
        tmpQ1.setFromEuler(tmpE1);
        av.cardFanGrp.getWorldQuaternion(tmpQ2);
        tmpQ2.multiply(tmpQ1);

        tmpM4.compose(tmpV1, tmpQ2, SCALE_AI);
        oppCardsInst.setMatrixAt(instanceIdx++, tmpM4);
      }
    }
    oppCardsInst.count = instanceIdx;
    oppCardsInst.instanceMatrix.needsUpdate = true;
  }

  function spawnTween({
    card,
    fromScale = SCALE_TABLE,
    toScale = SCALE_TABLE,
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
      tmpE1.set(0, mesh.userData.targetRotY, mesh.userData.targetRotZ, 'YXZ');
      tmpQ1.setFromEuler(tmpE1);
      handVisualGroup.getWorldQuaternion(outQuat);
      outQuat.multiply(tmpQ1);
      return;
    }
    handVisualGroup.getWorldPosition(outPos);
    handVisualGroup.getWorldQuaternion(outQuat);
  }

  function animatePlayerPlay(card, bounceIllegal = false, onMidPoint = null) {
    const sPos = tmpV1.clone();
    const sQuat = tmpQ1.clone();
    const ePos = tmpV2.clone();
    const eQuat = tmpQ2.clone();
    getPlayerCardWorld(card.id, sPos, sQuat);
    const ox = (Math.random() - 0.5) * 0.036;
    const oz = (Math.random() - 0.5) * 0.036;
    const rotZ = (Math.random() - 0.5) * 0.45;
    getDiscardNextTransform(ox, oz, rotZ, ePos, eQuat);

    if (bounceIllegal) {
      hiddenFlyingIds.add(card.id);
      const mesh = playerCardMeshes.get(card.id);
      if (mesh) mesh.visible = false;
      spawnTween({
        card,
        fromScale: SCALE_HAND,
        toScale: SCALE_TABLE,
        showFront: true,
        fromPos: sPos,
        fromQuat: sQuat,
        toPos: ePos,
        toQuat: eQuat,
        arcHeight: 0.28,
        dur: 0.62,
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
      fromScale: SCALE_HAND,
      toScale: SCALE_TABLE,
      showFront: true,
      fromPos: sPos,
      fromQuat: sQuat,
      toPos: ePos,
      toQuat: eQuat,
      arcHeight: 0.3,
      dur: 0.36,
      flipMidAir: true,
      onDone: () => pushDiscardCard(card, ox, oz, rotZ)
    });
  }

  function animateOpponentPlay(avatar, card) {
    if (!avatar) {
      pushDiscardCard(card);
      return;
    }
    const sPos = new THREE.Vector3();
    const sQuat = new THREE.Quaternion();
    avatar.cardFanGrp.updateMatrixWorld(true);
    avatar.cardFanGrp.getWorldPosition(sPos);
    avatar.cardFanGrp.getWorldQuaternion(sQuat);

    const ePos = new THREE.Vector3();
    const eQuat = new THREE.Quaternion();
    const ox = (Math.random() - 0.5) * 0.036;
    const oz = (Math.random() - 0.5) * 0.036;
    const rotZ = (Math.random() - 0.5) * 0.45;
    getDiscardNextTransform(ox, oz, rotZ, ePos, eQuat);

    spawnTween({
      card,
      fromScale: SCALE_AI,
      toScale: SCALE_TABLE,
      showFront: true,
      fromPos: sPos,
      fromQuat: sQuat,
      toPos: ePos,
      toQuat: eQuat,
      arcHeight: 0.34,
      dur: 0.4,
      flipMidAir: true,
      onDone: () => pushDiscardCard(card, ox, oz, rotZ)
    });
  }

  function animateDrawToPlayer(card, delayIdx = 0) {
    const startDraw = () => {
      const sPos = new THREE.Vector3();
      const sQuat = new THREE.Quaternion();
      getDrawPileTopTransform(sPos, sQuat);
      hiddenFlyingIds.add(card.id);
      const mesh = playerCardMeshes.get(card.id);
      if (mesh) mesh.visible = false;

      const ePos = new THREE.Vector3();
      const eQuat = new THREE.Quaternion();
      getPlayerCardWorld(card.id, ePos, eQuat);

      spawnTween({
        card,
        fromScale: SCALE_TABLE,
        toScale: SCALE_HAND,
        showFront: true,
        fromPos: sPos,
        fromQuat: sQuat,
        toPos: ePos,
        toQuat: eQuat,
        targetCardId: card.id,
        arcHeight: 0.25,
        dur: 0.34,
        onDone: () => {
          hiddenFlyingIds.delete(card.id);
          const m = playerCardMeshes.get(card.id);
          if (m) m.visible = true;
        }
      });
    };

    if (delayIdx > 0) setTimeout(startDraw, delayIdx * 110);
    else startDraw();
  }

  function animateDrawToOpponent(avatar, count = 1) {
    if (!avatar) return;
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        const sPos = new THREE.Vector3();
        const sQuat = new THREE.Quaternion();
        getDrawPileTopTransform(sPos, sQuat);
        const ePos = new THREE.Vector3();
        const eQuat = new THREE.Quaternion();
        avatar.cardFanGrp.updateMatrixWorld(true);
        avatar.cardFanGrp.getWorldPosition(ePos);
        avatar.cardFanGrp.getWorldQuaternion(eQuat);
        spawnTween({
          card: { id: -1, color: 'wild', value: 'wild' },
          fromScale: SCALE_TABLE,
          toScale: SCALE_AI,
          showFront: false,
          fromPos: sPos,
          fromQuat: sQuat,
          toPos: ePos,
          toQuat: eQuat,
          arcHeight: 0.26,
          dur: 0.34
        });
      }, i * 110);
    }
  }

  function update(dt, { camYaw, camPitch, hoveredSlotKey, selectedTouchSlotKey, hoveringDraw }) {
    const smoothCam = 1 - Math.exp(-10 * dt);
    const smoothHand = 1 - Math.exp(-12 * dt);
    const smoothHov = 1 - Math.exp(-15 * dt);

    const activeInspectKey = selectedTouchSlotKey || hoveredSlotKey;
    const inspectingHand = Boolean(activeInspectKey);
    const handYawTarget = camYaw * 0.85;
    handPivot.rotation.y = THREE.MathUtils.lerp(
      handPivot.rotation.y,
      handYawTarget,
      inspectingHand ? 0.035 : smoothCam * 0.85
    );

    const wantDrop = inspectingHand
      ? handAnchor.userData.lastDrop || 0
      : THREE.MathUtils.clamp((-camPitch - 0.22) / 0.34, 0, 1);
    const currDrop = THREE.MathUtils.lerp(
      handAnchor.userData.lastDrop || 0,
      wantDrop,
      smoothCam * 0.9
    );
    handAnchor.userData.lastDrop = currDrop;
    handAnchor.position.lerpVectors(HAND_LOCAL_REST, HAND_LOCAL_LOW, currDrop);
    handAnchor.rotation.x = THREE.MathUtils.lerp(-0.28, -0.42, currDrop);

    for (const hp of slotHitMeshes.values()) {
      const u = hp.userData;
      u.currX = THREE.MathUtils.lerp(u.currX, u.targetX, smoothHand);
      u.currY = THREE.MathUtils.lerp(u.currY, u.targetY, smoothHand);
      u.currZ = THREE.MathUtils.lerp(u.currZ, u.targetZ, smoothHand);
      u.currRotY = THREE.MathUtils.lerp(u.currRotY, u.targetRotY, smoothHand);
      u.currRotZ = THREE.MathUtils.lerp(u.currRotZ, u.targetRotZ, smoothHand);
      hp.position.set(u.currX, u.currY, u.currZ);
      hp.rotation.set(0, u.currRotY, u.currRotZ);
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
      const targetLift = isTouchSel ? 0.032 : isMouseHov ? 0.022 : 0;
      u.hoverAmt = THREE.MathUtils.lerp(u.hoverAmt, targetLift, smoothHov);
      const lift = u.hoverAmt;

      mesh.rotation.set(0, u.currRotY, u.currRotZ);
      mesh.position.set(
        u.currBaseX - Math.sin(u.currRotZ) * Math.cos(u.currRotY) * lift,
        u.currBaseY + Math.cos(u.currRotZ) * lift,
        u.currBaseZ + Math.sin(u.currRotZ) * Math.sin(u.currRotY) * lift
      );
    }

    const wantDrawY = drawTopBaseY + (hoveringDraw ? 0.014 : 0);
    drawTopCard.position.y = THREE.MathUtils.lerp(drawTopCard.position.y, wantDrawY, smoothHov);

    for (let i = activeTweens.length - 1; i >= 0; i--) {
      const tw = activeTweens[i];
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.dur);

      if (tw.targetCardId >= 0) {
        getPlayerCardWorld(tw.targetCardId, tw.ePos, tw.eQuat);
      }

      if (tw.bounceIllegal) {
        if (p < 0.38) {
          const u = easeOutCubic(p / 0.38);
          evalCubicBezier(tw.sPos, tw.ePos, tw.arcHeight, u, tw.mesh.position);
          tw.mesh.quaternion.copy(tw.sQuat).slerp(tw.eQuat, u);
        } else if (p < 0.6) {
          if (!tw.midFired) {
            tw.midFired = true;
            tw.onMidPoint?.();
          }
          const s = (p - 0.38) / 0.22;
          const shake = Math.sin(s * Math.PI * 5) * 0.022 * (1 - s * 0.3);
          tw.mesh.position.copy(tw.ePos);
          tw.mesh.position.x += shake;
          tw.mesh.position.y += 0.018 * Math.sin(s * Math.PI);
          tmpE1.set(0, 0, shake * 4.2, 'YXZ');
          tmpQ1.setFromEuler(tmpE1);
          tw.mesh.quaternion.copy(tw.eQuat).multiply(tmpQ1);
        } else {
          const u = easeInOutCubic((p - 0.6) / 0.4);
          evalCubicBezier(tw.ePos, tw.sPos, tw.arcHeight * 0.62, u, tw.mesh.position);
          tw.mesh.quaternion.copy(tw.eQuat).slerp(tw.sQuat, u);
        }
      } else {
        const u = easeInOutCubic(p);
        evalCubicBezier(tw.sPos, tw.ePos, tw.arcHeight, u, tw.mesh.position);
        tw.mesh.quaternion.copy(tw.sQuat).slerp(tw.eQuat, u);
        tw.mesh.scale.lerpVectors(tw.sScale, tw.eScale, u);

        const bank = Math.sin(u * Math.PI);
        if (tw.flipMidAir || tw.bankAmt) {
          tmpE1.set(0, tw.flipMidAir ? bank * 0.28 : 0, bank * tw.bankAmt, 'YXZ');
          tmpQ1.setFromEuler(tmpE1);
          tw.mesh.quaternion.multiply(tmpQ1);
        }
      }

      if (p >= 1) {
        scene.remove(tw.mesh);
        activeTweens.splice(i, 1);
        tw.onDone?.();
      }
    }
  }

  return {
    handPivot,
    handHitGroup,
    drawPileGroup,
    drawHitbox,
    discardHitbox,
    hiddenFlyingIds,
    getSlots: () => currentSlots,
    setFraming,
    clearDiscardPile,
    pushDiscardCard,
    syncPlayerHand,
    updateOpponentFans,
    animatePlayerPlay,
    animateOpponentPlay,
    animateDrawToPlayer,
    animateDrawToOpponent,
    update
  };
}
