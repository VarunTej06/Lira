import type { Issue } from '../types/issue';
import { countOf, orderForCreation, remapObject, type ImportBundle, type ImportCounts, type ImportSpace } from '../utils/importWorkspace';
import { createSpaceOnServer, createTicketOnServer, listObjects, listSpaces, listTickets, saveObject, updateTicketOnServer, type ObjectKind } from './workspaceApi';
import { must } from '../utils/must';
import { assignablePeople } from '../hooks/useAssignees';
import { resolveAssignee, type Assignable } from '../utils/assigneeIds';
import { reportError } from '../utils/reportError';
import { mergeSprints, SPRINT_KEYS, type ImportSprints } from '../utils/importSprints';
import { appStorage } from '../utils/appStorage';
import { importHostedSprints } from './hostedSprints';
import { isHosted } from '../utils/edition';
import { SPRINTS_EVENT } from '../utils/sprintUtils';

export interface Skipped { tickets: number; objects: number }
/** `unassigned`: tickets imported without an assignee because their assignee's name is not exactly one person who can be given tickets in the new space. */
/** `statusesMoved`: tickets whose status was not one of the four and were given the closest one. */
export interface ImportReport { made: ImportCounts; problems: string[]; unassigned: { tickets: number; names: string[] }; skipped: Skipped; statusesMoved: number }
const KINDS = [['projects', 'project'], ['roadmaps', 'roadmap'], ['dashboards', 'dashboard']] as const satisfies readonly (readonly [keyof ImportCounts & keyof ImportBundle, ObjectKind])[];

/** A space of the organisation an import goes into, and the tickets already imported there, by their key in the local edition. */
interface Target { id: number; key: string; imported: Map<string, number> }
/** What the organisation already has that an import would meet again. */
/** `editOnly`: keys of spaces already here that the person may edit but not manage. Their tickets are not imported: the server lets only Manage create a ticket in progress or done. */
interface Existing { spaces: Map<string, Target>; editOnly: Set<string>; objects: Map<ObjectKind, Set<string>> }
type Found<T> = { ok: true } & T | { ok: false; message: string };

/**
 * Finds what an earlier import already brought in: a space with the same key that the person manages is imported into (not made
 * again; one they may only edit is refused), a ticket whose original key is already an `importedKey` there is skipped, and an object whose id exists is left alone.
 */
async function findExisting(org: string, bundle: ImportBundle): Promise<Found<{ existing: Existing }>> {
  const listed = await listSpaces(org);
  if (!listed.ok) return listed;
  const wanted = new Set(bundle.spaces.map(s => s.space.key));
  const spaces = new Map<string, Target>();
  const editOnly = new Set(listed.data.filter(x => wanted.has(x.key) && x.myLevel === 'edit').map(x => x.key));
  for (const s of listed.data.filter(x => wanted.has(x.key) && x.myLevel === 'manage')) {
    const tickets = await listTickets(org, must(s.id));
    if (!tickets.ok) return tickets;
    const imported = new Map(tickets.data.flatMap(t => { const k: unknown = (t as { importedKey?: unknown }).importedKey; return typeof k === 'string' ? [[k, must(t.id)] as const] : []; }));
    spaces.set(s.key, { id: must(s.id), key: s.key, imported });
  }
  const objects = new Map<ObjectKind, Set<string>>();
  for (const [, kind] of KINDS.filter(([group]) => bundle[group].length > 0)) {
    const r = await listObjects(org, kind);
    if (!r.ok) return r;
    objects.set(kind, new Set(r.data.map(o => o.id)));
  }
  return { ok: true, existing: { spaces, editOnly, objects } };
}

const skippedOf = (bundle: ImportBundle, e: Existing): Skipped => ({
  tickets: bundle.spaces.reduce((n, { space, issues }) => n + issues.filter(i => i.key && e.spaces.get(space.key)?.imported.has(i.key)).length, 0),
  objects: KINDS.reduce((n, [group, kind]) => n + bundle[group].filter(d => e.objects.get(kind)?.has(d.id)).length, 0),
});

