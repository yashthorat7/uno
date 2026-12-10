import { applyFaceEmote, resetFaceParts } from '../interaction/emoteSystem.js';

function applyCheerFace(faceRig, mode, sec) {
  if (!faceRig) return;
  resetFaceParts(faceRig, true);
  if (mode === 'first') {
    for (let i = 0; i < faceRig.eyes.length; i++) {
      faceRig.eyes[i].pill.visible = false;
      faceRig.eyes[i].arc.visible = true;
      faceRig.eyes[i].arc.scale.set(1.16, 1.08, 1);
    }
    if (faceRig.mouth) {
      faceRig.mouth.smile.visible = false;
      faceRig.mouth.laugh.visible = true;
      const bounce = 0.9 + Math.abs(Math.sin(sec * 10.5)) * 0.16;
      faceRig.mouth.laugh.scale.set(1.04, bounce, 1);
    }
    return;
  }
  if (mode === 'second') {
    for (let i = 0; i < faceRig.eyes.length; i++) {
      faceRig.eyes[i].pill.visible = false;
      faceRig.eyes[i].arc.visible = true;
      faceRig.eyes[i].arc.scale.set(1.06, 1.02, 1);
    }
    if (faceRig.mouth) {
      faceRig.mouth.smile.visible = true;
    }
  }
  if (mode === 'third') {
    for (let i = 0; i < faceRig.eyes.length; i++) {
      faceRig.eyes[i].pill.visible = true;
      faceRig.eyes[i].arc.visible = false;
    }
    if (faceRig.mouth) {
      faceRig.mouth.smile.visible = true;
    }
  }
}

export function applyCelebrationPose({
  mode,
  sec,
  phase = 0,
  upper,
  armPivot,
  leftArm,
  rightArm,
  headGrp,
  faceRig,
  solveArmIK,
  wristVec
}) {
  if (!mode) return false;
  const t = sec + phase * 0.4;

  if (mode === 'last') {
    upper.position.y = 0.118;
    upper.scale.y = 1;
    upper.rotation.set(0, 0, 0);
    headGrp.rotation.set(0.14 + Math.sin(t * 1.8) * 0.03, Math.sin(t * 5.2) * 0.045, Math.sin(t * 2.1) * 0.035);
    applyFaceEmote(faceRig, 'cry', sec, 1);
    return true;
  }

  if (mode === 'neutral') {
    upper.position.y = 0.118;
    upper.scale.y = 1;
    upper.rotation.set(0, 0, 0);
    headGrp.rotation.set(Math.sin(t * 1.4) * 0.02, Math.sin(t * 0.9) * 0.045, 0);
    resetFaceParts(faceRig, true);
    return true;
  }

  applyCheerFace(faceRig, mode, t);

  if (mode === 'first') {
    const hop = Math.abs(Math.sin(t * 6.8));
    const sway = Math.sin(t * 3.8);
    upper.position.y = 0.118 + hop * 0.036;
    upper.scale.y = 1 + Math.sin(t * 6.8) * 0.048;
    upper.rotation.set(0.04 * hop, sway * 0.22, sway * 0.14);
    armPivot.rotation.set(0, 0, 0);

    const lx = 0.25 + Math.cos(t * 3.4) * 0.045;
    const ly = 0.11 + Math.sin(t * 6.8) * 0.085;
    const lz = 0.15 + Math.cos(t * 6.8) * 0.035;
    wristVec.set(lx, ly, lz);
    solveArmIK(1, leftArm, wristVec);
    leftArm.handGrp.position.set(lx, ly, lz);
    leftArm.handGrp.rotation.set(-0.32, -0.18, 0.36 + sway * 0.2);

    const rx = -0.25 + Math.cos(t * 3.4) * 0.045;
    const ry = 0.11 - Math.sin(t * 6.8) * 0.085;
    const rz = 0.15 - Math.cos(t * 6.8) * 0.035;
    wristVec.set(rx, ry, rz);
    solveArmIK(-1, rightArm, wristVec);
    rightArm.handGrp.position.set(rx, ry, rz);
    rightArm.handGrp.rotation.set(-0.32, 0.18, -0.36 + sway * 0.2);

    headGrp.rotation.set(-0.06 + Math.sin(t * 7.2) * 0.1, sway * 0.24, Math.cos(t * 7.2) * 0.14);
    return true;
  }

  if (mode === 'second') {
    const hop = Math.abs(Math.sin(t * 5.2));
    const sway = Math.sin(t * 2.6);
    upper.position.y = 0.118 + hop * 0.02;
    upper.scale.y = 1 + Math.sin(t * 5.2) * 0.028;
    upper.rotation.set(0.02 * hop, sway * 0.12, sway * 0.08);
    armPivot.rotation.set(0, 0, 0);

    const clap = Math.abs(Math.sin(t * 5.2));
    const spread = 0.18 - clap * 0.07;
    const hy = -0.02 + Math.sin(t * 5.2) * 0.045;
    const hz = 0.22;
    wristVec.set(spread, hy, hz);
    solveArmIK(1, leftArm, wristVec);
    leftArm.handGrp.position.set(spread, hy, hz);
    leftArm.handGrp.rotation.set(-0.22, -0.32, 0.2);

    wristVec.set(-spread, hy, hz);
    solveArmIK(-1, rightArm, wristVec);
    rightArm.handGrp.position.set(-spread, hy, hz);
    rightArm.handGrp.rotation.set(-0.22, 0.32, -0.2);

    headGrp.rotation.set(-0.04 + Math.sin(t * 5.2) * 0.045, sway * 0.09, Math.cos(t * 2.6) * 0.06);
    return true;
  }

  // third place: mild groove & casual sway
  const bob = Math.abs(Math.sin(t * 3.8));
  const sway = Math.sin(t * 1.9);
  upper.position.y = 0.118 + bob * 0.009;
  upper.scale.y = 1 + Math.sin(t * 3.8) * 0.014;
  upper.rotation.set(0, sway * 0.05, sway * 0.04);
  armPivot.rotation.set(0, 0, 0);

  const hy = -0.14 + Math.sin(t * 3.8) * 0.025;
  wristVec.set(0.18, hy, 0.21);
  solveArmIK(1, leftArm, wristVec);
  leftArm.handGrp.position.set(0.18, hy, 0.21);
  leftArm.handGrp.rotation.set(-0.14, -0.22, 0.1);

  wristVec.set(-0.18, hy, 0.21);
  solveArmIK(-1, rightArm, wristVec);
  rightArm.handGrp.position.set(-0.18, hy, 0.21);
  rightArm.handGrp.rotation.set(-0.14, 0.22, -0.1);

  headGrp.rotation.set(-0.02 + Math.sin(t * 3.8) * 0.025, sway * 0.05, Math.cos(t * 1.9) * 0.03);
  return true;
}
