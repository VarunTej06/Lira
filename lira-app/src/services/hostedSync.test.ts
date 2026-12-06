import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/db';
import { makeIssue, makeSpace } from '../test/factories';
import { setActiveOrg } from '../utils/hostedOrg';
import { createIssueHosted, createSpaceHosted, flushHostedSync, initHostedSync, resetHostedSync, waitingIssues, waitingSpaces } from './hostedSync';
import { must } from '../utils/must';

const api = vi.hoisted(() => ({
  listSpaces: vi.fn(), listTickets: vi.fn(), createSpaceOnServer: vi.fn(), createTicketOnServer: vi.fn(),
  updateSpaceOnServer: vi.fn(), updateTicketOnServer: vi.fn(), deleteSpaceOnServer: vi.fn(), deleteTicketOnServer: vi.fn(),
}));
vi.mock('./workspaceApi', () => api);
const people = vi.hoisted(() => ({ assignablePeople: vi.fn() }));
vi.mock('../hooks/useAssignees', () => people);
const dialog = vi.hoisted(() => ({ alertDialog: vi.fn(async () => undefined) }));
vi.mock('../components/common/dialogStore', () => dialog);

const ok = <T,>(data: T) => ({ ok: true as const, data });
const refused = (status: number, message = 'no') => ({ ok: false as const, status, message });
const serverSpace = makeSpace({ id: 1, key: 'LIRA', version: 1 });
const serverTicket = makeIssue({ id: 10, spaceId: 1, key: 'LIRA-1', title: 'From the server', version: 1 });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); // the fake database schedules with other timers, which must keep running
  Object.values(api).forEach(f => { f.mockReset(); });
  people.assignablePeople.mockReset(); dialog.alertDialog.mockClear();
  people.assignablePeople.mockResolvedValue([{ userId: 'u-asha', name: 'Asha Rao' }, { userId: 'u-s1', name: 'Sam Lee' }, { userId: 'u-s2', name: 'Sam Lee' }]);
  await db.issues.clear(); await db.spaces.clear(); // clearing fires the delete hooks once they are registered, so reset the queue after
  resetHostedSync();
  setActiveOrg('org-1');
  api.listSpaces.mockResolvedValue(ok([serverSpace]));
  api.listTickets.mockResolvedValue(ok([serverTicket]));
});
afterEach(() => { vi.useRealTimers(); setActiveOrg(null); });

/** Lets the delay pass, then waits for the send that the timer started. */
const delayPasses = async () => { await vi.advanceTimersByTimeAsync(400); await flushHostedSync(); };

describe('loading from the server', () => {
  it('replaces whatever the cache held with the server\'s spaces and tickets, and seeds nothing', async () => {
    await db.issues.add(makeIssue({ spaceId: 9, title: 'Stale browser copy' }));
    await initHostedSync();
    expect((await db.issues.toArray()).map(i => i.title)).toEqual(['From the server']);
    expect((await db.spaces.toArray()).map(s => s.key)).toEqual(['LIRA']);
    expect(api.listTickets).toHaveBeenCalledWith('org-1', 1);
  });

  it('does not send the server\'s own data back to it', async () => {
    await initHostedSync();
    await flushHostedSync();
    for (const name of ['updateTicketOnServer', 'updateSpaceOnServer', 'deleteTicketOnServer', 'deleteSpaceOnServer'] as const) expect(api[name]).not.toHaveBeenCalled();
  });

  it('fails clearly when the server does not answer, and when nobody is signed in to an organisation', async () => {
    api.listSpaces.mockResolvedValue(refused(0, 'Could not reach the server.'));
    await expect(initHostedSync()).rejects.toThrow('Could not reach the server.');
    setActiveOrg(null);
    await expect(initHostedSync()).rejects.toThrow(/organisation/);
  });
});

