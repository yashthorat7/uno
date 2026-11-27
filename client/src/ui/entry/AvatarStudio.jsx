import { useState } from 'react';
import { ACCENT_PALETTE, AVATAR_PRESETS } from '@uno/shared';
import { useProfileStore } from '@/store/useProfileStore.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { Icon } from '@/ui/shared/Icon.jsx';

const TABS = [
  { id: 'headgear', label: 'Hair / Cap' },
  { id: 'top', label: 'Body' },
  { id: 'pants', label: 'Pants' },
  { id: 'accessory', label: 'Face / Wrist' },
  { id: 'accentColor', label: 'Color' }
];

const PANTS_HEX = { dark: '#3D4459', denim: '#3B7DDD', warm: '#8D6249' };
const TOP_HEX = { tee: '#FFFFFF', hoodie: '#FFE066', sweater: '#FF8E62' };

function AvatarPreviewFigure({ config }) {
  const topFill = config.top === 'tee' ? config.accentColor : TOP_HEX[config.top];
  const pantsFill = PANTS_HEX[config.pants] || PANTS_HEX.dark;

  return (
    <svg viewBox="0 0 180 200" className="h-56 w-52">
      <ellipse cx="90" cy="182" rx="46" ry="10" fill="#1D1D1F" fillOpacity="0.08" />
      <rect x="62" y="142" width="56" height="28" rx="13" fill={pantsFill} />
      <rect x="56" y="94" width="68" height="54" rx="22" fill={topFill} />
      {config.top === 'hoodie' && (
        <path
          d="M74 96v14M106 96v14"
          stroke="#1D1D1F"
          strokeOpacity="0.2"
          strokeWidth="3"
          strokeLinecap="round"
        />
      )}
      {config.accessory === 'wristband' && (
        <rect x="119" y="123" width="15" height="11" rx="5" fill={config.accentColor} />
      )}
      <circle cx="90" cy="64" r="30" fill="#F9CEA8" />
      <circle cx="80" cy="63" r="3.5" fill="#1D1D1F" />
      <circle cx="100" cy="63" r="3.5" fill="#1D1D1F" />
      <circle cx="81.2" cy="61.6" r="1.2" fill="#FFFFFF" />
      <circle cx="101.2" cy="61.6" r="1.2" fill="#FFFFFF" />
      <ellipse cx="72" cy="70" rx="4.5" ry="2.5" fill="#FF8C82" fillOpacity="0.5" />
      <ellipse cx="108" cy="70" rx="4.5" ry="2.5" fill="#FF8C82" fillOpacity="0.5" />
      <path
        d="M82 74q8 7 16 0"
        fill="none"
        stroke="#1D1D1F"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {config.accessory === 'glasses' && (
        <g fill="none" stroke="#1D1D1F" strokeWidth="2.6">
          <circle cx="80" cy="63" r="8" />
          <circle cx="100" cy="63" r="8" />
          <line x1="88" y1="63" x2="92" y2="63" />
        </g>
      )}
      {config.headgear === 'cap' && (
        <g>
          <path d="M58 54a32 28 0 0 1 64 0z" fill={config.accentColor} />
          <rect x="78" y="47" width="54" height="10" rx="5" fill={config.accentColor} />
        </g>
      )}
      {config.headgear === 'short' && (
        <path d="M60 56a30 26 0 0 1 60 0q-15-8-30-5t-30 5z" fill="#4A3229" />
      )}
      {config.headgear === 'bob' && (
        <path d="M56 58a34 30 0 0 1 68 0v22q-6 4-10-4V54q-24-8-48 0v22q-4 8-10 4z" fill="#5B392C" />
      )}
      {config.headgear === 'puffs' && (
        <g fill="#3E2A33">
          <circle cx="58" cy="40" r="13" />
          <circle cx="122" cy="40" r="13" />
          <path d="M60 54a30 22 0 0 1 60 0z" />
        </g>
      )}
    </svg>
  );
}

export function AvatarStudio({ onBack }) {
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const updateAvatar = useProfileStore((s) => s.updateAvatar);
  const [tab, setTab] = useState('headgear');

  return (
    <main className="uno-bg relative flex min-h-dvh w-full flex-col justify-between p-4 sm:p-6">
      <div className="uno-grain pointer-events-none absolute inset-0" />

      <header className="relative mx-auto flex w-full max-w-md items-center justify-between">
        <ComicButton
          variant="cream"
          onClick={onBack}
          aria-label="Back"
          className="h-11 w-11 rounded-full p-0"
        >
          <Icon name="arrow-left" className="h-5 w-5" />
        </ComicButton>
        <h1 className="text-lg font-bold tracking-tight text-[#1D1D1F]">Avatar</h1>
        <div className="w-11" />
      </header>

      <section
        id="avatar-preview-stage"
        className="uno-panel relative mx-auto my-4 flex w-full max-w-md flex-1 items-center justify-center rounded-3xl"
      >
        <AvatarPreviewFigure config={avatarConfig} />
      </section>

      <section className="uno-panel relative mx-auto flex w-full max-w-md flex-col gap-3 rounded-3xl p-4">
        <div className="flex flex-wrap justify-center gap-1.5 pb-1">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`uno-btn shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-bold ${
                  active ? 'uno-blue' : 'uno-cream'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {tab === 'accentColor' ? (
          <div className="flex flex-wrap items-center justify-center gap-3 py-2">
            {ACCENT_PALETTE.map((hex) => {
              const selected = avatarConfig.accentColor === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={hex}
                  onClick={() => updateAvatar({ accentColor: hex })}
                  style={{ backgroundColor: hex }}
                  className={`h-11 w-11 cursor-pointer rounded-full transition-transform active:scale-90 ${
                    selected ? 'scale-110 ring-4 ring-[#1D1D1F]/25' : ''
                  }`}
                />
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {AVATAR_PRESETS[tab].map((option) => {
              const selected = avatarConfig[tab] === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => updateAvatar({ [tab]: option })}
                  className={`uno-btn cursor-pointer rounded-xl px-2.5 py-2.5 text-xs font-bold capitalize ${
                    selected ? 'uno-yellow' : 'uno-cream text-[#1D1D1F]/75'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
