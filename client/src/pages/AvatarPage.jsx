import { useEffect, useRef, useState } from 'react';
import { AVATAR_CATEGORIES, LIMITS } from '@uno/shared';
import { AvatarStyleIcon, NoneIcon } from '@/components/Icons.jsx';
import { HeaderBar, PageShell } from '@/components/PageShell.jsx';
import { PatternBackdrop } from '@/components/PatternBackdrop.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { tapHaptic } from '@/utils/haptics.js';

const DARK_HEX = new Set(['#1E202B', '#2A1D18', '#4A3123', '#5A3620']);

function ScrollRow({ className = '', children }) {
  const elRef = useRef(null);
  const dragRef = useRef({ down: false, moved: false, startX: 0, startLeft: 0 });

  useEffect(() => {
    const el = elRef.current;
    if (!el) return undefined;

    const onWheel = (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    const onMove = (e) => {
      const d = dragRef.current;
      if (!d.down) return;
      const dx = e.clientX - d.startX;
      if (Math.abs(dx) > 5) d.moved = true;
      if (d.moved) el.scrollLeft = d.startLeft - dx;
    };
    const onUp = () => {
      dragRef.current.down = false;
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  return (
    <div
      ref={elRef}
      onPointerDown={(e) => {
        if (e.pointerType === 'touch') return;
        dragRef.current = {
          down: true,
          moved: false,
          startX: e.clientX,
          startLeft: elRef.current?.scrollLeft || 0
        };
      }}
      onClickCapture={(e) => {
        if (dragRef.current.moved) {
          e.stopPropagation();
          dragRef.current.moved = false;
        }
      }}
      className={`scroll-fade flex items-center overflow-x-auto px-7 py-0.5 ${className}`}
    >
      {children}
    </div>
  );
}

export function AvatarPage({ onBack }) {
  const name = useProfileStore((s) => s.name);
  const setName = useProfileStore((s) => s.setName);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);
  const updateAvatar = useProfileStore((s) => s.updateAvatar);

  const [activeCat, setActiveCat] = useState('head');
  const [draftName, setDraftName] = useState(name);
  const [stageReady, setStageReady] = useState(false);

  const stageRef = useRef(null);
  const previewRef = useRef(null);
  const measureRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    setDraftName(name);
  }, [name]);

  useEffect(() => {
    const syncWidth = () => {
      if (!measureRef.current || !inputRef.current) return;
      measureRef.current.textContent = draftName || ' ';
      inputRef.current.style.width = `${Math.max(40, measureRef.current.offsetWidth + 4)}px`;
    };
    syncWidth();
    document.fonts?.ready?.then(syncWidth);
  }, [draftName]);

  useEffect(() => {
    let mounted = true;
    let instance = null;

    import('@/game3d/avatarBuilder.js').then(({ createAvatarPreview }) => {
      if (!mounted || !stageRef.current) return;
      instance = createAvatarPreview(stageRef.current, useProfileStore.getState().avatarConfig);
      previewRef.current = instance;
      setStageReady(true);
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

  const cat = AVATAR_CATEGORIES.find((c) => c.id === activeCat) || AVATAR_CATEGORIES[0];
  const curSlot = avatarConfig[cat.id];
  const styleStart = cat.hasNone ? 0 : 1;
  const styleIndices = Array.from({ length: cat.count }, (_, i) => styleStart + i);

  function commitName() {
    const trimmed = draftName.trim();
    if (trimmed) setName(trimmed);
    else setDraftName(useProfileStore.getState().name);
  }

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#F6F7FB] text-[#1E202B]">
      <PatternBackdrop variant="light" />

      <PageShell pbClass="pb-[calc(max(1.25rem,env(safe-area-inset-bottom))+8px)]">
        <HeaderBar
          onBack={() => {
            commitName();
            onBack();
          }}
          centerSlot={
            <div className="relative flex items-center justify-center">
              <span
                ref={measureRef}
                aria-hidden="true"
                className="invisible absolute whitespace-pre text-[22px] sm:text-[24px] font-medium tracking-tight leading-none"
              />
              <input
                ref={inputRef}
                type="text"
                maxLength={LIMITS.NAME_MAX_LEN}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-label="Display Name"
                value={draftName}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftName(val);
                  if (val.trim()) setName(val);
                }}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="bg-transparent text-center text-[22px] sm:text-[24px] font-medium tracking-tight leading-none pb-[3px] border-b-2 border-[#1E202B]/35 outline-none select-text"
              />
            </div>
          }
        />

        <section className="relative flex-1 min-h-0 -mx-5 sm:-mx-6 my-1">
          <div
            ref={stageRef}
            className={`w-full h-full touch-none cursor-grab active:cursor-grabbing transition-opacity duration-200 ${
              stageReady ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </section>

        <section className="relative z-20 flex flex-col gap-2.5 sm:gap-3 shrink-0 -mx-5 sm:-mx-6">
          <ScrollRow className="gap-2">
            {AVATAR_CATEGORIES.map((item, i) => {
              const on = item.id === activeCat;
              const edge = `${i === 0 ? 'ml-auto' : ''} ${
                i === AVATAR_CATEGORIES.length - 1 ? 'mr-auto' : ''
              }`;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={(e) => {
                    tapHaptic(6);
                    setActiveCat(item.id);
                    e.currentTarget.scrollIntoView({
                      behavior: 'smooth',
                      inline: 'center',
                      block: 'nearest'
                    });
                  }}
                  className={`jelly shrink-0 h-9 px-3.5 rounded-[13px] text-[14px] font-medium border-2 cursor-pointer ${edge} ${
                    on
                      ? 'bg-[#1E202B] text-white border-[#1E202B]'
                      : 'bg-white text-[#1E202B]/65 border-[#E3E7F0]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </ScrollRow>

          <ScrollRow className="gap-2.5">
            {cat.colors.map((hex, i) => {
              const on = curSlot.c === hex;
              const edge = `${i === 0 ? 'ml-auto' : ''} ${
                i === cat.colors.length - 1 ? 'mr-auto' : ''
              }`;
              const border = on
                ? DARK_HEX.has(hex)
                  ? 'border-[3px] border-[#1E88E5]'
                  : 'border-[3px] border-[#1E202B]'
                : 'border-2 border-[#1E202B]/[0.10]';
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  onClick={() => {
                    tapHaptic(6);
                    updateAvatar({ [cat.id]: { c: hex } });
                  }}
                  style={{ backgroundColor: hex }}
                  className={`jelly shrink-0 w-10 h-10 rounded-[13px] cursor-pointer ${edge} ${border}`}
                />
              );
            })}
          </ScrollRow>

          <ScrollRow className="gap-2.5">
            {styleIndices.map((idx, i) => {
              const on = curSlot.s === idx;
              const edge = `${i === 0 ? 'ml-auto' : ''} ${
                i === styleIndices.length - 1 ? 'mr-auto' : ''
              }`;
              const border = on ? 'border-[2.5px] border-[#1E202B]' : 'border-2 border-[#E3E7F0]';
              return (
                <button
                  key={idx}
                  type="button"
                  aria-label={idx === 0 ? 'None' : `${cat.label} style ${idx}`}
                  onClick={() => {
                    tapHaptic(8);
                    updateAvatar({ [cat.id]: { s: idx } });
                  }}
                  className={`jelly shrink-0 w-[64px] h-[64px] rounded-[16px] flex items-center justify-center cursor-pointer ${
                    idx === 0 ? 'bg-white' : 'bg-[#E8ECF4]'
                  } ${edge} ${border}`}
                >
                  {idx === 0 ? (
                    <NoneIcon />
                  ) : (
                    <AvatarStyleIcon category={cat.id} index={idx} color={curSlot.c} />
                  )}
                </button>
              );
            })}
          </ScrollRow>
        </section>
      </PageShell>
    </div>
  );
}
