import { useId } from 'react';
import { UNO_HEX } from '@uno/shared';

function HalfCardFace({ color, value }) {
  const uid = useId().replace(/:/g, '');
  const val = String(value ?? '');
  const colorHex = UNO_HEX[color] || '#E53935';

  if (val === 'wild' || val === 'wild4') {
    return (
      <svg className="w-[34px] h-[24px] shrink-0 overflow-hidden" viewBox="0 0 36 25">
        <defs>
          <clipPath id={`hwc_${uid}`}>
            <ellipse cx="18" cy="14.5" rx="9.5" ry="11" transform="rotate(20 18 14.5)" />
          </clipPath>
        </defs>
        <rect x="0.5" y="0.5" width="35" height="30" rx="6" fill="#FFFFFF" />
        <rect x="2.5" y="2.5" width="31" height="28" rx="4" fill="#1B1D29" />
        <g clipPath={`url(#hwc_${uid})`}>
          <rect x="0" y="0" width="18" height="14.5" fill="#E53935" />
          <rect x="18" y="0" width="18" height="14.5" fill="#1E88E5" />
          <rect x="0" y="14.5" width="18" height="14.5" fill="#F7B500" />
          <rect x="18" y="14.5" width="18" height="14.5" fill="#43A047" />
        </g>
        <ellipse
          cx="18"
          cy="14.5"
          rx="9.5"
          ry="11"
          transform="rotate(20 18 14.5)"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.4"
        />
        {val === 'wild4' && (
          <text
            x="17.6"
            y="19"
            textAnchor="middle"
            className="uno-font"
            fontSize="12.5"
            fontWeight="900"
            fontStyle="italic"
            fill="#FFFFFF"
            stroke="#1E202B"
            strokeWidth="2.2"
            paintOrder="stroke"
          >
            +4
          </text>
        )}
        <line x1="0" y1="24.6" x2="36" y2="24.6" stroke="#000000" strokeOpacity="0.2" strokeWidth="0.8" />
      </svg>
    );
  }

  return (
    <svg className="w-[34px] h-[24px] shrink-0 overflow-hidden" viewBox="0 0 36 25">
      <rect x="0.5" y="0.5" width="35" height="30" rx="6" fill="#FFFFFF" />
      <rect x="2.5" y="2.5" width="31" height="28" rx="4" fill={colorHex} />
      <ellipse
        cx="18"
        cy="21"
        rx="11.5"
        ry="14.5"
        transform="rotate(22 18 21)"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.68"
        strokeWidth="1.4"
      />
      {val === 'reverse' ? (
        <g
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12.5 11h11m-2.8-2.8 2.8 2.8-2.8 2.8" />
          <path d="M23.5 17h-11m2.8-2.8-2.8 2.8 2.8 2.8" />
        </g>
      ) : val === 'skip' ? (
        <g fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="18" cy="14" r="5.4" />
          <line x1="14.2" y1="17.8" x2="21.8" y2="10.2" />
        </g>
      ) : (
        <text
          x="17.5"
          y="20"
          textAnchor="middle"
          className="uno-font"
          fontSize={val.length > 1 ? '13.5' : '16.5'}
          fontWeight="900"
          fontStyle="italic"
          fill="#FFFFFF"
          stroke="#1E202B"
          strokeWidth="2.1"
          paintOrder="stroke"
        >
          {val}
        </text>
      )}
      <line x1="0" y1="24.6" x2="36" y2="24.6" stroke="#000000" strokeOpacity="0.18" strokeWidth="0.8" />
    </svg>
  );
}

function HalfCardBack({ multi = false }) {
  if (!multi) {
    return (
      <svg className="w-[34px] h-[24px] shrink-0 overflow-hidden" viewBox="0 0 36 25">
        <rect x="0.5" y="0.5" width="35" height="30" rx="6" fill="#FFFFFF" />
        <rect x="2.5" y="2.5" width="31" height="28" rx="4" fill="#1B1D29" />
        <ellipse
          cx="18"
          cy="14.5"
          rx="11"
          ry="6.6"
          transform="rotate(-18 18 14.5)"
          fill="#E53935"
          stroke="#FFFFFF"
          strokeWidth="1.1"
        />
        <text
          x="18"
          y="17.2"
          textAnchor="middle"
          className="uno-font"
          fontSize="8"
          fontWeight="900"
          fontStyle="italic"
          fill="#FFE047"
          stroke="#1E202B"
          strokeWidth="1.3"
          paintOrder="stroke"
        >
          UNO
        </text>
        <line x1="0" y1="24.6" x2="36" y2="24.6" stroke="#000000" strokeOpacity="0.2" strokeWidth="0.8" />
      </svg>
    );
  }

  return (
    <svg className="w-[40px] h-[24px] shrink-0 overflow-hidden" viewBox="0 0 44 25">
      <g transform="translate(1 2) rotate(-9 16 20)">
        <rect x="0.5" y="0.5" width="29" height="29" rx="5" fill="#FFFFFF" />
        <rect x="2.5" y="2.5" width="25" height="27" rx="3.5" fill="#1B1D29" />
      </g>
      <g transform="translate(10 0.5) rotate(4 16 20)">
        <rect x="0.5" y="0.5" width="30" height="29" rx="5.2" fill="#FFFFFF" />
        <rect x="2.5" y="2.5" width="26" height="27" rx="3.6" fill="#1B1D29" />
        <ellipse
          cx="15.5"
          cy="14"
          rx="10"
          ry="6"
          transform="rotate(-18 15.5 14)"
          fill="#E53935"
          stroke="#FFFFFF"
          strokeWidth="1"
        />
        <text
          x="15.5"
          y="16.5"
          textAnchor="middle"
          className="uno-font"
          fontSize="7.4"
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
      <line x1="0" y1="24.6" x2="44" y2="24.6" stroke="#000000" strokeOpacity="0.2" strokeWidth="0.8" />
    </svg>
  );
}

