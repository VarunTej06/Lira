import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { must } from '../common/must';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';

const ticket = {
  title: 'Fix the board', type: 'task', status: 'todo', priority: 'medium', rank: 1000, description: '<p>text</p>',
  reporter: 'Someone Else', reporterInitials: 'SE', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: ['SE'],
};
const OLD = '2020-01-01T00:00:00.000Z';

describe.skipIf(!ADMIN_URL)('who did what and when is recorded by the server', () => {
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb(); });
  afterAll(async () => { await db?.stop(); });

  type Person = Awaited<ReturnType<RealDb['signUp']>>;
  type Doc = Record<string, unknown> & { activity: Record<string, unknown>[]; comments: Record<string, unknown>[]; subtasks: { id: string; createdAt: string }[]; version: number };
  const makeSpace = async (p: Person, key = 'LIRA') =>
    ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key, name: key, icon: 'rocket', color: '#336699' }, p.session)).body as { id: number }).id;
  const onePath = (p: Person, id: number) => `/api/orgs/${p.orgId}/tickets/${id}`;
  const create = (p: Person, space: number, extra: object = {}) => db.call('POST', `/api/orgs/${p.orgId}/spaces/${space}/tickets`, { ...ticket, ...extra }, p.session);
  const made = async (p: Person, extra: object = {}) => (await create(p, await makeSpace(p), extra)).body as Doc & { id: number };
  const patch = (p: Person, id: number, body: object) => db.call('PATCH', onePath(p, id), body, p.session);
  const near = (iso: unknown) => expect(Math.abs(Date.parse(String(iso)) - Date.now())).toBeLessThan(60_000);

  describe('a new ticket', () => {
    it('is reported by the caller, watched by them, and starts its history with one created entry', async () => {
      const p = await db.signUp('rec-create@example.com');
      const t = await made(p, { blocked: true, subtasks: [{ id: 's1', title: 'a', completed: false, createdAt: OLD }] });
      expect([t.reporter, t.reporterInitials, t.watchers]).toEqual(['Test Person', 'TP', ['TP']]);
      expect(t.activity).toHaveLength(1);
      expect(t.activity[0]).toMatchObject({ type: 'created', author: 'Test Person', authorInitials: 'TP', description: 'created this issue' });
      near(t.activity[0].createdAt); near(t.blockedAt); near(t.subtasks[0].createdAt);
    });

    it('keeps what an import brings: reporter, history, comments, blockedAt and subtask times', async () => {
      const p = await db.signUp('rec-import@example.com');
      const activity = [{ id: 'a1', type: 'created', author: 'AR', authorInitials: 'AR', description: 'created this issue', createdAt: OLD }];
      const t = await made(p, { importedKey: 'CERT-1', activity, blocked: true, blockedAt: OLD, comments: [{ id: 'c1', author: 'AR', authorInitials: 'AR', content: 'old', createdAt: OLD }], subtasks: [{ id: 's1', title: 'a', completed: false, createdAt: OLD }] });
      expect([t.reporter, t.watchers, t.blockedAt, t.subtasks[0].createdAt, t.activity.map(a => a.id), t.comments.length]).toEqual(['Someone Else', ['SE'], OLD, OLD, ['a1'], 1]);
    });
  });

  describe('an update', () => {
    it('refuses every server-owned field, also null, and unknown fields, and changes nothing', async () => {
      const p = await db.signUp('rec-refuse@example.com');
      const t = await made(p);
      const fields = { activity: [], comments: [], reporter: 'X', reporterInitials: 'X', blockedAt: OLD, watchers: [], statusLog: [], resolvedAt: OLD, bogus: 1 };
      for (const [name, value] of Object.entries(fields)) {
        for (const v of [value, null]) expect((await patch(p, t.id, { version: 1, [name]: v })).status, `${name} ${JSON.stringify(v)}`).toBe(400);
      }
      expect(((await db.call('GET', onePath(p, t.id), undefined, p.session)).body as Doc).version).toBe(1);
    });

    it('appends a status_change entry with labels and server time, and a field_change entry for other changes', async () => {
      const p = await db.signUp('rec-status@example.com');
      const t = await made(p);
      const r = (await patch(p, t.id, { version: 1, status: 'inprogress', title: 'Renamed', priority: 'medium', labels: [] })).body as Doc;
      expect(r.activity.map(a => [a.type, a.description, a.oldValue, a.newValue])).toEqual([
        ['created', 'created this issue', undefined, undefined], ['status_change', 'changed status', 'To Do', 'In Progress'], ['field_change', 'changed title', 'Fix the board', 'Renamed'],
      ]);
      near(r.activity[1].createdAt);
      const same = (await patch(p, t.id, { version: 2, title: 'Renamed', status: 'inprogress' })).body as Doc;
      expect(same.activity).toHaveLength(3);
    });

    it('stamps blockedAt when blocked is switched on and clears it when switched off', async () => {
      const p = await db.signUp('rec-blocked@example.com');
      const t = await made(p);
      const on = (await patch(p, t.id, { version: 1, blocked: true })).body as Doc;
      near(on.blockedAt);
      const off = (await patch(p, t.id, { version: 2, blocked: false })).body as Doc;
      expect(off).not.toHaveProperty('blockedAt');
    });

    it('stamps a new subtask with the server time and leaves an old one with the stored time', async () => {
      const p = await db.signUp('rec-subtasks@example.com');
      const t = await made(p, { importedKey: 'X-1', subtasks: [{ id: 's1', title: 'a', completed: false, createdAt: OLD }] });
      const sub = (id: string) => ({ id, title: id, completed: false, createdAt: '1999-01-01T00:00:00.000Z' });
      const r = (await patch(p, t.id, { version: 1, subtasks: [sub('s1'), sub('s2')] })).body as Doc;
      expect(r.subtasks.map(s => s.id)).toEqual(['s1', 's2']);
      expect(r.subtasks[0].createdAt).toBe(OLD);
      near(r.subtasks[1].createdAt);
    });
  });

  describe('comments', () => {
    interface S { owner: Person; space: number; other: Person; viewer: Person; ticketId: number }
    async function setup(tag: string): Promise<S> {
      const owner = await db.signUp(`rec-${tag}-owner@example.com`);
      const space = await makeSpace(owner);
      const [other, viewer] = await Promise.all(['member', 'viewer'].map((role, i) => db.addMember(owner, `rec-${tag}-${i}@example.com`, role)));
      for (const [who, level] of [[other, 'edit'], [viewer, 'view']] as const) {
        await db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(space), level }, owner.session);
      }
      return { owner, space, other, viewer, ticketId: must((await create(owner, space)).body as { id: number }).id };
    }
    const path = (p: Person, id: number, commentId = '') => `${onePath(p, id)}/comments${commentId ? `/${commentId}` : ''}`;
    const add = (p: Person, id: number, body: unknown, as: Person = p) => db.call('POST', path(p, id), body, as.session);

    it('adds a comment with the author from the session and the time from the server, and returns the ticket without needing a version', async () => {
      const s = await setup('add');
      await patch(s.owner, s.ticketId, { version: 1, title: 'Edited meanwhile' });
      const r = await add(s.owner, s.ticketId, { content: '<p>First</p>' }, s.other);
      expect(r.status).toBe(201);
      const t = r.body as Doc;
      expect(t.comments[0]).toMatchObject({ author: 'Test Person', authorInitials: 'TP', authorId: s.other.userId, content: '<p>First</p>' });
      near(t.comments[0].createdAt);
      expect([t.version, t.title]).toEqual([3, 'Edited meanwhile']);
    });

    it('lets the author edit, refuses another member with 403, and answers 404 for a comment that is not there', async () => {
      const s = await setup('edit');
      const first = ((await add(s.owner, s.ticketId, { content: 'mine' })).body as Doc).comments[0];
      const edited = await db.call('PATCH', path(s.owner, s.ticketId, String(first.id)), { content: 'changed' }, s.owner.session);
      expect(edited.status).toBe(200);
      expect((edited.body as Doc).comments[0]).toMatchObject({ content: 'changed', authorId: s.owner.userId });
      near((edited.body as Doc).comments[0].updatedAt);
      expect((await db.call('PATCH', path(s.owner, s.ticketId, String(first.id)), { content: 'hijack' }, s.other.session)).status).toBe(403);
      expect((await db.call('PATCH', path(s.owner, s.ticketId, 'nope'), { content: 'x' }, s.owner.session)).status).toBe(404);
      const stored = await db.rows<{ c: string }>("SELECT doc->'comments'->0->>'content' AS c FROM tickets WHERE id = $1", [s.ticketId]);
      expect(stored[0].c).toBe('changed');
    });

    it('leaves a comment without an author to someone who manages the space', async () => {
      const s = await setup('old');
      const t = (await create(s.owner, s.space, { importedKey: 'X-9', comments: [{ id: 'c1', author: 'AR', authorInitials: 'AR', content: 'old', createdAt: OLD }] })).body as Doc & { id: number };
      expect((await db.call('PATCH', path(s.owner, t.id, 'c1'), { content: 'x' }, s.other.session)).status).toBe(403);
      expect((await db.call('PATCH', path(s.owner, t.id, 'c1'), { content: 'by owner' }, s.owner.session)).status).toBe(200);
    });

    it('refuses a Viewer, another organisation (404), empty, oversized and unknown fields, and nothing is saved', async () => {
      const s = await setup('refuse');
      const outsider = await db.signUp('rec-refuse-outsider@example.com');
      expect((await add(s.owner, s.ticketId, { content: 'x' }, s.viewer)).status).toBe(403);
      expect((await db.call('POST', `/api/orgs/${outsider.orgId}/tickets/${s.ticketId}/comments`, { content: 'x' }, outsider.session)).status).toBe(404);
      for (const body of [{ content: '  ' }, { content: 'x'.repeat(100001) }, { content: 'x', authorId: s.owner.userId }, { content: 'x', author: 'Boss' }, {}]) {
        expect((await add(s.owner, s.ticketId, body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
      }
      expect((await db.call('POST', path(s.owner, s.ticketId), { content: 'x' }, {})).status).toBe(401);
      expect((await db.rows("SELECT 1 FROM tickets WHERE id = $1 AND doc ? 'comments' AND jsonb_array_length(doc->'comments') > 0", [s.ticketId])).length).toBe(0);
    });

    it('refuses a 501st comment', async () => {
      const s = await setup('full');
      const comments = Array.from({ length: 500 }, (_, i) => ({ id: `c${i}`, author: 'A', authorInitials: 'A', content: 'x', createdAt: OLD }));
      const t = (await create(s.owner, s.space, { importedKey: 'X-5', comments })).body as { id: number };
      expect((await add(s.owner, t.id, { content: 'one too many' })).status).toBe(400);
    });

    it('audits the comment by ids only, never its text', async () => {
      const s = await setup('audit');
      const c = ((await add(s.owner, s.ticketId, { content: 'secret words' })).body as Doc).comments[0];
      await db.call('PATCH', path(s.owner, s.ticketId, String(c.id)), { content: 'more secret words' }, s.owner.session);
      const rows = await db.rows<{ action: string; detail: Record<string, unknown> }>("SELECT action, detail FROM audit_log WHERE action LIKE 'ticket.comment.%' AND org_id = $1 ORDER BY id", [s.owner.orgId]);
      expect(rows.map(r => r.action)).toEqual(['ticket.comment.create', 'ticket.comment.update']);
      expect(rows.every(r => JSON.stringify(r.detail) === JSON.stringify({ ticketId: s.ticketId, commentId: c.id }))).toBe(true);
      expect(JSON.stringify(rows)).not.toContain('secret');
    });
  });
});
