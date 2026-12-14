import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';
import { MaintenanceService } from './maintenance.service';

describe.skipIf(!ADMIN_URL)('clearing out what has expired, on a real database', () => {
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb(); });
  afterAll(async () => { await db?.stop(); });

  const count = async (table: string) => Number((await db.rows<{ n: string }>(`SELECT count(*) AS n FROM ${table}`))[0].n);

  it('removes sessions that ended more than a day ago and keeps live and just-ended ones, so a signed-in person is never logged out', async () => {
    const p = await db.signUp('keep@example.com');
    await db.admin.query("INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, 'old1', now() - interval '3 days'), ($1, 'old2', now() - interval '2 days'), ($1, 'recent', now() - interval '1 hour')", [p.userId]);
    const before = await count('sessions');
    const done = await db.app.get(MaintenanceService).runOnce();
    expect(done.sessions).toBe(2);
    expect(await count('sessions')).toBe(before - 2);
    expect((await db.call('GET', '/api/me', undefined, p.session)).status).toBe(200);
    expect((await db.rows("SELECT 1 FROM sessions WHERE token_hash = 'recent'")).length).toBe(1);
  });

  it('removes old attempts, expired email links, old reminder records and long-expired invitations, and nothing that is still in force', async () => {
    const owner = await db.signUp('owner-m@example.com');
    await db.admin.query("INSERT INTO login_attempts (key_hash, ok, at) VALUES ('a', false, now() - interval '2 days'), ('b', false, now())");
    await db.admin.query("INSERT INTO email_tokens (user_id, kind, token_hash, expires_at) VALUES ($1, 'verify', 'h1', now() - interval '3 days'), ($1, 'verify', 'h2', now() + interval '1 day')", [owner.userId]);
    await db.admin.query("INSERT INTO reminders_sent (kind, key, user_id, sent_at) VALUES ('call', 'k1', $1, now() - interval '4 days'), ('call', 'k2', $1, now())", [owner.userId]);
    await db.admin.query("INSERT INTO invitations (org_id, email, role, token_hash, expires_at) VALUES ($1, 'old@x.co', 'member', 'i1', now() - interval '40 days'), ($1, 'new@x.co', 'member', 'i2', now() + interval '1 day')", [owner.orgId]);
    const done = await db.app.get(MaintenanceService).runOnce();
    expect([done.login_attempts, done.email_tokens, done.reminders_sent, done.invitations].every(n => n >= 1)).toBe(true);
    expect((await db.rows<{ key: string }>('SELECT key FROM reminders_sent WHERE user_id = $1', [owner.userId])).map(r => r.key)).toEqual(['k2']);
    expect((await db.rows<{ email: string }>('SELECT email FROM invitations WHERE org_id = $1', [owner.orgId])).map(r => r.email)).toEqual(['new@x.co']);
    expect((await db.rows("SELECT token_hash FROM email_tokens WHERE token_hash = 'h2'")).length).toBe(1);
  });
  it('removes stand-up notes older than 180 days and keeps newer ones, of every organisation', async () => {
    const a = await db.signUp('notes-a-m@example.com');
    const b = await db.signUp('notes-b-m@example.com');
    for (const p of [a, b]) {
      await db.admin.query("INSERT INTO standup_entries (org_id, user_id, day, scope_type, done) VALUES ($1, $2, (now() AT TIME ZONE 'UTC')::date - 181, 'org', 'old'), ($1, $2, (now() AT TIME ZONE 'UTC')::date - 100, 'org', 'recent'), ($1, $2, (now() AT TIME ZONE 'UTC')::date, 'org', 'today')", [p.orgId, p.userId]);
    }
    const done = await db.app.get(MaintenanceService).runOnce();
    expect(done.standup_entries).toBeGreaterThanOrEqual(2);
    for (const p of [a, b]) expect((await db.rows<{ done: string }>('SELECT done FROM standup_entries WHERE org_id = $1 ORDER BY done', [p.orgId])).map(r => r.done)).toEqual(['recent', 'today']);
  });

  it('removes Viva previews an hour after they expired, whatever their status, and keeps the ones still open or just expired', async () => {
    const p = await db.signUp('previews-m@example.com');
    const insert = (status: string, expires: string) => db.admin.query(`INSERT INTO ai_previews (org_id, user_id, changes, base_versions, status, expires_at) VALUES ($1, $2, '[]', '{}', $3, now() + interval '${expires}') RETURNING id`, [p.orgId, p.userId, status]);
    const [old, oldApplied, justExpired, open] = await Promise.all([insert('pending', '-2 hours'), insert('applied', '-90 minutes'), insert('expired', '-5 minutes'), insert('pending', '5 minutes')]);
    const done = await db.app.get(MaintenanceService).runOnce();
    expect(done.ai_previews).toBeGreaterThanOrEqual(2);
    const left = (await db.rows<{ id: string }>('SELECT id FROM ai_previews WHERE org_id = $1', [p.orgId])).map(r => r.id).sort();
    expect(left).toEqual([justExpired.rows[0].id, open.rows[0].id].sort());
    expect(left).not.toContain(old.rows[0].id);
    expect(left).not.toContain(oldApplied.rows[0].id);
  });

  it('removes Viva undo snapshots an hour after they expired, and keeps the ones still open or just expired', async () => {
    const p = await db.signUp('undo-m@example.com');
    const insert = (expires: string) => db.admin.query(`INSERT INTO ai_undo (org_id, user_id, preview_id, before, created, after_versions, expires_at) VALUES ($1, $2, gen_random_uuid(), '[]', '[]', '{}', now() + interval '${expires}') RETURNING id`, [p.orgId, p.userId]);
    const [old, justExpired, open] = await Promise.all([insert('-2 hours'), insert('-5 minutes'), insert('3 hours')]);
    const done = await db.app.get(MaintenanceService).runOnce();
    expect(done.ai_undo).toBeGreaterThanOrEqual(1);
    const left = (await db.rows<{ id: string }>('SELECT id FROM ai_undo WHERE org_id = $1', [p.orgId])).map(r => r.id).sort();
    expect(left).toEqual([justExpired.rows[0].id, open.rows[0].id].sort());
    expect(left).not.toContain(old.rows[0].id);
  });

  it('removes an upload nobody confirmed for a day, and its file, but not a fresh pending one or a ready one', async () => {
    const p = await db.signUp('abandoned@example.com');
    const space = ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key: 'ABN', name: 'A', icon: 'x', color: '#336699' }, p.session)).body as { id: number }).id;
    const ticket = { title: 'Files', type: 'task', status: 'todo', priority: 'medium', rank: 1, description: '', reporter: 'T', reporterInitials: 'T', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [] };
    const t = ((await db.call('POST', `/api/orgs/${p.orgId}/spaces/${space}/tickets`, ticket, p.session)).body as { id: number }).id;
    await db.admin.query("INSERT INTO attachments (org_id, ticket_id, name, size, content_type, blob_path, status, created_at) VALUES ($1, $2, 'old.png', 5, 'image/png', 'p/old', 'pending', now() - interval '2 days'), ($1, $2, 'new.png', 5, 'image/png', 'p/new', 'pending', now()), ($1, $2, 'done.png', 5, 'image/png', 'p/done', 'clean', now() - interval '2 days')", [p.orgId, t]);
    for (const path of ['p/old', 'p/new', 'p/done']) db.blobs.put(path, 5);
    const done = await db.app.get(MaintenanceService).runOnce();
    expect(done.attachments).toBe(1);
    expect((await db.rows<{ name: string }>('SELECT name FROM attachments WHERE org_id = $1 ORDER BY name', [p.orgId])).map(r => r.name)).toEqual(['done.png', 'new.png']);
    expect([...db.blobs.files.keys()].filter(k => k.startsWith('p/')).sort()).toEqual(['p/done', 'p/new']);
  });

  it('never touches what people made: tickets, spaces and objects stay when the sessions they were made in are long gone', async () => {
    const p = await db.signUp('made@example.com');
    const space = ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key: 'KEEP', name: 'Keep', icon: 'x', color: '#336699' }, p.session)).body as { id: number }).id;
    const ticket = { title: 'Made during a session', type: 'task', status: 'todo', priority: 'medium', rank: 1000, description: '', reporter: 'T', reporterInitials: 'T', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [] };
    await db.call('POST', `/api/orgs/${p.orgId}/spaces/${space}/tickets`, ticket, p.session);
    await db.call('PUT', `/api/orgs/${p.orgId}/objects/roadmap/rm1`, { doc: { id: 'rm1', name: 'Plan' } }, p.session);
    await db.admin.query("UPDATE sessions SET expires_at = now() - interval '30 days' WHERE user_id = $1", [p.userId]); // every session of theirs ended long ago
    const done = await db.app.get(MaintenanceService).runOnce();
    expect(done.sessions).toBeGreaterThanOrEqual(1);
    expect(await count('sessions')).toBeGreaterThanOrEqual(0);
    expect((await db.rows<{ title: string }>('SELECT title FROM tickets WHERE org_id = $1', [p.orgId])).map(t => t.title)).toEqual(['Made during a session']);
    expect((await db.rows('SELECT 1 FROM spaces WHERE org_id = $1', [p.orgId])).length).toBe(1);
    expect((await db.rows("SELECT 1 FROM objects WHERE org_id = $1 AND id = 'rm1'", [p.orgId])).length).toBe(1);
    expect((await db.rows('SELECT 1 FROM users WHERE id = $1', [p.userId])).length).toBe(1);
    expect((await db.rows('SELECT 1 FROM audit_log WHERE actor = $1', [p.userId])).length).toBeGreaterThan(0); // and so does the record of who did it
  });

  it('refuses a table it does not clear, so the procedure cannot be used to empty users or tickets', async () => {
    const people = await count('users');
    await expect(db.admin.query("CALL purge_expired('users', NULL)")).rejects.toThrow(/not a table it clears/);
    await expect(db.admin.query("CALL purge_expired('', NULL)")).rejects.toThrow(/not a table it clears/);
    expect(await count('users')).toBe(people);
  });

  it('removes nothing the second time it runs, and keeps an accepted invitation however old it is', async () => {
    const owner = await db.signUp('edge-m@example.com');
    await db.admin.query("INSERT INTO invitations (org_id, email, role, token_hash, expires_at, accepted_at) VALUES ($1, 'joined@x.co', 'member', 'i-acc', now() - interval '90 days', now() - interval '91 days')", [owner.orgId]);
    const service = db.app.get(MaintenanceService);
    await service.runOnce();
    const again = await service.runOnce();
    expect(Object.values(again).every(n => n === 0)).toBe(true);
    expect((await db.rows('SELECT email FROM invitations WHERE org_id = $1', [owner.orgId])).map(r => (r as { email: string }).email)).toEqual(['joined@x.co']);
  });

  it('removes sessions left idle past their limit (30 minutes, or 3 days for remember-me) and keeps the ones in use', async () => {
    const p = await db.signUp('idle-m@example.com');
    await db.admin.query("INSERT INTO sessions (user_id, token_hash, remember, expires_at, last_seen_at) VALUES ($1, 'idle-short', false, now() + interval '5 hours', now() - interval '31 minutes'), ($1, 'idle-remember', true, now() + interval '5 days', now() - interval '4 days'), ($1, 'busy-short', false, now() + interval '5 hours', now() - interval '29 minutes'), ($1, 'busy-remember', true, now() + interval '5 days', now() - interval '2 days')", [p.userId]);
    const done = await db.app.get(MaintenanceService).runOnce();
    expect(done.idle_sessions).toBeGreaterThanOrEqual(2);
    expect((await db.rows<{ token_hash: string }>("SELECT token_hash FROM sessions WHERE token_hash LIKE 'idle-%' OR token_hash LIKE 'busy-%' ORDER BY token_hash")).map(r => r.token_hash)).toEqual(['busy-remember', 'busy-short']);
    expect((await db.call('GET', '/api/me', undefined, p.session)).status).toBe(200);
  });
});