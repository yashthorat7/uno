import { useId } from 'react';
import { UNO_HEX } from '@uno/shared';

export function ChevronLeftIcon({ className = 'w-6 h-6', strokeWidth = 2 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15.75 19.5 8.25 12l7.5-7.5" />
    </svg>
  );
}

export function ChevronRightIcon({ className = 'w-6 h-6', strokeWidth = 2 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m8.25 4.5 7.5 7.5-7.5 7.5" />
    </svg>
  );
}

export function ChevronDownIcon({ className = 'w-3.5 h-3.5', strokeWidth = 2.1 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m19.5 8.25-7.5 7.5-7.5-7.5" />
    </svg>
  );
}

export function SettingsIcon({ className = 'w-5 h-5', strokeWidth = 1.9 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
      <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
  );
}

export function SoundIcon({ muted, className = 'w-5 h-5', strokeWidth = 1.9 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {muted ? (
        <path d="M17.25 9.75 19.5 12m0 0 2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6 4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
      ) : (
        <path d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
      )}
    </svg>
  );
}

export function FullscreenIcon({ exit, className = 'w-5 h-5', strokeWidth = 1.9 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {exit ? (
        <path d="M9 9V4.5M9 9H4.5M9 9 3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5 5.25 5.25" />
      ) : (
        <path d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
      )}
    </svg>
  );
}

export function GyroIcon({ className = 'w-5 h-5', strokeWidth = 1.9 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10.5 1.5H8.25A2.25 2.25 0 0 0 6 3.75v16.5a2.25 2.25 0 0 0 2.25 2.25h7.5A2.25 2.25 0 0 0 18 20.25V3.75a2.25 2.25 0 0 0-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" />
    </svg>
  );
}

export function GraphicsIcon({ mode, className = 'w-[18px] h-[18px]', strokeWidth = 1.9 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {mode === 'eco' && (
        <path d="M5.25 7.5A2.25 2.25 0 0 1 7.5 5.25h9a2.25 2.25 0 0 1 2.25 2.25v9a2.25 2.25 0 0 1-2.25 2.25h-9a2.25 2.25 0 0 1-2.25-2.25v-9Z" />
      )}
      {mode === 'med' && (
        <path d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
      )}
      {mode === 'high' && (
        <path d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" />
      )}
    </svg>
  );
}

export function InfoIcon({ className = 'w-6 h-6' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
    </svg>
  );
}

export function ShareIcon({ className = 'w-[18px] h-[18px]' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z" />
    </svg>
  );
}

export function CheckIcon({ className = 'w-[18px] h-[18px]' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m4.5 12.75 6 6 9-13.5" />
    </svg>
  );
}

export function CloseIcon({ className = 'w-4 h-4', strokeWidth = 2.2 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 18 18 6M6 6l12 12" />
    </svg>
  );
}

export function LockIcon({ className = 'w-4 h-4' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
    </svg>
  );
}

export function MicIcon({ muted, className = 'w-4 h-4' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
      {muted && <path d="M3 3l18 18" />}
    </svg>
  );
}

export function RecenterIcon({ className = 'w-4 h-4' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7.5 3.75H6A2.25 2.25 0 0 0 3.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0 1 20.25 6v1.5m0 9V18A2.25 2.25 0 0 1 18 20.25h-1.5m-9 0H6A2.25 2.25 0 0 1 3.75 18v-1.5M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
  );
}

export function LeaveIcon({ className = 'w-4 h-4' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
    </svg>
  );
}

export function UsersIcon({ className = 'w-4 h-4' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
    </svg>
  );
}

export function EmoteTriggerIcon({ className = 'w-[18px] h-[18px]' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15.182 15.182a4.5 4.5 0 0 1-6.364 0M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Z" />
    </svg>
  );
}

