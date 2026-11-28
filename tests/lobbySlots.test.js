import { describe, expect, it } from 'vitest';
import {
  SEATING_MODES,
  buildSeatSlots,
  findFirstFreeSlot,
  normalizeSeatSlots,
  reorderSeatList
} from '@uno/shared';
import { createRoomManager } from '../server/src/roomManager.js';

describe('shared lobby slot helpers', () => {
  it('builds sparse seatSlots with nulls for unoccupied spots', () => {
    const seats = [
      { id: 'u2', slot: 1 },
      { id: 'u1', slot: 2 }
    ];
    expect(buildSeatSlots(seats, 4).map((s) => s?.id || null)).toEqual([null, 'u2', 'u1', null]);
  });

  it('moves to empty slot and swaps when targeting an occupied seat', () => {
    const seats = [
      { id: 'u1', slot: 0 },
      { id: 'u2', slot: 1 }
    ];
    const moved = reorderSeatList(seats, 4, { activeId: 'u1', toSlot: 2 });
    expect(moved.map((s) => [s.id, s.slot])).toEqual([
      ['u2', 1],
      ['u1', 2]
    ]);
    const swapped = reorderSeatList(moved, 4, { activeId: 'u1', overId: 'u2' });
    expect(swapped.map((s) => [s.id, s.slot])).toEqual([
      ['u1', 1],
      ['u2', 2]
    ]);
  });

  it('finds first vacant slot and compacts out-of-range slots', () => {
    expect(findFirstFreeSlot([{ id: 'u1', slot: 2 }], 4)).toBe(0);
    const list = [
      { id: 'u2', slot: 1 },
      { id: 'u1', slot: 4 }
    ];
    normalizeSeatSlots(list, 3);
    expect(list.map((s) => [s.id, s.slot])).toEqual([
      ['u1', 0],
      ['u2', 1]
    ]);
  });
});

describe('roomManager manual lobby slots', () => {
  it('lets host move to empty top/left/right slots and fills vacated spots cleanly', () => {
    const rm = createRoomManager();
    const room = rm.createRoom(
      's1',
      { id: 'u1', name: 'Host' },
      { roomSize: 4, seatingMode: SEATING_MODES.MANUAL }
    );
    expect(room.seats[0].slot).toBe(0);

    rm.reorderSeats('s1', { activeId: 'u1', toSlot: 2 });
    expect(room.seats.map((s) => [s.id, s.slot])).toEqual([['u1', 2]]);

    rm.joinRoom('s2', { id: 'u2', name: 'Guest' }, room.code);
    expect(room.seats.map((s) => [s.id, s.slot])).toEqual([
      ['u2', 0],
      ['u1', 2]
    ]);

    rm.reorderSeats('s1', { activeId: 'u1', toSlot: 3 });
    expect(room.seats.map((s) => [s.id, s.slot])).toEqual([
      ['u2', 0],
      ['u1', 3]
    ]);

    rm.updateSettings('s1', { roomSize: 3 });
    expect(room.seats.map((s) => [s.id, s.slot])).toEqual([
      ['u2', 0],
      ['u1', 1]
    ]);

    rm.toggleReady('s2');
    const started = rm.startMatch('s1');
    expect(started.room.seats.map((s) => s.id)).toEqual(['u2', 'u1']);
  });
});
