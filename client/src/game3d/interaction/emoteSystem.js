import * as THREE from 'three';
import { EMOTE_DURATION_MS } from '@uno/shared';

const emojiTexCache = new Map();
let sweatDropTex = null;

function drawBaseCircle(ctx, topCol, botCol, borderCol = '#1E202B') {
  const g = ctx.createLinearGradient(0, 14, 0, 178);
  g.addColorStop(0, topCol);
  g.addColorStop(1, botCol);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(96, 96, 80, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = borderCol;
  ctx.stroke();
}

function drawEmoteCanvas(id, glyph) {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (id === 'teeth') {
    drawBaseCircle(ctx, '#FFE066', '#F7B500');
    ctx.strokeStyle = '#1E202B';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(52, 74);
    ctx.lineTo(74, 70);
    ctx.moveTo(140, 74);
    ctx.lineTo(118, 70);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#1E202B';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.roundRect(44, 108, 104, 38, 18);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(46, 127);
    ctx.lineTo(146, 127);
    for (const x of [70, 96, 122]) {
      ctx.moveTo(x, 110);
      ctx.lineTo(x, 144);
    }
    ctx.stroke();
  } else if (id === 'angry') {
    drawBaseCircle(ctx, '#FF7043', '#E53935');
    ctx.strokeStyle = '#1E202B';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(48, 60);
    ctx.lineTo(82, 78);
    ctx.moveTo(144, 60);
    ctx.lineTo(110, 78);
    ctx.stroke();

    ctx.fillStyle = '#1E202B';
    ctx.beginPath();
    ctx.arc(68, 92, 9, 0, Math.PI * 2);
    ctx.arc(124, 92, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(64, 138);
    ctx.quadraticCurveTo(96, 114, 128, 138);
    ctx.stroke();
  } else if (id === 'sus') {
    drawBaseCircle(ctx, '#FFE066', '#F59E0B');
    ctx.strokeStyle = '#1E202B';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(48, 70);
    ctx.lineTo(82, 70);
    ctx.moveTo(112, 62);
    ctx.quadraticCurveTo(128, 52, 146, 62);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(50, 78, 30, 14);
    ctx.fillRect(112, 78, 30, 14);
    ctx.fillStyle = '#1E202B';
    ctx.beginPath();
    ctx.arc(71, 85, 6.5, 0, Math.PI * 2);
    ctx.arc(133, 85, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(74, 130);
    ctx.lineTo(124, 126);
    ctx.stroke();
  } else if (id === 'stare') {
    drawBaseCircle(ctx, '#FFF4B8', '#F7C948');
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#1E202B';
    ctx.lineWidth = 6;
    for (const cx of [66, 126]) {
      ctx.beginPath();
      ctx.arc(cx, 82, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1E202B';
      ctx.beginPath();
      ctx.arc(cx, 82, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
    }
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(68, 134);
    ctx.lineTo(124, 134);
    ctx.stroke();
  } else if (id === 'sweat') {
    drawBaseCircle(ctx, '#FFE066', '#F7B500');
    const tint = ctx.createLinearGradient(0, 16, 0, 96);
    tint.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
    tint.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.arc(96, 96, 76, Math.PI, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#1E202B';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(50, 68);
    ctx.quadraticCurveTo(64, 56, 78, 64);
    ctx.moveTo(142, 68);
    ctx.quadraticCurveTo(128, 56, 114, 64);
    ctx.stroke();

    ctx.fillStyle = '#1E202B';
    ctx.beginPath();
    ctx.arc(66, 90, 9.5, 0, Math.PI * 2);
    ctx.arc(126, 90, 9.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(64, 134);
    ctx.quadraticCurveTo(80, 122, 96, 134);
    ctx.quadraticCurveTo(112, 146, 128, 132);
    ctx.stroke();
  } else if (id === 'laugh') {
    drawBaseCircle(ctx, '#FFE066', '#F7B500');
    ctx.strokeStyle = '#1E202B';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(52, 84);
    ctx.quadraticCurveTo(66, 66, 80, 84);
    ctx.moveTo(112, 84);
    ctx.quadraticCurveTo(126, 66, 140, 84);
    ctx.stroke();

    ctx.fillStyle = '#B91C1C';
    ctx.strokeStyle = '#1E202B';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(54, 108);
    ctx.lineTo(138, 108);
    ctx.arc(96, 108, 42, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(62, 111, 68, 11);
  } else {
    ctx.font = '112px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph || '😄', 96, 102);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getEmojiTexture(id, glyph) {
  const key = id || glyph;
  if (emojiTexCache.has(key)) return emojiTexCache.get(key);
  const tex = drawEmoteCanvas(id, glyph);
  emojiTexCache.set(key, tex);
  return tex;
}

function getSweatDropTexture() {
  if (sweatDropTex) return sweatDropTex;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#38BDF8';
  ctx.strokeStyle = '#1E202B';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(48, 12);
  ctx.bezierCurveTo(72, 42, 74, 62, 48, 82);
  ctx.bezierCurveTo(22, 62, 24, 42, 48, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#E0F2FE';
  ctx.beginPath();
  ctx.ellipse(40, 56, 5, 10, -0.3, 0, Math.PI * 2);
  ctx.fill();
  sweatDropTex = new THREE.CanvasTexture(c);
  sweatDropTex.colorSpace = THREE.SRGBColorSpace;
  return sweatDropTex;
}

export function createEmoteSystem() {
  const durationSec = EMOTE_DURATION_MS / 1000;

  function triggerEmote(avatar, payload) {
    if (!avatar || !payload) return;
    if (payload.type === 'face' && (payload.id || payload.glyph) && avatar.faceEmojiPlane) {
      avatar.faceEmojiPlane.material.map = getEmojiTexture(payload.id, payload.glyph);
      avatar.faceEmojiPlane.material.needsUpdate = true;
      avatar.faceEmojiPlane.material.opacity = 1;
      avatar.faceEmojiPlane.visible = true;
      avatar.emoteId = payload.id || null;
      avatar.emojiTimer = durationSec;
      if (avatar.sweatDropPlane) {
        if (payload.id === 'sweat') {
          avatar.sweatDropPlane.material.map = getSweatDropTexture();
          avatar.sweatDropPlane.material.needsUpdate = true;
          avatar.sweatDropPlane.visible = true;
        } else {
          avatar.sweatDropPlane.visible = false;
        }
      }
    }
  }

  function update(dt, avatars) {
    for (const av of avatars) {
      if (!av.faceEmojiPlane) continue;
      if (av.emojiTimer > 0) {
        av.emojiTimer = Math.max(0, av.emojiTimer - dt);
        const elapsed = durationSec - av.emojiTimer;
        const pop = Math.min(1, elapsed * 7);
        const bounce = 0.31 + Math.sin(pop * Math.PI * 0.8) * 0.06;
        const alpha = av.emojiTimer < 0.35 ? av.emojiTimer / 0.35 : 1;
        av.faceEmojiPlane.scale.set(bounce, bounce, 1);
        av.faceEmojiPlane.material.opacity = alpha;

        av.emoteLockGaze = av.emoteId === 'stare';
        if (av.emoteId === 'teeth') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = -0.05;
          av.emoteHeadRoll = Math.sin(elapsed * 34) * 0.055;
        } else if (av.emoteId === 'angry') {
          av.emoteHeadYaw = Math.sin(elapsed * 20) * 0.14;
          av.emoteHeadPitch = 0.08;
          av.emoteHeadRoll = Math.sin(elapsed * 10) * 0.06;
        } else if (av.emoteId === 'sus') {
          av.emoteHeadYaw = Math.sin(elapsed * 2.2) * 0.14;
          av.emoteHeadPitch = -0.04;
          av.emoteHeadRoll = 0.16;
        } else if (av.emoteId === 'stare') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = 0.03;
          av.emoteHeadRoll = 0;
        } else if (av.emoteId === 'sweat') {
          av.emoteHeadYaw = Math.sin(elapsed * 12) * 0.04;
          av.emoteHeadPitch = -0.06 + Math.sin(elapsed * 16) * 0.035;
          av.emoteHeadRoll = -0.06;
          if (av.sweatDropPlane) {
            const loop = (elapsed * 1.15) % 1;
            av.sweatDropPlane.visible = true;
            av.sweatDropPlane.position.set(0.34, 0.28 - loop * 0.44, 0.02);
            av.sweatDropPlane.material.opacity = alpha * (1 - loop * 0.55);
          }
        } else if (av.emoteId === 'laugh') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = -Math.abs(Math.sin(elapsed * 12)) * 0.11;
          av.emoteHeadRoll = Math.sin(elapsed * 6) * 0.08;
        } else {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = 0;
          av.emoteHeadRoll = 0;
        }
      } else if (av.faceEmojiPlane.visible) {
        av.faceEmojiPlane.visible = false;
        av.faceEmojiPlane.material.opacity = 0;
        if (av.sweatDropPlane) av.sweatDropPlane.visible = false;
        av.emoteId = null;
        av.emoteHeadYaw = 0;
        av.emoteHeadPitch = 0;
        av.emoteHeadRoll = 0;
        av.emoteLockGaze = false;
      }
    }
  }

  function dispose() {
    for (const tex of emojiTexCache.values()) tex.dispose();
    emojiTexCache.clear();
    sweatDropTex?.dispose();
    sweatDropTex = null;
  }

  return { triggerEmote, update, dispose };
}
