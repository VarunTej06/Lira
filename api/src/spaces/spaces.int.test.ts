import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';

const space = { key: 'LIRA', name: 'Lira', icon: 'rocket', color: '#336699' };

describe.skipIf(!ADMIN_URL)('spaces on a real database', () => {
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb(); });
  afterAll(async () => { await db?.stop(); });

  const spacesPath = (orgId: string, id?: number) => `/api/orgs/${orgId}/spaces${id === undefined ? '' : `/${id}`}`;
  const code = (r: { body: unknown }) => (r.body as { error: { code: string } }).error.code;

  it('lists who a ticket of a space may be given to: Owner, Admins and whoever was given the space, never people who may only look or have no access, to any member who can see it', async () => {
    const owner = await db.signUp('assign-owner@example.com');
    const id = ((await db.call('POST', spacesPath(owner.orgId), space, owner.session)).body as { id: number }).id;
    const other = ((await db.call('POST', spacesPath(owner.orgId), { ...space, key: 'OTHR' }, owner.session)).body as { id: number }).id;
    const asked = async (p: { session: Record<string, string> }, space: number) => db.call('GET', `${spacesPath(owner.orgId, space)}/assignable`, undefined, p.session);
    const [worker, watcher, stranger, admin] = await Promise.all([
      db.addMember(owner, 'assign-worker@example.com', 'member'),
      db.addMember(owner, 'assign-watcher@example.com', 'viewer'),
      db.addMember(owner, 'assign-stranger@example.com', 'member'),
      db.addMember(owner, 'assign-admin@example.com', 'admin'),
    ]);
    await Promise.all(([[worker, 'edit'], [watcher, 'view']] as const).map(([who, level]) =>
      db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(id), level }, owner.session)));
    const team = ((await db.call('POST', `/api/orgs/${owner.orgId}/teams`, { name: 'Builders' }, owner.session)).body as { id: string }).id;
    const viaTeam = await db.addMember(owner, 'assign-team@example.com', 'member');
    await db.call('PUT', `/api/orgs/${owner.orgId}/teams/${team}/members`, { userIds: [viaTeam.userId] }, owner.session);
    await db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'team', subjectId: team, kind: 'space', objectId: String(id), level: 'edit' }, owner.session);

    const people = (await asked(worker, id)).body as { userId: string; name: string }[]; // a member with access, not only an admin, may ask
    expect(people.map(p => p.userId).sort()).toEqual([owner.userId, admin.userId, worker.userId, viaTeam.userId].sort());
    expect(people.every(p => Object.keys(p).sort().join() === 'name,userId')).toBe(true); // no emails, no roles
    expect((await asked(stranger, id)).status).toBe(404); // no access to the space: it does not even exist for them
    expect((await asked(watcher, id)).status).toBe(200); // a viewer may look at the list but is not in it
    expect(((await asked(owner, other)).body as unknown[]).map(p => (p as { userId: string }).userId).sort()).toEqual([owner.userId, admin.userId].sort()); // another space: its own people
    expect((await db.call('GET', `${spacesPath(owner.orgId, id)}/assignable`)).status).toBe(401);
  });

  it('lets the owner create, list, change and delete a space, and writes an audit row for each change', async () => {
    const owner = await db.signUp('owner@example.com');
    const created = await db.call('POST', spacesPath(owner.orgId), { ...space, description: 'The product' }, owner.session);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ key: 'LIRA', name: 'Lira', version: 1, description: 'The product' });
    const id = (created.body as { id: number }).id;

    const listed = await db.call('GET', spacesPath(owner.orgId), undefined, owner.session);
    expect((listed.body as { id: number }[]).map(s => s.id)).toEqual([id]);

    const changed = await db.call('PATCH', spacesPath(owner.orgId, id), { version: 1, name: 'Lira Spaces' }, owner.session);
    expect(changed.body).toMatchObject({ name: 'Lira Spaces', version: 2, color: '#336699' });

    expect((await db.call('DELETE', spacesPath(owner.orgId, id), { version: 2 }, owner.session)).status).toBe(204);
    expect((await db.call('GET', spacesPath(owner.orgId), undefined, owner.session)).body).toEqual([]);

    const audit = await db.rows<{ action: string; actor: string }>("SELECT action, actor FROM audit_log WHERE action LIKE 'space.%' AND org_id = $1 ORDER BY id", [owner.orgId]);
    expect(audit.map(a => a.action)).toEqual(['space.create', 'space.update', 'space.delete']);
    expect(new Set(audit.map(a => a.actor))).toEqual(new Set([owner.userId]));
  });

  it('removes the sprint rows of a deleted space and leaves the other spaces, the all-spaces sprints and other organisations alone', async () => {
    const owner = await db.signUp('sprint-cleanup@example.com');
    const bystander = await db.signUp('sprint-cleanup-other@example.com');
    const make = async (key: string) => ((await db.call('POST', spacesPath(owner.orgId), { ...space, key }, owner.session)).body as { id: number }).id;
    const [gone, kept] = [await make('GONE'), await make('KEPT')];
    const seed = (org: string, scope: string) => db.admin.query("INSERT INTO work.sprints (org_id, scope, key, goal) VALUES ($1, $2, '2026-12', 'g')", [org, scope]);
    await Promise.all([seed(owner.orgId, String(gone)), seed(owner.orgId, String(kept)), seed(owner.orgId, 'all'), seed(bystander.orgId, String(gone))]);
    await db.admin.query("INSERT INTO work.sprints (org_id, scope, key, space_ids) VALUES ($1, 'all', '2027-01', $2), ($1, 'all', '2027-02', $3)", [owner.orgId, [gone, kept], [gone]]);
    const worker = await db.addMember(owner, 'sprint-cleanup-w@example.com', 'member');
    await db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: worker.userId, kind: 'space', objectId: String(gone), level: 'edit' }, owner.session);
    await db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: worker.userId, kind: 'space', objectId: String(kept), level: 'edit' }, owner.session);

    expect((await db.call('DELETE', spacesPath(owner.orgId, gone), { version: 1 }, owner.session)).status).toBe(204);

    const left = await db.rows<{ org_id: string; scope: string }>('SELECT org_id, scope FROM work.sprints WHERE org_id = ANY($1) ORDER BY scope', [[owner.orgId, bystander.orgId]]);
    expect(left.map(r => `${r.org_id === owner.orgId ? 'mine' : 'other'}:${r.scope}`).sort()).toEqual([`mine:${kept}`, 'mine:all', 'mine:all', `other:${gone}`].sort());
    // The sprint that named both spaces now names the kept one; the one that named only the deleted space is gone, not widened to every space.
    expect((await db.rows<{ key: string; space_ids: number[] | null }>("SELECT key, space_ids FROM work.sprints WHERE org_id = $1 AND key >= '2027' ORDER BY key", [owner.orgId])).map(r => `${r.key}:${r.space_ids}`)).toEqual([`2027-01:${kept}`]);
    expect((await db.rows<{ object_id: string }>("SELECT object_id FROM grants WHERE org_id = $1 AND object_kind = 'space' AND subject_id = $2", [owner.orgId, worker.userId])).map(r => r.object_id)).toEqual([String(kept)]);
  });

  it('removes the stand-up calls and notes of a deleted space, and the space from the saved lists of each person, and nothing of another space or organisation', async () => {
    const owner = await db.signUp('forget-space@example.com');
    const other = await db.signUp('forget-space-other@example.com');
    const make = async (key: string) => ((await db.call('POST', spacesPath(owner.orgId), { ...space, key }, owner.session)).body as { id: number }).id;
    const [gone, kept] = [await make('FGONE'), await make('FKEPT')];
    const call = (org: string, type: string, scope: string) => db.admin.query("INSERT INTO calls.standup_calls (org_id, title, starts_at, duration_minutes, link, scope_type, scope_id) VALUES ($1, 'Daily', now(), 15, 'https://meet.example.com/x', $2, $3)", [org, type, scope]);
    const note = (org: string, user: string, type: string, scope: string) => db.admin.query("INSERT INTO standup_entries (org_id, user_id, day, scope_type, scope_id, done) VALUES ($1, $2, '2026-12-10', $3, $4, 'x')", [org, user, type, scope]);
    await Promise.all([call(owner.orgId, 'space', String(gone)), call(owner.orgId, 'sprint', `sprint:2026-12:${gone}`), call(owner.orgId, 'space', String(kept)), call(owner.orgId, 'sprint', 'sprint:2026-12:all'), call(other.orgId, 'space', String(gone)),
      note(owner.orgId, owner.userId, 'space', String(gone)), note(owner.orgId, owner.userId, 'sprint', `sprint:2026-12:${gone}`), note(owner.orgId, owner.userId, 'space', String(kept)), note(other.orgId, other.userId, 'space', String(gone))]);
    const setting = (org: string, key: string, value: string) => db.admin.query('INSERT INTO work.kv_entries (org_id, owner_id, key, value) VALUES ($1, $2, $3, $4)', [org, owner.userId, key, value]);
    await Promise.all([setting(owner.orgId, 'lira_hidden_spaces', `[${gone},${kept},99]`), setting(owner.orgId, 'lira_archived_spaces', `[${gone}]`), setting(owner.orgId, 'lira_active_space_id', String(gone)), setting(owner.orgId, 'lira_theme', 'not a list')]);

    expect((await db.call('DELETE', spacesPath(owner.orgId, gone), { version: 1 }, owner.session)).status).toBe(204);

    const scopes = async (table: string, org: string) => (await db.rows<{ s: string }>(`SELECT scope_type || ':' || scope_id AS s FROM ${table} WHERE org_id = $1 ORDER BY 1`, [org])).map(r => r.s);
    expect(await scopes('calls.standup_calls', owner.orgId)).toEqual([`space:${kept}`, 'sprint:sprint:2026-12:all'].sort());
    expect(await scopes('standup_entries', owner.orgId)).toEqual([`space:${kept}`]);
    expect(await scopes('calls.standup_calls', other.orgId)).toEqual([`space:${gone}`]);
    expect(await scopes('standup_entries', other.orgId)).toEqual([`space:${gone}`]);
    const kv = Object.fromEntries((await db.rows<{ key: string; value: string }>('SELECT key, value FROM work.kv_entries WHERE org_id = $1', [owner.orgId])).map(r => [r.key, r.value.startsWith('[') ? r.value.replace(/\s/g, '') : r.value]));
    expect(kv).toEqual({ lira_hidden_spaces: `[${kept},99]`, lira_archived_spaces: '[]', lira_theme: 'not a list' });
  });

  it('keeps the sprint rows when deleting the space is refused (stale version, edge case: nothing is half removed)', async () => {
    const owner = await db.signUp('sprint-cleanup-stale@example.com');
    const id = ((await db.call('POST', spacesPath(owner.orgId), space, owner.session)).body as { id: number }).id;
    await db.admin.query("INSERT INTO work.sprints (org_id, scope, key, goal) VALUES ($1, $2, '2026-12', 'g')", [owner.orgId, String(id)]);
    expect((await db.call('DELETE', spacesPath(owner.orgId, id), { version: 9 }, owner.session)).status).toBe(409);
    expect(await db.rows('SELECT 1 FROM work.sprints WHERE org_id = $1 AND scope = $2', [owner.orgId, String(id)])).toHaveLength(1);
  });

  it('refuses a request without a session', async () => {
    const owner = await db.signUp('nosession@example.com');
    expect((await db.call('GET', spacesPath(owner.orgId))).status).toBe(401);
    expect((await db.call('POST', spacesPath(owner.orgId), space)).status).toBe(401);
  });

  it('keeps organisations apart: a person of organisation A cannot read, change or delete a space of organisation B', async () => {
    const a = await db.signUp('a@example.com');
    const b = await db.signUp('b@example.com');
    const made = await db.call('POST', spacesPath(b.orgId), { ...space, key: 'SECRET' }, b.session);
    const id = (made.body as { id: number }).id;

    const crossed = [['GET', undefined], ['POST', space]] as const;
    const answers = await Promise.all(crossed.map(([method, body]) => db.call(method, spacesPath(b.orgId), body, a.session)));
    for (const [i, answer] of answers.entries()) expect(answer.status, `${crossed[i][0]} B's list as A`).toBe(404);
    // A addresses its own organisation but names B's space number: it is just not there for A.
    expect((await db.call('PATCH', spacesPath(a.orgId, id), { version: 1, name: 'Mine now' }, a.session)).status).toBe(404);
    expect((await db.call('DELETE', spacesPath(a.orgId, id), { version: 1 }, a.session)).status).toBe(404);
    expect((await db.call('GET', spacesPath(a.orgId), undefined, a.session)).body).toEqual([]);
    expect((await db.rows<{ name: string }>('SELECT name FROM spaces WHERE id = $1', [id]))[0].name).toBe('Lira');
  });

  it('answers a made-up organisation and a real stranger organisation the same way', async () => {
    const a = await db.signUp('same@example.com');
    const other = await db.signUp('other@example.com');
    const [real, fake, junk] = await Promise.all([spacesPath(other.orgId), spacesPath('00000000-0000-4000-8000-000000000000'), spacesPath('not-a-uuid')]
      .map(path => db.call('GET', path, undefined, a.session)));
    expect([real.status, fake.status, junk.status]).toEqual([404, 404, 404]);
    expect(real.body).toEqual(fake.body);
  });

  it('gives no access to a member who has not been given any, even though they belong to the organisation', async () => {
    const owner = await db.signUp('boss@example.com');
    const member = await db.signUp('member@example.com');
    await db.admin.query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'member')", [owner.orgId, member.userId]);
    const listed = await db.call('GET', spacesPath(owner.orgId), undefined, member.session);
    expect([listed.status, listed.body]).toEqual([200, []]); // nothing granted, so nothing is listed
    expect((await db.call('POST', spacesPath(owner.orgId), space, member.session)).status).toBe(403);
  });

  it('refuses a stale version with 409, and a repeated key with 409', async () => {
    const owner = await db.signUp('versions@example.com');
    const made = await db.call('POST', spacesPath(owner.orgId), space, owner.session);
    const id = (made.body as { id: number }).id;
    await db.call('PATCH', spacesPath(owner.orgId, id), { version: 1, name: 'First' }, owner.session);
    const stale = await db.call('PATCH', spacesPath(owner.orgId, id), { version: 1, name: 'Second' }, owner.session);
    expect(stale.status).toBe(409);
    expect(code(stale)).toBe('conflict');
    expect((await db.call('DELETE', spacesPath(owner.orgId, id), { version: 1 }, owner.session)).status).toBe(409);
    const again = await db.call('POST', spacesPath(owner.orgId), space, owner.session);
    expect(again.status).toBe(409);
    expect(code(again)).toBe('key_taken');
  });

  it('allows the same key in two organisations', async () => {
    const a = await db.signUp('k1@example.com');
    const b = await db.signUp('k2@example.com');
    expect((await db.call('POST', spacesPath(a.orgId), space, a.session)).status).toBe(201);
    expect((await db.call('POST', spacesPath(b.orgId), space, b.session)).status).toBe(201);
  });

  it('refuses unknown fields, an organisation or version smuggled into a create, bad shapes and an empty update', async () => {
    const owner = await db.signUp('input@example.com');
    const bad = async (body: unknown) => (await db.call('POST', spacesPath(owner.orgId), body, owner.session)).status;
    expect(await bad({ ...space, org_id: owner.orgId })).toBe(400);
    expect(await bad({ ...space, version: 9 })).toBe(400);
    expect(await bad({ ...space, id: 1 })).toBe(400);
    expect(await bad({ ...space, key: 'a b' })).toBe(400);
    expect(await bad({ ...space, color: 'red' })).toBe(400);
    expect(await bad({ ...space, name: 'x'.repeat(101) })).toBe(400);
    expect(await bad({ ...space, description: 'x'.repeat(2001) })).toBe(400);
    const made = await db.call('POST', spacesPath(owner.orgId), space, owner.session);
    const id = (made.body as { id: number }).id;
    expect((await db.call('PATCH', spacesPath(owner.orgId, id), { version: 1 }, owner.session)).status).toBe(400);
    expect((await db.call('PATCH', spacesPath(owner.orgId, id), { version: 1, key: 'NEW' }, owner.session)).status).toBe(400);
    expect((await db.call('PATCH', spacesPath(owner.orgId, 'abc' as never), { version: 1, name: 'x' }, owner.session)).status).toBe(400);
  });

  it('refuses a change that does not come from one of our own pages', async () => {
    const owner = await db.signUp('csrf@example.com');
    const forged = await db.call('POST', spacesPath(owner.orgId), space, { ...owner.session, Origin: 'https://evil.example' });
    expect(forged.status).toBe(403);
    expect((await db.rows('SELECT 1 FROM spaces WHERE org_id = $1', [owner.orgId])).length).toBe(0);
  });

  it('keeps a space number as a plain number, so existing ticket references keep their type', async () => {
    const owner = await db.signUp('number@example.com');
    const made = await db.call('POST', spacesPath(owner.orgId), space, owner.session);
    expect(typeof (made.body as { id: unknown }).id).toBe('number');
  });
});
