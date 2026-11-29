import type React from 'react';
import { useEffect, useState, type RefObject } from 'react';
import { useLatest } from '../../hooks/useLatest';
import type { Issue } from '../../types/issue';
import type { RoadmapItem } from '../../utils/roadmapUtils';
import { dropAction, type Drag } from './plannerDrag';

interface PlannerDragContext {
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Width of the label column, which the pointer must not drag the calendar under. */
  labelWidth: number;
  items: RoadmapItem[];
  issues: Issue[];
  ppd: number;
  onOpenItem: (id: string) => void;
  onOpenIssue: (issue: Issue) => void;
  onChangeItem: (item: RoadmapItem) => void;
  onMoveTicket: (issue: Issue, date: Date) => void;
}

/** Pointer drag of an epic bar or ticket chip (window level, so the pointer may leave the element), with edge auto-scroll. */
export function usePlannerDrag(context: PlannerDragContext) {
  const { scrollRef, labelWidth } = context;
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useLatest(drag);
  const dropTo = useLatest(context);
  const dragging = drag !== null;

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      const sc = scrollRef.current;
      if (!d || !sc) return;
      const r = sc.getBoundingClientRect();
      if (e.clientX > r.right - 70) sc.scrollLeft += 26;
      else if (e.clientX < r.left + labelWidth + 40) sc.scrollLeft -= 26;
      const delta = Math.round(((e.clientX - d.originX) + (sc.scrollLeft - d.originScroll)) / dropTo.current.ppd);
      setDrag({ ...d, delta, moved: d.moved || delta !== 0, x: e.clientX, y: e.clientY });
    };
    const onUp = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      const to = dropTo.current;
      const action = dropAction(d, to.items, to.issues);
      if (!action) return;
      if (action.type === 'openItem') to.onOpenItem(action.id);
      else if (action.type === 'openIssue') to.onOpenIssue(action.issue);
      else if (action.type === 'changeItem') to.onChangeItem(action.item);
      else to.onMoveTicket(action.issue, action.date);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
  }, [dragging, dropTo, dragRef, scrollRef, labelWidth]);

  const start = (e: React.PointerEvent, kind: Drag['kind'], id: string | number, mode: Drag['mode']) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDrag({ kind, id, mode, originX: e.clientX, originScroll: scrollRef.current?.scrollLeft ?? 0, delta: 0, moved: false, x: e.clientX, y: e.clientY });
  };

  return { drag, start };
}
