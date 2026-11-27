import * as THREE from 'three';
import { sanitizeAvatarConfig } from '@uno/shared';
import { createColorBatcher } from './batchUtils.js';
import { HIT_PLANE_MAT, SHARED_GEOS, disposeSceneObject } from './scratch.js';

const PANTS_COLORS = { dark: 0x2a2e3b, denim: 0x3b6cb7, warm: 0x6d4c41, olive: 0x556b4e };
const TOP_COLORS = { hoodie: 0xf4c552, sweater: 0xdf7b5b, vest: 0x374151 };
const SKIN_TONES = [0xf2c8aa, 0xe2b18a, 0xcf946f, 0xf5d4ba];

function addBox(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(SHARED_GEOS.UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

export function createTurnArrow() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffd54f,
    emissive: 0xff9800,
    emissiveIntensity: 0.72
  });
  const tip = new THREE.Mesh(SHARED_GEOS.UNIT_CONE4, mat);
  tip.scale.set(0.095, 0.16, 0.095);
  tip.rotation.x = Math.PI;
  tip.position.y = 0.08;
  const shaft = new THREE.Mesh(SHARED_GEOS.UNIT_CYL, mat);
  shaft.scale.set(0.036, 0.11, 0.036);
  shaft.position.y = 0.21;
  g.add(tip, shaft);
  g.position.set(0, 1.38, 0.02);
  g.visible = false;
  return g;
}

export function createPaperCap(rank) {
  const palettes = {
    1: { color: 0xf6c844, emissive: 0x7a5006 },
    2: { color: 0xdce4ee, emissive: 0x3b4858 },
    3: { color: 0xd0833c, emissive: 0x522808 }
  };
  const pal = palettes[rank] || palettes[1];
  const capM = new THREE.MeshLambertMaterial({
    color: pal.color,
    emissive: pal.emissive,
    emissiveIntensity: 0.45
  });
  const grp = new THREE.Group();
  const cone = new THREE.Mesh(SHARED_GEOS.UNIT_CONE4, capM);
  cone.scale.set(0.15, 0.23, 0.15);
  cone.rotation.y = Math.PI / 4;
  cone.position.y = 0.125;
  addBox(grp, 0.23, 0.042, 0.23, capM, 0, 0.021, 0);
  grp.add(cone);
  return grp;
}

