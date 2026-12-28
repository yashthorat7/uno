import { GAME_MODES, RULE_SECTIONS } from '@uno/shared';
import { ChevronDownIcon, LockIcon } from '@/components/icons/index.js';
import { SegmentedControl } from '@/components/ui/FormControls.jsx';

const GAME_MODE_OPTIONS = [
  { value: GAME_MODES.FREE_FORM, label: 'Free-Form' },
  { value: GAME_MODES.STRICT, label: 'Strict' },
  { value: GAME_MODES.CUSTOM, label: 'Custom' }
];

export function RulesAccordion({
  open,
  onToggle,
  settings,
  onSelectMode,
  onChange,
  isBots = false,
  readOnly = false,
  compact = false,
  className = ''
}) {
  const activeMode = settings.gameMode || GAME_MODES.FREE_FORM;

  return (
    <div
      aria-disabled={readOnly || undefined}
      className={`@container border-2 border-[#E3E7F0] overflow-hidden ${
        readOnly ? 'bg-[#F9FAFD]' : 'bg-white'
      } ${compact ? 'rounded-[16px]' : 'rounded-[18px]'} ${className}`}
    >
      <div
        className={`flex flex-col gap-2.5 @[420px]:flex-row @[420px]:items-center @[420px]:justify-between ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3 mland:px-3.5 mland:py-2.5'
        }`}
      >
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex items-center gap-1.5 text-left cursor-pointer outline-none w-full @[420px]:w-auto shrink-0"
        >
          <span
            className={`font-medium text-[16px] leading-snug ${
              readOnly ? 'text-[#1E202B]/65' : 'text-[#1E202B]'
            }`}
          >
            Game Rules
          </span>
          {readOnly && <LockIcon className="w-4 h-4 text-[#1E202B]/40 shrink-0" />}
          <ChevronDownIcon
            className={`w-4 h-4 text-[#1E202B]/55 transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        <SegmentedControl
          ariaLabel="Game Mode"
          options={GAME_MODE_OPTIONS}
          value={activeMode}
          onChange={onSelectMode}
          disabled={readOnly}
          compact
          className="w-full @[420px]:w-auto @[420px]:shrink-0"
        />
      </div>

      {open && (
        <div className="border-t border-[#E3E7F0] divide-y divide-[#E3E7F0]/75 bg-white">
          {RULE_SECTIONS.map((section) => {
            const visibleRules = section.rules.filter(
              (rule) => !(isBots && rule.multiplayerOnly)
            );
            if (!visibleRules.length) return null;

            return (
              <div
                key={section.id}
                className={compact ? 'px-3.5 py-3 flex flex-col gap-3' : 'px-4 py-3.5 flex flex-col gap-3.5'}
              >
                <span className="text-[13.5px] font-normal leading-snug text-[#1E202B]/55">
                  {section.title}
                </span>

                {visibleRules.map((rule) => {
                if (rule.type === 'segmented') {
                  return (
                    <div key={rule.key} className="flex flex-col gap-2">
                      <span className="text-[15px] font-normal leading-snug text-[#1E202B]">
                        {rule.label}
                      </span>
                      <SegmentedControl
                        ariaLabel={rule.label}
                        options={rule.options}
                        value={settings[rule.key]}
                        onChange={(val) => onChange({ [rule.key]: val })}
                        disabled={readOnly}
                        compact
                      />
                    </div>
                  );
                }

                const checked = Boolean(settings[rule.key]);
                return (
                  <button
                    key={rule.key}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    disabled={readOnly}
                    onClick={() => !readOnly && onChange({ [rule.key]: !checked })}
                    className={`flex items-center justify-between gap-3 text-left outline-none ${
                      readOnly ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <span className="min-w-0 text-[15px] font-normal leading-snug text-[#1E202B]">
                      {rule.label}
                    </span>
                    <span
                      className={`w-10 h-[22px] shrink-0 rounded-full p-0.5 flex items-center transition-colors duration-200 ${
                        checked ? 'bg-[#43A047]' : 'bg-[#E3E7F0]'
                      }`}
                    >
                      <span
                        style={{
                          transform: checked ? 'translate3d(18px,0,0)' : 'translate3d(0,0,0)'
                        }}
                        className="switch-knob w-[18px] h-[18px] rounded-full bg-white"
                      />
                    </span>
                  </button>
                );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
