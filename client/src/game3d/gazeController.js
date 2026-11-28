import * as THREE from 'three';
import { requestGyroPermission } from '../utils/gyro.js';
import { PLAYER_EYE_Y, PLAYER_SEAT_Z } from './seatingLayout.js';

export const CAM_POS = new THREE.Vector3(0, PLAYER_EYE_Y, PLAYER_SEAT_Z);
export const DEFAULT_PITCH = -0.16;
export const YAW_MAX = THREE.MathUtils.degToRad(68);
export const PITCH_MIN = THREE.MathUtils.degToRad(-50);
export const PITCH_MAX = THREE.MathUtils.degToRad(30);
const GYRO_GAIN = 1.2;

const Z_AXIS = new THREE.Vector3(0, 0, 1);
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

  const camCtrl = {
    yaw: 0,
    pitch: DEFAULT_PITCH,
    targetYaw: 0,
    targetPitch: DEFAULT_PITCH,
    velYaw: 0,
    velPitch: 0,
    mouseYaw: 0,
    mousePitch: 0,
    handYaw: 0,
    handDrop: 0,
    gyroOn: false,
    baseA: null,
    baseB: null,
    gyroYaw: 0,
    gyroPitch: DEFAULT_PITCH
  };

  let gyroDeltaPitch = 0;

  function setDefaultPitch(nextPitch) {
    const wasAtBase = Math.abs(camCtrl.targetPitch - basePitch) < 0.04;
    basePitch = nextPitch;
    if (wasAtBase) {
      camCtrl.targetPitch = nextPitch;
      camCtrl.pitch = nextPitch;
    }
    camCtrl.gyroPitch = THREE.MathUtils.clamp(basePitch + gyroDeltaPitch, PITCH_MIN, PITCH_MAX);
  }

  let gyroListenerBound = false;

  function clampCam() {
    camCtrl.targetYaw = THREE.MathUtils.clamp(camCtrl.targetYaw, -YAW_MAX, YAW_MAX);
    camCtrl.targetPitch = THREE.MathUtils.clamp(camCtrl.targetPitch, PITCH_MIN, PITCH_MAX);
  }

  function onGyro(ev) {
    if (ev.alpha === null || ev.beta === null) return;
    const alpha = THREE.MathUtils.degToRad(ev.alpha);
    const beta = THREE.MathUtils.degToRad(ev.beta);
    const gamma = THREE.MathUtils.degToRad(ev.gamma || 0);
    const orient = THREE.MathUtils.degToRad(getScreenOrientationAngle());

    // w3c deviceorientation -> three.js world look direction avoids beta=90 gimbal lock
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

  async function setGyroEnabled(enabled) {
    if (!enabled) {
      camCtrl.gyroOn = false;
      gyroDeltaPitch = 0;
      camCtrl.gyroYaw = 0;
      camCtrl.gyroPitch = basePitch;
      if (gyroListenerBound) {
        window.removeEventListener('deviceorientation', onGyro);
        gyroListenerBound = false;
      }
      return true;
    }

    const granted = await requestGyroPermission();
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
    if (!gyroListenerBound) {
      window.addEventListener('deviceorientation', onGyro);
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
    const sens = isTouch ? 0.0052 : 0.0044;
    const dyaw = dx * sens;
    const dpitch = dy * (sens * 0.82);
    camCtrl.targetYaw += dyaw;
    camCtrl.targetPitch += dpitch;
    camCtrl.velYaw = dyaw * 34;
    camCtrl.velPitch = dpitch * 34;
    clampCam();
  }

  function applyMouseLook(ndcX, ndcY, overHand) {
    if (camCtrl.gyroOn) return;
    camCtrl.mouseYaw = THREE.MathUtils.lerp(camCtrl.mouseYaw, -ndcX * 0.34, overHand ? 0.035 : 0.2);
    if (!overHand) {
      camCtrl.mousePitch = THREE.MathUtils.lerp(camCtrl.mousePitch, ndcY * 0.2, 0.18);
    }
  }

  function update(dt, sec, { dragging, avatars, focusSeatIdx }) {
    const smoothCam = 1 - Math.exp(-10 * dt);

    if (
      !dragging &&
      !camCtrl.gyroOn &&
      (Math.abs(camCtrl.velYaw) > 0.001 || Math.abs(camCtrl.velPitch) > 0.001)
    ) {
      camCtrl.targetYaw += camCtrl.velYaw * dt;
      camCtrl.targetPitch += camCtrl.velPitch * dt;
      const decay = Math.exp(-8.5 * dt);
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

    camCtrl.yaw = THREE.MathUtils.lerp(camCtrl.yaw, ty, smoothCam);
    camCtrl.pitch = THREE.MathUtils.lerp(camCtrl.pitch, tp, smoothCam);
    camera.position.copy(CAM_POS);
    camera.rotation.set(camCtrl.pitch, camCtrl.yaw, 0);

    const headSmooth = 1 - Math.exp(-5.5 * dt);
    const totalSeats = avatars.length + 1;
    for (const av of avatars) {
      let targetHeadY = Math.sin(sec * 0.65 + av.phase) * 0.07;
      let targetHeadX = Math.sin(sec * 1.4 + av.phase) * 0.03;

      if (av.hasRemoteLook) {
        targetHeadY = av.remoteLookYaw;
        targetHeadX = av.remoteLookPitch;
      } else if (focusSeatIdx >= 0 && focusSeatIdx !== av.seatIndex) {
        const rel = (focusSeatIdx - av.seatIndex + totalSeats) % totalSeats;
        if (rel > 0 && rel < totalSeats / 2) targetHeadY = -0.28;
        else if (rel > totalSeats / 2) targetHeadY = 0.28;
      }

      av.headGrp.rotation.y = THREE.MathUtils.lerp(av.headGrp.rotation.y, targetHeadY, headSmooth);
      if (av.danceTimer <= 0) {
        av.headGrp.rotation.x = THREE.MathUtils.lerp(
          av.headGrp.rotation.x,
          targetHeadX,
          headSmooth
        );
      }

      av.nextBlink -= dt;
      if (av.nextBlink <= 0) {
        av.blinkProg = 1;
        av.nextBlink = 2.6 + Math.random() * 3.2;
      }
      if (av.blinkProg > 0) {
        av.blinkProg = Math.max(0, av.blinkProg - dt * 7.5);
        const eyeSY = 1 - Math.sin(av.blinkProg * Math.PI) * 0.9;
        for (let i = 0; i < av.eyeGrps.length; i++) av.eyeGrps[i].scale.y = eyeSY;
      }
    }
  }

  function dispose() {
    setGyroEnabled(false);
  }

  return {
    camCtrl,
    setDefaultPitch,
    setGyroEnabled,
    recenter,
    applyDragDelta,
    applyMouseLook,
    update,
    dispose
  };
}