function addHeadgearToBatch(batch, style, hairHex, accentHex) {
  if (style === 'cap') {
    const domeGeo = new THREE.SphereGeometry(0.218, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
    batch.add(domeGeo, accentHex, 0, 0.035, 0);
    domeGeo.dispose();

    const brimGeo = new THREE.CylinderGeometry(0.18, 0.19, 0.022, 10, 1, false, -0.7, 1.4);
    batch.add(brimGeo, accentHex, 0, 0.06, 0.11, 1, 1, 1, 0.14, 0, 0);
    brimGeo.dispose();
    return 0.265;
  }

  if (style === 'beanie') {
    const crownGeo = new THREE.SphereGeometry(0.22, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58);
    batch.add(crownGeo, accentHex, 0, 0.032, -0.01);
    crownGeo.dispose();

    const foldGeo = new THREE.TorusGeometry(0.205, 0.038, 6, 14);
    batch.add(foldGeo, hairHex, 0, 0.055, -0.005, 1, 1, 1, Math.PI / 2 - 0.08, 0, 0);
    foldGeo.dispose();

    batch.add(SHARED_GEOS.UNIT_SPHERE, accentHex, 0, 0.258, -0.01, 0.052, 0.052, 0.052);
    return 0.3;
  }

  if (style === 'spiky') {
    const baseGeo = new THREE.SphereGeometry(0.214, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
    batch.add(baseGeo, hairHex, 0, 0.025, -0.02);
    baseGeo.dispose();
    [
      [0, 0.25, 0.02, 0.072, 0.17, 0.08, 0, 0],
      [-0.1, 0.22, 0.06, 0.065, 0.15, 0.25, 0, 0.35],
      [0.1, 0.22, 0.06, 0.065, 0.15, 0.25, 0, -0.35],
      [-0.08, 0.21, -0.08, 0.068, 0.15, -0.25, 0, 0.3],
      [0.08, 0.21, -0.08, 0.068, 0.15, -0.25, 0, -0.3]
    ].forEach(([sx, sy, sz, sr, sh, rx, ry, rz]) => {
      batch.add(SHARED_GEOS.UNIT_CONE4, hairHex, sx, sy, sz, sr, sh, sr, rx, ry, rz);
    });
    return 0.275;
  }

  if (style === 'bob') {
    const crownGeo = new THREE.SphereGeometry(0.215, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);
    batch.add(crownGeo, hairHex, 0, 0.025, -0.02);
    crownGeo.dispose();
    [
      [-0.19, -0.03, 0.01, 0.088, 1.55],
      [0.19, -0.03, 0.01, 0.088, 1.55],
      [-0.13, -0.06, -0.14, 0.095, 1.4],
      [0.13, -0.06, -0.14, 0.095, 1.4],
      [0, -0.06, -0.17, 0.105, 1.4]
    ].forEach(([hx, hy, hz, r, sy]) => {
      batch.add(SHARED_GEOS.UNIT_DODECA1, hairHex, hx, hy, hz, r * 0.85, r * sy, r * 0.9);
    });
    batch.add(
      SHARED_GEOS.UNIT_DODECA0,
      hairHex,
      -0.03,
      0.146,
      0.145,
      0.14,
      0.056,
      0.053,
      0,
      0,
      0.22
    );
    batch.add(
      SHARED_GEOS.UNIT_BOX,
      accentHex,
      0.142,
      0.12,
      0.16,
      0.06,
      0.018,
      0.02,
      0,
      0.55,
      -0.35
    );
    return 0.235;
  }

  if (style === 'puffs') {
    const baseGeo = new THREE.SphereGeometry(0.214, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.6);
    batch.add(baseGeo, hairHex, 0, 0.025, -0.02);
    baseGeo.dispose();

    const tieGeo = new THREE.TorusGeometry(0.062, 0.015, 5, 8);
    [-0.21, 0.21].forEach((px) => {
      batch.add(SHARED_GEOS.UNIT_DODECA1, hairHex, px, 0.175, -0.03, 0.126, 0.126, 0.126);
      batch.add(
        tieGeo,
        accentHex,
        px * 0.78,
        0.146,
        -0.02,
        1,
        1,
        1,
        px > 0 ? 0.6 : -0.6,
        Math.PI / 2,
        0
      );
    });
    tieGeo.dispose();

    const hbandGeo = new THREE.TorusGeometry(0.214, 0.022, 5, 14, Math.PI);
    batch.add(hbandGeo, accentHex, 0, 0.035, 0.045, 1, 1, 1, -0.35, 0, 0);
    hbandGeo.dispose();
    return 0.245;
  }

  const crownGeo = new THREE.SphereGeometry(0.214, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.58);
  batch.add(crownGeo, hairHex, 0, 0.028, -0.02);
  crownGeo.dispose();
  [
    [-0.08, 0.2, 0.06, 0.094],
    [0.07, 0.21, 0.04, 0.097],
    [0, 0.22, -0.05, 0.104],
    [-0.15, 0.13, 0.02, 0.084],
    [0.15, 0.13, 0.02, 0.084],
    [-0.09, 0.146, 0.15, 0.072],
    [0.03, 0.156, 0.16, 0.076]
  ].forEach(([hx, hy, hz, r], idx) => {
    batch.add(
      SHARED_GEOS.UNIT_DODECA0,
      hairHex,
      hx,
      hy,
      hz,
      r * 1.1,
      r * 0.85,
      r * 1.05,
      idx * 0.4,
      idx * 0.7,
      idx * 0.3
    );
  });
  return 0.255;
}

export function createFriendAvatar(seat, { withGameAttachments = true } = {}) {
  const cfg = sanitizeAvatarConfig(seat.avatarConfig);
  const root = new THREE.Group();
  root.position.set(seat.x || 0, 0, seat.z || 0);
  root.rotation.y = seat.rotY || 0;
  if (seat.scale) root.scale.setScalar(seat.scale);

  const accentHex = new THREE.Color(cfg.accentColor).getHex();
  const topHex = cfg.top === 'tee' ? accentHex : TOP_COLORS[cfg.top] || accentHex;
  const pantsHex = PANTS_COLORS[cfg.pants] || PANTS_COLORS.dark;
  const skinHex = SKIN_TONES[(seat.seatIndex || 0) % SKIN_TONES.length];
  const sockHex = 0xeee5da;
  const hairHex = 0x2b1d17;
  const darkHex = 0x151319;
  const blushHex = 0xed7f78;

  const lambertMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true });

  let turnArrow = null;
  if (withGameAttachments) {
    turnArrow = createTurnArrow();
    root.add(turnArrow);
  }

  const legsBatch = createColorBatcher();
  [-1, 1].forEach((side) => {
    legsBatch.add(
      SHARED_GEOS.UNIT_SPHERE,
      pantsHex,
      side * 0.2,
      0.084,
      0.125,
      0.118,
      0.088,
      0.235,
      0,
      side * 0.58,
      0
    );
    legsBatch.add(
      SHARED_GEOS.UNIT_SPHERE,
      pantsHex,
      side * 0.11,
      0.072 + (side === 1 ? 0.028 : 0),
      0.275,
      0.086,
      0.066,
      0.182,
      0,
      -side * 1.15,
      0
    );
    legsBatch.add(
      SHARED_GEOS.UNIT_SPHERE,
      sockHex,
      -side * 0.07,
      0.058 + (side === 1 ? 0.026 : 0),
      0.325,
      0.086,
      0.047,
      0.062
    );
  });
  const legsMesh = legsBatch.buildMesh(lambertMat);
  if (legsMesh) root.add(legsMesh);

  const upper = new THREE.Group();
  upper.position.set(0, 0.13, 0);

  const torsoBatch = createColorBatcher();
  torsoBatch.add(SHARED_GEOS.UNIT_SPHERE, topHex, 0, 0.26, 0, 0.297, 0.325, 0.269);
  torsoBatch.add(SHARED_GEOS.UNIT_BOX, topHex, 0, 0.155, 0.245, 0.24, 0.12, 0.054);
  if (cfg.top === 'vest') {
    torsoBatch.add(SHARED_GEOS.UNIT_BOX, accentHex, 0, 0.29, 0.232, 0.095, 0.28, 0.045);
  }
  const collarGeo = new THREE.TorusGeometry(0.14, cfg.top === 'hoodie' ? 0.065 : 0.046, 5, 10);
  torsoBatch.add(
    collarGeo,
    cfg.top === 'sweater' || cfg.top === 'vest' ? accentHex : topHex,
    0,
    0.53,
    -0.01,
    1,
    1,
    1,
    Math.PI / 2 + 0.12,
    0,
    0
  );
  collarGeo.dispose();
  const torsoMesh = torsoBatch.buildMesh(lambertMat);
  if (torsoMesh) {
    torsoMesh.castShadow = true;
    upper.add(torsoMesh);
  }

  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.7, 0.02);

  const headBatch = createColorBatcher();
  headBatch.add(SHARED_GEOS.UNIT_HEAD, skinHex, 0, 0, 0, 0.21, 0.192, 0.2);

  const eyesBatch = createColorBatcher();
  [-0.068, 0.068].forEach((ex) => {
    eyesBatch.add(SHARED_GEOS.UNIT_SPHERE, darkHex, ex, 0, 0, 0.024, 0.024, 0.024);
    eyesBatch.add(
      SHARED_GEOS.UNIT_SPHERE,
      0xffffff,
      ex + 0.008,
      0.009,
      0.019,
      0.0085,
      0.0085,
      0.0085
    );
    headBatch.add(SHARED_GEOS.UNIT_SPHERE, blushHex, ex * 1.65, -0.034, 0.168, 0.039, 0.02, 0.013);
  });
  const eyesMesh = eyesBatch.buildMesh(eyeMat);
  eyesMesh.position.set(0, 0.015, 0.182);
  headGrp.add(eyesMesh);
  const eyeGrps = [eyesMesh];

  const smileGeo = new THREE.TorusGeometry(0.03, 0.0072, 4, 8, Math.PI);
  headBatch.add(smileGeo, darkHex, 0, -0.038, 0.188, 1, 1, 1, 0, 0, Math.PI);
  smileGeo.dispose();

  if (cfg.accessory === 'glasses' || cfg.accessory === 'shades') {
    const rimGeo = new THREE.TorusGeometry(0.044, 0.0065, 5, 10);
    const lensGeo = cfg.accessory === 'shades' ? new THREE.CircleGeometry(0.041, 10) : null;
    [-0.07, 0.07].forEach((gx) => {
      headBatch.add(rimGeo, darkHex, gx, 0.015, 0.201);
      if (lensGeo) headBatch.add(lensGeo, darkHex, gx, 0.015, 0.203);
    });
    rimGeo.dispose();
    lensGeo?.dispose();
    headBatch.add(SHARED_GEOS.UNIT_BOX, darkHex, 0, 0.018, 0.204, 0.042, 0.007, 0.007);
  }

  const capY = addHeadgearToBatch(headBatch, cfg.headgear, hairHex, accentHex);
  const headMesh = headBatch.buildMesh(lambertMat);
  if (headMesh) {
    headMesh.castShadow = true;
    headGrp.add(headMesh);
  }

  const faceEmojiPlane = new THREE.Mesh(
    SHARED_GEOS.UNIT_PLANE,
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false })
  );
  faceEmojiPlane.scale.set(0.32, 0.32, 1);
  faceEmojiPlane.position.set(0, 0.01, 0.235);
  faceEmojiPlane.visible = false;
  faceEmojiPlane.renderOrder = 65;
  headGrp.add(faceEmojiPlane);

  const capMount = new THREE.Group();
  capMount.position.set(0, capY, -0.01);
  capMount.rotation.set(-0.08, 0.18, -0.14);
  capMount.scale.setScalar(0.001);
  capMount.visible = false;
  headGrp.add(capMount);

  let wildOrb = null;
  let unoBadge = null;
  if (withGameAttachments) {
    wildOrb = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthTest: false })
    );
    wildOrb.scale.set(0.3, 0.3, 1);
    wildOrb.position.set(0.27, 0.22, 0.16);
    wildOrb.visible = false;
    wildOrb.renderOrder = 60;
    headGrp.add(wildOrb);

    unoBadge = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthTest: false })
    );
    unoBadge.scale.set(0.34, 0.34, 1);
    unoBadge.position.set(-0.27, 0.24, 0.18);
    unoBadge.visible = false;
    unoBadge.renderOrder = 62;
    headGrp.add(unoBadge);
  }

  upper.add(headGrp);

  const armsGrp = new THREE.Group();
  const armsBatch = createColorBatcher();
  const armTopHex = cfg.top === 'vest' ? accentHex : topHex;
  [-1, 1].forEach((side) => {
    armsBatch.add(
      SHARED_GEOS.UNIT_SPHERE,
      armTopHex,
      side * 0.23,
      0.275,
      0.155,
      0.077,
      0.077,
      0.175,
      0.2,
      -side * 0.44,
      0
    );
    if (cfg.accessory === 'wristband' || (cfg.accessory === 'watch' && side === -1)) {
      const bandHex = cfg.accessory === 'watch' ? darkHex : accentHex;
      armsBatch.add(
        SHARED_GEOS.UNIT_CYL,
        bandHex,
        side * 0.165,
        0.26,
        0.275,
        0.056,
        0.045,
        0.056,
        Math.PI / 2,
        0,
        0
      );
      if (cfg.accessory === 'watch') {
        armsBatch.add(
          SHARED_GEOS.UNIT_BOX,
          accentHex,
          side * 0.165,
          0.295,
          0.275,
          0.036,
          0.012,
          0.036
        );
      }
    }
    armsBatch.add(SHARED_GEOS.UNIT_SPHERE, skinHex, side * 0.14, 0.255, 0.325, 0.054, 0.054, 0.054);
  });
  const armsMesh = armsBatch.buildMesh(lambertMat);
  if (armsMesh) armsGrp.add(armsMesh);
  upper.add(armsGrp);

  const cardFanGrp = new THREE.Group();
  cardFanGrp.position.set(0, 0.31, 0.365);
  upper.add(cardFanGrp);

  root.add(upper);

  let hitMesh = null;
  if (withGameAttachments && seat.id) {
    hitMesh = new THREE.Mesh(SHARED_GEOS.UNIT_CYL, HIT_PLANE_MAT);
    hitMesh.scale.set(0.32, 0.98, 0.32);
    hitMesh.position.set(0, 0.52, 0);
    hitMesh.userData = { isOpponent: true, opponentId: seat.id, opponentName: seat.name };
    root.add(hitMesh);
  }

  return {
    id: seat.id,
    name: seat.name,
    seatIndex: seat.seatIndex || 0,
    ringAngle: seat.ringAngle || 0,
    root,
    upper,
    headGrp,
    armsGrp,
    eyeGrps,
    turnArrow,
    cardFanGrp,
    capMount,
    wildOrb,
    unoBadge,
    faceEmojiPlane,
    hitMesh,
    capPop: 0,
    hasCap: false,
    wildTargetAlpha: 0,
    wildAlpha: 0,
    unoTimerSec: 0,
    unoAlpha: 0,
    phase: (seat.seatIndex || 0) * 2.1,
    lean: 0,
    nextBlink: 1.5 + Math.random() * 3.0,
    blinkProg: 0,
    remoteLookYaw: 0,
    remoteLookPitch: 0,
    hasRemoteLook: false,
    emojiTimer: 0,
    danceId: null,
    danceTimer: 0
  };
}

