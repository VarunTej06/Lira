import { formatAbsoluteDate } from './dateUtils';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "Active" text for a session row, from when it was last used. `nowMs` is passed in so a render never reads the clock. */
export function lastActive(iso: string, nowMs: number): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return 'Last active unknown';
  const age = Math.max(0, nowMs - then);
  if (age < MINUTE) return 'Active now';
  if (age < HOUR) return `Active ${Math.floor(age / MINUTE)} min ago`;
  if (age < DAY) return `Active ${Math.floor(age / HOUR)} h ago`;
  if (age < 7 * DAY) return `Active ${Math.floor(age / DAY)} d ago`;
  return `Last active ${formatAbsoluteDate(iso)}`;
}
