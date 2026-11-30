import { describe, expect, it } from 'vitest';
import { buildHistoryTurnGroups } from '../client/src/components/game/historyFormat.js';

describe('buildHistoryTurnGroups', () => {
  it('groups same-turn actions chronologically, collapses multi-draws, and highlights only my logs', () => {
    const entries = [
      { id: 'h4', player: 'Me', playerId: 'p1', turnSeq: 2, action: 'played', color: 'green', value: '5' },
      { id: 'h3', player: 'Me', playerId: 'p1', turnSeq: 2, action: 'drew', color: null, value: '1' },
      { id: 'h2', player: 'Me', playerId: 'p1', turnSeq: 2, action: 'drew', color: null, value: '1' },
      { id: 'h1', player: 'Fox', playerId: 'p2', turnSeq: 1, action: 'played', color: 'red', value: '8' },
      { id: 'h0', player: 'Table', playerId: null, turnSeq: 0, action: 'open', color: 'red', value: '3' }
    ];

    const groups = buildHistoryTurnGroups(entries, { myId: 'p1', myName: 'Me' });
    expect(groups).toHaveLength(3);

    expect(groups[0].isMe).toBe(true);
    expect(groups[0].rows.map((r) => [r.kind, r.text])).toEqual([
      ['drew', 'Drew 2 cards'],
      ['played', 'Played Green 5']
    ]);

    expect(groups[1].isMe).toBe(false);
    expect(groups[1].rows[0].text).toBe('Played Red 8');

    expect(groups[2].isTable).toBe(true);
    expect(groups[2].isMe).toBe(false);
    expect(groups[2].rows[0].text).toBe('Opened Red 3');
  });

  it('expands wrong card + penalty into two clear rows and shows winnerRank finish row', () => {
    const entries = [
      {
        id: 'w1',
        player: 'Panda',
        playerId: 'p1',
        turnSeq: 4,
        action: 'played',
        color: 'yellow',
        value: '7',
        winnerRank: 1
      },
      {
        id: 'b1',
        player: 'Otter',
        playerId: 'p2',
        turnSeq: 3,
        action: 'wrong',
        color: 'red',
        value: '6',
        penalty: '+2'
      }
    ];

    const groups = buildHistoryTurnGroups(entries, { myId: 'p1', myName: 'Panda' });
    expect(groups[0].isMe).toBe(true);
    expect(groups[0].rows.map((r) => [r.kind, r.text])).toEqual([
      ['played', 'Played Yellow 7'],
      ['win', 'Finished #1']
    ]);

    expect(groups[1].isMe).toBe(false);
    expect(groups[1].rows.map((r) => [r.kind, r.text])).toEqual([
      ['wrong', 'Threw Red 6'],
      ['penalty', 'Wrong card penalty']
    ]);
    expect(groups[1].rows[1].item.value).toBe('+2');
  });
});
