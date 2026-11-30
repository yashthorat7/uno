import { EMOTE_DURATION_MS } from '@uno/shared';

const VALID_EMOTES = new Set(['teeth', 'angry', 'sus', 'stare', 'sweat', 'laugh']);

function resetFaceParts(rig, resetEyeScale = false) {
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
    e.lidTop.position.set(0, 0.006, 0.006);
    e.lidTop.rotation.set(0, 0, 0);
    e.lidBot.visible = false;
    e.lidBot.position.set(0, -0.006, 0.006);
    e.lidBot.rotation.set(0, 0, Math.PI);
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

  const { cheekL, cheekR, foreheadTint, blushMat, sweatTintMat } = rig.tints;
  if (cheekL) cheekL.visible = false;
  if (cheekR) cheekR.visible = false;
  blushMat.opacity = 0;
  if (foreheadTint) foreheadTint.visible = false;
  sweatTintMat.opacity = 0;

  const { sweatDrop, sweatDropMat, laughDropL, laughDropR, laughDropMat } = rig.drops;
  if (sweatDrop) sweatDrop.visible = false;
  sweatDropMat.opacity = 0;
  if (laughDropL) laughDropL.visible = false;
  if (laughDropR) laughDropR.visible = false;
  laughDropMat.opacity = 0;
}

function applyFaceEmote(rig, id, elapsed, mix) {
  if (!rig) return;
  resetFaceParts(rig, false);

  if (id === 'teeth') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.036 - 0.032 * mix, 0.006);
      e.lidBot.visible = true;
      e.lidBot.position.set(0, -0.036 + 0.03 * mix, 0.006);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.005 * mix, 0);
      b.mesh.rotation.set(0, 0, b.side * 0.08 * mix);
      b.mesh.scale.setScalar(0.5 + 0.5 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.teeth.visible = true;
    }
    return;
  }

  if (id === 'angry') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.034 - 0.028 * mix, 0.006);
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
    if (rig.tints.cheekL && rig.tints.cheekR) {
      rig.tints.cheekL.visible = true;
      rig.tints.cheekR.visible = true;
      rig.tints.blushMat.color.setHex(0xef4444);
      rig.tints.blushMat.opacity = 0.42 * mix;
    }
    return;
  }

  if (id === 'sus') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1.02, 0.92, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0.009 * mix, -0.002, 0.007);
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.034 - 0.03 * mix, 0.006);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      if (b.side > 0) {
        b.mesh.position.set(0, 0.012 * mix, 0);
        b.mesh.rotation.set(0, 0, -0.18 * mix);
      } else {
        b.mesh.position.set(0, -0.004 * mix, 0);
        b.mesh.rotation.set(0, 0, 0.04 * mix);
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
      e.lidTop.position.set(0, 0.034 - 0.022 * mix, 0.006);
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
      rig.tints.sweatTintMat.opacity = 0.35 * mix;
    }
    if (rig.drops.sweatDrop) {
      const loop = (elapsed * 1.05) % 1;
      rig.drops.sweatDrop.visible = true;
      rig.drops.sweatDrop.position.set(-0.228, 0.095 - loop * 0.15, 0.115);
      rig.drops.sweatDrop.scale.setScalar((0.75 + Math.sin(loop * Math.PI) * 0.35) * mix);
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
    if (rig.tints.cheekL && rig.tints.cheekR) {
      rig.tints.cheekL.visible = true;
      rig.tints.cheekR.visible = true;
      rig.tints.blushMat.color.setHex(0xfb7185);
      rig.tints.blushMat.opacity = 0.36 * mix;
    }
    if (rig.drops.laughDropL && rig.drops.laughDropR) {
      const loop = (elapsed * 1.4) % 1;
      const ts = (0.65 + Math.sin(loop * Math.PI) * 0.25) * mix;
      rig.drops.laughDropL.visible = true;
      rig.drops.laughDropR.visible = true;
      rig.drops.laughDropL.position.set(0.112 + loop * 0.024, -0.006 - loop * 0.038, 0.184);
      rig.drops.laughDropR.position.set(-0.112 - loop * 0.024, -0.006 - loop * 0.038, 0.184);
      rig.drops.laughDropL.scale.setScalar(ts);
      rig.drops.laughDropR.scale.setScalar(ts);
      rig.drops.laughDropMat.opacity = (1 - loop * 0.55) * mix;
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
        av.emoteLockGaze = av.emoteId === 'stare';

        if (av.emoteId === 'teeth') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = -0.04 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 32) * 0.055 * mix;
        } else if (av.emoteId === 'angry') {
          av.emoteHeadYaw = Math.sin(elapsed * 18) * 0.14 * mix;
          av.emoteHeadPitch = 0.09 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 9) * 0.06 * mix;
        } else if (av.emoteId === 'sus') {
          av.emoteHeadYaw = Math.sin(elapsed * 2.2) * 0.14 * mix;
          av.emoteHeadPitch = -0.04 * mix;
          av.emoteHeadRoll = 0.16 * mix;
        } else if (av.emoteId === 'stare') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = 0.03 * mix;
          av.emoteHeadRoll = 0;
        } else if (av.emoteId === 'sweat') {
          av.emoteHeadYaw = Math.sin(elapsed * 12) * 0.04 * mix;
          av.emoteHeadPitch = (-0.05 + Math.sin(elapsed * 16) * 0.03) * mix;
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