export function HandDrawIcon({ className = 'w-10 h-10 sm:w-11 sm:h-11' }) {
  return (
    <svg className={className} viewBox="0 0 64 64" fill="none">
      <g transform="rotate(-4 32 32)">
        <path
          d="M27 55C22 55 19.3 50.8 18 46.2L14.3 35.2C13.3 32.3 14.9 29.3 17.6 28.6C19.9 28 22.2 29.2 23.3 31.3L24.5 33.6V16.2A3.2 3.2 0 0 1 30.9 16.2V27.5V12.2A3.2 3.2 0 0 1 37.3 12.2V27.5V14.7A3.2 3.2 0 0 1 43.7 14.7V29V21.2A3.2 3.2 0 0 1 50.1 21.2V40.5C50.1 48.6 44.7 55 37 55H27Z"
          fill="#161823"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M30.9 27.5V30.5M37.3 27.5V30.5M43.7 29V31.8"
          stroke="#FFFFFF"
          strokeOpacity="0.32"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M24.6 34.8C28.2 36.2 30.4 39.8 30.1 44.2"
          stroke="#FFFFFF"
          strokeOpacity="0.3"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export function NoneIcon({ className = 'w-6 h-6 text-[#1E202B]/45' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18.364 18.364A9 9 0 0 0 5.636 5.636m12.728 12.728A9 9 0 0 1 5.636 5.636m12.728 12.728L5.636 5.636" />
    </svg>
  );
}

export function CrownIcon({ className = 'w-8 h-8' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M3 18h18v2H3v-2Zm0-2 2-9 4.5 4L12 5l2.5 6L19 7l2 9H3Z" />
    </svg>
  );
}

export function GameEmojiIcon({ id, className = 'w-4 h-4' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {id === 'smile' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <circle cx="9.2" cy="10.2" r="0.7" fill="currentColor" />
          <circle cx="14.8" cy="10.2" r="0.7" fill="currentColor" />
          <path d="M8.75 14.5a3.75 3.75 0 0 0 6.5 0" />
        </>
      )}
      {id === 'wink' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.2 10.2h2.2" />
          <circle cx="14.8" cy="10.2" r="0.7" fill="currentColor" />
          <path d="M8.75 14.5a3.75 3.75 0 0 0 6.5 0" />
        </>
      )}
      {id === 'joy' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 10.5c.6-.7 1.5-.7 2.1 0M13.9 10.5c.6-.7 1.5-.7 2.1 0" />
          <path d="M8.5 14h7a3.5 3.5 0 0 1-7 0Z" />
        </>
      )}
      {id === 'shock' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <circle cx="9.2" cy="10" r="0.7" fill="currentColor" />
          <circle cx="14.8" cy="10" r="0.7" fill="currentColor" />
          <circle cx="12" cy="15.4" r="1.7" />
        </>
      )}
      {id === 'love' && (
        <path d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
      )}
      {id === 'sleep' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.2 10.4c.55.6 1.45.6 2 0M13.8 10.4c.55.6 1.45.6 2 0" />
          <path d="M9.5 15.5h5" />
        </>
      )}
    </svg>
  );
}

