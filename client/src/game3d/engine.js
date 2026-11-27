import * as THREE from 'three';
import { EVENTS, LIMITS } from '@uno/shared';
import { emitVolatile } from '@/net/socket.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { createFriendAvatar, createPaperCap } from './avatarBuilder.js';
import { createCardAtlas } from './cardAtlas.js';
import { createCardSystem } from './cardSystem.js';
import { createEmoteSystem } from './emoteSystem.js';
import { CAM_POS, DEFAULT_PITCH, createGazeController } from './gazeController.js';
import { buildPropsAndShadows } from './propsAndShadows.js';
import { createRaycaster } from './raycaster.js';
import { buildCozyLivingRoom } from './roomScene.js';
import { SHARED_GEOS, disposeSceneObject } from './scratch.js';
import { computeSeatingLayout } from './seatingLayout.js';
import { playSound, unlockAudio } from './sfx.js';
import { createTableIndicators } from './tableIndicators.js';

const DPR_CAP = { eco: 1.0, med: 1.25, high: 1.5 };

export function createGameEngine({ container, onTapOpponent, onTapDiscard }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b130f);
  scene.fog = new THREE.FogExp2(0x1b130f, 0.036);

  const w = container.clientWidth || window.innerWidth || 800;
  const h = container.clientHeight || window.innerHeight || 600;
  const camera = new THREE.PerspectiveCamera(52, w / h, 0.05, 22);
  camera.position.copy(CAM_POS);
  camera.rotation.order = 'YXZ';

  const renderer = new THREE.WebGLRenderer({
    antialias: (window.devicePixelRatio || 1) < 2,
    powerPreference: 'high-performance'
  });
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffe7cc, 0x3b2419, 1.55));

  const overheadLight = new THREE.PointLight(0xffdfb8, 12.5, 11, 1.35);
  overheadLight.position.set(0, 2.52, 0.14);
  overheadLight.shadow.mapSize.set(512, 512);
  overheadLight.shadow.camera.near = 0.4;
  overheadLight.shadow.camera.far = 7.5;
  overheadLight.shadow.bias = -0.002;
  scene.add(overheadLight);

  const moonDir = new THREE.DirectionalLight(0x8bb4f7, 0.85);
  moonDir.position.set(-3.2, 1.9, -0.55);
  scene.add(moonDir);

  const wildGlowLight = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
  wildGlowLight.position.set(0, -10, 0);
  scene.add(wildGlowLight);

  const roomState = useRoomStore.getState();
  const myId = roomState.myId;
  const seatLayouts = computeSeatingLayout(roomState.seats, myId);

  const updateRoomLights = buildCozyLivingRoom(scene);
  buildPropsAndShadows(scene, seatLayouts);

  let avatars = seatLayouts
    .filter((s) => s.seatIndex > 0)
    .map((seat) => {
      const av = createFriendAvatar(seat, { withGameAttachments: true });
      scene.add(av.root);
      return av;
    });

  const cardAtlas = createCardAtlas();
  const cardSystem = createCardSystem(scene, cardAtlas, CAM_POS);
  const indicators = createTableIndicators(scene, wildGlowLight);
  const gazeController = createGazeController(camera);
  const emoteSystem = createEmoteSystem();

  const initialGame = useGameStore.getState();
  if (initialGame.discardTop?.id) cardSystem.pushDiscardCard(initialGame.discardTop);
  cardSystem.syncPlayerHand(initialGame.hand, initialGame.mergeTwins, true);
  cardSystem.updateOpponentFans(avatars, initialGame.opponents);

  const raycaster = createRaycaster({
    camera,
    renderer,
    cardSystem,
    gazeController,
    getOpponentHitMeshes: () => avatars.map((a) => a.hitMesh).filter(Boolean),
    onPlaySlot(slotKey) {
      unlockAudio();
      const slot = cardSystem.getSlots().find((s) => s.slotKey === slotKey);
      if (!slot) return;
      useGameStore.getState().playCard(slot.cards[0].id);
    },
    onDraw() {
      unlockAudio();
      useGameStore.getState().drawCard();
    },
    onDiscardTap() {
      unlockAudio();
      playSound('click');
      onTapDiscard?.();
    },
    onOpponentTap(opp) {
      unlockAudio();
      playSound('click');
      onTapOpponent?.(opp);
    },
    onClickSound: () => playSound('click')
  });

  function applyResponsiveFraming() {
    const cw = container.clientWidth || window.innerWidth || 800;
    const ch = container.clientHeight || window.innerHeight || 600;
    const aspect = cw / ch;
    if (aspect < 0.92) {
      camera.fov = 66;
      cardSystem.setFraming(
        new THREE.Vector3(0, -0.455, -0.73),
        new THREE.Vector3(0, -0.68, -0.64),
        0.43
      );
    } else if (cw < 900) {
      camera.fov = 58;
      cardSystem.setFraming(
        new THREE.Vector3(0, -0.415, -0.66),
        new THREE.Vector3(0, -0.63, -0.58),
        0.48
      );
    } else {
      camera.fov = 52;
      cardSystem.setFraming(
        new THREE.Vector3(0, -0.395, -0.62),
        new THREE.Vector3(0, -0.62, -0.55),
        0.5
      );
    }
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(cw, ch);
  }

  let dprCap = 1.0;
  let adaptiveDpr = 1.0;
  let perfWindowSec = 0;
  let perfWindowFrames = 0;

  function applyQuality() {
    const { graphics, gyro } = useProfileStore.getState().settings;
    dprCap = Math.min(window.devicePixelRatio || 1, DPR_CAP[graphics] || 1.0);
    adaptiveDpr = dprCap;
    perfWindowSec = 0;
    perfWindowFrames = 0;
    renderer.setPixelRatio(adaptiveDpr);
    const high = graphics === 'high';
    renderer.shadowMap.enabled = high;
    overheadLight.castShadow = high;
    if (high) renderer.shadowMap.needsUpdate = true;
    gazeController.setGyroEnabled(gyro);
  }

  applyQuality();
  applyResponsiveFraming();
  renderer.compile(scene, camera);

  const unsubProfile = useProfileStore.subscribe((state, prev) => {
    if (
      state.settings.graphics !== prev.settings.graphics ||
      state.settings.gyro !== prev.settings.gyro
    ) {
      applyQuality();
    }
  });

  const unsubRoom = useRoomStore.subscribe((state, prev) => {
    if (state.seats !== prev.seats) {
      const activeIds = new Set(state.seats.map((s) => s.id));
      avatars = avatars.filter((av) => {
        if (!activeIds.has(av.id)) {
          scene.remove(av.root);
          return false;
        }
        return true;
      });
      cardSystem.updateOpponentFans(avatars, useGameStore.getState().opponents);
    }
  });

  const unsubGame = useGameStore.subscribe((state, prev) => {
    if (state.hand !== prev.hand || state.mergeTwins !== prev.mergeTwins) {
      cardSystem.syncPlayerHand(state.hand, state.mergeTwins, false);
    }
    if (state.opponents !== prev.opponents) {
      cardSystem.updateOpponentFans(avatars, state.opponents);
    }
  });

  const unsubs = [
    eventBus.on('game:snapshot', (snap) => {
      if (!snap) return;
      cardSystem.clearDiscardPile();
      if (snap.discardTop?.value) cardSystem.pushDiscardCard(snap.discardTop);
      cardSystem.syncPlayerHand(snap.hand || [], useGameStore.getState().mergeTwins, true);
      cardSystem.updateOpponentFans(avatars, snap.opponents || []);
      indicators.clearWildOrbs(avatars);
      for (const av of avatars) {
        av.hasCap = false;
        av.capPop = 0;
        av.capMount.visible = false;
        while (av.capMount.children.length) av.capMount.remove(av.capMount.children[0]);
      }
    }),
    eventBus.on('game:play', (payload) => {
      if (!payload) return;
      if (payload.illegal) {
        if (payload.seatId === myId && payload.cardObj) {
          cardSystem.animatePlayerPlay(payload.cardObj, true, () => {
            indicators.triggerRedFlash();
            playSound('bad');
          });
        } else {
          indicators.triggerRedFlash();
          playSound('bad');
        }
        return;
      }

      if (payload.seatId && payload.seatId !== myId) {
        const av = avatars.find((a) => a.id === payload.seatId);
        if (av) av.lean = 1;
        playSound(payload.cards?.length > 1 ? 'twin' : 'flick');
        if (payload.cardObj) cardSystem.animateOpponentPlay(av, payload.cardObj);
      } else if (payload.cardObjs?.length) {
        playSound(payload.cardObjs.length > 1 ? 'twin' : 'flick');
        payload.cardObjs.forEach((c) => cardSystem.animatePlayerPlay(c, false));
      }
    }),
    eventBus.on('game:draw', (payload) => {
      if (!payload) return;
      playSound('draw');
      if (payload.seatId && payload.seatId !== myId) {
        const av = avatars.find((a) => a.id === payload.seatId);
        cardSystem.animateDrawToOpponent(av, payload.count || 1);
      } else if (payload.cards?.length) {
        payload.cards.forEach((c, idx) => cardSystem.animateDrawToPlayer(c, idx));
      }
    }),
    eventBus.on('game:uno', (payload) => {
      playSound('uno');
      if (payload?.playerId && payload.playerId !== myId) {
        indicators.showUnoBadge(avatars, payload.playerId);
      }
    }),
    eventBus.on('game:penalty', () => {
      indicators.triggerRedFlash();
      playSound('bad');
    }),
    eventBus.on('game:wild', (payload) => {
      playSound('wild');
      if (payload?.playerId) {
        indicators.showWildOrb(avatars, payload.playerId, payload.color);
      }
    }),
    eventBus.on('game:win', (payload) => {
      if (!payload?.playerId) return;
      const av = avatars.find((a) => a.id === payload.playerId);
      if (av && !av.hasCap) {
        playSound('cap');
        while (av.capMount.children.length) av.capMount.remove(av.capMount.children[0]);
        av.capMount.add(createPaperCap(payload.rank || 1));
        av.capMount.visible = true;
        av.capPop = 0.001;
        av.hasCap = true;
      } else if (payload.playerId === myId) {
        playSound('win');
      }
    }),
    eventBus.on('game:recenter', () => gazeController.recenter()),
    eventBus.on('avatar:emote', (payload) => {
      if (!payload) return;
      const targetId = payload.playerId || avatars[0]?.id;
      const av = avatars.find((a) => a.id === targetId);
      emoteSystem.triggerEmote(av, payload);
    }),
    eventBus.on('avatar:look', (payload) => {
      if (!payload?.playerId) return;
      const av = avatars.find((a) => a.id === payload.playerId);
      if (!av) return;
      const yaw = Number(payload.yaw);
      const pitch = Number(payload.pitch);
      if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
      av.remoteLookYaw = THREE.MathUtils.clamp(yaw, -0.65, 0.65);
      av.remoteLookPitch = THREE.MathUtils.clamp(-pitch, -0.35, 0.38);
      av.hasRemoteLook = true;
    })
  ];

  const GAZE_INTERVAL_MS = 1000 / LIMITS.GAZE_HZ;
  const GAZE_DEADBAND_RAD = THREE.MathUtils.degToRad(LIMITS.GAZE_DEADBAND_DEG);
  let lastGazeSentAt = 0;
  let lastGazeYaw = 0;
  let lastGazePitch = 0;

  const unlockOnce = () => unlockAudio();
  window.addEventListener('touchstart', unlockOnce, { passive: true, once: true });
  window.addEventListener('resize', applyResponsiveFraming);

  let rafId = 0;
  let lastT = performance.now();
  let paused = false;
  let disposed = false;

  function onVisibility() {
    if (document.hidden) {
      paused = true;
    } else {
      paused = false;
      lastT = performance.now();
      rafId = requestAnimationFrame(animate);
    }
  }
  document.addEventListener('visibilitychange', onVisibility);

  function animate(now = 0) {
    if (disposed || paused) return;
    rafId = requestAnimationFrame(animate);

    const rawDt = (now - lastT) / 1000 || 0.016;
    const dt = Math.min(0.05, rawDt);
    lastT = now;
    const sec = now * 0.001;

    if (rawDt > 0 && rawDt < 0.2) {
      perfWindowSec += rawDt;
      perfWindowFrames++;
      if (perfWindowSec >= 2.0) {
        const avgMs = (perfWindowSec * 1000) / perfWindowFrames;
        if (avgMs > 18 && adaptiveDpr > 0.75) {
          adaptiveDpr = Math.max(0.75, Number((adaptiveDpr - 0.25).toFixed(2)));
          renderer.setPixelRatio(adaptiveDpr);
        }
        perfWindowSec = 0;
        perfWindowFrames = 0;
      }
    }

    const g = useGameStore.getState();
    const rayState = raycaster.getState();
    const activeSeat = seatLayouts.find((s) => s.id === g.turnSeatId) || seatLayouts[0];

    gazeController.update(dt, sec, {
      dragging: rayState.dragging,
      avatars,
      focusSeatIdx: activeSeat.seatIndex
    });

    const curYaw = gazeController.camCtrl.yaw;
    const curPitchDelta = gazeController.camCtrl.pitch - DEFAULT_PITCH;
    if (
      now - lastGazeSentAt >= GAZE_INTERVAL_MS &&
      (Math.abs(curYaw - lastGazeYaw) >= GAZE_DEADBAND_RAD ||
        Math.abs(curPitchDelta - lastGazePitch) >= GAZE_DEADBAND_RAD)
    ) {
      lastGazeSentAt = now;
      lastGazeYaw = curYaw;
      lastGazePitch = curPitchDelta;
      emitVolatile(EVENTS.AVATAR_LOOK, {
        yaw: Number(curYaw.toFixed(3)),
        pitch: Number(curPitchDelta.toFixed(3))
      });
    }

    cardSystem.update(dt, {
      camYaw: gazeController.camCtrl.yaw,
      camPitch: gazeController.camCtrl.pitch,
      hoveredSlotKey: rayState.hoveredSlotKey,
      selectedTouchSlotKey: rayState.selectedTouchSlotKey,
      hoveringDraw: rayState.hoveringDraw
    });

    indicators.update(dt, sec, {
      activeColor: g.activeColor,
      direction: g.direction,
      targetAngle: activeSeat.ringAngle,
      activeSeatId: g.turnSeatId,
      gameOver: g.podium.length > 0,
      avatars
    });

    emoteSystem.update(dt, sec, avatars);
    updateRoomLights(sec);

    for (const av of avatars) {
      av.upper.scale.y = 1 + Math.sin(sec * 2.1 + av.phase) * 0.02;
      av.lean = THREE.MathUtils.lerp(av.lean, 0, 1 - Math.exp(-6 * dt));
      av.upper.rotation.x = av.lean * 0.24;

      if (av.hasCap && av.capPop < 1) {
        av.capPop = Math.min(1, av.capPop + dt * 3.4);
        const s =
          av.capPop < 0.72
            ? (1 - Math.pow(1 - av.capPop / 0.72, 3)) * 1.15
            : THREE.MathUtils.lerp(1.15, 1, (av.capPop - 0.72) / 0.28);
        av.capMount.scale.setScalar(Math.max(0.001, s));
      }
    }

    renderer.render(scene, camera);
  }

  renderer.render(scene, camera);
  rafId = requestAnimationFrame(animate);

  return {
    getRenderStats: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
    }),
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      unsubProfile();
      unsubRoom();
      unsubGame();
      unsubs.forEach((fn) => fn());
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', applyResponsiveFraming);
      window.removeEventListener('touchstart', unlockOnce);
      raycaster.dispose();
      gazeController.dispose();
      indicators.dispose();
      emoteSystem.dispose();
      cardAtlas.dispose();
      disposeSceneObject(scene, new Set(Object.values(SHARED_GEOS)));
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
