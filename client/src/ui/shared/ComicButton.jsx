const VARIANTS = {
  red: 'uno-red',
  yellow: 'uno-yellow',
  green: 'uno-green',
  blue: 'uno-blue',
  cream: 'uno-cream'
};

export function ComicButton({
  variant = 'cream',
  className = '',
  disabled = false,
  onClick,
  children,
  ...props
}) {
  function handleClick(e) {
    if (disabled) return;
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(8);
    }
    onClick?.(e);
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={handleClick}
      className={`uno-btn inline-flex cursor-pointer items-center justify-center rounded-2xl px-5 py-3.5 font-bold tracking-tight disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTS[variant] || VARIANTS.cream} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
