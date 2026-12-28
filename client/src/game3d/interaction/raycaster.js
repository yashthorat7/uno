import * as THREE from 'three';
import { computeTargetSlotIdx } from '../cards/handLayout.js';
import { mapScreenNdcToWorldNdc } from '../core/panini.js';
import { hitCandidates } from '../core/scratch.js';

const THROW_PX = 52;

export function createRaycaster({
  camera,
  renderer,
  cardSystem,
  gazeController,
  getPaniniMetrics,
  getOpponentHitMeshes,
  canDraw,
  onPlaySlot,
  onReorderSlot,
  onDraw,
  onDiscardTap,
  onOpponentTap,
  onClickSound
}) {
  const raycaster = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  const dom = renderer.domElement;
  if (dom.style) dom.style.touchAction = 'none';
  const keys = new Set();

  let dragging = false;
  let moved = false;
  let startedOnCard = false;
  let draggedSlotKey = null;
  let activePointerId = null;
  let sx = 0;
  let sy = 0;
  let downX = 0;
  let downY = 0;
  let lastEmptyTap = 0;

  let hoveredSlotKey = null;
  let selectedTouchSlotKey = null;
  let prevSelectedSlotKey = null;
  let hoveringDraw = false;

  function isOverDiscard(e) {
    if (!updateNDC(e) || !cardSystem.discardHitbox) return false;
    camera.updateMatrixWorld();
    cardSystem.discardGroup?.updateMatrixWorld(true);
    cardSystem.discardHitbox.updateMatrixWorld(true);
    raycaster.setFromCamera(ptr, camera);
    return raycaster.intersectObject(cardSystem.discardHitbox, false).length > 0;
  }

  function computeCardDragOffset(e, isTouch = false) {
    const r = dom.getBoundingClientRect();
    const h = Math.max(1, r.height);
    const cfg = cardSystem.getFraming?.();
    const handDist = cfg?.handDist ?? 0.56;
    const visH = 2 * handDist * Math.tan(THREE.MathUtils.degToRad((camera.fov || 60) * 0.5));
    const dxNorm = (e.clientX - downX) / h;
    const upPx = downY - e.clientY;
    const upNorm = upPx / h;
    const throwPx = Math.min(THROW_PX, Math.max(34, Math.round(h * 0.12)));
    const ready = upPx >= throwPx || (upPx >= 28 && isOverDiscard(e));
    const x = THREE.MathUtils.clamp(dxNorm * visH, -0.52, 0.52);
    const dragThreshold = isTouch ? 12 : 6;
    const totalTravel = Math.hypot(e.clientX - downX, e.clientY - downY);
    const slots = cardSystem.getSlots?.();
    const canReorder = Array.isArray(slots) && slots.length > 1;
    const mode = ready ? 'throw' : canReorder && totalTravel >= dragThreshold ? 'reorder' : 'throw';

    if (mode === 'reorder') {
      const fromIdx = slots.findIndex((s) => s.slotKey === draggedSlotKey);
      const targetIdx =
        fromIdx >= 0 && cfg ? computeTargetSlotIdx(fromIdx, x, slots.length, cfg) : fromIdx;
      return { x, y: 0.02, z: 0, ready: false, mode: 'reorder', targetIdx };
    }

    return {
      x,
      y: THREE.MathUtils.clamp(upNorm * visH * 0.9, -0.04, 0.56),
      z: -THREE.MathUtils.clamp(upNorm * 0.28, 0, 0.24),
      ready,
      mode: 'throw',
      targetIdx: -1
    };
  }

  function updateNDC(e) {
    const r = dom.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const sx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const sy = -((e.clientY - r.top) / r.height) * 2 + 1;
    mapScreenNdcToWorldNdc(sx, sy, getPaniniMetrics?.(), ptr);
    return true;
  }

  function pickScene() {
    camera.updateMatrixWorld();
    cardSystem.handPivot.updateMatrixWorld(true);
    cardSystem.drawPileGroup.updateMatrixWorld(true);
    cardSystem.discardGroup?.updateMatrixWorld(true);
    raycaster.setFromCamera(ptr, camera);

    hitCandidates.length = 0;
    const children = cardSystem.handHitGroup.children;
    for (let i = 0; i < children.length; i++) {
      const hp = children[i];
      const ids = hp.userData.cardIds;
      let visible = ids && ids.length > 0;
      for (let j = 0; visible && j < ids.length; j++) {
        if (cardSystem.hiddenFlyingIds.has(ids[j])) visible = false;
      }
      if (visible) hitCandidates.push(hp);
    }

    const hHits = raycaster.intersectObjects(hitCandidates, false);
    if (hHits.length > 0 && hHits[0].object.userData.isSlotHit) {
      return { type: 'slot', slotKey: hHits[0].object.userData.slotKey };
    }

    const dHits = raycaster.intersectObject(cardSystem.drawHitbox, false);
    if (dHits.length > 0) return { type: 'draw' };

    const discHits = raycaster.intersectObject(cardSystem.discardHitbox, false);
    if (discHits.length > 0) return { type: 'discard' };

    const oppMeshes = getOpponentHitMeshes();
    if (oppMeshes.length > 0) {
      const oHits = raycaster.intersectObjects(oppMeshes, false);
      if (oHits.length > 0) {
        return {
          type: 'opponent',
          id: oHits[0].object.userData.opponentId,
          name: oHits[0].object.userData.opponentName
        };
      }
    }
    return null;
  }

  function checkHover() {
    const hit = pickScene();
    if (hit?.type === 'slot') {
      hoveredSlotKey = hit.slotKey;
      hoveringDraw = false;
      dom.style.cursor = 'pointer';
    } else if (hit?.type === 'draw') {
      hoveredSlotKey = null;
      const drawable = canDraw ? canDraw() : true;
      hoveringDraw = drawable;
      dom.style.cursor = drawable ? 'pointer' : dragging ? 'grabbing' : 'grab';
    } else if (hit?.type === 'discard' || hit?.type === 'opponent') {
      hoveredSlotKey = null;
      hoveringDraw = false;
      dom.style.cursor = 'pointer';
    } else {
      hoveredSlotKey = null;
      hoveringDraw = false;
      dom.style.cursor = dragging ? 'grabbing' : 'grab';
    }
  }

  function handleTap(e) {
    if (!updateNDC(e)) return;
    const hit = pickScene();

    selectedTouchSlotKey = null;
    if (!hit) {
      const now = performance.now();
      if (now - lastEmptyTap < 300) gazeController.recenter();
      lastEmptyTap = now;
      return;
    }

    if (hit.type === 'draw') {
      onDraw?.();
      return;
    }

    if (hit.type === 'discard') {
      onDiscardTap?.();
      return;
    }

    if (hit.type === 'opponent') {
      onOpponentTap?.({ id: hit.id, name: hit.name });
    }
  }

  function onPointerDown(e) {
    if (activePointerId !== null) return;
    dragging = true;
    moved = false;
    activePointerId = e.pointerId;
    try {
      dom.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic events without capture support
    }
    gazeController.camCtrl.velYaw = 0;
    gazeController.camCtrl.velPitch = 0;
    sx = downX = e.clientX;
    sy = downY = e.clientY;
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    const hit = updateNDC(e) ? pickScene() : null;
    startedOnCard = hit?.type === 'slot';
    if (startedOnCard) {
      draggedSlotKey = hit.slotKey || null;
      prevSelectedSlotKey = selectedTouchSlotKey;
      selectedTouchSlotKey = draggedSlotKey;
      cardSystem.setDraggedSlot?.(draggedSlotKey, { x: 0, y: 0, z: 0, ready: false });
      onClickSound?.();
      if (!isTouch) dom.style.cursor = 'grabbing';
    } else {
      draggedSlotKey = null;
      prevSelectedSlotKey = null;
      selectedTouchSlotKey = null;
      cardSystem.setDraggedSlot?.(null);
    }
  }

  function onPointerMove(e) {
    if (dragging && e.pointerId === activePointerId) {
      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      if (draggedSlotKey) {
        gazeController.camCtrl.velYaw = 0;
        gazeController.camCtrl.velPitch = 0;
        const dragThreshold = isTouch ? 12 : 6;
        if (Math.hypot(e.clientX - downX, e.clientY - downY) >= dragThreshold) moved = true;
        cardSystem.setDraggedSlot?.(draggedSlotKey, computeCardDragOffset(e, isTouch));
        return;
      }

      const dragThreshold = isTouch ? 12 : 6;
      if (!moved && Math.hypot(e.clientX - downX, e.clientY - downY) >= dragThreshold) {
        moved = true;
        selectedTouchSlotKey = null;
        hoveredSlotKey = null;
      }
      if (moved) {
        gazeController.applyDragDelta(e.clientX - sx, e.clientY - sy, isTouch);
        sx = e.clientX;
        sy = e.clientY;
        hoveredSlotKey = null;
        hoveringDraw = false;
        if (e.pointerType === 'mouse') dom.style.cursor = 'grabbing';
        return;
      }
    }

    if (e.pointerType === 'mouse' && !dragging) {
      if (!updateNDC(e)) return;
      checkHover();
      gazeController.applyMouseLook(ptr.x, ptr.y, Boolean(hoveredSlotKey));
    }
  }

  function onPointerUp(e) {
    if (!dragging || e.pointerId !== activePointerId) return;
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    const activeDragSlot = draggedSlotKey;
    const prevSel = prevSelectedSlotKey;
    const dragOffset = activeDragSlot ? computeCardDragOffset(e, isTouch) : null;
    const dragThreshold = isTouch ? 12 : 6;
    const totalTravel = Math.hypot(e.clientX - downX, e.clientY - downY);

    dragging = false;
    startedOnCard = false;
    draggedSlotKey = null;
    prevSelectedSlotKey = null;
    activePointerId = null;
    try {
      dom.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic events without capture support
    }
    cardSystem.setDraggedSlot?.(null);

    if (activeDragSlot) {
      gazeController.camCtrl.velYaw = 0;
      gazeController.camCtrl.velPitch = 0;
      if (dragOffset?.ready) {
        selectedTouchSlotKey = null;
        onPlaySlot?.(activeDragSlot);
      } else if (totalTravel < dragThreshold) {
        selectedTouchSlotKey = prevSel === activeDragSlot ? null : activeDragSlot;
      } else if (dragOffset?.mode === 'reorder' && dragOffset.targetIdx >= 0) {
        selectedTouchSlotKey = null;
        const slots = cardSystem.getSlots?.();
        const fromIdx = Array.isArray(slots)
          ? slots.findIndex((s) => s.slotKey === activeDragSlot)
          : -1;
        if (fromIdx >= 0 && dragOffset.targetIdx !== fromIdx) {
          onReorderSlot?.(activeDragSlot, dragOffset.targetIdx);
        }
      } else {
        selectedTouchSlotKey = null;
      }
      if (e.pointerType === 'mouse' && updateNDC(e)) checkHover();
      return;
    }

    selectedTouchSlotKey = null;
    if (!moved && totalTravel < dragThreshold) {
      gazeController.camCtrl.velYaw = 0;
      gazeController.camCtrl.velPitch = 0;
      handleTap(e);
    }
    if (e.pointerType === 'mouse' && updateNDC(e)) checkHover();
  }

  function resetActivePointer() {
    if (activePointerId === null) return;
    const pid = activePointerId;
    dragging = false;
    moved = false;
    startedOnCard = false;
    draggedSlotKey = null;
    prevSelectedSlotKey = null;
    selectedTouchSlotKey = null;
    activePointerId = null;
    try {
      dom.releasePointerCapture?.(pid);
    } catch {
      // ignore synthetic events without capture support
    }
    cardSystem.setDraggedSlot?.(null);
  }

  function onPointerCancel(e) {
    if (e.pointerId === activePointerId) {
      resetActivePointer();
    }
  }

  function onKeyDown(e) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const k = e.key.toLowerCase();
    if (k === 'r') gazeController.recenter();
    else if (k === 'w' || k === 'a' || k === 's' || k === 'd' || k.startsWith('arrow')) {
      keys.add(k);
    }
  }

  function onKeyUp(e) {
    keys.delete(e.key.toLowerCase());
  }

  dom.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('blur', resetActivePointer);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    getState: () => ({
      dragging,
      draggedSlotKey,
      hoveredSlotKey,
      selectedTouchSlotKey,
      hoveringDraw,
      keys
    }),
    dispose() {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', resetActivePointer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    }
  };
}
