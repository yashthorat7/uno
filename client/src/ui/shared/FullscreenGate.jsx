import { useEffect, useState } from 'react';
import {
  isFullscreen,
  isIosSafari,
  isStandalonePwa,
  requestGameFullscreen,
  subscribeFullscreen
} from '@/utils/fullscreen.js';

export function FullscreenGate() {
  const [full, setFull] = useState(() => isFullscreen());
  const [iosNeedsInstall, setIosNeedsInstall] = useState(() => isIosSafari() && !isStandalonePwa());

  useEffect(() => {
    const sync = () => {
      setFull(isFullscreen());
      setIosNeedsInstall(isIosSafari() && !isStandalonePwa());
    };
    return subscribeFullscreen(sync);
  }, []);

  if (full) return null;

  if (iosNeedsInstall) {
    return (
      <button
        type="button"
        onClick={() => setIosNeedsInstall(false)}
        className="uno-pill fixed top-3 right-3 z-40 cursor-pointer rounded-full px-4 py-2 text-xs font-bold text-[#1D1D1F]"
      >
        Add to Home Screen
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={requestGameFullscreen}
      className="uno-pill fixed top-3 right-3 z-40 cursor-pointer rounded-full px-4 py-2 text-xs font-bold text-[#1D1D1F]"
    >
      Fullscreen
    </button>
  );
}
