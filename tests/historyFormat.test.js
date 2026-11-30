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

  it('logs who got each penalty and why across all penalty reasons', () => {
    const entries = [
      { id: 'p5', player: 'Koala', playerId: 'p5', turnSeq: null, action: 'penalty', color: null, value: '+2', reason: 'table_vote' },
      { id: 'p4', player: 'Fox', playerId: 'p4', turnSeq: null, action: 'caught', color: null, value: '+2', catcherName: 'Panda' },
      { id: 'p3', player: 'Otter', playerId: 'p3', turnSeq: null, action: 'penalty', color: null, value: '+4', reason: 'card_draw', byPlayer: 'Koala' },
      { id: 'p2', player: 'Bear', playerId: 'p2', turnSeq: 5, action: 'penalty', color: null, value: '+2', reason: 'failed_uno' },
      { id: 'p1', player: 'Wolf', playerId: 'p1', turnSeq: 4, action: 'wrong', color: 'blue', value: '9', penalty: '+6', stackPenalty: 4, reason: 'failed_uno' }
    ];

    const groups = buildHistoryTurnGroups(entries, { myId: 'me', myName: 'Me' });
    expect(groups.map((g) => [g.player, g.rows.map((r) => [r.text, r.item.value])])).toEqual([
      ['Koala', [['Table vote penalty', '+2']]],
      ['Fox', [['Caught by Panda', '+2']]],
      ['Otter', [['Hit by Koala', '+4']]],
      ['Bear', [['Failed UNO', '+2']]],
      [
        'Wolf',
        [
          ['Threw Blue 9', '9'],
          ['Stack + wrong + failed UNO', '+6']
        ]
      ]
    ]);
  });
});