describe('sending changes', () => {
  beforeEach(async () => { await initHostedSync(); });

  it('sends a changed ticket with the version it was based on, then keeps the version the server returns', async () => {
    api.updateTicketOnServer.mockResolvedValue(ok({ ...serverTicket, version: 2 }));
    await db.issues.update(10, { status: 'done' });
    await delayPasses();
    expect(api.updateTicketOnServer).toHaveBeenCalledTimes(1);
    const [org, id, version, body] = api.updateTicketOnServer.mock.calls[0];
    expect([org, id, version, body.status]).toEqual(['org-1', 10, 1, 'done']);
    expect(must((await db.issues.get(10))).version).toBe(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.updateTicketOnServer).toHaveBeenCalledTimes(1);
  });

  it('sends one request for several quick changes to the same ticket', async () => {
    api.updateTicketOnServer.mockResolvedValue(ok({ ...serverTicket, version: 2 }));
    await db.issues.update(10, { status: 'inprogress' });
    await db.issues.update(10, { title: 'Renamed' });
    await delayPasses();
    expect(api.updateTicketOnServer).toHaveBeenCalledTimes(1);
    expect(api.updateTicketOnServer.mock.calls[0][3]).toMatchObject({ status: 'inprogress', title: 'Renamed' });
  });

  it('sends a changed space', async () => {
    api.updateSpaceOnServer.mockResolvedValue(ok({ ...serverSpace, version: 2 }));
    await db.spaces.update(1, { name: 'New name' });
    await delayPasses();
    expect(api.updateSpaceOnServer).toHaveBeenCalledWith('org-1', 1, 1, expect.objectContaining({ name: 'New name' }));
    expect(must((await db.spaces.get(1))).version).toBe(2);
  });

  it('takes the server\'s copy when someone else changed the ticket first', async () => {
    api.updateTicketOnServer.mockResolvedValue(refused(409));
    api.listTickets.mockResolvedValue(ok([{ ...serverTicket, title: 'Their change', version: 5 }]));
    await db.issues.update(10, { title: 'My change' });
    await delayPasses();
    const row = must((await db.issues.get(10)));
    expect([row.title, row.version]).toEqual(['Their change', 5]);
  });

  it('keeps a change that could not be sent and tries again', async () => {
    api.updateTicketOnServer.mockResolvedValueOnce(refused(0)).mockResolvedValue(ok({ ...serverTicket, version: 2 }));
    await db.issues.update(10, { status: 'done' });
    await vi.advanceTimersByTimeAsync(400);
    await vi.waitFor(() => expect(api.updateTicketOnServer).toHaveBeenCalledTimes(1));
    expect(must((await db.issues.get(10))).version).toBe(1);
    await vi.advanceTimersByTimeAsync(6000);
    await vi.waitFor(() => expect(api.updateTicketOnServer).toHaveBeenCalledTimes(2));
    await vi.waitFor(async () => expect(must((await db.issues.get(10))).version).toBe(2));
  });

  it('sends a delete with the version, and does not mind that the server no longer has it', async () => {
    api.deleteTicketOnServer.mockResolvedValue(refused(404));
    await db.issues.delete(10);
    await delayPasses();
    expect(api.deleteTicketOnServer).toHaveBeenCalledWith('org-1', 10, 1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.deleteTicketOnServer).toHaveBeenCalledTimes(1);
  });

  it('does not update a ticket that was deleted straight after it was changed', async () => {
    api.deleteTicketOnServer.mockResolvedValue(ok(undefined));
    await db.issues.update(10, { status: 'done' });
    await db.issues.delete(10);
    await flushHostedSync();
    expect(api.updateTicketOnServer).not.toHaveBeenCalled();
    expect(api.deleteTicketOnServer).toHaveBeenCalledTimes(1);
  });

  it('flush sends at once, without waiting for the delay', async () => {
    api.updateTicketOnServer.mockResolvedValue(ok({ ...serverTicket, version: 2 }));
    await db.issues.update(10, { status: 'done' });
    await flushHostedSync();
    expect(api.updateTicketOnServer).toHaveBeenCalledTimes(1);
  });
});

