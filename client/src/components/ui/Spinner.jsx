import { useEffect, useState } from 'react';

export function Spinner({ delayMs = 0, className = 'w-6 h-6 text-[#1E202B]/60' }) {
  const [visible, setVisible] = useState(delayMs <= 0);

  useEffect(() => {
    if (delayMs <= 0) return undefined;
    const t = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);

  return (
    <span
      role="status"
      aria-label="Loading"
      className={`inline-block rounded-full border-[2.5px] border-current border-t-transparent animate-spin transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0'
      } ${className}`}
    />
  );
}
