import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ROOM_SETTINGS,
  LIMITS,
  MISTAKE_MODES,
  SEATING_MODES,
  clampInt,
  createSeat,
  findNextHostSeat,
  isPlayLegalForSettings,
  isStackPlayable,
  normalizeRoomCode,
  pullCardsFromShoe,
  sanitizePlayerName,
  sanitizeRoomSettings,
  serializeSeat
} from '@uno/shared';
import { createBotMatch, stopBotMatch } from '../client/src/game/botMatch.js';

describe('shared playerStatus, cards, and botMatch modules', () => {
  afterEach(() => {
    stopBotMatch();
    vi.useRealTimers();
  });

  it('normalizes room codes, player names, integer bounds, and room settings', () => {
    expect(clampInt('99', 2, 10, 4)).toBe(10);
    expect(clampInt('bad', 2, 10, 4)).toBe(4);
    expect(normalizeRoomCode(' a-b12!c99 ')).toBe('AB12C');
    expect(sanitizePlayerName('   ', 'Panda')).toBe('Panda');
    expect(sanitizePlayerName('  VeryLongPlayerNameHere  ')).toHaveLength(LIMITS.NAME_MAX_LEN);

    const sanitized = sanitizeRoomSettings(
      {
        roomSize: 2,
        seatingMode: SEATING_MODES.MANUAL,
        mistakeMode: MISTAKE_MODES.STRICT,
        turnTimeout: 999,
        startingCards: 20,
        voiceCall: false
      },
      DEFAULT_ROOM_SETTINGS,
      4
    );
    expect(sanitized.roomSize).toBe(4);
    expect(sanitized.seatingMode).toBe(SEATING_MODES.MANUAL);
    expect(sanitized.mistakeMode).toBe(MISTAKE_MODES.STRICT);
    expect(sanitized.turnTimeout).toBe(DEFAULT_ROOM_SETTINGS.turnTimeout);
    expect(sanitized.startingCards).toBe(15);
    expect(sanitized.voiceCall).toBe(false);
  });

  it('creates public seats and picks next connected host reliably', () => {
    const host = createSeat({
      id: 'u1',
      socketId: 'sock1',
      name: '  Host  ',
      isHost: true,
      connected: false
    });
    const guest = createSeat({ id: 'u2', socketId: 'sock2', name: 'Guest' });

    const serialized = serializeSeat(host);
    expect(serialized).not.toHaveProperty('socketId');
    expect(serialized).toMatchObject({ id: 'u1', name: 'Host', isHost: true, ready: true });
    expect(findNextHostSeat([host, guest])?.id).toBe('u2');
    expect(findNextHostSeat([])).toBeNull();
  });

  it('recycles discard pile into shoe and checks stack/setting legality', () => {
    const top = { id: 99, color: 'red', value: '+2' };
    const discard = [
      { id: 1, color: 'blue', value: '4' },
      { id: 2, color: 'green', value: '7' },
      top
    ];
    const deck = [];
    const pulled = pullCardsFromShoe(deck, discard, 2);

    expect(pulled).toHaveLength(2);
    expect(discard).toEqual([top]);

    expect(
      isStackPlayable({ id: 3, color: 'blue', value: '+2' }, top, 2, { stackDraw: true })
    ).toBe(true);
    expect(
      isStackPlayable({ id: 4, color: 'wild', value: 'wild4' }, top, 2, { stackDraw: true })
    ).toBe(true);
    expect(
      isPlayLegalForSettings({ id: 5, color: 'yellow', value: '9' }, top, 'red', 2, {
        stackDraw: true,
        mistakeMode: MISTAKE_MODES.STRICT
      })
    ).toBe(false);
    expect(
      isPlayLegalForSettings({ id: 5, color: 'yellow', value: '9' }, top, 'red', 2, {
        stackDraw: true,
        mistakeMode: MISTAKE_MODES.FULL_FREEDOM
      })
    ).toBe(true);
  });

  it('creates an offline bot match with clean seats and stops timers cleanly', () => {
    vi.useFakeTimers();
    const onSnapshot = vi.fn();
    createBotMatch({
      settings: { ...DEFAULT_ROOM_SETTINGS, roomSize: 3, turnTimeout: 0 },
      playerId: 'me',
      playerName: 'Me',
      playerAvatar: {},
      onSnapshot,
      onDelta: vi.fn(),
      onRejected: vi.fn()
    });

    expect(onSnapshot).toHaveBeenCalledTimes(1);
    const [snap, seats] = onSnapshot.mock.calls[0];
    expect(snap.hand).toHaveLength(7);
    expect(seats).toHaveLength(3);
    expect(seats[0].id).toBe('me');
    stopBotMatch();
  });
});
