import type { Issue } from '../types/issue';
import { isDone } from './sprintUtils';

const PRIORITY_RANK: Record<string, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };
const DAY = 86_400_000;
const due = (i: Issue) => (i.dueDate ? new Date(i.dueDate).getTime() : Infinity);
const touched = (i: Issue) => new Date(i.updatedAt || i.createdAt).getTime();

/** My tickets that are not done, most urgent first, then the soonest due date. */
export function sortOpenByUrgency(mine: Issue[]): Issue[] {
  return mine.filter(i => !isDone(i)).sort((a, b) =>
    (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2) || due(a) - due(b));
}

/** The tickets (not epics) touched most recently, newest first. */
export function recentlyTouched(issues: Issue[], count = 6): Issue[] {
  return issues.filter(i => i.type !== 'epic').sort((a, b) => touched(b) - touched(a)).slice(0, count);
}

/** Open tickets already past their due date, and those due within the next 7 days. */
export function dueBuckets(open: Issue[], now: number): { overdue: Issue[]; dueSoon: Issue[] } {
  return {
    overdue: open.filter(i => i.dueDate && due(i) < now),
    dueSoon: open.filter(i => i.dueDate && due(i) >= now && due(i) <= now + 7 * DAY),
  };
}
