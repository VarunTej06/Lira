import { activeOrg } from '../utils/hostedOrg';
import { pushToast } from '../components/common/toastStore';
import { reportError } from '../utils/reportError';
import type { CustomKind, Retro, SprintDef, SprintMeta } from '../types/sprint';
import { send, type AuthResult } from './authApi';
import { refreshFromServer } from './hostedRefresh';
import { movedMeta, type ImportSprints } from '../utils/importSprints';

/**
 * Hosted edition (ADR-0015): sprint goals, capacity, retros, spaces, planned, deleted and custom sprints are rows on the server. This
 * keeps the last list the server sent, so the screens can read it at once, and sends each change through the sprint routes.
 */
export const SPRINTS_EVENT = 'lira-sprints-changed';

export interface ServerSprint {
  scope: string; key: string; goal: string | null; capacity: number | null; spaceIds: number[] | null; retro: Retro | null; planned: boolean;
  def: { end: string; kind: CustomKind; name: string | null } | null;
  completedAt: string | null; completedBy: string | null; deletedAt: string | null; version: number; updatedAt: string;
}
/** What a person may change; null clears a field. */
export interface SprintPatch {
  goal?: string | null; capacity?: number | null; retro?: Retro | null; spaceIds?: number[] | null; planned?: boolean; def?: ServerSprint['def'];
}

const MONTH = /^\d{4}-\d{2}$/;
let rows = new Map<string, ServerSprint>();
let queue: Promise<unknown> = Promise.resolve();
let pending = 0;

const rowId = (scope: string, key: string) => `${scope}:${key}`;
const announce = () => { window.dispatchEvent(new Event(SPRINTS_EVENT)); };
const base = (org: string) => `/api/orgs/${encodeURIComponent(org)}/sprints`;
const alive = (): ServerSprint[] => [...rows.values()].filter(r => !r.deletedAt);

/** Reads the list again. Resolves false (and keeps what it had) when the server cannot be asked. */
export async function loadHostedSprints(org: string | null = activeOrg()): Promise<boolean> {
  if (!org) return false;
  const r = await send<{ sprints?: ServerSprint[] }>('GET', base(org));
  if (!r.ok || !Array.isArray(r.data?.sprints)) return false;
  rows = new Map(r.data.sprints.map(s => [rowId(s.scope, s.key), s]));
  announce();
  return true;
}

/** Another person changed a sprint. A change of this person's own that is still on its way wins: its answer brings the list up to date. */
export async function refreshHostedSprints(): Promise<void> {
  if (pending === 0) await loadHostedSprints();
}

export function hostedMeta(scope: number | 'all', key: string): SprintMeta {
  const r = rows.get(rowId(String(scope), key));
  if (!r || r.deletedAt) return {};
  return {
    ...(r.goal !== null ? { goal: r.goal } : {}), ...(r.capacity !== null ? { capacity: r.capacity } : {}), ...(r.retro ? { retro: r.retro } : {}),
    ...(r.completedAt ? { completedAt: r.completedAt } : {}), ...(r.spaceIds ? { spaceIds: r.spaceIds } : {}),
  };
}

const monthsWhere = (keep: (r: ServerSprint) => boolean, from: ServerSprint[]) =>
  [...new Set(from.filter(r => r.scope === 'all' && MONTH.test(r.key) && keep(r)).map(r => r.key))].sort();
export const hostedPlanned = (): string[] => monthsWhere(r => r.planned, alive());
export const hostedDeleted = (): string[] => monthsWhere(() => true, [...rows.values()].filter(r => r.deletedAt));

export function hostedDefs(): Record<string, SprintDef> {
  return Object.fromEntries(alive().flatMap(r => (r.scope === 'all' && r.def
    ? [[r.key, { start: r.key, end: r.def.end, kind: r.def.kind, ...(r.def.name ? { name: r.def.name } : {}) }]] : [])));
}

const FORBIDDEN = 'Only Owners, Admins and people who manage the space can change sprint details.';
type Refused = Extract<AuthResult<unknown>, { ok: false }>;

/** Tells the person why, and shows what the server really holds. */
async function refuse(r: Refused, forbidden: string): Promise<void> {
  pushToast({ kind: 'danger', text: r.status === 403 ? forbidden : r.message });
  await loadHostedSprints();
}

/** One call at a time, so a second change to the same sprint carries the version the first one returned. */
function enqueue<T>(job: () => Promise<T>, failed: T): Promise<T> {
  pending += 1;
  const run = queue.then(job).catch((error: unknown) => { reportError('save a sprint change')(error); return failed; }).finally(() => { pending -= 1; });
  queue = run;
  return run;
}

