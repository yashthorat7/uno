import * as THREE from 'three';
import { EVENTS, LIMITS, MISTAKE_MODES } from '@uno/shared';
import { emitVolatile } from '@/net/socket.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { createFriendAvatar, createPaperCap } from './avatar/avatarBuilder.js';
import { getAvatarSharedSet } from './avatar/avatarGeos.js';
import { createCardAtlas } from './cards/cardAtlas.js';
import { createCardSystem } from './cards/cardSystem.js';
import { buildSharedGeoSet, disposeSceneObject } from './core/scratch.js';
import { createWebGLViewport, startVisibilityRaf } from './core/viewport.js';
import { createEmoteSystem } from './interaction/emoteSystem.js';
import { CAM_POS, DEFAULT_PITCH, createGazeController } from './interaction/gazeController.js';
import { createRaycaster } from './interaction/raycaster.js';
import { playSound, unlockAudio } from './interaction/sfx.js';
import { createTableIndicators } from './interaction/tableIndicators.js';
import { buildPropsAndShadows } from './room/propsAndShadows.js';
import { buildCozyLivingRoom } from './room/roomScene.js';
import { PILE_Z, computeDrawPilePose, computeSeatingLayout, getResponsiveConfig } from './room/seatingLayout.js';

const DPR_CAP = { eco: 1.5, med: 2.25, high: 3.0 };

function createSceneLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffe9cf, 0x3b2419, 1.55));

  const overheadLight = new THREE.PointLight(0xffdfb6, 13.5, 13, 1.25);
  overheadLight.position.set(0, 2.58, PILE_Z);
  overheadLight.shadow.mapSize.set(512, 512);
  overheadLight.shadow.camera.near = 0.4;
  overheadLight.shadow.camera.far = 7.5;
  overheadLight.shadow.bias = -0.002;
  scene.add(overheadLight);

  const moonDir = new THREE.DirectionalLight(0x8bb6f7, 0.9);
  moonDir.position.set(-3.8, 2.1, -0.2);
  scene.add(moonDir);

  const fireLight = new THREE.PointLight(0xff8e3c, 6.2, 6.5, 1.4);
  fireLight.position.set(3.25, 0.62, -0.15);
  scene.add(fireLight);

  const wildGlowLight = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
  wildGlowLight.position.set(0, -10, 0);
  scene.add(wildGlowLight);

  return { overheadLight, fireLight, wildGlowLight };
}

