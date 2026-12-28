import { MISTAKE_MODES } from './rulePresets.js';

export const RULE_SECTIONS = Object.freeze([
  {
    id: 'uno_mistakes',
    title: 'UNO & Mistakes',
    rules: [
      {
        key: 'mistakeMode',
        label: 'Illegal play penalty',
        type: 'segmented',
        options: [
          { value: MISTAKE_MODES.FREE_FORM, label: 'Bounce +2' },
          { value: MISTAKE_MODES.STRICT, label: 'Block' },
          { value: MISTAKE_MODES.FULL_FREEDOM, label: 'Any Card' }
        ]
      },
      {
        key: 'unoRule',
        label: 'Require UNO call & +2 catches',
        type: 'toggle'
      }
    ]
  },
  {
    id: 'draw_stacking',
    title: 'Draw & Stacking',
    rules: [
      {
        key: 'stackPlus2',
        label: 'Stack +2 onto +2',
        type: 'toggle'
      },
      {
        key: 'stackPlus4',
        label: 'Stack Wild +4 onto Wild +4',
        type: 'toggle'
      },
      {
        key: 'stackPlus4OnPlus2',
        label: 'Stack Wild +4 onto +2',
        type: 'toggle'
      },
      {
        key: 'skipAfterDrawPenalty',
        label: 'Skip victim turn after +2 or +4',
        type: 'toggle'
      },
      {
        key: 'playDrawnCard',
        label: 'Play drawn card immediately',
        type: 'toggle'
      },
      {
        key: 'drawUntilPlayable',
        label: 'Draw until a playable card',
        type: 'toggle'
      }
    ]
  },
  {
    id: 'action_cards',
    title: 'Action & Special Cards',
    rules: [
      {
        key: 'allowTwins',
        label: 'Merge matching twin cards',
        type: 'toggle'
      },
      {
        key: 'reverseAsSkipInTwo',
        label: 'Reverse acts as Skip in 1v1',
        type: 'toggle'
      },
      {
        key: 'restrictWild4',
        label: 'Restrict Wild +4 when holding color',
        type: 'toggle'
      }
    ]
  },
  {
    id: 'table_display',
    title: 'Table & Display',
    rules: [
      {
        key: 'showTurnRing',
        label: 'Show glowing center turn ring',
        type: 'toggle'
      }
    ]
  },
  {
    id: 'match_bots',
    title: 'Match & Bots',
    rules: [
      {
        key: 'endOnFirstWinner',
        label: 'End on first winner',
        type: 'toggle',
        affectsMode: false
      },
      {
        key: 'replaceLeftWithBot',
        label: 'Replace leavers with bot',
        type: 'toggle',
        affectsMode: false,
        multiplayerOnly: true
      }
    ]
  }
]);
