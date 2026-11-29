import { useId } from 'react';
import { UNO_HEX } from '@uno/shared';

export function MiniUnoCard({ item }) {
  const uid = useId().replace(/:/g, '');
  const action = item?.action;
  const val = String(item?.value ?? '');
  const colorHex = UNO_HEX[item?.color] || '#E53935';

  if (action === 'drew' || action === 'timeout' || action === 'penalty' || action === 'caught') {
    const count = Math.max(1, Number.parseInt(val.replace('+', ''), 10) || 1);
    if (count <= 1) {
      return (
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[14px] font-medium text-white/75 tabular-nums">+1</span>
          <svg className="w-[34px] h-[48px] shrink-0" viewBox="0 0 36 52">
            <rect x="1.5" y="1.5" width="33" height="49" rx="6" fill="#FFFFFF" />
            <rect x="3.5" y="3.5" width="29" height="45" rx="4" fill="#1B1D29" />
            <ellipse
              cx="18"
              cy="26"
              rx="12"
              ry="7.8"
              transform="rotate(-24 18 26)"
              fill="#E53935"
              stroke="#FFFFFF"
              strokeWidth="1.2"
            />
            <text
              x="18"
              y="29"
              textAnchor="middle"
              className="uno-font"
              fontSize="8.8"
              fontWeight="900"
              fontStyle="italic"
              fill="#FFE047"
              stroke="#1E202B"
              strokeWidth="1.4"
              paintOrder="stroke"
            >
              UNO
            </text>
          </svg>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[14px] font-medium text-[#F7B500] tabular-nums">+{count}</span>
        <svg className="w-[42px] h-[48px] shrink-0" viewBox="0 0 46 52">
          <g transform="translate(2 2) rotate(-9 16 26)">
            <rect x="1" y="2" width="28" height="43" rx="5" fill="#FFFFFF" />
            <rect x="3" y="4" width="24" height="39" rx="3.5" fill="#1B1D29" />
          </g>
          <g transform="translate(11 1) rotate(5 16 26)">
            <rect x="1" y="2" width="29" height="44" rx="5.5" fill="#FFFFFF" />
            <rect x="3" y="4" width="25" height="40" rx="3.8" fill="#1B1D29" />
            <ellipse
              cx="15.5"
              cy="24"
              rx="10.2"
              ry="6.8"
              transform="rotate(-24 15.5 24)"
              fill="#E53935"
              stroke="#FFFFFF"
              strokeWidth="1.1"
            />
            <text
              x="15.5"
              y="26.8"
              textAnchor="middle"
              className="uno-font"
              fontSize="7.6"
              fontWeight="900"
              fontStyle="italic"
              fill="#FFE047"
              stroke="#1E202B"
              strokeWidth="1.2"
              paintOrder="stroke"
            >
              UNO
            </text>
          </g>
        </svg>
      </div>
    );
  }

  if (action === 'passed') {
    return (
      <span className="px-2.5 py-1 rounded-[9px] bg-white/[0.08] text-[12px] font-medium text-white/65 shrink-0">
        Pass
      </span>
    );
  }

  const penaltyLabel =
    item?.penalty != null && item.penalty !== ''
      ? String(item.penalty).startsWith('+')
        ? String(item.penalty)
        : `+${item.penalty}`
      : '+2';

  const wrapWrong = (svg) =>
    action === 'wrong' ? (
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[14px] font-medium text-[#FF6B6B] tabular-nums">{penaltyLabel}</span>
        {svg}
      </div>
    ) : (
      svg
    );

  if (val === 'wild' || val === 'wild4') {
    return wrapWrong(
      <svg className="w-[34px] h-[48px] shrink-0" viewBox="0 0 36 52">
        <defs>
          <clipPath id={`wc_${uid}`}>
            <ellipse cx="18" cy="26" rx="10.5" ry="17.5" transform="rotate(24 18 26)" />
          </clipPath>
        </defs>
        <rect x="1.5" y="1.5" width="33" height="49" rx="6" fill="#FFFFFF" />
        <rect x="3.5" y="3.5" width="29" height="45" rx="4" fill="#1B1D29" />
        <g clipPath={`url(#wc_${uid})`}>
          <rect x="0" y="0" width="18" height="26" fill="#E53935" />
          <rect x="18" y="0" width="18" height="26" fill="#1E88E5" />
          <rect x="0" y="26" width="18" height="26" fill="#F7B500" />
          <rect x="18" y="26" width="18" height="26" fill="#43A047" />
        </g>
        <ellipse
          cx="18"
          cy="26"
          rx="10.5"
          ry="17.5"
          transform="rotate(24 18 26)"
          fill="none"
          stroke={item?.color && item.color !== 'wild' ? colorHex : '#FFFFFF'}
          strokeWidth="2"
        />
        {val === 'wild4' && (
          <text
            x="17.6"
            y="31"
            textAnchor="middle"
            className="uno-font"
            fontSize="13.5"
            fontWeight="900"
            fontStyle="italic"
            fill="#FFFFFF"
            stroke="#1E202B"
            strokeWidth="2.4"
            paintOrder="stroke"
          >
            +4
          </text>
        )}
      </svg>
    );
  }

  return wrapWrong(
    <svg className="w-[34px] h-[48px] shrink-0" viewBox="0 0 36 52">
      <rect x="1.5" y="1.5" width="33" height="49" rx="6" fill="#FFFFFF" />
      <rect x="3.5" y="3.5" width="29" height="45" rx="4" fill={colorHex} />
      <ellipse
        cx="18"
        cy="26"
        rx="10.5"
        ry="17.5"
        transform="rotate(24 18 26)"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.72"
        strokeWidth="1.6"
      />
      {val === 'reverse' ? (
        <g
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12.5 22.5h11m-3.2-3.2 3.2 3.2-3.2 3.2" />
          <path d="M23.5 29.5h-11m3.2-3.2-3.2 3.2 3.2 3.2" />
        </g>
      ) : val === 'skip' ? (
        <g fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round">
          <circle cx="18" cy="26" r="6.5" />
          <line x1="13.4" y1="30.6" x2="22.6" y2="21.4" />
        </g>
      ) : (
        <text
          x="17.6"
          y="32.5"
          textAnchor="middle"
          className="uno-font"
          fontSize={val.length > 1 ? '15.5' : '20'}
          fontWeight="900"
          fontStyle="italic"
          fill="#FFFFFF"
          stroke="#1E202B"
          strokeWidth="2.2"
          paintOrder="stroke"
        >
          {val}
        </text>
      )}
    </svg>
  );
}