describe('sending the assignee as a user id', () => {
  beforeEach(async () => { await initHostedSync(); api.updateTicketOnServer.mockResolvedValue(ok({ ...serverTicket, version: 2 })); });

  it('sends the id the person was picked with, never the name', async () => {
    await db.issues.update(10, { assignee: 'Asha Rao', assigneeInitials: 'AR', assigneeId: 'u-asha' });
    await delayPasses();
    const body = api.updateTicketOnServer.mock.calls[0][3];
    expect(body.assigneeId).toBe('u-asha');
    expect(people.assignablePeople).not.toHaveBeenCalled();
  });

  it('turns a name set without an id (bulk edit, Viva) into the one matching person, replacing an older id', async () => {
    await db.issues.update(10, { assigneeId: 'u-old', assignee: 'Old' });
    await db.issues.update(10, { assignee: 'Asha Rao', assigneeInitials: 'AR' });
    await delayPasses();
    expect(people.assignablePeople).toHaveBeenCalledWith('org-1', 1);
    expect(api.updateTicketOnServer.mock.calls[0][3].assigneeId).toBe('u-asha');
    expect(must(await db.issues.get(10)).assigneeId).toBe('u-asha');
  });

  it('unassigns when the name is emptied', async () => {
    await db.issues.update(10, { assignee: '', assigneeInitials: '' });
    await delayPasses();
    expect('assigneeId' in api.updateTicketOnServer.mock.calls[0][3] && api.updateTicketOnServer.mock.calls[0][3].assigneeId === undefined).toBe(true); // present and empty: ticketToServer sends it as null
  });

  it('edge case: a name two people share is not sent, the person is told, and the old assignee comes back', async () => {
    await db.issues.update(10, { title: 'Other change', assignee: 'Sam Lee', assigneeInitials: 'SL' });
    await delayPasses();
    expect(dialog.alertDialog).toHaveBeenCalledWith(expect.objectContaining({ message: 'Two people are called Sam Lee: choose them from the list.' }));
    const body = api.updateTicketOnServer.mock.calls[0][3];
    expect(body.title).toBe('Other change');
    expect(body).not.toHaveProperty('assigneeId');
    expect(must(await db.issues.get(10)).assignee).toBeUndefined();
  });

  it('edge case: a name nobody has is not sent either', async () => {
    await db.issues.update(10, { assignee: 'Zed Poe' });
    await delayPasses();
    expect(dialog.alertDialog).toHaveBeenCalledWith(expect.objectContaining({ message: "Zed Poe can't be given tickets in this space." }));
    expect(api.updateTicketOnServer.mock.calls[0][3]).not.toHaveProperty('assigneeId');
  });

  it('edge case: keeps the change queued when the list of people cannot be fetched', async () => {
    people.assignablePeople.mockRejectedValueOnce(new Error('offline'));
    await db.issues.update(10, { assignee: 'Asha Rao' });
    await vi.advanceTimersByTimeAsync(400);
    await vi.waitFor(() => expect(people.assignablePeople).toHaveBeenCalledTimes(1));
    expect(api.updateTicketOnServer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6000);
    await vi.waitFor(() => expect(api.updateTicketOnServer).toHaveBeenCalledTimes(1));
    expect(api.updateTicketOnServer.mock.calls[0][3].assigneeId).toBe('u-asha');
  });

  it('edge case: when the server refuses the person, shows its message and puts the old assignee back', async () => {
    await db.issues.update(10, { assignee: 'Asha Rao', assigneeId: 'u-asha' });
    api.updateTicketOnServer.mockResolvedValueOnce({ ok: false, status: 400, message: 'Some fields need attention.', fields: { assigneeId: 'This person cannot be given tickets of this space.' } });
    await delayPasses();
    expect(dialog.alertDialog).toHaveBeenCalledWith(expect.objectContaining({ message: 'This person cannot be given tickets of this space.' }));
    expect(must(await db.issues.get(10)).assigneeId).toBeUndefined();
  });
});

