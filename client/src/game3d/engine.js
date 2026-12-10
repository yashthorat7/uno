import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { EVENTS, LIMITS, MISTAKE_MODES } from '@uno/shared';
import { emitVolatile } from '@/net/socket.js';
import { useGameStore } from '@/store/useGameStore.js';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { eventBus } from '@/utils/eventBus.js';
import { canBindGyroSilently } from '@/utils/gyro.js';
import { createFriendAvatar, createPaperCap } from './avatar/avatarBuilder.js';
import { getAvatarSharedSet } from './avatar/avatarGeos.js';
import { createWinnerStage } from './avatar/winnerStage.js';
import { createCardAtlas } from './cards/cardAtlas.js';
import { createCardSystem } from './cards/cardSystem.js';
import { PANINI_SHADER, computePaniniMetrics } from './core/panini.js';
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

const DPR_CAP = { eco: 1.25, med: 2.25, high: 3.0 };

function setAvatarShadows(av, enabled) {
  av?.root?.traverse((n) => {
    if (n.isMesh && n !== av.hitMesh && n.material?.visible !== false) {
      n.castShadow = enabled;
    }
  });
}

function createSceneLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffe9cf, 0x3b2419, 1.32));

  const overheadLight = new THREE.PointLight(0xffdfb6, 9.6, 13, 1.25);
  overheadLight.position.set(0, 2.58, PILE_Z);
  overheadLight.shadow.mapSize.set(512, 512);
  overheadLight.shadow.camera.near = 0.4;
  overheadLight.shadow.camera.far = 7.5;
  overheadLight.shadow.bias = -0.002;
  scene.add(overheadLight);

  const moonDir = new THREE.DirectionalLight(0x8bb6f7, 0.85);
  moonDir.position.set(-3.8, 2.1, -0.2);
  scene.add(moonDir);

  const fireLight = new THREE.PointLight(0xff8e3c, 5.8, 6.5, 1.4);
  fireLight.position.set(3.25, 0.62, -0.15);
  scene.add(fireLight);

  const wildGlowLight = new THREE.PointLight(0xffffff, 0, 2.6, 1.3);
  wildGlowLight.position.set(0, -10, 0);
  scene.add(wildGlowLight);

  return { overheadLight, fireLight, wildGlowLight };
}

