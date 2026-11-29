import { useState } from 'react';
import type { Issue } from '../../types/issue';
import { getIssueSprint } from '../../utils/sprintUtils';

export type PlanningSide = 'sprint' | 'backlog';
const DRAG_TYPE = 'application/x-lira-issue';

/** Dragging a ticket between the backlog and the sprint: which side is lit up, and what a drop does. */
export function usePlanningDrag(scoped: Issue[], sprint: string, add: (list: Issue[]) => unknown, remove: (list: Issue[]) => unknown) {
  const [over, setOver] = useState<PlanningSide | null>(null);
  const dragStart = (e: React.DragEvent, i: Issue) => {
    e.dataTransfer.setData(DRAG_TYPE, String(i.id));
    e.dataTransfer.effectAllowed = 'move';
  };
  const drop = (e: React.DragEvent, target: PlanningSide) => {
    e.preventDefault();
    setOver(null);
    const issue = scoped.find(i => i.id === Number(e.dataTransfer.getData(DRAG_TYPE)));
    if (!issue) return;
    const inThisSprint = getIssueSprint(issue) === sprint;
    if (target === 'sprint' && !inThisSprint) void add([issue]);
    if (target === 'backlog' && inThisSprint) void remove([issue]);
  };
  const allow = (target: PlanningSide) => (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    setOver(target);
  };

  return { over, setOver, dragStart, drop, allow };
}