/** For the preview: how much of the files is already in the organisation, and the spaces whose tickets go into a space already here. */
export async function previewImport(org: string, bundle: ImportBundle): Promise<Found<{ skipped: Skipped; into: string[]; editOnly: string[] }>> {
  const found = await findExisting(org, bundle);
  return found.ok ? { ok: true, skipped: skippedOf(bundle, found.existing), into: [...found.existing.spaces.keys()], editOnly: [...found.existing.editOnly] } : found;
}

/**
 * What to send for a ticket's assignee: the id of the one person of the new space with that name. Anyone else is left out (the ticket
 * is imported unassigned) and counted, because the server stores ids and a name is never guessed at.
 */
async function assigneeFinder(org: string, spaceId: number, unassigned: { tickets: number; names: Set<string> }): Promise<(issue: Issue) => Partial<Issue>> {
  let people: Assignable[] = [];
  try { people = await assignablePeople(org, spaceId); } catch (error) { reportError('list the people of the imported space')(error); }
  return issue => {
    if (!issue.assignee?.trim()) return {};
    const choice = resolveAssignee(issue.assignee, people);
    if (choice.ok && choice.id) return { assigneeId: choice.id, ...(issue.assigneeInitials ? { assigneeInitials: issue.assigneeInitials } : {}) };
    unassigned.tickets += 1; unassigned.names.add(issue.assignee.trim());
    return {};
  };
}

/** A free key for a space whose key is taken: AB, AB2, AB3, and so on. */
const alternatives = (key: string): string[] => Array.from({ length: 8 }, (_, i) => `${key.slice(0, 9)}${i + 2}`);

/** The space an imported space goes into: the one of the same key already here, or a new one (with a new key when its own is taken). */
async function targetFor(org: string, space: ImportSpace['space'], existing: Existing): Promise<Found<{ target: Target; created: boolean }>> {
  const here = existing.spaces.get(space.key);
  if (here) return { ok: true, target: here, created: false };
  if (existing.editOnly.has(space.key)) return { ok: false, message: 'it is already here and importing into it needs Manage on it (you may only edit it). Ask an Owner or Admin.' };
  let created = await createSpaceOnServer(org, space);
  for (const key of created.ok || created.status !== 409 ? [] : alternatives(space.key)) {
    created = await createSpaceOnServer(org, { ...space, key });
    if (created.ok || created.status !== 409) break;
  }
  return created.ok ? { ok: true, target: { id: must(created.data.id), key: created.data.key, imported: new Map() }, created: true } : created;
}

/** A ticket as it is sent: without its old number, key, version or links, pointing at the new numbers, and carrying its old key as `importedKey`. */
function ticketBody(issue: Issue, newIds: Map<number, number>, assignee: Partial<Issue>): Partial<Issue> & { importedKey?: string } {
  const { id: _id, key, version: _version, parentId, epicId, blockedByIds: _blocked, linkedIssues: _links, assignee: _name, assigneeId: _person, assigneeInitials: _initials, ...rest } = issue;
  const moved = (ref: number | undefined) => (ref === undefined ? undefined : newIds.get(ref));
  return {
    ...rest, ...(moved(parentId) === undefined ? {} : { parentId: moved(parentId) }), ...(moved(epicId) === undefined ? {} : { epicId: moved(epicId) }),
    linkedIssues: [], ...assignee, ...(key ? { importedKey: key } : {}),
  };
}

interface Run { org: string; existing: Existing; report: ImportReport; unassigned: { tickets: number; names: Set<string> }; spaceIds: Map<number, number>; keys: Map<string, string>; step: () => void }

