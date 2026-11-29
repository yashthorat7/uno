import * as THREE from 'three';
import { stepBlink } from '../core/viewport.js';
import { PLAYER_EYE_Y, PLAYER_SEAT_Z } from '../room/seatingLayout.js';
import { canBindGyroSilently, requestGyroPermission } from '../../utils/gyro.js';

export const CAM_POS = new THREE.Vector3(0, PLAYER_EYE_Y, PLAYER_SEAT_Z);
export const DEFAULT_PITCH = -0.34;
export const YAW_MAX = THREE.MathUtils.degToRad(90);
export const PITCH_MIN = -1.01;
export const PITCH_MAX = 0.73;
const GYRO_GAIN = 1.2;

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const AVATAR_ROLL_THRESHOLD = 0.28;
const Q_CAM_OFFSET = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const gyroEuler = new THREE.Euler();
const gyroQuat = new THREE.Quaternion();
const qOrient = new THREE.Quaternion();
const gyroDir = new THREE.Vector3();

function getScreenOrientationAngle() {
  if (
    typeof screen !== 'undefined' &&
    screen.orientation &&
    typeof screen.orientation.angle === 'number'
  ) {
    return screen.orientation.angle;
  }
  return typeof window !== 'undefined' && typeof window.orientation === 'number'
    ? window.orientation
    : 0;
}