export function createAvatarPreview(container, initialConfig) {
  const scene = new THREE.Scene();
  const w = container.clientWidth || 320;
  const h = container.clientHeight || 280;

  const camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 10);
  camera.position.set(0, 0.62, 1.85);
  camera.lookAt(0, 0.48, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x8d6e63, 1.65));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(1.6, 2.5, 2.2);
  scene.add(key);

  const stage = new THREE.Group();
  scene.add(stage);

  let avatar = null;
  let rotY = 0.25;
  let velY = 0;
  let dragging = false;
  let lastX = 0;
  let rafId = 0;
  let lastT = performance.now();
  let disposed = false;

  const sharedSet = new Set(Object.values(SHARED_GEOS));

  function updateConfig(avatarConfig) {
    if (avatar) {
      stage.remove(avatar.root);
      disposeSceneObject(avatar.root, sharedSet);
    }
    avatar = createFriendAvatar(
      { id: 'preview', name: 'You', seatIndex: 0, x: 0, z: 0, rotY: 0, avatarConfig },
      { withGameAttachments: false }
    );
    stage.add(avatar.root);
  }

  updateConfig(initialConfig);

  const dom = renderer.domElement;
  const onDown = (e) => {
    dragging = true;
    lastX = e.clientX;
    velY = 0;
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    rotY += dx * 0.012;
    velY = dx * 0.08;
  };
  const onUp = () => {
    dragging = false;
  };

  dom.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  const ro = new ResizeObserver(() => {
    const nw = container.clientWidth || 320;
    const nh = container.clientHeight || 280;
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  });
  ro.observe(container);

  function tick(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;

    if (!dragging) {
      rotY += velY * dt;
      velY *= Math.exp(-6 * dt);
    }
    stage.rotation.y = rotY;
    if (avatar) {
      avatar.upper.scale.y = 1 + Math.sin(now * 0.0022) * 0.018;
    }
    renderer.render(scene, camera);
  }

  renderer.render(scene, camera);
  rafId = requestAnimationFrame(tick);

  return {
    updateConfig,
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      disposeSceneObject(scene, sharedSet);
      renderer.dispose();
      dom.remove();
    }
  };
}
