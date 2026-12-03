import * as THREE from 'three';
import { stepBlink } from '../core/viewport.js';
import { PLAYER_EYE_Y, PLAYER_SEAT_Z } from '../room/seatingLayout.js';
import { canBindGyroSilently, requestGyroPermission } from '../../utils/gyro.js';

export const CAM_POS = new THREE.Vector3(0, PLAYER_EYE_Y, PLAYER_SEAT_Z);
export const DEFAULT_PITCH = -0.34;
export const YAW_MAX = THREE.MathUtils.degToRad(90);
export const PITCH_MIN = -1.01;
export const PITCH_MAX = 0.73;
const GYRO_YAW_GAIN = 0.85;
const GYRO_PITCH_GAIN = 0.72;
const GYRO_D_CUTOFF = 1.6;
const GYRO_MIN_CUTOFF = 0.75;
const GYRO_MAX_CUTOFF = 5.0;
const GYRO_SPEED_BETA = 2.8;
const GYRO_CAM_RATE = 13;
const HEAD_NECK_RADIUS = 0.085;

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
  let smoothGyroYaw = 0;
  let smoothGyroPitch = 0;
  let gyroVelYaw = 0;
  let gyroVelPitch = 0;
  let gyroAccumYaw = 0;
  let gyroAccumPitch = 0;
  let gyroAccumCount = 0;
  let gyroListenerBound = false;
  let touchActive = false;
  let dragSampledThisFrame = false;
  let sawRelativeOri = false;
  let sawSensorReading = false;
  let oriMode = null;
  let relSensor = null;
  let lastMotionAt = 0;

  function resetGyroStabilizer() {
    smoothGyroYaw = 0;
    smoothGyroPitch = 0;
    gyroVelYaw = 0;
    gyroVelPitch = 0;
    gyroAccumYaw = 0;
    gyroAccumPitch = 0;
    gyroAccumCount = 0;
  }

  function recordGyroSample(yaw, deltaPitch) {
    gyroAccumYaw += yaw;
    gyroAccumPitch += deltaPitch;
    gyroAccumCount++;
  }

  function resetGyroBaseline() {
    camCtrl.baseA = null;
    camCtrl.baseB = null;
    camCtrl.gyroYaw = 0;
    gyroDeltaPitch = 0;
    camCtrl.gyroPitch = basePitch;
    lastMotionAt = 0;
    resetGyroStabilizer();
  }

  function setTouchActive(active) {
    const next = Boolean(active);
    if (next === touchActive) return;
    touchActive = next;
    if (touchActive && camCtrl.gyroOn) {
      camCtrl.targetYaw = THREE.MathUtils.clamp(
        camCtrl.targetYaw + smoothGyroYaw,
        -YAW_MAX,
        YAW_MAX
      );
      camCtrl.targetPitch = THREE.MathUtils.clamp(
        camCtrl.targetPitch + smoothGyroPitch,
        PITCH_MIN,
        PITCH_MAX
      );
    }
    resetGyroBaseline();
  }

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

  function applyGyroPose(yaw, pitch) {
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
      camCtrl.gyroYaw = THREE.MathUtils.clamp(dyaw * GYRO_YAW_GAIN, -YAW_MAX, YAW_MAX);
    }

    gyroDeltaPitch = THREE.MathUtils.clamp(
      (pitch - camCtrl.baseB) * GYRO_PITCH_GAIN,
      PITCH_MIN - basePitch,
      PITCH_MAX - basePitch
    );
    camCtrl.gyroPitch = THREE.MathUtils.clamp(basePitch + gyroDeltaPitch, PITCH_MIN, PITCH_MAX);
    recordGyroSample(camCtrl.gyroYaw, gyroDeltaPitch);
  }

  function applyGyroDirection(orientRad) {
    gyroQuat.multiply(qOrient.setFromAxisAngle(Z_AXIS, -orientRad));
    gyroDir.set(0, 0, -1).applyQuaternion(gyroQuat);
    const horiz = Math.hypot(gyroDir.x, gyroDir.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(gyroDir.y, -1, 1));
    const yaw = horiz > 0.12 ? Math.atan2(-gyroDir.x, -gyroDir.z) : null;
    applyGyroPose(yaw, pitch);
  }

  function onRelativeSensorReading() {
    if (touchActive) return;
    const q = relSensor?.quaternion;
    if (!q || q.length < 4) return;
    if (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3] < 0.5) return;
    if (!sawSensorReading) {
      sawSensorReading = true;
      oriMode = 'sensor';
      resetGyroBaseline();
    }
    const orient = THREE.MathUtils.degToRad(getScreenOrientationAngle());
    gyroQuat.set(q[0], q[1], q[2], q[3]).premultiply(Q_CAM_OFFSET);
    applyGyroDirection(orient);
  }

  function onGyro(ev) {
    if (touchActive || sawSensorReading) return;
    if (ev.beta === null && ev.gamma === null && ev.alpha === null) return;

    // prefer relative gyro+accel over compass-fused absolute orientation
    if (ev.type === 'deviceorientationabsolute') {
      if (sawRelativeOri) return;
      if (oriMode !== 'abs') {
        oriMode = 'abs';
        resetGyroBaseline();
      }
    } else {
      sawRelativeOri = true;
      const nextMode = ev.alpha === null ? 'betaGamma' : 'rel';
      if (oriMode !== nextMode) {
        oriMode = nextMode;
        resetGyroBaseline();
      }
    }

    if (ev.alpha === null) {
      const betaRad = THREE.MathUtils.degToRad(ev.beta || 0);
      const gammaRad = THREE.MathUtils.degToRad(ev.gamma || 0);
      applyGyroPose(-gammaRad, betaRad);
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
    applyGyroDirection(orient);
  }

  function onDeviceMotion(ev) {
    if (touchActive || sawSensorReading || sawRelativeOri || oriMode === 'abs') return;
    const rr = ev.rotationRate;
    if (!rr || (rr.alpha === null && rr.beta === null && rr.gamma === null)) return;
    oriMode = 'motion';
    const now = performance.now();
    if (!lastMotionAt) {
      lastMotionAt = now;
      return;
    }
    const dt = Math.min(0.05, (now - lastMotionAt) * 0.001);
    lastMotionAt = now;
    if (dt <= 0) return;

    const orient = Math.round(getScreenOrientationAngle());
    const rYaw = THREE.MathUtils.degToRad(orient === 90 ? rr.alpha || 0 : orient === -90 || orient === 270 ? -(rr.alpha || 0) : rr.beta || 0);
    const rPitch = THREE.MathUtils.degToRad(orient === 90 ? -(rr.beta || 0) : orient === -90 || orient === 270 ? rr.beta || 0 : rr.alpha || 0);
    camCtrl.gyroYaw = THREE.MathUtils.clamp(
      camCtrl.gyroYaw + rYaw * dt * GYRO_YAW_GAIN,
      -YAW_MAX,
      YAW_MAX
    );
    gyroDeltaPitch = THREE.MathUtils.clamp(
      gyroDeltaPitch + rPitch * dt * GYRO_PITCH_GAIN,
      PITCH_MIN - basePitch,
      PITCH_MAX - basePitch
    );
    camCtrl.gyroPitch = THREE.MathUtils.clamp(basePitch + gyroDeltaPitch, PITCH_MIN, PITCH_MAX);
    recordGyroSample(camCtrl.gyroYaw, gyroDeltaPitch);
  }

  function stopRelativeSensor() {
    if (!relSensor) return;
    try {
      relSensor.removeEventListener('reading', onRelativeSensorReading);
      relSensor.stop();
    } catch {
      // ignore stop errors on inactive sensor
    }
    relSensor = null;
  }

  function startRelativeSensor() {
    if (typeof window === 'undefined' || typeof window.RelativeOrientationSensor !== 'function') {
      return;
    }
    try {
      relSensor = new window.RelativeOrientationSensor({ frequency: 60, referenceFrame: 'device' });
      relSensor.addEventListener('reading', onRelativeSensorReading);
      relSensor.addEventListener('error', () => stopRelativeSensor(), { once: true });
      relSensor.start();
    } catch {
      relSensor = null;
    }
  }

  async function setGyroEnabled(enabled, { silent = false } = {}) {
    if (!enabled) {
      camCtrl.gyroOn = false;
      touchActive = false;
      gyroDeltaPitch = 0;
      camCtrl.gyroYaw = 0;
      camCtrl.gyroPitch = basePitch;
      resetGyroStabilizer();
      sawRelativeOri = false;
      sawSensorReading = false;
      oriMode = null;
      lastMotionAt = 0;
      stopRelativeSensor();
      if (gyroListenerBound) {
        window.removeEventListener('deviceorientation', onGyro);
        window.removeEventListener('deviceorientationabsolute', onGyro);
        window.removeEventListener('devicemotion', onDeviceMotion);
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
    clampCam();
    resetGyroBaseline();
    sawRelativeOri = false;
    sawSensorReading = false;
    oriMode = null;
    lastMotionAt = 0;
    startRelativeSensor();
    if (!gyroListenerBound) {
      window.addEventListener('deviceorientation', onGyro);
      window.addEventListener('deviceorientationabsolute', onGyro);
      window.addEventListener('devicemotion', onDeviceMotion);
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
    resetGyroStabilizer();
  }

  function applyDragDelta(dx, dy, isTouch) {
    const sens = isTouch ? 0.0056 : 0.0042;
    const dyaw = dx * sens;
    const dpitch = dy * (sens * 0.85);
    camCtrl.targetYaw += dyaw;
    camCtrl.targetPitch += dpitch;
    camCtrl.velYaw = dyaw * 32;
    camCtrl.velPitch = dpitch * 32;
    dragSampledThisFrame = true;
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

  function update(
    dt,
    sec,
    { dragging, avatars, focusSeatIdx, focusSeat = null, keys, headGazeReady = true }
  ) {
    applyKeyStep(keys, dt);

    if (dragging) {
      if (camCtrl.gyroOn && !dragSampledThisFrame && dt > 0) {
        const holdDecay = Math.exp(-16 * dt);
        camCtrl.velYaw *= holdDecay;
        camCtrl.velPitch *= holdDecay;
      }
    } else if (Math.abs(camCtrl.velYaw) > 0.0008 || Math.abs(camCtrl.velPitch) > 0.0008) {
      camCtrl.targetYaw += camCtrl.velYaw * dt;
      camCtrl.targetPitch += camCtrl.velPitch * dt;
      const decay = Math.exp(-8.2 * dt);
      camCtrl.velYaw *= decay;
      camCtrl.velPitch *= decay;
      clampCam();
    }
    dragSampledThisFrame = false;

    if (camCtrl.gyroOn && !touchActive && dt > 0) {
      const sampleYaw = gyroAccumCount > 0 ? gyroAccumYaw / gyroAccumCount : camCtrl.gyroYaw;
      const samplePitch = gyroAccumCount > 0 ? gyroAccumPitch / gyroAccumCount : gyroDeltaPitch;
      gyroAccumYaw = 0;
      gyroAccumPitch = 0;
      gyroAccumCount = 0;

      // one-euro stabilization calms hand jitter while keeping turns responsive
      const safeDt = Math.max(0.001, dt);
      const dAlpha = 1 - Math.exp(-Math.PI * 2 * GYRO_D_CUTOFF * safeDt);
      gyroVelYaw = THREE.MathUtils.lerp(gyroVelYaw, (sampleYaw - smoothGyroYaw) / safeDt, dAlpha);
      gyroVelPitch = THREE.MathUtils.lerp(
        gyroVelPitch,
        (samplePitch - smoothGyroPitch) / safeDt,
        dAlpha
      );
      const speed = Math.hypot(gyroVelYaw, gyroVelPitch);
      const cutoff = Math.min(GYRO_MAX_CUTOFF, GYRO_MIN_CUTOFF + GYRO_SPEED_BETA * speed);
      const gAlpha = 1 - Math.exp(-Math.PI * 2 * cutoff * safeDt);
      smoothGyroYaw = THREE.MathUtils.lerp(smoothGyroYaw, sampleYaw, gAlpha);
      smoothGyroPitch = THREE.MathUtils.lerp(smoothGyroPitch, samplePitch, gAlpha);
    }

    const ty = camCtrl.gyroOn
      ? THREE.MathUtils.clamp(camCtrl.targetYaw + smoothGyroYaw, -YAW_MAX, YAW_MAX)
      : THREE.MathUtils.clamp(camCtrl.targetYaw + camCtrl.mouseYaw, -YAW_MAX, YAW_MAX);
    const tp = camCtrl.gyroOn
      ? THREE.MathUtils.clamp(camCtrl.targetPitch + smoothGyroPitch, PITCH_MIN, PITCH_MAX)
      : THREE.MathUtils.clamp(camCtrl.targetPitch + camCtrl.mousePitch, PITCH_MIN, PITCH_MAX);

    const camRate = touchActive ? 16 : camCtrl.gyroOn ? GYRO_CAM_RATE : 11;
    const smoothCam = 1 - Math.exp(-camRate * dt);

    camCtrl.prevYaw = camCtrl.yaw;
    camCtrl.yaw = THREE.MathUtils.lerp(camCtrl.yaw, ty, smoothCam);
    camCtrl.pitch = THREE.MathUtils.lerp(camCtrl.pitch, tp, smoothCam);
    const fullYaw = baseYaw + camCtrl.yaw;

    if (camCtrl.gyroOn) {
      const relPitch = camCtrl.pitch - basePitch;
      const localX = -Math.sin(camCtrl.yaw) * HEAD_NECK_RADIUS;
      const localY = Math.sin(relPitch) * (HEAD_NECK_RADIUS * 0.55);
      const localZ = -(1 - Math.cos(camCtrl.yaw)) * (HEAD_NECK_RADIUS * 0.7);
      const cosB = Math.cos(baseYaw);
      const sinB = Math.sin(baseYaw);
      camera.position.set(
        camPose.x + localX * cosB + localZ * sinB,
        camPose.y + localY,
        camPose.z - localX * sinB + localZ * cosB
      );
    } else {
      camera.position.copy(camPose);
    }
    camera.rotation.set(camCtrl.pitch, fullYaw, 0);

    const headSmooth = 1 - Math.exp(-5.5 * dt);
    const totalSeats = avatars.length + 1;
    for (const av of avatars) {
      if (!headGazeReady) {
        av.gazeYaw = 0;
        av.gazePitch = 0;
        av.gazeRoll = 0;
        av.headGrp.rotation.set(0, 0, 0);
        if ((av.emojiTimer || 0) <= 0) {
          stepBlink(av, dt, av.eyeGrps, 7.5);
        } else if ((av.emojiTimer || 0) > 0 && av.blinkProg > 0) {
          av.blinkProg = 0;
          for (let i = 0; i < av.eyeGrps.length; i++) av.eyeGrps[i].scale.y = 1;
        }
        continue;
      }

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

      // tilt head toward opposite shoulder for expression
      const avExcessYaw = Math.max(0, Math.abs(targetHeadY) - AVATAR_ROLL_THRESHOLD);
      const targetHeadZ = avExcessYaw > 0 ? Math.sign(targetHeadY) * avExcessYaw * 0.28 : 0;

      // smooth gaze anchor separately so fast emote shakes play unattenuated around it
      const curGazeY = Number.isFinite(av.gazeYaw) ? av.gazeYaw : av.headGrp.rotation.y;
      const curGazeX = Number.isFinite(av.gazePitch) ? av.gazePitch : av.headGrp.rotation.x;
      const curGazeZ = Number.isFinite(av.gazeRoll) ? av.gazeRoll : av.headGrp.rotation.z;

      av.gazeYaw = THREE.MathUtils.lerp(curGazeY, targetHeadY, headSmooth);
      av.gazePitch = THREE.MathUtils.lerp(curGazeX, targetHeadX, headSmooth);
      av.gazeRoll = THREE.MathUtils.lerp(curGazeZ, targetHeadZ, headSmooth);

      av.headGrp.rotation.y = av.gazeYaw + emY;
      av.headGrp.rotation.x = av.gazePitch + emX;
      av.headGrp.rotation.z = av.gazeRoll + emZ;

      if ((av.emojiTimer || 0) <= 0) {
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
    setTouchActive,
    recenter,
    applyDragDelta,
    applyMouseLook,
    update,
    dispose
  };
}
