/** Whole days in UTC, so a clock change or a time zone never shifts a note's day. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The server's calendar date. The writer's own date may be a day either side of it, whatever their time zone. */
export const utcToday = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

/**
 * A note may be written, changed or deleted from two days before the server's date to one day after it. A writer's own today and yesterday
 * (UTC-12 to UTC+14) always fall inside, so a writer west of UTC can still edit yesterday after the UTC date has rolled over.
 */
export function inWindow(day: string, now: Date = new Date()): boolean {
  const today = utcToday(now);
  return day >= addDays(today, -2) && day <= addDays(today, 1);
}

/** The previous Monday to Friday: Monday looks back to Friday, a weekend day to Friday, any other day to the day before. Holidays are not known. */
export function previousWorkingDay(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, weekday === 1 ? -3 : weekday === 0 ? -2 : -1);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
