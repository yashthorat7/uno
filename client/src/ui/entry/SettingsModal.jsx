import { GRAPHICS_MODES, LIMITS } from '@uno/shared';
import { useProfileStore } from '@/store/useProfileStore.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { Icon } from '@/ui/shared/Icon.jsx';

const GRAPHICS_LABEL = { eco: 'Eco', med: 'Med', high: 'High' };

export function SettingsModal({ onClose }) {
  const name = useProfileStore((s) => s.name);
  const settings = useProfileStore((s) => s.settings);
  const setName = useProfileStore((s) => s.setName);
  const updateSettings = useProfileStore((s) => s.updateSettings);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D1D1F]/25 p-4 backdrop-blur-sm"
    >
      <div className="uno-panel animate-comic-pop w-full max-w-sm rounded-3xl p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight text-[#1D1D1F]">Settings</h2>
          <ComicButton
            variant="cream"
            onClick={onClose}
            aria-label="Close"
            className="h-10 w-10 rounded-full p-0"
          >
            <Icon name="close" className="h-5 w-5" />
          </ComicButton>
        </div>

        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-wider text-[#1D1D1F]/55 uppercase">
              Name
            </span>
            <input
              type="text"
              maxLength={LIMITS.NAME_MAX_LEN}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="uno-pill rounded-2xl px-4 py-3 text-base font-bold text-[#1D1D1F] outline-none focus:ring-3 focus:ring-[#007AFF]/25"
            />
          </label>

          <button
            type="button"
            onClick={() => updateSettings({ gyro: !settings.gyro })}
            className="uno-pill flex cursor-pointer items-center justify-between rounded-2xl px-4 py-3.5 text-base font-bold text-[#1D1D1F]"
          >
            <span>Gyro</span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                settings.gyro ? 'uno-green' : 'bg-[#F2EFE9] text-[#1D1D1F]/55'
              }`}
            >
              {settings.gyro ? 'On' : 'Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ sfx: !settings.sfx })}
            className="uno-pill flex cursor-pointer items-center justify-between rounded-2xl px-4 py-3.5 text-base font-bold text-[#1D1D1F]"
          >
            <span>SFX</span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                settings.sfx ? 'uno-green' : 'bg-[#F2EFE9] text-[#1D1D1F]/55'
              }`}
            >
              {settings.sfx ? 'On' : 'Off'}
            </span>
          </button>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-wider text-[#1D1D1F]/55 uppercase">
              Graphics
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {GRAPHICS_MODES.map((mode) => {
                const active = settings.graphics === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateSettings({ graphics: mode })}
                    className={`uno-btn cursor-pointer rounded-2xl py-3 text-sm font-bold ${
                      active ? 'uno-yellow' : 'uno-cream text-[#1D1D1F]/70'
                    }`}
                  >
                    {GRAPHICS_LABEL[mode]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
