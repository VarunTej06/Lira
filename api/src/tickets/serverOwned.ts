import { randomUUID } from 'node:crypto';
import type { Level } from '../access/access.service';
import { STATUS_LOG_MAX } from './schemas';
import { STATUS_LABELS } from './statusRules';

/** The person writing, as the history shows them. */
export interface Person { id: string; name: string }
export interface StatusChange { from: string; to: string; at: string }
interface Entry { id: string; type: string; author: string; authorInitials: string; description: string; oldValue?: string; newValue?: string; createdAt: string }
/** A file of a comment: a reference to a ticket attachment, with what the list needs to show it. */
export interface FileRef { id: string; name: string; size: number; type: string; createdAt: string }
export interface StoredComment { id: string; authorId?: string; content: string; updatedAt?: string; attachments?: FileRef[]; [key: string]: unknown }

const ACTIVITY_MAX = 2000;
export const COMMENTS_MAX = 500;
export const DONE = 'done';

/** Up to two capital letters from a name ("Asha Rao" gives "AR"); the same rule as the app's `initialsOf`. */
export const initialsOf = (name: string): string =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();

/** The log with one more move, by the server's clock; only the last STATUS_LOG_MAX are kept. */
export function appendStatusChange(log: StatusChange[] | null, from: string, to: string, at: Date): StatusChange[] {
  return [...(log ?? []), { from, to, at: at.toISOString() }].slice(-STATUS_LOG_MAX);
}

/** The new `resolvedAt` for a status move: the time when it reaches done, null to clear it on reopening, undefined to leave it. */
export function resolvedChange(from: string, to: string, at: Date): string | null | undefined {
  if (to === DONE && from !== DONE) return at.toISOString();
  if (from === DONE && to !== DONE) return null;
  return undefined;
}

const entry = (who: Person, at: Date, rest: Pick<Entry, 'type' | 'description'> & Partial<Entry>): Entry =>
  ({ id: randomUUID(), author: who.name, authorInitials: initialsOf(who.name), createdAt: at.toISOString(), ...rest });

/** The history entries are added to the end; only the last ACTIVITY_MAX are kept. */
export const appendActivity = (log: unknown, added: Entry[]): Entry[] => [...(Array.isArray(log) ? log as Entry[] : []), ...added].slice(-ACTIVITY_MAX);

/** The status as the app shows it ("In Progress"); a status it does not know is shown as stored. */
const labelOf = (status: string): string => STATUS_LABELS[status] ?? status;

const FIELD_LABELS: Record<string, string> = {
  assigneeId: 'assignee', parentId: 'parent', epicId: 'epic', dueDate: 'due date', startDate: 'start date', storyPoints: 'story points',
  timeEstimate: 'time estimate', timeLogged: 'time logged', blockedByIds: 'blockers', linkedIssues: 'links',
};
/** Changes that are bookkeeping, not something a person did: the history does not list them. */
const QUIET = new Set(['status', 'rank', 'assigneeInitials', 'sprintHistory', 'inheritedLabels', 'importedKey', 'epicLink', 'blocked', 'blockedByIds']);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The fields a request really changes (the app sends the whole draft, so unchanged ones are left out). */
export function changedFields(stored: Record<string, unknown>, changes: Record<string, unknown>): string[] {
  return Object.keys(changes).filter(name => !QUIET.has(name) && !same(stored[name], changes[name]));
}

/** One entry naming the fields changed; when it is one short text field, the old and the new value too. */
function fieldEntry(who: Person, at: Date, stored: Record<string, unknown>, changes: Record<string, unknown>, names: string[]): Entry {
  const description = `changed ${names.map(n => FIELD_LABELS[n] ?? n).join(', ')}`;
  const [only] = names;
  const [oldValue, newValue] = [stored[only], changes[only]];
  const short = names.length === 1 && [oldValue, newValue].every(v => v === undefined || v === null || (typeof v === 'string' && v.length <= 200));
  if (!short || only === 'description') return entry(who, at, { type: 'field_change', description });
  return entry(who, at, { type: 'field_change', description, oldValue: oldValue ? String(oldValue) : undefined, newValue: newValue ? String(newValue) : undefined });
}

/** `blockedAt` when `blocked` is switched on, null when it is switched off, undefined when nothing changes. */
export function blockedChange(was: unknown, now: unknown, at: Date): string | null | undefined {
  if (now === true && was !== true) return at.toISOString();
  if ((now === false || now === null) && was === true) return null;
  return undefined;
}

/** A subtask the ticket did not have yet gets the server's time; one it had keeps the time it was stored with. */
export function stampSubtasks(sent: unknown, stored: unknown, at: Date): unknown[] {
  const known = new Map((Array.isArray(stored) ? stored : []).map((s: { id?: string; createdAt?: string }) => [s.id, s.createdAt]));
  return (Array.isArray(sent) ? sent : []).map((s: { id: string }) => ({ ...s, createdAt: known.get(s.id) ?? at.toISOString() }));
}