export function createGameEngine({ container, onTapOpponent, onTapDiscard, onReady }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b130f);
  scene.fog = new THREE.FogExp2(0x1b130f, 0.025);

  const w = container.clientWidth || window.innerWidth || 800;
  const h = container.clientHeight || window.innerHeight || 600;
  let currentCfg = getResponsiveConfig(w / Math.max(1, h), h);
  let paniniMetrics = computePaniniMetrics(w / Math.max(1, h), h, currentCfg.fov);

  const camera = new THREE.PerspectiveCamera(paniniMetrics.worldFovDeg, w / Math.max(1, h), 0.12, 28);
  camera.position.copy(CAM_POS);
  camera.rotation.order = 'YXZ';

  const renderer = createWebGLViewport({ pixelRatioCap: null, exposure: 1.08 });
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const { overheadLight, fireLight, wildGlowLight } = createSceneLights(scene);
  const sharedGeoSet = buildSharedGeoSet(getAvatarSharedSet());

  function resolvePlayers() {
    const rs = useRoomStore.getState();
    const gs = useGameStore.getState();
    const ps = useProfileStore.getState();
    const id = rs.myId;
    if (gs.totalSeats >= 2 && Number.isInteger(gs.mySlot) && gs.mySlot >= 0) {
      const meSeat = rs.seats.find((s) => s.id === id) || {
        id,
        name: ps.name,
        avatarConfig: ps.avatarConfig
      };
      return {
        myId: id,
        players: [{ ...meSeat, slot: gs.mySlot }, ...gs.opponents],
        totalSeats: gs.totalSeats,
        circleRotation: gs.circleRotation || 0
      };
    }
    if (rs.seats.length > 0 && rs.seats.some((s) => s.id === id)) {
      return { myId: id, players: rs.seats, totalSeats: 0, circleRotation: gs.circleRotation || 0 };
    }
    if (gs.opponents.length > 0) {
      const me = rs.seats.find((s) => s.id === id) || {
        id,
        name: ps.name,
        avatarConfig: ps.avatarConfig
      };
      return {
        myId: id,
        players: [me, ...gs.opponents],
        totalSeats: gs.totalSeats || 0,
        circleRotation: gs.circleRotation || 0
      };
    }
    return { myId: id, players: rs.seats, totalSeats: 0, circleRotation: gs.circleRotation || 0 };
  }

  let { myId, players, totalSeats, circleRotation } = resolvePlayers();
  let seatLayouts = computeSeatingLayout(players, myId, currentCfg, totalSeats, circleRotation);

  const roomCtrl = buildCozyLivingRoom(scene);
  const { updateSeatShadows, updateDeckShadows, setTableShadowsVisible } = buildPropsAndShadows(
    scene,
    seatLayouts,
    myId
  );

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
  const winnerStage = createWinnerStage(scene, sharedGeoSet);
  let playedWinnerFanfare = false;

  function syncWinnerStage(podium = useGameStore.getState().podium) {
    const cw = container.clientWidth || window.innerWidth || 800;
    const ch = container.clientHeight || window.innerHeight || 600;
    const { players: resolved } = resolvePlayers();
    const rsSeats = useRoomStore.getState().seats || [];
    const mergedPlayers = [...rsSeats, ...resolved];
    const wasActive = winnerStage.isActive();
    const nowActive = winnerStage.syncPodium(
      podium,
      mergedPlayers,
      cw / Math.max(1, ch),
      ch,
      currentGraphics === 'high'
    );
    cardSystem.setTableCardsVisible(!nowActive);
    setTableShadowsVisible(!nowActive);
    for (const av of avatars) av.root.visible = !nowActive;
    if (nowActive) {
      indicators.clearWildOrbs(avatars);
      if (!wasActive && !playedWinnerFanfare) {
        playedWinnerFanfare = true;
        playSound('win');
      }
    } else {
      playedWinnerFanfare = false;
    }
  }

  const departedPoses = new Map();

  function syncTableSeats() {
    const next = resolvePlayers();
    myId = next.myId;
    const nextLayouts = computeSeatingLayout(
      next.players,
      myId,
      currentCfg,
      next.totalSeats,
      next.circleRotation
    );
    const nextOppIds = new Set(nextLayouts.filter((s) => s.id !== myId).map((s) => s.id));
    for (const av of avatars) {
      if (!nextOppIds.has(av.id) && av.cardFanGrp) {
        av.cardFanGrp.updateMatrixWorld(true);
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        av.cardFanGrp.getWorldPosition(pos);
        av.cardFanGrp.getWorldQuaternion(quat);
        departedPoses.set(av.id, { pos, quat, ts: performance.now() });
      }
    }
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
        if (av.wildOrb?.material) av.wildOrb.material.map = null;
        if (av.unoBadge?.material) av.unoBadge.material.map = null;
        scene.remove(av.root);
        disposeSceneObject(av.root, sharedGeoSet);
      }
      avatars = seatLayouts
        .filter((s) => s.id !== myId)
        .map((seat) => {
          const av = createFriendAvatar(seat, { withGameAttachments: true });
          av.cfgSig = JSON.stringify(seat.avatarConfig || null);
          setAvatarShadows(av, currentGraphics === 'high');
          scene.add(av.root);
          return av;
        });
    } else {
      for (const av of avatars) {
        const s = seatLayouts.find((seat) => seat.id === av.id) || seatLayouts[av.seatIndex];
        if (s) {
          const moved =
            Math.abs(av.root.position.x - s.x) > 1e-3 ||
            Math.abs(av.root.position.z - s.z) > 1e-3 ||
            Math.abs(av.root.rotation.y - s.rotY) > 1e-3;
          av.root.position.set(s.x, 0, s.z);
          av.root.rotation.y = s.rotY;
          av.ringAngle = s.ringAngle;
          if (moved && !readyNotified) av.headGrp.rotation.set(0, 0, 0);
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
    getPaniniMetrics: () => paniniMetrics,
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
      if (opp?.id) indicators.showNameBadge(avatars, opp.id, opp.name, 5);
      onTapOpponent?.(opp);
    },
    onClickSound: () => playSound('click')
  });

  function applyResponsiveFraming(snap = false) {
    const cw = container.clientWidth || window.innerWidth || 800;
    const ch = container.clientHeight || window.innerHeight || 600;
    const aspect = cw / Math.max(1, ch);
    currentCfg = getResponsiveConfig(aspect, ch);
    paniniMetrics = computePaniniMetrics(aspect, ch, currentCfg.fov);

    camera.fov = paniniMetrics.worldFovDeg;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(cw, ch);
    syncComposer();
    if (composer) {
      composer.setSize(cw, ch);
      bloomPass?.resolution?.set(cw, ch);
      if (paniniPass) {
        paniniPass.uniforms.uAspect.value = paniniMetrics.aspect;
        paniniPass.uniforms.uCenterTanV.value = paniniMetrics.centerTanV;
        paniniPass.uniforms.uInvWorldTanV.value = 1 / paniniMetrics.worldTanV;
        paniniPass.uniforms.uStrength.value = paniniMetrics.strength;
      }
    }

    cardSystem.setFraming(currentCfg);
    indicators.setDeckScale(currentCfg.deckScale);
    syncTableSeats();

    const g = useGameStore.getState();
    cardSystem.syncPlayerHand(g.hand, g.mergeTwins, snap);
    if (g.podium?.length) syncWinnerStage(g.podium);
  }

  let currentGraphics = useProfileStore.getState().settings.graphics || 'med';
  let dprCap = 1.5;
  let adaptiveDpr = 1.5;
  let perfWindowSec = 0;
  let perfWindowFrames = 0;
  let slowWindows = 0;
  let composer = null;
  let renderPass = null;
  let bloomPass = null;
  let paniniPass = null;
  let outputPass = null;
  let composerHigh = false;
  let composerPanini = false;
  const POST_READY_GAZE_DELAY_MS = 350;
  let disposed = false;
  let readyNotified = false;
  let pendingFreshSpin = false;
  let gyroBindAttempted = false;
  let readyRafId = 0;
  let readyFallbackTimer = 0;
  let gazeUnlockAt = Infinity;
  let lastGazeSentAt = 0;
  let lastGazeYaw = 0;
  let lastGazePitch = 0;

  function resetAvatarsHeadGaze() {
    for (const av of avatars) {
      av.headGrp.rotation.set(0, 0, 0);
      av.gazeYaw = 0;
      av.gazePitch = 0;
      av.gazeRoll = 0;
      av.hasRemoteLook = false;
      av.remoteLookYaw = 0;
      av.remoteLookPitch = 0;
    }
  }

  function disposeComposer() {
    if (!composer) return;
    bloomPass?.dispose?.();
    paniniPass?.dispose?.();
    outputPass?.dispose?.();
    renderPass?.dispose?.();
    composer.dispose();
    composer = null;
    renderPass = null;
    bloomPass = null;
    paniniPass = null;
    outputPass = null;
    composerHigh = false;
    composerPanini = false;
  }

  function syncComposer() {
    const wantHigh = currentGraphics === 'high';
    const wantPanini = Boolean(paniniMetrics?.active);
    if (!wantHigh && !wantPanini) {
      disposeComposer();
      return;
    }
    if (composer && composerHigh === wantHigh && composerPanini === wantPanini) {
      composer.setPixelRatio(adaptiveDpr);
      return;
    }
    disposeComposer();
    const cw = container.clientWidth || window.innerWidth || 800;
    const ch = container.clientHeight || window.innerHeight || 600;
    const samples = renderer.capabilities.isWebGL2 && (wantHigh || currentGraphics !== 'eco') ? 4 : 0;
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(cw * adaptiveDpr)),
      Math.max(1, Math.round(ch * adaptiveDpr)),
      { type: THREE.HalfFloatType, samples }
    );
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(adaptiveDpr);
    composer.setSize(cw, ch);
    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    if (wantHigh) {
      bloomPass = new UnrealBloomPass(new THREE.Vector2(cw, ch), 0.44, 0.62, 1.85);
      composer.addPass(bloomPass);
    }
    if (wantPanini) {
      paniniPass = new ShaderPass(PANINI_SHADER);
      paniniPass.uniforms.uAspect.value = paniniMetrics.aspect;
      paniniPass.uniforms.uCenterTanV.value = paniniMetrics.centerTanV;
      paniniPass.uniforms.uInvWorldTanV.value = 1 / paniniMetrics.worldTanV;
      paniniPass.uniforms.uStrength.value = paniniMetrics.strength;
      composer.addPass(paniniPass);
    }
    outputPass = new OutputPass();
    composer.addPass(outputPass);
    composerHigh = wantHigh;
    composerPanini = wantPanini;
  }

  function applyQuality() {
    const { graphics, gyro } = useProfileStore.getState().settings;
    currentGraphics = graphics || 'med';
    dprCap = Math.min(window.devicePixelRatio || 1, DPR_CAP[currentGraphics] || 2.25);
    adaptiveDpr = dprCap;
    perfWindowSec = 0;
    perfWindowFrames = 0;
    slowWindows = 0;
    renderer.setPixelRatio(adaptiveDpr);

    const high = currentGraphics === 'high';
    roomCtrl.setGraphicsMode(currentGraphics);

    renderer.shadowMap.enabled = high;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    overheadLight.castShadow = high;
    overheadLight.shadow.mapSize.set(high ? 1024 : 512, high ? 1024 : 512);
    overheadLight.shadow.radius = 2.5;
    for (const av of avatars) setAvatarShadows(av, high);
    if (high) {
      renderer.shadowMap.needsUpdate = true;
    } else if (overheadLight.shadow.map) {
      overheadLight.shadow.map.dispose();
      overheadLight.shadow.map = null;
    }
    syncComposer();

    if (gyro) {
      if (canBindGyroSilently()) {
        gazeController.setGyroEnabled(true);
      }
    } else {
      gyroBindAttempted = false;
      gazeController.setGyroEnabled(false);
    }
  }

  function isFreshMatchState(gameState) {
    return Boolean(
      !gameState?.over &&
        gameState?.history?.length === 1 &&
        gameState.history[0]?.action === 'open'
    );
  }

  function triggerStarterSpinIfFresh(gameState) {
    if (!isFreshMatchState(gameState)) return;
    const startSeat = seatLayouts.find((s) => s.id === gameState.turnSeatId) || seatLayouts[0];
    if (!readyNotified) {
      pendingFreshSpin = true;
      indicators.snapPointerAngle(startSeat.ringAngle);
      return;
    }
    indicators.spinToStarter(startSeat.ringAngle);
  }

  function restoreDiscardPile(gameState) {
    cardSystem.clearAnimations?.();
    cardSystem.clearDiscardPile();
    if (gameState?.discardVisuals?.length) {
      for (const entry of gameState.discardVisuals) {
        if (entry?.card?.value) {
          cardSystem.pushDiscardCard(entry.card, entry.ox, entry.oz, entry.angle);
        }
      }
      return;
    }
    if (gameState?.discardTop?.value) {
      cardSystem.pushDiscardCard(
        gameState.discardTop,
        gameState.discardTop.ox ?? gameState.ox,
        gameState.discardTop.oz ?? gameState.oz,
        gameState.discardTop.angle ?? gameState.discardAngle ?? gameState.angle
      );
    }
  }

  function clearAvatarCap(av) {
    av.hasCap = false;
    av.capPop = 0;
    av.capMount.visible = false;
    while (av.capMount.children.length) {
      const oldCap = av.capMount.children[0];
      av.capMount.remove(oldCap);
      disposeSceneObject(oldCap, sharedGeoSet);
    }
  }

  function applyAvatarCap(av, rank, immediate = false) {
    const cap = av ? createPaperCap(rank) : null;
    if (!cap) return false;
    clearAvatarCap(av);
    av.capMount.add(cap);
    av.capMount.visible = true;
    av.capPop = immediate ? 1 : 0.001;
    av.hasCap = true;
    return true;
  }

  function syncWinnerCaps(opponents = []) {
    const rankById = new Map(opponents.map((o) => [o.id, o.rank]));
    for (const av of avatars) {
      const rank = rankById.get(av.id);
      if (rank >= 1 && rank <= 3) {
        if (!av.hasCap) applyAvatarCap(av, rank, true);
      } else {
        clearAvatarCap(av);
      }
    }
  }

  applyQuality();
  applyResponsiveFraming(true);
  restoreDiscardPile(initialGame);
  cardSystem.updateOpponentFans(avatars, initialGame.opponents, true);
  syncWinnerCaps(initialGame.opponents);
  syncWinnerStage(initialGame.podium);
  {
    const mySeat0 = seatLayouts.find((s) => s.id === myId) || seatLayouts[0];
    const activeSeat0 = seatLayouts.find((s) => s.id === initialGame.turnSeatId) || mySeat0;
    indicators.snapPointerAngle(activeSeat0?.ringAngle ?? 0);
    const showRing0 = useRoomStore.getState().currentRoom?.settings?.showTurnRing !== false;
    indicators.update(0, 0, {
      activeColor: initialGame.activeColor,
      direction: initialGame.direction,
      targetAngle: activeSeat0?.ringAngle ?? 0,
      gameOver: initialGame.podium.length > 0,
      showTurnRing: showRing0,
      avatars
    });
    gazeController.update(0, 0, {
      dragging: false,
      avatars,
      focusSeatIdx: activeSeat0?.seatIndex ?? 0,
      focusSeat: activeSeat0,
      keys: null,
      headGazeReady: false
    });
  }
  triggerStarterSpinIfFresh(initialGame);
  renderer.compile(scene, camera);

  function notifySceneReady() {
    if (readyNotified || disposed) return;
    readyNotified = true;
    clearTimeout(readyFallbackTimer);
    gazeController.recenter();
    gazeController.camCtrl.yaw = 0;
    gazeController.camCtrl.prevYaw = 0;
    gazeController.camCtrl.pitch = DEFAULT_PITCH;
    resetAvatarsHeadGaze();
    lastGazeYaw = 0;
    lastGazePitch = 0;
    lastGazeSentAt = performance.now();
    gazeUnlockAt = lastGazeSentAt + POST_READY_GAZE_DELAY_MS;
    onReady?.();
    if (pendingFreshSpin) {
      pendingFreshSpin = false;
      const gNow = useGameStore.getState();
      const startSeat = seatLayouts.find((s) => s.id === gNow.turnSeatId) || seatLayouts[0];
      indicators.spinToStarter(startSeat.ringAngle);
    }
  }

  function scheduleReadyPaint() {
    if (readyNotified || readyRafId || disposed) return;
    readyRafId = requestAnimationFrame(() => {
      readyRafId = requestAnimationFrame(() => {
        readyRafId = 0;
        notifySceneReady();
      });
    });
  }

  {
    const room0 = useRoomStore.getState().currentRoom;
    const waitingInitialSync =
      room0 &&
      !room0.isBotMatch &&
      initialGame.hand.length === 0 &&
      initialGame.opponents.length === 0 &&
      !initialGame.over;
    if (waitingInitialSync) {
      readyFallbackTimer = setTimeout(scheduleReadyPaint, 2200);
    } else {
      scheduleReadyPaint();
    }
  }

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
    if (state.podium !== prev.podium) {
      syncWinnerStage(state.podium);
    }
  });

  const unsubs = [
    eventBus.on('game:snapshot', (snap) => {
      if (!snap) return;
      syncTableSeats();
      restoreDiscardPile(snap);
      cardSystem.syncPlayerHand(snap.hand || [], useGameStore.getState().mergeTwins, true);
      cardSystem.updateOpponentFans(avatars, snap.opponents || [], true);
      const mySeat = seatLayouts.find((s) => s.id === myId) || seatLayouts[0];
      const activeSeat = seatLayouts.find((s) => s.id === snap.turnSeatId) || mySeat;
      indicators.snapPointerAngle(activeSeat?.ringAngle ?? 0);
      indicators.clearWildOrbs(avatars);
      triggerStarterSpinIfFresh(snap);
      resetAvatarsHeadGaze();
      if (readyNotified) {
        gazeUnlockAt = performance.now() + POST_READY_GAZE_DELAY_MS;
      } else {
        clearTimeout(readyFallbackTimer);
        scheduleReadyPaint();
      }
      syncWinnerCaps(snap.opponents || []);
      syncWinnerStage(snap.podium || []);
    }),
    eventBus.on('game:play', (payload) => {
      if (!payload) return;
      if (payload.illegal) {
        indicators.triggerRedFlash();
        const bounceCards = payload.cardObjs?.length
          ? payload.cardObjs
          : payload.cardObj
            ? [payload.cardObj]
            : [];
        if (payload.seatId === myId && bounceCards.length) {
          const mySeat = seatLayouts.find((s) => s.id === myId) || seatLayouts[0];
          bounceCards.forEach((c, idx) =>
            cardSystem.animatePlayerPlay(
              c,
              true,
              idx === 0 ? () => playSound('bad') : null,
              idx,
              { ...payload, seatAngle: mySeat?.ringAngle ?? 0 }
            )
          );
        } else if (payload.seatId && bounceCards.length) {
          const av = avatars.find((a) => a.id === payload.seatId);
          if (av) av.lean = 1;
          bounceCards.forEach((c, idx) =>
            cardSystem.animateOpponentPlay(
              av,
              c,
              true,
              idx === 0 ? () => playSound('bad') : null,
              { ...payload, seatAngle: av?.ringAngle ?? 0 },
              idx
            )
          );
        } else {
          playSound('bad');
        }
        return;
      }

      if (payload.seatId && payload.seatId !== myId) {
        const av = avatars.find((a) => a.id === payload.seatId);
        if (av) av.lean = 1;
        const count = payload.cardCount || payload.cards?.length || 1;
        playSound(count > 1 ? 'twin' : 'flick');
        if (count >= 2) {
          indicators.showUnoBadge(avatars, payload.seatId, count >= 4 ? 'quad' : 'twin', 0);
        }
        if (payload.cardObj) {
          cardSystem.animateOpponentPlay(av, payload.cardObj, false, null, {
            ...payload,
            seatAngle: av?.ringAngle ?? 0
          });
        }
      } else if (payload.cardObjs?.length) {
        const mySeat = seatLayouts.find((s) => s.id === myId) || seatLayouts[0];
        playSound(payload.cardObjs.length > 1 ? 'twin' : 'flick');
        payload.cardObjs.forEach((c, idx) =>
          cardSystem.animatePlayerPlay(c, false, null, idx, {
            ...payload,
            seatAngle: mySeat?.ringAngle ?? 0
          })
        );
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
        indicators.showUnoBadge(avatars, payload.playerId, 'uno');
      }
    }),
    eventBus.on('game:caught', (payload) => {
      playSound('bad');
      if (payload?.targetId && payload.targetId !== myId) {
        indicators.showUnoBadge(avatars, payload.targetId, 'caught', 0);
      }
    }),
    eventBus.on('game:kick_return', (payload) => {
      if (!payload?.seatId) return;
      playSound('draw');
      const av = avatars.find((a) => a.id === payload.seatId);
      let fromPos = null;
      let fromQuat = null;
      if (av?.cardFanGrp) {
        av.cardFanGrp.updateMatrixWorld(true);
        fromPos = new THREE.Vector3();
        fromQuat = new THREE.Quaternion();
        av.cardFanGrp.getWorldPosition(fromPos);
        av.cardFanGrp.getWorldQuaternion(fromQuat);
      } else {
        const cached = departedPoses.get(payload.seatId);
        if (cached) {
          fromPos = cached.pos;
          fromQuat = cached.quat;
          departedPoses.delete(payload.seatId);
        }
      }
      if (fromPos && fromQuat) {
        cardSystem.animateReturnToDrawPile(fromPos, fromQuat, payload.count || 1);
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
      if (av && !av.hasCap && applyAvatarCap(av, payload.rank)) {
        playSound('cap');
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
      if (!readyNotified || !payload?.playerId) return;
      const av = avatars.find((a) => a.id === payload.playerId);
      if (!av) return;
      const yaw = Number(payload.yaw);
      const pitch = Number(payload.pitch);
      if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
      av.remoteLookYaw = THREE.MathUtils.clamp(yaw, -1.35, 1.35);
      av.remoteLookPitch = THREE.MathUtils.clamp(-pitch, -0.55, 0.55);
      av.hasRemoteLook = true;
    })
  ];

  const GAZE_INTERVAL_MS = 1000 / LIMITS.GAZE_HZ;
  const GAZE_DEADBAND_RAD = THREE.MathUtils.degToRad(LIMITS.GAZE_DEADBAND_DEG);

  const onResize = () => applyResponsiveFraming(false);
  const unlockOnce = () => unlockAudio();
  const bindGyroOnGesture = () => {
    if (gyroBindAttempted) return;
    const wantGyro = useProfileStore.getState().settings.gyro;
    if (wantGyro && !gazeController.camCtrl.gyroOn) {
      gyroBindAttempted = true;
      gazeController.setGyroEnabled(true);
    }
  };
  window.addEventListener('touchstart', unlockOnce, { passive: true, once: true });
  renderer.domElement.addEventListener('pointerdown', bindGyroOnGesture, { passive: true });
  renderer.domElement.addEventListener('touchend', bindGyroOnGesture, { passive: true });
  window.addEventListener('resize', onResize);

  if (composer) composer.render();
  else renderer.render(scene, camera);
  const stopLoop = startVisibilityRaf((dt, sec, rawDt, now) => {
    if (rawDt > 0 && rawDt < 0.2) {
      perfWindowSec += rawDt;
      perfWindowFrames++;
      if (perfWindowSec >= 2.0) {
        const avgMs = (perfWindowSec * 1000) / perfWindowFrames;
        const minDpr = currentGraphics === 'eco' ? 1.0 : 1.25;
        if (avgMs > 22) {
          slowWindows++;
          if (slowWindows >= 2 && adaptiveDpr > minDpr) {
            adaptiveDpr = Math.max(minDpr, Number((adaptiveDpr - 0.25).toFixed(2)));
            renderer.setPixelRatio(adaptiveDpr);
            composer?.setPixelRatio(adaptiveDpr);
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

    const headGazeReady = readyNotified && now >= gazeUnlockAt;
    if (!readyNotified) gazeController.recenter();

    if (winnerStage.isActive()) {
      const cw = container.clientWidth || window.innerWidth || 800;
      const ch = container.clientHeight || window.innerHeight || 600;
      winnerStage.update(dt, sec, camera, cw / Math.max(1, ch), ch);
    } else {
      gazeController.update(dt, sec, {
        dragging: readyNotified && rayState.dragging && !rayState.draggedSlotKey,
        avatars,
        focusSeatIdx: activeSeat.seatIndex,
        focusSeat: activeSeat,
        keys: readyNotified ? rayState.keys : null,
        headGazeReady
      });

      if (headGazeReady) {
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
      }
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

    const showTurnRing = useRoomStore.getState().currentRoom?.settings?.showTurnRing !== false;
    indicators.update(dt, sec, {
      activeColor: g.activeColor,
      direction: g.direction,
      targetAngle: activeSeat.ringAngle,
      activeSeatId: g.turnSeatId,
      gameOver: g.podium.length > 0,
      showTurnRing,
      avatars
    });

    emoteSystem.update(dt, avatars);
    roomCtrl.updateLights(sec, fireLight, currentGraphics);

    if (!winnerStage.isActive()) {
      for (const av of avatars) {
        if (currentGraphics !== 'eco') {
          av.upper.scale.y = 1 + Math.sin(sec * 2.1 + av.phase) * 0.018;
        }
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
    }

    if (composer) composer.render();
    else renderer.render(scene, camera);
  });

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(readyRafId);
      clearTimeout(readyFallbackTimer);
      stopLoop();
      unsubProfile();
      unsubRoom();
      unsubGame();
      unsubs.forEach((fn) => fn());
      window.removeEventListener('resize', onResize);
      window.removeEventListener('touchstart', unlockOnce);
      renderer.domElement.removeEventListener('pointerdown', bindGyroOnGesture);
      renderer.domElement.removeEventListener('touchend', bindGyroOnGesture);
      disposeComposer();
      raycaster.dispose();
      gazeController.dispose();
      cardSystem.dispose();
      indicators.dispose();
      emoteSystem.dispose();
      winnerStage.dispose();
      cardAtlas.dispose();
      disposeSceneObject(scene, sharedGeoSet);
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
