import { z } from 'zod';
import { must } from '../common/must';
import { STATUSES } from '../tickets/statusRules';

/** A key from the context the model was given, never a database id. */
const ticketRef = z.string().regex(/^[A-Z][A-Z0-9]{0,9}-\d{1,7}$/);
const title = z.string().trim().min(1).max(200);

/**
 * What a model may propose (ADR-0014). Three kinds only; none deletes, changes access, moves a ticket between spaces or
 * changes settings. Every object is strict, so one extra field fails the whole output.
 */
export const proposedChange = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('create_ticket'), spaceKey: z.string().max(10), type: z.enum(['task', 'bug', 'epic']), title, parentKey: ticketRef.optional() }),
  z.strictObject({ kind: z.literal('set_status'), ticket: ticketRef, status: z.string().min(1).max(50) }),
  z.strictObject({ kind: z.literal('add_subtasks'), ticket: ticketRef, titles: z.array(title).min(1).max(10) }),
]);

export const MAX_REPLY = 4000;
export const modelOutput = z.strictObject({
  reply: z.string().max(MAX_REPLY),
  changes: z.array(proposedChange).max(20).default([]),
});

export type ProposedChange = z.infer<typeof proposedChange>;
export type ModelOutput = z.infer<typeof modelOutput>;

/** What the caller was shown: each ticket key with the key of its space, and each space key with whether the caller may edit it. */
export interface ProposalContext { tickets: ReadonlyMap<string, string>; spaces: ReadonlyMap<string, boolean> }

export type DropReason = 'unknown_ticket' | 'unknown_space' | 'read_only' | 'parent_other_space' | 'unknown_status';
export interface Dropped { index: number; reason: DropReason }

function spaceOf(change: ProposedChange, ctx: ProposalContext): { space: string } | { reason: DropReason } {
  const named = change.kind === 'create_ticket' ? change.parentKey : change.ticket;
  const ticketSpace = named === undefined ? undefined : ctx.tickets.get(named);
  if (named !== undefined && ticketSpace === undefined) return { reason: 'unknown_ticket' };
  if (change.kind !== 'create_ticket') return { space: must(ticketSpace) };
  if (!ctx.spaces.has(change.spaceKey)) return { reason: 'unknown_space' };
  if (ticketSpace !== undefined && ticketSpace !== change.spaceKey) return { reason: 'parent_other_space' };
  return { space: change.spaceKey };
}

/** Why one change is refused, or null when it names only things in the context and only spaces the caller may edit. */
function refusal(change: ProposedChange, ctx: ProposalContext): DropReason | null {
  const found = spaceOf(change, ctx);
  if ('reason' in found) return found.reason;
  if (ctx.spaces.get(found.space) !== true) return 'read_only';
  return change.kind === 'set_status' && !(STATUSES as readonly string[]).includes(change.status) ? 'unknown_status' : null;
}

/** Keeps the changes that name only tickets and spaces the caller was given and may edit; says which others were dropped and why, never why in the model's words. */
export function checkAgainstContext(changes: readonly ProposedChange[], ctx: ProposalContext): { kept: ProposedChange[]; dropped: Dropped[] } {
  const kept: ProposedChange[] = [];
  const dropped: Dropped[] = [];
  changes.forEach((change, index) => {
    const reason = refusal(change, ctx);
    if (reason) dropped.push({ index, reason });
    else kept.push(change);
  });
  return { kept, dropped };
}

export type ParsedText = { kind: 'prose'; reply: string } | { kind: 'output'; output: ModelOutput } | { kind: 'rejected'; reason: 'not_json' | 'schema' };

const FENCE = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;

/**
 * The model is asked for one JSON object. Text that is that object (bare, or in one markdown fence) is checked against the
 * schema. Text that does not look like a JSON object at all (prose, or a line that merely starts with a bracketed ticket key) is a plain
 * answer and has no changes. Text that starts like a JSON object but does not parse, or parses but does not fit, is rejected: it is never shown or stored, because it may be half a proposal.
 */
export function parseModelText(text: string): ParsedText {
  const trimmed = text.trim();
  const body = FENCE.exec(trimmed)?.[1] ?? trimmed;
  let json: unknown;
  try { json = JSON.parse(body); } catch {
    return /^(\{|```)/.test(trimmed) ? { kind: 'rejected', reason: 'not_json' } : { kind: 'prose', reply: trimmed.slice(0, MAX_REPLY) };
  }
  const parsed = modelOutput.safeParse(json);
  return parsed.success ? { kind: 'output', output: parsed.data } : { kind: 'rejected', reason: 'schema' };
}
