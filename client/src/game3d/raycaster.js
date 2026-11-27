import * as THREE from 'three';
import { hitCandidates } from './scratch.js';

export function createRaycaster({
  camera,
  renderer,
  cardSystem,
  gazeController,
  getOpponentHitMeshes,
  onPlaySlot,
  onDraw,
  onDiscardTap,
  onOpponentTap,
  onClickSound
}) {
  const raycaster = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  const dom = renderer.domElement;

  let dragging = false;
  let moved = false;
  let activePointerId = null;
  let sx = 0;
  let sy = 0;
  let downX = 0;
  let downY = 0;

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
    } else if (hit?.type === 'draw' || hit?.type === 'discard' || hit?.type === 'opponent') {
      hoveredSlotKey = null;
      hoveringDraw = hit.type === 'draw';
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
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';

    if (!hit) {
      if (selectedTouchSlotKey) {
        selectedTouchSlotKey = null;
        onClickSound?.();
      }
      return;
    }

    if (hit.type === 'draw') {
      selectedTouchSlotKey = null;
      onDraw?.();
      return;
    }

    if (hit.type === 'discard') {
      selectedTouchSlotKey = null;
      onDiscardTap?.();
      return;
    }

    if (hit.type === 'opponent') {
      selectedTouchSlotKey = null;
      onOpponentTap?.({ id: hit.id, name: hit.name });
      return;
    }

    if (hit.type === 'slot') {
      if (isTouch) {
        if (selectedTouchSlotKey === hit.slotKey) {
          selectedTouchSlotKey = null;
          onPlaySlot?.(hit.slotKey);
        } else {
          selectedTouchSlotKey = hit.slotKey;
          onClickSound?.();
        }
      } else {
        onPlaySlot?.(hit.slotKey);
      }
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
  }

  function onPointerMove(e) {
    if (dragging && e.pointerId === activePointerId) {
      if (!moved && Math.hypot(e.clientX - downX, e.clientY - downY) >= 12) moved = true;
      if (moved) {
        gazeController.applyDragDelta(
          e.clientX - sx,
          e.clientY - sy,
          e.pointerType === 'touch' || e.pointerType === 'pen'
        );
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
    const totalTravel = Math.hypot(e.clientX - downX, e.clientY - downY);
    dragging = false;
    activePointerId = null;

    if (!moved && totalTravel < 12) {
      gazeController.camCtrl.velYaw = 0;
      gazeController.camCtrl.velPitch = 0;
      handleTap(e);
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

  dom.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);

  return {
    getState: () => ({ dragging, hoveredSlotKey, selectedTouchSlotKey, hoveringDraw }),
    clearSelection: () => {
      hoveredSlotKey = null;
      selectedTouchSlotKey = null;
    },
    dispose() {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    }
  };
}
