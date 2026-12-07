import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';

const HOSTILE = '<p onclick="steal()">hi</p><script>alert(1)</script><img src="https://example.com/a.png" onerror="alert(1)"><a href="javascript:alert(1)">x</a>';
const ticket = {
  title: 'Hostile', type: 'task', status: 'todo', priority: 'medium', rank: 1, description: '', reporter: 'A', reporterInitials: 'A',
  labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [],
};
const LIVE = /<script|onerror|onclick|javascript:/i;

describe.skipIf(!ADMIN_URL)('rich text is cleaned when it is written', () => {
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb(); });
  afterAll(async () => { await db?.stop(); });

  const setup = async (email: string) => {
    const p = await db.signUp(email);
    const space = ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key: 'LIRA', name: 'L', icon: 'x', color: '#336699' }, p.session)).body as { id: number }).id;
    const create = (extra: object) => db.call('POST', `/api/orgs/${p.orgId}/spaces/${space}/tickets`, { ...ticket, ...extra }, p.session);
    return { p, create };
  };
  const stored = async (id: number) => (await db.rows<{ doc: string }>('SELECT doc::text AS doc FROM tickets WHERE id = $1', [id]))[0].doc;

  it('stores a hostile description cleaned, on create and on update, and leaves plain text as typed', async () => {
    const { p, create } = await setup('clean-desc@example.com');
    const made = (await create({ description: HOSTILE })).body as { id: number; description: string };
    expect(made.description).toContain('<p>hi</p>');
    expect(made.description).toContain('src="https://example.com/a.png"');
    expect(await stored(made.id)).not.toMatch(LIVE);
    const changed = await db.call('PATCH', `/api/orgs/${p.orgId}/tickets/${made.id}`, { version: 1, description: HOSTILE }, p.session);
    expect(changed.status).toBe(200);
    expect(await stored(made.id)).not.toMatch(LIVE);
    const plain = await db.call('PATCH', `/api/orgs/${p.orgId}/tickets/${made.id}`, { version: 2, description: 'a < b & c' }, p.session);
    expect(plain.body).toMatchObject({ description: 'a < b & c' });
  });

  it('stores a hostile comment cleaned, when added, when edited and when imported', async () => {
    const { p, create } = await setup('clean-comment@example.com');
    const t = (await create({})).body as { id: number };
    const path = `/api/orgs/${p.orgId}/tickets/${t.id}/comments`;
    const added = (await db.call('POST', path, { content: HOSTILE }, p.session)).body as { comments: { id: string; content: string }[] };
    expect(added.comments[0].content).toContain('<p>hi</p>');
    expect(await stored(t.id)).not.toMatch(LIVE);
    const edited = await db.call('PATCH', `${path}/${added.comments[0].id}`, { content: `<p>ok</p>${HOSTILE}` }, p.session);
    expect(edited.status).toBe(200);
    expect(await stored(t.id)).not.toMatch(LIVE);
    const imported = (await create({ importedKey: 'X-1', comments: [{ id: 'c1', author: 'AR', authorInitials: 'AR', content: HOSTILE, createdAt: '2020-01-01T00:00:00.000Z' }] })).body as { id: number };
    expect(await stored(imported.id)).not.toMatch(LIVE);
  });
});
