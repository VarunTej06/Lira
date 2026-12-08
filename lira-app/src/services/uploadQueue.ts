import { pushToast } from '../components/common/toastStore';
import { currentTimeMs } from '../utils/clock';
import { isSettled, phaseOfStatus, type UploadPhase } from '../utils/attachmentStatus';
import { must } from '../utils/must';
import { reportError } from '../utils/reportError';
import { listAttachments, uploadAttachment, type ServerAttachment } from './attachmentsApi';
import type { AuthResult } from './authApi';
import { LIVE_EVENT } from './hostedLive';

/**
 * Hosted edition (ADR-0016): every file on its way to a ticket lives here, outside any screen, so closing the ticket or opening
 * another page does not stop it and several can run at once. A file is `uploading`, then `checking` while the server scans it,
 * then `clean`, `blocked` or `scan_failed`; a refused or dropped upload is `upload_failed` and can be retried.
 */
export interface UploadItem {
  id: string;
  /** The id the screen gave the file before it had a server id (a comment's draft chip), so that chip can find its upload. */
  clientId?: string;
  orgId: string;
  ticketId: number;
  name: string;
  size: number;
  phase: UploadPhase;
  percent: number;
  /** The server's id for the file, once it is stored. */
  attachmentId?: string;
  message?: string;
  /** Found already being checked (not started here): its end is not announced with a popup. */
  quiet?: boolean;
  /** When the check began (or, for a file that could not be checked, when that was decided), for the one-minute limit the server also keeps. */
  since?: number;
}

export const POLL_MS = 5_000;
/** The malware check has a minute; the server gives up on it at the same time. */
export const CHECK_LIMIT_MS = 60_000;
/** After giving up, a late result is still waited for (through the server's change notice only, no polling) for this long. */
export const LATE_LIMIT_MS = 10 * 60_000;

let items: readonly UploadItem[] = [];
let counter = 0;
const files = new Map<string, File>();
const listeners = new Set<() => void>();
export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const snapshot = (): readonly UploadItem[] => items;

let poll: number | undefined;
let listening = false;
let lateTimer: number | undefined;
let inFlight = false;
const check = () => { void refreshChecking().catch(reportError('check the uploaded files')); };
const hear = (e: Event) => { if (e instanceof CustomEvent && e.detail === 'attachment') check(); };

/** A file that could not be checked but whose late result is still welcome. */
const awaitsLate = (i: UploadItem, now: number): boolean => i.phase === 'scan_failed' && i.attachmentId !== undefined && now - (i.since ?? 0) < LATE_LIMIT_MS;

/**
 * Replaces the list, tells the screens, and keeps the 5-second fallback poll on only while a file is being checked. The realtime
 * listener stays on a little longer, for a late result of a check that was given up on.
 */
function commit(next: readonly UploadItem[]): void {
  items = next;
  const waiting = next.some(i => i.phase === 'checking');
  const now = currentTimeMs();
  const late = next.some(i => awaitsLate(i, now));
  if (waiting && poll === undefined) poll = window.setInterval(check, POLL_MS);
  if (!waiting && poll !== undefined) { window.clearInterval(poll); poll = undefined; }
  if ((waiting || late) && !listening) { window.addEventListener(LIVE_EVENT, hear); listening = true; }
  if (!waiting && !late && listening) { window.removeEventListener(LIVE_EVENT, hear); listening = false; }
  if (late && lateTimer === undefined) lateTimer = window.setTimeout(() => { lateTimer = undefined; commit(items); }, LATE_LIMIT_MS);
  if (!late && lateTimer !== undefined) { window.clearTimeout(lateTimer); lateTimer = undefined; }
  listeners.forEach(l => { l(); });
}

const patch = (id: string, change: Partial<UploadItem>) => { commit(items.map(i => (i.id === id ? { ...i, ...change } : i))); };

/** One popup per file when its check ends. A malware alert stays until closed; the success one has a View action. */
function announce(item: UploadItem): void {
  if (item.quiet) return;
  if (item.phase === 'clean') pushToast({ kind: 'success', text: `${item.name} uploaded`, view: { ticketId: item.ticketId } });
  if (item.phase === 'blocked') pushToast({ kind: 'danger', text: `Malware detected in ${item.name}`, detail: 'It was not added.' });
  if (item.phase === 'scan_failed') pushToast({ kind: 'warning', text: `${item.name} could not be checked` });
}

function moveTo(id: string, phase: UploadPhase, attachmentId: string): void {
  patch(id, { phase, attachmentId, percent: 100, since: currentTimeMs() });
  const item = items.find(i => i.id === id);
  if (item && isSettled(phase)) announce(item);
}