export function createGazeController(camera) {
  camera.rotation.order = 'YXZ';
  let basePitch = DEFAULT_PITCH;
  let baseYaw = 0;
  const camPose = CAM_POS.clone();

  const camCtrl = {
    yaw: 0,
    prevYaw: 0,
    pitch: DEFAULT_PITCH,
    targetYaw: 0,
    targetPitch: DEFAULT_PITCH,
    velYaw: 0,
    velPitch: 0,
    mouseYaw: 0,
    mousePitch: 0,
    gyroOn: false,
    baseA: null,
    baseB: null,
    gyroYaw: 0,
    gyroPitch: DEFAULT_PITCH
  };

  let gyroDeltaPitch = 0;
  let gyroListenerBound = false;
  let sawAbsoluteEvent = false;

  function setCameraPose(x, y, z) {
    camPose.set(x, y, z);
  }

  function setBaseYaw(nextYaw) {
    baseYaw = Number.isFinite(nextYaw) ? nextYaw : 0;
  }

  function setDefaultPitch(nextPitch) {
    const wasAtBase = Math.abs(camCtrl.targetPitch - basePitch) < 0.04;
    basePitch = nextPitch;
    if (wasAtBase) {
      camCtrl.targetPitch = nextPitch;
      camCtrl.pitch = nextPitch;
    }
    camCtrl.gyroPitch = THREE.MathUtils.clamp(basePitch + gyroDeltaPitch, PITCH_MIN, PITCH_MAX);
  }

  function clampCam() {
    camCtrl.targetYaw = THREE.MathUtils.clamp(camCtrl.targetYaw, -YAW_MAX, YAW_MAX);
    camCtrl.targetPitch = THREE.MathUtils.clamp(camCtrl.targetPitch, PITCH_MIN, PITCH_MAX);
  }

  function onGyro(ev) {
    if (ev.type === 'deviceorientationabsolute' && ev.alpha !== null) {
      if (!sawAbsoluteEvent) {
        sawAbsoluteEvent = true;
        camCtrl.baseA = null;
        camCtrl.baseB = null;
      }
    } else if (ev.type === 'deviceorientation' && sawAbsoluteEvent && !ev.absolute) {
      return;
    }
    if (ev.beta === null && ev.gamma === null && ev.alpha === null) return;

    if (ev.alpha === null) {
      const betaRad = THREE.MathUtils.degToRad(ev.beta || 0);
      const gammaRad = THREE.MathUtils.degToRad(ev.gamma || 0);
      if (camCtrl.baseB === null) camCtrl.baseB = betaRad;
      if (camCtrl.baseA === null) camCtrl.baseA = gammaRad;
      const dyaw = -(gammaRad - camCtrl.baseA) * GYRO_GAIN;
      camCtrl.gyroYaw = THREE.MathUtils.clamp(dyaw, -YAW_MAX, YAW_MAX);
      gyroDeltaPitch = (betaRad - camCtrl.baseB) * GYRO_GAIN;
      camCtrl.gyroPitch = THREE.MathUtils.clamp(basePitch + gyroDeltaPitch, PITCH_MIN, PITCH_MAX);
      return;
    }

    if (ev.beta === null) return;
    const alpha = THREE.MathUtils.degToRad(ev.alpha);
    const beta = THREE.MathUtils.degToRad(ev.beta);
    const gamma = THREE.MathUtils.degToRad(ev.gamma || 0);
    const orient = THREE.MathUtils.degToRad(getScreenOrientationAngle());

    // quaternion orientation avoids beta=90 gimbal lock
    gyroEuler.set(beta, alpha, -gamma, 'YXZ');
    gyroQuat.setFromEuler(gyroEuler).multiply(Q_CAM_OFFSET);
    gyroQuat.multiply(qOrient.setFromAxisAngle(Z_AXIS, -orient));
    gyroDir.set(0, 0, -1).applyQuaternion(gyroQuat);

    const horiz = Math.hypot(gyroDir.x, gyroDir.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(gyroDir.y, -1, 1));
    const yaw = horiz > 0.12 ? Math.atan2(-gyroDir.x, -gyroDir.z) : null;

    if (camCtrl.baseB === null) {
      camCtrl.baseB = pitch;
    }
    if (camCtrl.baseA === null && yaw !== null) {
      camCtrl.baseA = yaw;
    }

    if (yaw !== null && camCtrl.baseA !== null) {
      let dyaw = yaw - camCtrl.baseA;
      if (dyaw > Math.PI) dyaw -= Math.PI * 2;
      if (dyaw < -Math.PI) dyaw += Math.PI * 2;
      camCtrl.gyroYaw = THREE.MathUtils.clamp(dyaw * GYRO_GAIN, -YAW_MAX, YAW_MAX);
    }

    gyroDeltaPitch = (pitch - camCtrl.baseB) * GYRO_GAIN;
    camCtrl.gyroPitch = THREE.MathUtils.clamp(basePitch + gyroDeltaPitch, PITCH_MIN, PITCH_MAX);
  }

  async function setGyroEnabled(enabled, { silent = false } = {}) {
    if (!enabled) {
      camCtrl.gyroOn = false;
      gyroDeltaPitch = 0;
      camCtrl.gyroYaw = 0;
      camCtrl.gyroPitch = basePitch;
      sawAbsoluteEvent = false;
      if (gyroListenerBound) {
        window.removeEventListener('deviceorientation', onGyro);
        window.removeEventListener('deviceorientationabsolute', onGyro);
        gyroListenerBound = false;
      }
      return true;
    }

    if (camCtrl.gyroOn) return true;
    if (silent && !canBindGyroSilently()) return false;

    const granted = canBindGyroSilently() ? true : await requestGyroPermission();
    if (!granted) {
      camCtrl.gyroOn = false;
      return false;
    }

    camCtrl.gyroOn = true;
    camCtrl.baseA = null;
    camCtrl.baseB = null;
    camCtrl.targetYaw = 0;
    camCtrl.targetPitch = basePitch;
    camCtrl.velYaw = 0;
    camCtrl.velPitch = 0;
    camCtrl.gyroYaw = 0;
    camCtrl.gyroPitch = basePitch;
    gyroDeltaPitch = 0;
    sawAbsoluteEvent = false;
    if (!gyroListenerBound) {
      window.addEventListener('deviceorientation', onGyro);
      window.addEventListener('deviceorientationabsolute', onGyro);
      gyroListenerBound = true;
    }
    return true;
  }

  function recenter() {
    camCtrl.targetYaw = 0;
    camCtrl.targetPitch = basePitch;
    camCtrl.velYaw = 0;
    camCtrl.velPitch = 0;
    camCtrl.mouseYaw = 0;
    camCtrl.mousePitch = 0;
    camCtrl.baseA = null;
    camCtrl.baseB = null;
    camCtrl.gyroYaw = 0;
    camCtrl.gyroPitch = basePitch;
    gyroDeltaPitch = 0;
  }

  function applyDragDelta(dx, dy, isTouch) {
    const sens = isTouch ? 0.0056 : 0.0042;
    const dyaw = dx * sens;
    const dpitch = dy * (sens * 0.85);
    camCtrl.targetYaw += dyaw;
    camCtrl.targetPitch += dpitch;
    camCtrl.velYaw = dyaw * 32;
    camCtrl.velPitch = dpitch * 32;
    clampCam();
  }

  function applyMouseLook(ndcX, ndcY, overHand) {
    if (camCtrl.gyroOn) return;
    const w = overHand ? 0.015 : 0.12;
    camCtrl.mouseYaw = THREE.MathUtils.lerp(camCtrl.mouseYaw, -ndcX * 0.11, w);
    camCtrl.mousePitch = THREE.MathUtils.lerp(camCtrl.mousePitch, ndcY * 0.07, w);
  }

  function applyKeyStep(keys, dt) {
    if (!keys || keys.size === 0) return;
    const ks = 1.45 * dt;
    if (keys.has('arrowleft') || keys.has('a')) camCtrl.targetYaw += ks;
    if (keys.has('arrowright') || keys.has('d')) camCtrl.targetYaw -= ks;
    if (keys.has('arrowup') || keys.has('w')) camCtrl.targetPitch += ks * 0.75;
    if (keys.has('arrowdown') || keys.has('s')) camCtrl.targetPitch -= ks * 0.75;
    clampCam();
  }

  function update(dt, sec, { dragging, avatars, focusSeatIdx, focusSeat = null, keys }) {
    const smoothCam = 1 - Math.exp(-11 * dt);
    applyKeyStep(keys, dt);

    if (
      !dragging &&
      !camCtrl.gyroOn &&
      (Math.abs(camCtrl.velYaw) > 0.0008 || Math.abs(camCtrl.velPitch) > 0.0008)
    ) {
      camCtrl.targetYaw += camCtrl.velYaw * dt;
      camCtrl.targetPitch += camCtrl.velPitch * dt;
      const decay = Math.exp(-8.2 * dt);
      camCtrl.velYaw *= decay;
      camCtrl.velPitch *= decay;
      clampCam();
    }

    const ty = camCtrl.gyroOn
      ? THREE.MathUtils.clamp(camCtrl.targetYaw + camCtrl.gyroYaw, -YAW_MAX, YAW_MAX)
      : THREE.MathUtils.clamp(camCtrl.targetYaw + camCtrl.mouseYaw, -YAW_MAX, YAW_MAX);
    const tp = camCtrl.gyroOn
      ? THREE.MathUtils.clamp(camCtrl.targetPitch + gyroDeltaPitch, PITCH_MIN, PITCH_MAX)
      : THREE.MathUtils.clamp(camCtrl.targetPitch + camCtrl.mousePitch, PITCH_MIN, PITCH_MAX);

    camCtrl.prevYaw = camCtrl.yaw;
    camCtrl.yaw = THREE.MathUtils.lerp(camCtrl.yaw, ty, smoothCam);
    camCtrl.pitch = THREE.MathUtils.lerp(camCtrl.pitch, tp, smoothCam);
    const fullYaw = baseYaw + camCtrl.yaw;
    camera.position.copy(camPose);
    camera.rotation.set(camCtrl.pitch, fullYaw, 0);

    const headSmooth = 1 - Math.exp(-5.5 * dt);
    const totalSeats = avatars.length + 1;
    for (const av of avatars) {
      let targetHeadY = Math.sin(sec * 0.65 + av.phase) * 0.08;
      let targetHeadX = Math.sin(sec * 1.2 + av.phase) * 0.032;

      if (av.hasRemoteLook) {
        targetHeadY = av.remoteLookYaw;
        targetHeadX = av.remoteLookPitch;
      } else if (
        focusSeat &&
        focusSeat.id !== av.id &&
        focusSeat.seatIndex !== av.seatIndex &&
        Number.isFinite(focusSeat.x)
      ) {
        let relYaw =
          Math.atan2(focusSeat.x - av.root.position.x, focusSeat.z - av.root.position.z) -
          av.root.rotation.y;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        targetHeadY = THREE.MathUtils.clamp(relYaw, -0.55, 0.55);
        targetHeadX = -0.04 + Math.sin(sec * 1.2 + av.phase) * 0.025;
      } else if (focusSeatIdx >= 0 && focusSeatIdx !== av.seatIndex) {
        const rel = (focusSeatIdx - av.seatIndex + totalSeats) % totalSeats;
        if (rel > 0 && rel < totalSeats / 2) targetHeadY = 0.32;
        else if (rel > totalSeats / 2) targetHeadY = -0.32;
      }

      const emY = av.emoteHeadYaw || 0;
      const emX = av.emoteHeadPitch || 0;
      const emZ = av.emoteHeadRoll || 0;
      if (av.emoteLockGaze) {
        targetHeadY = 0;
        targetHeadX = 0;
      }

      // tilt head toward opposite shoulder for expression
      const avExcessYaw = Math.max(0, Math.abs(targetHeadY) - AVATAR_ROLL_THRESHOLD);
      const targetHeadZ =
        !av.emoteLockGaze && avExcessYaw > 0 ? Math.sign(targetHeadY) * avExcessYaw * 0.28 : 0;

      av.headGrp.rotation.y = THREE.MathUtils.lerp(
        av.headGrp.rotation.y,
        targetHeadY + emY,
        headSmooth
      );
      av.headGrp.rotation.x = THREE.MathUtils.lerp(
        av.headGrp.rotation.x,
        targetHeadX + emX,
        headSmooth
      );
      av.headGrp.rotation.z = THREE.MathUtils.lerp(
        av.headGrp.rotation.z,
        targetHeadZ + emZ,
        headSmooth
      );

      if ((av.emojiTimer || 0) <= 0 && !av.emoteLockGaze) {
        stepBlink(av, dt, av.eyeGrps, 7.5);
      } else if ((av.emojiTimer || 0) > 0 && av.blinkProg > 0) {
        av.blinkProg = 0;
        for (let i = 0; i < av.eyeGrps.length; i++) av.eyeGrps[i].scale.y = 1;
      }
    }
  }

  function dispose() {
    setGyroEnabled(false);
  }

  return {
    camCtrl,
    getBaseYaw: () => baseYaw,
    setBaseYaw,
    setCameraPose,
    setDefaultPitch,
    setGyroEnabled,
    recenter,
    applyDragDelta,
    applyMouseLook,
    update,
    dispose
  };
}
