import * as THREE from 'three';
import { EMOTE_DURATION_MS } from '@uno/shared';
import { getHeadSurfaceFrame } from '../avatar/avatarGeos.js';

const VALID_EMOTES = new Set(['sus', 'angry', 'smirk', 'stare', 'sweat', 'laugh']);
const SWEAT_TOP = (() => {
  const f = getHeadSurfaceFrame(0.082, -0.82);
  return f.pos.clone().addScaledVector(f.normal, 0.016);
})();
const SWEAT_BOT = (() => {
  const f = getHeadSurfaceFrame(-0.024, -0.82);
  return f.pos.clone().addScaledVector(f.normal, 0.016);
})();
const TMP_SWEAT_POS = new THREE.Vector3();

export function resetFaceParts(rig, resetEyeScale = false) {
  if (!rig) return;

  for (let i = 0; i < rig.eyes.length; i++) {
    const e = rig.eyes[i];
    e.pill.visible = true;
    e.sclera.visible = false;
    e.sclera.scale.set(1, 1, 1);
    e.pupil.visible = false;
    e.pupil.position.set(0, 0, 0.007);
    e.pupil.scale.set(1, 1, 1);
    e.lidTop.visible = false;
    e.lidTop.position.set(0, 0.006, 0.0115);
    e.lidTop.rotation.set(0, 0, 0);
    e.lidTop.scale.set(1.16, 1.04, 1.08);
    e.lidBot.visible = false;
    e.lidBot.position.set(0, -0.006, 0.0115);
    e.lidBot.rotation.set(0, 0, Math.PI);
    e.lidBot.scale.set(1.16, 1.04, 1.08);
    e.arc.visible = false;
    e.arc.scale.set(1, 1, 1);
    if (resetEyeScale) e.group.scale.set(1, 1, 1);
  }

  for (let i = 0; i < rig.brows.length; i++) {
    const b = rig.brows[i];
    b.pivot.visible = false;
    b.mesh.position.set(0, 0, 0);
    b.mesh.rotation.set(0, 0, 0);
    b.mesh.scale.set(1, 1, 1);
  }

  if (rig.mouth) {
    rig.mouth.smile.visible = true;
    rig.mouth.frown.visible = false;
    rig.mouth.smirk.visible = false;
    rig.mouth.flat.visible = false;
    rig.mouth.wavy.visible = false;
    rig.mouth.teeth.visible = false;
    rig.mouth.laugh.visible = false;
    rig.mouth.laugh.scale.set(1, 1, 1);
  }

  const { foreheadTint, sweatTintMat } = rig.tints;
  if (foreheadTint) foreheadTint.visible = false;
  sweatTintMat.opacity = 0;

  const { sweatDrop, sweatDropMat, laughDropL, laughDropR, laughDropMat } = rig.drops;
  if (sweatDrop) sweatDrop.visible = false;
  sweatDropMat.opacity = 0;
  if (laughDropL) laughDropL.visible = false;
  if (laughDropR) laughDropR.visible = false;
  laughDropMat.opacity = 0;
}

