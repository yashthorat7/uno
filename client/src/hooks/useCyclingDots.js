import { useEffect, useState } from 'react';

export function useCyclingDots(active) {
  const [dots, setDots] = useState(0);

  useEffect(() => {
    if (!active) {
      setDots(0);
      return undefined;
    }
    setDots(1);
    const id = setInterval(() => {
      setDots((d) => (d + 1) % 4);
    }, 350);
    return () => clearInterval(id);
  }, [active]);

  return dots;
}
