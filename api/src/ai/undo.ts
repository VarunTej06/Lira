import { ConflictException } from '@nestjs/common';
import { z } from 'zod';

/** How long a person can undo what Viva did for them (ADR-0014). The snapshots hold ticket text, so this is also how long it is kept. */
export const UNDO_HOURS = 24;

export const undoSchema = z.strictObject({ undoId: z.uuid() });
export type UndoInput = z.infer<typeof undoSchema>;

/** What was stored when the preview was applied, read back through its schema before anything is restored. */
const beforeRow = z.object({
  id: z.number().int(), key: z.string(), spaceId: z.number().int(), version: z.number().int(), parentId: z.number().int().nullable(), epicId: z.number().int().nullable(),
  type: z.string(), status: z.string(), priority: z.string(), title: z.string(), assigneeId: z.string().nullable(), rank: z.number(), doc: z.record(z.string(), z.unknown()),
});
export const storedBefore = z.array(beforeRow);
export const storedCreated = z.array(z.object({ id: z.number().int(), key: z.string(), spaceId: z.number().int() }));
export const storedAfter = z.record(z.string(), z.number().int());

/** A ticket the undo expects to find at exactly this version. */
export interface Expected { id: number; key: string; version: number }

/** The keys of tickets that are gone or no longer at the version Viva left them, in the order given. Anything but an exact match means someone changed it since. */
export function changedSince(expected: readonly Expected[], current: ReadonlyMap<number, number>): string[] {
  return expected.filter(e => current.get(e.id) !== e.version).map(e => e.key);
}

/** The tickets (by key) that were edited, or that gained a file or a child, since the preview was applied. Nothing was undone. */
export class UndoConflict extends ConflictException {
  constructor(readonly tickets: string[]) {
    super({ code: 'ai_undo_conflict', message: `These tickets changed after Viva's change, so nothing was undone: ${tickets.join(', ')}.` });
  }
}

/** Why an undo cannot be claimed, from what the database says about the row; unknown when the person has no such undo. */
export type UndoRefusal = { http: 404 | 409 | 410; code: string; message: string; outcome: 'unknown' | 'expired' | 'used' };
export function undoRefusalFor(row: { undone: boolean } | undefined): UndoRefusal {
  if (!row) return { http: 404, code: 'not_found', message: 'Not found.', outcome: 'unknown' };
  if (row.undone) return { http: 409, code: 'ai_undo_used', message: 'This change was already undone.', outcome: 'used' };
  return { http: 410, code: 'ai_undo_expired', message: `Viva's changes can be undone for ${UNDO_HOURS} hours. This one can no longer be undone.`, outcome: 'expired' };
}
