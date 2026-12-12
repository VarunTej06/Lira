import { format, parseISO } from 'date-fns';
import type { EntryText, StandupEntry } from '../services/standupsApi';
import { STATUS_META } from './status';

/** The longest any of the three fields may be; the server and the table check the same number. */
export const NOTE_MAX = 2000;

const pad = (n: number) => String(n).padStart(2, '0');

/** A person's own calendar date as year-month-day: the "day" a note is written for. */
export const dayOf = (moment: Date): string => `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;

/** The day `n` days from `day`; whole days in UTC, so a clock change never shifts it. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The previous Monday to Friday: Monday looks back to Friday, a weekend day to Friday, any other day to the day before. Holidays are not known. */
export function previousWorkingDay(day: string): string {
  const weekday = parseISO(day).getDay();
  return addDays(day, weekday === 1 ? -3 : weekday === 0 ? -2 : -1);
}

/** A note can be written or changed for today and yesterday only, as the server allows. */
export const isEditableDay = (day: string, today: string): boolean => day === today || day === addDays(today, -1);

/** "Thu 4 Dec", the day as the switcher shows it. */
export const dayLabel = (day: string): string => format(parseISO(day), 'EEE d MMM');

/** The weekday alone, for "Changed since Wed". */
export const weekdayLabel = (day: string): string => format(parseISO(day), 'EEE');

/** The notes of other people, by name, so the order does not jump when someone saves. */
export const othersByName = (entries: readonly StandupEntry[]): StandupEntry[] =>
  entries.filter(e => !e.mine).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

/** The people who could write a note and have not, by name. */
export function notWrittenYet(expected: readonly { id: string; name: string }[], entries: readonly StandupEntry[]): string[] {
  const wrote = new Set(entries.map(e => e.userId));
  return expected.filter(p => !wrote.has(p.id)).map(p => p.name).sort((a, b) => a.localeCompare(b));
}

export const trimDraft = (d: EntryText): EntryText => ({ done: d.done.trim(), doing: d.doing.trim(), blockers: d.blockers.trim() });

/** What is wrong with a draft, or an empty string: the server refuses the same two cases. */
export function draftProblem(draft: EntryText): string {
  const t = trimDraft(draft);
  if (!t.done && !t.doing && !t.blockers) return 'Write at least one of the three.';
  if ([t.done, t.doing, t.blockers].some(v => v.length > NOTE_MAX)) return `Use at most ${NOTE_MAX} characters in each.`;
  return '';
}

export const emptyDraft = (): EntryText => ({ done: '', doing: '', blockers: '' });
export const draftOf = (e: StandupEntry | undefined): EntryText => (e ? { done: e.done, doing: e.doing, blockers: e.blockers } : emptyDraft());
export const sameDraft = (a: EntryText, b: EntryText): boolean => a.done === b.done && a.doing === b.doing && a.blockers === b.blockers;

/** A status id as a person reads it: a known status keeps its name ("inprogress" is "In Progress"), any other id gets spaces and a capital ("in-review" is "In review"). */
export function readableStatus(id: string): string {
  const known = (STATUS_META as Record<string, { label: string }>)[id];
  if (known) return known.label;
  const words = id.replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : id;
}

/** A Guest is invited to particular spaces, so the notes of the whole organisation and of a sprint for all spaces are not theirs to read (owner, 12 Dec 2026). */
export const notesOpenTo = (role: string | null, scope: { type: string; id: string }): boolean =>
  role !== 'guest' || (scope.type !== 'org' && !(scope.type === 'sprint' && scope.id.endsWith(':all')));
