import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeIssue } from '../test/factories';
import type { ImportBundle } from '../utils/importWorkspace';
import { importWorkspace, previewImport } from './hostedImport';
import { readSprints } from '../utils/importSprints';
import { appStorage } from '../utils/appStorage';

const api = vi.hoisted(() => ({ createSpaceOnServer: vi.fn(), createTicketOnServer: vi.fn(), updateTicketOnServer: vi.fn(), saveObject: vi.fn(), listSpaces: vi.fn(), listTickets: vi.fn(), listObjects: vi.fn() }));
vi.mock('./workspaceApi', () => api);
const people = vi.hoisted(() => ({ assignablePeople: vi.fn() }));
vi.mock('../hooks/useAssignees', () => people);

const ok = <T,>(data: T) => ({ ok: true as const, data });
const refused = (status: number, message: string) => ({ ok: false as const, status, message });
const space = (id: number, key: string) => ({ id, key, name: key, icon: 'x', color: '#336699', createdAt: new Date(), updatedAt: new Date() });
let nextTicket = 100;

beforeEach(() => {
  Object.values(api).forEach(f => { f.mockReset(); });
  nextTicket = 100;
  people.assignablePeople.mockReset();
  people.assignablePeople.mockResolvedValue([{ userId: 'u-asha', name: 'Asha Rao' }, { userId: 'u-s1', name: 'Sam Lee' }, { userId: 'u-s2', name: 'Sam Lee' }]);
  api.createSpaceOnServer.mockImplementation(async (_o: string, s: { key: string }) => ok({ id: 50 + s.key.length, key: s.key }));
  api.createTicketOnServer.mockImplementation(async () => ok({ id: ++nextTicket, version: 1 }));
  api.updateTicketOnServer.mockResolvedValue(ok({ version: 2 }));
  api.saveObject.mockResolvedValue(ok({}));
  api.listSpaces.mockResolvedValue(ok([]));
  api.listTickets.mockResolvedValue(ok([]));
  api.listObjects.mockResolvedValue(ok([]));
  localStorage.clear();
});

const bundle = (over: Partial<ImportBundle> = {}): ImportBundle => ({ spaces: [], projects: [], roadmaps: [], dashboards: [], ...over });

