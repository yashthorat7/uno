import * as THREE from 'three';
import { disposeSceneObject } from '../core/scratch.js';
import { PILE_Z } from '../room/seatingLayout.js';
import { createFriendAvatar, createPaperCap } from './avatarBuilder.js';

const RANK_STYLE = Object.freeze({
  1: { bgTop: '#FFE45E', bgBot: '#F59E0B', border: '#FFFBEB', text: '#1E202B' },
  2: { bgTop: '#F1F5F9', bgBot: '#CBD5E1', border: '#FFFFFF', text: '#1E202B' },
  3: { bgTop: '#F5B076', bgBot: '#C26A2B', border: '#FFF3E6', text: '#1E202B' },
  last: { bgTop: '#2B2F42', bgBot: '#171923', border: '#E2E8F0', text: '#FFFFFF' }
});

const CAM_TARGET = new THREE.Vector3();
const LOOK_TARGET = new THREE.Vector3();

function drawPill(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function createPodiumBadgeTexture(rank, name) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 76;
  const ctx = c.getContext('2d');
  const style = RANK_STYLE[rank] || RANK_STYLE.last;
  const cleanName = String(name || 'Player').trim().slice(0, 11) || 'Player';
  const label = `#${rank} ${cleanName}`;

  ctx.save();
  drawPill(ctx, 10, 10, 236, 56, 28);
  const gr = ctx.createLinearGradient(0, 10, 0, 66);
  gr.addColorStop(0, style.bgTop);
  gr.addColorStop(1, style.bgBot);
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = style.border;
  ctx.stroke();

  ctx.font = '700 26px "Fredoka", "Archivo", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = style.text;
  ctx.fillText(label, 128, 39);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRankBadgeSprite(rank, name) {
  const tex = createPodiumBadgeTexture(rank, name);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 72;
  return sprite;
}

export function createWinnerStage(scene, sharedGeoSet) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  let active = false;
  let currentSig = '';
  let entries = [];
  let camBlend = 0;

  function clear() {
    active = false;
    currentSig = '';
    camBlend = 0;
    entries = [];
    group.visible = false;
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeSceneObject(child, sharedGeoSet);
    }
  }

  function computeLayoutParams(aspect, vh) {
    const portrait = aspect < 0.85;
    const shortLand = aspect > 1.3 && vh > 0 && vh < 520;
    const spreadX = portrait ? 0.44 : shortLand ? 0.58 : 0.62;
    const camY = portrait ? 0.96 : shortLand ? 0.84 : 0.90;
    const camZ = PILE_Z + (portrait ? 2.55 : shortLand ? 2.02 : 2.05);
    const lookY = portrait ? 0.43 : shortLand ? 0.42 : 0.46;
    return { spreadX, camY, camZ, lookY };
  }

  function positionEntries(aspect, vh) {
    const { spreadX } = computeLayoutParams(aspect, vh);
    const total = entries.length;
    const lastEntries = entries.filter((e) => e.rank >= 4);
    const lastCount = lastEntries.length;
    const lastScale = lastCount > 5 ? 0.46 : lastCount > 3 ? 0.52 : 0.58;
    const lastSpan = Math.min(spreadX * 2.25, (lastCount - 1) * 0.36);

    for (const item of entries) {
      const { av, badge, rank, lastIndex } = item;
      if (rank === 1) {
        const x = total === 2 ? -spreadX * 0.48 : 0;
        const z = total === 2 ? PILE_Z + 0.04 : PILE_Z + 0.08;
        const s = 1.08;
        av.root.position.set(x, 0.08, z);
        av.root.scale.setScalar(s);
        badge.position.set(x, 0.06, z + 0.34);
        badge.scale.set(0.46, 0.136, 1);
      } else if (rank === 2) {
        const x = total === 2 ? spreadX * 0.52 : -spreadX;
        const z = PILE_Z - 0.05;
        av.root.position.set(x, 0.02, z);
        av.root.scale.setScalar(0.96);
        badge.position.set(x, 0.03, z + 0.31);
        badge.scale.set(0.42, 0.124, 1);
      } else if (rank === 3) {
        const x = spreadX;
        const z = PILE_Z - 0.05;
        av.root.position.set(x, 0.0, z);
        av.root.scale.setScalar(0.92);
        badge.position.set(x, 0.02, z + 0.31);
        badge.scale.set(0.42, 0.124, 1);
      } else {
        const x =
          lastCount <= 1 ? 0 : -lastSpan * 0.5 + (lastIndex / (lastCount - 1)) * lastSpan;
        const z = PILE_Z + 0.56;
        // place head-only bust cleanly on the rug foreground
        const baseHeadY = -0.558 * lastScale + 0.06;
        av.root.position.set(x, baseHeadY, z);
        av.root.scale.setScalar(lastScale);
        badge.position.set(x, 0.045, z + 0.16);
        badge.scale.set(0.32, 0.095, 1);
      }
      av.root.rotation.set(0, 0, 0);
    }
  }

  function syncPodium(podium = [], players = [], aspect = 16 / 9, vh = 800, shadows = false) {
    if (!Array.isArray(podium) || podium.length === 0) {
      if (active) clear();
      return false;
    }

    const playerById = new Map((players || []).map((p) => [p.id, p]));
    const sig = podium
      .map(
        (p) =>
          `${p.id}:${p.rank}:${p.name}:${p.left ? 1 : 0}:${JSON.stringify(
            p.avatarConfig || playerById.get(p.id)?.avatarConfig || null
          )}`
      )
      .join('|');

    if (sig === currentSig && active) {
      positionEntries(aspect, vh);
      return true;
    }

    clear();
    active = true;
    currentSig = sig;
    group.visible = true;
    camBlend = 0;

    let lastCounter = 0;
    for (let i = 0; i < podium.length; i++) {
      const entry = podium[i];
      const player = playerById.get(entry.id) || {};
      const seat = {
        id: entry.id,
        name: entry.name || player.name || 'Player',
        seatIndex: i,
        avatarConfig: entry.avatarConfig || player.avatarConfig || {},
        x: 0,
        z: 0,
        rotY: 0
      };
      const av = createFriendAvatar(seat, { withGameAttachments: false });
      av.root.traverse((n) => {
        if (n.isMesh && n.material?.visible !== false) n.castShadow = shadows;
      });

      const rank = entry.rank || i + 1;
      const isLeft = Boolean(entry.left);
      const mode = isLeft
        ? 'neutral'
        : rank === 1
          ? 'first'
          : rank === 2
            ? 'second'
            : rank === 3
              ? 'third'
              : 'last';
      const lastIndex = isLeft || rank >= 4 ? lastCounter++ : -1;

      if (!isLeft && rank >= 1 && rank <= 3) {
        const cap = createPaperCap(rank);
        if (cap) {
          av.capMount.add(cap);
          av.capMount.visible = true;
          av.capMount.scale.setScalar(1);
          av.hasCap = true;
        }
      } else {
        av.setFaceOnly?.(true);
      }

      const badge = createRankBadgeSprite(rank, seat.name);
      group.add(av.root, badge);
      entries.push({
        av,
        badge,
        rank,
        mode,
        phase: i * 1.37,
        lastIndex
      });
    }

    positionEntries(aspect, vh);
    return true;
  }

  function update(dt, sec, camera, aspect = 16 / 9, vh = 800) {
    if (!active) return;

    const { camY, camZ, lookY } = computeLayoutParams(aspect, vh);
    camBlend = Math.min(1, camBlend + dt * 2.4);
    const k = 1 - Math.exp(-5.2 * dt);
    CAM_TARGET.set(0, camY, camZ);
    LOOK_TARGET.set(0, lookY, PILE_Z);

    camera.position.lerp(CAM_TARGET, k);
    camera.lookAt(LOOK_TARGET);

    for (let i = 0; i < entries.length; i++) {
      const item = entries[i];
      item.av.updateCelebration?.(item.mode, sec, item.phase);
    }
  }

  return {
    isActive: () => active,
    syncPodium,
    positionEntries,
    update,
    clear,
    dispose: clear
  };
}