const optimistic = (scope: string, key: string, patch: SprintPatch): ServerSprint => {
  const old = rows.get(rowId(scope, key));
  const blank: ServerSprint = { scope, key, goal: null, capacity: null, spaceIds: null, retro: null, planned: false, def: null, completedAt: null, completedBy: null, deletedAt: null, version: 0, updatedAt: '' };
  return { ...(old ?? blank), ...patch, ...(patch.planned || patch.def ? { deletedAt: null } : {}) };
};

/** Shows the change at once, then sends it. Resolves true when the server kept it. A refusal is shown to the person and the server's list comes back. */
export function patchSprint(scope: number | 'all', key: string, patch: SprintPatch): Promise<boolean> {
  const sid = String(scope);
  rows.set(rowId(sid, key), optimistic(sid, key, patch));
  announce();
  return enqueue(async () => {
    const org = activeOrg();
    if (!org) return false;
    const version = rows.get(rowId(sid, key))?.version;
    const r = await send<ServerSprint>('PATCH', `${base(org)}/${sid}/${encodeURIComponent(key)}`, { ...(version ? { version } : {}), ...patch });
    if (!r.ok) { await refuse(r, FORBIDDEN); return false; }
    const held = rows.get(rowId(sid, key));
    rows.set(rowId(sid, key), pending > 1 && held ? { ...held, version: r.data.version } : r.data);
    announce();
    return true;
  }, false);
}

/** Deletes the sprint on the server (its tickets are moved by the caller). Resolves false when it was refused. */
export function deleteHostedSprint(key: string): Promise<boolean> {
  return enqueue(async () => {
    const org = activeOrg();
    if (!org) return false;
    const r = await send<void>('DELETE', `${base(org)}/${encodeURIComponent(key)}`);
    if (!r.ok) { await refuse(r, 'Only Owners and Admins can delete a sprint.'); return false; }
    await loadHostedSprints(org);
    return true;
  }, false);
}

/** Closes the sprint on the server, which moves the unfinished tickets in one step. Resolves the number moved, or null when it was refused. */
export function closeHostedSprint(scope: number | 'all', key: string, target: string, retro?: Retro): Promise<number | null> {
  return enqueue<number | null>(async () => {
    const org = activeOrg();
    if (!org) return null;
    const r = await send<{ moved: number; completedAt: string }>('POST', `${base(org)}/${scope}/${encodeURIComponent(key)}/close`, { target, ...(retro ? { retro } : {}) });
    if (!r.ok) { await refuse(r, 'Closing a sprint needs Manage access to every space in it, or an Owner or Admin.'); return null; }
    await loadHostedSprints(org);
    await refreshFromServer(scope === 'all' ? null : scope).catch(reportError('bring in the moved tickets'));
    return r.data.moved;
  }, null);
}

/** The details an import may bring to a sprint, each checked; the server checks them again. */
function importedDetails(value: Record<string, unknown>): SprintPatch {
  const { goal, capacity, retro, spaceIds } = value;
  return {
    ...(typeof goal === 'string' && goal ? { goal } : {}),
    ...(typeof capacity === 'number' && Number.isInteger(capacity) ? { capacity } : {}),
    ...(typeof retro === 'object' && retro !== null ? { retro: retro as Retro } : {}),
    ...(Array.isArray(spaceIds) && spaceIds.length ? { spaceIds: spaceIds as number[] } : {}),
  };
}

/** Adds an imported workspace's sprints as rows. A sprint the organisation already has is left as it is, so importing twice adds nothing. Returns how many were new. */
export async function importHostedSprints(s: ImportSprints, spaceIds: Map<number, number>): Promise<number> {
  let added = 0;
  const add = async (scope: number | 'all', key: string, patch: SprintPatch) => { if (await patchSprint(scope, key, patch)) added += 1; };
  for (const [id, value] of movedMeta(s, spaceIds)) {
    const [scope, key] = id.split(/:(.*)/s);
    const patch = importedDetails(value);
    if (Object.keys(patch).length && Object.keys(hostedMeta(scope === 'all' ? 'all' : Number(scope), key)).length === 0) await add(scope === 'all' ? 'all' : Number(scope), key, patch);
  }
  for (const key of s.planned) if (!hostedPlanned().includes(key)) await add('all', key, { planned: true });
  for (const [key, d] of Object.entries(s.defs)) {
    const def = d as { end: string; kind: CustomKind; name?: string };
    if (!(key in hostedDefs())) await add('all', key, { def: { end: def.end, kind: def.kind, name: def.name ?? null } });
  }
  return added;
}

/** For the tests: forgets the list and anything on its way. */
export function resetHostedSprints(): void { rows = new Map(); queue = Promise.resolve(); pending = 0; }
