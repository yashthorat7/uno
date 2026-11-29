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
    expect(ctrl.camCtrl.gyroYaw).toBeGreaterThan(0.4);

    emitOrientation(10, 65, 0);
    expect(ctrl.camCtrl.gyroPitch).toBeGreaterThan(DEFAULT_PITCH + 0.3);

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
    expect(ctrl.camCtrl.gyroPitch).toBeGreaterThan(DEFAULT_PITCH + 0.15);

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
    expect(ctrl.camCtrl.gyroPitch).toBeGreaterThan(DEFAULT_PITCH + 0.15);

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
});
