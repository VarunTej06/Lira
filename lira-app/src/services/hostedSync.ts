import Dexie, { type Transaction } from 'dexie';
import { db } from '../db/db';
import type { Issue } from '../types/issue';
import type { Space } from '../types/space';
import { activeOrg } from '../utils/hostedOrg';
import {
  createSpaceOnServer, createTicketOnServer, deleteSpaceOnServer, deleteTicketOnServer, listSpaces, listTickets, updateSpaceOnServer, updateTicketOnServer,
} from './workspaceApi';
import { must } from '../utils/must';
import { assignablePeople } from '../hooks/useAssignees';
import { alertDialog } from '../components/common/dialogStore';
import { resolveAssignee } from '../utils/assigneeIds';
import { reportError } from '../utils/reportError';

/**
 * Hosted edition: the server is the only copy that counts (ADR-0005, ADR-0010). The browser's database is a cache that makes pages
 * load fast; it is filled from the server at start, and every change made to it is sent to the server a moment later. Nothing is
 * seeded and nothing is kept only here: if the server cannot be reached the change stays queued and is tried again.
 */
const DELAY_MS = 300;
const RETRY_MS = 5000;

/** Transactions that write the server's answer into the cache. Their writes are not sent back. Marked per transaction, so a person's own edit made at the same moment is still queued. */
const fromServer = new WeakSet<Transaction>();
let hooked = false;
const dirtySpaces = new Set<number>();
const dirtyIssues = new Set<number>();
const deletedSpaces = new Map<number, number>();
/** The space is kept with the version so a refused delete can fetch that space's tickets again. */
const deletedIssues = new Map<number, { version: number; spaceId: number }>();
/** A ticket whose assignee was changed here and not yet confirmed by the server: what it was before, and whether the change named a person (a name only) or came with their id. */
interface AssigneeEdit { before: Pick<Issue, 'assignee' | 'assigneeId' | 'assigneeInitials'>; byName: boolean }
const assigneeEdits = new Map<number, AssigneeEdit>();
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> = Promise.resolve();

const orgOrThrow = (): string => {
  const org = activeOrg();
  if (!org) throw new Error('Not signed in to an organisation.');
  return org;
};

/** Writes to the cache without queueing them for the server. */
function quietly<T>(write: () => Promise<T>): Promise<T> {
  return db.transaction('rw', db.spaces, db.issues, async () => { fromServer.add(Dexie.currentTransaction); return write(); });
}

/** What is still waiting to be sent to the server, so that bringing in other people's changes never overwrites it. */
export const waitingIssues = (): ReadonlySet<number> => new Set([...dirtyIssues, ...deletedIssues.keys()]);
export const waitingSpaces = (): ReadonlySet<number> => new Set([...dirtySpaces, ...deletedSpaces.keys()]);
/** Writes the server's answer to the cache without sending it back. */
export const writeFromServer = quietly;

/** Fills the cache from the server. The cache is replaced, not merged: whatever it held before is not the truth. */
export async function initHostedSync(): Promise<void> {
  const org = orgOrThrow();
  const spaces = await listSpaces(org);
  if (!spaces.ok) throw new Error(spaces.message);
  const tickets = await Promise.all(spaces.data.map(space => listTickets(org, must(space.id))));
  const failed = tickets.find(t => !t.ok);
  if (failed && !failed.ok) throw new Error(failed.message);
  await quietly(async () => {
    await db.spaces.clear();
    await db.issues.clear();
    await db.spaces.bulkPut(spaces.data);
    await db.issues.bulkPut(tickets.flatMap(t => (t.ok ? t.data : [])));
  });
  registerHooks();
}

function schedule(delay = DELAY_MS): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = undefined; running = running.then(sendQueued).catch(reportError('send the queued changes')); }, delay);
}

