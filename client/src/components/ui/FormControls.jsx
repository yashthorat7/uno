import { useRef, useState } from 'react';
import { LockIcon } from '@/components/icons/index.js';

export function SettingCard({
  label,
  rightSlot = null,
  locked = false,
  compact = false,
  className = '',
  children
}) {
  return (
    <div
      aria-disabled={locked || undefined}
      className={`flex flex-col gap-2 mland:gap-1.5 border-2 border-[#E3E7F0] ${
        compact ? 'px-3.5 py-3 rounded-[16px]' : 'px-4 py-3.5 mland:px-3.5 mland:py-2.5 rounded-[18px]'
      } ${locked ? 'bg-[#F9FAFD] cursor-not-allowed' : 'bg-white'} ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`font-medium text-[16px] leading-snug ${
            locked ? 'text-[#1E202B]/65' : 'text-[#1E202B]'
          }`}
        >
          {label}
        </span>
        <div className="flex items-center gap-2">
          {rightSlot}
          {locked && <LockIcon className="w-4 h-4 text-[#1E202B]/40 shrink-0" />}
        </div>
      </div>
      {children}
    </div>
  );
}

export function SegmentedControl({
  options,
  value,
  onChange,
  disabled = false,
  scrubbable = false,
  tabular = false,
  compact = false,
  className = '',
  ariaLabel
}) {
  const trackRef = useRef(null);
  const dragStartRef = useRef(null);
  const [scrubbing, setScrubbing] = useState(false);

  const count = options.length;
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  function pickFromX(clientX) {
    if (disabled || !trackRef.current) return;
    const r = trackRef.current.getBoundingClientRect();
    if (!r.width) return;
    const ratio = Math.min(0.999, Math.max(0, (clientX - r.left) / r.width));
    const idx = Math.floor(ratio * count);
    const opt = options[idx];
    if (opt && !opt.disabled && opt.value !== value) onChange(opt.value);
  }

  return (
    <div
      ref={trackRef}
      aria-label={ariaLabel}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      onPointerDown={(e) => {
        if (!scrubbable || disabled) return;
        dragStartRef.current = { pointerId: e.pointerId, x: e.clientX, active: false };
      }}
      onPointerMove={(e) => {
        const drag = dragStartRef.current;
        if (!scrubbable || disabled || !drag || drag.pointerId !== e.pointerId) return;
        if (!drag.active && Math.abs(e.clientX - drag.x) > 4) {
          drag.active = true;
          setScrubbing(true);
          trackRef.current?.setPointerCapture?.(e.pointerId);
        }
        if (drag.active) pickFromX(e.clientX);
      }}
      onPointerUp={() => {
        dragStartRef.current = null;
        if (scrubbing) setScrubbing(false);
      }}
      onPointerCancel={() => {
        dragStartRef.current = null;
        if (scrubbing) setScrubbing(false);
      }}
      onWheel={(e) => {
        if (!scrubbable || disabled) return;
        e.preventDefault();
        const dir = e.deltaY > 0 || e.deltaX > 0 ? 1 : -1;
        const next = options[Math.max(0, Math.min(count - 1, activeIdx + dir))];
        if (next && !next.disabled && next.value !== value) onChange(next.value);
      }}
      className={`relative grid p-1 rounded-[12px] bg-[#F2F4F9] ${
        scrubbable ? 'touch-none' : ''
      } ${scrubbing ? 'scrubbing' : ''} ${disabled ? 'pointer-events-none opacity-70' : ''} ${className}`}
    >
      <span
        aria-hidden="true"
        style={{
          width: `calc((100% - 8px) / ${count})`,
          transform: `translate3d(${activeIdx * 100}%,0,0)`
        }}
        className="seg-thumb pointer-events-none absolute top-1 bottom-1 left-1 rounded-[9px] bg-[#43A047]"
      />
      {options.map((opt, idx) => {
        const on = idx === activeIdx;
        return (
          <button
            key={String(opt.value)}
            type="button"
            disabled={disabled || opt.disabled}
            onClick={() => !disabled && !opt.disabled && onChange(opt.value)}
            className={`relative z-10 rounded-[9px] font-medium outline-none transition-colors duration-150 ${
              compact ? 'h-8 px-2 text-[12.5px] whitespace-nowrap' : 'h-9 text-[14px]'
            } ${
              opt.disabled ? 'cursor-not-allowed' : 'cursor-pointer'
            } ${tabular ? 'tabular-nums' : ''} ${
              on ? 'text-white' : opt.disabled ? 'text-[#1E202B]/22' : 'text-[#1E202B]/55'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function SliderControl({
  min = 3,
  max = 15,
  value,
  ticks = [3, 6, 9, 12, 15],
  onChange,
  disabled = false
}) {
  const trackRef = useRef(null);
  const [scrubbing, setScrubbing] = useState(false);

  const pct = ((value - min) / (max - min)) * 100;

  function pickFromX(clientX) {
    if (disabled || !trackRef.current) return;
    const r = trackRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const next = Math.round(ratio * (max - min)) + min;
    if (next !== value) onChange(next);
  }

  return (
    <div
      className={`flex flex-col gap-1 ${scrubbing ? 'scrubbing' : ''} ${disabled ? 'opacity-65 pointer-events-none' : ''}`}
    >
      <div
        ref={trackRef}
        onPointerDown={(e) => {
          if (disabled) return;
          setScrubbing(true);
          trackRef.current?.setPointerCapture?.(e.pointerId);
          pickFromX(e.clientX);
        }}
        onPointerMove={(e) => scrubbing && pickFromX(e.clientX)}
        onPointerUp={() => setScrubbing(false)}
        onPointerCancel={() => setScrubbing(false)}
        className="relative h-8 flex items-center cursor-pointer touch-none"
      >
        <div className="w-full h-2.5 rounded-full bg-[#F2F4F9] overflow-hidden">
          <div
            style={{ width: `${pct}%` }}
            className="slider-fill h-full rounded-full bg-[#43A047] transition-[width] duration-150"
          />
        </div>
        <div
          style={{ left: `${pct}%` }}
          className="slider-knob absolute w-6 h-6 -ml-3 rounded-full bg-white border-[2.5px] border-[#43A047] shadow-[0_2px_6px_rgba(30,32,43,0.14)] pointer-events-none transition-[left] duration-150"
        />
      </div>

      <div className="flex justify-between px-0.5 text-[14px] text-[#1E202B]/45 tabular-nums leading-none">
        {ticks.map((tick) => (
          <button
            key={tick}
            type="button"
            disabled={disabled}
            onClick={() => onChange(tick)}
            className="outline-none py-0.5 cursor-pointer"
          >
            {tick}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ToggleSwitch({
  label,
  checked,
  onChange,
  disabled = false,
  locked = false,
  compact = false,
  className = ''
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`flex items-center justify-between border-2 border-[#E3E7F0] text-left outline-none transition-transform ${
        compact ? 'px-3.5 py-3 rounded-[16px]' : 'px-4 py-3.5 mland:px-3.5 mland:py-2.5 rounded-[18px]'
      } ${
        disabled
          ? 'bg-[#F9FAFD] opacity-75 cursor-not-allowed'
          : 'bg-white cursor-pointer active:scale-[0.99]'
      } ${className}`}
    >
      <span
        className={`font-medium text-[16px] leading-snug ${
          locked ? 'text-[#1E202B]/65' : 'text-[#1E202B]'
        }`}
      >
        {label}
      </span>
      <span className="flex items-center gap-2">
        {locked && <LockIcon className="w-4 h-4 text-[#1E202B]/40 shrink-0" />}
        <span
          className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors duration-200 ${
            checked ? 'bg-[#43A047]' : 'bg-[#E3E7F0]'
          }`}
        >
          <span
            style={{ transform: checked ? 'translate3d(20px,0,0)' : 'translate3d(0,0,0)' }}
            className="switch-knob w-5 h-5 rounded-full bg-white"
          />
        </span>
      </span>
    </button>
  );
}
