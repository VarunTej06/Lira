import { ConflictException } from '@nestjs/common';
import { STATUS_LABELS } from '../tickets/statusRules';
import type { Dropped, ProposedChange } from './actions';
import { flatten } from './context';

/** How long a person has to confirm what Viva proposed (ADR-0014). */
export const PREVIEW_MINUTES = 10;
/** Proposals one person may have waiting at once. */
export const MAX_PENDING_PREVIEWS = 5;

const TOO_MANY = { code: 'ai_too_many_previews', message: `You already have ${MAX_PENDING_PREVIEWS} changes from Viva waiting for you. Confirm them or let them expire (${PREVIEW_MINUTES} minutes), then ask again.` } as const;

export interface PreviewView { id: string; summary: string[]; changes: ProposedChange[]; dropped: Dropped[]; expiresAt: string }
export interface Notice { code: string; message: string }
export type MessageResult = { reply: string; preview?: PreviewView; notice?: Notice; dropped?: Dropped[] };
export type Stored = { id: string; expiresAt: Date };

const plain = (text: string): string => flatten(text, 200);
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One plain line for a change, written by the server from the stored change. Titles are shown as the text they are, never as markup. */
export function summaryLine(change: ProposedChange): string {
  switch (change.kind) {
    case 'set_status': return `Move ${change.ticket} to ${STATUS_LABELS[change.status] ?? plain(change.status)}`;
    case 'create_ticket': return `Create ${change.type} '${plain(change.title)}' in ${change.spaceKey}${change.parentKey ? ` under ${change.parentKey}` : ''}`;
    case 'add_subtasks': return `Add ${plural(change.titles.length, 'subtask')} to ${change.ticket}: ${change.titles.map(t => `'${plain(t)}'`).join(', ')}`;
  }
}

export const summaryOf = (changes: readonly ProposedChange[]): string[] => changes.map(summaryLine);

/** The tickets a change edits (so their versions are pinned); a new ticket's parent is only read. */
export function editedKeys(changes: readonly ProposedChange[]): string[] {
  return [...new Set(changes.flatMap(c => (c.kind === 'create_ticket' ? [] : [c.ticket])))];
}

/** Every ticket key a change names, to be read when it is applied. */
export function namedKeys(changes: readonly ProposedChange[]): string[] {
  return [...new Set(changes.flatMap(c => (c.kind === 'create_ticket' ? (c.parentKey ? [c.parentKey] : []) : [c.ticket])))];
}

/** What `message` answers with: the preview when one was stored, the reason when the person has too many, else just the words. */
export function answerFor(reply: string, kept: ProposedChange[], dropped: Dropped[], stored: Stored | 'too_many' | null): MessageResult {
  if (stored === 'too_many') return { reply, notice: TOO_MANY };
  if (stored) return { reply, preview: { id: stored.id, summary: summaryOf(kept), changes: kept, dropped, expiresAt: stored.expiresAt.toISOString() } };
  return dropped.length > 0 ? { reply, dropped } : { reply };
}

/** Why a preview cannot be confirmed, from what the database says about it; undefined when the person has no such preview. */
export type Refusal = { http: 404 | 409 | 410; code: string; message: string; outcome: 'unknown' | 'expired' | 'used' | 'conflict' };
export function refusalFor(row: { status: string } | undefined): Refusal {
  if (!row) return { http: 404, code: 'not_found', message: 'Not found.', outcome: 'unknown' };
  if (row.status === 'conflict') return { http: 409, code: 'ai_preview_conflict', message: 'Tickets changed after Viva made this proposal, so nothing was applied. Ask again.', outcome: 'conflict' };
  if (row.status === 'applied' || row.status === 'cancelled') return { http: 409, code: 'ai_preview_used', message: 'This proposal was already used.', outcome: 'used' };
  return { http: 410, code: 'ai_preview_expired', message: `This proposal expired after ${PREVIEW_MINUTES} minutes. Ask Viva again.`, outcome: 'expired' };
}

/** The tickets changed since the preview was made. Nothing was applied. */
export class PreviewConflict extends ConflictException {
  constructor(readonly tickets: string[]) {
    super({ code: 'ai_preview_conflict', message: `These tickets changed after Viva made this proposal, so nothing was applied: ${tickets.join(', ')}. Ask again.`, tickets });
  }
}