function registerHooks(): void {
  if (hooked) return;
  hooked = true;
  db.issues.hook('updating', (mods, id, row, tx) => {
    if (fromServer.has(tx)) return;
    dirtyIssues.add(Number(id));
    if ('assignee' in mods || 'assigneeId' in mods) {
      const before = assigneeEdits.get(Number(id))?.before ?? { assignee: row.assignee, assigneeId: row.assigneeId, assigneeInitials: row.assigneeInitials };
      assigneeEdits.set(Number(id), { before, byName: !('assigneeId' in mods) });
    }
    schedule();
  });
  db.spaces.hook('updating', (_mods, id, _row, tx) => { if (!fromServer.has(tx)) { dirtySpaces.add(Number(id)); schedule(); } });
  db.issues.hook('deleting', (id, row, tx) => {
    if (fromServer.has(tx)) return;
    dirtyIssues.delete(Number(id));
    if (row.version) { deletedIssues.set(Number(id), { version: row.version, spaceId: row.spaceId }); schedule(); }
  });
  db.spaces.hook('deleting', (id, row, tx) => {
    if (fromServer.has(tx)) return;
    dirtySpaces.delete(Number(id));
    if (row.version) { deletedSpaces.set(Number(id), row.version); schedule(); }
  });
}

/** After a refusal for a stale version, the server's copy replaces ours: someone else changed it first. */
async function reloadSpaces(org: string): Promise<void> {
  const all = await listSpaces(org);
  if (all.ok) await quietly(() => db.spaces.bulkPut(all.data));
}

async function reloadTickets(org: string, spaceId: number): Promise<void> {
  const tickets = await listTickets(org, spaceId);
  if (tickets.ok) await quietly(() => db.issues.bulkPut(tickets.data));
}

/** A refusal other than a stale version (400, 403, ...) is final: the same change would be refused again, so it is never re-sent. */
const isFinal = (status: number): boolean => status >= 400 && status < 500 && status !== 409;
type Refusal = { status: number; message: string; fields?: Record<string, string> };

function tell(title: string, message: string): void {
  void alertDialog({ title, message }).catch(reportError('say why a change was not saved'));
}

/** Puts the server's copy of a refused ticket back in the cache (or leaves the cache for the next refresh when it cannot be fetched) and says why, once. */
async function refuseTicket(org: string, id: number, spaceId: number, r: Refusal): Promise<void> {
  assigneeEdits.delete(id);
  const fresh = await listTickets(org, spaceId);
  const server = fresh.ok ? fresh.data.find(t => t.id === id) : undefined;
  if (server) await quietly(() => db.issues.put(server));
  tell(r.fields?.assigneeId ? 'Assignee not changed' : 'Change not saved', r.fields?.assigneeId ?? r.message);
}

/** Spaces first: when the server refuses one, its tickets (deleted in the cache with it) are refused too, and the person is told once, not once per ticket. A refused delete puts the server's copy back, since the row is already gone from the screen. */
async function sendDeletes(org: string): Promise<boolean> {
  let ok = true;
  const refusedSpaces = new Set<number>();
  const restoreTickets = new Set<number>();
  for (const [id, version] of [...deletedSpaces]) {
    const r = await deleteSpaceOnServer(org, id, version);
    if (r.ok || r.status === 404) deletedSpaces.delete(id);
    else if (isFinal(r.status) || r.status === 409) { deletedSpaces.delete(id); refusedSpaces.add(id); restoreTickets.add(id); tell('Not deleted', r.message); }
    else ok = false;
  }
  for (const [id, { version, spaceId }] of [...deletedIssues]) {
    const r = await deleteTicketOnServer(org, id, version);
    if (r.ok || r.status === 404) deletedIssues.delete(id);
    else if (isFinal(r.status) || r.status === 409) {
      deletedIssues.delete(id); restoreTickets.add(spaceId);
      if (!refusedSpaces.has(spaceId)) tell('Not deleted', r.message);
    } else ok = false;
  }
  if (refusedSpaces.size) await reloadSpaces(org);
  await Promise.all([...restoreTickets].map(spaceId => reloadTickets(org, spaceId)));
  return ok;
}

async function sendSpaces(org: string): Promise<boolean> {
  let ok = true;
  for (const id of [...dirtySpaces]) {
    const row = await db.spaces.get(id);
    dirtySpaces.delete(id);
    if (!row?.version) continue;
    const r = await updateSpaceOnServer(org, id, row.version, { name: row.name, icon: row.icon, color: row.color, description: row.description });
    if (r.ok) await quietly(() => db.spaces.update(id, { version: r.data.version }));
    else if (r.status === 409) await reloadSpaces(org);
    else if (r.status === 404) continue;
    else if (isFinal(r.status)) { await reloadSpaces(org); tell('Change not saved', r.message); }
    else { dirtySpaces.add(id); ok = false; }
  }
  return ok;
}

