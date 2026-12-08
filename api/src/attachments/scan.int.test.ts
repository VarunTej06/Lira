import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';
import { SCAN_ENV, keysResponse, other, signToken } from '../testing/entra';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { MetricsService } from '../observability/metrics.service';
import { ChangesService, type Change } from '../realtime/changes.service';
import { must } from '../common/must';

const ticket = {
  title: 'With files', type: 'task', status: 'todo', priority: 'medium', rank: 1, description: '', reporter: 'A', reporterInitials: 'A',
  labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [],
};
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const ROUTE = '/internal/attachments/scan-result';

describe.skipIf(!ADMIN_URL)('the malware scan result, on a real database', () => {
  let db: RealDb;
  let off: RealDb;
  beforeAll(async () => {
    db = await startRealDb({ env: SCAN_ENV, scanHttp: async () => keysResponse });
    off = await startRealDb();
  });
  afterAll(async () => { await db?.stop(); await off?.stop(); });

  type Person = Awaited<ReturnType<RealDb['signUp']>>;
  const setup = async (email: string) => {
    const p = await db.signUp(email);
    const space = ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key: 'LIRA', name: 'L', icon: 'x', color: '#336699' }, p.session)).body as { id: number }).id;
    const t = ((await db.call('POST', `/api/orgs/${p.orgId}/spaces/${space}/tickets`, ticket, p.session)).body as { id: number }).id;
    return { p, space, t };
  };
  /** A file uploaded and confirmed: the row is "scanning". */
  const scanning = async (p: Person, t: number, name = 'plan.png') => {
    const asked = (await db.call('POST', `/api/orgs/${p.orgId}/tickets/${t}/attachments`, { name, size: 2048, type: 'image/png' }, p.session)).body as { attachment: { id: string } };
    const path = must(db.blobs.issued.at(-1)).path;
    db.blobs.put(path, 2048, PNG);
    const confirmed = await db.call('POST', `/api/orgs/${p.orgId}/attachments/${asked.attachment.id}/confirm`, undefined, p.session);
    return { id: asked.attachment.id, path, confirmed };
  };
  const report = (body: unknown, token: string | null = signToken()) => db.call('POST', ROUTE, body, token === null ? {} : { Authorization: `Bearer ${token}` });
  const verdict = (path: string, v: string, eventId = 'event-1') => report({ blobPath: path, verdict: v, eventId });
  const statusOf = async (id: string) => (await db.rows<{ status: string; scanned_at: Date | null }>('SELECT status, scanned_at FROM attachments WHERE id = $1', [id]))[0];
  const download = (p: Person, id: string) => db.call('GET', `/api/orgs/${p.orgId}/attachments/${id}/download`, undefined, p.session);

  it('puts a confirmed file in "scanning", lists it with that status and refuses its download', async () => {
    const { p, t } = await setup('scan-flow@example.com');
    const f = await scanning(p, t);
    expect(f.confirmed.body).toMatchObject({ status: 'scanning' });
    expect((await statusOf(f.id)).scanned_at).toBeNull();
    expect((await db.call('GET', `/api/orgs/${p.orgId}/tickets/${t}/attachments`, undefined, p.session)).body).toMatchObject([{ id: f.id, status: 'scanning' }]);
    const r = await download(p, f.id);
    expect([r.status, JSON.stringify(r.body)]).toEqual([409, expect.stringContaining('This file is still being checked.')]);
    expect((await db.call('POST', `/api/orgs/${p.orgId}/attachments/${f.id}/confirm`, undefined, p.session)).body).toMatchObject({ status: 'scanning' }); // a repeated confirm changes nothing
  });

  it('turns each verdict into its status, sets the time, and allows a download only for a clean file', async () => {
    const { p, t } = await setup('scan-verdicts@example.com');
    const answers: [string, string, number, string][] = [['clean', 'clean', 200, ''], ['malicious', 'blocked', 409, 'This file was blocked: malware was found.'], ['failed', 'scan_failed', 409, 'This file could not be checked.']];
    for (const [v, status, code, message] of answers) {
      const f = await scanning(p, t, `${v}.png`);
      expect((await verdict(f.path, v)).status).toBe(204);
      const row = await statusOf(f.id);
      expect([row.status, row.scanned_at instanceof Date]).toEqual([status, true]);
      const d = await download(p, f.id);
      expect(d.status).toBe(code);
      if (message) expect(JSON.stringify(d.body)).toContain(message);
    }
    const listed = (await db.call('GET', `/api/orgs/${p.orgId}/tickets/${t}/attachments`, undefined, p.session)).body as { status: string }[];
    expect(listed.map(f => f.status)).toEqual(['clean', 'blocked', 'scan_failed']);
  });

  it('audits by ids and verdict only, counts the verdict and tells the pages of the space', async () => {
    const { p, space, t } = await setup('scan-audit@example.com');
    const heard: Change[] = [];
    db.app.get(ChangesService).subscribe(p.orgId, p.userId, c => heard.push(c));
    await new Promise(r => setTimeout(r, 100)); // the listener of the API is connected from start-up; this only lets it settle
    const f = await scanning(p, t, 'secret-merger.png');
    expect((await verdict(f.path, 'malicious', 'ev-42')).status).toBe(204);
    const audit = await db.rows<{ actor: string | null; detail: Record<string, unknown> }>("SELECT actor, detail FROM audit_log WHERE action = 'attachment.scan' AND org_id = $1", [p.orgId]);
    expect(audit).toEqual([{ actor: null, detail: { attachmentId: f.id, ticketId: t, verdict: 'malicious', eventId: 'ev-42' } }]);
    expect(JSON.stringify(audit)).not.toMatch(/secret|merger/);
    expect(db.app.get(MetricsService).render()).toContain('attachment_scans_total{verdict="malicious"}');
    await vi.waitFor(() => expect(heard).toContainEqual({ kind: 'attachment', spaceId: space }), { timeout: 3000 });
  });

  it('error: answers 404 for a path no file has', async () => {
    expect((await verdict('nobody/1/none', 'clean')).status).toBe(404);
  });

  it('is repeatable: a second delivery of the same event, or a different verdict after the first, changes nothing and audits nothing more', async () => {
    const { p, t } = await setup('scan-repeat@example.com');
    const f = await scanning(p, t);
    expect((await verdict(f.path, 'clean')).status).toBe(204);
    const first = await statusOf(f.id);
    expect((await verdict(f.path, 'clean')).status).toBe(204);
    expect((await verdict(f.path, 'malicious', 'event-2')).status).toBe(204);
    const again = await statusOf(f.id);
    expect([again.status, again.scanned_at]).toEqual(['clean', first.scanned_at]);
    expect((await db.rows("SELECT 1 FROM audit_log WHERE action = 'attachment.scan' AND org_id = $1", [p.orgId])).length).toBe(1);
  });

  it('keeps the result when it arrives before the confirm, and the confirm does not move it back', async () => {
    const { p, t } = await setup('scan-early@example.com');
    const asked = (await db.call('POST', `/api/orgs/${p.orgId}/tickets/${t}/attachments`, { name: 'early.png', size: 2048, type: 'image/png' }, p.session)).body as { attachment: { id: string } };
    const path = must(db.blobs.issued.at(-1)).path;
    db.blobs.put(path, 2048, PNG);
    expect((await verdict(path, 'clean')).status).toBe(204);
    const confirmed = await db.call('POST', `/api/orgs/${p.orgId}/attachments/${asked.attachment.id}/confirm`, undefined, p.session);
    expect([confirmed.status, confirmed.body]).toEqual([200, expect.objectContaining({ status: 'clean' })]);
    expect((await download(p, asked.attachment.id)).status).toBe(200);
  });

  it('error: refuses a call with no token, a garbled one, one signed with another key, and one from another identity, with a bare 401 and no change', async () => {
    const { p, t } = await setup('scan-forged@example.com');
    const f = await scanning(p, t);
    const body = { blobPath: f.path, verdict: 'clean', eventId: 'e' };
    const bad = [null, 'garbage', signToken({}, {}, other.privateKey), signToken({ oid: 'ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee' }), signToken({ aud: 'api://elsewhere' }), signToken({ exp: 1 })];
    for (const token of bad) {
      const r = await report(body, token);
      expect(r.status, String(token).slice(0, 20)).toBe(401);
      expect(JSON.stringify(r.body)).not.toMatch(/signature|audience|issuer|expired|oid/i);
    }
    expect((await statusOf(f.id)).status).toBe('scanning');
  });

  it('error: refuses a body with an unknown field, a wrong verdict, or no event id, once the caller is proven', async () => {
    const { p, t } = await setup('scan-shape@example.com');
    const f = await scanning(p, t);
    for (const bad of [{ blobPath: f.path, verdict: 'clean', eventId: 'e', status: 'clean' }, { blobPath: f.path, verdict: 'ready', eventId: 'e' }, { blobPath: f.path, verdict: 'clean' }, 'text']) {
      expect((await report(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await statusOf(f.id)).status).toBe('scanning');
  });

  it('error: the route does not exist when the scan settings are missing, even for a good token', async () => {
    const r = await off.call('POST', ROUTE, { blobPath: 'a', verdict: 'clean', eventId: 'e' }, { Authorization: `Bearer ${signToken()}` });
    expect(r.status).toBe(404);
  });

  it('accepts a file in a comment while it is checked, and refuses one that was blocked or could not be checked', async () => {
    const { p, t } = await setup('scan-comment@example.com');
    const comment = (id: string) => db.call('POST', `/api/orgs/${p.orgId}/tickets/${t}/comments`, { content: 'see', attachmentIds: [id] }, p.session);
    const checking = await scanning(p, t, 'a.png');
    expect((await comment(checking.id)).status).toBe(201);
    const clean = await scanning(p, t, 'b.png');
    await verdict(clean.path, 'clean');
    expect((await comment(clean.id)).status).toBe(201);
    for (const v of ['malicious', 'failed']) {
      const f = await scanning(p, t, `${v}.png`);
      await verdict(f.path, v);
      expect((await comment(f.id)).status, v).toBe(400);
    }
  });

  it('lists blocked files for the Owner and an Admin only, newest first, within that organisation', async () => {
    const a = await setup('blocked-a@example.com');
    const b = await setup('blocked-b@example.com');
    const [one, two] = [await scanning(a.p, a.t, 'one.png'), await scanning(a.p, a.t, 'two.png')];
    const theirs = await scanning(b.p, b.t, 'theirs.png');
    await scanning(a.p, a.t, 'fine.png');
    for (const f of [one, two, theirs]) await verdict(f.path, 'malicious');
    const list = (p: Person) => db.call('GET', `/api/orgs/${p.orgId}/attachments/blocked`, undefined, p.session);
    const mine = await list(a.p);
    expect(mine.status).toBe(200);
    expect((mine.body as { name: string }[]).map(f => f.name).sort()).toEqual(['one.png', 'two.png']);
    expect((mine.body as object[])[0]).toEqual({ id: expect.any(String), ticketId: a.t, name: expect.any(String), scannedAt: expect.any(String), createdBy: 'Test Person' });
    expect(JSON.stringify((await list(b.p)).body)).not.toContain('one.png');
    const admin = await db.addMember(a.p, 'blocked-admin@example.com', 'admin');
    expect((await list(admin)).status).toBe(200);
    for (const role of ['member', 'viewer', 'guest', 'space_admin']) {
      const person = await db.addMember(a.p, `blocked-${role}@example.com`, role);
      expect((await list(person)).status, role).toBe(403);
    }
    expect((await db.call('GET', `/api/orgs/${a.p.orgId}/attachments/blocked`)).status).toBe(401);
    expect((await db.call('GET', `/api/orgs/${b.p.orgId}/attachments/blocked`, undefined, a.p.session)).status).toBe(404);
  });

  it('stores the time of the confirm, and a repeated confirm does not move it', async () => {
    const { p, t } = await setup('scan-confirmed-at@example.com');
    const f = await scanning(p, t);
    const at = async () => (await db.rows<{ confirmed_at: Date | null }>('SELECT confirmed_at FROM attachments WHERE id = $1', [f.id]))[0].confirmed_at;
    const first = await at();
    expect(first).toBeInstanceOf(Date);
    await db.call('POST', `/api/orgs/${p.orgId}/attachments/${f.id}/confirm`, undefined, p.session);
    expect(await at()).toEqual(first);
  });

  it('gives up on a file nobody answered for 60 seconds after its confirm, and audits and counts each', async () => {
    const { p, space, t } = await setup('scan-timeout@example.com');
    const [old, fresh, edge] = [await scanning(p, t, 'old.png'), await scanning(p, t, 'fresh.png'), await scanning(p, t, 'edge.png')];
    await db.admin.query("UPDATE attachments SET confirmed_at = now() - interval '61 seconds' WHERE id = $1", [old.id]);
    await db.admin.query("UPDATE attachments SET confirmed_at = now() - interval '50 seconds' WHERE id = $1", [edge.id]);
    await db.admin.query("UPDATE attachments SET created_at = now() - interval '30 minutes' WHERE id = $1", [fresh.id]); // the age of the upload address does not count
    const heard: Change[] = [];
    db.app.get(ChangesService).subscribe(p.orgId, p.userId, c => heard.push(c));
    await new Promise(r => setTimeout(r, 200));
    expect(await db.app.get(MaintenanceService).expireScans()).toBeGreaterThanOrEqual(1);
    expect([(await statusOf(old.id)).status, (await statusOf(edge.id)).status, (await statusOf(fresh.id)).status]).toEqual(['scan_failed', 'scanning', 'scanning']);
    const audit = await db.rows<{ detail: { verdict: string; attachmentId: string } }>("SELECT detail FROM audit_log WHERE action = 'attachment.scan' AND org_id = $1", [p.orgId]);
    expect(audit.map(a => [a.detail.verdict, a.detail.attachmentId])).toEqual([['timeout', old.id]]);
    expect(db.app.get(MetricsService).render()).toContain('attachment_scans_total{verdict="timeout"}');
    await vi.waitFor(() => expect(heard).toContainEqual({ kind: 'attachment', spaceId: space }), { timeout: 3000 });
    expect((await download(p, old.id)).status).toBe(409);
  });

  /** A file whose scan timed out. */
  const timedOut = async (p: Person, t: number, name: string) => {
    const f = await scanning(p, t, name);
    await db.admin.query("UPDATE attachments SET confirmed_at = now() - interval '2 minutes' WHERE id = $1", [f.id]);
    await db.app.get(MaintenanceService).expireScans();
    expect((await statusOf(f.id)).status).toBe('scan_failed');
    return f;
  };

  it('a late clean or malicious result replaces "scan_failed", with audit, metric and a note to the space', async () => {
    const { p, space, t } = await setup('scan-late@example.com');
    const [fine, bad] = [await timedOut(p, t, 'fine.png'), await timedOut(p, t, 'bad.png')];
    const heard: Change[] = [];
    db.app.get(ChangesService).subscribe(p.orgId, p.userId, c => heard.push(c));
    await new Promise(r => setTimeout(r, 200));
    expect((await verdict(fine.path, 'clean', 'late-1')).status).toBe(204);
    expect((await verdict(bad.path, 'malicious', 'late-2')).status).toBe(204);
    expect([(await statusOf(fine.id)).status, (await statusOf(bad.id)).status]).toEqual(['clean', 'blocked']);
    expect((await download(p, fine.id)).status).toBe(200);
    expect((await download(p, bad.id)).status).toBe(409);
    const audit = await db.rows<{ detail: { verdict: string } }>("SELECT detail FROM audit_log WHERE action = 'attachment.scan' AND org_id = $1 ORDER BY at", [p.orgId]);
    expect(audit.map(a => a.detail.verdict).sort()).toEqual(['clean', 'malicious', 'timeout', 'timeout']);
    await vi.waitFor(() => expect(heard).toContainEqual({ kind: 'attachment', spaceId: space }), { timeout: 3000 });
  });

  it('a late "failed" result leaves "scan_failed" alone, and an answered file never changes after a timeout pass', async () => {
    const { p, t } = await setup('scan-late-failed@example.com');
    const f = await timedOut(p, t, 'f.png');
    const before = await statusOf(f.id);
    expect((await verdict(f.path, 'failed', 'late-3')).status).toBe(204);
    expect(await statusOf(f.id)).toEqual(before);
    const done = [await scanning(p, t, 'c.png'), await scanning(p, t, 'm.png')];
    await verdict(done[0].path, 'clean');
    await verdict(done[1].path, 'malicious');
    await db.admin.query("UPDATE attachments SET confirmed_at = now() - interval '2 minutes' WHERE id = ANY($1::uuid[])", [done.map(d => d.id)]);
    await db.app.get(MaintenanceService).expireScans();
    expect([(await statusOf(done[0].id)).status, (await statusOf(done[1].id)).status]).toEqual(['clean', 'blocked']);
    await verdict(done[0].path, 'malicious', 'late-4');
    expect((await statusOf(done[0].id)).status).toBe('clean');
  });
});
