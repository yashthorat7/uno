import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHARED_GEOS } from '../client/src/game3d/core/scratch.js';
import { createRaycaster } from '../client/src/game3d/interaction/raycaster.js';

function createFakeTarget() {
  const listeners = new Map();
  return {
    style: { cursor: '' },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      listeners.get(type)?.delete(fn);
    },
    emit(type, ev) {
      const fns = listeners.get(type);
      if (!fns) return;
      for (const fn of fns) fn(ev);
    }
  };
}

describe('raycaster mobile touch drag-and-drop and desktop click', () => {
  let win;
  let origWindow;
  let origPerformance;

  beforeEach(() => {
    origWindow = globalThis.window;
    origPerformance = globalThis.performance;
    win = createFakeTarget();
    globalThis.window = win;
    globalThis.performance = { now: () => 1000 };
  });

  afterEach(() => {
    globalThis.window = origWindow;
    globalThis.performance = origPerformance;
  });

  function setupRig() {
    const dom = createFakeTarget();
    const camera = new THREE.PerspectiveCamera(60, 0.5, 0.1, 20);
    camera.position.set(0, 0.89, 1.2);
    camera.lookAt(0, 0.5, 0);
    camera.updateMatrixWorld();

    const handPivot = new THREE.Group();
    const handHitGroup = new THREE.Group();
    handPivot.add(handHitGroup);
    const slotHit = new THREE.Mesh(
      SHARED_GEOS.HIT_SINGLE,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    slotHit.position.set(0, 0.65, 0.4);
    slotHit.userData = { isSlotHit: true, slotKey: 'card_1', cardIds: [1] };
    handHitGroup.add(slotHit);
    handPivot.updateMatrixWorld(true);

    const drawHitbox = new THREE.Mesh(
      SHARED_GEOS.UNIT_BOX,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    drawHitbox.position.set(-2, 0, -2);
    const discardHitbox = new THREE.Mesh(
      SHARED_GEOS.UNIT_BOX,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    discardHitbox.position.set(2, 0, -2);

    const setDraggedSlot = vi.fn();
    const applyDragDelta = vi.fn();
    const onPlaySlot = vi.fn();

    const rc = createRaycaster({
      camera,
      renderer: { domElement: dom },
      cardSystem: {
        handPivot,
        handHitGroup,
        drawPileGroup: new THREE.Group(),
        discardGroup: new THREE.Group(),
        drawHitbox,
        discardHitbox,
        hiddenFlyingIds: new Set(),
        setDraggedSlot,
        getFraming: () => ({ handDist: 0.6 })
      },
      gazeController: {
        camCtrl: { velYaw: 1, velPitch: 1 },
        recenter: vi.fn(),
        applyDragDelta,
        applyMouseLook: vi.fn()
      },
      getOpponentHitMeshes: () => [],
      canDraw: () => true,
      onPlaySlot,
      onDraw: vi.fn(),
      onDiscardTap: vi.fn(),
      onOpponentTap: vi.fn(),
      onClickSound: vi.fn()
    });

    const projected = slotHit.position.clone().project(camera);
    const cardX = ((projected.x + 1) / 2) * 400;
    const cardY = ((1 - projected.y) / 2) * 800;
    return { dom, rc, setDraggedSlot, applyDragDelta, onPlaySlot, cardX, cardY };
  }

  it('locks room look on touch card drag, snaps back under threshold, and throws above threshold', () => {
    const { dom, rc, setDraggedSlot, applyDragDelta, onPlaySlot, cardX, cardY } = setupRig();

    // small move snaps back without playing
    dom.emit('pointerdown', { pointerType: 'touch', pointerId: 1, clientX: cardX, clientY: cardY });
    expect(rc.getState().draggedSlotKey).toBe('card_1');

    // ignore secondary pointer during active drag
    dom.emit('pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 20, clientY: 20 });
    expect(rc.getState().draggedSlotKey).toBe('card_1');

    win.emit('pointermove', {
      pointerType: 'touch',
      pointerId: 1,
      clientX: cardX + 12,
      clientY: cardY - 28
    });
    expect(applyDragDelta).not.toHaveBeenCalled();
    expect(setDraggedSlot).toHaveBeenLastCalledWith(
      'card_1',
      expect.objectContaining({ ready: false })
    );

    win.emit('pointerup', {
      pointerType: 'touch',
      pointerId: 1,
      clientX: cardX + 12,
      clientY: cardY - 28
    });
    expect(onPlaySlot).not.toHaveBeenCalled();
    expect(setDraggedSlot).toHaveBeenLastCalledWith(null);
    expect(rc.getState().draggedSlotKey).toBeNull();

    // full throw plays without rotating room
    dom.emit('pointerdown', { pointerType: 'touch', pointerId: 3, clientX: cardX, clientY: cardY });
    win.emit('pointermove', {
      pointerType: 'touch',
      pointerId: 3,
      clientX: cardX,
      clientY: cardY - 82
    });
    expect(setDraggedSlot).toHaveBeenLastCalledWith(
      'card_1',
      expect.objectContaining({ ready: true })
    );
    expect(applyDragDelta).not.toHaveBeenCalled();

    win.emit('pointerup', {
      pointerType: 'touch',
      pointerId: 3,
      clientX: cardX,
      clientY: cardY - 82
    });
    expect(onPlaySlot).toHaveBeenCalledWith('card_1');
    expect(setDraggedSlot).toHaveBeenLastCalledWith(null);

    rc.dispose();
  });

  it('pans room look on empty touch drag and requires drag-to-throw on desktop too while lifting on click', () => {
    const { dom, rc, setDraggedSlot, applyDragDelta, onPlaySlot, cardX, cardY } = setupRig();

    dom.emit('pointerdown', { pointerType: 'touch', pointerId: 4, clientX: 20, clientY: 20 });
    expect(rc.getState().draggedSlotKey).toBeNull();
    win.emit('pointermove', { pointerType: 'touch', pointerId: 4, clientX: 70, clientY: 25 });
    expect(applyDragDelta).toHaveBeenCalledTimes(1);
    win.emit('pointerup', { pointerType: 'touch', pointerId: 4, clientX: 70, clientY: 25 });
    expect(onPlaySlot).not.toHaveBeenCalled();

    // touch tap lifts card for inspection without playing, second tap lowers it
    dom.emit('pointerdown', { pointerType: 'touch', pointerId: 10, clientX: cardX, clientY: cardY });
    win.emit('pointerup', { pointerType: 'touch', pointerId: 10, clientX: cardX, clientY: cardY });
    expect(onPlaySlot).not.toHaveBeenCalled();
    expect(rc.getState().selectedTouchSlotKey).toBe('card_1');
    dom.emit('pointerdown', { pointerType: 'touch', pointerId: 11, clientX: cardX, clientY: cardY });
    win.emit('pointerup', { pointerType: 'touch', pointerId: 11, clientX: cardX, clientY: cardY });
    expect(rc.getState().selectedTouchSlotKey).toBeNull();

    // desktop mouse click lifts card without playing
    dom.emit('pointerdown', { pointerType: 'mouse', pointerId: 5, clientX: cardX, clientY: cardY });
    win.emit('pointerup', { pointerType: 'mouse', pointerId: 5, clientX: cardX, clientY: cardY });
    expect(onPlaySlot).not.toHaveBeenCalled();
    expect(rc.getState().selectedTouchSlotKey).toBe('card_1');

    // desktop drag respects throw threshold
    onPlaySlot.mockClear();
    applyDragDelta.mockClear();
    dom.emit('pointerdown', { pointerType: 'mouse', pointerId: 6, clientX: cardX, clientY: cardY });
    win.emit('pointermove', {
      pointerType: 'mouse',
      pointerId: 6,
      clientX: cardX + 10,
      clientY: cardY - 24
    });
    expect(applyDragDelta).not.toHaveBeenCalled();
    expect(setDraggedSlot).toHaveBeenLastCalledWith(
      'card_1',
      expect.objectContaining({ ready: false })
    );
    win.emit('pointerup', {
      pointerType: 'mouse',
      pointerId: 6,
      clientX: cardX + 10,
      clientY: cardY - 24
    });
    expect(onPlaySlot).not.toHaveBeenCalled();

    dom.emit('pointerdown', { pointerType: 'mouse', pointerId: 7, clientX: cardX, clientY: cardY });
    win.emit('pointermove', {
      pointerType: 'mouse',
      pointerId: 7,
      clientX: cardX,
      clientY: cardY - 76
    });
    expect(setDraggedSlot).toHaveBeenLastCalledWith(
      'card_1',
      expect.objectContaining({ ready: true })
    );
    win.emit('pointerup', {
      pointerType: 'mouse',
      pointerId: 7,
      clientX: cardX,
      clientY: cardY - 76
    });
    expect(onPlaySlot).toHaveBeenCalledWith('card_1');
    expect(applyDragDelta).not.toHaveBeenCalled();

    rc.dispose();
  });

  it('switches between horizontal reorder and upward throw and commits reorder on release', () => {
    const dom = createFakeTarget();
    const camera = new THREE.PerspectiveCamera(60, 0.5, 0.1, 20);
    camera.position.set(0, 0.89, 1.2);
    camera.lookAt(0, 0.5, 0);
    camera.updateMatrixWorld();

    const cfg = { handDist: 0.6, handScale: 1, cardStep: 0.12, handY: 0.65 };
    const slots = [
      { slotKey: '1', cards: [{ id: 1 }] },
      { slotKey: '2', cards: [{ id: 2 }] },
      { slotKey: '3', cards: [{ id: 3 }] }
    ];

    const handPivot = new THREE.Group();
    const handHitGroup = new THREE.Group();
    handPivot.add(handHitGroup);
    const slotHit = new THREE.Mesh(
      SHARED_GEOS.HIT_SINGLE,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    slotHit.position.set(-0.12, 0.65, 0.4);
    slotHit.userData = { isSlotHit: true, slotKey: '1', cardIds: [1] };
    handHitGroup.add(slotHit);
    handPivot.updateMatrixWorld(true);

    const drawHitbox = new THREE.Mesh(
      SHARED_GEOS.UNIT_BOX,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    drawHitbox.position.set(-2, 0, -2);
    const discardHitbox = new THREE.Mesh(
      SHARED_GEOS.UNIT_BOX,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    discardHitbox.position.set(2, 0, -2);

    const setDraggedSlot = vi.fn();
    const onPlaySlot = vi.fn();
    const onReorderSlot = vi.fn();

    const rc = createRaycaster({
      camera,
      renderer: { domElement: dom },
      cardSystem: {
        handPivot,
        handHitGroup,
        drawPileGroup: new THREE.Group(),
        discardGroup: new THREE.Group(),
        drawHitbox,
        discardHitbox,
        hiddenFlyingIds: new Set(),
        setDraggedSlot,
        getFraming: () => cfg,
        getSlots: () => slots
      },
      gazeController: {
        camCtrl: { velYaw: 0, velPitch: 0 },
        recenter: vi.fn(),
        applyDragDelta: vi.fn(),
        applyMouseLook: vi.fn()
      },
      getOpponentHitMeshes: () => [],
      canDraw: () => true,
      onPlaySlot,
      onReorderSlot,
      onDraw: vi.fn(),
      onDiscardTap: vi.fn(),
      onOpponentTap: vi.fn(),
      onClickSound: vi.fn()
    });

    const projected = slotHit.position.clone().project(camera);
    const cardX = ((projected.x + 1) / 2) * 400;
    const cardY = ((1 - projected.y) / 2) * 800;

    // horizontal drag enters reorder mode and commits on release
    dom.emit('pointerdown', { pointerType: 'mouse', pointerId: 20, clientX: cardX, clientY: cardY });
    win.emit('pointermove', {
      pointerType: 'mouse',
      pointerId: 20,
      clientX: cardX + 260,
      clientY: cardY - 6
    });
    expect(setDraggedSlot).toHaveBeenLastCalledWith(
      '1',
      expect.objectContaining({ mode: 'reorder', y: 0.02, z: 0, ready: false, targetIdx: 2 })
    );
    win.emit('pointerup', {
      pointerType: 'mouse',
      pointerId: 20,
      clientX: cardX + 260,
      clientY: cardY - 6
    });
    expect(onReorderSlot).toHaveBeenCalledWith('1', 2);
    expect(onPlaySlot).not.toHaveBeenCalled();

    // pulling upward mid-drag switches seamlessly to throw mode
    onReorderSlot.mockClear();
    dom.emit('pointerdown', { pointerType: 'mouse', pointerId: 21, clientX: cardX, clientY: cardY });
    win.emit('pointermove', {
      pointerType: 'mouse',
      pointerId: 21,
      clientX: cardX + 240,
      clientY: cardY - 4
    });
    expect(setDraggedSlot).toHaveBeenLastCalledWith(
      '1',
      expect.objectContaining({ mode: 'reorder', ready: false })
    );
    win.emit('pointermove', {
      pointerType: 'mouse',
      pointerId: 21,
      clientX: cardX + 240,
      clientY: cardY - 82
    });
    expect(setDraggedSlot).toHaveBeenLastCalledWith(
      '1',
      expect.objectContaining({ mode: 'throw', ready: true, targetIdx: -1 })
    );
    win.emit('pointerup', {
      pointerType: 'mouse',
      pointerId: 21,
      clientX: cardX + 240,
      clientY: cardY - 82
    });
    expect(onPlaySlot).toHaveBeenCalledWith('1');
    expect(onReorderSlot).not.toHaveBeenCalled();

    rc.dispose();
  });
});
