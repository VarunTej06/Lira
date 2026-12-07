import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { must } from '../common/must';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';

const ticket = {
  title: 'With files', type: 'task', status: 'todo', priority: 'medium', rank: 1, description: '', reporter: 'A', reporterInitials: 'A',
  labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [],
};
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

describe.skipIf(!ADMIN_URL)('files in comments on a real database', () => {
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb(); });
  afterAll(async () => { await db?.stop(); });

  type Person = Awaited<ReturnType<RealDb['signUp']>>;
  type Comment = { id: string; content: string; attachments?: { id: string; name: string; size: number; type: string; createdAt: string }[] };
  const setup = async (email: string) => {
    const p = await db.signUp(email);
    const space = ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key: 'LIRA', name: 'L', icon: 'x', color: '#336699' }, p.session)).body as { id: number }).id;
    const newTicket = async () => ((await db.call('POST', `/api/orgs/${p.orgId}/spaces/${space}/tickets`, ticket, p.session)).body as { id: number }).id;
    return { p, newTicket };
  };
  /** A file uploaded and confirmed (or only requested, when `confirmed` is false). */
  const file = async (p: Person, t: number, name = 'plan.png', confirmed = true) => {
    const asked = (await db.call('POST', `/api/orgs/${p.orgId}/tickets/${t}/attachments`, { name, size: 2048, type: 'image/png' }, p.session)).body as { attachment: { id: string } };
    if (confirmed) {
      db.blobs.put(must(db.blobs.issued.at(-1)).path, 2048, PNG);
      await db.call('POST', `/api/orgs/${p.orgId}/attachments/${asked.attachment.id}/confirm`, undefined, p.session);
    }
    return asked.attachment.id;
  };
  const comments = (p: Person, t: number) => `/api/orgs/${p.orgId}/tickets/${t}/comments`;
  const add = (p: Person, t: number, body: unknown) => db.call('POST', comments(p, t), body, p.session);
  const listOf = (r: { body: unknown }) => (r.body as { comments: Comment[] }).comments;

  it('stores a reference to a confirmed file of the ticket, in the order given, with its name, size, type and time', async () => {
    const { p, newTicket } = await setup('files-ok@example.com');
    const t = await newTicket();
    const [a, b] = [await file(p, t, 'a.png'), await file(p, t, 'b.png')];
    const r = await add(p, t, { content: '<p>see</p>', attachmentIds: [b, a] });
    expect(r.status).toBe(201);
    const stored = must(listOf(r)[0].attachments);
    expect(stored.map(f => [f.id, f.name, f.size, f.type])).toEqual([[b, 'b.png', 2048, 'image/png'], [a, 'a.png', 2048, 'image/png']]);
    expect(Number.isNaN(Date.parse(stored[0].createdAt))).toBe(false);
    expect(Object.keys(stored[0]).sort()).toEqual(['createdAt', 'id', 'name', 'size', 'type']);
  });

  it('accepts a comment with a file and no text, and refuses one with neither', async () => {
    const { p, newTicket } = await setup('files-empty@example.com');
    const t = await newTicket();
    const a = await file(p, t);
    expect((await add(p, t, { content: '', attachmentIds: [a] })).status).toBe(201);
    for (const body of [{ content: '' }, { content: '  ', attachmentIds: [] }, { content: '', attachmentIds: [] }]) {
      const r = await add(p, t, body);
      expect([r.status, JSON.stringify(r.body)], JSON.stringify(body)).toEqual([400, expect.stringContaining('Write a comment or add a file.')]);
    }
  });

  it('refuses a file of another ticket, of another organisation, one not confirmed, or one that does not exist, all with the same answer', async () => {
    const { p, newTicket } = await setup('files-refuse@example.com');
    const [t, other] = [await newTicket(), await newTicket()];
    const stranger = await setup('files-stranger@example.com');
    const strangerTicket = await stranger.newTicket();
    const bad = [await file(p, other), await file(stranger.p, strangerTicket), await file(p, t, 'p.png', false), '00000000-0000-4000-8000-000000000000'];
    const answers = [];
    for (const id of bad) {
      const r = await add(p, t, { content: 'x', attachmentIds: [id] });
      answers.push(r);
      expect(r.status).toBe(400);
    }
    expect(new Set(answers.map(r => JSON.stringify(r.body))).size).toBe(1);
    expect(JSON.stringify(answers[0].body)).toContain('A file is not on this ticket.');
    const ok = await file(p, t);
    expect((await add(p, t, { content: 'x', attachmentIds: [ok, bad[0]] })).status).toBe(400);
    expect((await db.call('GET', `/api/orgs/${p.orgId}/tickets/${t}`, undefined, p.session)).body).toMatchObject({ comments: [] });
  });

  it('refuses more than 20 ids, a repeated id, a malformed id and unknown fields', async () => {
    const { p, newTicket } = await setup('files-shape@example.com');
    const t = await newTicket();
    const a = await file(p, t);
    const ids = Array.from({ length: 21 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    for (const body of [{ content: 'x', attachmentIds: ids }, { content: 'x', attachmentIds: [a, a] }, { content: 'x', attachmentIds: ['nope'] }, { content: 'x', attachments: [] }]) {
      expect((await add(p, t, body)).status, JSON.stringify(body).slice(0, 50)).toBe(400);
    }
  });

  it('on an edit, replaces the list when attachmentIds is sent (also with none) and keeps it when it is left out', async () => {
    const { p, newTicket } = await setup('files-edit@example.com');
    const t = await newTicket();
    const [a, b] = [await file(p, t, 'a.png'), await file(p, t, 'b.png')];
    const first = listOf(await add(p, t, { content: 'one', attachmentIds: [a] }))[0];
    const edit = (body: unknown) => db.call('PATCH', `${comments(p, t)}/${first.id}`, body, p.session);
    expect(must(listOf(await edit({ content: 'two' }))[0].attachments).map(f => f.id)).toEqual([a]);
    expect(must(listOf(await edit({ content: 'three', attachmentIds: [b, a] }))[0].attachments).map(f => f.id)).toEqual([b, a]);
    const cleared = listOf(await edit({ content: 'four', attachmentIds: [] }))[0];
    expect([cleared.content, cleared.attachments]).toEqual(['four', undefined]);
    expect((await edit({ content: 'five', attachmentIds: ['00000000-0000-4000-8000-000000000000'] })).status).toBe(400);
  });

  it('audits by ids and counts only, never a file name or the text', async () => {
    const { p, newTicket } = await setup('files-audit@example.com');
    const t = await newTicket();
    const a = await file(p, t, 'secret-plan.png');
    await add(p, t, { content: 'secret words', attachmentIds: [a] });
    const rows = await db.rows<{ detail: unknown }>("SELECT detail FROM audit_log WHERE action = 'ticket.comment.create' AND org_id = $1", [p.orgId]);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/secret/);
  });

  it('keeps the files of an imported comment, and refuses a reference with extra fields', async () => {
    const { p } = await setup('files-import@example.com');
    const space = ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key: 'IMP', name: 'I', icon: 'x', color: '#336699' }, p.session)).body as { id: number }).id;
    const ref = { id: '00000000-0000-4000-8000-000000000001', name: 'old.png', size: 5, type: 'image/png', createdAt: '2020-01-01T00:00:00.000Z' };
    const comment = { id: 'c1', author: 'AR', authorInitials: 'AR', content: 'old', createdAt: '2020-01-01T00:00:00.000Z' };
    const post = (comments: unknown[]) => db.call('POST', `/api/orgs/${p.orgId}/spaces/${space}/tickets`, { ...ticket, importedKey: 'X-1', comments }, p.session);
    expect(listOf(await post([{ ...comment, attachments: [ref] }]))[0].attachments).toEqual([ref]);
    expect((await post([{ ...comment, attachments: [{ ...ref, url: 'https://evil.example' }] }])).status).toBe(400);
  });
});
