import { useEffect, useRef } from 'react';

const RIPPLE_STEP = 96;
const RIPPLE_SPEED = 26;
const MAX_RIPPLES = 16;

export function LobbyBackdrop({ theme, origin }) {
  const circlesRef = useRef([]);

  useEffect(() => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;

    function update(now = 0) {
      const { cx, cy, maxR } = origin;
      const count = Math.min(MAX_RIPPLES, Math.max(4, Math.ceil(maxR / RIPPLE_STEP)));
      const span = count * RIPPLE_STEP;
      const shift = reduceMotion ? 0 : ((now * 0.001) * RIPPLE_SPEED) % RIPPLE_STEP;

      for (let i = 0; i < MAX_RIPPLES; i++) {
        const el = circlesRef.current[i];
        if (!el) continue;
        el.setAttribute('cx', cx.toFixed(1));
        el.setAttribute('cy', cy.toFixed(1));
        if (i >= count) {
          el.setAttribute('opacity', '0');
          continue;
        }
        const rad = (i * RIPPLE_STEP + shift) % span;
        let op = 1;
        if (rad < 58) op = Math.max(0, (rad - 18) / 40);
        else if (rad > maxR * 0.72) op = Math.max(0, 1 - (rad - maxR * 0.72) / (maxR * 0.28));
        el.setAttribute('r', rad.toFixed(1));
        el.setAttribute('opacity', op.toFixed(3));
      }

      if (!reduceMotion && !document.hidden) {
        rafId = requestAnimationFrame(update);
      }
    }

    function onVisibility() {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!reduceMotion && !rafId) {
        rafId = requestAnimationFrame(update);
      }
    }

    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [origin]);

  const maskGradient = `radial-gradient(circle at ${origin.cx.toFixed(1)}px ${origin.cy.toFixed(1)}px, transparent 26%, rgba(0, 0, 0, 0.32) 58%, #000 94%)`;

  return (
    <div
      className="fixed inset-0 overflow-hidden pointer-events-none"
      style={{ background: `linear-gradient(180deg, ${theme.top} 0%, ${theme.bot} 100%)` }}
      aria-hidden="true"
    >
      <div
        className="comic-rays absolute w-[195vmax] h-[195vmax]"
        style={{
          left: `${origin.cx}px`,
          top: `${origin.cy}px`,
          background: `repeating-conic-gradient(from 0deg, ${theme.ray} 0deg 15deg, transparent 15deg 30deg)`
        }}
      />

      <div
        className="absolute w-[min(82vw,520px)] h-[min(82vw,520px)] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          left: `${origin.cx}px`,
          top: `${origin.cy}px`,
          background:
            'radial-gradient(circle, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.015) 48%, transparent 72%)'
        }}
      />

      <svg className="absolute inset-0 w-full h-full">
        {Array.from({ length: MAX_RIPPLES }, (_, idx) => (
          <circle
            key={idx}
            ref={(node) => {
              circlesRef.current[idx] = node;
            }}
            fill="none"
            stroke={theme.ripple}
            strokeWidth={4}
            opacity={0}
          />
        ))}
      </svg>

      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(${theme.dot} 2px, transparent 2px)`,
          backgroundSize: '16px 16px',
          WebkitMaskImage: maskGradient,
          maskImage: maskGradient
        }}
      />
    </div>
  );
}
