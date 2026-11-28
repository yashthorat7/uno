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
    }
  }

  function update(dt, avatars) {
    for (const av of avatars) {
      if (!av.faceEmojiPlane) continue;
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
  }

  function dispose() {
    for (const tex of emojiTexCache.values()) tex.dispose();
    emojiTexCache.clear();
  }

  return { triggerEmote, update, dispose };
}
