import * as THREE from 'three';
import { hitCandidates } from '../core/scratch.js';

export function createRaycaster({
  camera,
  renderer,
  cardSystem,
  gazeController,
  getOpponentHitMeshes,
  canDraw,
  onPlaySlot,
  onDraw,
  onDiscardTap,
  onOpponentTap,
  onClickSound
}) {
  const raycaster = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  const dom = renderer.domElement;
  const keys = new Set();

  let dragging = false;
  let moved = false;
  let startedOnCard = false;
  let activePointerId = null;
  let sx = 0;
  let sy = 0;
  let downX = 0;
  let downY = 0;
  let lastEmptyTap = 0;

  let hoveredSlotKey = null;
  let selectedTouchSlotKey = null;
  let hoveringDraw = false;

  function updateNDC(e) {
    const r = dom.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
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
      return;
    }

    if (hit.type === 'slot') {
      onPlaySlot?.(hit.slotKey);
    }
  }

  function onPointerDown(e) {
    dragging = true;
    moved = false;
    activePointerId = e.pointerId;
    gazeController.camCtrl.velYaw = 0;
    gazeController.camCtrl.velPitch = 0;
    sx = downX = e.clientX;
    sy = downY = e.clientY;
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    const hit = isTouch && updateNDC(e) ? pickScene() : null;
    startedOnCard = hit?.type === 'slot';
    if (startedOnCard) {
      selectedTouchSlotKey = hit.slotKey || null;
      onClickSound?.();
    }
  }

  function onPointerMove(e) {
    if (dragging && e.pointerId === activePointerId) {
      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      const dragThreshold = startedOnCard ? 36 : isTouch ? 12 : 6;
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
    const dragThreshold = startedOnCard ? 36 : isTouch ? 12 : 6;
    const totalTravel = Math.hypot(e.clientX - downX, e.clientY - downY);
    dragging = false;
    startedOnCard = false;
    activePointerId = null;

    if (!moved && totalTravel < dragThreshold) {
      gazeController.camCtrl.velYaw = 0;
      gazeController.camCtrl.velPitch = 0;
      handleTap(e);
    } else {
      selectedTouchSlotKey = null;
    }
    if (e.pointerType === 'mouse' && updateNDC(e)) checkHover();
  }

  function onPointerCancel(e) {
    if (e.pointerId === activePointerId) {
      dragging = false;
      moved = false;
      activePointerId = null;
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
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    getState: () => ({ dragging, hoveredSlotKey, selectedTouchSlotKey, hoveringDraw, keys }),
    dispose() {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    }
  };
}