/** What the server writes into a new ticket's document (its sprint, when none is named). An import (it has an `importedKey`) brings its own history and keeps it. */
export function createRecords(input: { importedKey?: string; blocked?: boolean; sprint?: string; subtasks: unknown[] }, who: Person, at: Date): Record<string, unknown> {
  if (input.importedKey) return {};
  const initials = initialsOf(who.name);
  const records: Record<string, unknown> = {
    // A ticket always carries its sprint, so no reader has to guess a month from a time zone: the UTC month of its creation unless the request names one.
    ...(input.sprint ? {} : { sprint: at.toISOString().slice(0, 7) }),
    reporter: who.name, reporterInitials: initials, watchers: [initials], activity: [entry(who, at, { type: 'created', description: 'created this issue' })],
    subtasks: stampSubtasks(input.subtasks, [], at),
  };
  if (input.blocked === true) records.blockedAt = at.toISOString();
  return records;
}

/** The most sprints kept in a ticket's carry-over list (the same cap as the schema). */
export const SPRINT_HISTORY_MAX = 100;

/** The sprint a ticket is in: the one it names, or (an older ticket, from before new ones were stamped, that names none) the month it was created, in UTC. The app uses the same UTC rule in the hosted edition. */
export function effectiveSprint(sprint: unknown, createdAt: string): string {
  return typeof sprint === 'string' && sprint !== '' ? sprint : createdAt.slice(0, 7);
}

/** The carry-over list with `from` added once, when the ticket moves from it to a later sprint; unchanged when it moves to an earlier or the same one. */
export function carryOver(history: unknown, from: string, to: string): string[] {
  const kept = Array.isArray(history) ? history.filter((h): h is string => typeof h === 'string') : [];
  return from < to && !kept.includes(from) ? [...kept, from].slice(-SPRINT_HISTORY_MAX) : kept;
}

/**
 * What the server writes into a ticket's document when closing a sprint moves it: the new sprint, the carry-over list and one history
 * entry. The entry names the sprints by their keys ("2026-11"), not by the names the app shows.
 */
export function sprintMoveRecords(doc: Record<string, unknown>, from: string, to: string, who: Person, at: Date): Record<string, unknown> {
  const moved = entry(who, at, { type: 'field_change', description: `moved from ${from} to ${to}`, oldValue: from, newValue: to });
  return { sprint: to, sprintHistory: carryOver(doc.sprintHistory, from, to), activity: appendActivity(doc.activity, [moved]) };
}

/** What the ticket is now, for comparing with a request: the stored document with the columns that are not in it. */
export type Stored = Record<string, unknown> & { status: string };

/** What the server writes into the document when a ticket is updated: status log, done time, history, blocked time, new subtasks. */
export function updateRecords(stored: Stored, changes: Record<string, unknown>, who: Person, at: Date): Record<string, unknown> {
  const records: Record<string, unknown> = {};
  const added: Entry[] = [];
  if (typeof changes.status === 'string' && changes.status !== stored.status) {
    records.statusLog = appendStatusChange(stored.statusLog as StatusChange[] | null ?? null, stored.status, changes.status, at);
    const resolved = resolvedChange(stored.status, changes.status, at);
    if (resolved !== undefined) records.resolvedAt = resolved;
    added.push(entry(who, at, { type: 'status_change', description: 'changed status', oldValue: labelOf(stored.status), newValue: labelOf(changes.status) }));
  }
  const names = changedFields(stored, changes);
  if (names.length > 0) added.push(fieldEntry(who, at, stored, changes, names));
  if (added.length > 0) records.activity = appendActivity(stored.activity, added);
  const blocked = 'blocked' in changes ? blockedChange(stored.blocked, changes.blocked, at) : undefined;
  if (blocked !== undefined) records.blockedAt = blocked;
  if (typeof changes.sprint === 'string' && typeof stored.createdAt === 'string') {
    const history = carryOver(stored.sprintHistory, effectiveSprint(stored.sprint, stored.createdAt), changes.sprint);
    if (history.length !== (Array.isArray(stored.sprintHistory) ? stored.sprintHistory.length : 0)) records.sprintHistory = history;
  }
  if (changes.subtasks !== undefined) records.subtasks = stampSubtasks(changes.subtasks, stored.subtasks, at);
  return records;
}

/** The comment as the server records it: the person and the time are the server's, never the request's. */
export const buildComment = (who: Person, content: string, at: Date, attachments: FileRef[] = []) =>
  ({ id: randomUUID(), author: who.name, authorInitials: initialsOf(who.name), authorId: who.id, content, createdAt: at.toISOString(), ...(attachments.length > 0 ? { attachments } : {}) });

/** Only a comment's author may edit it; one with no author (imported, or from before) only someone who manages the space. */
export const canEditComment = (comment: Pick<StoredComment, 'authorId'>, userId: string, level: Level): boolean =>
  comment.authorId === undefined ? level === 'manage' : comment.authorId === userId;
