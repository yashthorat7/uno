import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createGazeController,
  DEFAULT_PITCH
} from '../client/src/game3d/interaction/gazeController.js';

describe('gazeController camera and avatar gaze', () => {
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

    // -yaw tilts head toward left shoulder
    expect(avRight.headGrp.rotation.y).toBeLessThan(-0.5);
    expect(avRight.headGrp.rotation.z).toBeLessThan(-0.05);

    ctrl.dispose();
  });

  it('tracks touch drag inertia and recenters back to base pose cleanly', () => {
    const cam = new THREE.PerspectiveCamera();
    const ctrl = createGazeController(cam);
    ctrl.setCameraPose(0, 0.89, 1.2);
    ctrl.applyDragDelta(45, 10, true);
    ctrl.update(0.016, 0.016, { dragging: true, avatars: [], focusSeatIdx: -1, keys: new Set() });
    const yawAtRelease = ctrl.camCtrl.yaw;

    for (let i = 1; i <= 15; i++) {
      ctrl.update(0.016, i * 0.016, {
        dragging: false,
        avatars: [],
        focusSeatIdx: -1,
        keys: new Set()
      });
    }
    expect(ctrl.camCtrl.yaw).toBeGreaterThan(yawAtRelease + 0.08);

    ctrl.recenter();
    expect(ctrl.camCtrl.targetYaw).toBe(0);
    expect(ctrl.camCtrl.targetPitch).toBe(DEFAULT_PITCH);
    ctrl.dispose();
  });
});
