import { LIMITS, MISTAKE_MODES, SEATING_MODES, TURN_TIMEOUTS, getDeckCount } from '@uno/shared';
import {
  SegmentedControl,
  SettingCard,
  SliderControl,
  ToggleSwitch
} from '@/components/ui/FormControls.jsx';

const PLAYER_OPTIONS = Array.from({ length: 9 }, (_, i) => ({
  value: i + 2,
  label: String(i + 2)
}));

const TIMER_OPTIONS = TURN_TIMEOUTS.map((sec) => ({
  value: sec,
  label: sec === 0 ? 'Off' : `${sec}s`
}));

const SEATING_OPTIONS = [
  { value: SEATING_MODES.RANDOMIZED, label: 'Random' },
  { value: SEATING_MODES.MANUAL, label: 'Manual' }
];

const RULE_OPTIONS = [
  { value: MISTAKE_MODES.FREE_FORM, label: 'Free-Form', hint: 'Wrong card draws +2' },
  { value: MISTAKE_MODES.STRICT, label: 'Strict', hint: 'Only valid cards' },
  { value: MISTAKE_MODES.FULL_FREEDOM, label: 'Full Freedom', hint: 'Play any · Others call' }
];

export function RoomSettingsFields({
  settings,
  onChange,
  isBots = false,
  inLobby = false,
  readOnly = false,
  playerCount = LIMITS.MIN_PLAYERS,
  compact = false
}) {
  const decks = getDeckCount(settings.roomSize, settings.startingCards);
  const ruleHint = RULE_OPTIONS.find((r) => r.value === settings.mistakeMode)?.hint || '';
  const minPlayers = inLobby ? Math.max(LIMITS.MIN_PLAYERS, playerCount) : LIMITS.MIN_PLAYERS;
  const playerOptions = PLAYER_OPTIONS.map((opt) => ({
    ...opt,
    disabled: opt.value < minPlayers
  }));

  return (
    <div className="flex flex-col gap-3 w-full">
      <SettingCard label="Players" locked={readOnly} compact={compact}>
        <SegmentedControl
          ariaLabel="Player Count"
          options={playerOptions}
          value={settings.roomSize}
          onChange={(roomSize) => onChange({ roomSize })}
          disabled={readOnly}
          scrubbable={!readOnly}
          tabular
        />
      </SettingCard>

      <SettingCard
        label="Starting Cards"
        locked={readOnly}
        compact={compact}
        rightSlot={
          <div className="flex items-center gap-2">
            {decks > 1 && (
              <span className="px-2 py-0.5 rounded-[8px] bg-[#F2F4F9] text-[#1E202B]/70 font-medium text-[14px] leading-tight">
                {decks} Decks
              </span>
            )}
            <span className="font-medium text-[18px] leading-none tabular-nums text-[#43A047]">
              {settings.startingCards}
            </span>
          </div>
        }
      >
        <SliderControl
          min={LIMITS.MIN_STARTING_CARDS}
          max={LIMITS.MAX_STARTING_CARDS}
          value={settings.startingCards}
          onChange={(startingCards) => onChange({ startingCards })}
          disabled={readOnly}
        />
      </SettingCard>

      <div className={`grid grid-cols-1 gap-3 ${!isBots ? 'sm:grid-cols-2' : ''}`}>
        <SettingCard label="Turn Timer" locked={readOnly} compact={compact}>
          <SegmentedControl
            ariaLabel="Turn Timer"
            options={TIMER_OPTIONS}
            value={settings.turnTimeout}
            onChange={(turnTimeout) => onChange({ turnTimeout })}
            disabled={readOnly}
          />
        </SettingCard>

        {!isBots && (
          <SettingCard label="Seating" locked={readOnly} compact={compact}>
            <SegmentedControl
              ariaLabel="Seating Mode"
              options={SEATING_OPTIONS}
              value={settings.seatingMode}
              onChange={(seatingMode) => onChange({ seatingMode })}
              disabled={readOnly}
            />
          </SettingCard>
        )}
      </div>

      <SettingCard
        label="Mistake Rule"
        locked={readOnly}
        compact={compact}
        rightSlot={<span className="text-[14px] text-[#1E202B]/50 leading-snug">{ruleHint}</span>}
      >
        <SegmentedControl
          ariaLabel="Mistake Rule"
          options={RULE_OPTIONS}
          value={settings.mistakeMode}
          onChange={(mistakeMode) => onChange({ mistakeMode })}
          disabled={readOnly}
        />
      </SettingCard>

      {!isBots && (
        <ToggleSwitch
          label="Voice Call"
          checked={Boolean(settings.voiceCall)}
          onChange={(voiceCall) => onChange({ voiceCall })}
          disabled={readOnly}
          locked={readOnly}
          compact={compact}
        />
      )}
    </div>
  );
}
