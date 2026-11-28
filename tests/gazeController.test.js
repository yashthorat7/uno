import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  createGazeController,
  DEFAULT_PITCH
} from '../client/src/game3d/interaction/gazeController.js';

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
});
