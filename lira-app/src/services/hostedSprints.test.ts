import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeHostedSprint, deleteHostedSprint, hostedDefs, hostedDeleted, hostedMeta, hostedPlanned, importHostedSprints, loadHostedSprints, patchSprint,
  refreshHostedSprints, resetHostedSprints, SPRINTS_EVENT, type ServerSprint,
} from './hostedSprints';
import { clearToasts, snapshot } from '../components/common/toastStore';
import { setActiveOrg } from '../utils/hostedOrg';
import { readSprints } from '../utils/importSprints';

const api = vi.hoisted(() => ({ send: vi.fn(), refresh: vi.fn(async () => undefined) }));
vi.mock('./authApi', () => ({ send: api.send }));
vi.mock('./hostedRefresh', () => ({ refreshFromServer: api.refresh }));

const row = (over: Partial<ServerSprint>): ServerSprint => ({
  scope: 'all', key: '2026-12', goal: null, capacity: null, spaceIds: null, retro: null, planned: false, def: null,
  completedAt: null, completedBy: null, deletedAt: null, version: 1, updatedAt: '2026-12-01T00:00:00Z', ...over,
});
const ok = <T,>(data: T) => ({ ok: true as const, data });
const refused = (status: number, message: string) => ({ ok: false as const, status, message });
/** The server's list for the next GET. */
const listing = (...sprints: ServerSprint[]) => ok({ sprints });

beforeEach(() => { resetHostedSprints(); clearToasts(); api.send.mockReset(); api.refresh.mockClear(); setActiveOrg('org-1', 'owner'); });
afterEach(() => { setActiveOrg(null); });

describe('loading the sprints', () => {
  it('reads the list once and answers the reads from it, leaving out deleted sprints', async () => {
    api.send.mockResolvedValueOnce(listing(
      row({ key: '2026-12', goal: 'Ship', capacity: 20, planned: true, spaceIds: [2] }),
      row({ key: '2026-10', deletedAt: '2026-11-01T00:00:00Z' }),
      row({ key: '2026-12-07', def: { end: '2026-12-13', kind: 'weekly', name: null } }),
      row({ scope: '3', key: '2026-12', goal: 'Space goal', completedAt: '2026-12-02T00:00:00Z' }),
    ));
    expect(await loadHostedSprints()).toBe(true);
    expect(api.send).toHaveBeenCalledWith('GET', '/api/orgs/org-1/sprints');
    expect(hostedMeta('all', '2026-12')).toEqual({ goal: 'Ship', capacity: 20, spaceIds: [2] });
    expect(hostedMeta(3, '2026-12')).toEqual({ goal: 'Space goal', completedAt: '2026-12-02T00:00:00Z' });
    expect(hostedMeta('all', '2026-10')).toEqual({});
    expect(hostedPlanned()).toEqual(['2026-12']);
    expect(hostedDeleted()).toEqual(['2026-10']);
    expect(hostedDefs()).toEqual({ '2026-12-07': { start: '2026-12-07', end: '2026-12-13', kind: 'weekly' } });
  });

  it('keeps what it had and says false when the server cannot be asked or answers something else', async () => {
    api.send.mockResolvedValueOnce(listing(row({ goal: 'Ship' })));
    await loadHostedSprints();
    api.send.mockResolvedValueOnce(refused(0, 'Could not reach the server.'));
    expect(await loadHostedSprints()).toBe(false);
    api.send.mockResolvedValueOnce(ok({ unexpected: true }));
    expect(await loadHostedSprints()).toBe(false);
    expect(hostedMeta('all', '2026-12').goal).toBe('Ship');
  });

  it('does nothing without an organisation', async () => {
    setActiveOrg(null);
    expect(await loadHostedSprints()).toBe(false);
    expect(api.send).not.toHaveBeenCalled();
  });

  it('reads again on a live note, but not while a change of its own is on its way', async () => {
    api.send.mockResolvedValue(listing(row({ goal: 'Other person' })));
    await refreshHostedSprints();
    expect(hostedMeta('all', '2026-12').goal).toBe('Other person');
    api.send.mockClear();
    let finish: (v: unknown) => void = () => undefined;
    api.send.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const saving = patchSprint('all', '2026-12', { goal: 'Mine' });
    await refreshHostedSprints();
    expect(api.send).toHaveBeenCalledTimes(1);
    finish(ok(row({ goal: 'Mine', version: 2 })));
    await saving;
  });
});

