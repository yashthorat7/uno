import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Icon } from '@/ui/shared/Icon.jsx';

function SortableSeatRow({ seat, index, draggable }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: seat.id,
    disabled: !draggable
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`uno-pill flex items-center justify-between rounded-2xl px-4 py-3 ${
        isDragging ? 'z-20 scale-[1.02] ring-3 ring-[#007AFF]/40' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        {draggable ? (
          <button
            type="button"
            aria-label={`Reorder ${seat.name}`}
            className="flex h-8 w-8 cursor-grab touch-none items-center justify-center rounded-xl bg-[#FAF7F0] text-[#1D1D1F]/60 active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <Icon name="grip" className="h-5 w-5" />
          </button>
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FAF7F0] text-xs font-bold text-[#1D1D1F]">
            {index + 1}
          </span>
        )}
        <span
          className="h-3.5 w-3.5 rounded-full"
          style={{ backgroundColor: seat.avatarConfig?.accentColor || '#FF3B30' }}
        />
        <span className="text-sm font-bold text-[#1D1D1F]">{seat.name}</span>
      </div>

      <span
        className={`rounded-full px-3 py-1 text-xs font-bold ${
          seat.isHost ? 'uno-yellow' : seat.ready ? 'uno-green' : 'bg-[#F2EFE9] text-[#1D1D1F]/55'
        }`}
      >
        {seat.isHost ? 'Host' : seat.ready ? 'Ready' : 'Wait'}
      </span>
    </li>
  );
}

export function SeatList({ seats, manualMode, onReorder }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function handleDragEnd(event) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorder(active.id, over.id);
    }
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={seats.map((s) => s.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-2.5">
          {seats.map((seat, idx) => (
            <SortableSeatRow key={seat.id} seat={seat} index={idx} draggable={manualMode} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
