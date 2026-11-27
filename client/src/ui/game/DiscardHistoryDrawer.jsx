import { UNO_HEX } from '@uno/shared';
import { useGameStore } from '@/store/useGameStore.js';
import { ComicButton } from '@/ui/shared/ComicButton.jsx';
import { Icon } from '@/ui/shared/Icon.jsx';

export function DiscardHistoryDrawer({ open, onClose }) {
  const history = useGameStore((s) => s.history);

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-40 transition-opacity duration-150 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <div className="absolute inset-0 bg-[#1D1D1F]/25 backdrop-blur-xs" onClick={onClose} />

      <aside
        className={`uno-panel comic-motion fixed top-3 right-3 bottom-3 flex w-72 max-w-[85vw] flex-col rounded-3xl p-5 ${
          open ? 'translate-x-0' : 'translate-x-[115%]'
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#1D1D1F]">History</h2>
          <ComicButton
            variant="cream"
            onClick={onClose}
            aria-label="Close"
            className="h-9 w-9 rounded-full p-0"
          >
            <Icon name="close" className="h-4 w-4" />
          </ComicButton>
        </div>

        <ul className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {history.map((item) => (
            <li
              key={item.id}
              className="uno-pill flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs font-bold text-[#1D1D1F]"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-3.5 w-3.5 rounded-full"
                  style={{ backgroundColor: item.color ? UNO_HEX[item.color] : '#D1CCC2' }}
                />
                <span>{item.player}</span>
              </div>
              <span className="text-[#1D1D1F]/55 uppercase">
                {item.action} {item.value}
              </span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
