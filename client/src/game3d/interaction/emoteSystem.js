import { EMOTE_DURATION_MS } from '@uno/shared';

const VALID_EMOTES = new Set([
  'laugh',
  'smirk',
  'shock',
  'cry',
  'joy',
  'confused',
  'angry',
  'tongue',
  'devil'
]);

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
    e.arc.rotation.set(0, 0, Math.PI * 0.075);
    e.arc.scale.set(1, 1, 1);
    if (e.glint) e.glint.visible = false;
    if (e.joyTear) e.joyTear.visible = false;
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
    rig.mouth.frown.scale.set(1, 1, 1);
    rig.mouth.smirk.visible = false;
    rig.mouth.flat.visible = false;
    rig.mouth.wavy.visible = false;
    rig.mouth.wavy.scale.set(1, 1, 1);
    rig.mouth.teeth.visible = false;
    rig.mouth.laugh.visible = false;
    rig.mouth.laugh.scale.set(1, 1, 1);
    if (rig.mouth.shock) {
      rig.mouth.shock.visible = false;
      rig.mouth.shock.scale.set(1, 1, 1);
    }
    if (rig.mouth.tongue) {
      rig.mouth.tongue.visible = false;
      rig.mouth.tongue.scale.set(1, 1, 1);
      rig.mouth.tongue.rotation.set(0, 0, 0);
    }
    if (rig.mouth.tongueMesh) {
      rig.mouth.tongueMesh.rotation.set(0, 0, 0);
      rig.mouth.tongueMesh.scale.set(1, 1, 1);
    }
  }

  const { foreheadTint, sweatTintMat, angryTint, angryTintMat } = rig.tints;
  if (foreheadTint) foreheadTint.visible = false;
  sweatTintMat.opacity = 0;
  if (angryTint) angryTint.visible = false;
  if (angryTintMat) angryTintMat.opacity = 0;

  const {
    sweatDrop,
    sweatDropMat,
    laughDropL,
    laughDropR,
    laughDropMat,
    tearWaveL,
    tearWaveR,
    tearWaveMat,
    joyTearL,
    joyTearR,
    joyTearMat
  } = rig.drops;
  if (sweatDrop) sweatDrop.visible = false;
  sweatDropMat.opacity = 0;
  if (laughDropL) laughDropL.visible = false;
  if (laughDropR) laughDropR.visible = false;
  laughDropMat.opacity = 0;
  if (tearWaveL) {
    tearWaveL.visible = false;
    tearWaveL.scale.set(1, 1, 1);
  }
  if (tearWaveR) {
    tearWaveR.visible = false;
    tearWaveR.scale.set(1, 1, 1);
  }
  if (tearWaveMat) tearWaveMat.opacity = 0;
  if (joyTearL) joyTearL.visible = false;
  if (joyTearR) joyTearR.visible = false;
  if (joyTearMat) joyTearMat.opacity = 0;

  if (rig.extras) {
    const { eyeGlintL, eyeGlintR, devilHornL, devilHornR } = rig.extras;
    if (eyeGlintL) eyeGlintL.visible = false;
    if (eyeGlintR) eyeGlintR.visible = false;
    if (devilHornL) {
      devilHornL.visible = false;
      devilHornL.scale.set(1, 1, 1);
    }
    if (devilHornR) {
      devilHornR.visible = false;
      devilHornR.scale.set(1, 1, 1);
    }
  }
}

