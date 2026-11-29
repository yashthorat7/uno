import { useId } from 'react';

export function UnoSticker({ className = 'w-[90px] h-[39px]' }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg className={className} viewBox="0 0 112 50">
      <defs>
        <linearGradient id={`ur_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF4742" />
          <stop offset="100%" stopColor="#C62828" />
        </linearGradient>
        <linearGradient id={`ug_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF066" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>
      <g transform="rotate(-3.5 56 25)">
        <path
          d="M15 12 L33 9 L45 4 L58 9 L75 5 L84 12 L102 12 L96 24 L103 36 L87 40 L78 46 L61 41 L45 46 L33 40 L14 41 L18 29 L9 21 Z"
          fill="#FFFFFF"
          stroke="#FFFFFF"
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
        <path
          d="M15 12 L33 9 L45 4 L58 9 L75 5 L84 12 L102 12 L96 24 L103 36 L87 40 L78 46 L61 41 L45 46 L33 40 L14 41 L18 29 L9 21 Z"
          fill={`url(#ur_${uid})`}
          stroke="#1E202B"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <g fill="#7F1D1D" opacity="0.34">
          <circle cx="24" cy="34" r="1.6" />
          <circle cx="31" cy="36" r="1.3" />
          <circle cx="86" cy="33" r="1.6" />
          <circle cx="80" cy="37" r="1.3" />
        </g>
        <path
          d="M31 13 Q55 9 77 13"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.44"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <text
          x="57"
          y="33.5"
          textAnchor="middle"
          className="uno-font"
          fontSize="22.5"
          fontWeight="900"
          fontStyle="italic"
          letterSpacing="-1"
          fill="#1E202B"
          stroke="#1E202B"
          strokeWidth="4.6"
          strokeLinejoin="round"
        >
          UNO!
        </text>
        <text
          x="55.2"
          y="31.5"
          textAnchor="middle"
          className="uno-font"
          fontSize="22.5"
          fontWeight="900"
          fontStyle="italic"
          letterSpacing="-1"
          fill={`url(#ug_${uid})`}
          stroke="#1E202B"
          strokeWidth="2.8"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          UNO!
        </text>
        <path
          d="M99 5 L100.8 9 L105 10.8 L100.8 12.6 L99 16.5 L97.2 12.6 L93 10.8 L97.2 9 Z"
          fill="#FFE047"
          stroke="#1E202B"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export function CaughtSticker({ className = 'w-[90px] h-[39px]' }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg className={className} viewBox="0 0 112 50">
      <defs>
        <linearGradient id={`cy_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFEE58" />
          <stop offset="100%" stopColor="#FF9800" />
        </linearGradient>
      </defs>
      <g transform="rotate(2.5 56 25)">
        <path
          d="M9 12 L28 9 L38 4 L54 9 L71 4 L81 10 L103 8 L96 20 L106 30 L92 37 L96 46 L74 41 L58 47 L43 41 L22 46 L25 36 L7 31 L16 22 Z"
          fill="#FFFFFF"
          stroke="#FFFFFF"
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
        <path
          d="M9 12 L28 9 L38 4 L54 9 L71 4 L81 10 L103 8 L96 20 L106 30 L92 37 L96 46 L74 41 L58 47 L43 41 L22 46 L25 36 L7 31 L16 22 Z"
          fill={`url(#cy_${uid})`}
          stroke="#1E202B"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="M18 17 L93 14 L95 34 L19 37 Z" fill="#FFF9C4" opacity="0.54" />
        <text
          x="57"
          y="32"
          textAnchor="middle"
          className="uno-font"
          fontSize="16"
          fontWeight="900"
          fontStyle="italic"
          letterSpacing="-0.5"
          fill="#1E202B"
          stroke="#1E202B"
          strokeWidth="4"
          strokeLinejoin="round"
        >
          CAUGHT!
        </text>
        <text
          x="55.5"
          y="30.2"
          textAnchor="middle"
          className="uno-font"
          fontSize="16"
          fontWeight="900"
          fontStyle="italic"
          letterSpacing="-0.5"
          fill="#E53935"
          stroke="#FFFFFF"
          strokeWidth="2"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          CAUGHT!
        </text>
      </g>
    </svg>
  );
}

export function TwinSticker({ className = 'w-[90px] h-[39px]' }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg className={className} viewBox="0 0 112 50">
      <defs>
        <linearGradient id={`tb_${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#29B6F6" />
          <stop offset="100%" stopColor="#0288D1" />
        </linearGradient>
        <linearGradient id={`tf_${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#42A5F5" />
          <stop offset="100%" stopColor="#1565C0" />
        </linearGradient>
      </defs>
      <g stroke="#FFFFFF" strokeWidth="5.5" strokeLinejoin="round">
        <rect
          x="13"
          y="6"
          width="74"
          height="30"
          rx="9"
          transform="rotate(-8 50 21)"
          fill="#FFFFFF"
        />
        <rect
          x="24"
          y="13"
          width="75"
          height="30"
          rx="9"
          transform="rotate(4.5 61 28)"
          fill="#FFFFFF"
        />
      </g>
      <g transform="rotate(-8 50 21)">
        <rect
          x="13"
          y="6"
          width="74"
          height="30"
          rx="9"
          fill={`url(#tb_${uid})`}
          stroke="#1E202B"
          strokeWidth="2.3"
        />
        <path
          d="M21 12 H54"
          stroke="#FFFFFF"
          strokeOpacity="0.44"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </g>
      <g transform="rotate(4.5 61 28)">
        <rect
          x="24"
          y="13"
          width="75"
          height="30"
          rx="9"
          fill={`url(#tf_${uid})`}
          stroke="#1E202B"
          strokeWidth="2.3"
        />
        <g fill="#0D47A1" opacity="0.38">
          <circle cx="33" cy="36" r="1.4" />
          <circle cx="39" cy="38" r="1.2" />
          <circle cx="90" cy="20" r="1.4" />
        </g>
      </g>
      <g transform="rotate(-2 57 28)">
        <text
          x="59"
          y="35"
          textAnchor="middle"
          className="uno-font"
          fontSize="20.5"
          fontWeight="900"
          fontStyle="italic"
          letterSpacing="-0.5"
          fill="#1E202B"
          stroke="#1E202B"
          strokeWidth="4.4"
          strokeLinejoin="round"
        >
          TWIN
        </text>
        <text
          x="57.2"
          y="33"
          textAnchor="middle"
          className="uno-font"
          fontSize="20.5"
          fontWeight="900"
          fontStyle="italic"
          letterSpacing="-0.5"
          fill="#FFFFFF"
          stroke="#1E202B"
          strokeWidth="2.6"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          TWIN
        </text>
      </g>
      <path
        d="M95 4 L90.5 11.5 L95 11.5 L92.5 18.5 L101 10 L96.5 10 Z"
        fill="#FFE047"
        stroke="#1E202B"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
