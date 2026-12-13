import { describe, expect, it } from 'vitest';
import {
  SEATING_MODES,
  buildSeatSlots,
  findFirstFreeSlot,
  findRandomFreeSlot,
  normalizeSeatSlots,
  reorderSeatList,
  shuffleSeatList
} from '@uno/shared';
import { createRoomManager } from '../server/src/roomManager.js';
import { getLobbyLayout } from '../client/src/pages/lobby/lobbyLayout.js';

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

  it('preserves exact lobby seat order and compacts gaps on startMatch regardless of seatingMode', () => {
    const rm = createRoomManager();
    const room = rm.createRoom(
      's1',
      { id: 'u1', name: 'One' },
      { roomSize: 6, seatingMode: SEATING_MODES.MANUAL }
    );
    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.joinRoom('s3', { id: 'u3', name: 'Three' }, room.code);
    rm.reorderSeats('s1', { activeId: 'u3', toSlot: 5 });
    rm.reorderSeats('s1', { activeId: 'u2', toSlot: 2 });
    rm.updateSettings('s1', { seatingMode: SEATING_MODES.RANDOMIZED });
    rm.toggleReady('s2');
    rm.toggleReady('s3');

    const started = rm.startMatch('s1');
    expect(started.room.seats.map((s) => [s.id, s.slot])).toEqual([
      ['u1', 0],
      ['u2', 1],
      ['u3', 2]
    ]);
  });

  it('places joiners in random free slots in randomized mode and shuffles seats in both modes', () => {
    const picked = findRandomFreeSlot([{ id: 'u1', slot: 0 }, { id: 'u2', slot: 2 }], 4, () => 0.99);
    expect(picked).toBe(3);

    const shuffled = shuffleSeatList(
      [
        { id: 'u1', slot: 0 },
        { id: 'u2', slot: 1 }
      ],
      4,
      () => 0.99
    );
    expect(shuffled.map((s) => [s.id, s.slot])).toEqual([
      ['u2', 0],
      ['u1', 1]
    ]);

    const rm = createRoomManager();
    const room = rm.createRoom(
      's1',
      { id: 'u1', name: 'One' },
      { roomSize: 6, seatingMode: SEATING_MODES.RANDOMIZED }
    );
    rm.joinRoom('s2', { id: 'u2', name: 'Two' }, room.code);
    rm.joinRoom('s3', { id: 'u3', name: 'Three' }, room.code);

    expect(rm.shuffleSeats('s2')).toBeNull();
    const beforeRand = room.seats.map((s) => `${s.id}:${s.slot}`).join(',');
    expect(rm.shuffleSeats('s1')).not.toBeNull();
    const afterRand = room.seats.map((s) => `${s.id}:${s.slot}`).join(',');
    expect(afterRand).not.toBe(beforeRand);

    rm.updateSettings('s1', { seatingMode: SEATING_MODES.MANUAL });
    const beforeManual = room.seats.map((s) => `${s.id}:${s.slot}`).join(',');
    expect(rm.shuffleSeats('s1')).not.toBeNull();
    const afterManual = room.seats.map((s) => `${s.id}:${s.slot}`).join(',');
    expect(afterManual).not.toBe(beforeManual);

    const expectedOrder = room.seats.map((s) => s.id);
    rm.toggleReady('s2');
    rm.toggleReady('s3');
    const started = rm.startMatch('s1');
    expect(started.room.seats.map((s) => s.id)).toEqual(expectedOrder);
  });
});

describe('lobbyLayout mobile landscape scaling', () => {
  it('scales radius and seat size down proportionally on short landscape stages without clipping', () => {
    const landscape = getLobbyLayout(627, 270, 10);
    expect(landscape.r).toBeLessThan(108);
    expect(landscape.seatScale).toBeLessThan(96);
    for (const pt of landscape.coords) {
      expect(pt.y - landscape.hitSize * 0.5).toBeGreaterThanOrEqual(0);
      expect(pt.y + landscape.hitSize * 0.5).toBeLessThanOrEqual(270);
      expect(pt.ly).toBeGreaterThanOrEqual(16);
      expect(pt.ly).toBeLessThanOrEqual(254);
    }

    const desktop = getLobbyLayout(720, 640, 4);
    expect(desktop.r).toBeGreaterThanOrEqual(108);
    expect(desktop.seatScale).toBe(122);
  });
});