describe('importing a workspace into the organisation', () => {
  it('makes each space, then its tickets with parents and epics first, pointing at the new numbers and without the old id, key or version', async () => {
    const epic = makeIssue({ id: 5, spaceId: 1, key: 'AAA-5', title: 'Epic', version: 7 }); const child = makeIssue({ id: 6, spaceId: 1, key: 'AAA-6', title: 'Child', epicId: 5, parentId: 5 });
    const r = await importWorkspace('org-1', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [child, epic] }] }));
    expect(r.made).toMatchObject({ spaces: 1, tickets: 2 });
    const [first, second] = api.createTicketOnServer.mock.calls.map(c => c[2]);
    expect(first.title).toBe('Epic');
    expect(second).toMatchObject({ title: 'Child', epicId: 101, parentId: 101, linkedIssues: [] });
    for (const sent of [first, second]) for (const field of ['id', 'key', 'version']) expect(sent).not.toHaveProperty(field);
    expect(api.createTicketOnServer.mock.calls[0][0]).toBe('org-1');
    expect(second.importedKey).toBe('AAA-6'); // so a second import of the same file knows it is already here
  });

  it('sets links and blockers after every ticket has its new number, and drops ones that point outside what was imported', async () => {
    const a = makeIssue({ id: 1, spaceId: 1, linkedIssues: [{ id: 'l1', issueId: 2, type: 'relates_to' }, { id: 'l2', issueId: 99, type: 'relates_to' }] as never, blockedByIds: [2, 99] });
    const b = makeIssue({ id: 2, spaceId: 1 });
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [a, b] }] }));
    expect(r.problems).toEqual([]);
    expect(api.updateTicketOnServer).toHaveBeenCalledTimes(1);
    expect(api.updateTicketOnServer).toHaveBeenCalledWith('o', 101, 1, { linkedIssues: [{ id: 'l1', issueId: 102, type: 'relates_to' }], blockedByIds: [102] });
  });

  it('gives a space a new key when its key is taken, and the roadmap that names it follows', async () => {
    api.createSpaceOnServer.mockImplementation(async (_o: string, s: { key: string }) => (s.key === 'AAA' ? refused(409, 'A space with this key already exists.') : ok({ id: 77, key: s.key })));
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [] }], roadmaps: [{ id: 'r1', name: 'Plan', spaceKey: 'AAA' }] }));
    expect(r.made.spaces).toBe(1);
    expect(api.createSpaceOnServer.mock.calls.map(c => c[1].key)).toEqual(['AAA', 'AAA2']);
    expect(api.saveObject.mock.calls[0][3].doc.spaceKey).toBe('AAA2');
  });

  it('reports a ticket or space the server refuses, with its key and the reason, and goes on with the rest', async () => {
    api.createTicketOnServer.mockImplementationOnce(async () => refused(400, 'Use at most 500 characters.')).mockImplementation(async () => ok({ id: ++nextTicket, version: 1 }));
    api.createSpaceOnServer.mockImplementation(async (_o: string, s: { key: string }) => (s.key === 'BAD' ? refused(403, 'You do not have access to this.') : ok({ id: 60, key: s.key })));
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [makeIssue({ id: 1, spaceId: 1, key: 'AAA-1' }), makeIssue({ id: 2, spaceId: 1, key: 'AAA-2' })] }, { space: space(2, 'BAD'), issues: [makeIssue({ id: 3, spaceId: 2 })] }] }));
    expect(r.made).toMatchObject({ spaces: 1, tickets: 1 });
    expect(r.problems).toEqual(['AAA-1: Use at most 500 characters.', 'Space BAD was not imported: You do not have access to this.']);
    expect(api.createTicketOnServer).toHaveBeenCalledTimes(2); // none for the space that was refused
  });

  it('moves projects and dashboards to the new space numbers, and reports one the server refuses', async () => {
    api.saveObject.mockImplementation(async (_o: string, kind: string) => (kind === 'dashboard' ? refused(403, 'You do not have access to this.') : ok({})));
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [] }], projects: [{ id: 'p1', name: 'One', spaceId: 1 }], dashboards: [{ id: 'd1', name: 'Dash' }] }));
    expect(api.saveObject.mock.calls[0]).toMatchObject([ 'o', 'project', 'p1', { doc: { spaceId: 53 } }]);
    expect(r.made).toMatchObject({ projects: 1, dashboards: 0 });
    expect(r.problems).toEqual(['The dashboard "Dash" was not imported: You do not have access to this.']);
  });

  it('sends the assignee as the id of the one person with that name in the new space, and never the name', async () => {
    const t = makeIssue({ id: 1, spaceId: 1, assignee: 'Asha Rao', assigneeInitials: 'AR', assigneeId: 'stale-id' });
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [t] }] }));
    const sent = api.createTicketOnServer.mock.calls[0][2];
    expect(sent).toMatchObject({ assigneeId: 'u-asha', assigneeInitials: 'AR' });
    expect(sent).not.toHaveProperty('assignee');
    expect(people.assignablePeople).toHaveBeenCalledWith('o', 53);
    expect(r.unassigned).toEqual({ tickets: 0, names: [] });
  });

  it('edge case: imports a ticket unassigned when its assignee is unknown or shared by two people, and reports the names', async () => {
    const issues = [makeIssue({ id: 1, spaceId: 1, assignee: 'Zed Poe', assigneeInitials: 'ZP' }), makeIssue({ id: 2, spaceId: 1, assignee: 'Sam Lee' }), makeIssue({ id: 3, spaceId: 1, assignee: 'Zed Poe' }), makeIssue({ id: 4, spaceId: 1 })];
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues }] }));
    expect(r.made.tickets).toBe(4);
    for (const call of api.createTicketOnServer.mock.calls) for (const f of ['assignee', 'assigneeId', 'assigneeInitials']) expect(call[2]).not.toHaveProperty(f);
    expect(r.unassigned).toEqual({ tickets: 3, names: ['Zed Poe', 'Sam Lee'] });
  });

  it('edge case: leaves named tickets unassigned, and still imports them, when the people of the space cannot be listed', async () => {
    people.assignablePeople.mockRejectedValue(new Error('offline'));
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [makeIssue({ id: 1, spaceId: 1, assignee: 'Asha Rao' })] }] }));
    expect(r.made.tickets).toBe(1);
    expect(r.unassigned).toEqual({ tickets: 1, names: ['Asha Rao'] });
  });

  it('reports its progress, one step for each space, ticket and object', async () => {
    const seen: [number, number][] = [];
    await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [makeIssue({ id: 1, spaceId: 1 })] }], projects: [{ id: 'p', name: 'x' }] }), (d, t) => seen.push([d, t]));
    expect(seen).toEqual([[1, 3], [2, 3], [3, 3]]);
  });
});

