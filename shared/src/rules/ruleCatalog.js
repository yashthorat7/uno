import { MISTAKE_MODES } from './rulePresets.js';

export const RULE_SECTIONS = Object.freeze([
  {
    id: 'uno_mistakes',
    title: 'UNO & Mistakes',
    rules: [
      {
        key: 'mistakeMode',
        label: 'Illegal Play',
        type: 'segmented',
        options: [
          { value: MISTAKE_MODES.FREE_FORM, label: 'Bounce +2' },
          { value: MISTAKE_MODES.STRICT, label: 'Block' },
          { value: MISTAKE_MODES.FULL_FREEDOM, label: 'Any Card' }
        ],
        hint: 'How wrong throws behave'
      },
      {
        key: 'unoRule',
        label: 'UNO Call System',
        type: 'toggle',
        hint: 'Require UNO call & allow +2 catches'
      }
    ]
  },
  {
    id: 'draw_stacking',
    title: 'Draw & Stacking',
    rules: [
      {
        key: 'stackPlus2',
        label: 'Stack +2 on +2',
        type: 'toggle',
        hint: 'Pass +2 penalty forward'
      },
      {
        key: 'stackPlus4',
        label: 'Stack +4 on +4',
        type: 'toggle',
        hint: 'Pile Wild +4 onto Wild +4'
      },
      {
        key: 'stackPlus4OnPlus2',
        label: 'Stack +4 on +2',
        type: 'toggle',
        hint: 'Escalate a +2 stack with Wild +4'
      },
      {
        key: 'skipAfterDrawPenalty',
        label: 'Skip After +2 / +4',
        type: 'toggle',
        hint: 'Off lets victim play after drawing'
      },
      {
        key: 'playDrawnCard',
        label: 'Play Drawn Card',
        type: 'toggle',
        hint: 'Allow playing right after drawing 1'
      },
      {
        key: 'drawUntilPlayable',
        label: 'Draw Until Playable',
        type: 'toggle',
        hint: 'Keep drawing until a legal card'
      }
    ]
  },
  {
    id: 'action_cards',
    title: 'Action & Special Cards',
    rules: [
      {
        key: 'allowTwins',
        label: 'Twin Merge',
        type: 'toggle',
        hint: 'Pair identical color + value cards'
      },
      {
        key: 'reverseAsSkipInTwo',
        label: '2P Reverse = Skip',
        type: 'toggle',
        hint: 'Reverse keeps your turn in 1v1'
      },
      {
        key: 'restrictWild4',
        label: 'Restrict Wild +4',
        type: 'toggle',
        hint: 'Only playable without active color'
      }
    ]
  },
  {
    id: 'table_display',
    title: 'Table & Display',
    rules: [
      {
        key: 'showTurnRing',
        label: 'Center Turn Ring',
        type: 'toggle',
        hint: 'Show glowing 3D turn & color circle'
      }
    ]
  }
]);