export function applyFaceEmote(rig, id, elapsed, mix) {
  if (!rig) return;
  resetFaceParts(rig, false);

  if (id === 'angry') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.034 - 0.03 * mix, 0.0115);
      e.lidTop.rotation.z = e.side * 0.42 * mix;
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(-b.side * 0.005 * mix, -0.008 * mix, 0.002);
      b.mesh.rotation.set(0, 0, b.side * 0.48 * mix);
      b.mesh.scale.set(1.18, 1.28, 1);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.frown.visible = true;
      rig.mouth.frown.scale.set(1.06, 1.12, 1);
    }
    if (rig.tints.angryTint && rig.tints.angryTintMat) {
      rig.tints.angryTint.visible = true;
      rig.tints.angryTintMat.color.setHex(0xef4444);
      rig.tints.angryTintMat.opacity = (0.38 + Math.sin(elapsed * 8) * 0.1) * mix;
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

  if (id === 'shock') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.group.scale.set(1, 1, 1);
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1 + 0.2 * mix, 1 + 0.24 * mix, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, 0, 0.0075);
      e.pupil.scale.set(0.46, 0.44, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.022 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.12 * mix);
    }
    if (rig.mouth && rig.mouth.shock) {
      rig.mouth.smile.visible = false;
      rig.mouth.shock.visible = true;
      const tremble = 0.96 + Math.abs(Math.sin(elapsed * 18)) * 0.1;
      rig.mouth.shock.scale.set(0.9 + 0.14 * mix, mix * tremble * 1.12, 1);
    }
    return;
  }

  if (id === 'joy') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1.08, 1.06, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, -0.001, 0.007);
      e.pupil.scale.set(1.12, 1.12, 1);
      if (e.glint) e.glint.visible = true;
      if (e.joyTear) e.joyTear.visible = true;
    }
    if (rig.drops.joyTearMat) {
      rig.drops.joyTearMat.opacity = (0.72 + Math.sin(elapsed * 5) * 0.16) * mix;
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.011 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.18 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = true;
    }
    return;
  }

  if (id === 'confused') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(e.side > 0 ? 1.08 : 0.96, e.side > 0 ? 1.06 : 0.88, 1);
      e.pupil.visible = true;
      e.pupil.position.set(e.side > 0 ? 0.003 : -0.002, e.side > 0 ? 0.002 : -0.003, 0.007);
      e.pupil.scale.set(0.84, 0.84, 1);
      if (e.side < 0) {
        e.lidTop.visible = true;
        e.lidTop.position.set(0, 0.035 - 0.025 * mix, 0.0115);
        e.lidTop.rotation.z = -0.14 * mix;
      }
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      if (b.side > 0) {
        b.mesh.position.set(0, 0.018 * mix, 0);
        b.mesh.rotation.set(0, 0, -0.08 * mix);
      } else {
        b.mesh.position.set(0, -0.006 * mix, 0);
        b.mesh.rotation.set(0, 0, -0.28 * mix);
      }
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.wavy.visible = true;
      rig.mouth.wavy.scale.set(1, 0.95 + Math.sin(elapsed * 4) * 0.08, 1);
    }
    return;
  }

  if (id === 'tongue') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      if (e.side > 0) {
        e.arc.visible = true;
        e.arc.rotation.z = Math.PI * 0.075;
        e.arc.scale.set(1.12, 1.04, 1);
      } else {
        e.sclera.visible = true;
        e.sclera.scale.set(1.06, 0.98, 1);
        e.pupil.visible = true;
        e.pupil.position.set(-0.002, -0.002, 0.007);
        e.pupil.scale.set(0.88, 0.88, 1);
        e.lidTop.visible = true;
        e.lidTop.position.set(0, 0.036 - 0.016 * mix, 0.0115);
      }
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.012 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.1 * mix);
    }
    if (rig.mouth && rig.mouth.tongue) {
      rig.mouth.smile.visible = false;
      rig.mouth.tongue.visible = true;
      rig.mouth.tongue.scale.set(0.88 + 0.12 * mix, 0.88 + 0.12 * mix, 1);
      if (rig.mouth.tongueMesh) {
        rig.mouth.tongueMesh.rotation.z = Math.sin(elapsed * 16) * 0.24 * mix;
        rig.mouth.tongueMesh.rotation.x = Math.sin(elapsed * 22) * 0.12 * mix;
      }
    }
    return;
  }

  if (id === 'devil') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1.06, 0.94, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, -0.002, 0.0075);
      e.pupil.scale.set(0.76, 0.78, 1);
      e.lidTop.visible = true;
      e.lidTop.position.set(0, 0.033 - 0.025 * mix, 0.0115);
      e.lidTop.rotation.z = e.side * 0.44 * mix;
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(-b.side * 0.004 * mix, -0.004 * mix, 0.002);
      b.mesh.rotation.set(0, 0, b.side * 0.5 * mix);
      b.mesh.scale.set(1.16, 1.2, 1);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.smirk.visible = true;
    }
    if (rig.tints.angryTint && rig.tints.angryTintMat) {
      rig.tints.angryTint.visible = true;
      rig.tints.angryTintMat.color.setHex(0x9333ea);
      rig.tints.angryTintMat.opacity = (0.34 + Math.sin(elapsed * 5) * 0.12) * mix;
    }
    if (rig.extras?.devilHornL && rig.extras?.devilHornR) {
      const hs = 0.25 + 0.75 * mix;
      rig.extras.devilHornL.visible = true;
      rig.extras.devilHornR.visible = true;
      rig.extras.devilHornL.scale.setScalar(hs);
      rig.extras.devilHornR.scale.setScalar(hs);
    }
    return;
  }

  if (id === 'laugh') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.group.scale.set(1, 1, 1);
      e.pill.visible = false;
      e.arc.visible = true;
      e.arc.rotation.z = Math.PI * 0.075;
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
      e.arc.visible = true;
      e.arc.rotation.z = Math.PI * 1.075;
      e.arc.scale.set(1.14, 1.02, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.01 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.34 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.frown.visible = true;
      rig.mouth.frown.scale.set(1.08, 0.94 + Math.abs(Math.sin(elapsed * 9)) * 0.18, 1);
    }
    if (rig.drops.tearWaveL && rig.drops.tearWaveR && rig.drops.tearWaveMat) {
      const pulse = 0.96 + Math.sin(elapsed * 10) * 0.06;
      const stretchY = 0.92 + Math.sin(elapsed * 6.5) * 0.1;
      rig.drops.tearWaveL.visible = true;
      rig.drops.tearWaveR.visible = true;
      rig.drops.tearWaveL.scale.set(pulse, stretchY, 1);
      rig.drops.tearWaveR.scale.set(pulse, stretchY, 1);
      rig.drops.tearWaveMat.opacity = (0.68 + Math.sin(elapsed * 9) * 0.12) * mix;
    }
    if (rig.drops.laughDropL && rig.drops.laughDropR) {
      const loop = (elapsed * 1.6) % 1;
      const ts = (0.68 + Math.sin(loop * Math.PI) * 0.24) * mix;
      const dropZ = rig.hidesEyes ? 0.228 : 0.184;
      rig.drops.laughDropL.visible = true;
      rig.drops.laughDropR.visible = true;
      rig.drops.laughDropL.position.set(0.088 + Math.sin(loop * Math.PI) * 0.014, -0.02 - loop * 0.072, dropZ);
      rig.drops.laughDropR.position.set(-0.088 - Math.sin(loop * Math.PI) * 0.014, -0.02 - loop * 0.072, dropZ);
      rig.drops.laughDropL.scale.setScalar(ts);
      rig.drops.laughDropR.scale.setScalar(ts);
      rig.drops.laughDropMat.opacity = (1 - loop * 0.5) * mix;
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

        if (av.emoteId === 'laugh') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = -Math.abs(Math.sin(elapsed * 12)) * 0.12 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 6) * 0.08 * mix;
        } else if (av.emoteId === 'smirk') {
          av.emoteHeadYaw = Math.sin(elapsed * 2.2) * 0.08 * mix;
          av.emoteHeadPitch = -0.03 * mix;
          av.emoteHeadRoll = 0.14 * mix;
        } else if (av.emoteId === 'shock') {
          const jolt = Math.exp(-elapsed * 4.5) * 0.14;
          av.emoteHeadYaw = Math.sin(elapsed * 22) * 0.025 * mix;
          av.emoteHeadPitch = -(0.1 + jolt) * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 18) * 0.02 * mix;
        } else if (av.emoteId === 'cry') {
          av.emoteHeadYaw = Math.sin(elapsed * 14) * 0.04 * mix;
          av.emoteHeadPitch = (0.12 + Math.abs(Math.sin(elapsed * 8)) * 0.05) * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 5.2) * 0.08 * mix;
        } else if (av.emoteId === 'joy') {
          av.emoteHeadYaw = Math.sin(elapsed * 2.6) * 0.04 * mix;
          av.emoteHeadPitch = (-0.04 + Math.sin(elapsed * 3.8) * 0.03) * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 2.6) * 0.08 * mix;
        } else if (av.emoteId === 'confused') {
          av.emoteHeadYaw = Math.sin(elapsed * 2.4) * 0.07 * mix;
          av.emoteHeadPitch = 0.03 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 1.9) * 0.18 * mix;
        } else if (av.emoteId === 'angry') {
          av.emoteHeadYaw = Math.sin(elapsed * 22) * 0.14 * mix;
          av.emoteHeadPitch = 0.1 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 11) * 0.07 * mix;
        } else if (av.emoteId === 'tongue') {
          av.emoteHeadYaw = Math.sin(elapsed * 4.5) * 0.07 * mix;
          av.emoteHeadPitch = Math.sin(elapsed * 9) * 0.05 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 4.5) * 0.12 * mix;
        } else if (av.emoteId === 'devil') {
          av.emoteHeadYaw = Math.sin(elapsed * 2.8) * 0.09 * mix;
          av.emoteHeadPitch = (0.09 + Math.sin(elapsed * 5.6) * 0.04) * mix;
          av.emoteHeadRoll = -0.1 * mix;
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
