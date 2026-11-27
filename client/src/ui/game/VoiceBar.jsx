import { useRoomStore } from '@/store/useRoomStore.js';
import { Icon } from '@/ui/shared/Icon.jsx';

export function VoiceBar() {
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const seats = useRoomStore((s) => s.seats);
  const voice = useRoomStore((s) => s.voice);
  const toggleMute = useRoomStore((s) => s.toggleMute);
  const toggleDummySpeaker = useRoomStore((s) => s.toggleDummySpeaker);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  if (!currentRoom) return null;

  return (
    <div className="fixed top-3 left-3 z-40 flex items-center gap-2">
      <button
        type="button"
        aria-label="Leave Room"
        onClick={leaveRoom}
        className="uno-pill flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[#1D1D1F]"
      >
        <Icon name="arrow-left" className="h-4 w-4" />
      </button>

      <div className="uno-pill flex items-center gap-1.5 rounded-full px-2 py-1">
        <button
          type="button"
          aria-label={voice.muted ? 'Unmute' : 'Mute'}
          onClick={toggleMute}
          className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-transform active:scale-90 ${
            voice.muted ? 'uno-red' : 'uno-green'
          }`}
        >
          <Icon name={voice.muted ? 'mic-off' : 'mic'} className="h-3.5 w-3.5" />
        </button>

        <div className="flex items-center -space-x-1 pr-0.5">
          {seats.slice(0, 5).map((seat) => {
            const speaking = Boolean(voice.speakers[seat.id]);
            return (
              <button
                key={seat.id}
                type="button"
                title={seat.name}
                aria-label={`${seat.name} voice`}
                onClick={() => toggleDummySpeaker(seat.id)}
                className="relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-2 border-white text-[10px] font-bold text-white transition-transform active:scale-90"
                style={{ backgroundColor: seat.avatarConfig?.accentColor || '#FF3B30' }}
              >
                {seat.name.slice(0, 1).toUpperCase()}
                {speaking && (
                  <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-white bg-[#34C759]" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
