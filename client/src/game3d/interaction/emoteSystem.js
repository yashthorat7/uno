import { EMOTE_DURATION_MS } from '@uno/shared';

const VALID_EMOTES = new Set(['laugh', 'cry', 'stare', 'shock', 'tongue', 'devil']);

const SPIT_DIRS = [
  [-0.14, 0.045],
  [0.145, 0.038],
  [-0.095, -0.068],
  [0.1, -0.062]
];

export function resetFaceParts(rig, resetEyeScale = false) {
  if (!rig) return;

  for (let i = 0; i < rig.eyes.length; i++) {
    const e = rig.eyes[i];
    e.pill.visible = true;
    e.sclera.visible = false;
    e.sclera.position.set(0, 0, 0);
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
    if (resetEyeScale) {
      e.group.scale.set(1, 1, 1);
      if (e.basePos) e.group.position.copy(e.basePos);
    }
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
    rig.mouth.flat.scale.set(1, 1, 1);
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
    spitDrops,
    spitDropMat,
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
  if (spitDrops) {
    for (let i = 0; i < spitDrops.length; i++) {
      spitDrops[i].visible = false;
      spitDrops[i].position.set(0, 0, 0.02);
      spitDrops[i].scale.set(1, 1, 1);
    }
  }
  if (spitDropMat) spitDropMat.opacity = 0;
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

  if (id === 'laugh') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.group.scale.set(1, 1, 1);
      e.pill.visible = false;
      e.arc.visible = true;
      e.arc.rotation.z = Math.PI * 0.075;
      e.arc.scale.set(1.16, 1.08, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.013 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.16 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.laugh.visible = true;
      const bounce = 0.92 + Math.abs(Math.sin(elapsed * 13)) * 0.2;
      rig.mouth.laugh.scale.set(0.95 + 0.15 * mix, mix * bounce * 1.12, 1);
    }
    if (rig.drops.laughDropL && rig.drops.laughDropR) {
      const loop = (elapsed * 1.4) % 1;
      const ts = (0.68 + Math.sin(loop * Math.PI) * 0.28) * mix;
      const dropZ = rig.hidesEyes ? 0.228 : 0.184;
      rig.drops.laughDropL.visible = true;
      rig.drops.laughDropR.visible = true;
      rig.drops.laughDropL.position.set(0.112 + loop * 0.026, -0.006 - loop * 0.04, dropZ);
      rig.drops.laughDropR.position.set(-0.112 - loop * 0.026, -0.006 - loop * 0.04, dropZ);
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
      e.arc.scale.set(1.16, 1.04, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.012 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.38 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.frown.visible = true;
      rig.mouth.frown.scale.set(1.12, 0.96 + Math.abs(Math.sin(elapsed * 10)) * 0.22, 1);
    }
    if (rig.drops.tearWaveL && rig.drops.tearWaveR && rig.drops.tearWaveMat) {
      const pulse = 1.06 + Math.sin(elapsed * 11) * 0.1;
      const stretchY = 1 + Math.sin(elapsed * 7.5) * 0.14;
      rig.drops.tearWaveL.visible = true;
      rig.drops.tearWaveR.visible = true;
      rig.drops.tearWaveL.scale.set(pulse, stretchY, 1);
      rig.drops.tearWaveR.scale.set(pulse, stretchY, 1);
      rig.drops.tearWaveMat.opacity = (0.82 + Math.sin(elapsed * 9.5) * 0.14) * mix;
    }
    return;
  }

  if (id === 'stare') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.group.scale.set(1, 1, 1);
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.scale.set(1.18, 1.18, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, 0, 0.0075);
      e.pupil.scale.set(0.9, 0.9, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(-b.side * 0.006 * mix, -0.01 * mix, 0.003);
      b.mesh.rotation.set(0, 0, b.side * 0.52 * mix);
      b.mesh.scale.set(1.22, 1.32, 1);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.flat.visible = true;
      rig.mouth.flat.scale.set(0.95, 1, 1);
    }
    return;
  }

  if (id === 'shock') {
    // offset sclera+pupil along eye local +Z so popped eyes clear glasses/monocle
    const burst = Math.exp(-elapsed * 5.2) * 0.038 + Math.sin(elapsed * 20) * 0.004;
    const popZ = (0.056 + burst) * mix;
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.group.scale.set(1, 1, 1);
      e.pill.visible = false;
      e.sclera.visible = true;
      e.sclera.position.set(0, 0, popZ);
      e.sclera.scale.set(1 + 0.22 * mix, 1 + 0.26 * mix, 1);
      e.pupil.visible = true;
      e.pupil.position.set(0, 0, popZ + 0.0085);
      e.pupil.scale.set(0.36, 0.36, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.028 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.14 * mix);
    }
    if (rig.mouth) {
      rig.mouth.smile.visible = false;
      rig.mouth.flat.visible = true;
      rig.mouth.flat.scale.set(1.06, 0.9, 1);
    }
    return;
  }

  if (id === 'tongue') {
    for (let i = 0; i < rig.eyes.length; i++) {
      const e = rig.eyes[i];
      e.pill.visible = false;
      e.arc.visible = true;
      e.arc.rotation.z = Math.PI * 0.075 - e.side * 0.28 * mix;
      e.arc.scale.set(1.16, 1.08, 1);
    }
    for (let i = 0; i < rig.brows.length; i++) {
      const b = rig.brows[i];
      b.pivot.visible = true;
      b.mesh.position.set(0, 0.012 * mix, 0);
      b.mesh.rotation.set(0, 0, -b.side * 0.14 * mix);
    }
    if (rig.mouth && rig.mouth.tongue) {
      rig.mouth.smile.visible = false;
      rig.mouth.tongue.visible = true;
      rig.mouth.tongue.scale.set(0.96 + 0.14 * mix, 0.96 + 0.14 * mix, 1);
      if (rig.mouth.tongueMesh) {
        rig.mouth.tongueMesh.rotation.z = Math.sin(elapsed * 24) * 0.18 * mix;
        rig.mouth.tongueMesh.rotation.x = Math.sin(elapsed * 32) * 0.28 * mix;
      }
      const drops = rig.drops.spitDrops;
      if (drops && rig.drops.spitDropMat) {
        for (let i = 0; i < drops.length; i++) {
          const d = drops[i];
          const phase = (elapsed * 2.8 + i / drops.length) % 1;
          const [dx, dy] = SPIT_DIRS[i % SPIT_DIRS.length];
          const sz = 0.0095 * (0.55 + Math.sin(phase * Math.PI) * 0.65) * mix;
          d.visible = true;
          d.position.set(
            dx * phase,
            dy * phase + phase * (0.008 - phase * 0.026),
            0.12 + phase * 0.14
          );
          d.scale.set(sz, sz, sz * 1.45);
        }
        rig.drops.spitDropMat.opacity = 0.88 * mix;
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
      e.pupil.position.set(Math.sin(elapsed * 1.6) * 0.006 * mix, -0.002, 0.0075);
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

        if (av.emoteId === 'laugh') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = -Math.abs(Math.sin(elapsed * 12)) * 0.16 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 6) * 0.12 * mix;
        } else if (av.emoteId === 'cry') {
          av.emoteHeadYaw = Math.sin(elapsed * 15) * 0.055 * mix;
          av.emoteHeadPitch = (0.14 + Math.abs(Math.sin(elapsed * 8.5)) * 0.06) * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 5.5) * 0.1 * mix;
        } else if (av.emoteId === 'stare') {
          av.emoteHeadYaw = 0;
          av.emoteHeadPitch = 0.04 * mix;
          av.emoteHeadRoll = 0;
        } else if (av.emoteId === 'shock') {
          const jolt = Math.exp(-elapsed * 4.5) * 0.18;
          av.emoteHeadYaw = Math.sin(elapsed * 24) * 0.03 * mix;
          av.emoteHeadPitch = -(0.12 + jolt) * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 20) * 0.025 * mix;
        } else if (av.emoteId === 'tongue') {
          av.emoteHeadYaw = Math.sin(elapsed * 5) * 0.08 * mix;
          av.emoteHeadPitch = Math.sin(elapsed * 11) * 0.06 * mix;
          av.emoteHeadRoll = Math.sin(elapsed * 5) * 0.13 * mix;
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