describe('changing a sprint', () => {
  it('shows the change at once, sends it with the version it holds, and keeps the server\'s answer', async () => {
    api.send.mockResolvedValueOnce(listing(row({ goal: 'Old', version: 4 })));
    await loadHostedSprints();
    const heard = vi.fn(); window.addEventListener(SPRINTS_EVENT, heard);
    api.send.mockResolvedValueOnce(ok(row({ goal: 'New', version: 5 })));
    const saving = patchSprint('all', '2026-12', { goal: 'New' });
    expect(hostedMeta('all', '2026-12').goal).toBe('New');
    expect(heard).toHaveBeenCalled();
    expect(await saving).toBe(true);
    expect(api.send).toHaveBeenLastCalledWith('PATCH', '/api/orgs/org-1/sprints/all/2026-12', { version: 4, goal: 'New' });
    api.send.mockResolvedValueOnce(ok(row({ goal: 'Newer', version: 6 })));
    await patchSprint('all', '2026-12', { goal: 'Newer' });
    expect(api.send).toHaveBeenLastCalledWith('PATCH', '/api/orgs/org-1/sprints/all/2026-12', { version: 5, goal: 'Newer' });
    window.removeEventListener(SPRINTS_EVENT, heard);
  });

  it('creates a sprint that is missing without a version, and a second change waits for the first one\'s version', async () => {
    api.send.mockResolvedValueOnce(ok(row({ key: '2027-01', planned: true, version: 1 })));
    api.send.mockResolvedValueOnce(ok(row({ key: '2027-01', planned: true, goal: 'Go', version: 2 })));
    const first = patchSprint('all', '2027-01', { planned: true });
    const second = patchSprint('all', '2027-01', { goal: 'Go' });
    expect(await first && await second).toBe(true);
    expect(api.send).toHaveBeenNthCalledWith(1, 'PATCH', '/api/orgs/org-1/sprints/all/2027-01', { planned: true });
    expect(api.send).toHaveBeenNthCalledWith(2, 'PATCH', '/api/orgs/org-1/sprints/all/2027-01', { version: 1, goal: 'Go' });
    expect(hostedMeta('all', '2027-01').goal).toBe('Go');
    expect(hostedPlanned()).toEqual(['2027-01']);
  });

  it('refused with 403 (error): says only Owners and Admins may, and shows what the server holds', async () => {
    api.send.mockResolvedValueOnce(listing(row({ goal: 'Old' })));
    await loadHostedSprints();
    api.send.mockResolvedValueOnce(refused(403, 'You do not have access to this.'));
    api.send.mockResolvedValueOnce(listing(row({ goal: 'Old' })));
    expect(await patchSprint('all', '2026-12', { goal: 'New' })).toBe(false);
    expect(snapshot().map(t => t.text)).toEqual(['Only Owners, Admins and people who manage the space can change sprint details.']);
    expect(hostedMeta('all', '2026-12').goal).toBe('Old');
  });

  it('refused with 409 (error, stale version): shows the server\'s message and its newer copy', async () => {
    api.send.mockResolvedValueOnce(listing(row({ goal: 'Old', version: 1 })));
    await loadHostedSprints();
    api.send.mockResolvedValueOnce(refused(409, 'Someone changed this sprint since you opened it. Reload it and try again.'));
    api.send.mockResolvedValueOnce(listing(row({ goal: 'Theirs', version: 2 })));
    expect(await patchSprint('all', '2026-12', { goal: 'Mine' })).toBe(false);
    expect(snapshot()[0].text).toContain('Someone changed this sprint');
    expect(hostedMeta('all', '2026-12').goal).toBe('Theirs');
  });

  it('is false without an organisation (edge case)', async () => {
    setActiveOrg(null);
    expect(await patchSprint('all', '2026-12', { goal: 'x' })).toBe(false);
    expect(api.send).not.toHaveBeenCalled();
  });
});

