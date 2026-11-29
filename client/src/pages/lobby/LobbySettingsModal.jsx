import { useEffect, useRef } from 'react';
import { RoomSettingsFields } from '@/components/ui/RoomSettingsFields.jsx';

export function LobbySettingsModal({ open, onClose, settings, isHost, playerCount, onChange }) {
  const modalCardRef = useRef(null);

  useEffect(() => {
    if (!open || !onClose) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Room Settings"
      onPointerDown={(e) => {
        if (modalCardRef.current && !modalCardRef.current.contains(e.target)) {
          onClose();
        }
      }}
      className="fixed inset-0 z-40 flex items-center justify-center p-5 bg-[#1E202B]/35"
    >
      <div
        ref={modalCardRef}
        className="no-scroll w-full max-w-lg rounded-[22px] bg-[#F6F7FB] border-2 border-[#E3E7F0] p-4 flex flex-col gap-3 max-h-[82dvh] overflow-y-auto animate-comic-pop"
      >
        <span className="px-1 font-medium text-[18px]">Room Settings</span>

        <RoomSettingsFields
          settings={settings}
          inLobby
          readOnly={!isHost}
          playerCount={playerCount}
          compact
          onChange={onChange}
        />
      </div>
    </div>
  );
}
