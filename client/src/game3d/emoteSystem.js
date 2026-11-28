import * as THREE from 'three';
import { EMOTE_DURATION_MS } from '@uno/shared';

const emojiTexCache = new Map();

function getEmojiTexture(glyph) {
  if (emojiTexCache.has(glyph)) return emojiTexCache.get(glyph);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = '88px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  emojiTexCache.set(glyph, tex);
  return tex;
}

export function createEmoteSystem() {
  const durationSec = EMOTE_DURATION_MS / 1000;

  function triggerEmote(avatar, payload) {
    if (!avatar || !payload) return;
    if (payload.type === 'face' && payload.glyph && avatar.faceEmojiPlane) {
      avatar.faceEmojiPlane.material.map = getEmojiTexture(payload.glyph);
      avatar.faceEmojiPlane.material.needsUpdate = true;
      avatar.faceEmojiPlane.material.opacity = 1;
      avatar.faceEmojiPlane.visible = true;
      avatar.emojiTimer = durationSec;
    } else if (payload.type === 'dance' && payload.id) {
      avatar.danceId = payload.id;
      avatar.danceTimer = durationSec;
    }
  }

  function update(dt, sec, avatars) {
    const smooth = 1 - Math.exp(-8 * dt);
    for (const av of avatars) {
      if (av.faceEmojiPlane) {
        if (av.emojiTimer > 0) {
          av.emojiTimer = Math.max(0, av.emojiTimer - dt);
          const pop = Math.min(1, (durationSec - av.emojiTimer) * 7);
          const bounce = 0.28 + Math.sin(pop * Math.PI * 0.8) * 0.06;
          av.faceEmojiPlane.scale.set(bounce, bounce, 1);
          av.faceEmojiPlane.material.opacity = av.emojiTimer < 0.35 ? av.emojiTimer / 0.35 : 1;
        } else if (av.faceEmojiPlane.visible) {
          av.faceEmojiPlane.visible = false;
          av.faceEmojiPlane.material.opacity = 0;
        }
      }

      if (av.danceTimer > 0) {
        av.danceTimer = Math.max(0, av.danceTimer - dt);
        const t = sec * 8;
        if (av.danceId === 'bounce') {
          av.upper.position.y = 0.12 + Math.abs(Math.sin(t)) * 0.05;
          av.armsGrp.position.y = Math.sin(t) * 0.04;
        } else if (av.danceId === 'wiggle') {
          av.upper.rotation.z = Math.sin(t * 0.9) * 0.12;
          av.headGrp.rotation.z = -Math.sin(t * 0.9) * 0.14;
        } else if (av.danceId === 'nod') {
          av.headGrp.rotation.x = Math.sin(t * 1.1) * 0.22;
        } else if (av.danceId === 'cheer') {
          av.armsGrp.position.y = 0.12 + Math.abs(Math.sin(t)) * 0.06;
          av.armsGrp.rotation.x = -0.65;
        } else if (av.danceId === 'spin') {
          av.upper.rotation.y = (durationSec - av.danceTimer) * 5.4;
          av.upper.position.y = 0.12 + Math.abs(Math.sin(t * 0.8)) * 0.035;
        } else if (av.danceId === 'wave') {
          av.armsGrp.position.y = 0.07;
          av.armsGrp.rotation.z = Math.sin(t * 1.1) * 0.26;
          av.headGrp.rotation.z = Math.sin(t * 1.1) * 0.1;
        }
      } else {
        av.upper.position.y = THREE.MathUtils.lerp(av.upper.position.y, 0.12, smooth);
        av.upper.rotation.z = THREE.MathUtils.lerp(av.upper.rotation.z, 0, smooth);
        av.upper.rotation.y = THREE.MathUtils.lerp(av.upper.rotation.y, 0, smooth);
        av.headGrp.rotation.z = THREE.MathUtils.lerp(av.headGrp.rotation.z, 0, smooth);
        av.armsGrp.position.y = THREE.MathUtils.lerp(av.armsGrp.position.y, 0, smooth);
        av.armsGrp.rotation.x = THREE.MathUtils.lerp(av.armsGrp.rotation.x, 0, smooth);
        av.armsGrp.rotation.z = THREE.MathUtils.lerp(av.armsGrp.rotation.z, 0, smooth);
      }
    }
  }

  function dispose() {
    for (const tex of emojiTexCache.values()) tex.dispose();
    emojiTexCache.clear();
  }

  return { triggerEmote, update, dispose };
}