export function UnoSticker() {
  const uid = useId().replace(/:/g, '');
  return (
    <svg className="w-[90px] h-[39px]" viewBox="0 0 112 50">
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

export function CaughtSticker() {
  const uid = useId().replace(/:/g, '');
  return (
    <svg className="w-[90px] h-[39px]" viewBox="0 0 112 50">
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

export function TwinSticker() {
  const uid = useId().replace(/:/g, '');
  return (
    <svg className="w-[90px] h-[39px]" viewBox="0 0 112 50">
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

export function MiniUnoCard({ item }) {
  const uid = useId().replace(/:/g, '');
  const action = item?.action;
  const val = String(item?.value ?? '');
  const colorHex = UNO_HEX[item?.color] || '#E53935';

  if (action === 'drew' || action === 'timeout' || action === 'penalty') {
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

  if (val === 'wild' || val === 'wild4') {
    return (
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
          stroke={item?.color ? colorHex : '#FFFFFF'}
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

  return (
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
        <g fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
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

export function AvatarStyleIcon({ category, index, color }) {
  return (
    <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none">
      {category === 'head' && (
        <>
          <circle cx="16" cy="18" r="7" fill="#F2C8AA" opacity="0.55" />
          {index === 1 && <path d="M8 17c0-6 4-9 9-9 4 0 7 3 7 8-3-2-6-2-9-1-3 1-5 2-7 2Z" fill={color} />}
          {index === 2 && <path d="M9 16c0-5 3-7 7-7s7 2 7 7c-3-2-11-2-14 0Z" fill={color} />}
          {index === 3 && <path d="M7 22c0-9 3-13 9-13s9 4 9 13h-3c0-5-2-7-6-7s-6 2-6 7H7Z" fill={color} />}
          {index === 4 && (
            <>
              <circle cx="9" cy="11" r="4" fill={color} />
              <circle cx="23" cy="11" r="4" fill={color} />
              <path d="M10 16c1-4 11-4 12 0" fill={color} />
            </>
          )}
          {index === 5 && <path d="M9 17 11 8l4 4 2-6 3 6 4-3-1 8H9Z" fill={color} />}
          {index === 6 && (
            <>
              <path d="M9 16a7 7 0 0 1 14 0H9Z" fill={color} />
              <path d="M14 15h11a2 2 0 0 1 0 3H14v-3Z" fill={color} opacity="0.82" />
            </>
          )}
          {index === 7 && (
            <>
              <circle cx="16" cy="7" r="2.5" fill={color} opacity="0.85" />
              <path d="M9 16a7 7 0 0 1 14 0H9Z" fill={color} />
              <rect x="8" y="14" width="16" height="4" rx="2" fill={color} opacity="0.8" />
            </>
          )}
        </>
      )}
      {category === 'eyes' && (
        <g stroke={color} strokeWidth="2" strokeLinecap="round" fill={color}>
          {index === 1 && (
            <>
              <ellipse cx="11" cy="16" rx="2" ry="3" />
              <ellipse cx="21" cy="16" rx="2" ry="3" />
            </>
          )}
          {index === 2 && (
            <>
              <circle cx="11" cy="16" r="3" />
              <circle cx="21" cy="16" r="3" />
              <circle cx="12" cy="15" r="0.9" fill="#FFF" stroke="none" />
              <circle cx="22" cy="15" r="0.9" fill="#FFF" stroke="none" />
            </>
          )}
          {index === 3 && (
            <g fill="none">
              <path d="M8.5 17c1.5-2.5 3.5-2.5 5 0" />
              <path d="M18.5 17c1.5-2.5 3.5-2.5 5 0" />
            </g>
          )}
          {index === 4 && (
            <>
              <ellipse cx="11" cy="16" rx="2.4" ry="2.4" transform="rotate(-14 11 16)" />
              <ellipse cx="21" cy="16" rx="2.4" ry="2.4" transform="rotate(14 21 16)" />
            </>
          )}
          {index === 5 && (
            <>
              <path d="M8.5 15h5" fill="none" />
              <path d="M18.5 15h5" fill="none" />
              <path d="M9 16.5a2 2 0 0 0 4 0Z" />
              <path d="M19 16.5a2 2 0 0 0 4 0Z" />
            </>
          )}
          {index === 6 && (
            <>
              <circle cx="11" cy="16" r="2.2" />
              <circle cx="21" cy="16" r="2.2" />
            </>
          )}
          {index === 7 && (
            <>
              <path d="M11 12.5 12 15l2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1Z" />
              <path d="M21 12.5 22 15l2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1Z" />
            </>
          )}
        </g>
      )}
      {category === 'face' && (
        <>
          {(index === 1 || index === 4 || index === 7) && (
            <>
              <ellipse cx="9" cy="19" rx="3" ry="1.8" fill={color} opacity="0.65" />
              <ellipse cx="23" cy="19" rx="3" ry="1.8" fill={color} opacity="0.65" />
            </>
          )}
          {index === 4 && <circle cx="16" cy="17" r="1.8" fill={color} />}
          {index === 5 && <rect x="18" y="16" width="7" height="3" rx="1" transform="rotate(-14 21 17)" fill={color} />}
          {index === 6 && (
            <g stroke="#1E202B" strokeWidth="1.6" strokeLinecap="round">
              <path d="M6 16h5M6 19h5M21 16h5M21 19h5" />
            </g>
          )}
          {(index === 2 || index === 3 || index === 7) && (
            <g stroke="#1E202B" strokeWidth="1.8">
              <circle cx="11" cy="15" r="3.6" fill={index === 3 ? '#1E202B' : 'none'} />
              <circle cx="21" cy="15" r="3.6" fill={index === 3 ? '#1E202B' : 'none'} />
              <path d="M14.6 15h2.8" />
            </g>
          )}
        </>
      )}
      {category === 'body' && (
        <>
          <path d="M10 10h12l4 5-3 3v7H9v-7l-3-3 4-5Z" fill={color} />
          {index === 1 && <path d="M10 10c1.5 2 4.5 2 6 2s4.5 0 6-2" stroke="#1E202B" strokeOpacity="0.2" strokeWidth="1.5" />}
          {index === 2 && <path d="M9 17h14v8H9v-8Z" fill={color} />}
          {index === 3 && <rect x="12" y="19" width="8" height="4" rx="1.5" fill="#1E202B" fillOpacity="0.22" />}
          {index === 4 && <rect x="11" y="10" width="10" height="15" rx="1" fill="#1E202B" fillOpacity="0.22" />}
          {index === 5 && <rect x="9" y="16" width="14" height="3" fill="#FFF" fillOpacity="0.8" />}
          {index === 6 && <rect x="14.5" y="10" width="3" height="6" rx="1" fill="#FFF" fillOpacity="0.85" />}
          {index === 7 && <rect x="11" y="14" width="10" height="11" rx="1" fill={color} stroke="#FFF" strokeWidth="1.2" />}
        </>
      )}
      {category === 'legs' && (
        <>
          <path d="M8 14c0-3 3-5 8-5s8 2 8 5l-2 9h-4l-2-5-2 5h-4l-2-9Z" fill={color} />
          {index === 2 && <rect x="9" y="21" width="5" height="3" rx="1.5" fill={color} />}
          {index === 3 && <rect x="10" y="18" width="12" height="6" fill="#F2C8AA" fillOpacity="0.6" />}
          {(index === 4 || index === 6) && <circle cx="11" cy="23" r="2" fill="#FFF" />}
          {index === 5 && <rect x="10" y="22" width="4" height="3" rx="1" fill="#1E202B" />}
          {index === 7 && <ellipse cx="12" cy="23.5" rx="3" ry="1.8" fill={color} />}
        </>
      )}
      {category === 'wrist' && (
        <>
          <rect x="12" y="7" width="8" height="18" rx="3" fill={color} opacity={index === 4 ? 0.35 : 0.9} />
          {(index === 1 || index === 4 || index === 6 || index === 7) && (
            <rect x="10.5" y="11" width="11" height="10" rx={index === 4 ? 3 : 2} fill="#1E202B" />
          )}
          {index === 3 && <rect x="11" y="16" width="10" height="3" rx="1.5" fill="#1E202B" />}
          {index === 5 && (
            <>
              <rect x="7" y="13" width="6" height="6" rx="2" fill={color} />
              <rect x="19" y="13" width="6" height="6" rx="2" fill={color} />
            </>
          )}
        </>
      )}
      {category === 'skin' && (
        <>
          <circle cx="16" cy="16" r="8" fill={color} />
          {index === 2 && <circle cx="16" cy="18" r="2" fill="#EC407A" opacity="0.38" />}
          {index === 3 && <circle cx="12" cy="17" r="1" fill="#8D5524" opacity="0.4" />}
          {index === 4 && <circle cx="13" cy="13" r="2.2" fill="#FFF" opacity="0.28" />}
          {index === 5 && <ellipse cx="16" cy="19" rx="4" ry="1.8" fill="#EC407A" opacity="0.32" />}
        </>
      )}
    </svg>
  );
}
