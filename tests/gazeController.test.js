import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  createGazeController,
  DEFAULT_PITCH
} from '../client/src/game3d/interaction/gazeController.js';
import {
  requestGyroPermission,
  resetGyroPermissionForTests
} from '../client/src/utils/gyro.js';

describe('gazeController gyro', () => {
  let listeners;
  let origWindow;
  let origDeviceOrientation;

  beforeEach(() => {
    listeners = new Map();
    origWindow = globalThis.window;
    origDeviceOrientation = globalThis.DeviceOrientationEvent;

    globalThis.DeviceOrientationEvent = class DeviceOrientationEvent {};
    globalThis.window = {
      DeviceOrientationEvent: globalThis.DeviceOrientationEvent,
      addEventListener: vi.fn((type, fn) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      }),
      removeEventListener: vi.fn((type, fn) => {
        listeners.get(type)?.delete(fn);
      })
    };
  });

  afterEach(() => {
    globalThis.window = origWindow;
    globalThis.DeviceOrientationEvent = origDeviceOrientation;
  });

  function emitOrientation(alpha, beta, gamma = 0) {
    const fns = listeners.get('deviceorientation');
    if (!fns) return;
    for (const fn of fns) fn({ alpha, beta, gamma });
  }

  it('tracks left/right yaw and up/down pitch relative to initial pose', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    const ok = await ctrl.setGyroEnabled(true);
    expect(ok).toBe(true);
    expect(ctrl.camCtrl.gyroOn).toBe(true);

    emitOrientation(10, 45, 0);
    expect(ctrl.camCtrl.gyroYaw).toBeCloseTo(0, 5);
    expect(ctrl.camCtrl.gyroPitch).toBeCloseTo(DEFAULT_PITCH, 5);

    emitOrientation(35, 45, 0);
    expect(ctrl.camCtrl.gyroYaw).toBeGreaterThan(0.32);
    expect(ctrl.camCtrl.gyroYaw).toBeLessThan(0.45);

    emitOrientation(10, 65, 0);
    expect(ctrl.camCtrl.gyroPitch).toBeGreaterThan(DEFAULT_PITCH + 0.2);
    expect(ctrl.camCtrl.gyroPitch).toBeLessThan(DEFAULT_PITCH + 0.32);

    ctrl.dispose();
  });

  it('avoids 180deg gimbal-lock jump when beta crosses 90deg', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    await ctrl.setGyroEnabled(true);

    emitOrientation(0, 85, 0);
    emitOrientation(180, 95, 180);
    expect(Math.abs(ctrl.camCtrl.gyroYaw)).toBeLessThan(0.05);
    expect(ctrl.camCtrl.gyroPitch).toBeCloseTo(DEFAULT_PITCH, 5);

    emitOrientation(0, 95, 0);
    expect(Math.abs(ctrl.camCtrl.gyroYaw)).toBeLessThan(0.05);
    expect(ctrl.camCtrl.gyroPitch).toBeGreaterThan(DEFAULT_PITCH + 0.1);

    ctrl.dispose();
  });

  it('recenters gyro baseline to current phone pose', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    await ctrl.setGyroEnabled(true);

    emitOrientation(0, 45, 0);
    emitOrientation(30, 60, 0);
    expect(ctrl.camCtrl.gyroYaw).toBeGreaterThan(0.4);

    ctrl.recenter();
    emitOrientation(30, 60, 0);
    expect(ctrl.camCtrl.gyroYaw).toBeCloseTo(0, 5);
    expect(ctrl.camCtrl.gyroPitch).toBeCloseTo(DEFAULT_PITCH, 5);

    ctrl.dispose();
  });

  it('returns false when iOS DeviceOrientationEvent.requestPermission denies access', async () => {
    globalThis.DeviceOrientationEvent.requestPermission = vi.fn(async () => 'denied');
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    const ok = await ctrl.setGyroEnabled(true);
    expect(ok).toBe(false);
    expect(ctrl.camCtrl.gyroOn).toBe(false);
    ctrl.dispose();
  });

  it('keeps camera upright without roll while tilting 3D avatar head to the opposite side at extreme yaw', () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    ctrl.setCameraPose(0, 0.89, 1.2);
    ctrl.setBaseYaw(0);

    const avLeft = {
      id: 'p2',
      seatIndex: 1,
      phase: 0,
      root: new THREE.Group(),
      headGrp: new THREE.Group(),
      eyeGrps: [],
      nextBlink: 5,
      blinkProg: 0,
      hasRemoteLook: true,
      remoteLookYaw: 0.72,
      remoteLookPitch: 0
    };
    const avRight = {
      id: 'p3',
      seatIndex: 2,
      phase: 0,
      root: new THREE.Group(),
      headGrp: new THREE.Group(),
      eyeGrps: [],
      nextBlink: 5,
      blinkProg: 0,
      hasRemoteLook: true,
      remoteLookYaw: -0.72,
      remoteLookPitch: 0
    };

    ctrl.applyDragDelta(-220, 0, false);
    for (let i = 0; i < 30; i++) {
      ctrl.update(0.05, i * 0.05, {
        dragging: false,
        avatars: [avLeft, avRight],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }
    expect(cam.rotation.z).toBeCloseTo(0, 6);
    expect(cam.position.x).toBeCloseTo(0, 6);
    expect(cam.position.z).toBeCloseTo(1.2, 6);

    // +yaw tilts head toward right shoulder
    expect(avLeft.headGrp.rotation.y).toBeGreaterThan(0.5);
    expect(avLeft.headGrp.rotation.z).toBeGreaterThan(0.05);
    expect(avRight.headGrp.rotation.y).toBeLessThan(-0.5);
    expect(avRight.headGrp.rotation.z).toBeLessThan(-0.05);
    ctrl.dispose();
  });

  it('supports Android devices reporting null alpha or deviceorientationabsolute', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    await ctrl.setGyroEnabled(true);

    emitOrientation(null, 45, 0);
    expect(ctrl.camCtrl.gyroYaw).toBeCloseTo(0, 5);
    emitOrientation(null, 55, -20);
    expect(ctrl.camCtrl.gyroYaw).toBeGreaterThan(0.2);
    expect(ctrl.camCtrl.gyroPitch).toBeGreaterThan(DEFAULT_PITCH + 0.1);

    const absFns = listeners.get('deviceorientationabsolute');
    expect(absFns?.size).toBe(1);
    for (const fn of absFns) fn({ type: 'deviceorientationabsolute', alpha: 40, beta: 45, gamma: 0 });
    expect(ctrl.camCtrl.gyroYaw).toBeDefined();

    ctrl.dispose();
  });

  it('reuses iOS permission granted in Settings without re-prompting outside user tap', async () => {
    resetGyroPermissionForTests();
    const requestPermission = vi
      .fn()
      .mockResolvedValueOnce('granted')
      .mockRejectedValueOnce(new Error('not allowed outside user gesture'));
    globalThis.DeviceOrientationEvent.requestPermission = requestPermission;

    expect(await requestGyroPermission()).toBe(true);

    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    expect(await ctrl.setGyroEnabled(true)).toBe(true);
    expect(ctrl.camCtrl.gyroOn).toBe(true);
    expect(requestPermission).toHaveBeenCalledTimes(1);

    emitOrientation(0, 60, 0);
    const absFns = listeners.get('deviceorientationabsolute');
    for (const fn of absFns) fn({ type: 'deviceorientationabsolute', alpha: 215, beta: 60, gamma: 0 });
    expect(ctrl.camCtrl.gyroYaw).toBeCloseTo(0, 5);

    ctrl.dispose();
    resetGyroPermissionForTests();
  });

  it('uses RelativeOrientationSensor when available and stops it on disable', async () => {
    let readingCb = null;
    const stopSpy = vi.fn();
    const sensorInstance = {
      quaternion: [Math.SQRT1_2, 0, 0, Math.SQRT1_2],
      addEventListener: vi.fn((type, fn) => {
        if (type === 'reading') readingCb = fn;
      }),
      removeEventListener: vi.fn(),
      start: vi.fn(),
      stop: stopSpy
    };
    globalThis.window.RelativeOrientationSensor = vi.fn(() => sensorInstance);

    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    await ctrl.setGyroEnabled(true);
    expect(sensorInstance.start).toHaveBeenCalled();

    readingCb();
    expect(ctrl.camCtrl.gyroYaw).toBeCloseTo(0, 5);
    expect(ctrl.camCtrl.gyroPitch).toBeCloseTo(DEFAULT_PITCH, 5);

    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.35);
    const qBase = new THREE.Quaternion(Math.SQRT1_2, 0, 0, Math.SQRT1_2);
    const qMoved = qYaw.multiply(qBase);
    sensorInstance.quaternion = [qMoved.x, qMoved.y, qMoved.z, qMoved.w];
    readingCb();
    expect(ctrl.camCtrl.gyroYaw).toBeGreaterThan(0.25);
    expect(ctrl.camCtrl.gyroYaw).toBeLessThan(0.35);

    ctrl.dispose();
    expect(stopSpy).toHaveBeenCalled();
  });

  it('returns false from requestGyroPermission when motion permissions are denied (Brave)', async () => {
    vi.stubGlobal('navigator', {
      permissions: {
        query: vi.fn(async () => ({ state: 'denied' }))
      }
    });
    try {
      expect(await requestGyroPermission()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('applies subtle neck-pivot parallax in gyro mode without rolling camera', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    ctrl.setCameraPose(0, 0.89, 1.2);
    await ctrl.setGyroEnabled(true);

    emitOrientation(0, 60, 0);
    emitOrientation(25, 60, 0);
    for (let i = 0; i < 20; i++) {
      ctrl.update(0.03, i * 0.03, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }

    expect(cam.rotation.z).toBeCloseTo(0, 6);
    expect(cam.position.x).toBeLessThan(-0.02);
    ctrl.dispose();
  });

  it('keeps opponent heads straight until headGazeReady is true', () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);

    const av = {
      id: 'p2',
      seatIndex: 1,
      phase: 1.9,
      root: new THREE.Group(),
      headGrp: new THREE.Group(),
      eyeGrps: [],
      nextBlink: 5,
      blinkProg: 0,
      hasRemoteLook: true,
      remoteLookYaw: 0.85,
      remoteLookPitch: -0.25
    };
    av.headGrp.rotation.set(0.4, -0.9, 0.2);

    for (let i = 0; i < 10; i++) {
      ctrl.update(0.05, i * 0.05, {
        dragging: false,
        avatars: [av],
        focusSeatIdx: 0,
        keys: new Set(),
        headGazeReady: false
      });
      expect(av.headGrp.rotation.x).toBe(0);
      expect(av.headGrp.rotation.y).toBe(0);
      expect(av.headGrp.rotation.z).toBe(0);
    }

    for (let i = 0; i < 30; i++) {
      ctrl.update(0.05, 1 + i * 0.05, {
        dragging: false,
        avatars: [av],
        focusSeatIdx: 0,
        keys: new Set(),
        headGazeReady: true
      });
    }
    expect(av.headGrp.rotation.y).toBeGreaterThan(0.7);
    expect(av.headGrp.rotation.x).toBeLessThan(-0.15);
    ctrl.dispose();
  });

  it('resets gyro baseline without jumping when switching from absolute to relative orientation', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    await ctrl.setGyroEnabled(true);

    const absFns = listeners.get('deviceorientationabsolute');
    for (const fn of absFns) fn({ type: 'deviceorientationabsolute', alpha: 210, beta: 60, gamma: 0 });
    expect(ctrl.camCtrl.gyroYaw).toBeCloseTo(0, 5);

    emitOrientation(15, 60, 0);
    expect(ctrl.camCtrl.gyroYaw).toBeCloseTo(0, 5);
    expect(ctrl.camCtrl.gyroPitch).toBeCloseTo(DEFAULT_PITCH, 5);

    ctrl.dispose();
  });

  it('anchors emote animations to remote look gaze without locking or damping fast shakes', () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);

    const av = {
      id: 'p2',
      seatIndex: 1,
      phase: 0,
      root: new THREE.Group(),
      headGrp: new THREE.Group(),
      eyeGrps: [],
      nextBlink: 5,
      blinkProg: 0,
      hasRemoteLook: true,
      remoteLookYaw: -0.92,
      remoteLookPitch: -0.18,
      emoteHeadYaw: 0,
      emoteHeadPitch: 0.035,
      emoteHeadRoll: 0,
      emoteLockGaze: false,
      emojiTimer: 8
    };

    for (let i = 0; i < 40; i++) {
      ctrl.update(0.05, i * 0.05, {
        dragging: false,
        avatars: [av],
        focusSeatIdx: 0,
        keys: new Set(),
        headGazeReady: true
      });
    }

    expect(av.headGrp.rotation.y).toBeLessThan(-0.85);
    expect(av.headGrp.rotation.x).toBeCloseTo(-0.145, 2);

    av.emoteHeadPitch = -0.12;
    av.emoteHeadRoll = 0.08;
    ctrl.update(0.016, 2.016, {
      dragging: false,
      avatars: [av],
      focusSeatIdx: 0,
      keys: new Set(),
      headGazeReady: true
    });

    expect(av.headGrp.rotation.y).toBeLessThan(-0.85);
    expect(av.headGrp.rotation.x).toBeLessThan(-0.27);
    expect(av.headGrp.rotation.z).toBeLessThan(-0.08);
    ctrl.dispose();
  });

  it('stabilizes rapid gyro hand-shake jitter while smoothly tracking intentional turns', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    await ctrl.setGyroEnabled(true);

    emitOrientation(0, 60, 0);

    let maxShakeYaw = 0;
    for (let i = 1; i <= 30; i++) {
      const sign = i % 2 === 0 ? 1 : -1;
      emitOrientation(sign * 1.5, 60 + sign * 1.2, 0);
      ctrl.update(0.016, i * 0.016, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
      maxShakeYaw = Math.max(maxShakeYaw, Math.abs(ctrl.camCtrl.yaw));
    }
    expect(maxShakeYaw).toBeLessThan(0.006);

    emitOrientation(40, 60, 0);
    for (let i = 0; i < 20; i++) {
      ctrl.update(0.02, 0.5 + i * 0.02, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }
    expect(ctrl.camCtrl.yaw).toBeGreaterThan(0.45);
    expect(ctrl.camCtrl.yaw).toBeLessThanOrEqual(ctrl.camCtrl.gyroYaw + 0.001);
    ctrl.dispose();
  });

  it('averages multi-sample gyro bursts within each frame interval cleanly', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    await ctrl.setGyroEnabled(true);

    emitOrientation(0, 60, 0);
    emitOrientation(12, 60, 0);
    emitOrientation(0, 60, 0);
    ctrl.update(0.016, 0.016, {
      dragging: false,
      avatars: [],
      focusSeatIdx: -1,
      keys: new Set()
    });
    const afterBurst = ctrl.camCtrl.yaw;

    ctrl.recenter();
    emitOrientation(0, 60, 0);
    emitOrientation(6, 60, 0);
    ctrl.update(0.016, 0.032, {
      dragging: false,
      avatars: [],
      focusSeatIdx: -1,
      keys: new Set()
    });
    expect(afterBurst).toBeCloseTo(ctrl.camCtrl.yaw, 2);
    ctrl.dispose();
  });

  it('pauses gyro during touch including 180deg turns and resumes from touch release pose', async () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    await ctrl.setGyroEnabled(true);

    emitOrientation(0, 60, 0);
    emitOrientation(25, 60, 0);
    for (let i = 0; i < 30; i++) {
      ctrl.update(0.02, i * 0.02, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }
    const yawBeforeTouch = ctrl.camCtrl.yaw;
    expect(yawBeforeTouch).toBeGreaterThan(0.3);

    ctrl.setTouchActive(true);
    // 180deg physical turn while finger is held must not move the camera
    emitOrientation(205, 60, 0);
    for (let i = 0; i < 10; i++) {
      ctrl.update(0.02, 1 + i * 0.02, {
        dragging: true,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }
    expect(ctrl.camCtrl.yaw).toBeCloseTo(yawBeforeTouch, 2);

    // finger swipe takes priority and sets final resting angle
    ctrl.applyDragDelta(-60, 0, true);
    for (let i = 0; i < 25; i++) {
      ctrl.update(0.02, 2 + i * 0.02, {
        dragging: true,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }
    const yawAfterSwipe = ctrl.camCtrl.yaw;
    expect(yawAfterSwipe).toBeLessThan(yawBeforeTouch - 0.25);

    // releasing finger re-anchors gyro to the new 180deg pose without jumping back
    ctrl.setTouchActive(false);
    emitOrientation(205, 60, 0);
    for (let i = 0; i < 10; i++) {
      ctrl.update(0.02, 3 + i * 0.02, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }
    expect(ctrl.camCtrl.yaw).toBeCloseTo(yawAfterSwipe, 2);

    // subsequent gyro motion moves relative to the released pose
    emitOrientation(225, 60, 0);
    for (let i = 0; i < 25; i++) {
      ctrl.update(0.02, 4 + i * 0.02, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }
    expect(ctrl.camCtrl.yaw).toBeGreaterThan(yawAfterSwipe + 0.22);
    ctrl.dispose();
  });

  it('matches non-gyro touch swipe momentum in gyro mode and preserves dragged pose when gyro binds', async () => {
    const camTouch = new THREE.PerspectiveCamera();
    const ctrlTouch = createGazeController(camTouch);
    ctrlTouch.setTouchActive(true);
    ctrlTouch.applyDragDelta(45, 10, true);
    ctrlTouch.update(0.016, 0.016, { dragging: true, avatars: [], focusSeatIdx: -1, keys: new Set() });
    ctrlTouch.setTouchActive(false);
    for (let i = 1; i <= 25; i++) {
      ctrlTouch.update(0.016, i * 0.016, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }

    const camGyro = new THREE.PerspectiveCamera();
    const ctrlGyro = createGazeController(camGyro);
    await ctrlGyro.setGyroEnabled(true);
    emitOrientation(0, 60, 0);
    ctrlGyro.setTouchActive(true);
    ctrlGyro.applyDragDelta(45, 10, true);
    ctrlGyro.update(0.016, 0.016, { dragging: true, avatars: [], focusSeatIdx: -1, keys: new Set() });
    const yawAtRelease = ctrlGyro.camCtrl.yaw;
    ctrlGyro.setTouchActive(false);
    emitOrientation(0, 60, 0);
    for (let i = 1; i <= 25; i++) {
      ctrlGyro.update(0.016, i * 0.016, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }

    // swipe inertia carries the camera further after release just like non-gyro mode
    expect(ctrlGyro.camCtrl.yaw).toBeGreaterThan(yawAtRelease + 0.08);
    expect(ctrlGyro.camCtrl.yaw).toBeCloseTo(ctrlTouch.camCtrl.yaw, 1);

    // binding gyro after an initial touch drag must not reset the camera back to 0
    const camLate = new THREE.PerspectiveCamera();
    const ctrlLate = createGazeController(camLate);
    ctrlLate.applyDragDelta(80, 0, true);
    for (let i = 0; i < 15; i++) {
      ctrlLate.update(0.016, i * 0.016, { dragging: true, avatars: [], focusSeatIdx: -1, keys: new Set() });
    }
    const draggedYaw = ctrlLate.camCtrl.targetYaw;
    await ctrlLate.setGyroEnabled(true);
    expect(ctrlLate.camCtrl.targetYaw).toBeCloseTo(draggedYaw, 5);

    ctrlTouch.dispose();
    ctrlGyro.dispose();
    ctrlLate.dispose();
  });
});
