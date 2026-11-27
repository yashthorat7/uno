import { describe, expect, it } from 'vitest';
import { MISTAKE_MODES, SEATING_MODES } from '@uno/shared';
import { createRoomManager } from '../server/src/roomManager.js';

describe('roomManager', () => {
  it('creates rooms, locks roomSize/seatingMode, and updates live settings', () => {
    const rm = createRoomManager();
    const room = rm.createRoom(
      's1',
      { id: 'u1', name: 'Host' },
      { roomSize: 6, seatingMode: SEATING_MODES.MANUAL }
    );

    expect(room.code).toHaveLength(5);
    expect(room.settings.roomSize).toBe(6);
    expect(room.settings.seatingMode).toBe(SEATING_MODES.MANUAL);

    rm.updateSettings('s1', {
      roomSize: 2,
      seatingMode: SEATING_MODES.RANDOMIZED,
      mistakeMode: MISTAKE_MODES.STRICT,
      startingCards: 9,
      stackDraw: true
    });

    expect(room.settings.roomSize).toBe(6);
    expect(room.settings.seatingMode).toBe(SEATING_MODES.MANUAL);
    expect(room.settings.mistakeMode).toBe(MISTAKE_MODES.STRICT);
    expect(room.settings.startingCards).toBe(9);
    expect(room.settings.stackDraw).toBe(true);
  });

  it('supports manual reordering, ready gate, and host migration', () => {
    const rm = createRoomManager();
    const room = rm.createRoom(
      's1',
      { id: 'u1', name: 'Host' },
      { roomSize: 4, seatingMode: SEATING_MODES.MANUAL }
    );

    expect(rm.startMatch('s1').error).toBe('Need 2+ players');

    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.joinRoom('s3', { id: 'u3', name: 'Three' }, room.code);
    expect(rm.startMatch('s1').error).toBe('Players not ready');

    rm.reorderSeats('s1', { activeId: 'u3', overId: 'u2' });
    expect(room.seats.map((s) => s.id)).toEqual(['u1', 'u3', 'u2']);

    rm.toggleReady('s2');
    rm.toggleReady('s3');
    expect(rm.startMatch('s1').room.status).toBe('playing');

    const left = rm.leaveRoom('s1');
    expect(left.empty).toBe(false);
    expect(room.hostId).toBe('u3');
    expect(room.seats[0].isHost).toBe(true);
  });
});