async function importSpace(run: Run, { space, issues }: ImportSpace) {
  const { org, report } = run;
  const found = await targetFor(org, space, run.existing);
  run.step();
  if (!found.ok) { report.problems.push(`Space ${space.key} was not imported: ${found.message}`); return; }
  const { target } = found;
  if (found.created) report.made.spaces += 1;
  run.spaceIds.set(must(space.id), target.id); run.keys.set(space.key, target.key);
  const assigneeOf = await assigneeFinder(org, target.id, run.unassigned);
  const newIds = new Map<number, number>(); const made: { old: Issue; id: number; version: number }[] = [];
  for (const issue of orderForCreation(issues)) {
    const already = issue.key ? target.imported.get(issue.key) : undefined;
    if (already !== undefined) { newIds.set(must(issue.id), already); report.skipped.tickets += 1; run.step(); continue; }
    const r = await createTicketOnServer(org, target.id, ticketBody(issue, newIds, assigneeOf(issue)));
    run.step();
    if (!r.ok) { report.problems.push(`${issue.key}: ${r.message}`); continue; }
    newIds.set(must(issue.id), must(r.data.id)); report.made.tickets += 1; made.push({ old: issue, id: must(r.data.id), version: r.data.version ?? 1 });
  }
  for (const { old, id, version } of made) { // links and blockers name other tickets, so they are set once all of them have their new numbers
    const links = (old.linkedIssues ?? []).filter(l => newIds.has(l.issueId)).map(l => ({ ...l, issueId: must(newIds.get(l.issueId)) }));
    const blocked = (old.blockedByIds ?? []).filter(b => newIds.has(b)).map(b => must(newIds.get(b)));
    if (links.length === 0 && blocked.length === 0) continue;
    const r = await updateTicketOnServer(org, id, version, { linkedIssues: links, ...(blocked.length ? { blockedByIds: blocked } : {}) });
    if (!r.ok) report.problems.push(`${old.key}: its links were not imported (${r.message})`);
  }
}

/** Sprints go through the same calls as when a sprint is planned by hand: rows on the server in the hosted edition, the browser's sprint settings otherwise. */
async function importSprints(sprints: ImportSprints, spaceIds: Map<number, number>): Promise<number> {
  if (isHosted()) return importHostedSprints(sprints, spaceIds);
  const { values, added } = mergeSprints(Object.fromEntries(SPRINT_KEYS.map(k => [k, appStorage.get(k)])), sprints, spaceIds);
  for (const [key, value] of Object.entries(values)) appStorage.set(key, value);
  window.dispatchEvent(new Event(SPRINTS_EVENT));
  return added;
}

/**
 * Puts a local workspace into the organisation, through the same calls the app itself uses, so the server checks and audits every
 * space, ticket and object as if the person had made it by hand. Spaces and tickets get new numbers and keys; parents, epics, links and
 * the spaces named by projects, roadmaps and dashboards follow them. A space whose key is taken by one the person manages is imported
 * into, one they may only edit is refused, and otherwise it gets a new key. What an earlier import already brought in is skipped (see `findExisting`). A ticket the server
 * refuses is reported and left out, and the rest go on. Files attached to tickets are not imported.
 */
export async function importWorkspace(org: string, bundle: ImportBundle, progress: (done: number, total: number) => void = () => undefined): Promise<ImportReport> {
  const total = countOf(bundle);
  const report: ImportReport = { made: { spaces: 0, tickets: 0, projects: 0, roadmaps: 0, dashboards: 0, sprints: 0 }, problems: [], unassigned: { tickets: 0, names: [] }, skipped: { tickets: 0, objects: 0 }, statusesMoved: bundle.statusesMoved ?? 0 };
  const found = await findExisting(org, bundle);
  if (!found.ok) return { ...report, problems: [`Nothing was imported: ${found.message}`] };
  let done = 0;
  const run: Run = { org, existing: found.existing, report, unassigned: { tickets: 0, names: new Set() }, spaceIds: new Map(), keys: new Map(),
    step: () => progress(++done, total.spaces + total.tickets + total.projects + total.roadmaps + total.dashboards) };
  for (const entry of bundle.spaces) await importSpace(run, entry);
  for (const [group, kind] of KINDS) {
    for (const doc of bundle[group]) {
      if (found.existing.objects.get(kind)?.has(doc.id)) { report.skipped.objects += 1; run.step(); continue; }
      const r = await saveObject(org, kind, doc.id, { doc: remapObject(kind, doc, run.spaceIds, run.keys) });
      run.step();
      if (r.ok) report.made[group] += 1; else report.problems.push(`The ${kind} "${typeof doc.name === 'string' ? doc.name : doc.id}" was not imported: ${r.message}`);
    }
  }
  if (bundle.sprints) report.made.sprints = await importSprints(bundle.sprints, run.spaceIds);
  return { ...report, unassigned: { tickets: run.unassigned.tickets, names: [...run.unassigned.names] } };
}
