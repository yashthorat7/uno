import { RULE_SECTIONS } from '@uno/shared';
import { ChevronDownIcon, LockIcon } from '@/components/icons/index.js';
import { SegmentedControl } from '@/components/ui/FormControls.jsx';

const MODE_LABELS = {
  'free-form': 'Free-Form',
  strict: 'Strict',
  custom: 'Custom'
};

export function RulesAccordion({
  open,
  onToggle,
  settings,
  onChange,
  readOnly = false,
  compact = false,
  className = ''
}) {
  const modeLabel = MODE_LABELS[settings.gameMode] || 'Custom';

  return (
    <div
      className={`border-2 border-[#E3E7F0] bg-white overflow-hidden ${
        compact ? 'rounded-[16px]' : 'rounded-[18px]'
      } ${className}`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`w-full flex items-center justify-between gap-2 text-left cursor-pointer outline-none ${
          compact ? 'px-3.5 py-3' : 'px-4 py-3.5 mland:px-3.5 mland:py-2.5'
        }`}
      >
        <span className="font-medium text-[16px] leading-snug text-[#1E202B]">Game Rules</span>
        <span className="flex items-center gap-2 shrink-0">
          <span className="text-[13px] font-medium text-[#1E202B]/50">{modeLabel}</span>
          {readOnly && <LockIcon className="w-4 h-4 text-[#1E202B]/40 shrink-0" />}
          <ChevronDownIcon
            className={`w-4 h-4 text-[#1E202B]/55 transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-[#E3E7F0] divide-y divide-[#E3E7F0]/75">
          {RULE_SECTIONS.map((section) => (
            <div
              key={section.id}
              className={compact ? 'px-3.5 py-2.5 flex flex-col gap-2.5' : 'px-4 py-3 flex flex-col gap-3'}
            >
              <span className="text-[11px] font-semibold tracking-wider uppercase text-[#1E202B]/45">
                {section.title}
              </span>

              {section.rules.map((rule) => {
                if (rule.type === 'segmented') {
                  return (
                    <div key={rule.key} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[14.5px] font-medium text-[#1E202B]">
                          {rule.label}
                        </span>
                        <span className="text-[12px] text-[#1E202B]/45 truncate">{rule.hint}</span>
                      </div>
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
                    <span className="min-w-0 flex flex-col">
                      <span className="text-[14.5px] font-medium leading-snug text-[#1E202B]">
                        {rule.label}
                      </span>
                      <span className="text-[12px] leading-snug text-[#1E202B]/48">
                        {rule.hint}
                      </span>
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
          ))}
        </div>
      )}
    </div>
  );
}
