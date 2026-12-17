import * as THREE from 'three';
import { stepBlink } from '../core/viewport.js';
import { PLAYER_EYE_Y, PLAYER_SEAT_Z } from '../room/seatingLayout.js';

export const CAM_POS = new THREE.Vector3(0, PLAYER_EYE_Y, PLAYER_SEAT_Z);
export const DEFAULT_PITCH = -0.34;
export const YAW_MAX = THREE.MathUtils.degToRad(90);
export const PITCH_MIN = -1.01;
export const PITCH_MAX = 0.73;

const AVATAR_ROLL_THRESHOLD = 0.28;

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
    mousePitch: 0
  };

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
  }

  function clampCam() {
    camCtrl.targetYaw = THREE.MathUtils.clamp(camCtrl.targetYaw, -YAW_MAX, YAW_MAX);
    camCtrl.targetPitch = THREE.MathUtils.clamp(camCtrl.targetPitch, PITCH_MIN, PITCH_MAX);
  }

  function recenter() {
    camCtrl.targetYaw = 0;
    camCtrl.targetPitch = basePitch;
    camCtrl.velYaw = 0;
    camCtrl.velPitch = 0;
    camCtrl.mouseYaw = 0;
    camCtrl.mousePitch = 0;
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

    if (!dragging && (Math.abs(camCtrl.velYaw) > 0.0008 || Math.abs(camCtrl.velPitch) > 0.0008)) {
      camCtrl.targetYaw += camCtrl.velYaw * dt;
      camCtrl.targetPitch += camCtrl.velPitch * dt;
      const decay = Math.exp(-8.2 * dt);
      camCtrl.velYaw *= decay;
      camCtrl.velPitch *= decay;
      clampCam();
    }

    const ty = THREE.MathUtils.clamp(camCtrl.targetYaw + camCtrl.mouseYaw, -YAW_MAX, YAW_MAX);
    const tp = THREE.MathUtils.clamp(camCtrl.targetPitch + camCtrl.mousePitch, PITCH_MIN, PITCH_MAX);
    const smoothCam = 1 - Math.exp(-11 * dt);

    camCtrl.prevYaw = camCtrl.yaw;
    camCtrl.yaw = THREE.MathUtils.lerp(camCtrl.yaw, ty, smoothCam);
    camCtrl.pitch = THREE.MathUtils.lerp(camCtrl.pitch, tp, smoothCam);

    camera.position.copy(camPose);
    camera.rotation.set(camCtrl.pitch, baseYaw + camCtrl.yaw, 0);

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

  return {
    camCtrl,
    getBaseYaw: () => baseYaw,
    setBaseYaw,
    setCameraPose,
    setDefaultPitch,
    recenter,
    applyDragDelta,
    applyMouseLook,
    update,
    dispose: () => {}
  };
}
