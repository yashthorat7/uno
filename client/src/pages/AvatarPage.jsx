import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AVATAR_CATEGORIES,
  EMOTE_DURATION_MS,
  FACE_EMOTES,
  LIMITS,
  createRandomAvatarConfig,
  getAvailableColors,
  getCategoryStyleIds
} from '@uno/shared';
import { DiceIcon, NoneIcon, PencilIcon } from '@/components/icons/index.js';
import { HeaderBar, PageShell } from '@/components/layout/PageShell.jsx';
import { PatternBackdrop } from '@/components/layout/PatternBackdrop.jsx';
import { useProfileStore } from '@/store/useProfileStore.js';
import { tapHaptic } from '@/utils/haptics.js';

function isDarkHex(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 72;
}

function ScrollRow({ className = '', resetKey, children }) {
  const elRef = useRef(null);
  const dragRef = useRef({ down: false, moved: false, startX: 0, startLeft: 0 });

  useEffect(() => {
    if (resetKey !== undefined && elRef.current) elRef.current.scrollLeft = 0;
  }, [resetKey]);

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
      className={`scroll-fade min-w-0 w-full flex items-center justify-start overflow-x-auto px-7 mland:px-5 py-0.5 ${className}`}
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

  const [activeCat, setActiveCat] = useState('skin');
  const [draftName, setDraftName] = useState(name);
  const [stageReady, setStageReady] = useState(false);
  const [thumbsByScope, setThumbsByScope] = useState({});
  const [activeEmote, setActiveEmote] = useState(null);

  const stageRef = useRef(null);
  const previewRef = useRef(null);
  const thumbRendererRef = useRef(null);
  const emoteTimerRef = useRef(null);
  const measureRef = useRef(null);
  const inputRef = useRef(null);
  const draftNameRef = useRef(draftName);
  draftNameRef.current = draftName;

  useEffect(() => {
    setDraftName(name);
  }, [name]);

  useEffect(() => () => {
    const trimmed = draftNameRef.current.trim();
    if (trimmed) useProfileStore.getState().setName(trimmed);
  }, []);

  useEffect(() => {
    const syncWidth = () => {
      if (!measureRef.current || !inputRef.current) return;
      measureRef.current.textContent = draftName || ' ';
      inputRef.current.style.width = `${Math.max(40, measureRef.current.offsetWidth + 2)}px`;
    };
    syncWidth();
    document.fonts?.ready?.then(syncWidth);
  }, [draftName]);

  useEffect(() => {
    let mounted = true;
    let instance = null;
    let thumbInst = null;

    Promise.all([
      import('@/game3d/avatar/avatarBuilder.js'),
      import('@/game3d/avatar/avatarThumbnails.js')
    ]).then(([{ createAvatarPreview }, { createThumbnailRenderer }]) => {
      if (!mounted || !stageRef.current) return;
      instance = createAvatarPreview(stageRef.current, useProfileStore.getState().avatarConfig);
      previewRef.current = instance;
      thumbInst = createThumbnailRenderer();
      thumbRendererRef.current = thumbInst;
      setStageReady(true);
    });

    return () => {
      mounted = false;
      clearTimeout(emoteTimerRef.current);
      previewRef.current = null;
      thumbRendererRef.current = null;
      instance?.dispose();
      thumbInst?.dispose();
    };
  }, []);

  function handleToggleEmote(id) {
    tapHaptic(6);
    clearTimeout(emoteTimerRef.current);
    const active = previewRef.current?.triggerEmote(id);
    if (active) {
      setActiveEmote(id);
      emoteTimerRef.current = setTimeout(() => setActiveEmote(null), EMOTE_DURATION_MS);
    } else {
      setActiveEmote(null);
    }
  }

  useEffect(() => {
    previewRef.current?.updateConfig(avatarConfig);
  }, [avatarConfig]);

  const cat = AVATAR_CATEGORIES.find((c) => c.id === activeCat) || AVATAR_CATEGORIES[0];
  const curSlot = avatarConfig[cat.id];
  const hidePresetsRow = cat.id === 'skin';

  const styleIndices = useMemo(() => {
    if (hidePresetsRow) return [];
    return getCategoryStyleIds(cat);
  }, [cat, hidePresetsRow]);

  const availableColors = useMemo(() => getAvailableColors(cat.id, curSlot.s), [cat.id, curSlot.s]);

  const thumbScope = `${cat.id}|${curSlot.c}`;
  const activeThumbs = thumbsByScope[thumbScope] || {};

  useEffect(() => {
    if (!stageReady || !thumbRendererRef.current || hidePresetsRow) return undefined;
    const renderer = thumbRendererRef.current;
    const cached = {};
    const pending = [];

    for (const idx of styleIndices) {
      if (idx === 0) continue;
      const hit = renderer.getCachedPreset(cat.id, idx, curSlot.c);
      if (hit) cached[idx] = hit;
      else pending.push(idx);
    }

    if (Object.keys(cached).length > 0) {
      setThumbsByScope((prev) => {
        const cur = prev[thumbScope];
        if (cur && Object.keys(cached).every((k) => cur[k])) return prev;
        return { ...prev, [thumbScope]: { ...cur, ...cached } };
      });
    }

    if (!pending.length) return undefined;

    let cancelled = false;
    let rafId = 0;
    let timerId = 0;

    const renderNextBatch = () => {
      if (cancelled || !pending.length) return;
      const batch = {};
      const start = performance.now();
      // yield every ~6ms so marquee switches and haptics stay instantaneous
      while (pending.length) {
        const idx = pending.shift();
        batch[idx] = renderer.renderPreset(cat.id, idx, curSlot.c);
        if (performance.now() - start >= 6) break;
      }
      setThumbsByScope((prev) => ({
        ...prev,
        [thumbScope]: { ...prev[thumbScope], ...batch }
      }));
      if (pending.length) {
        rafId = requestAnimationFrame(renderNextBatch);
      }
    };

    // defer past first paint so category switch and haptic register before webgl work
    rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      timerId = setTimeout(renderNextBatch, 0);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [stageReady, cat.id, curSlot.c, thumbScope, hidePresetsRow, styleIndices]);

  function commitName() {
    const trimmed = draftName.trim();
    if (trimmed) setName(trimmed);
    else setDraftName(useProfileStore.getState().name);
  }

  function handleSelectStyle(idx) {
    tapHaptic(8);
    const patch = { [cat.id]: { s: idx } };
    const validColors = getAvailableColors(cat.id, idx);
    if (validColors.length > 0 && !validColors.includes(curSlot.c)) {
      patch[cat.id].c = validColors[0];
    }
    updateAvatar(patch);
  }

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#F6F7FB] text-[#1E202B]">
      <PatternBackdrop />

      <PageShell pbClass="pb-[calc(max(1.25rem,env(safe-area-inset-bottom))+8px)] mland:pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <HeaderBar
          onBack={() => {
            commitName();
            onBack();
          }}
          centerSlot={
            <div className="relative min-w-0 flex items-center justify-center gap-0.5">
              <span
                ref={measureRef}
                aria-hidden="true"
                className="invisible absolute whitespace-pre text-[22px] sm:text-[24px] mland:text-[20px] font-medium tracking-tight leading-none"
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
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="bg-transparent text-center text-[22px] sm:text-[24px] mland:text-[20px] font-medium tracking-tight leading-none pb-[3px] border-b-2 border-[#1E202B]/35 outline-none select-text"
              />
              <button
                type="button"
                aria-label="Edit Display Name"
                onClick={() => inputRef.current?.focus()}
                className="py-1 pl-0.5 pr-1 -mr-1 text-[#1E202B]/45 hover:text-[#1E202B]/75 cursor-pointer"
              >
                <PencilIcon className="w-[17px] h-[17px]" />
              </button>
            </div>
          }
          rightSlot={
            <button
              type="button"
              aria-label="Randomize Avatar"
              onClick={() => {
                tapHaptic(10);
                updateAvatar(createRandomAvatarConfig());
              }}
              className="w-[46px] h-[46px] mland:w-[38px] mland:h-[38px] shrink-0 flex items-center justify-end text-[#1E202B] cursor-pointer outline-none active:scale-90 transition-transform duration-100"
            >
              <DiceIcon className="w-6 h-6" />
            </button>
          }
        />

        <div className="flex-1 min-h-0 min-w-0 flex flex-col mland:flex-row mland:items-stretch mland:gap-3">
          <section className="relative flex-1 min-h-0 min-w-0 -mx-5 sm:-mx-6 my-1 mland:mx-0 mland:my-0 mland:w-[44%] mland:flex-none mland:h-full">
            <div
              ref={stageRef}
              className={`w-full h-full touch-none cursor-grab active:cursor-grabbing transition-opacity duration-200 ${
                stageReady ? 'opacity-100' : 'opacity-0'
              }`}
            />

            <div
              aria-label="Preview Emotes"
              className="absolute right-4 sm:right-6 mland:right-1 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1 mland:gap-0.5 rounded-full bg-white/85 border border-[#E3E7F0] px-1.5 py-2 mland:px-1 mland:py-1.5"
            >
              {FACE_EMOTES.map((em) => (
                <button
                  key={em.id}
                  type="button"
                  aria-label={em.id}
                  aria-pressed={activeEmote === em.id}
                  onClick={() => handleToggleEmote(em.id)}
                  className={`w-8 h-8 mland:w-7 mland:h-7 flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer outline-none select-none transition-opacity duration-150 active:opacity-55 ${
                    activeEmote && activeEmote !== em.id ? 'opacity-50' : 'opacity-100'
                  }`}
                >
                  <span aria-hidden="true" className="text-[21px] sm:text-[22px] mland:text-[18px] leading-none">
                    {em.glyph}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="relative z-20 flex flex-col gap-2.5 sm:gap-3 mland:gap-2 shrink-0 min-w-0 -mx-5 sm:-mx-6 mland:mx-0 mland:flex-1 mland:justify-center">
            <ScrollRow className="gap-2">
              {AVATAR_CATEGORIES.map((item) => {
                const on = item.id === activeCat;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => {
                      tapHaptic(8);
                      setActiveCat(item.id);
                      e.currentTarget.scrollIntoView({
                        behavior: 'smooth',
                        inline: 'nearest',
                        block: 'nearest'
                      });
                    }}
                    className={`jelly shrink-0 h-9 mland:h-8 px-3.5 mland:px-3 rounded-[13px] mland:rounded-[11px] text-[14px] mland:text-[13px] font-medium border-2 cursor-pointer ${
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

            <ScrollRow resetKey={activeCat} className="gap-2.5 mland:gap-2 min-h-[44px] mland:min-h-[38px]">
              {availableColors.length === 0
                ? Array.from({ length: 10 }, (_, idx) => (
                    <div
                      key={idx}
                      aria-hidden="true"
                      className="shrink-0 w-10 h-10 mland:w-8 mland:h-8 rounded-[13px] mland:rounded-[11px] bg-white/45 border-2 border-[#E3E7F0]/55 pointer-events-none"
                    />
                  ))
                : availableColors.map((hex) => {
                    const on = curSlot.c === hex;
                    const border = on
                      ? isDarkHex(hex)
                        ? 'border-[3px] border-[#1E88E5]'
                        : 'border-[3px] border-[#1E202B]'
                      : 'border-2 border-[#1E202B]/[0.10]';
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Color ${hex}`}
                        onClick={() => {
                          tapHaptic(8);
                          updateAvatar({ [cat.id]: { c: hex } });
                        }}
                        style={{ backgroundColor: hex }}
                        className={`jelly shrink-0 w-10 h-10 mland:w-8 mland:h-8 rounded-[13px] mland:rounded-[11px] cursor-pointer ${border}`}
                      />
                    );
                  })}
            </ScrollRow>

            <ScrollRow
              resetKey={activeCat}
              className="gap-2.5 mland:gap-2 min-h-[94px] sm:min-h-[100px] mland:min-h-[82px]"
            >
              {hidePresetsRow
                ? Array.from({ length: 8 }, (_, idx) => (
                    <div
                      key={idx}
                      aria-hidden="true"
                      className="shrink-0 w-[90px] h-[90px] sm:w-[96px] sm:h-[96px] mland:w-[78px] mland:h-[78px] rounded-[20px] mland:rounded-[16px] bg-white/45 border-2 border-[#E3E7F0]/55 pointer-events-none"
                    />
                  ))
                : styleIndices.map((idx) => {
                    const on = curSlot.s === idx;
                    const border = on
                      ? 'border-[2.5px] border-[#1E202B]'
                      : 'border-2 border-[#E3E7F0]';
                    const imgSrc = activeThumbs[idx];
                    return (
                      <button
                        key={idx}
                        type="button"
                        aria-label={idx === 0 ? 'None' : `${cat.label} style ${idx}`}
                        onClick={() => handleSelectStyle(idx)}
                        className={`jelly shrink-0 w-[90px] h-[90px] sm:w-[96px] sm:h-[96px] mland:w-[78px] mland:h-[78px] rounded-[20px] mland:rounded-[16px] p-0.5 overflow-hidden flex items-center justify-center cursor-pointer ${
                          idx === 0 || !imgSrc ? 'bg-white' : 'bg-[#E8ECF4]'
                        } ${border}`}
                      >
                        {idx === 0 ? (
                          <NoneIcon />
                        ) : imgSrc ? (
                          <img
                            src={imgSrc}
                            alt=""
                            draggable={false}
                            className="w-full h-full object-contain pointer-events-none select-none"
                          />
                        ) : null}
                      </button>
                    );
                  })}
            </ScrollRow>
          </section>
        </div>
      </PageShell>
    </div>
  );
}