describe('a refusal is final, never sent again', () => {
  beforeEach(async () => { await initHostedSync(); });
  const stepRefusal = { ok: false as const, status: 400, message: 'Move one step at a time (To Do → In Progress). Someone who manages this space can move it further.', fields: { status: 'Move one step at a time.' } };

  it('edge case: a status jump the server refuses is dropped from the queue, the server value comes back, and the person is told once', async () => {
    api.updateTicketOnServer.mockResolvedValue(stepRefusal);
    await db.issues.update(10, { status: 'done' });
    await delayPasses();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(api.updateTicketOnServer).toHaveBeenCalledTimes(1);
    expect(waitingIssues().size).toBe(0);
    expect(must(await db.issues.get(10)).status).toBe(serverTicket.status);
    expect(dialog.alertDialog).toHaveBeenCalledTimes(1);
    expect(dialog.alertDialog).toHaveBeenCalledWith(expect.objectContaining({ message: stepRefusal.message }));
  });

  it('edge case: a 403 is final too, and the assignee refusal is not sent again either', async () => {
    api.updateTicketOnServer.mockResolvedValueOnce(refused(403, 'You do not have access to this.'));
    await db.issues.update(10, { title: 'Mine' });
    await delayPasses();
    api.updateTicketOnServer.mockResolvedValueOnce({ ok: false, status: 400, message: 'Some fields need attention.', fields: { assigneeId: 'This person cannot be given tickets of this space.' } });
    await db.issues.update(10, { assignee: 'Asha Rao', assigneeId: 'u-asha' });
    await delayPasses();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(api.updateTicketOnServer).toHaveBeenCalledTimes(2);
    expect(waitingIssues().size).toBe(0);
    expect(must(await db.issues.get(10)).title).toBe('From the server');
  });

  it('a server error (5xx) is still tried again', async () => {
    api.updateTicketOnServer.mockResolvedValueOnce(refused(503)).mockResolvedValue(ok({ ...serverTicket, version: 2 }));
    await db.issues.update(10, { status: 'inprogress' });
    await delayPasses();
    await vi.advanceTimersByTimeAsync(6000);
    await vi.waitFor(() => expect(api.updateTicketOnServer).toHaveBeenCalledTimes(2));
    expect(dialog.alertDialog).not.toHaveBeenCalled();
  });

  it('edge case: a refused space change and a refused delete are not sent again', async () => {
    api.updateSpaceOnServer.mockResolvedValue(refused(403, 'You do not have access to this.'));
    api.deleteTicketOnServer.mockResolvedValue(refused(403, 'You do not have access to this.'));
    await db.spaces.update(1, { name: 'Renamed' });
    await db.issues.delete(10);
    await delayPasses();
    await vi.advanceTimersByTimeAsync(30_000);
    expect([api.updateSpaceOnServer.mock.calls.length, api.deleteTicketOnServer.mock.calls.length]).toEqual([1, 1]);
    expect([waitingSpaces().size, waitingIssues().size]).toEqual([0, 0]);
    expect(must(await db.spaces.get(1)).name).toBe(serverSpace.name);
  });
});

describe('a refused delete comes back', () => {
  beforeEach(async () => { await initHostedSync(); });
  const lostRow = makeIssue({ id: 11, spaceId: 1, key: 'LIRA-2', title: 'Second', version: 1 });

  it('edge case: a refused ticket delete (403) puts the ticket back in the cache and says why', async () => {
    api.deleteTicketOnServer.mockResolvedValue(refused(403, 'You only have view access.'));
    await db.issues.delete(10);
    await delayPasses();
    expect(must(await db.issues.get(10)).title).toBe('From the server');
    expect(waitingIssues().size).toBe(0);
    expect(dialog.alertDialog).toHaveBeenCalledTimes(1);
    expect(dialog.alertDialog).toHaveBeenCalledWith({ title: 'Not deleted', message: 'You only have view access.' });
  });

  it('edge case: a stale version (409) brings back the newer copy', async () => {
    api.deleteTicketOnServer.mockResolvedValue(refused(409, 'Someone changed it first.'));
    api.listTickets.mockResolvedValue(ok([{ ...serverTicket, title: 'Newer', version: 2 }]));
    await db.issues.delete(10);
    await delayPasses();
    expect(must(await db.issues.get(10)).title).toBe('Newer');
    expect(dialog.alertDialog).toHaveBeenCalledTimes(1);
  });

  it('edge case: a refused space delete brings back the space and its tickets, with one message', async () => {
    api.deleteSpaceOnServer.mockResolvedValue(refused(403, 'Only an owner can delete a space.'));
    api.deleteTicketOnServer.mockResolvedValue(refused(403, 'You only have view access.'));
    api.listTickets.mockResolvedValue(ok([serverTicket, lostRow]));
    await db.issues.put(lostRow);
    await db.issues.bulkDelete([10, 11]);
    await db.spaces.delete(1);
    await delayPasses();
    expect(await db.spaces.get(1)).toBeDefined();
    expect(await db.issues.count()).toBe(2);
    expect(dialog.alertDialog).toHaveBeenCalledTimes(1);
    expect(dialog.alertDialog).toHaveBeenCalledWith({ title: 'Not deleted', message: 'Only an owner can delete a space.' });
  });

  it('edge case: a 404 means it is already gone, so nothing is restored or shown', async () => {
    api.deleteTicketOnServer.mockResolvedValue(refused(404));
    await db.issues.delete(10);
    await delayPasses();
    expect(await db.issues.get(10)).toBeUndefined();
    expect(dialog.alertDialog).not.toHaveBeenCalled();
  });

  it('edge case: a network failure keeps the delete queued and the row gone', async () => {
    api.deleteTicketOnServer.mockResolvedValue(refused(0, 'offline'));
    await db.issues.delete(10);
    await delayPasses();
    expect(waitingIssues().has(10)).toBe(true);
    expect(await db.issues.get(10)).toBeUndefined();
    api.deleteTicketOnServer.mockResolvedValue(ok(undefined));
    await vi.advanceTimersByTimeAsync(6000);
    await vi.waitFor(() => expect(waitingIssues().size).toBe(0));
    expect(dialog.alertDialog).not.toHaveBeenCalled();
  });
});

