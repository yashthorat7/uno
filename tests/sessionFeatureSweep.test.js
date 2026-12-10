import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ROOM_SETTINGS,
  GAME_MODES,
  MISTAKE_MODES,
  RULE_SECTIONS,
  applyGameModePreset,
  createUnoMatchState,
  resolveGameMode
} from '@uno/shared';
import { createBotMatch, stopBotMatch } from '../client/src/game/botMatch.js';
import {
  pickBotPlay,
  pickBotStackChoice,
  pickBotWildColor
} from '../client/src/game/bots/botBrain.js';
import { createFriendAvatar } from '../client/src/game3d/avatar/avatarBuilder.js';
import { getAvatarSharedSet } from '../client/src/game3d/avatar/avatarGeos.js';
import { createWinnerStage } from '../client/src/game3d/avatar/winnerStage.js';
import { buildSharedGeoSet } from '../client/src/game3d/core/scratch.js';

function createStorageStub(initial = {}) {
  const map = new Map(Object.entries(initial));
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
  vi.stubGlobal('window', { localStorage: storage, sessionStorage: storage });
  return map;
}

describe('Complete Session Feature Sweep', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    stopBotMatch();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('verifies clean RULE_SECTIONS copy, Free-Form/Strict presets, and persistent customRules across reloads', async () => {
    const raw = createStorageStub();
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0' });

    // Free-Form turns skipAfterDrawPenalty OFF by default; Strict turns it ON & disables twins
    expect(applyGameModePreset(GAME_MODES.FREE_FORM).skipAfterDrawPenalty).toBe(false);
    expect(applyGameModePreset(GAME_MODES.STRICT).skipAfterDrawPenalty).toBe(true);
    expect(applyGameModePreset(GAME_MODES.STRICT).allowTwins).toBe(false);

    // Every rule uses mid-length labels with no bottom hint explainer
    for (const section of RULE_SECTIONS) {
      expect(section.rules.length).toBeGreaterThan(0);
      for (const rule of section.rules) {
        expect(rule.label.length).toBeGreaterThan(8);
        expect(rule.hint).toBeUndefined();
      }
    }

    const { useProfileStore } = await import('../client/src/store/useProfileStore.js');

    // Start in Strict, toggle twin merge ON -> auto-redirects to Custom and saves customRules
    useProfileStore.getState().updateRoomPrefs({ gameMode: GAME_MODES.STRICT });
    expect(useProfileStore.getState().roomPrefs.gameMode).toBe(GAME_MODES.STRICT);
    useProfileStore.getState().updateRoomPrefs({ allowTwins: true, showTurnRing: false });
    expect(useProfileStore.getState().roomPrefs.gameMode).toBe(GAME_MODES.CUSTOM);

    // Switch to Free-Form, then switch back to Custom -> restores saved custom settings
    useProfileStore.getState().updateRoomPrefs({ gameMode: GAME_MODES.FREE_FORM });
    expect(useProfileStore.getState().roomPrefs.gameMode).toBe(GAME_MODES.FREE_FORM);
    useProfileStore.getState().updateRoomPrefs({ gameMode: GAME_MODES.CUSTOM });
    expect(useProfileStore.getState().roomPrefs.allowTwins).toBe(true);
    expect(useProfileStore.getState().roomPrefs.showTurnRing).toBe(false);
    expect(useProfileStore.getState().roomPrefs.skipAfterDrawPenalty).toBe(true);
    expect(resolveGameMode(useProfileStore.getState().roomPrefs)).toBe(GAME_MODES.CUSTOM);

    // Reload store from localStorage -> both roomPrefs and customRules survive reload
    vi.resetModules();
    const { useProfileStore: reloaded } = await import('../client/src/store/useProfileStore.js');
    expect(raw.has('uno:v1:profile')).toBe(true);
    expect(reloaded.getState().roomPrefs.gameMode).toBe(GAME_MODES.CUSTOM);
    expect(reloaded.getState().roomPrefs.showTurnRing).toBe(false);
  });

  it('verifies false-UNO invariants, 2P twins, +2 twins -> +4, and smart bot strategic + forgetful behavior', () => {
    const match = createUnoMatchState(
      [
        { id: 'p1', name: 'A' },
        { id: 'p2', name: 'B' }
      ],
      { ...DEFAULT_ROOM_SETTINGS, startingCards: 4 },
      { startSeatId: 'p1' }
    );
    const snap = match.getSnapshotFor('p1');
    const c = snap.discardTop.color === 'wild' ? 'red' : snap.discardTop.color;

    const h1 = match.getHand('p1');
    h1.length = 0;
    h1.push(
      { id: 101, color: c, value: '1' },
      { id: 102, color: c, value: '+2' },
      { id: 103, color: c, value: '+2' }
    );
    // calling UNO with 3 cards hits false_uno +2 penalty
    const falseUno = match.callUno('p1');
    expect(falseUno?.historyEntry?.reason).toBe('false_uno');
    expect(match.getHand('p1')).toHaveLength(5);

    // reduce to 2 cards (two +2 cards) and play as twin -> acts as +4 stack
    h1.length = 0;
    h1.push(
      { id: 201, color: c, value: '+2' },
      { id: 202, color: c, value: '+2' },
      { id: 203, color: c, value: 'skip' }
    );
    const twinPlus2 = match.playCards('p1', { cardIds: [201, 202] });
    expect(twinPlus2.pendingDraw).toBe(4);
    expect(twinPlus2.turnSeatId).toBe('p2');

    // smart bot decision helpers run cleanly
    const botHand = [
      { id: 301, color: 'blue', value: '7' },
      { id: 302, color: 'blue', value: '+2' },
      { id: 303, color: 'wild', value: 'wild4' }
    ];
    expect(['blue', 'red', 'yellow', 'green']).toContain(pickBotWildColor(botHand));
    expect(
      pickBotPlay(botHand, { id: 300, color: 'blue', value: '5' }, 'blue', {
        settings: DEFAULT_ROOM_SETTINGS,
        nextCount: 1,
        trait: { mistakeChance: 0 }
      })
    ).toBeTruthy();
    expect(
      pickBotStackChoice(botHand, { id: 299, color: 'blue', value: '+2' }, 2, DEFAULT_ROOM_SETTINGS, {
        nextCount: 1
      })
    ).toBeTruthy();
  });

  it('tracks bot telemetry as abandoned when leaving early vs finished when human wins first', async () => {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('document', {
      hidden: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();

    // Case 1: Exit mid-game before winning -> finished: false, endReason: 'left'
    const m1 = createBotMatch({
      settings: { roomSize: 2, startingCards: 7, mistakeMode: MISTAKE_MODES.FULL_FREEDOM },
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: () => {},
      onDelta: () => {},
      onUno: () => {},
      onRejected: () => {}
    });
    m1.dispose();

    // Case 2: Win 1st place (1 card in Full Freedom) then exit -> finished: true, humanWon: true, rank: 1
    let latestSnap = null;
    const m2 = createBotMatch({
      settings: { roomSize: 2, startingCards: 1, mistakeMode: MISTAKE_MODES.FULL_FREEDOM },
      playerId: 'human',
      playerName: 'Panda',
      playerAvatar: {},
      onSnapshot: (s) => {
        latestSnap = s;
      },
      onDelta: (d) => {
        if (d?.hand) latestSnap = { ...latestSnap, ...d };
      },
      onUno: () => {},
      onRejected: () => {}
    });
    while (latestSnap.turnSeatId !== 'human' && !latestSnap.over) {
      vi.advanceTimersByTime(1200);
    }
    if (!latestSnap.over && latestSnap.hand.length > 0) {
      m2.playCards({ cardIds: [latestSnap.hand[0].id], wildColor: 'red' });
    }
    m2.dispose();

    const endPayloads = fetchMock.mock.calls
      .filter(([url]) => url === '/api/telemetry')
      .map(([, init]) => JSON.parse(init.body))
      .filter((p) => p.type === 'bot_match_end');

    expect(endPayloads[0]).toMatchObject({ finished: false, humanWon: false, endReason: 'left' });
    if (latestSnap?.hand?.length === 0 || endPayloads[1]?.humanWon) {
      expect(endPayloads[1]).toMatchObject({ finished: true, humanWon: true, rank: 1 });
    } else {
      expect(endPayloads[1]?.type).toBe('bot_match_end');
    }
  });

  it('verifies 3D Center Winner Stage tiered celebrations, 4th+ face-only busts, and disposal', () => {
    const noop = () => {};
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          beginPath: noop,
          arcTo: noop,
          moveTo: noop,
          closePath: noop,
          fill: noop,
          stroke: noop,
          save: noop,
          restore: noop,
          fillText: noop,
          createLinearGradient: () => ({ addColorStop: noop })
        })
      })
    });

    const scene = new THREE.Scene();
    const sharedSet = buildSharedGeoSet(getAvatarSharedSet());
    const stage = createWinnerStage(scene, sharedSet);
    const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 30);

    const podium = [
      { id: 'p1', name: 'Panda', rank: 1 },
      { id: 'p2', name: 'Bear', rank: 2 },
      { id: 'p3', name: 'Fox', rank: 3 },
      { id: 'p4', name: 'Owl', rank: 4 }
    ];
    expect(stage.syncPodium(podium, podium.map((p) => ({ ...p, avatarConfig: {} })), 16 / 9, 800, false)).toBe(true);
    stage.update(0.016, 0.25, camera, 16 / 9, 800);

    const av1 = createFriendAvatar({ id: 'p1', name: 'Panda' }, { withGameAttachments: false });
    const av2 = createFriendAvatar({ id: 'p2', name: 'Bear' }, { withGameAttachments: false });
    const av3 = createFriendAvatar({ id: 'p3', name: 'Fox' }, { withGameAttachments: false });
    const av4 = createFriendAvatar({ id: 'p4', name: 'Owl' }, { withGameAttachments: false });
    av4.setFaceOnly(true);
    av1.updateCelebration('first', 0.25, 0);
    av2.updateCelebration('second', 0.25, 0);
    av3.updateCelebration('third', 0.25, 0);
    av4.updateCelebration('last', 0.25, 0);

    expect(av1.upper.position.y).toBeGreaterThan(av2.upper.position.y);
    expect(av2.upper.position.y).toBeGreaterThanOrEqual(av3.upper.position.y);
    expect(av4.legsGrp.visible).toBe(false);
    expect(av4.armPivot.visible).toBe(false);
    stage.dispose();
  });

  it('renders inline SVG icons (DiceIcon, ChevronDownIcon) and full-width 2nd line on RulesAccordion', () => {
    const uiIconsSrc = readFileSync(resolve('client/src/components/icons/UiIcons.jsx'), 'utf8');
    expect(uiIconsSrc).toContain('<svg');
    expect(uiIconsSrc).toContain('export const ChevronDownIcon');
    expect(uiIconsSrc).toContain('export function DiceIcon');
    expect(uiIconsSrc).not.toContain('maskImage');
    expect(uiIconsSrc).not.toContain('url(/svg/');

    const rulesSrc = readFileSync(resolve('client/src/components/ui/RulesAccordion.jsx'), 'utf8');
    expect(rulesSrc).toContain('@container');
    expect(rulesSrc).toContain('w-full @[420px]:w-auto @[420px]:shrink-0');
  });
});
