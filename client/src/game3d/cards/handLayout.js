import * as THREE from 'three';
import { isTwinEligible } from '@uno/shared';
import { CARD_D, CARD_H, CARD_W } from './cardAtlas.js';

export const HAND_RX = 0.16;

export function hashCardSeed(card, salt = 0) {
  const id = Number.isFinite(card?.id) ? card.id : 1;
  let x = (id * 2654435761 + salt * 374761393) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 1274126177) >>> 0;
  return (x >>> 0) / 4294967296;
}

export function buildPlayerSlots(hand, mergeMode) {
  if (!mergeMode) {
    return hand.map((card) => ({ slotKey: String(card.id), cards: [card] }));
  }
  const slots = [];
  const twinMap = new Map();
  for (const card of hand) {
    if (isTwinEligible(card)) {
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

export function computeHandArch(slotCount, cfg) {
  const s = 0.38 * cfg.handScale;
  const dist = cfg.handDist;
  const step = slotCount > 20 ? (19 * cfg.cardStep) / (slotCount - 1) : cfg.cardStep;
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
  const betaScale = slotCount <= 1 ? 0 : slotCount === 2 ? 0.3 : slotCount === 3 ? 0.65 : 1;
  return {
    s,
    dist,
    step,
    slopeLimit,
    archScaleX,
    archDepthGain,
    betaEff: beta * betaScale
  };
}

export function computeSlotPose(sIdx, slotCount, cfg, arch) {
  // constant x step keeps spacing equal
  const u = (sIdx - (slotCount - 1) / 2) * arch.step;
  const archAng = Math.atan(u / Math.max(0.35, arch.dist));
  const slopeAng = Math.atan(arch.slopeLimit * Math.tanh(u / arch.archScaleX));
  return {
    tx: u,
    tz: -arch.dist + arch.archDepthGain * Math.log(Math.cosh(u / arch.archScaleX)),
    ty: cfg.handY - archAng * archAng * 0.042,
    rY: -slopeAng + arch.betaEff,
    rZ: -archAng * 0.22
  };
}

export function computeTargetSlotIdx(fromIdx, dragX, slotCount, cfg) {
  if (slotCount <= 1 || fromIdx < 0) return fromIdx;
  const arch = computeHandArch(slotCount, cfg);
  const draggedX = computeSlotPose(fromIdx, slotCount, cfg, arch).tx + dragX;
  let targetIdx = fromIdx;
  let bestDist = Infinity;
  for (let i = 0; i < slotCount; i++) {
    const dist = Math.abs(draggedX - computeSlotPose(i, slotCount, cfg, arch).tx);
    if (dist < bestDist) {
      bestDist = dist;
      targetIdx = i;
    }
  }
  return targetIdx;
}
