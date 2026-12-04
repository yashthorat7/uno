import { useId } from 'react';

export function UnoLogoHero({ onClick }) {
  const uid = useId().replace(/:/g, '');

  return (
    <section
      role="button"
      tabIndex={0}
      aria-label="Fullscreen"
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick?.()}
      className="relative z-10 flex-1 min-h-0 w-full overflow-visible flex items-center justify-center py-2 sm:py-4 mland:py-0 cursor-pointer outline-none active:scale-[0.985] transition-transform duration-100"
    >
      <svg
        className="w-full h-full max-w-[420px] sm:max-w-[540px] md:max-w-[620px] max-h-[38dvh] sm:max-h-[45dvh] mland:max-w-[380px] mland:max-h-[64dvh] overflow-visible scale-[1.4] mland:scale-[1.34]"
        viewBox="0 0 460 284"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="UNO"
      >
        <defs>
          <linearGradient id={`ug_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFF57A" />
            <stop offset="55%" stopColor="#FFE033" />
            <stop offset="100%" stopColor="#FFB800" />
          </linearGradient>
          <linearGradient id={`ur_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F44336" />
            <stop offset="100%" stopColor="#C62828" />
          </linearGradient>
          <clipPath id={`oc_${uid}`}>
            <ellipse cx="0" cy="0" rx="115" ry="65" />
          </clipPath>
          <clipPath id={`woc_${uid}`}>
            <ellipse cx="0" cy="0" rx="31" ry="52" transform="rotate(26)" />
          </clipPath>
          <g id={`cs_${uid}`}>
            <rect x="-50" y="-73" width="100" height="154" rx="13" fill="#1E202B" opacity=".12" />
            <rect
              x="-50"
              y="-77"
              width="100"
              height="154"
              rx="13"
              fill="#FFFFFF"
              stroke="#D7DCE8"
              strokeWidth="1.6"
            />
          </g>
          <g id={`sk_${uid}`} fill="none" strokeLinecap="round">
            <circle cx="0" cy="0" r="20" strokeWidth="7.5" />
            <line x1="-14" y1="14" x2="14" y2="-14" strokeWidth="7.5" />
          </g>
        </defs>

        <g>
          <g transform="translate(40 58)">
            <path
              className="pop"
              d="M0 -12 L3.6 -3.6 L12 0 L3.6 3.6 L0 12 L-3.6 3.6 L-12 0 L-3.6 -3.6Z"
              fill="#F7B500"
            />
          </g>
          <g transform="translate(110 34)">
            <circle
              className="pop"
              style={{ animationDelay: '-0.9s' }}
              cx="0"
              cy="0"
              r="4.5"
              fill="#E53935"
            />
          </g>
          <g transform="translate(350 32)">
            <path
              className="pop"
              style={{ animationDelay: '-1.5s' }}
              d="M0 -8.5 L2.6 -2.6 L8.5 0 L2.6 2.6 L0 8.5 L-2.6 2.6 L-8.5 0 L-2.6 -2.6Z"
              fill="#43A047"
            />
          </g>
          <g transform="translate(420 60)">
            <circle
              className="pop"
              style={{ animationDelay: '-1.2s' }}
              cx="0"
              cy="0"
              r="6"
              fill="#1E88E5"
            />
          </g>
          <g transform="translate(46 226)">
            <circle
              className="pop"
              style={{ animationDelay: '-1.9s' }}
              cx="0"
              cy="0"
              r="5.5"
              fill="#E53935"
            />
          </g>
          <g transform="translate(100 256)">
            <path
              className="pop"
              style={{ animationDelay: '-0.4s' }}
              d="M-8 3 L4 -2 M-4 10 L7 7"
              stroke="#1E88E5"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </g>
          <g transform="translate(414 222)">
            <path
              className="pop"
              style={{ animationDelay: '-0.6s' }}
              d="M-8 0 L5 -5 M-4 9 L9 5"
              stroke="#43A047"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          </g>
          <g transform="translate(364 254)">
            <path
              className="pop"
              style={{ animationDelay: '-2.1s' }}
              d="M0 -9 L2.8 -2.8 L9 0 L2.8 2.8 L0 9 L-2.8 2.8 L-9 0 L-2.8 -2.8Z"
              fill="#F7B500"
            />
          </g>
        </g>

        <g transform="translate(118 138) rotate(-25)">
          <g className="fan-l1">
            <g transform="scale(0.8)" className="uno-font">
              <use href={`#cs_${uid}`} />
              <rect x="-43" y="-70" width="86" height="140" rx="8.5" fill="#1E88E5" />
              <ellipse
                cx="0"
                cy="0"
                rx="31"
                ry="52"
                transform="rotate(26)"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="5.5"
              />
              <g fontWeight="900" fontStyle="italic" textAnchor="middle">
                <text x="2.5" y="25" fontSize="66" fill="#1E202B">
                  7
                </text>
                <text
                  x="-0.5"
                  y="21"
                  fontSize="66"
                  fill="#FFFFFF"
                  stroke="#1E202B"
                  strokeWidth="3.2"
                  paintOrder="stroke"
                >
                  7
                </text>
              </g>
              <g fontWeight="900" fontStyle="italic" fontSize="22">
                <text x="-36.5" y="-44.5" fill="#1E202B">
                  7
                </text>
                <text x="-38" y="-46" fill="#FFFFFF">
                  7
                </text>
              </g>
              <g transform="rotate(180)" fontWeight="900" fontStyle="italic" fontSize="22">
                <text x="-36.5" y="-44.5" fill="#1E202B">
                  7
                </text>
                <text x="-38" y="-46" fill="#FFFFFF">
                  7
                </text>
              </g>
            </g>
          </g>
        </g>

        <g transform="translate(184 98) rotate(-10)">
          <g className="fan-l2">
            <g transform="scale(0.82)">
              <use href={`#cs_${uid}`} />
              <rect x="-43" y="-70" width="86" height="140" rx="8.5" fill="#F7B500" />
              <ellipse
                cx="0"
                cy="0"
                rx="31"
                ry="52"
                transform="rotate(26)"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="5.5"
              />
              <use href={`#sk_${uid}`} transform="translate(2.5 3.5)" stroke="#1E202B" />
              <use href={`#sk_${uid}`} stroke="#FFFFFF" />
              <use
                href={`#sk_${uid}`}
                transform="translate(-31.5 -53.5) scale(0.36)"
                stroke="#1E202B"
              />
              <use
                href={`#sk_${uid}`}
                transform="translate(-32.5 -54.5) scale(0.36)"
                stroke="#FFFFFF"
              />
              <use
                href={`#sk_${uid}`}
                transform="translate(33.5 55.5) scale(0.36)"
                stroke="#1E202B"
              />
              <use
                href={`#sk_${uid}`}
                transform="translate(32.5 54.5) scale(0.36)"
                stroke="#FFFFFF"
              />
            </g>
          </g>
        </g>

        <g transform="translate(276 98) rotate(10)">
          <g className="fan-r1">
            <g transform="scale(0.82)" className="uno-font">
              <use href={`#cs_${uid}`} />
              <rect x="-43" y="-70" width="86" height="140" rx="8.5" fill="#43A047" />
              <ellipse
                cx="0"
                cy="0"
                rx="31"
                ry="52"
                transform="rotate(26)"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="5.5"
              />
              <g transform="translate(-9 8) rotate(-10)">
                <rect x="-11" y="-17" width="24" height="36" rx="4.5" fill="#1E202B" />
                <rect
                  x="-13"
                  y="-19"
                  width="24"
                  height="36"
                  rx="4.5"
                  fill="#FFFFFF"
                  stroke="#1E202B"
                  strokeWidth="2"
                />
                <rect x="-9.5" y="-15.5" width="17" height="29" rx="2.5" fill="#43A047" />
              </g>
              <g transform="translate(9 -7) rotate(10)">
                <rect x="-11" y="-17" width="24" height="36" rx="4.5" fill="#1E202B" />
                <rect
                  x="-13"
                  y="-19"
                  width="24"
                  height="36"
                  rx="4.5"
                  fill="#FFFFFF"
                  stroke="#1E202B"
                  strokeWidth="2"
                />
                <rect x="-9.5" y="-15.5" width="17" height="29" rx="2.5" fill="#43A047" />
              </g>
              <g fontWeight="900" fontStyle="italic" fontSize="20" letterSpacing="-1">
                <text x="-38.5" y="-45.5" fill="#1E202B">
                  +2
                </text>
                <text x="-40" y="-47" fill="#FFFFFF">
                  +2
                </text>
              </g>
              <g
                transform="rotate(180)"
                fontWeight="900"
                fontStyle="italic"
                fontSize="20"
                letterSpacing="-1"
              >
                <text x="-38.5" y="-45.5" fill="#1E202B">
                  +2
                </text>
                <text x="-40" y="-47" fill="#FFFFFF">
                  +2
                </text>
              </g>
            </g>
          </g>
        </g>

        <g transform="translate(342 138) rotate(25)">
          <g className="fan-r2">
            <g transform="scale(0.8)">
              <use href={`#cs_${uid}`} />
              <rect x="-43" y="-70" width="86" height="140" rx="8.5" fill="#1B1D29" />
              <g clipPath={`url(#woc_${uid})`}>
                <rect x="-60" y="-70" width="60" height="70" fill="#E53935" />
                <rect x="0" y="-70" width="60" height="70" fill="#1E88E5" />
                <rect x="-60" y="0" width="60" height="70" fill="#F7B500" />
                <rect x="0" y="0" width="60" height="70" fill="#43A047" />
              </g>
              <ellipse
                cx="0"
                cy="0"
                rx="31"
                ry="52"
                transform="rotate(26)"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="4.5"
              />
              <g transform="translate(-31 -54) scale(0.24)">
                <g clipPath={`url(#woc_${uid})`}>
                  <rect x="-60" y="-70" width="60" height="70" fill="#E53935" />
                  <rect x="0" y="-70" width="60" height="70" fill="#1E88E5" />
                  <rect x="-60" y="0" width="60" height="70" fill="#F7B500" />
                  <rect x="0" y="0" width="60" height="70" fill="#43A047" />
                </g>
                <ellipse
                  cx="0"
                  cy="0"
                  rx="31"
                  ry="52"
                  transform="rotate(26)"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="10"
                />
              </g>
              <g transform="translate(31 54) scale(0.24)">
                <g clipPath={`url(#woc_${uid})`}>
                  <rect x="-60" y="-70" width="60" height="70" fill="#E53935" />
                  <rect x="0" y="-70" width="60" height="70" fill="#1E88E5" />
                  <rect x="-60" y="0" width="60" height="70" fill="#F7B500" />
                  <rect x="0" y="0" width="60" height="70" fill="#43A047" />
                </g>
                <ellipse
                  cx="0"
                  cy="0"
                  rx="31"
                  ry="52"
                  transform="rotate(26)"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="10"
                />
              </g>
            </g>
          </g>
        </g>

        <g transform="translate(230 162) rotate(-8)">
          <g className="emblem">
            <ellipse cx="0" cy="10" rx="126" ry="74" fill="#1E202B" opacity=".16" />
            <ellipse cx="0" cy="0" rx="126" ry="74" fill="#1E202B" />
            <ellipse
              cx="0"
              cy="0"
              rx="118"
              ry="67"
              fill={`url(#ur_${uid})`}
              stroke="#FFFFFF"
              strokeWidth="5.5"
            />
            <g clipPath={`url(#oc_${uid})`}>
              <rect className="sheen" x="-30" y="-85" width="52" height="170" fill="#FFFFFF" />
            </g>
            <path
              d="M-86 -25 A98 52 0 0 1 58 -48"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4.8"
              strokeLinecap="round"
              opacity=".28"
            />
            <g
              className="uno-font"
              textAnchor="middle"
              fontSize="92"
              fontWeight="900"
              fontStyle="italic"
              letterSpacing="-5"
            >
              <text
                x="1.5"
                y="38"
                fill="#1E202B"
                stroke="#1E202B"
                strokeWidth="15.5"
                strokeLinejoin="round"
              >
                UNO
              </text>
              <text
                x="-2"
                y="31"
                fill={`url(#ug_${uid})`}
                stroke="#1E202B"
                strokeWidth="10"
                paintOrder="stroke"
                strokeLinejoin="round"
              >
                UNO
              </text>
            </g>
          </g>
        </g>
      </svg>
    </section>
  );
}