export function createGameEngine({ container, onTapOpponent, onTapDiscard }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b130f);
  scene.fog = new THREE.FogExp2(0x1b130f, 0.025);

  const w = container.clientWidth || window.innerWidth || 800;
  const h = container.clientHeight || window.innerHeight || 600;
  let currentCfg = getResponsiveConfig(w / Math.max(1, h));

  const camera = new THREE.PerspectiveCamera(currentCfg.fov, w / Math.max(1, h), 0.12, 28);
  camera.position.copy(CAM_POS);
  camera.rotation.order = 'YXZ';

  const renderer = createWebGLViewport({ pixelRatioCap: null, exposure: 1.18 });
  renderer.shadowMap.type = THREE.BasicShadowMap;
  container.appendChild(renderer.domElement);

  const { overheadLight, fireLight, wildGlowLight } = createSceneLights(scene);
  const sharedGeoSet = buildSharedGeoSet(getAvatarSharedSet());

  function resolvePlayers() {
    const rs = useRoomStore.getState();
    const gs = useGameStore.getState();
    const ps = useProfileStore.getState();
    const id = rs.myId;
    if (rs.seats.length > 0 && rs.seats.some((s) => s.id === id)) {
      return { myId: id, players: rs.seats };
    }
    if (gs.opponents.length > 0) {
      const me = rs.seats.find((s) => s.id === id) || {
        id,
        name: ps.name,
        avatarConfig: ps.avatarConfig
      };
      return { myId: id, players: [me, ...gs.opponents] };
    }
    return { myId: id, players: rs.seats };
  }

  let { myId, players } = resolvePlayers();
  let seatLayouts = computeSeatingLayout(players, myId, currentCfg);

  const updateRoomLights = buildCozyLivingRoom(scene);
  const { updateSeatShadows, updateDeckShadows } = buildPropsAndShadows(scene, seatLayouts, myId);

  let avatars = seatLayouts
    .filter((s) => s.id !== myId)
    .map((seat) => {
      const av = createFriendAvatar(seat, { withGameAttachments: true });
      av.cfgSig = JSON.stringify(seat.avatarConfig || null);
      scene.add(av.root);
      return av;
    });

  const cardAtlas = createCardAtlas(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const cardSystem = createCardSystem(scene, cardAtlas, CAM_POS);
  const indicators = createTableIndicators(scene, wildGlowLight);
  const gazeController = createGazeController(camera);
  const emoteSystem = createEmoteSystem();

  function syncTableSeats() {
    const next = resolvePlayers();
    myId = next.myId;
    const nextLayouts = computeSeatingLayout(next.players, myId, currentCfg);
    const nextOppSig = nextLayouts
      .filter((s) => s.id !== myId)
      .map((s) => `${s.id}:${s.seatIndex}:${s.name}:${JSON.stringify(s.avatarConfig || null)}`)
      .join('|');
    const curOppSig = avatars
      .map((a) => `${a.id}:${a.seatIndex}:${a.name}:${a.cfgSig || ''}`)
      .join('|');

    seatLayouts = nextLayouts;
    const mySeat = seatLayouts.find((s) => s.id === myId) || seatLayouts[0];
    const myAngle = mySeat?.ringAngle || 0;
    const seatR = mySeat ? Math.max(0.76, Math.hypot(mySeat.x, mySeat.z - PILE_Z)) : 1.12;
    const camR = seatR + currentCfg.camDepth;
    const drawPose = computeDrawPilePose(seatLayouts, currentCfg);
    gazeController.setCameraPose(
      Math.sin(myAngle) * camR,
      currentCfg.eyeY,
      PILE_Z + Math.cos(myAngle) * camR
    );
    gazeController.setBaseYaw(myAngle);
    cardSystem.setDrawPilePose(drawPose);
    updateDeckShadows(currentCfg.deckScale, drawPose);
    updateSeatShadows(seatLayouts, myId);

    if (nextOppSig !== curOppSig) {
      for (const av of avatars) {
        scene.remove(av.root);
        disposeSceneObject(av.root, sharedGeoSet);
      }
      avatars = seatLayouts
        .filter((s) => s.id !== myId)
        .map((seat) => {
          const av = createFriendAvatar(seat, { withGameAttachments: true });
          av.cfgSig = JSON.stringify(seat.avatarConfig || null);
          scene.add(av.root);
          return av;
        });
    } else {
      for (const av of avatars) {
        const s = seatLayouts.find((seat) => seat.id === av.id) || seatLayouts[av.seatIndex];
        if (s) {
          av.root.position.set(s.x, 0, s.z);
          av.root.rotation.y = s.rotY;
          av.ringAngle = s.ringAngle;
        }
      }
    }
    cardSystem.updateOpponentFans(avatars, useGameStore.getState().opponents, nextOppSig !== curOppSig);
  }

  const initialGame = useGameStore.getState();

  const raycaster = createRaycaster({
    camera,
    renderer,
    cardSystem,
    gazeController,
    getOpponentHitMeshes: () => avatars.map((a) => a.hitMesh).filter(Boolean),
    canDraw() {
      const g = useGameStore.getState();
      const rs = useRoomStore.getState();
      const fullFreedom = rs.currentRoom?.settings?.mistakeMode === MISTAKE_MODES.FULL_FREEDOM;
      return (
        !g.over &&
        g.podium.length === 0 &&
        g.turnSeatId === rs.myId &&
        (g.pendingDraw > 0 || !g.hasDrawn || fullFreedom)
      );
    },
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

  function applyResponsiveFraming(snap = false) {
    const cw = container.clientWidth || window.innerWidth || 800;
    const ch = container.clientHeight || window.innerHeight || 600;
    const aspect = cw / Math.max(1, ch);
    currentCfg = getResponsiveConfig(aspect);

    camera.fov = currentCfg.fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(cw, ch);

    cardSystem.setFraming(currentCfg);
    indicators.setDeckScale(currentCfg.deckScale);
    syncTableSeats();

    const g = useGameStore.getState();
    cardSystem.syncPlayerHand(g.hand, g.mergeTwins, snap);
  }

  let dprCap = 1.5;
  let adaptiveDpr = 1.5;
  let perfWindowSec = 0;
  let perfWindowFrames = 0;
  let slowWindows = 0;
  let disposed = false;

  function applyQuality() {
    const { graphics, gyro } = useProfileStore.getState().settings;
    dprCap = Math.min(window.devicePixelRatio || 1, DPR_CAP[graphics] || 2.25);
    adaptiveDpr = dprCap;
    perfWindowSec = 0;
    perfWindowFrames = 0;
    slowWindows = 0;
    renderer.setPixelRatio(adaptiveDpr);
    const high = graphics === 'high';
    renderer.shadowMap.enabled = high;
    overheadLight.castShadow = high;
    if (high) renderer.shadowMap.needsUpdate = true;
    gazeController.setGyroEnabled(gyro).then((ok) => {
      if (gyro && !ok && !disposed) {
        useProfileStore.getState().updateSettings({ gyro: false });
      }
    });
  }

  function triggerStarterSpinIfFresh(gameState) {
    if (
      !gameState?.over &&
      gameState?.history?.length === 1 &&
      gameState.history[0]?.action === 'open'
    ) {
      const startSeat = seatLayouts.find((s) => s.id === gameState.turnSeatId) || seatLayouts[0];
      indicators.spinToStarter(startSeat.ringAngle);
    }
  }

  applyQuality();
  applyResponsiveFraming(true);
  if (initialGame.discardTop?.value) cardSystem.pushDiscardCard(initialGame.discardTop);
  cardSystem.updateOpponentFans(avatars, initialGame.opponents, true);
  triggerStarterSpinIfFresh(initialGame);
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
    if (state.seats !== prev.seats || state.myId !== prev.myId) {
      syncTableSeats();
    }
  });

  const unsubGame = useGameStore.subscribe((state, prev) => {
    if (state.hand !== prev.hand || state.mergeTwins !== prev.mergeTwins) {
      cardSystem.syncPlayerHand(state.hand, state.mergeTwins, false);
    }
    if (state.opponents !== prev.opponents) {
      syncTableSeats();
    }
  });

  const unsubs = [
    eventBus.on('game:snapshot', (snap) => {
      if (!snap) return;
      syncTableSeats();
      cardSystem.clearDiscardPile();
      if (snap.discardTop?.value) cardSystem.pushDiscardCard(snap.discardTop);
      cardSystem.syncPlayerHand(snap.hand || [], useGameStore.getState().mergeTwins, true);
      cardSystem.updateOpponentFans(avatars, snap.opponents || [], true);
      indicators.clearWildOrbs(avatars);
      triggerStarterSpinIfFresh(snap);
      for (const av of avatars) {
        av.hasCap = false;
        av.capPop = 0;
        av.capMount.visible = false;
        while (av.capMount.children.length) {
          const oldCap = av.capMount.children[0];
          av.capMount.remove(oldCap);
          disposeSceneObject(oldCap, sharedGeoSet);
        }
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
        } else if (payload.seatId && payload.cardObj) {
          const av = avatars.find((a) => a.id === payload.seatId);
          if (av) av.lean = 1;
          cardSystem.animateOpponentPlay(av, payload.cardObj, true, () => {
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
        payload.cardObjs.forEach((c, idx) => cardSystem.animatePlayerPlay(c, false, null, idx));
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
        while (av.capMount.children.length) {
          const oldCap = av.capMount.children[0];
          av.capMount.remove(oldCap);
          disposeSceneObject(oldCap, sharedGeoSet);
        }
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

  const onResize = () => applyResponsiveFraming(false);
  const unlockOnce = () => unlockAudio();
  window.addEventListener('touchstart', unlockOnce, { passive: true, once: true });
  window.addEventListener('resize', onResize);

  renderer.render(scene, camera);
  const stopLoop = startVisibilityRaf((dt, sec, rawDt, now) => {
    if (rawDt > 0 && rawDt < 0.2) {
      perfWindowSec += rawDt;
      perfWindowFrames++;
      if (perfWindowSec >= 2.0) {
        const avgMs = (perfWindowSec * 1000) / perfWindowFrames;
        if (avgMs > 22) {
          slowWindows++;
          if (slowWindows >= 2 && adaptiveDpr > 1.25) {
            adaptiveDpr = Math.max(1.25, Number((adaptiveDpr - 0.25).toFixed(2)));
            renderer.setPixelRatio(adaptiveDpr);
            slowWindows = 0;
          }
        } else {
          slowWindows = 0;
        }
        perfWindowSec = 0;
        perfWindowFrames = 0;
      }
    }

    const g = useGameStore.getState();
    const rayState = raycaster.getState();
    const mySeat = seatLayouts.find((s) => s.id === myId) || seatLayouts[0];
    const activeSeat = seatLayouts.find((s) => s.id === g.turnSeatId) || mySeat;

    gazeController.update(dt, sec, {
      dragging: rayState.dragging,
      avatars,
      focusSeatIdx: activeSeat.seatIndex,
      focusSeat: activeSeat,
      keys: rayState.keys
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

    cardSystem.update(dt, sec, {
      camPos: camera.position,
      baseYaw: gazeController.getBaseYaw(),
      camYaw: gazeController.camCtrl.yaw,
      prevCamYaw: gazeController.camCtrl.prevYaw,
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

    emoteSystem.update(dt, avatars);
    updateRoomLights(sec, fireLight);

    for (const av of avatars) {
      av.upper.scale.y = 1 + Math.sin(sec * 2.1 + av.phase) * 0.018;
      av.lean = THREE.MathUtils.lerp(av.lean, 0, 1 - Math.exp(-6 * dt));
      av.upper.rotation.x = av.lean * 0.24;
      av.updateArms?.(dt, sec);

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
  });

  return {
    dispose() {
      disposed = true;
      stopLoop();
      unsubProfile();
      unsubRoom();
      unsubGame();
      unsubs.forEach((fn) => fn());
      window.removeEventListener('resize', onResize);
      window.removeEventListener('touchstart', unlockOnce);
      raycaster.dispose();
      gazeController.dispose();
      cardSystem.dispose();
      indicators.dispose();
      emoteSystem.dispose();
      cardAtlas.dispose();
      disposeSceneObject(scene, sharedGeoSet);
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
