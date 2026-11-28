import { describe, expect, it } from 'vitest';
import { computeSeatingLayout } from '../client/src/game3d/room/seatingLayout.js';

describe('computeSeatingLayout', () => {
  it('places exactly 2 players when 2 seats exist and never pads with 4 default players', () => {
    const seats = [
      { id: 'host', name: 'Host' },
      { id: 'sib', name: 'Sibling' }
    ];
    const layout = computeSeatingLayout(seats, 'host');
    expect(layout).toHaveLength(2);
    expect(layout.map((s) => s.id)).toEqual(['host', 'sib']);
  });

  it('returns only local seat when players list is empty', () => {
    const layout = computeSeatingLayout([], 'u_me');
    expect(layout).toHaveLength(1);
    expect(layout[0].id).toBe('u_me');
    expect(layout[0].seatIndex).toBe(0);
  });
});
