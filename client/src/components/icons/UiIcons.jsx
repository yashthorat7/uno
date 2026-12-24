function SvgIcon({ viewBox = '0 0 24 24', strokeWidth = 2, className = 'w-5 h-5', children }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

const makePathIcon = (defaultClass, strokeWidth, d) =>
  function Icon({ className = defaultClass }) {
    return (
      <SvgIcon strokeWidth={strokeWidth} className={className}>
        <path d={d} />
      </SvgIcon>
    );
  };

export const ChevronLeftIcon = makePathIcon('w-6 h-6', 2, 'M15.75 19.5 8.25 12l7.5-7.5');
export const ChevronRightIcon = makePathIcon('w-6 h-6', 2, 'm8.25 4.5 7.5 7.5-7.5 7.5');
export const ChevronDownIcon = makePathIcon('w-3.5 h-3.5', 2.1, 'm19.5 8.25-7.5 7.5-7.5-7.5');
export const ResetIcon = makePathIcon(
  'w-5 h-5',
  1.9,
  'M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99'
);
export const InfoIcon = makePathIcon(
  'w-6 h-6',
  1.9,
  'm11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z'
);
export const ShareIcon = makePathIcon(
  'w-[18px] h-[18px]',
  1.9,
  'M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z'
);
export const CheckIcon = makePathIcon('w-[18px] h-[18px]', 2.2, 'm4.5 12.75 6 6 9-13.5');
export const CloseIcon = makePathIcon('w-4 h-4', 2.2, 'M6 18 18 6M6 6l12 12');
export const ClothesIcon = makePathIcon(
  'w-[18px] h-[18px]',
  2,
  'M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23Z'
);
export const LockIcon = makePathIcon(
  'w-4 h-4',
  2,
  'M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z'
);
export const RecenterIcon = makePathIcon(
  'w-4 h-4',
  2,
  'M7.5 3.75H6A2.25 2.25 0 0 0 3.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0 1 20.25 6v1.5m0 9V18A2.25 2.25 0 0 1 18 20.25h-1.5m-9 0H6A2.25 2.25 0 0 1 3.75 18v-1.5M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'
);
export const LeaveIcon = makePathIcon(
  'w-4 h-4',
  2,
  'M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9'
);
export const UsersIcon = makePathIcon(
  'w-4 h-4',
  2,
  'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z'
);
export const EmoteTriggerIcon = makePathIcon(
  'w-[18px] h-[18px]',
  1.9,
  'M15.182 15.182a4.5 4.5 0 0 1-6.364 0M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Z'
);
export const NoneIcon = makePathIcon(
  'w-6 h-6 text-[#1E202B]/45',
  1.9,
  'M18.364 18.364A9 9 0 0 0 5.636 5.636m12.728 12.728A9 9 0 0 1 5.636 5.636m12.728 12.728L5.636 5.636'
);

export function SettingsIcon({ className = 'w-5 h-5' }) {
  return (
    <SvgIcon strokeWidth={1.95} className={className}>
      <path d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
      <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </SvgIcon>
  );
}

export function PencilIcon({ className = 'w-4 h-4' }) {
  return (
    <SvgIcon strokeWidth={2} className={className}>
      <g transform="translate(-1 1) rotate(45 12 12)">
        <path d="M9.2 15.5V4a2.5 2.5 0 0 1 2.5-2.5h.6A2.5 2.5 0 0 1 14.8 4v11.5L12 22.5Z" />
        <path d="M9.2 6.2h5.6M9.2 15.5h5.6" />
      </g>
    </SvgIcon>
  );
}

export function DiceIcon({ className = 'w-5 h-5' }) {
  return (
    <SvgIcon strokeWidth={1.9} className={className}>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <circle cx="9" cy="9" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="15" cy="9" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="9" cy="15" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="15" cy="15" r="1.15" fill="currentColor" stroke="none" />
    </SvgIcon>
  );
}

export function ShuffleIcon({ className = 'w-5 h-5' }) {
  return (
    <SvgIcon strokeWidth={2} className={className}>
      <path d="M2 7h4.5c2.2 0 3.4 1.3 5.5 5s3.3 5 5.5 5H21" />
      <path d="M2 17h4.5c2.2 0 3.4-1.3 5.5-5s3.3-5 5.5-5H21" />
      <path d="m18 4 3 3-3 3" />
      <path d="m18 14 3 3-3 3" />
    </SvgIcon>
  );
}

export function FirstUserPointer({ className = 'w-20 h-[72px]' }) {
  return (
    <SvgIcon viewBox="0 0 64 58" strokeWidth={2.9} className={className}>
      <path d="M48 51C34 48 21 34 17 13" />
      <path d="m9.5 21 7.5-8 8.5 6.8" />
      <path d="M6.5 8 2.5 4M26.5 6.5 29.5 2.5M34.5 16.5l4.5-1.8" strokeWidth={2.4} />
    </SvgIcon>
  );
}

export function SoundIcon({ muted, className = 'w-5 h-5' }) {
  return (
    <SvgIcon strokeWidth={1.95} className={className}>
      <path
        d={
          muted
            ? 'M17.25 9.75 19.5 12m0 0 2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6 4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z'
            : 'M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z'
        }
      />
    </SvgIcon>
  );
}

export function SfxIcon({ muted, className = 'w-5 h-5' }) {
  return (
    <SvgIcon strokeWidth={1.9} className={className}>
      <path d="m9 9 10.5-3m0 6.553v3.75a2.25 2.25 0 0 1-1.632 2.163l-1.32.377a1.803 1.803 0 1 1-.99-3.467l2.31-.66a2.25 2.25 0 0 0 1.632-2.163Zm0 0V2.25L9 5.25v10.303m0 0v3.75a2.25 2.25 0 0 1-1.632 2.163l-1.32.377a1.803 1.803 0 0 1-.99-3.467l2.31-.66A2.25 2.25 0 0 0 9 15.553Z" />
      {muted && <path d="M3 3l18 18" />}
    </SvgIcon>
  );
}

export function FullscreenIcon({ exit, className = 'w-5 h-5' }) {
  return (
    <SvgIcon strokeWidth={1.9} className={className}>
      <path
        d={
          exit
            ? 'M9 9V4.5M9 9H4.5M9 9 3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5 5.25 5.25'
            : 'M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15'
        }
      />
    </SvgIcon>
  );
}

export function MicIcon({ muted, strokeWidth = 2, className = 'w-4 h-4' }) {
  return (
    <SvgIcon strokeWidth={strokeWidth} className={className}>
      <path d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
      {muted && <path d="M3 3l18 18" />}
    </SvgIcon>
  );
}

export function RobotIcon({ strokeWidth = 1.8, className = 'w-4 h-4' }) {
  return (
    <SvgIcon strokeWidth={strokeWidth} className={className}>
      <path d="M12 8V4.8" />
      <circle cx="12" cy="3.6" r="1" fill="currentColor" stroke="none" />
      <rect x="4.5" y="8" width="15" height="11.5" rx="3.2" />
      <path d="M2.2 13.8h2.3M19.5 13.8h2.3" />
      <circle cx="9.2" cy="13.4" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="13.4" r="1.1" fill="currentColor" stroke="none" />
      <path d="M9.4 16.5h5.2" />
    </SvgIcon>
  );
}

const GFX_PATH = {
  eco: 'M5.25 7.5A2.25 2.25 0 0 1 7.5 5.25h9a2.25 2.25 0 0 1 2.25 2.25v9a2.25 2.25 0 0 1-2.25 2.25h-9a2.25 2.25 0 0 1-2.25-2.25v-9Z',
  med: 'm21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9',
  high: 'M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z'
};

export function GraphicsIcon({ mode, className = 'w-[18px] h-[18px]' }) {
  return (
    <SvgIcon strokeWidth={2} className={className}>
      <path d={GFX_PATH[mode] || GFX_PATH.med} />
    </SvgIcon>
  );
}

export function GameEmojiIcon({ id, className = 'w-4 h-4' }) {
  return (
    <SvgIcon strokeWidth={1.8} className={className}>
      {id === 'angry' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m7.8 8.4 3 1.4M16.2 8.4l-3 1.4" />
          <circle cx="9.2" cy="11.2" r="0.6" fill="currentColor" />
          <circle cx="14.8" cy="11.2" r="0.6" fill="currentColor" />
          <path d="M8.8 16c1-1.3 5.4-1.3 6.4 0" />
        </>
      )}
      {id === 'laugh' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m7.8 10.2 1.3-1.2 1.3 1.2M13.6 10.2l1.3-1.2 1.3 1.2" />
          <path d="M8.4 13.8h7.2a3.6 3.6 0 0 1-7.2 0Z" />
        </>
      )}
      {id === 'stare' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <circle cx="9" cy="10.2" r="1.6" />
          <circle cx="15" cy="10.2" r="1.6" />
          <circle cx="9" cy="10.2" r="0.4" fill="currentColor" />
          <circle cx="15" cy="10.2" r="0.4" fill="currentColor" />
          <path d="M9.2 15.6h5.6" />
        </>
      )}
      {id === 'sus' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M7.5 9h3.2M13.3 8.2l3.2 0.8" />
          <path d="M8.2 11h2M13.8 11h2" />
          <path d="M9.5 15.5h5.2" />
        </>
      )}
      {id === 'sweat' && (
        <>
          <path d="M19.8 7.5c0 1.4-1 2.4-2 2.4s-2-1-2-2.4c0-1.1 2-3.3 2-3.3s2 2.2 2 3.3Z" />
          <path d="M20.5 12.6A8.8 8.8 0 1 1 13.4 3.3" />
          <circle cx="9" cy="10.8" r="0.7" fill="currentColor" />
          <circle cx="14.2" cy="10.8" r="0.7" fill="currentColor" />
          <path d="M8.6 15.6c1-.8 1.8.8 2.8 0s1.8.8 2.8 0" />
        </>
      )}
      {id === 'teeth' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 9.5h1M14.5 9.5h1" />
          <rect x="7.2" y="13.5" width="9.6" height="3.4" rx="1.6" />
          <path d="M10.4 13.5v3.4M13.6 13.5v3.4" />
        </>
      )}
    </SvgIcon>
  );
}

export function HandDrawIcon({ className = 'w-14 h-14 sm:w-[62px] sm:h-[62px]' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`${className} shrink-0 pointer-events-none select-none`}
    >
      <path
        d="M22.5 57C18.8 57 16.8 53.5 15.2 48L8.2 37.5C5.6 34.4 9.6 30.3 12.6 33.6L19.8 40.5L15.5 18C14.6 13.8 20.3 12.6 21.2 16.8L24.2 31.2C24.6 33.4 28 33.2 28.2 30.8L27.5 11.5C27.3 7.1 33.5 6.9 33.7 11.3L34.3 30.6C34.4 33.2 37.8 33.5 38.3 31.4L40.5 15C41.2 10.9 47.1 11.9 46.4 16L43.2 33.2C42.8 35.6 45.8 36.6 46.8 34.8L51.2 24.5C52.8 20.8 57.8 22.8 56.2 26.5L50.8 41.5C49.5 49 46.5 57 41.5 57H22.5Z"
        fill="#161823"
        stroke="#FFFFFF"
        strokeWidth="4.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        paintOrder="stroke"
      />
    </svg>
  );
}