/** Tells the person why a change of assignee was not kept, and puts the ticket back to how it was so the screen shows what the server holds. */
async function undoAssignee(id: number, message: string): Promise<void> {
  const edit = assigneeEdits.get(id);
  assigneeEdits.delete(id);
  if (edit) await quietly(() => db.issues.update(id, edit.before));
  void alertDialog({ title: 'Assignee not changed', message }).catch(reportError('show the assignee message'));
}

/** The ticket as it should go to the server: a name set without an id is turned into the one person it means, or undone. Throws when the people cannot be listed. */
async function withAssigneeId(org: string, id: number, row: Issue): Promise<Issue> {
  if (!assigneeEdits.get(id)?.byName) return row;
  const choice = resolveAssignee(row.assignee, await assignablePeople(org, row.spaceId));
  if (choice.ok) return { ...row, assigneeId: choice.id ?? undefined };
  await undoAssignee(id, choice.message);
  return must(await db.issues.get(id));
}

async function sendIssues(org: string): Promise<boolean> {
  let ok = true;
  for (const id of [...dirtyIssues]) {
    const row = await db.issues.get(id);
    dirtyIssues.delete(id);
    if (!row?.version) continue;
    let sending: Issue;
    try { sending = await withAssigneeId(org, id, row); } catch (error) { reportError('list the assignable people')(error); dirtyIssues.add(id); ok = false; continue; }
    const r = await updateTicketOnServer(org, id, row.version, sending);
    if (r.ok) { assigneeEdits.delete(id); await quietly(() => db.issues.update(id, { version: r.data.version, ...(sending.assigneeId !== row.assigneeId ? { assigneeId: sending.assigneeId } : {}) })); }
    else if (r.status === 409) await reloadTickets(org, row.spaceId);
    else if (r.status === 404) continue;
    else if (isFinal(r.status)) await refuseTicket(org, id, row.spaceId, r);
    else { dirtyIssues.add(id); ok = false; }
  }
  return ok;
}

/** Sends what is queued, deletes first. Anything that fails stays queued and is tried again in a few seconds. */
async function sendQueued(): Promise<void> {
  const org = activeOrg();
  if (!org) return;
  const results = [await sendDeletes(org), await sendSpaces(org), await sendIssues(org)];
  if (results.includes(false)) schedule(RETRY_MS);
}

/** Sends everything queued now and waits for it. Used before leaving the page and by the tests. */
export async function flushHostedSync(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = undefined; }
  running = running.then(sendQueued).catch(reportError('send the queued changes'));
  await running;
}

/** Creates the space on the server first, because the server gives it its number; the cache then holds the server's row. */
export async function createSpaceHosted(space: Omit<Space, 'id'>): Promise<number> {
  const r = await createSpaceOnServer(orgOrThrow(), space);
  if (!r.ok) throw new Error(r.message);
  await quietly(() => db.spaces.put(r.data));
  return must(r.data.id);
}

/** Creates the ticket on the server first, because the server gives it its number and key; the cache then holds the server's row. */
export async function createIssueHosted(issue: Omit<Issue, 'id'>): Promise<number> {
  const org = orgOrThrow();
  let body = issue;
  if (issue.assignee && !issue.assigneeId) { // a name without an id (a child ticket, Viva): the server only takes the id
    const choice = resolveAssignee(issue.assignee, await assignablePeople(org, issue.spaceId));
    if (!choice.ok) throw new Error(choice.message);
    body = { ...issue, assigneeId: choice.id ?? undefined };
  }
  const r = await createTicketOnServer(org, issue.spaceId, body);
  if (!r.ok) throw new Error(r.message);
  await quietly(() => db.issues.put(r.data));
  return must(r.data.id);
}

/** For the tests: forgets the queue and the hooks' state. */
export function resetHostedSync(): void {
  if (timer) clearTimeout(timer);
  timer = undefined; running = Promise.resolve();
  for (const set of [dirtySpaces, dirtyIssues]) set.clear();
  for (const map of [deletedSpaces, deletedIssues, assigneeEdits]) map.clear();
}
