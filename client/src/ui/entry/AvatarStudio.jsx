import { useEffect, useRef, useState } from 'react';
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

export function AvatarStudio({ onBack }) {
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const updateAvatar = useProfileStore((s) => s.updateAvatar);
  const [tab, setTab] = useState('headgear');
  const stageRef = useRef(null);
  const previewRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    let instance = null;

    import('@/game3d/avatarBuilder.js').then(({ createAvatarPreview }) => {
      if (!mounted || !stageRef.current) return;
      instance = createAvatarPreview(stageRef.current, useProfileStore.getState().avatarConfig);
      previewRef.current = instance;
    });

    return () => {
      mounted = false;
      previewRef.current = null;
      instance?.dispose();
    };
  }, []);

  useEffect(() => {
    previewRef.current?.updateConfig(avatarConfig);
  }, [avatarConfig]);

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
        ref={stageRef}
        className="uno-panel relative mx-auto my-4 flex min-h-[260px] w-full max-w-md flex-1 touch-none items-center justify-center overflow-hidden rounded-3xl"
      />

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
