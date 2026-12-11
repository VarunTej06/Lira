import { z } from 'zod';
import { daysBetween, inWindow } from './entry-days';
import { SCOPES } from './schemas';

/** The longest a range of history may be, and the most entries one page of it holds. */
export const MAX_RANGE_DAYS = 31;
export const MAX_PAGE = 100;
export const DEFAULT_PAGE = 50;

const note = z.string().trim().max(2000, 'Use at most 2000 characters.');
const scopeId = z.string().regex(/^[A-Za-z0-9_.:-]{1,80}$/, 'Not an id.');
const scope = { scopeType: z.enum(SCOPES), scopeId: scopeId.optional() };
const version = z.number().int().positive();

/** A note for a space, project or sprint names which one; a note for the whole organisation names nothing (the same rule as a call). */
function checkScope(v: { scopeType: string; scopeId?: string }, ctx: z.RefinementCtx): void {
  const scoped = v.scopeType !== 'org';
  if (scoped && !v.scopeId) ctx.addIssue({ code: 'custom', path: ['scopeId'], message: 'Say which space, project or sprint this note is for.' });
  if (!scoped && v.scopeId) ctx.addIssue({ code: 'custom', path: ['scopeId'], message: 'A note for the whole organisation names nothing.' });
}

function checkDayWindow(v: { day: string }, ctx: z.RefinementCtx): void {
  if (!inWindow(v.day)) ctx.addIssue({ code: 'custom', path: ['day'], message: 'A note can be written or changed for today or yesterday only.' });
}

function checkRange(v: { from: string; to: string }, ctx: z.RefinementCtx): void {
  const days = daysBetween(v.from, v.to);
  if (days < 0) ctx.addIssue({ code: 'custom', path: ['to'], message: 'The end cannot be before the start.' });
  if (days > MAX_RANGE_DAYS) ctx.addIssue({ code: 'custom', path: ['to'], message: `Ask for at most ${MAX_RANGE_DAYS} days at a time.` });
}

/** Unknown fields are refused, so a `userId` or `orgId` in the body is an error: the writer is always the signed-in person. */
export const saveEntrySchema = z.strictObject({ ...scope, day: z.iso.date(), done: note, doing: note, blockers: note, version: version.optional() })
  .refine(v => v.done || v.doing || v.blockers, { message: 'Write at least one of the three.', path: ['done'] })
  .superRefine(checkScope).superRefine(checkDayWindow);
export const deleteEntrySchema = z.strictObject({ ...scope, day: z.iso.date(), version }).superRefine(checkScope).superRefine(checkDayWindow);
export const listEntriesQuery = z.strictObject({ ...scope, day: z.iso.date() }).superRefine(checkScope);
export const historyQuery = z.strictObject({
  ...scope, from: z.iso.date(), to: z.iso.date(), userId: z.uuid().optional(), cursor: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(MAX_PAGE).optional(),
}).superRefine(checkScope).superRefine(checkRange);

export type SaveEntry = z.infer<typeof saveEntrySchema>;
export type DeleteEntry = z.infer<typeof deleteEntrySchema>;
export type ListEntries = z.infer<typeof listEntriesQuery>;
export type HistoryQuery = z.infer<typeof historyQuery>;

/** Where the next page of history starts: the last row's day and id, opaque to the caller. */
export const encodeCursor = (day: string, id: string): string => Buffer.from(`${day}|${id}`).toString('base64url');

const CURSOR = /^(\d{4}-\d{2}-\d{2})\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
/** Null for a cursor this server did not make. */
export function decodeCursor(cursor: string): { day: string; id: string } | null {
  const m = CURSOR.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  return m ? { day: m[1], id: m[2] } : null;
}
