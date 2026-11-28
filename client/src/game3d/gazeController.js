import * as THREE from 'three';
import { PLAYER_EYE_Y, PLAYER_SEAT_Z } from './seatingLayout.js';

export const CAM_POS = new THREE.Vector3(0, PLAYER_EYE_Y, PLAYER_SEAT_Z);
export const DEFAULT_PITCH = -0.16;
export const YAW_MAX = THREE.MathUtils.degToRad(68);
export const PITCH_MIN = THREE.MathUtils.degToRad(-50);
export const PITCH_MAX = THREE.MathUtils.degToRad(30);

function getScreenOrientationAngle() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') {
    return screen.orientation.angle;
  }
  return typeof window.orientation === 'number' ? window.orientation : 0;
}

export function createGazeController(camera) {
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

  function setDefaultPitch(nextPitch) {
    const wasAtBase = Math.abs(camCtrl.targetPitch - basePitch) < 0.04;
    basePitch = nextPitch;
    if (wasAtBase) {
      camCtrl.targetPitch = nextPitch;
      camCtrl.pitch = nextPitch;
    }
    camCtrl.gyroPitch = nextPitch;
  }

  let gyroListenerBound = false;

  function clampCam() {
    camCtrl.targetYaw = THREE.MathUtils.clamp(camCtrl.targetYaw, -YAW_MAX, YAW_MAX);
    camCtrl.targetPitch = THREE.MathUtils.clamp(camCtrl.targetPitch, PITCH_MIN, PITCH_MAX);
  }

  function onGyro(ev) {
    if (ev.alpha === null || ev.beta === null) return;
    const angle = getScreenOrientationAngle();
    const rawB = ev.beta;
    const rawG = ev.gamma || 0;

    let pitchInput = rawB;
    if (angle === 90) pitchInput = -rawG;
    else if (angle === -90 || angle === 270) pitchInput = rawG;
    else if (angle === 180) pitchInput = -rawB;

    if (camCtrl.baseA === null) {
      camCtrl.baseA = ev.alpha;
      camCtrl.baseB = pitchInput;
    }
    let da = ev.alpha - camCtrl.baseA;
    if (da > 180) da -= 360;
    if (da < -180) da += 360;
    const db = pitchInput - camCtrl.baseB;

    camCtrl.gyroYaw = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(da), -YAW_MAX, YAW_MAX);
    camCtrl.gyroPitch = THREE.MathUtils.clamp(
      basePitch + THREE.MathUtils.degToRad(db),
      PITCH_MIN,
      PITCH_MAX
    );
  }

  async function setGyroEnabled(enabled) {
    if (!enabled) {
      camCtrl.gyroOn = false;
      if (gyroListenerBound) {
        window.removeEventListener('deviceorientation', onGyro);
        gyroListenerBound = false;
      }
      return;
    }

    try {
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
      ) {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return;
      }
      if ('DeviceOrientationEvent' in window) {
        camCtrl.gyroOn = true;
        camCtrl.baseA = null;
        camCtrl.baseB = null;
        if (!gyroListenerBound) {
          window.addEventListener('deviceorientation', onGyro);
          gyroListenerBound = true;
        }
      }
    } catch {
      camCtrl.gyroOn = false;
    }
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
      ? camCtrl.gyroYaw
      : THREE.MathUtils.clamp(camCtrl.targetYaw + camCtrl.mouseYaw, -YAW_MAX, YAW_MAX);
    const tp = camCtrl.gyroOn
      ? camCtrl.gyroPitch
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
