function PublicSvgIcon({ src, className = 'w-5 h-5' }) {
  const maskUrl = `url(/svg/${src})`;
  return (
    <span
      aria-hidden="true"
      className={`block shrink-0 bg-current ${className}`}
      style={{
        WebkitMaskImage: maskUrl,
        maskImage: maskUrl,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        WebkitMaskSize: 'contain',
        maskSize: 'contain'
      }}
    />
  );
}

function makeIcon(defaultSrc, defaultClass, name) {
  function Icon({ className = defaultClass }) {
    return <PublicSvgIcon src={defaultSrc} className={className} />;
  }
  Icon.displayName = name;
  return Icon;
}

export const ChevronLeftIcon = makeIcon('icons/chevron-left.svg', 'w-6 h-6', 'ChevronLeftIcon');
export const ChevronRightIcon = makeIcon('icons/chevron-right.svg', 'w-6 h-6', 'ChevronRightIcon');
export const ChevronDownIcon = makeIcon('icons/chevron-down.svg', 'w-3.5 h-3.5', 'ChevronDownIcon');
export const SettingsIcon = makeIcon('icons/cog-6-tooth.svg', 'w-5 h-5', 'SettingsIcon');
export const ResetIcon = makeIcon('icons/arrow-path.svg', 'w-5 h-5', 'ResetIcon');
export const FirstUserPointer = makeIcon(
  'art/first-user-pointer.svg',
  'w-20 h-[72px]',
  'FirstUserPointer'
);
export const PencilIcon = makeIcon('icons/pencil.svg', 'w-4 h-4', 'PencilIcon');
export const DiceIcon = makeIcon('icons/dice.svg', 'w-5 h-5', 'DiceIcon');
export const GyroIcon = makeIcon('icons/device-phone-mobile.svg', 'w-5 h-5', 'GyroIcon');
export const InfoIcon = makeIcon('icons/information-circle.svg', 'w-6 h-6', 'InfoIcon');
export const ShareIcon = makeIcon('icons/share.svg', 'w-[18px] h-[18px]', 'ShareIcon');
export const CheckIcon = makeIcon('icons/check.svg', 'w-[18px] h-[18px]', 'CheckIcon');
export const CloseIcon = makeIcon('icons/x-mark.svg', 'w-4 h-4', 'CloseIcon');
export const ClothesIcon = makeIcon('icons/shirt.svg', 'w-[18px] h-[18px]', 'ClothesIcon');
export const LockIcon = makeIcon('icons/lock-closed.svg', 'w-4 h-4', 'LockIcon');
export const RecenterIcon = makeIcon('icons/viewfinder-circle.svg', 'w-4 h-4', 'RecenterIcon');
export const LeaveIcon = makeIcon(
  'icons/arrow-right-start-on-rectangle.svg',
  'w-4 h-4',
  'LeaveIcon'
);
export const UsersIcon = makeIcon('icons/users.svg', 'w-4 h-4', 'UsersIcon');
export const EmoteTriggerIcon = makeIcon(
  'icons/face-smile.svg',
  'w-[18px] h-[18px]',
  'EmoteTriggerIcon'
);
export const NoneIcon = makeIcon('icons/no-symbol.svg', 'w-6 h-6 text-[#1E202B]/45', 'NoneIcon');

export function SoundIcon({ muted, className = 'w-5 h-5' }) {
  return (
    <PublicSvgIcon
      src={muted ? 'icons/speaker-x-mark.svg' : 'icons/speaker-wave.svg'}
      className={className}
    />
  );
}

export function SfxIcon({ muted, className = 'w-5 h-5' }) {
  return (
    <PublicSvgIcon
      src={muted ? 'icons/musical-note-off.svg' : 'icons/musical-note.svg'}
      className={className}
    />
  );
}

export function FullscreenIcon({ exit, className = 'w-5 h-5' }) {
  return (
    <PublicSvgIcon
      src={exit ? 'icons/arrows-pointing-in.svg' : 'icons/arrows-pointing-out.svg'}
      className={className}
    />
  );
}

export function MicIcon({ muted, className = 'w-4 h-4' }) {
  return (
    <PublicSvgIcon
      src={muted ? 'icons/microphone-off.svg' : 'icons/microphone.svg'}
      className={className}
    />
  );
}

const GFX_ICON_SRC = {
  eco: 'icons/stop.svg',
  med: 'icons/cube.svg',
  high: 'icons/sparkles.svg'
};

export function GraphicsIcon({ mode, className = 'w-[18px] h-[18px]' }) {
  return <PublicSvgIcon src={GFX_ICON_SRC[mode] || GFX_ICON_SRC.med} className={className} />;
}

export function GameEmojiIcon({ id, className = 'w-4 h-4' }) {
  return <PublicSvgIcon src={`emojis/${id}.svg`} className={className} />;
}

export function HandDrawIcon({ className = 'w-14 h-14 sm:w-[62px] sm:h-[62px]' }) {
  return (
    <img
      src="/svg/art/hand-draw.svg"
      alt=""
      draggable={false}
      className={`${className} pointer-events-none select-none`}
    />
  );
}