describe('creating', () => {
  it('creates a ticket with the id of the person named, and refuses clearly when the name is not one person', async () => {
    api.createTicketOnServer.mockResolvedValue(ok({ ...serverTicket, id: 78, version: 1 }));
    const { id: _id, ...draft } = makeIssue({ spaceId: 1, assignee: 'Asha Rao', assigneeInitials: 'AR' });
    await createIssueHosted(draft);
    expect(api.createTicketOnServer.mock.calls[0][2]).toMatchObject({ assigneeId: 'u-asha' });
    await expect(createIssueHosted({ ...draft, assignee: 'Sam Lee' })).rejects.toThrow('Two people are called Sam Lee');
    expect(api.createTicketOnServer).toHaveBeenCalledTimes(1);
  });

  it('creates a ticket on the server first and keeps the server\'s row, number and key in the cache', async () => {
    api.createTicketOnServer.mockResolvedValue(ok({ ...serverTicket, id: 77, key: 'LIRA-9', version: 1 }));
    const { id: _id, ...draft } = makeIssue({ spaceId: 1, key: 'LIRA-LOCAL' });
    const id = await createIssueHosted(draft);
    expect(id).toBe(77);
    expect(must((await db.issues.get(77))).key).toBe('LIRA-9');
    expect(api.createTicketOnServer).toHaveBeenCalledWith('org-1', 1, expect.objectContaining({ spaceId: 1 }));
  });

  it('creates a space the same way', async () => {
    api.createSpaceOnServer.mockResolvedValue(ok({ ...serverSpace, id: 5 }));
    const { id: _id, ...draft } = makeSpace({ key: 'NEW' });
    expect(await createSpaceHosted(draft)).toBe(5);
    expect(must((await db.spaces.get(5))).key).toBe('LIRA');
  });

  it('stores nothing and says why when the server refuses', async () => {
    api.createTicketOnServer.mockResolvedValue(refused(403, 'You do not have access to this.'));
    const { id: _id, ...draft } = makeIssue({ spaceId: 1 });
    await expect(createIssueHosted(draft)).rejects.toThrow('You do not have access to this.');
    expect(await db.issues.count()).toBe(0);
  });

  it('does not queue the row it just stored for sending', async () => {
    api.createTicketOnServer.mockResolvedValue(ok({ ...serverTicket, id: 78, version: 1 }));
    await initHostedSync();
    const { id: _id, ...draft } = makeIssue({ spaceId: 1 });
    await createIssueHosted(draft);
    await flushHostedSync();
    expect(api.updateTicketOnServer).not.toHaveBeenCalled();
  });
});
