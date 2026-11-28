import { useId } from 'react';

export function PatternBackdrop({ variant = 'light' }) {
  const pid = useId().replace(/:/g, '');
  const dark = variant === 'dark';

  return (
    <div
      className={`fixed inset-0 pointer-events-none overflow-hidden ${
        dark ? 'bg-[#14151F]' : 'bg-[#F6F7FB]'
      }`}
      aria-hidden="true"
    >
      {!dark && (
        <div className="hidden md:block fixed inset-0 overflow-hidden">
          <div className="blob-a absolute -top-28 -left-36 w-[36vw] max-w-[540px] aspect-square rounded-full bg-[#E53935]/[0.075] blur-[90px]" />
          <div className="blob-b absolute -bottom-32 -left-24 w-[32vw] max-w-[460px] aspect-square rounded-full bg-[#F7B500]/[0.095] blur-[90px]" />
          <div className="blob-b absolute -top-24 -right-32 w-[34vw] max-w-[500px] aspect-square rounded-full bg-[#1E88E5]/[0.075] blur-[90px]" />
          <div className="blob-a absolute -bottom-36 -right-28 w-[34vw] max-w-[480px] aspect-square rounded-full bg-[#43A047]/[0.08] blur-[90px]" />
        </div>
      )}

      <div className="fixed inset-0 overflow-hidden fade-mask">
        <svg className="w-[calc(100%+180px)] h-[calc(100%+180px)] opacity-[0.04] drift">
          <defs>
            <pattern id={`uno_${pid}`} width="180" height="180" patternUnits="userSpaceOnUse">
              <g
                fill="none"
                stroke={dark ? '#FFFFFF' : '#1E202B'}
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <g transform="translate(38 42) rotate(-14)">
                  <rect x="-15" y="-22" width="30" height="44" rx="6" />
                  <ellipse cx="0" cy="0" rx="8" ry="15" transform="rotate(20)" />
                </g>
                <g transform="translate(132 46) rotate(12)">
                  <circle cx="0" cy="0" r="13" />
                  <line x1="-9" y1="9" x2="9" y2="-9" />
                </g>
                <g transform="translate(46 134) rotate(-8)">
                  <path d="M-11 -4 H9 M4 -9 L9 -4 L4 1 M11 5 H-9 M-4 0 L-9 5 L-4 10" />
                </g>
                <g transform="translate(134 134) rotate(14)">
                  <rect x="-13" y="-19" width="26" height="38" rx="5" />
                  <path d="M-4 0 H4 M0 -4 V4" />
                </g>
              </g>
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#uno_${pid})`} />
        </svg>
      </div>
    </div>
  );
}
