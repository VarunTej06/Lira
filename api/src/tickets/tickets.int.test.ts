import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { must } from '../common/must';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';

const ticket = {
  title: 'Fix the board', type: 'task', status: 'todo', priority: 'medium', rank: 1000, description: '<p>text</p>',
  reporter: 'Asha Rao', reporterInitials: 'AR', labels: ['ui'], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [],
};

describe.skipIf(!ADMIN_URL)('tickets on a real database', () => {
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb(); });
  afterAll(async () => { await db?.stop(); });

  type Person = Awaited<ReturnType<RealDb['signUp']>>;
  const makeSpace = async (p: Person, key = 'LIRA') =>
    ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key, name: key, icon: 'rocket', color: '#336699' }, p.session)).body as { id: number }).id;
  const listPath = (p: Person, spaceId: number) => `/api/orgs/${p.orgId}/spaces/${spaceId}/tickets`;
  const onePath = (p: Person, id: number) => `/api/orgs/${p.orgId}/tickets/${id}`;
  const create = (p: Person, spaceId: number, extra: object = {}) => db.call('POST', listPath(p, spaceId), { ...ticket, ...extra }, p.session);
  const idOf = (r: { body: unknown }) => (r.body as { id: number }).id;

  it('creates tickets with keys the server numbers, per space, and keeps every field the app sent', async () => {
    const p = await db.signUp('keys@example.com');
    const a = await makeSpace(p, 'AAA'); const b = await makeSpace(p, 'BBB');
    const first = await create(p, a); const second = await create(p, a, { title: 'Second' }); const other = await create(p, b);
    expect([first.status, (first.body as { key: string }).key, (second.body as { key: string }).key, (other.body as { key: string }).key]).toEqual([201, 'AAA-1', 'AAA-2', 'BBB-1']);
    expect(first.body).toMatchObject({ spaceId: a, title: 'Fix the board', labels: ['ui'], description: '<p>text</p>', version: 1, reporter: 'Test Person' });
    expect(typeof (first.body as { id: unknown }).id).toBe('number');
    const listed = await db.call('GET', listPath(p, a), undefined, p.session);
    expect((listed.body as { key: string }[]).map(t => t.key)).toEqual(['AAA-1', 'AAA-2']);
    expect((await db.call('GET', onePath(p, idOf(first)), undefined, p.session)).body).toMatchObject({ key: 'AAA-1', labels: ['ui'] });
  });

  it('changes some fields and leaves the rest, clears a field with null, and counts the version', async () => {
    const p = await db.signUp('edit@example.com');
    const space = await makeSpace(p);
    const id = idOf(await create(p, space, { assigneeId: p.userId, dueDate: '2026-12-01T00:00:00.000Z' }));
    const changed = await db.call('PATCH', onePath(p, id), { version: 1, status: 'done', labels: ['ui', 'api'], assigneeId: null, dueDate: null }, p.session);
    expect(changed.status).toBe(200);
    const body = changed.body as Record<string, unknown>;
    expect(body).toMatchObject({ status: 'done', labels: ['ui', 'api'], version: 2, title: 'Fix the board', description: '<p>text</p>' });
    expect(body.assignee).toBeUndefined();
    expect(body.assigneeId).toBeUndefined();
    expect(body.dueDate).toBeUndefined();
  });

  it('refuses a stale version with 409 and a delete on a stale version with 409', async () => {
    const p = await db.signUp('stale@example.com');
    const id = idOf(await create(p, await makeSpace(p)));
    await db.call('PATCH', onePath(p, id), { version: 1, title: 'First' }, p.session);
    expect((await db.call('PATCH', onePath(p, id), { version: 1, title: 'Second' }, p.session)).status).toBe(409);
    expect((await db.call('DELETE', onePath(p, id), { version: 1 }, p.session)).status).toBe(409);
    expect((await db.call('DELETE', onePath(p, id), { version: 2 }, p.session)).status).toBe(204);
    expect((await db.call('GET', onePath(p, id), undefined, p.session)).status).toBe(404);
  });

  it('writes an audit row for each change that names the ticket and the fields, never its text', async () => {
    const p = await db.signUp('audit@example.com');
    const id = idOf(await create(p, await makeSpace(p), { title: 'Secret plans' }));
    await db.call('PATCH', onePath(p, id), { version: 1, description: '<p>more secrets</p>' }, p.session);
    await db.call('DELETE', onePath(p, id), { version: 2 }, p.session);
    const rows = await db.rows<{ action: string; detail: Record<string, unknown> }>("SELECT action, detail FROM audit_log WHERE action LIKE 'ticket.%' AND org_id = $1 ORDER BY id", [p.orgId]);
    expect(rows.map(r => r.action)).toEqual(['ticket.create', 'ticket.update', 'ticket.delete']);
    expect(rows[1].detail).toMatchObject({ ticketId: id, fields: 'description' });
    expect(JSON.stringify(rows)).not.toMatch(/secret/i);
  });

  it('keeps organisations apart for every ticket call', async () => {
    const a = await db.signUp('ta@example.com');
    const b = await db.signUp('tb@example.com');
    const spaceB = await makeSpace(b, 'SECRET');
    const idB = idOf(await create(b, spaceB));

    expect((await db.call('GET', listPath(b, spaceB), undefined, a.session)).status).toBe(404);
    expect((await db.call('POST', listPath(b, spaceB), ticket, a.session)).status).toBe(404);
    // A uses its own organisation in the address but B's numbers: they are simply not there.
    expect((await db.call('GET', listPath(a, spaceB), undefined, a.session)).status).toBe(404);
    expect((await db.call('POST', listPath(a, spaceB), ticket, a.session)).status).toBe(404);
    expect((await db.call('GET', onePath(a, idB), undefined, a.session)).status).toBe(404);
    expect((await db.call('PATCH', onePath(a, idB), { version: 1, title: 'Mine' }, a.session)).status).toBe(404);
    expect((await db.call('DELETE', onePath(a, idB), { version: 1 }, a.session)).status).toBe(404);
    expect((await db.rows<{ title: string }>('SELECT title FROM tickets WHERE id = $1', [idB]))[0].title).toBe('Fix the board');
    expect((await db.rows('SELECT 1 FROM tickets WHERE org_id = $1', [a.orgId])).length).toBe(0);
  });

  it('refuses a parent or epic from another space or organisation, and a ticket as its own parent', async () => {
    const p = await db.signUp('parent@example.com');
    const other = await db.signUp('parent-other@example.com');
    const s1 = await makeSpace(p, 'ONE'); const s2 = await makeSpace(p, 'TWO'); const so = await makeSpace(other, 'OTH');
    const epic = idOf(await create(p, s1, { type: 'epic' }));
    const foreign = idOf(await create(other, so));
    expect((await create(p, s1, { type: 'subtask', parentId: epic })).status).toBe(201);
    expect((await create(p, s2, { parentId: epic })).status).toBe(400);
    expect((await create(p, s1, { parentId: foreign })).status).toBe(400);
    expect((await create(p, s1, { parentId: 999999 })).status).toBe(400);
    expect((await db.call('PATCH', onePath(p, epic), { version: 1, parentId: epic }, p.session)).status).toBe(400);
    expect((await db.call('PATCH', onePath(p, epic), { version: 1, parentId: foreign }, p.session)).status).toBe(400);
  });

  it('shows nothing to a member without a grant (not found), and nothing without a session or from a forged origin', async () => {
    const owner = await db.signUp('tboss@example.com');
    const member = await db.signUp('tmember@example.com');
    await db.admin.query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'member')", [owner.orgId, member.userId]);
    const space = await makeSpace(owner);
    expect((await db.call('GET', listPath(owner, space), undefined, member.session)).status).toBe(404);
    expect((await db.call('POST', listPath(owner, space), ticket, member.session)).status).toBe(404);
    expect((await db.call('GET', listPath(owner, space))).status).toBe(401);
    expect((await db.call('POST', listPath(owner, space), ticket, { ...owner.session, Origin: 'https://evil.example' })).status).toBe(403);
  });

  it('refuses unknown fields, a smuggled id or organisation, and ticket numbers it did not give', async () => {
    const p = await db.signUp('smuggle@example.com');
    const space = await makeSpace(p);
    for (const extra of [{ org_id: p.orgId }, { id: 5 }, { key: 'LIRA-99' }, { version: 7 }, { spaceId: 1 }, { attachments: [] }]) {
      expect((await create(p, space, extra)).status, JSON.stringify(extra)).toBe(400);
    }
    expect((await create(p, space, { title: '' })).status).toBe(400);
    expect((await db.rows('SELECT 1 FROM tickets WHERE org_id = $1', [p.orgId])).length).toBe(0);
  });

  it('takes a larger body on ticket routes only: a 100 KB description is stored, a 100 KB space description is refused', async () => {
    const p = await db.signUp('size@example.com');
    const space = await makeSpace(p);
    const big = await create(p, space, { description: 'x'.repeat(100_000) });
    expect(big.status).toBe(201);
    expect(((await db.call('GET', onePath(p, idOf(big)), undefined, p.session)).body as { description: string }).description.length).toBe(100_000);
    expect((await create(p, space, { description: 'x'.repeat(200_001) })).status).toBe(400);
    expect((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key: 'BIG', name: 'x', icon: 'a', color: '#336699', description: 'x'.repeat(100_000) }, p.session)).status).toBe(413);
    expect((await create(p, space, { description: 'x'.repeat(600_000) })).status).toBe(413);
  });

  it('removes a space with its tickets, and a deleted parent leaves its children without a parent', async () => {
    const p = await db.signUp('cascade@example.com');
    const space = await makeSpace(p);
    const parent = idOf(await create(p, space, { type: 'epic' }));
    const child = idOf(await create(p, space, { type: 'task', parentId: parent }));
    expect((await db.call('DELETE', onePath(p, parent), { version: 1 }, p.session)).status).toBe(204);
    expect((await db.call('GET', onePath(p, child), undefined, p.session)).body).not.toHaveProperty('parentId', parent);
    expect((await db.call('DELETE', `/api/orgs/${p.orgId}/spaces/${space}`, { version: 1 }, p.session)).status).toBe(204);
    expect((await db.rows('SELECT 1 FROM tickets WHERE org_id = $1', [p.orgId])).length).toBe(0);
  });

  describe('status moves follow the person level on the space', () => {
    interface Setup { owner: Person; space: number; member: Person; guest: Person; manager: Person; viewer: Person }
    const errorOf = (r: { body: unknown }) => (r.body as { error: { code: string; fields?: Record<string, string> } }).error;
    const move = (p: Person, owner: Person, id: number, version: number, status: string) => db.call('PATCH', onePath(owner, id), { version, status }, p.session);

    async function setup(tag: string): Promise<Setup> {
      const owner = await db.signUp(`st-${tag}-owner@example.com`);
      const space = await makeSpace(owner);
      const [member, guest, manager, viewer] = await Promise.all(['member', 'guest', 'member', 'viewer'].map((role, i) => db.addMember(owner, `st-${tag}-${i}@example.com`, role)));
      const levels: [Person, string][] = [[member, 'edit'], [guest, 'edit'], [manager, 'manage'], [viewer, 'view']];
      for (const [who, level] of levels) {
        await db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(space), level }, owner.session);
      }
      return { owner, space, member, guest, manager, viewer };
    }

    it('refuses a Member or Guest jump, a Member creating as Done, and an unknown status; a Viewer is still forbidden', async () => {
      const s = await setup('refuse');
      const id = idOf(await create(s.owner, s.space, { status: 'todo' }));
      const jump = await move(s.member, s.owner, id, 1, 'done');
      expect([jump.status, errorOf(jump).code]).toEqual([400, 'status_step']);
      expect(errorOf(jump).fields).toHaveProperty('status');
      expect((await move(s.guest, s.owner, id, 1, 'done')).status).toBe(400);
      const madeDone = await create(s.member, s.space, { status: 'done' });
      expect([madeDone.status, errorOf(madeDone).code]).toEqual([400, 'status_step']);
      expect((await create(s.member, s.space, { status: 'inprogress' })).status).toBe(400);
      expect((await create(s.owner, s.space, { status: 'shipped' })).status).toBe(400);
      expect((await move(s.owner, s.owner, id, 1, 'shipped')).status).toBe(400);
      expect((await move(s.viewer, s.owner, id, 1, 'inprogress')).status).toBe(403);
      expect((await db.rows<{ status: string; version: number }>('SELECT status, version FROM tickets WHERE id = $1', [id]))[0]).toEqual({ status: 'todo', version: 1 });
      expect((await db.rows('SELECT 1 FROM tickets WHERE org_id = $1', [s.owner.orgId])).length).toBe(1);
    });

    it('lets a Member move one step forward and back and reopen a Done ticket, and leaves a change without status alone', async () => {
      const s = await setup('step');
      const id = idOf(await create(s.member, s.space, { status: 'backlog' }));
      expect((await create(s.member, s.space, { status: 'todo' })).status).toBe(201);
      const steps = ['todo', 'inprogress', 'todo', 'inprogress', 'done', 'inprogress'];
      for (const [i, status] of steps.entries()) expect((await move(s.member, s.owner, id, i + 1, status)).status, status).toBe(200);
      const renamed = await db.call('PATCH', onePath(s.owner, id), { version: 7, title: 'Renamed', status: 'inprogress' }, s.member.session);
      expect([renamed.status, (renamed.body as { status: string }).status]).toEqual([200, 'inprogress']);
      expect((await db.call('PATCH', onePath(s.owner, id), { version: 8, blocked: true }, s.guest.session)).status).toBe(200);
    });

    it('lets a person granted Manage and the Owner move Backlog to Done, and the Owner create as Done', async () => {
      const s = await setup('manage');
      const a = idOf(await create(s.owner, s.space, { status: 'backlog' }));
      const b = idOf(await create(s.owner, s.space, { status: 'backlog' }));
      expect((await move(s.manager, s.owner, a, 1, 'done')).status).toBe(200);
      expect((await move(s.owner, s.owner, b, 1, 'done')).status).toBe(200);
      expect((await create(s.owner, s.space, { status: 'done' })).status).toBe(201);
      expect((await create(s.manager, s.space, { status: 'inprogress' })).status).toBe(201);
    });

    it('lets a ticket holding an unknown status be moved once to any known one by a Member', async () => {
      const s = await setup('unknown');
      const id = idOf(await create(s.owner, s.space));
      await db.admin.query("UPDATE tickets SET status = 'shipped' WHERE id = $1", [id]);
      expect((await db.call('PATCH', onePath(s.owner, id), { version: 1, title: 'Kept', status: 'shipped' }, s.member.session)).status).toBe(200);
      expect((await move(s.member, s.owner, id, 2, 'done')).status).toBe(200);
      expect((await move(s.member, s.owner, id, 3, 'todo')).status).toBe(400);
    });
  });

  describe('the assignee is a user id the server checks against the space', () => {
    interface Setup { owner: Person; space: number; viewer: Person; stranger: Person; viaTeam: Person; worker: Person; admin: Person }
    const refusal = (r: { status: number; body: unknown }) => ({ status: r.status, fields: (r.body as { error: { fields?: Record<string, string> } }).error.fields });
    const grant = (owner: Person, who: Person, space: number, level: string) =>
      db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(space), level }, owner.session);

    async function setup(tag: string): Promise<Setup> {
      const owner = await db.signUp(`as-${tag}-owner@example.com`);
      const space = await makeSpace(owner);
      const [viewer, stranger, viaTeam, worker, admin] = await Promise.all(['viewer', 'member', 'member', 'member', 'admin'].map((role, i) => db.addMember(owner, `as-${tag}-${i}@example.com`, role)));
      await grant(owner, viewer, space, 'view');
      await grant(owner, worker, space, 'edit');
      const team = ((await db.call('POST', `/api/orgs/${owner.orgId}/teams`, { name: 'Builders' }, owner.session)).body as { id: string }).id;
      await db.call('PUT', `/api/orgs/${owner.orgId}/teams/${team}/members`, { userIds: [viaTeam.userId] }, owner.session);
      await db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'team', subjectId: team, kind: 'space', objectId: String(space), level: 'edit' }, owner.session);
      return { owner, space, viewer, stranger, viaTeam, worker, admin };
    }

    it('refuses to create or change a ticket for a Viewer, a member without the space, a person of another organisation, an unknown id, and a name', async () => {
      const s = await setup('refuse');
      const outsider = await db.signUp('as-refuse-outsider@example.com');
      const own = idOf(await create(s.owner, s.space));
      const bad = [s.viewer.userId, s.stranger.userId, outsider.userId, '6b0c9a3e-1d8e-4a52-9d0e-3f7a4c8f2b11'];
      for (const assigneeId of bad) {
        expect(refusal(await create(s.owner, s.space, { assigneeId })), `create ${assigneeId}`).toEqual({ status: 400, fields: { assigneeId: 'This person cannot be given tickets of this space.' } });
        expect(refusal(await db.call('PATCH', onePath(s.owner, own), { version: 1, assigneeId }, s.owner.session)), `update ${assigneeId}`).toEqual({ status: 400, fields: { assigneeId: 'This person cannot be given tickets of this space.' } });
      }
      expect(refusal(await create(s.owner, s.space, { assigneeId: 'not-a-uuid' })).status).toBe(400);
      expect(refusal(await create(s.owner, s.space, { assignee: 'Asha Rao' }))).toEqual({ status: 400, fields: { assignee: 'This field is not accepted.' } });
      expect((await db.call('PATCH', onePath(s.owner, own), { version: 1, assignee: 'Asha Rao' }, s.owner.session)).status).toBe(400);
      expect((await db.rows('SELECT 1 FROM tickets WHERE org_id = $1 AND assignee_id IS NOT NULL', [s.owner.orgId])).length).toBe(0);
      expect((await db.rows('SELECT 1 FROM tickets WHERE org_id = $1', [s.owner.orgId])).length).toBe(1); // the refused creates left nothing behind
    });

    it('accepts the Owner, an Admin, a member given the space and a member who has it through a team, and unassigns with null', async () => {
      const s = await setup('accept');
      for (const who of [s.owner, s.admin, s.worker, s.viaTeam]) {
        const made = await create(s.owner, s.space, { assigneeId: who.userId });
        expect(made.status, who.userId).toBe(201);
        expect(made.body).toMatchObject({ assigneeId: who.userId });
      }
      const id = idOf(await create(s.owner, s.space));
      const set = await db.call('PATCH', onePath(s.owner, id), { version: 1, assigneeId: s.viaTeam.userId }, s.owner.session);
      expect(set.body).toMatchObject({ assigneeId: s.viaTeam.userId, version: 2 });
      const cleared = (await db.call('PATCH', onePath(s.owner, id), { version: 2, assigneeId: null }, s.owner.session)).body as Record<string, unknown>;
      expect([cleared.assigneeId, cleared.assignee, cleared.version]).toEqual([undefined, undefined, 3]);
      const audit = await db.rows<{ detail: { fields: string } }>("SELECT detail FROM audit_log WHERE action = 'ticket.update' AND org_id = $1 ORDER BY id", [s.owner.orgId]);
      expect(audit.map(a => a.detail.fields)).toEqual(['assigneeId', 'assigneeId']);
    });

    it('checks only a CHANGED assignee on update: a person who lost access does not block other edits, but cannot be given the ticket again', async () => {
      const s = await setup('lost');
      const id = idOf(await create(s.owner, s.space, { assigneeId: s.worker.userId }));
      await db.admin.query("DELETE FROM grants WHERE org_id = $1 AND subject_id = $2", [s.owner.orgId, s.worker.userId]);
      const edited = await db.call('PATCH', onePath(s.owner, id), { version: 1, title: 'Renamed', assigneeId: s.worker.userId }, s.owner.session);
      expect([edited.status, (edited.body as { assigneeId: string }).assigneeId]).toEqual([200, s.worker.userId]);
      expect((await db.call('PATCH', onePath(s.owner, id), { version: 2, status: 'done' }, s.owner.session)).status).toBe(200);
      expect((await create(s.owner, s.space, { assigneeId: s.worker.userId })).status).toBe(400);
      expect((await db.call('PATCH', onePath(s.owner, id), { version: 3, assigneeId: s.viaTeam.userId }, s.owner.session)).status).toBe(200);
    });

    it('answers with the assignee own name: at creation and after a rename, and none for a ticket that has no person', async () => {
      const s = await setup('own-name');
      const id = idOf(await create(s.owner, s.space, { assigneeId: s.worker.userId }));
      const nameOf = async () => (await db.rows<{ name: string }>('SELECT name FROM users WHERE id = $1', [s.worker.userId]))[0].name;
      const read = async (ticketId: number) => (await db.call('GET', onePath(s.owner, ticketId), undefined, s.owner.session)).body as { assignee?: string; assigneeId?: string };
      expect(await read(id)).toMatchObject({ assignee: await nameOf(), assigneeId: s.worker.userId });
      await db.rows('UPDATE users SET name = $2 WHERE id = $1', [s.worker.userId, 'Wren Renamed']);
      const listed = (await db.call('GET', listPath(s.owner, s.space), undefined, s.owner.session)).body as { id: number; assignee?: string }[];
      expect(listed.find(t => t.id === id)?.assignee).toBe('Wren Renamed');
      const none = await read(idOf(await create(s.owner, s.space)));
      expect(none).not.toHaveProperty('assignee');
      expect(none).not.toHaveProperty('assigneeId');
    });

    it('unassigns the tickets of a person removed from the organisation, and keeps the tickets', async () => {
      const s = await setup('leave');
      const id = idOf(await create(s.owner, s.space, { assigneeId: s.worker.userId }));
      await db.admin.query('DELETE FROM memberships WHERE org_id = $1 AND user_id = $2', [s.owner.orgId, s.worker.userId]);
      const rows = await db.rows<{ assignee_id: string | null; org_id: string }>('SELECT assignee_id, org_id FROM tickets WHERE id = $1', [id]);
      expect(rows).toEqual([{ assignee_id: null, org_id: s.owner.orgId }]);
      expect((await db.call('GET', onePath(s.owner, id), undefined, s.owner.session)).body).not.toHaveProperty('assigneeId');
    });
  });

  describe('the status log is written by the server', () => {
    type Log = { from: string; to: string; at: string }[];
    const logOf = async (id: number) => (await db.rows<{ log: Log | null }>("SELECT doc->'statusLog' AS log FROM tickets WHERE id = $1", [id]))[0].log;

    it('appends one entry with the server time when the status changes, and none when it does not', async () => {
      const p = await db.signUp('statuslog@example.com');
      const id = idOf(await create(p, await makeSpace(p)));
      const before = Date.now();
      expect((await db.call('PATCH', onePath(p, id), { version: 1, status: 'inprogress' }, p.session)).status).toBe(200);
      const log = must(await logOf(id));
      expect(log.map(e => [e.from, e.to])).toEqual([['todo', 'inprogress']]);
      expect(Math.abs(Date.parse(log[0].at) - before)).toBeLessThan(60_000);
      expect((await db.call('PATCH', onePath(p, id), { version: 2, status: 'inprogress', title: 'Same status' }, p.session)).status).toBe(200);
      expect((await db.call('PATCH', onePath(p, id), { version: 3, labels: ['x'] }, p.session)).status).toBe(200);
      expect(await logOf(id)).toHaveLength(1);
      expect((await db.call('PATCH', onePath(p, id), { version: 4, status: 'done' }, p.session)).status).toBe(200);
      expect(must(await logOf(id)).map(e => e.to)).toEqual(['inprogress', 'done']);
    });

    it('refuses a statusLog in an update, keeps the stored one, and still takes it when a ticket is created', async () => {
      const p = await db.signUp('statuslog-refuse@example.com');
      const space = await makeSpace(p);
      const history = [{ from: 'todo', to: 'done', at: '2026-01-01T00:00:00.000Z' }];
      const id = idOf(await create(p, space, { statusLog: history }));
      expect(await logOf(id)).toEqual(history);
      expect((await db.call('PATCH', onePath(p, id), { version: 1, statusLog: [] }, p.session)).status).toBe(400);
      expect((await db.call('PATCH', onePath(p, id), { version: 1, statusLog: null }, p.session)).status).toBe(400);
      expect(await logOf(id)).toEqual(history);
    });

    it('keeps at most the last 500 entries', async () => {
      const p = await db.signUp('statuslog-cap@example.com');
      const old = Array.from({ length: 500 }, (_, i) => ({ from: 'todo', to: `s${i}`, at: '2026-01-01T00:00:00.000Z' }));
      const id = idOf(await create(p, await makeSpace(p), { statusLog: old }));
      expect((await db.call('PATCH', onePath(p, id), { version: 1, status: 'inprogress' }, p.session)).status).toBe(200);
      const log = must(await logOf(id));
      expect([log.length, log[0].to, log[499].to]).toEqual([500, 's1', 'inprogress']);
    });
  });

  describe('resolvedAt is written by the server', () => {
    const resolvedOf = async (id: number) => (await db.rows<{ r: string | null }>("SELECT doc->>'resolvedAt' AS r FROM tickets WHERE id = $1", [id]))[0].r;

    it('sets it with the server time on the way to done, clears it on reopening, and leaves it on other changes', async () => {
      const p = await db.signUp('resolved@example.com');
      const id = idOf(await create(p, await makeSpace(p)));
      expect(await resolvedOf(id)).toBeNull();
      const before = Date.now();
      expect((await db.call('PATCH', onePath(p, id), { version: 1, status: 'done' }, p.session)).status).toBe(200);
      const stamped = must(await resolvedOf(id));
      expect(Math.abs(Date.parse(stamped) - before)).toBeLessThan(60_000);
      expect((await db.call('PATCH', onePath(p, id), { version: 2, title: 'Renamed' }, p.session)).status).toBe(200);
      expect(await resolvedOf(id)).toBe(stamped);
      expect((await db.call('PATCH', onePath(p, id), { version: 3, status: 'inprogress' }, p.session)).status).toBe(200);
      expect(await resolvedOf(id)).toBeNull();
    });

    it('refuses resolvedAt in an update, also null, and keeps the stored value', async () => {
      const p = await db.signUp('resolved-refuse@example.com');
      const id = idOf(await create(p, await makeSpace(p), { status: 'done', resolvedAt: '2026-01-01T00:00:00.000Z' }));
      expect((await db.call('PATCH', onePath(p, id), { version: 1, resolvedAt: '2026-02-02T00:00:00.000Z' }, p.session)).status).toBe(400);
      expect((await db.call('PATCH', onePath(p, id), { version: 1, resolvedAt: null }, p.session)).status).toBe(400);
      expect(Date.parse(must(await resolvedOf(id)))).toBe(Date.parse('2026-01-01T00:00:00.000Z'));
    });

    it('gives a ticket created in done the server time, and keeps one an import brings', async () => {
      const p = await db.signUp('resolved-create@example.com');
      const space = await makeSpace(p);
      const plain = idOf(await create(p, space, { status: 'done' }));
      expect(Math.abs(Date.parse(must(await resolvedOf(plain))) - Date.now())).toBeLessThan(60_000);
      const imported = idOf(await create(p, space, { status: 'done', resolvedAt: '2025-05-05T00:00:00.000Z' }));
      expect(Date.parse(must(await resolvedOf(imported)))).toBe(Date.parse('2025-05-05T00:00:00.000Z'));
      const open = idOf(await create(p, space, { status: 'todo' }));
      expect(await resolvedOf(open)).toBeNull();
    });
  });
});