function ArrowSymbol() {
  return (
    <svg className="w-3.5 h-3.5 text-white/55 shrink-0" viewBox="0 0 16 16" fill="none">
      <path
        d="M3 8h9.5m-3-3 3 3-3 3"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function WrongSymbol() {
  return (
    <svg className="w-3.5 h-3.5 text-[#FF6B6B] shrink-0" viewBox="0 0 16 16" fill="none">
      <path
        d="M4.2 4.2l7.6 7.6m0-7.6-7.6 7.6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

const RANK_STYLE = {
  1: 'bg-[#FFE047]/20 text-[#FFE047] border-[#FFE047]/40',
  2: 'bg-white/15 text-white/90 border-white/30',
  3: 'bg-[#F59E0B]/20 text-[#FBBF24] border-[#F59E0B]/35'
};

export function MiniUnoCard({ item }) {
  const action = item?.action;
  const val = String(item?.value ?? '');

  if (action === 'win') {
    const rank = item.rank || 1;
    const tone = RANK_STYLE[rank] || 'bg-white/10 text-white/80 border-white/20';
    return (
      <span
        className={`mb-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[12px] font-bold tabular-nums shrink-0 ${tone}`}
      >
        <svg className="w-3 h-3" viewBox="0 0 16 16" fill="currentColor">
          <path d="M8 1.5l2.06 4.18 4.61.67-3.34 3.25.79 4.6L8 12.02l-4.12 2.18.79-4.6L1.33 6.35l4.61-.67L8 1.5Z" />
        </svg>
        #{rank}
      </span>
    );
  }

  if (action === 'passed') {
    return (
      <span className="mb-1.5 px-2.5 py-0.5 rounded-[8px] bg-white/[0.08] text-[12px] font-medium text-white/65 shrink-0">
        Pass
      </span>
    );
  }

  if (action === 'kicked' || action === 'left') {
    return (
      <span className="mb-1.5 inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.08] text-[11px] font-medium text-white/55 shrink-0">
        {action === 'kicked' ? 'Out' : 'Left'}
      </span>
    );
  }

  if (action === 'drew' || action === 'timeout' || action === 'penalty' || action === 'caught') {
    const count = Math.max(1, Number.parseInt(val.replace('+', ''), 10) || 1);
    const isPenalty = action === 'penalty' || action === 'caught';
    return (
      <div className="flex items-end gap-1.5 shrink-0">
        {action === 'caught' && (
          <span className="pb-1.5 text-[12px] font-bold text-[#FF6B6B] leading-none">!</span>
        )}
        <span
          className={`pb-1 text-[13px] font-semibold tabular-nums leading-none ${
            isPenalty ? 'text-[#FF6B6B]' : count > 1 ? 'text-[#F7B500]' : 'text-white/80'
          }`}
        >
          +{count}
        </span>
        <HalfCardBack multi={count > 1} />
      </div>
    );
  }

  if (action === 'wrong') {
    const rawPen = item?.penalty != null && item.penalty !== '' ? String(item.penalty) : '';
    const pen = rawPen ? (rawPen.startsWith('+') ? rawPen : `+${rawPen}`) : null;
    return (
      <div className="flex items-end gap-1.5 shrink-0">
        {pen && (
          <span className="pb-1 text-[13px] font-semibold tabular-nums leading-none text-[#FF6B6B]">
            {pen}
          </span>
        )}
        {item?.twinCount > 1 && (
          <span className="pb-1 text-[12px] font-bold text-white/75 tabular-nums leading-none">
            ×{item.twinCount}
          </span>
        )}
        <HalfCardFace color={item?.color} value={val} />
        <div className="pb-1">
          <WrongSymbol />
        </div>
      </div>
    );
  }

  if (val === 'wild' || val === 'wild4') {
    const pickedHex = item?.color && item.color !== 'wild' ? UNO_HEX[item.color] : null;
    return (
      <div className="flex items-end gap-1.5 shrink-0">
        <HalfCardFace color="wild" value={val} />
        {pickedHex && (
          <div className="pb-0.5 flex items-center gap-1.5">
            <ArrowSymbol />
            <span
              aria-label={item.color}
              style={{ backgroundColor: pickedHex }}
              className="w-[18px] h-[18px] rounded-full border-[1.5px] border-white/85 shrink-0"
            />
          </div>
        )}
      </div>
    );
  }

  if (action === 'twin' || item?.twinCount > 1) {
    return (
      <div className="flex items-end gap-1.5 shrink-0">
        <span className="pb-1 text-[12px] font-bold text-white/75 tabular-nums leading-none">
          ×{item?.twinCount || 2}
        </span>
        <HalfCardFace color={item?.color} value={val} />
      </div>
    );
  }

  return <HalfCardFace color={item?.color} value={val} />;
}
