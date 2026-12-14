import { z } from 'zod';
import { noteSessionEnded } from './sessionGuard';

/**
 * Viva's writes on the server (ADR-0014): a message may come back with a stored preview, Confirm applies exactly that preview,
 * Undo takes it back. Nothing here throws for a refusal: every call answers with the data or with an error code and a sentence to show.
 * The server is the authority; the sentences below only say its refusals in words a person can act on.
 */
export type VivaErrorCode =
  | 'ai_off' | 'ai_writes_off' | 'ai_rate_limited' | 'ai_budget_reached' | 'ai_unavailable'
  | 'ai_preview_expired' | 'ai_preview_used' | 'ai_preview_conflict' | 'ai_preview_invalid'
  | 'ai_undo_expired' | 'ai_undo_used' | 'ai_undo_conflict' | 'status_step' | 'not_found' | 'network' | 'other';

export type VivaResult<T> = { ok: true; data: T } | { ok: false; code: VivaErrorCode; status: number; message: string };

const SENTENCES: Record<Exclude<VivaErrorCode, 'other'>, string> = {
  ai_off: 'Viva is turned off for this workspace. An Owner or Admin can turn it on in Settings.',
  ai_writes_off: 'Viva can answer but cannot make changes in this workspace.',
  ai_rate_limited: 'You have asked Viva a lot in the last hour. Try again in a while.',
  ai_budget_reached: 'This workspace has used its Viva allowance for the month. An Owner or Admin can raise it in Settings.',
  ai_unavailable: 'Viva could not be reached just now. Try again in a moment.',
  ai_preview_expired: 'This preview ran out of time. Ask Viva again.',
  ai_preview_used: 'This proposal was already applied or dropped, so nothing was changed.',
  ai_preview_conflict: 'A ticket changed since Viva proposed this, so nothing was changed. Ask again.',
  ai_preview_invalid: 'Viva could not make a usable proposal from that. Nothing was changed. Try asking in other words.',
  ai_undo_expired: 'It is too late to undo this one. Undo is kept for 24 hours.',
  ai_undo_used: 'This was already undone.',
  ai_undo_conflict: 'A ticket changed after Viva edited it, so undoing would overwrite that work. Nothing was changed.',
  status_step: 'Your access to this space lets you move a ticket one step at a time. Someone who manages the space can do this.',
  not_found: 'Viva could not find that proposal. Ask again.',
  network: 'Could not reach the server. Check your connection and try again.',
};

const CODES = new Set<string>(Object.keys(SENTENCES));
const isKnown = (code: unknown): code is Exclude<VivaErrorCode, 'other'> => typeof code === 'string' && CODES.has(code);

const HEADERS = { 'Content-Type': 'application/json', 'X-Requested-With': 'liraspaces' }; // the API refuses a change without this header
const base = (orgId: string) => `/api/orgs/${encodeURIComponent(orgId)}/ai`;

const iso = z.string().refine(v => !Number.isNaN(Date.parse(v)), 'not a date');
const ref = z.object({ id: z.number(), key: z.string() });
const MessageSchema = z.object({
  reply: z.string(),
  preview: z.object({
    id: z.string(), summary: z.array(z.string()), changes: z.array(z.unknown()), expiresAt: iso,
    dropped: z.array(z.object({ index: z.number(), reason: z.string() })).default([]),
  }).optional(),
  dropped: z.array(z.object({ index: z.number(), reason: z.string() })).optional(),
  notice: z.object({ code: z.string(), message: z.string() }).optional(),
});
const ConfirmSchema = z.object({
  previewId: z.string(),
  applied: z.object({ created: z.array(ref), updated: z.array(ref.extend({ version: z.number() })) }),
  undoId: z.string(), undoUntil: iso,
});
const UndoSchema = z.object({ undoId: z.string(), restored: z.array(ref.extend({ version: z.number() })), removed: z.array(ref) });

export type VivaMessage = z.infer<typeof MessageSchema>;
export type VivaPreview = NonNullable<VivaMessage['preview']>;
export type VivaApplied = z.infer<typeof ConfirmSchema>;
export type VivaUndone = z.infer<typeof UndoSchema>;

const failure = (status: number, code: VivaErrorCode, message?: string): VivaResult<never> =>
  ({ ok: false, code, status, message: message ?? (code === 'other' ? SENTENCES.network : SENTENCES[code]) });

async function call<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<VivaResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', headers: HEADERS, credentials: 'same-origin', body: JSON.stringify(body) });
  } catch {
    return failure(0, 'network');
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    noteSessionEnded(path, { ok: false, status: res.status, message: '' });
    const error = (json as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    if (isKnown(error?.code)) return failure(res.status, error.code);
    return failure(res.status, 'other', typeof error?.message === 'string' ? error.message : 'Something went wrong. Try again in a moment.');
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? { ok: true, data: parsed.data } : failure(res.status, 'other', 'Viva sent an answer the app could not read. Nothing was changed. Try again.');
}

/** Sends what the person typed. The answer is a reply, and a stored preview when Viva proposes changes. */
export const sendVivaMessage = (orgId: string, message: string, spaceId?: number) =>
  call(`${base(orgId)}/message`, { message, ...(spaceId ? { spaceId } : {}) }, MessageSchema);

/** Applies the stored preview, exactly as it was shown. */
export const confirmVivaPreview = (orgId: string, previewId: string) => call(`${base(orgId)}/confirm`, { previewId }, ConfirmSchema);

/** Takes back what a confirmed preview did. */
export const undoVivaChange = (orgId: string, undoId: string) => call(`${base(orgId)}/undo`, { undoId }, UndoSchema);
