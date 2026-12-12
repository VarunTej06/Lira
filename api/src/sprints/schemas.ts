import { z } from 'zod';

const MAX_SPACE_ID = 2_147_483_647;

/** A space's number, or "all" for a sprint that covers every space. */
export const scopeSchema = z.string().regex(/^(all|[1-9][0-9]{0,9})$/, 'Not a valid scope.').refine(s => s === 'all' || Number(s) <= MAX_SPACE_ID, 'Not a valid scope.');

const isRealDate = (year: number, month: number, day: number): boolean => {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
};

/** "YYYY-MM" for a month, "YYYY-MM-DD" (the start day) for a custom sprint; the date must exist. */
export const keySchema = z.string().regex(/^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$/, 'Not a valid sprint.').refine(k => {
  const [y, m, d] = k.split('-').map(Number);
  return isRealDate(y, m, d ?? 1);
}, 'Not a valid sprint.');

const line = z.string().max(1000, 'Use at most 1000 characters.');
const retroSchema = z.strictObject({
  wentWell: z.array(line).max(50), didnt: z.array(line).max(50),
  actions: z.array(z.strictObject({ text: line, done: z.boolean() })).max(50),
  savedAt: z.iso.datetime({ offset: true }).optional(),
});

const defSchema = z.strictObject({
  end: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, 'Use a date like 2026-12-18.').refine(k => keySchema.safeParse(k).success, 'Not a valid date.'),
  kind: z.enum(['weekly', 'biweekly', 'days']),
  name: z.string().trim().max(80, 'Use at most 80 characters.').nullable().optional(),
});

const spaceIds = z.array(z.number().int().min(1).max(MAX_SPACE_ID)).max(200).refine(ids => new Set(ids).size === ids.length, 'Name each space once.');

/**
 * What a person may change on a sprint. `null` clears a field. The time and person that closed it, and the time it was deleted, are the
 * server's: they are not accepted here, so a request cannot set them (the strict object refuses the field).
 */
export const patchSprintSchema = z.strictObject({
  version: z.number().int().min(1).optional(),
  goal: z.string().max(500, 'Use at most 500 characters.').nullable().optional(),
  capacity: z.number().int().min(0).max(100000).nullable().optional(),
  retro: retroSchema.nullable().optional(),
  spaceIds: spaceIds.nullable().optional(),
  planned: z.boolean().optional(),
  def: defSchema.nullable().optional(),
}).refine(v => Object.keys(v).some(k => k !== 'version'), { message: 'Nothing to change.' });

/** The sprint to move open tickets to, and optionally the retro to store with the close (a Member with Manage may close but not PATCH). */
export const closeSprintSchema = z.strictObject({ target: keySchema, retro: retroSchema.optional() });

export type PatchSprint = z.infer<typeof patchSprintSchema>;
export type CloseSprint = z.infer<typeof closeSprintSchema>;
