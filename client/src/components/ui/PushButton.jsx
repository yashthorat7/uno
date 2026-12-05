import { useRef, useState } from 'react';
import { tapHaptic } from '@/utils/haptics.js';

const PALETTES = {
  red: { base: 'bg-[#B71C1C]', top: 'bg-[#E53935] text-white' },
  blue: { base: 'bg-[#1565C0]', top: 'bg-[#1E88E5] text-white' },
  green: { base: 'bg-[#2E7D32]', top: 'bg-[#43A047] text-white' },
  yellow: { base: 'bg-[#C68A00]', top: 'bg-[#F7B500] text-[#1E202B]' },
  gray: { base: 'bg-[#AEB6C4]', top: 'bg-[#D0D6E0] text-[#1E202B]/55' }
};

export function PushButton({
  color = 'blue',
  type = 'button',
  disabled = false,
  keepOpacity = false,
  immediate = false,
  onClick,
  shadowClass = '',
  className = 'w-full',
  topClassName = '',
  children,
  ...props
}) {
  const [pressed, setPressed] = useState(false);
  const downAtRef = useRef(0);
  const palette = PALETTES[color] || PALETTES.blue;

  function handlePointerDown() {
    if (disabled) return;
    downAtRef.current = performance.now();
    setPressed(true);
  }

  function release() {
    setPressed(false);
  }

  function handleClick(e) {
    if (disabled) {
      e.preventDefault();
      return;
    }
    tapHaptic(8);
    if (!onClick) return;
    const elapsed = downAtRef.current ? performance.now() - downAtRef.current : 70;
    const hold = immediate ? 0 : Math.max(0, 65 - elapsed);
    downAtRef.current = 0;
    if (hold > 10) {
      setPressed(true);
      setTimeout(() => {
        setPressed(false);
        onClick(e);
      }, hold);
    } else {
      setPressed(false);
      onClick(e);
    }
  }

  return (
    <button
      type={type}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onClick={handleClick}
      className={`push-btn ${
        disabled ? `${keepOpacity ? '' : 'opacity-50 '}pointer-events-none` : 'cursor-pointer'
      } ${pressed ? 'pressed' : ''} ${className}`}
      {...props}
    >
      <span className={`push-shadow ${shadowClass}`} />
      <span className={`push-base ${palette.base}`} />
      <span className={`push-top ${palette.top} ${topClassName}`}>{children}</span>
    </button>
  );
}
