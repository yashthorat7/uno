import { useEffect, useState } from 'react';
import { LIMITS } from '@uno/shared';
import { useProfileStore } from '@/store/useProfileStore.js';
import { useRoomStore } from '@/store/useRoomStore.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { Icon } from '@/ui/shared/Icon.jsx';

export function JoinRoomModal({ onClose }) {
  const activeRooms = useRoomStore((s) => s.activeRooms);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const roomError = useRoomStore((s) => s.roomError);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const requestRooms = useRoomStore((s) => s.requestRooms);
  const setRoomError = useRoomStore((s) => s.setRoomError);
  const name = useProfileStore((s) => s.name);
  const avatarConfig = useProfileStore((s) => s.avatarConfig);

  const [code, setCode] = useState('');
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    setRoomError(null);
    requestRooms();
  }, [requestRooms, setRoomError]);

  useEffect(() => {
    if (currentRoom) onClose();
  }, [currentRoom, onClose]);

  useEffect(() => {
    if (!roomError) return;
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
  }, [roomError]);

  function handleCodeJoin(e) {
    e.preventDefault();
    if (!joinRoom(code, { name, avatarConfig })) {
      setShaking(false);
      requestAnimationFrame(() => setShaking(true));
    }
  }

  function handlePickRoom(roomCode) {
    joinRoom(roomCode, { name, avatarConfig });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Join Room"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D1D1F]/25 p-4 backdrop-blur-sm"
    >
      <div className="uno-panel animate-comic-pop w-full max-w-md rounded-3xl p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight text-[#1D1D1F]">Join Room</h2>
          <ComicButton
            variant="cream"
            onClick={onClose}
            aria-label="Close"
            className="h-10 w-10 rounded-full p-0"
          >
            <Icon name="close" className="h-5 w-5" />
          </ComicButton>
        </div>

        <form onSubmit={handleCodeJoin} className="mb-4 flex gap-2.5">
          <input
            type="text"
            maxLength={LIMITS.ROOM_CODE_LEN}
            aria-label="Room Code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onAnimationEnd={() => setShaking(false)}
            className={`uno-pill flex-1 rounded-2xl px-4 py-3.5 text-center text-lg font-bold tracking-[0.25em] text-[#1D1D1F] uppercase outline-none focus:ring-3 focus:ring-[#007AFF]/25 ${
              shaking ? 'animate-comic-shake ring-3 ring-[#FF3B30]/45' : ''
            }`}
          />
          <ComicButton type="submit" variant="blue" className="px-6">
            Join
          </ComicButton>
        </form>

        <div className="flex flex-col gap-2.5">
          {activeRooms.map((room) => (
            <button
              key={room.code}
              type="button"
              onClick={() => handlePickRoom(room.code)}
              className="uno-pill flex cursor-pointer items-center justify-between rounded-2xl px-4 py-3.5 text-left"
            >
              <div className="flex items-center gap-3">
                <span className="uno-yellow rounded-xl px-2.5 py-1 text-xs font-bold tracking-wider">
                  {room.code}
                </span>
                <div>
                  <div className="text-sm font-bold text-[#1D1D1F]">{room.hostName}</div>
                  <div className="text-xs font-medium text-[#1D1D1F]/55 capitalize">
                    {room.seatingMode}
                  </div>
                </div>
              </div>
              <span className="uno-green rounded-full px-3 py-1 text-xs font-bold">
                {room.playerCount}/{room.roomSize}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