describe('deleting and closing', () => {
  it('deletes through the server and reads the list again', async () => {
    api.send.mockResolvedValueOnce(ok(undefined)).mockResolvedValueOnce(listing(row({ key: '2026-12', deletedAt: '2026-12-05T00:00:00Z' })));
    expect(await deleteHostedSprint('2026-12')).toBe(true);
    expect(api.send).toHaveBeenNthCalledWith(1, 'DELETE', '/api/orgs/org-1/sprints/2026-12');
    expect(hostedDeleted()).toEqual(['2026-12']);
  });

  it('a refused delete (error) is false with a message', async () => {
    api.send.mockResolvedValueOnce(refused(403, 'no')).mockResolvedValueOnce(listing());
    expect(await deleteHostedSprint('2026-12')).toBe(false);
    expect(snapshot()[0].text).toBe('Only Owners and Admins can delete a sprint.');
  });

  it('closes through the server, reads the list, and brings in the moved tickets of the scope', async () => {
    api.send.mockResolvedValueOnce(ok({ moved: 3, completedAt: '2026-12-31T00:00:00Z' }))
      .mockResolvedValueOnce(listing(row({ scope: '5', key: '2026-12', completedAt: '2026-12-31T00:00:00Z' })));
    expect(await closeHostedSprint(5, '2026-12', '2027-01')).toBe(3);
    expect(api.send).toHaveBeenNthCalledWith(1, 'POST', '/api/orgs/org-1/sprints/5/2026-12/close', { target: '2027-01' });
    expect(hostedMeta(5, '2026-12').completedAt).toBe('2026-12-31T00:00:00Z');
    expect(api.refresh).toHaveBeenCalledWith(5);
    api.send.mockResolvedValueOnce(ok({ moved: 0, completedAt: 'x' })).mockResolvedValueOnce(listing());
    await closeHostedSprint('all', '2026-11', '2026-12');
    expect(api.refresh).toHaveBeenLastCalledWith(null);
  });

  it('sends the retrospective in the close request, and only when there is one', async () => {
    const retro = { wentWell: ['Pairing'], didnt: [], actions: [{ text: 'Freeze scope', done: false }] };
    api.send.mockResolvedValue(ok({ moved: 0, completedAt: 'x' }));
    await closeHostedSprint('all', '2026-11', '2026-12', retro);
    expect(api.send).toHaveBeenNthCalledWith(1, 'POST', '/api/orgs/org-1/sprints/all/2026-11/close', { target: '2026-12', retro });
    api.send.mockClear();
    await closeHostedSprint('all', '2026-10', '2026-11');
    expect(api.send).toHaveBeenNthCalledWith(1, 'POST', '/api/orgs/org-1/sprints/all/2026-10/close', { target: '2026-11' });
  });

  it('a refused close (error: no Manage, or already closed) is null, says why, and moves nothing', async () => {
    api.send.mockResolvedValueOnce(refused(403, 'You do not have access to this.')).mockResolvedValueOnce(listing());
    expect(await closeHostedSprint('all', '2026-12', '2027-01')).toBeNull();
    expect(snapshot()[0].text).toContain('Manage access');
    api.send.mockResolvedValueOnce(refused(409, 'This sprint is already closed.')).mockResolvedValueOnce(listing());
    expect(await closeHostedSprint('all', '2026-12', '2027-01')).toBeNull();
    expect(snapshot()[1].text).toBe('This sprint is already closed.');
    expect(api.refresh).not.toHaveBeenCalled();
  });
});

describe('importing sprints', () => {
  it('adds what is new, leaves what the organisation has, and counts only the new (second import adds nothing)', async () => {
    const sprints = readSprints({
      lira_sprint_meta: { '1:2026-10': { goal: 'Ship' }, 'all:2026-09': { goal: 'Have' } }, lira_planned_sprints: ['2026-11'],
      lira_sprint_defs: { '2026-12-07': { start: '2026-12-07', end: '2026-12-13', kind: 'weekly' } },
    });
    api.send.mockResolvedValueOnce(listing(row({ key: '2026-09', goal: 'Mine' })));
    await loadHostedSprints();
    api.send.mockImplementation(async (_m: string, path: string, body: Record<string, unknown>) =>
      ok(row({ scope: path.split('/')[5], key: path.split('/')[6], ...(body.planned ? { planned: true } : {}), ...(body.def ? { def: body.def as ServerSprint['def'] } : {}), ...(body.goal ? { goal: body.goal as string } : {}) })));
    expect(await importHostedSprints(sprints, new Map([[1, 7]]))).toBe(3);
    expect(api.send).toHaveBeenCalledWith('PATCH', '/api/orgs/org-1/sprints/7/2026-10', { goal: 'Ship' });
    expect(hostedMeta('all', '2026-09').goal).toBe('Mine');
    api.send.mockClear();
    expect(await importHostedSprints(sprints, new Map([[1, 7]]))).toBe(0);
    expect(api.send).not.toHaveBeenCalled();
  });
});