const reason = (r: Extract<AuthResult<unknown>, { ok: false }>) => r.fields?.type ?? r.fields?.size ?? r.fields?.name ?? r.message;

async function run(id: string): Promise<AuthResult<ServerAttachment>> {
  const item = must(items.find(i => i.id === id));
  patch(id, { phase: 'uploading', percent: 0, message: undefined });
  const result = await uploadAttachment(item.orgId, item.ticketId, must(files.get(id)), percent => { patch(id, { percent }); });
  if (!result.ok) { patch(id, { phase: 'upload_failed', message: `${item.name}: ${reason(result)}` }); return result; }
  files.delete(id);
  moveTo(id, phaseOfStatus(result.data.status), result.data.id);
  return result;
}

/** Starts sending a file at once, alongside any others. `done` ends when the upload is stored (the check may still be running) or refused. */
export function enqueueUpload(orgId: string, ticketId: number, file: File, clientId?: string): { id: string; done: Promise<AuthResult<ServerAttachment>> } {
  counter += 1;
  const id = `upload-${counter}`;
  files.set(id, file);
  commit([...items, { id, clientId, orgId, ticketId, name: file.name || 'pasted-file', size: file.size, phase: 'uploading', percent: 0 }]);
  return { id, done: run(id) };
}

export function retryUpload(id: string): void {
  if (items.some(i => i.id === id && i.phase === 'upload_failed')) void run(id).catch(reportError('retry an upload'));
}

/** Takes a file off the list (a failed upload the person gave up on; the comment flow, which reports its own failures). */
export function dismissUpload(id: string): void {
  files.delete(id);
  commit(items.filter(i => i.id !== id));
}

/** The file was removed from the ticket: nothing is left to wait for or to show. */
export function forgetAttachment(attachmentId: string): void {
  commit(items.filter(i => i.attachmentId !== attachmentId));
}

/** A file that could not be checked becomes clean or blocked when the server later says so; any other answer leaves it. */
function lateResult(item: UploadItem, row: ServerAttachment | undefined, now: number): UploadPhase {
  if (!row || !awaitsLate(item, now)) return item.phase;
  const phase = phaseOfStatus(row.status);
  return phase === 'clean' || phase === 'blocked' ? phase : item.phase;
}

/**
 * What the server says now about one ticket's files: a file being checked moves on to its result (or off the list if it is gone),
 * and a file found still being checked that this tab did not start is watched too, without a popup.
 */
export function applyRows(orgId: string, ticketId: number, rows: readonly ServerAttachment[]): void {
  const mine = (i: UploadItem) => i.orgId === orgId && i.ticketId === ticketId;
  const known = new Set(items.filter(mine).map(i => i.attachmentId));
  const added = rows.filter(r => phaseOfStatus(r.status) === 'checking' && !known.has(r.id))
    .map((r): UploadItem => ({ id: `found-${r.id}`, orgId, ticketId, name: r.name, size: r.size, phase: 'checking', percent: 100, attachmentId: r.id, quiet: true, since: currentTimeMs() }));
  const settled: UploadItem[] = [];
  const now = currentTimeMs();
  const next = items.filter(i => !(mine(i) && i.phase === 'checking' && !rows.some(r => r.id === i.attachmentId))).map(i => {
    const row = rows.find(r => r.id === i.attachmentId);
    const phase = mine(i) && i.phase === 'checking' ? phaseOfStatus(row?.status) : mine(i) ? lateResult(i, row, now) : i.phase;
    if (phase === i.phase) return i;
    const moved = { ...i, phase, since: now };
    settled.push(moved);
    return moved;
  });
  commit([...next, ...added]);
  settled.forEach(announce);
}

/** Looks again at every ticket that has a file being checked; a check that has run past the limit is given up on. */
export async function refreshChecking(): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  try {
    const now = currentTimeMs();
    for (const item of items.filter(i => i.phase === 'checking' && now - (i.since ?? now) > CHECK_LIMIT_MS)) moveTo(item.id, 'scan_failed', must(item.attachmentId));
    const tickets = new Map(items.filter(i => i.phase === 'checking' || awaitsLate(i, now)).map(i => [`${i.orgId}/${i.ticketId}`, i]));
    for (const { orgId, ticketId } of tickets.values()) {
      const rows = await listAttachments(orgId, ticketId);
      if (rows.ok) applyRows(orgId, ticketId, rows.data);
    }
  } finally {
    inFlight = false;
  }
}

/** For tests: forget everything and stop the poll. */
export function resetUploadQueue(): void {
  files.clear();
  commit([]);
}
