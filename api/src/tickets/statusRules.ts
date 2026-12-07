import type { Level } from '../access/access.service';

/** The statuses in board order; the same list as lira-app/src/utils/status.ts. */
export const STATUSES = ['backlog', 'todo', 'inprogress', 'done'] as const;
/** The names the app shows for each status; the history shows these, not the ids. */
export const STATUS_LABELS: Record<string, string> = { backlog: 'Backlog', todo: 'To Do', inprogress: 'In Progress', done: 'Done' };
const position = (status: string | undefined): number => (STATUSES as readonly string[]).indexOf(status ?? '');

/**
 * Why a status change is refused, or null when it is allowed. `from` is undefined for a new ticket.
 * Manage may set any status; Edit creates in Backlog or To Do and moves one step either way, so anyone can reopen a Done ticket.
 * A ticket still holding a status from before these rules may be moved once to any known one.
 */
export function statusRefusal(level: Level, from: string | undefined, to: string): 'unknown' | 'step' | null {
  if (to === from) return null;
  const target = position(to);
  if (target < 0) return 'unknown';
  if (level === 'manage') return null;
  if (from === undefined) return target <= position('todo') ? null : 'step';
  const start = position(from);
  return start < 0 || Math.abs(start - target) === 1 ? null : 'step';
}
