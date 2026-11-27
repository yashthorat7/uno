const rawIcons = import.meta.glob('@/assets/svg/ui/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true
});

const ICONS = Object.fromEntries(
  Object.entries(rawIcons).map(([path, svg]) => [path.split('/').pop().replace('.svg', ''), svg])
);

export function Icon({ name, className = 'w-5 h-5' }) {
  const markup = ICONS[name];
  if (!markup) return null;
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
