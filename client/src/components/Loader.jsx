import { useEffect, useState } from 'react';

const CARDS = [
  { color: '#E53935', delay: '0ms' },
  { color: '#F7B500', delay: '140ms' },
  { color: '#43A047', delay: '280ms' },
  { color: '#1E88E5', delay: '420ms' }
];

export function Loader({ delayMs = 0, className = '' }) {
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
      className={`bg-transparent flex items-center justify-center gap-3.5 transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0'
      } ${className}`}
    >
      {CARDS.map((card) => (
        <span
          key={card.color}
          className="hop w-5 h-7 rounded-[6px] border-2 border-white/90 shadow-[0_2px_8px_rgba(30,32,43,0.14)]"
          style={{ backgroundColor: card.color, animationDelay: card.delay }}
        />
      ))}
    </div>
  );
}
