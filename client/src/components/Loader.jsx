import { useEffect, useState } from 'react';

const CARDS = [
  { color: '#E53935', delay: '0ms' },
  { color: '#F7B500', delay: '140ms' },
  { color: '#43A047', delay: '280ms' },
  { color: '#1E88E5', delay: '420ms' }
];

export function Loader({ delayMs = 0, compact = false, className = '' }) {
  const [visible, setVisible] = useState(delayMs <= 0);

  useEffect(() => {
    if (delayMs <= 0) return undefined;
    const t = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);

  return (
    <div
      role="status"
      aria-label="Loading"
      className={`bg-transparent flex items-center justify-center ${
        compact ? 'gap-1' : 'gap-2.5'
      } transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'} ${className}`}
    >
      {CARDS.map((card) => (
        <span
          key={card.color}
          className={`hop ${compact ? 'w-3 h-[18px] rounded-[4px]' : 'w-4 h-6 rounded-[5px]'}`}
          style={{ backgroundColor: card.color, animationDelay: card.delay }}
        />
      ))}
    </div>
  );
}
