const FACES = {
  teeth: ({ cls }) => (
    <g className={cls}>
      <circle cx="32" cy="32" r="26" fill="#FFD94A" stroke="#181920" strokeWidth="3" />
      <path d="M19 22l7 4m19-4l-7 4" stroke="#181920" strokeWidth="3" strokeLinecap="round" />
      <circle cx="23" cy="28" r="2.8" fill="#181920" />
      <circle cx="41" cy="28" r="2.8" fill="#181920" />
      <rect x="16" y="34" width="32" height="14" rx="7" fill="#FFFFFF" stroke="#181920" strokeWidth="2.8" />
      <path d="M18 41h28M24 35v12M32 35v12M40 35v12" stroke="#181920" strokeWidth="2.2" />
    </g>
  ),
  angry: ({ cls }) => (
    <g className={cls}>
      <circle cx="32" cy="32" r="26" fill="#FF5A4E" stroke="#181920" strokeWidth="3" />
      <path d="M17 19l11 6m19-6l-11 6" stroke="#181920" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="23" cy="29" r="3" fill="#181920" />
      <circle cx="41" cy="29" r="3" fill="#181920" />
      <path d="M21 44c3-5 19-5 22 0" fill="none" stroke="#181920" strokeWidth="3.4" strokeLinecap="round" />
    </g>
  ),
  sus: ({ cls }) => (
    <g className={cls}>
      <circle cx="32" cy="32" r="26" fill="#FFD94A" stroke="#181920" strokeWidth="3" />
      <path d="M16 23h13M35 20c3-2 9-2 12 1" stroke="#181920" strokeWidth="3.2" strokeLinecap="round" />
      <ellipse cx="22.5" cy="27.5" rx="5" ry="3.2" fill="#FFFFFF" stroke="#181920" strokeWidth="2" />
      <ellipse cx="41.5" cy="27.5" rx="5" ry="3.2" fill="#FFFFFF" stroke="#181920" strokeWidth="2" />
      <g className="emote-sus-pupils">
        <circle cx="24" cy="27.5" r="2.1" fill="#181920" />
        <circle cx="43" cy="27.5" r="2.1" fill="#181920" />
      </g>
      <path d="M24 43c5 1 11 0 16-2" fill="none" stroke="#181920" strokeWidth="3.2" strokeLinecap="round" />
    </g>
  ),
  stare: ({ cls }) => (
    <g className={cls}>
      <circle cx="32" cy="32" r="26" fill="#FFD94A" stroke="#181920" strokeWidth="3" />
      <circle cx="22.5" cy="28" r="6" fill="#FFFFFF" stroke="#181920" strokeWidth="2.4" />
      <circle cx="41.5" cy="28" r="6" fill="#FFFFFF" stroke="#181920" strokeWidth="2.4" />
      <circle cx="22.5" cy="28" r="2.6" fill="#181920" />
      <circle cx="41.5" cy="28" r="2.6" fill="#181920" />
      <line x1="23" y1="43" x2="41" y2="43" stroke="#181920" strokeWidth="3.2" strokeLinecap="round" />
    </g>
  ),
  sweat: ({ cls }) => (
    <g className={cls}>
      <circle cx="32" cy="32" r="26" fill="#FFD94A" stroke="#181920" strokeWidth="3" />
      <path d="M17 22l9-3m21 3l-9-3" stroke="#181920" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="23" cy="29" r="3" fill="#181920" />
      <circle cx="41" cy="29" r="3" fill="#181920" />
      <path
        d="M21 43c3-2.5 5 2.5 8 0s5 2.5 8 0 4-1.5 6 0"
        fill="none"
        stroke="#181920"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        className="emote-sweat-drop"
        d="M52 15c0 0 6 8.5 6 12.5a6 6 0 1 1-12 0c0-4 6-12.5 6-12.5z"
        fill="#4CC3FF"
        stroke="#181920"
        strokeWidth="2.4"
      />
    </g>
  ),
  laugh: ({ cls }) => (
    <g className={cls}>
      <circle cx="32" cy="32" r="26" fill="#FFD94A" stroke="#181920" strokeWidth="3" />
      <path d="M17 28c2.5-4.5 7.5-4.5 10 0m10 0c2.5-4.5 7.5-4.5 10 0" fill="none" stroke="#181920" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M17 34h30c0 9-6.5 16-15 16s-15-7-15-16z" fill="#7D1824" stroke="#181920" strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M19 35h26v4H19z" fill="#FFFFFF" />
      <ellipse cx="32" cy="45" rx="7" ry="3.2" fill="#FF6B81" />
      <path d="M15 30l-5 4a2.8 2.8 0 1 0 4 4zm34 0l5 4a2.8 2.8 0 1 1-4 4z" fill="#4CC3FF" stroke="#181920" strokeWidth="2" />
    </g>
  )
};

const ANIM_CLASS = {
  teeth: 'emote-teeth',
  angry: 'emote-angry',
  sus: 'emote-sus',
  stare: 'emote-stare',
  sweat: 'emote-sweat',
  laugh: 'emote-laugh'
};

export function EmoteFaceGraphic({ id, className = 'w-14 h-14' }) {
  const renderFace = FACES[id] || FACES.laugh;
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {renderFace({ cls: ANIM_CLASS[id] || 'emote-laugh' })}
    </svg>
  );
}