export function applyFaceEmote(rig, id, elapsed, mix) {
  if (!rig) return;
  resetFaceParts(rig, false);

  if (id === 'sus') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1.02, 0.95, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, -0.002, 0.007);
      e.pupil.scale.set(0.82, 0.82, 1);
      e.lidTop.visible = true;
      const topY = e.side > 0 ? 0.036 - 0.017 * mix : 0.036 - 0.028 * mix;
      e.lidTop.position.set(0, topY, 0.0115);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      if (b.side > 0) {
        b.mesh.position.set(0, 0.018 * mix, 0);
        b.mesh.rotation.set(0, 0, -0.06 * mix);
      } else {
        b.mesh.position.set(0, -0.008 * mix, 0);
        b.mesh.rotation.set(0, 0, -0.22 * mix);
      }
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.flat.visible = true;
    }
    return;
  }

  if (id === 'angry') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.034 - 0.028 * mix, 0.0115);
      e.lidTop.rotation.z = e.side * 0.36 * mix;
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(-b.side * 0.004 * mix, -0.006 * mix, 0.002);
      b.mesh.rotation.set(0, 0, b.side * 0.42 * mix);
      b.mesh.scale.set(1.12, 1.15, 1);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.frown.visible = true;
    }
    return;
  }

  if (id === 'smirk') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1.04, 0.96, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0.0075 * mix, -0.004, 0.007);
      e.pupil.scale.set(0.84, 0.84, 1);
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.036 - 0.025 * mix, 0.0115);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      if (b.side > 0) {
        b.mesh.position.set(0, 0.015 * mix, 0);
        b.mesh.rotation.set(0, 0, 0.1 * mix);
      } else {
        b.mesh.position.set(0, -0.003 * mix, 0);
        b.mesh.rotation.set(0, 0, -0.08 * mix);
      }
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.smirk.visible = true;
    }
    return;
  }

  if (id === 'stare') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.group.scale.set(1, 1, 1);
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1 + 0.14 * mix, 1 + 0.12 * mix, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, 0, 0.007);
      e.pupil.scale.set(0.55, 0.48, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.008 * mix, 0);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.flat.visible = true;
    }
    return;
  }

  if (id === 'sweat') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1.04, 1.02, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, -0.003, 0.007);
      e.pupil.scale.set(0.85, 0.8, 1);
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.034 - 0.022 * mix, 0.0115);
      e.lidTop.rotation.z = -e.side * 0.24 * mix;
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.006 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.3 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.wavy.visible = true;
    }
    if (rig.tints.foreheadTint) {
      rig.tints.foreheadTint.visible = true;
      rig.tints.sweatTintMat.opacity = 0.55 * mix;
    }
    if (rig.drops.sweatDrop) {
      const loop = (elapsed * 1.05) % 1;
      rig.drops.sweatDrop.visible = true;
      TMP_SWEAT_POS.lerpVectors(SWEAT_TOP, SWEAT_BOT, loop);
      rig.drops.sweatDrop.position.copy(TMP_SWEAT_POS);
      rig.drops.sweatDrop.scale.setScalar((0.72 + Math.sin(loop * Math.PI) * 0.32) * mix);
      rig.drops.sweatDropMat.opacity = (1 - loop * 0.65) * mix;
    }
    return;
  }

  if (id === 'laugh') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.group.scale.set(1, 1, 1);
      e.pill.visible = false;
      e.arc.visible = true;
      e.arc.scale.set(1.12, 1.05, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.011 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.14 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.laugh.visible = true;
      const bounce = 0.92 + Math.abs(Math.sin(elapsed * 12)) * 0.14;
      rig.mouth.laugh.scale.set(0.85 + 0.15 * mix, mix * bounce, 1);
    }
    if (rig.drops.laughDropL && rig.drops.laughDropR) {
      const loop = (elapsed * 1.4) % 1;
      const ts = (0.65 + Math.sin(loop * Math.PI) * 0.25) * mix;
      const dropZ = rig.hidesEyes ? 0.228 : 0.184;
      rig.drops.laughDropL.visible = true;
      rig.drops.laughDropR.visible = true;
      rig.drops.laughDropL.position.set(0.112 + loop * 0.024, -0.006 - loop * 0.038, dropZ);
      rig.drops.laughDropR.position.set(-0.112 - loop * 0.024, -0.006 - loop * 0.038, dropZ);
      rig.drops.laughDropL.scale.setScalar(ts);
      rig.drops.laughDropR.scale.setScalar(ts);
      rig.drops.laughDropMat.opacity = (1 - loop * 0.55) * mix;
    }
    return;
  }

  if (id === 'cry') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1.04, 0.94, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, -0.004, 0.007);
      e.pupil.scale.set(0.86, 0.86, 1);
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.029 - 0.016 * mix, 0.0115);
      e.lidTop.rotation.z = e.side * 0.28 * mix;
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.01 * mix, 0);
      b.mesh.rotation.set(0, 0, b.side * 0.34 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.frown.visible = true;
      rig.mouth.frown.scale.set(1.06, 0.92 + Math.abs(Math.sin(elapsed * 8)) * 0.14, 1);
    }
    if (rig.drops.laughDropL && rig.drops.laughDropR) {
      const loop = (elapsed * 1.35) % 1;
      const ts = (0.72 + Math.sin(loop * Math.PI) * 0.22) * mix;
      const dropZ = rig.hidesEyes ? 0.228 : 0.184;
      rig.drops.laughDropL.visible = true;
      rig.drops.laughDropR.visible = true;
      rig.drops.laughDropL.position.set(0.088, -0.012 - loop * 0.056, dropZ);
      rig.drops.laughDropR.position.set(-0.088, -0.012 - loop * 0.056, dropZ);
      rig.drops.laughDropL.scale.setScalar(ts);
      rig.drops.laughDropR.scale.setScalar(ts);
      rig.drops.laughDropMat.opacity = (1 - loop * 0.45) * mix;
    }
  }
}

