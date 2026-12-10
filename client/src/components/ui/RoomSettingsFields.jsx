import { useState } from 'react';
import {
  GAME_MODES,
  LIMITS,
  SEATING_MODES,
  TURN_TIMEOUTS,
  resolveGameMode
} from '@uno/shared';
import {
  SegmentedControl,
  SettingCard,
  SliderControl,
  ToggleSwitch
} from '@/components/ui/FormControls.jsx';
import { RulesAccordion } from '@/components/ui/RulesAccordion.jsx';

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

export function RoomSettingsFields({
  settings,
  onChange,
  isBots = false,
  inLobby = false,
  readOnly = false,
  playerCount = LIMITS.MIN_PLAYERS,
  compact = false
}) {
  const [rulesOpen, setRulesOpen] = useState(true);

  const activeGameMode = settings.gameMode || resolveGameMode(settings);
  const minPlayers = inLobby ? Math.max(LIMITS.MIN_PLAYERS, playerCount) : LIMITS.MIN_PLAYERS;
  const playerOptions = PLAYER_OPTIONS.map((opt) => ({
    ...opt,
    disabled: opt.value < minPlayers
  }));

  function handleGameModeSelect(mode) {
    if (mode === GAME_MODES.CUSTOM) setRulesOpen(true);
    onChange({ gameMode: mode });
  }

  return (
    <div className="flex flex-col gap-3 w-full mland:grid mland:grid-cols-2 mland:gap-2.5">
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
          <span className="font-medium text-[18px] leading-none tabular-nums text-[#43A047]">
            {settings.startingCards}
          </span>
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

      <div
        className={`grid grid-cols-1 gap-3 mland:gap-2.5 mland:col-span-2 ${
          !isBots ? 'sm:grid-cols-2' : ''
        }`}
      >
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

      {!isBots && (
        <ToggleSwitch
          label="Voice Call"
          checked={Boolean(settings.voiceCall)}
          onChange={(voiceCall) => onChange({ voiceCall })}
          disabled={readOnly}
          locked={readOnly}
          compact={compact}
          className="mland:col-span-2"
        />
      )}

      <RulesAccordion
        open={rulesOpen}
        onToggle={() => setRulesOpen((v) => !v)}
        settings={{ ...settings, gameMode: activeGameMode }}
        onSelectMode={handleGameModeSelect}
        onChange={onChange}
        readOnly={readOnly}
        compact={compact}
        className="mland:col-span-2"
      />
    </div>
  );
}