describe('importing the same workspace again', () => {
  const here = (level: 'view' | 'edit' | 'manage') => ({ ...space(40, 'AAA'), version: 1, myLevel: level });
  const issues = () => [makeIssue({ id: 5, spaceId: 1, key: 'AAA-5', title: 'Epic' }), makeIssue({ id: 6, spaceId: 1, key: 'AAA-6', title: 'Child', parentId: 5 })];

  it('imports into the space of the same key the person manages, and skips tickets already imported there, keeping the parent of their children', async () => {
    api.listSpaces.mockResolvedValue(ok([here('manage')]));
    api.listTickets.mockResolvedValue(ok([{ id: 900, importedKey: 'AAA-5' }, { id: 901 }]));
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: issues() }] }));
    expect(api.createSpaceOnServer).not.toHaveBeenCalled();
    expect(api.listTickets).toHaveBeenCalledWith('o', 40);
    expect(api.createTicketOnServer).toHaveBeenCalledTimes(1);
    expect(api.createTicketOnServer.mock.calls[0]).toMatchObject(['o', 40, { title: 'Child', parentId: 900, importedKey: 'AAA-6' }]);
    expect(r.made).toMatchObject({ spaces: 0, tickets: 1 });
    expect(r.skipped).toEqual({ tickets: 1, objects: 0 });
  });

  it('makes a new space as before when the space of that key is one the person may only view', async () => {
    api.listSpaces.mockResolvedValue(ok([here('view')]));
    api.createSpaceOnServer.mockImplementation(async (_o: string, s: { key: string }) => (s.key === 'AAA' ? refused(409, 'taken') : ok({ id: 77, key: s.key })));
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: issues() }] }));
    expect(api.listTickets).not.toHaveBeenCalled();
    expect(r.made).toMatchObject({ spaces: 1, tickets: 2 });
  });

  it('refuses up front a space of the same key the person may only edit, makes nothing for it, and says so in the preview', async () => {
    api.listSpaces.mockResolvedValue(ok([here('edit')]));
    const b = bundle({ spaces: [{ space: space(1, 'AAA'), issues: issues() }] });
    expect(await previewImport('o', b)).toMatchObject({ ok: true, into: [], editOnly: ['AAA'] });
    const r = await importWorkspace('o', b);
    expect(api.createSpaceOnServer).not.toHaveBeenCalled();
    expect(api.createTicketOnServer).not.toHaveBeenCalled();
    expect(r.problems).toEqual(['Space AAA was not imported: it is already here and importing into it needs Manage on it (you may only edit it). Ask an Owner or Admin.']);
  });

  it('reports how many tickets had their status moved to one of the four', async () => {
    const r = await importWorkspace('o', { ...bundle(), statusesMoved: 3 });
    expect(r.statusesMoved).toBe(3);
    expect((await importWorkspace('o', bundle())).statusesMoved).toBe(0);
  });

  it('skips a project, roadmap or dashboard whose id is already there instead of overwriting it', async () => {
    api.listObjects.mockImplementation(async (_o: string, kind: string) => ok(kind === 'project' ? [{ id: 'p1' }] : []));
    const r = await importWorkspace('o', bundle({ projects: [{ id: 'p1', name: 'Old' }, { id: 'p2', name: 'New' }] }));
    expect(api.saveObject).toHaveBeenCalledTimes(1);
    expect(api.saveObject.mock.calls[0][2]).toBe('p2');
    expect(r.skipped).toEqual({ tickets: 0, objects: 1 });
  });

  it('says before importing how many tickets and objects are already here, and which spaces it goes into', async () => {
    api.listSpaces.mockResolvedValue(ok([here('manage')]));
    api.listTickets.mockResolvedValue(ok([{ id: 900, importedKey: 'AAA-5' }, { id: 901, importedKey: 'AAA-6' }]));
    api.listObjects.mockResolvedValue(ok([{ id: 'd1' }]));
    const p = await previewImport('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: issues() }], dashboards: [{ id: 'd1' }] }));
    expect(p).toEqual({ ok: true, skipped: { tickets: 2, objects: 1 }, into: ['AAA'], editOnly: [] });
  });

  it('error case: imports nothing when the spaces of the organisation cannot be listed, so nothing is made twice', async () => {
    api.listSpaces.mockResolvedValue(refused(503, 'The server is not answering.'));
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: issues() }] }));
    expect(r.problems).toEqual(['Nothing was imported: The server is not answering.']);
    expect(api.createSpaceOnServer).not.toHaveBeenCalled();
    expect(await previewImport('o', bundle())).toMatchObject({ ok: false, message: 'The server is not answering.' });
  });
});

describe('importing sprints', () => {
  it('adds the sprints to the shared sprint settings of the organisation, moving goals to the new space numbers, and only once', async () => {
    const sprints = readSprints({ lira_sprint_meta: { '1:2026-10': { goal: 'Ship' } }, lira_planned_sprints: ['2026-11'] });
    const heard = vi.fn(); window.addEventListener('lira-sprints-changed', heard);
    const r = await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [] }], sprints }));
    expect(r.made.sprints).toBe(2);
    expect(JSON.parse(appStorage.get('lira_sprint_meta') ?? '{}')).toEqual({ '53:2026-10': { goal: 'Ship' } });
    expect(heard).toHaveBeenCalled();
    window.removeEventListener('lira-sprints-changed', heard);
    api.listSpaces.mockResolvedValue(ok([{ ...space(53, 'AAA'), version: 1, myLevel: 'manage' }]));
    expect((await importWorkspace('o', bundle({ spaces: [{ space: space(1, 'AAA'), issues: [] }], sprints }))).made.sprints).toBe(0);
  });
});
