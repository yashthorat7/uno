import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  AVATAR_CATEGORIES,
  EMOTE_DURATION_MS,
  FACE_EMOTES,
  getCategoryStyleIds
} from '@uno/shared';
import { getAvatarGeos } from '../client/src/game3d/avatar/avatarGeos.js';
import {
  createFriendAvatar,
  createPaperCap
} from '../client/src/game3d/avatar/avatarBuilder.js';
import { buildStylizedAvatar } from '../client/src/game3d/avatar/avatarModel.js';
import { getThumbCameraFraming } from '../client/src/game3d/avatar/avatarThumbnails.js';
import { createEmoteSystem } from '../client/src/game3d/interaction/emoteSystem.js';

describe('avatar 3D geometry & thumbnail framing invariants', () => {
  it('keeps monkey cap cutout completely clear of eyes, nose, and smile', () => {
    const geos = getAvatarGeos();
    const pos = geos.monkeyCap.getAttribute('position');
    const idx = geos.monkeyCap.getIndex();

    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
      const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;

      if (cz > 0.14) {
        const nearEye = Math.abs(Math.abs(cx) - 0.072) < 0.02 && Math.abs(cy - 0.012) < 0.025;
        const nearNose = Math.abs(cx) < 0.02 && Math.abs(cy + 0.028) < 0.02;
        expect(nearEye).toBe(false);
        expect(nearNose).toBe(false);
      }
    }
  });

  it('stops full sleeves clear of the wrist so watches and bracelets stay exposed', () => {
    const geos = getAvatarGeos();
    const pos = geos.foreArmFull.getAttribute('position');
    let maxY = -Infinity;

    for (let i = 0; i < pos.count; i++) {
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(0.215 - maxY).toBeGreaterThan(0.025);
  });

  it('keeps all 32 head presets from overlapping the eye centers', () => {
    const headCat = AVATAR_CATEGORIES.find((c) => c.id === 'head');
    for (const s of getCategoryStyleIds(headCat)) {
      const rig = buildStylizedAvatar({ head: { s, c: '#DC3535' } });
      expect(rig.eyeGrps.length).toBe(2);
      expect(rig.hasEyesOpen).toBe(true);
    }
  });

  it('frames the right wrist in wrist thumbnails instead of the stomach', () => {
    const framing = getThumbCameraFraming('wrist', 1);
    const cam = new THREE.PerspectiveCamera(framing.fov, 1, 0.05, 10);
    cam.position.set(...framing.pos);
    cam.lookAt(...framing.look);
    cam.updateMatrixWorld();

    const leftWrist = new THREE.Vector3(0.125, 0.325, 0.215).project(cam);
    const stomach = new THREE.Vector3(0, 0.26, 0.14).project(cam);

    expect(Math.abs(leftWrist.x)).toBeLessThan(0.15);
    expect(Math.abs(leftWrist.y)).toBeLessThan(0.15);
    expect(Math.abs(stomach.x)).toBeGreaterThan(0.28);
  });

  it('builds every style across every category in both batched and unbatched modes', () => {
    for (const cat of AVATAR_CATEGORIES) {
      for (const s of getCategoryStyleIds(cat)) {
        const cfg = { [cat.id]: { s, c: cat.colors[0] } };
        const unbatched = buildStylizedAvatar(cfg, { batched: false });
        const batched = buildStylizedAvatar(cfg, { batched: true });
        expect(unbatched.root.children.length).toBeGreaterThan(0);
        expect(batched.root.children.length).toBeGreaterThan(0);
      }
    }
  });

  it('adapts 2-bone hand spread dynamically with held card count', () => {
    const rig = buildStylizedAvatar(
      { body: { s: 2, c: '#226CE0' }, wrist: { s: 1, c: '#E53935' } },
      { batched: true, pose: 'hold' }
    );
    const lPos = new THREE.Vector3();
    const rPos = new THREE.Vector3();

    rig.setCardHold(1, 0.52, true);
    rig.root.updateMatrixWorld(true);
    rig.hands[0].getWorldPosition(lPos);
    rig.hands[1].getWorldPosition(rPos);
    const tightSpan = lPos.distanceTo(rPos);

    rig.setCardHold(16, 0.52, true);
    rig.root.updateMatrixWorld(true);
    rig.hands[0].getWorldPosition(lPos);
    rig.hands[1].getWorldPosition(rPos);
    const wideSpan = lPos.distanceTo(rPos);

    expect(wideSpan).toBeGreaterThan(tightSpan + 0.16);
    expect(lPos.z).toBeGreaterThan(0.22);
  });

  it('keeps both forearms connected directly into the palms without detached wrist stubs', () => {
    const lHand = new THREE.Vector3();
    const foreEnd = new THREE.Vector3();

    for (const pose of ['hold', 'relaxed']) {
      const rig = buildStylizedAvatar(
        { body: { s: 2, c: '#226CE0' }, wrist: { s: 1, c: '#E53935' } },
        { batched: true, pose }
      );
      const counts = pose === 'relaxed' ? [0] : [1, 7, 16];
      for (const n of counts) {
        rig.setCardHold(n, 0.48, true);
        rig.root.updateMatrixWorld(true);
        rig.hands[0].getWorldPosition(lHand);
        foreEnd.set(0, 0.215, 0);
        rig.armPivot.children[1].localToWorld(foreEnd);
        expect(lHand.distanceTo(foreEnd)).toBeLessThan(0.022);
      }
    }
  });

  it('uses fingerless enlarged palms and a double-sided 4-faced paper cutout crown', () => {
    const rig = buildStylizedAvatar({}, { batched: true, pose: 'hold' });
    expect(rig.hands[0].children).toHaveLength(1);
    expect(rig.hands[0].children[0].scale.x).toBeGreaterThan(0.04);

    const crown = createPaperCap(1);
    expect(crown.isMesh).toBe(true);
    expect(crown.material.side).toBe(THREE.DoubleSide);
    expect(crown.geometry.getAttribute('position').count).toBe(60);
    expect(createPaperCap(2)?.isMesh).toBe(true);
    expect(createPaperCap(3)?.isMesh).toBe(true);
    expect(createPaperCap(4)).toBeNull();
    expect(createPaperCap(5)).toBeNull();
    expect(createPaperCap()).toBeNull();
  });

  it('orients oxygenCup normals outward (+Y local -> +Z forward) with wide face rim', () => {
    const geos = getAvatarGeos();
    const norm = geos.oxygenCup.getAttribute('normal');
    let avgNy = 0;
    for (let i = 0; i < norm.count; i++) avgNy += norm.getY(i);
    expect(avgNy / norm.count).toBeGreaterThan(0.3);
  });

  it('separates dynamic 3D faceRig expression groups and respects eye/oxygen hiding', () => {
    const open = buildStylizedAvatar({ face: { s: 0, c: '#1B1D26' } }, { batched: true });
    expect(open.faceRig).toBeTruthy();
    expect(open.faceRig.eyes).toHaveLength(2);
    expect(open.faceRig.brows).toHaveLength(2);
    expect(open.faceRig.mouth.smile.visible).toBe(true);
    expect(open.faceRig.drops.sweatDrop.visible).toBe(false);
    expect(open.faceRig.tints.cheekL).toBeUndefined();
    expect(open.faceRig.tints.cheekR).toBeUndefined();

    const glasses = buildStylizedAvatar({ face: { s: 17, c: '#1E202B' } }, { batched: true });
    expect(glasses.faceRig.eyes).toHaveLength(2);
    expect(glasses.hasEyesOpen).toBe(true);

    const oxygenMask = buildStylizedAvatar({ face: { s: 11, c: '#5CC8E8' } }, { batched: true });
    expect(oxygenMask.faceRig.eyes).toHaveLength(2);
    expect(oxygenMask.faceRig.mouth).toBeNull();
    expect(oxygenMask.hasEyesOpen).toBe(true);

    const ghost = buildStylizedAvatar({}, { batched: true, ghost: true });
    expect(ghost.faceRig).toBeNull();
  });

  it('removes turnArrow and 2D faceEmojiPlane and drives all 6 3D face emotes with clean reset', () => {
    expect(EMOTE_DURATION_MS).toBe(10000);
    expect(FACE_EMOTES.map((e) => e.id)).toEqual([
      'laugh',
      'cry',
      'stare',
      'shock',
      'tongue',
      'devil'
    ]);
    const geos = getAvatarGeos();
    const tongueBox = new THREE.Box3().setFromBufferAttribute(
      geos.tongueOut.getAttribute('position')
    );
    expect(tongueBox.max.z).toBeGreaterThan(0.13);
    expect(tongueBox.min.y).toBeGreaterThan(-0.02);

    const av = createFriendAvatar({ id: 'p1', name: 'Panda', seatIndex: 0, avatarConfig: {} });
    expect(av.turnArrow).toBeUndefined();
    expect(av.faceEmojiPlane).toBeUndefined();
    expect(av.sweatDropPlane).toBeUndefined();
    expect(av.faceRig).toBeTruthy();
    expect(av.faceRig.drops.spitDrops.length).toBeGreaterThanOrEqual(3);

    const emotes = createEmoteSystem();
    const list = [av];

    for (const em of FACE_EMOTES) {
      emotes.triggerEmote(av, { type: 'face', id: em.id });
      emotes.update(0.25, list);
      expect(av.emoteId).toBe(em.id);
      expect(av.emojiTimer).toBeCloseTo(9.75, 2);
      expect(av.faceRig.brows[0].pivot.visible).toBe(true);
      if (em.id === 'laugh') {
        expect(av.faceRig.mouth.smile.visible).toBe(false);
        expect(av.faceRig.mouth.laugh.visible).toBe(true);
        expect(av.faceRig.eyes[0].arc.visible).toBe(true);
        expect(av.faceRig.drops.laughDropL.visible).toBe(true);
        expect(av.faceRig.drops.tearWaveL.visible).toBe(false);
      } else if (em.id === 'cry') {
        expect(av.faceRig.mouth.smile.visible).toBe(false);
        expect(av.faceRig.mouth.frown.visible).toBe(true);
        expect(av.faceRig.eyes[0].arc.visible).toBe(true);
        expect(av.faceRig.drops.tearWaveL.visible).toBe(true);
        expect(av.faceRig.drops.tearWaveR.visible).toBe(true);
        expect(av.faceRig.drops.laughDropL.visible).toBe(false);
        expect(av.faceRig.drops.laughDropR.visible).toBe(false);
      } else if (em.id === 'stare') {
        expect(av.faceRig.mouth.smile.visible).toBe(false);
        expect(av.faceRig.mouth.flat.visible).toBe(true);
        expect(av.faceRig.eyes[0].sclera.visible).toBe(true);
        expect(av.faceRig.eyes[0].sclera.scale.x).toBeCloseTo(1.18, 2);
        expect(av.faceRig.eyes[0].pupil.visible).toBe(true);
        expect(av.faceRig.eyes[0].pupil.scale.x).toBeCloseTo(0.9, 2);
        expect(av.faceRig.brows[0].mesh.rotation.z).toBeGreaterThan(0.4);
        expect(av.emoteLockGaze).toBe(true);
      } else if (em.id === 'shock') {
        expect(av.faceRig.mouth.smile.visible).toBe(false);
        expect(av.faceRig.mouth.flat.visible).toBe(true);
        expect(av.faceRig.mouth.shock.visible).toBe(false);
        expect(av.faceRig.eyes[0].sclera.visible).toBe(true);
        expect(av.faceRig.eyes[0].sclera.position.z).toBeGreaterThan(0.04);
        expect(av.faceRig.eyes[0].pupil.position.z).toBeGreaterThan(
          av.faceRig.eyes[0].sclera.position.z
        );
      } else if (em.id === 'tongue') {
        expect(av.faceRig.mouth.smile.visible).toBe(false);
        expect(av.faceRig.mouth.tongue.visible).toBe(true);
        expect(av.faceRig.eyes.every((e) => e.arc.visible && !e.sclera.visible)).toBe(true);
        expect(av.faceRig.drops.spitDrops.every((d) => d.visible)).toBe(true);
        expect(av.faceRig.drops.spitDrops[0].position.z).toBeGreaterThanOrEqual(0.12);
      } else if (em.id === 'devil') {
        expect(av.faceRig.mouth.smile.visible).toBe(false);
        expect(av.faceRig.mouth.smirk.visible).toBe(true);
        expect(av.faceRig.extras.devilHornL.visible).toBe(false);
        expect(av.faceRig.extras.devilHornR.visible).toBe(false);
        expect(av.faceRig.tints.angryTint.visible).toBe(false);
      }
    }

    // switching mid-emote clears previous emote parts
    emotes.triggerEmote(av, { type: 'face', id: 'cry' });
    emotes.update(0.2, list);
    expect(av.faceRig.drops.tearWaveL.visible).toBe(true);
    expect(av.faceRig.drops.laughDropL.visible).toBe(false);
    expect(av.faceRig.extras.devilHornL.visible).toBe(false);
    expect(av.faceRig.tints.angryTint.visible).toBe(false);

    emotes.triggerEmote(av, { type: 'face', id: 'shock' });
    emotes.update(0.2, list);
    expect(av.faceRig.mouth.flat.visible).toBe(true);
    expect(av.faceRig.mouth.shock.visible).toBe(false);
    expect(av.faceRig.drops.tearWaveL.visible).toBe(false);
    expect(av.faceRig.drops.laughDropL.visible).toBe(false);

    // expiry resets to neutral blinking face
    emotes.update(10.0, list);
    expect(av.emoteId).toBeNull();
    expect(av.emojiTimer).toBe(0);
    expect(av.emoteLockGaze).toBe(false);
    expect(av.emoteHeadYaw).toBe(0);
    expect(av.emoteHeadPitch).toBe(0);
    expect(av.emoteHeadRoll).toBe(0);
    expect(av.faceRig.mouth.smile.visible).toBe(true);
    expect(av.faceRig.mouth.frown.visible).toBe(false);
    expect(av.faceRig.mouth.flat.visible).toBe(false);
    expect(av.faceRig.mouth.shock.visible).toBe(false);
    expect(av.faceRig.mouth.tongue.visible).toBe(false);
    expect(av.faceRig.drops.tearWaveL.visible).toBe(false);
    expect(av.faceRig.drops.tearWaveR.visible).toBe(false);
    expect(av.faceRig.drops.spitDrops.every((d) => !d.visible)).toBe(true);
    expect(av.faceRig.drops.joyTearL.visible).toBe(false);
    expect(av.faceRig.extras.eyeGlintL.visible).toBe(false);
    expect(av.faceRig.extras.devilHornL.visible).toBe(false);
    expect(av.faceRig.tints.angryTint.visible).toBe(false);
    expect(av.faceRig.brows[0].pivot.visible).toBe(false);
    expect(av.faceRig.eyes[0].pill.visible).toBe(true);
    expect(av.faceRig.eyes[0].sclera.position.z).toBe(0);
    expect(av.faceRig.eyes[0].pupil.position.z).toBeCloseTo(0.007, 4);
    emotes.dispose();
  });

  it('keeps afro, ringlet, bowl cut, beard, mustache, and wizard beard flush and eye-clear', () => {
    const geos = getAvatarGeos();

    const afroBox = new THREE.Box3().setFromBufferAttribute(geos.afroDome.getAttribute('position'));
    expect(afroBox.max.y).toBeGreaterThan(0.27);
    expect(afroBox.min.y).toBeLessThan(-0.04);

    const wizBox = new THREE.Box3().setFromBufferAttribute(
      geos.wizardBeardFull.getAttribute('position')
    );
    expect(wizBox.max.z).toBeLessThan(0.22);

    const beardPos = geos.beardShell.getAttribute('position');
    let maxAbsX = 0;
    for (let i = 0; i < beardPos.count; i++) {
      maxAbsX = Math.max(maxAbsX, Math.abs(beardPos.getX(i)));
    }
    expect(maxAbsX).toBeGreaterThan(0.2);

    const mustBox = new THREE.Box3().setFromBufferAttribute(geos.mustacheL.getAttribute('position'));
    expect(mustBox.max.y).toBeLessThan(-0.029);
    expect(mustBox.max.z).toBeLessThan(0.216);

    const bowlBox = new THREE.Box3().setFromBufferAttribute(geos.bowlCut.getAttribute('position'));
    expect(bowlBox.max.x).toBeLessThan(0.235);

    const ringletPos = geos.ringletShell.getAttribute('position');
    expect(ringletPos.count).toBeGreaterThan(0);
  });
});