export function createEmoteSystem() {
  const durationSec = EMOTE_DURATION_MS / 1000;

  function triggerEmote(avatar, payload) {
    if (!avatar || !payload || payload.type !== 'face' || !VALID_EMOTES.has(payload.id)) return;
    avatar.emoteId = payload.id;
    avatar.emojiTimer = durationSec;
  }

  function update(dt, avatars) {
    for (let i = 0; i < avatars.length; i++) {
      const av = avatars[i];
      if (!av) continue;

      if (av.emojiTimer > 0) {
        av.emojiTimer = Math.max(0, av.emojiTimer - dt);
        const elapsed = durationSec - av.emojiTimer;
        const inMix = Math.min(1, elapsed / 0.14);
        const outMix = av.emojiTimer < 0.35 ? av.emojiTimer / 0.35 : 1;
        const mix = inMix * outMix;

        if (av.emojiTimer === 0) {
          resetFaceParts(av.faceRig, true);
          av.emoteId = null;
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = 0;
          av.emoteHeadRoll = 0;
          av.emoteLockGaze = false;
          continue;
        }

        applyFaceEmote(av.faceRig, av.emoteId, elapsed, mix);
        av.emoteLockGaze = false;

        if (av.emoteId === 'sus') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = 0.05 * mix;
          av.emoteHeadRoll = 0.11 * mix;
        } else if (av.emoteId === 'angry') {
          av.emoteHeadYaw = Math.sin(elapsed * 18) * 0.12 * mix;
          av.emoteHeadPitch = 0.09 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 9) * 0.06 * mix;
        } else if (av.emoteId === 'smirk') {
          av.emoteHeadYaw = Math.sin(elapsed * 2.2) * 0.08 * mix;
          av.emoteHeadPitch = -0.03 * mix;
          av.emoteHeadRoll = 0.14 * mix;
        } else if (av.emoteId === 'stare') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = 0.035 * mix;
          av.emoteHeadRoll = 0;
        } else if (av.emoteId === 'sweat') {
          av.emoteHeadYaw = Math.sin(elapsed * 12) * 0.04 * mix;
          av.emoteHeadPitch = (-0.04 + Math.sin(elapsed * 16) * 0.03) * mix;
          av.emoteHeadRoll = -0.06 * mix;
        } else if (av.emoteId === 'laugh') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = -Math.abs(Math.sin(elapsed * 12)) * 0.12 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 6) * 0.08 * mix;
        } else {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = 0;
          av.emoteHeadRoll = 0;
        }
      } else if (av.emoteId) {
        resetFaceParts(av.faceRig, true);
        av.emoteId = null;
        av.emoteHeadYaw = 0;
        av.emoteHeadPitch = 0;
        av.emoteHeadRoll = 0;
        av.emoteLockGaze = false;
      }
    }
  }

  function dispose() {}

  return { triggerEmote, update, dispose };
}
