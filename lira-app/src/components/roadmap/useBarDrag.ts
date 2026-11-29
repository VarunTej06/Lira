import type React from 'react';
import { useEffect, useState } from 'react';
import { useLatest } from '../../hooks/useLatest';
import { resizeItem, shiftItem, type RoadmapItem } from '../../utils/roadmapUtils';

export interface Drag { id: string; mode: 'move' | 'start' | 'end'; originX: number; delta: number; moved: boolean }

/** Where a bar is drawn while it is being dragged: moved or stretched by the drag so far. */
export function viewWhileDragging(item: RoadmapItem, drag: Drag | null): RoadmapItem {
  if (!drag || drag.id !== item.id || drag.delta === 0) return item;
  return drag.mode === 'move' ? shiftItem(item, drag.delta) : resizeItem(item, drag.mode, drag.delta);
}

interface DragContext {
  ppd: number;
  items: RoadmapItem[];
  onOpenItem: (id: string) => void;
  onChangeItem: (item: RoadmapItem) => void;
}

/** Dragging a bar to move it or an edge to resize it; a press without movement opens the item. Listens on the window so the pointer can leave the bar. */
export function useBarDrag(context: DragContext) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useLatest(drag);
  const dropTo = useLatest(context);
  const dragging = drag !== null;

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const delta = Math.round((e.clientX - d.originX) / dropTo.current.ppd);
      if (delta !== d.delta) setDrag({ ...d, delta, moved: d.moved || delta !== 0 });
    };
    const onUp = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      const { items: list, onOpenItem: open, onChangeItem: change } = dropTo.current;
      const base = list.find(i => i.id === d.id);
      if (!base) return;
      if (!d.moved || d.delta === 0) { open(d.id); return; }
      change(d.mode === 'move' ? shiftItem(base, d.delta) : resizeItem(base, d.mode, d.delta));
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, dropTo, dragRef]);

  const startDrag = (e: React.PointerEvent, id: string, mode: Drag['mode']) => {
    e.preventDefault();
    e.stopPropagation();
    setDrag({ id, mode, originX: e.clientX, delta: 0, moved: false });
  };

  return { drag, startDrag };
}
